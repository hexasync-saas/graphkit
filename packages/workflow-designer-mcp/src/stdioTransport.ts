import { TextDecoder } from 'node:util';
import type { Readable, Writable } from 'node:stream';
import {
  CallToolRequestSchema,
  CancelledNotificationSchema,
  ErrorCode,
  GetPromptRequestSchema,
  InitializeRequestSchema,
  InitializedNotificationSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  PingRequestSchema,
  ReadResourceRequestSchema,
  type JSONRPCMessage,
  type RequestId,
} from '@modelcontextprotocol/sdk/types.js';
import type {
  Transport,
  TransportSendOptions,
} from '@modelcontextprotocol/sdk/shared/transport.js';
import { negotiateWorkflowDesignerMcpProtocolVersion } from './protocolVersion.js';
import { isObjectRecord } from './valueGuards.js';
import { deferred } from './deferred.js';

type LifecycleState =
  | 'pre-initialize'
  | 'initializing'
  | 'awaiting-initialized'
  | 'initialized'
  | 'closed';


const responseId = (value: unknown): RequestId | null =>
  typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value))
    ? value
    : null;
const own = Object.prototype.hasOwnProperty;
const REQUEST_KEYS: Readonly<Record<string, true>> = Object.freeze({
  jsonrpc: true,
  id: true,
  method: true,
  params: true,
});
const RESPONSE_KEYS: Readonly<Record<string, true>> = Object.freeze({
  jsonrpc: true,
  id: true,
  result: true,
  error: true,
});

const isJsonRpcMessage = (value: unknown): value is JSONRPCMessage => {
  if (!isObjectRecord(value) || value.jsonrpc !== '2.0') return false;
  if (typeof value.method === 'string') {
    if (Object.keys(value).some(key => REQUEST_KEYS[key] !== true)) return false;
    if (own.call(value, 'id') && responseId(value.id) === null) return false;
    return value.params === undefined || isObjectRecord(value.params);
  }
  if (Object.keys(value).some(key => RESPONSE_KEYS[key] !== true)) return false;
  if (responseId(value.id) === null) return false;
  if (own.call(value, 'result') === own.call(value, 'error')) return false;
  if (own.call(value, 'result')) return isObjectRecord(value.result);
  if (!isObjectRecord(value.error)) return false;
  return Number.isInteger(value.error.code) && typeof value.error.message === 'string';
};

const hasValidKnownRequestSchema = (message: JSONRPCMessage): boolean => {
  if (!('method' in message)) return true;
  switch (message.method) {
    case 'ping':
      return PingRequestSchema.safeParse(message).success;
    case 'tools/list':
      return ListToolsRequestSchema.safeParse(message).success;
    case 'tools/call':
      return CallToolRequestSchema.safeParse(message).success;
    case 'resources/list':
      return ListResourcesRequestSchema.safeParse(message).success;
    case 'resources/read':
      return ReadResourceRequestSchema.safeParse(message).success;
    case 'prompts/list':
      return ListPromptsRequestSchema.safeParse(message).success;
    case 'prompts/get':
      return GetPromptRequestSchema.safeParse(message).success;
    default:
      return true;
  }
};

const fatalUtf8Decoder = new TextDecoder('utf-8', { fatal: true });

/**
 * MCP SDK transport with package-owned line admission and lifecycle gating.
 * It keeps malformed input recoverable, but closes without output once one line
 * grows beyond the public transport ceiling.
 */
export class WorkflowDesignerStdioTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: <T extends JSONRPCMessage>(message: T) => void;

  private lineBuffer: Buffer;
  private lineLength = 0;
  private started = false;
  private state: LifecycleState = 'pre-initialize';
  private initializeRequestId: RequestId | undefined;
  private negotiatedProtocol: string | undefined;
  private closeNotified = false;

  constructor(
    private readonly stdin: Readable,
    private readonly stdout: Writable,
    private readonly maximumLineBytes: number,
  ) {
    this.lineBuffer = Buffer.allocUnsafe(Math.min(64 * 1024, maximumLineBytes));
  }

  private readonly acceptData = (chunk: Buffer | string): void => {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    let offset = 0;
    while (offset < bytes.length && this.state !== 'closed') {
      const newline = bytes.indexOf(0x0a, offset);
      const end = newline === -1 ? bytes.length : newline;
      const segment = bytes.subarray(offset, end);
      if (this.lineLength + segment.length > this.maximumLineBytes) {
        this.closeOversizedTransport();
        return;
      }
      if (segment.length > 0) this.appendSegment(segment);
      if (newline === -1) return;
      const line = this.takeLine();
      this.acceptLine(line);
      offset = newline + 1;
    }
  };

  private readonly acceptError = (error: Error): void => {
    this.onerror?.(error);
    process.exitCode = 1;
    void this.close();
  };

  private readonly acceptEnd = (): void => {
    if (this.lineLength > 0) {
      const trailing = this.takeLine();
      this.acceptLine(trailing);
    }
    setImmediate(() => void this.close());
  };

  async start(): Promise<void> {
    if (this.started) throw new Error('Workflow Designer stdio transport is already started.');
    this.started = true;
    this.stdin.on('data', this.acceptData);
    this.stdin.on('error', this.acceptError);
    this.stdin.on('end', this.acceptEnd);
  }

  async send(message: JSONRPCMessage, _options?: TransportSendOptions): Promise<void> {
    if (this.state === 'closed') return;
    if (
      this.state === 'initializing'
      && this.initializeRequestId !== undefined
      && 'id' in message
      && message.id === this.initializeRequestId
    ) {
      if ('result' in message) this.state = 'awaiting-initialized';
      else if ('error' in message) this.state = 'pre-initialize';
    }
    await this.writeLine(message);
  }

  async close(): Promise<void> {
    if (this.state !== 'closed') {
      this.state = 'closed';
      this.stdin.off('data', this.acceptData);
      this.stdin.off('error', this.acceptError);
      this.stdin.off('end', this.acceptEnd);
      if (this.stdin.listenerCount('data') === 0) this.stdin.pause();
      this.lineBuffer = Buffer.alloc(0);
      this.lineLength = 0;
    }
    if (!this.closeNotified) {
      this.closeNotified = true;
      this.onclose?.();
    }
  }

  private appendSegment(segment: Buffer): void {
    const required = this.lineLength + segment.length;
    if (required > this.lineBuffer.length) {
      let capacity = Math.max(1, this.lineBuffer.length);
      while (capacity < required) capacity = Math.min(this.maximumLineBytes, capacity * 2);
      const grown = Buffer.allocUnsafe(capacity);
      this.lineBuffer.copy(grown, 0, 0, this.lineLength);
      this.lineBuffer = grown;
    }
    segment.copy(this.lineBuffer, this.lineLength);
    this.lineLength = required;
  }

  private takeLine(): Buffer {
    const contentLength = this.lineLength > 0 && this.lineBuffer[this.lineLength - 1] === 0x0d
      ? this.lineLength - 1
      : this.lineLength;
    const line = this.lineBuffer.subarray(0, contentLength);
    this.lineLength = 0;
    return line;
  }

  private acceptLine(line: Buffer): void {
    let decoded: unknown;
    try {
      decoded = JSON.parse(fatalUtf8Decoder.decode(line)) as unknown;
    } catch {
      this.writeError(null, ErrorCode.ParseError, 'Parse error.');
      return;
    }

    if (!isJsonRpcMessage(decoded)) {
      const id = isObjectRecord(decoded) ? responseId(decoded.id) : null;
      this.writeError(id, ErrorCode.InvalidRequest, 'Invalid JSON-RPC request.');
      return;
    }

    const message = decoded;
    if (!('method' in message) || typeof message.method !== 'string') {
      this.onmessage?.(message);
      return;
    }

    const id = 'id' in message ? responseId(message.id) : null;
    const isRequest = id !== null;
    if (message.method === 'ping') {
      if (!isRequest) return;
      if (!PingRequestSchema.safeParse(message).success) {
        this.writeError(id, ErrorCode.InvalidParams, 'Invalid ping parameters.');
        return;
      }
      this.onmessage?.(message);
      return;
    }

    if (message.method === 'initialize') {
      if (this.state !== 'pre-initialize') {
        if (isRequest) {
          this.writeError(id, ErrorCode.InvalidRequest, 'Initialize is only permitted once.');
        }
        return;
      }
      if (!isRequest) return;
      const initialize = InitializeRequestSchema.safeParse(message);
      if (!initialize.success) {
        this.writeError(id, ErrorCode.InvalidParams, 'Invalid initialize parameters.');
        return;
      }
      /**
       * ⛔ NEGOTIATE, DO NOT REJECT — and clamp the answer to a revision WE declare.
       *
       * This was `!== WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION` → `-32602`, which the MCP lifecycle
       * spec forbids (a server answers an unsupported version with one it supports) and which made
       * every pre-`2025-06-18` client unable to open a session at all. See
       * `negotiateWorkflowDesignerMcpProtocolVersion` for the full reasoning and the closed list.
       *
       * ⚠️ The REQUEST IS REWRITTEN rather than passed through, and that is the whole point. The SDK's
       * own `initialize` handler echoes any version in ITS five-member list and otherwise falls back
       * to `LATEST_PROTOCOL_VERSION` — today `2025-11-25`, a revision this package neither tests nor
       * declares. Substituting the negotiated value makes the SDK's echo and our contract the same
       * string by construction, so the response can never name a revision outside our list.
       */
      const negotiated = negotiateWorkflowDesignerMcpProtocolVersion(
        initialize.data.params.protocolVersion,
      );
      this.state = 'initializing';
      this.negotiatedProtocol = negotiated;
      this.initializeRequestId = id;
      this.onmessage?.(
        negotiated === initialize.data.params.protocolVersion
          ? message
          : {
            ...message,
            params: { ...initialize.data.params, protocolVersion: negotiated },
          },
      );
      return;
    }

    if (message.method === 'notifications/initialized') {
      if (isRequest) {
        this.writeError(id, ErrorCode.InvalidParams, 'Initialized must be a notification.');
        return;
      }
      const initialized = InitializedNotificationSchema.safeParse(message);
      if (this.state === 'awaiting-initialized' && initialized.success) {
        this.state = 'initialized';
        this.onmessage?.(message);
      }
      return;
    }

    if (this.state !== 'initialized') {
      if (isRequest) {
        this.writeError(
          id,
          ErrorCode.InvalidRequest,
          'The MCP session has not completed initialization.',
        );
      }
      return;
    }

    if (isRequest && !hasValidKnownRequestSchema(message)) {
      this.writeError(id, ErrorCode.InvalidParams, 'Invalid request parameters.');
      return;
    }
    if (
      !isRequest
      && message.method === 'notifications/cancelled'
      && !CancelledNotificationSchema.safeParse(message).success
    ) {
      return;
    }

    this.onmessage?.(message);
  }

  /**
   * The protocol revision this transport ADMITTED at `initialize`, or `undefined` before one.
   *
   * Exposed so the in-session Doctor can report `protocol-negotiation` as an observation instead of
   * an unconditional `'pass'`. It is the value that passed the equality check above — recorded,
   * not re-derived from the constant, so a future transport that admits a second revision reports
   * what it actually negotiated.
   */
  get negotiatedProtocolVersion(): string | undefined {
    return this.negotiatedProtocol;
  }

  /**
   * Fire-and-forget error reply, and the "forget" half has to be REAL.
   *
   * ⛔ Every one of the seven call sites is in a synchronous admission path that cannot await, and
   * they used to write `void this.writeError(...)`. `writeLine` rejects whenever the stdout write
   * fails — EPIPE, which is the ORDINARY case when a client exits mid-session and this process is
   * still answering its last malformed line — so `void` turned a routine shutdown race into an
   * UNHANDLED REJECTION, i.e. a non-zero exit on a server that did nothing wrong. The failure is
   * absorbed here and reported through the transport's own `onerror` seam instead, which is where
   * a host already looks; it is deliberately NOT re-thrown, because there is no one left to tell.
   */
  private writeError(id: RequestId | null, code: ErrorCode, message: string): void {
    this.writeLine({ jsonrpc: '2.0', id, error: { code, message } }).catch((error: unknown) => {
      this.onerror?.(error instanceof Error ? error : new Error(String(error)));
    });
  }

  private writeLine(message: unknown): Promise<void> {
    if (this.state === 'closed') return Promise.resolve();
    const serialized = `${JSON.stringify(message)}\n`;
    const { promise, resolve, reject } = deferred<void>();
    this.stdout.write(serialized, error => {
      if (error === null || error === undefined) resolve();
      else reject(error);
    });
    return promise;
  }

  private closeOversizedTransport(): void {
    process.exitCode = 1;
    const error = new Error(
      `Workflow Designer MCP input exceeded ${this.maximumLineBytes} bytes.`,
    );
    this.onerror?.(error);
    this.stdin.destroy();
    void this.close();
  }
}
