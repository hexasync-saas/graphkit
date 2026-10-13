import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterEach, describe, expect, test } from 'vitest';
import { resolveWorkflowDesignerMcpStdioEntrypoint } from '../index.js';
import {
  WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS,
} from '../protocolVersion.js';

/**
 * ⛔ THE NEGOTIATION, MEASURED ACROSS A REAL PIPE RATHER THAN CALLED AS A FUNCTION.
 *
 * `protocolNegotiation.spec.ts` proves `negotiateWorkflowDesignerMcpProtocolVersion` is correct. That
 * is necessary and not sufficient: the defect lived in `stdioTransport.ts`, which decided the outcome
 * BEFORE the SDK saw the request, and the fix rewrites the request's `protocolVersion` so the SDK's
 * own echo cannot name a revision outside our closed list. Only a spawned server can show that the
 * wiring and the clamp are both in place — a unit test of the pure function would pass with the
 * transport still answering `-32602`.
 *
 * ⚠️ This spec SPAWNS, so it is deliberately minimal: one `initialize` per case, no tool traffic, a
 * short bounded wait and an unconditional kill. The heavy spawned suite is
 * `protocolConformance.atdd.spec.ts`, which is a known flake under load; nothing here depends on it.
 */
const live = new Set<ChildProcessWithoutNullStreams>();
afterEach(() => {
  for (const child of live) child.kill('SIGKILL');
  live.clear();
});

/** Spawn the stdio server, send ONE `initialize`, and return its first response to id 1. */
const initializeWith = async (requested: unknown): Promise<Readonly<{
  result?: Readonly<Record<string, unknown>>;
  error?: Readonly<{ code: number; message: string }>;
}>> => {
  const child = spawn(process.execPath, [resolveWorkflowDesignerMcpStdioEntrypoint()], {
    cwd: process.cwd(), env: { ...process.env }, stdio: 'pipe',
  }) as ChildProcessWithoutNullStreams;
  live.add(child);
  child.stdout.setEncoding('utf8');
  const answered = new Promise<Readonly<Record<string, unknown>>>((resolveResponse, rejectResponse) => {
    let buffer = '';
    const timer = setTimeout(() => rejectResponse(new Error('the server never answered initialize')), 15_000);
    child.stdout.on('data', chunk => {
      buffer += String(chunk);
      let index: number;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        if (line.trim().length === 0) continue;
        let message: Readonly<Record<string, unknown>>;
        try { message = JSON.parse(line) as Readonly<Record<string, unknown>>; } catch { continue; }
        if (message.id === 1) { clearTimeout(timer); resolveResponse(message); return; }
      }
    });
  });
  child.stdin.write(`${JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: {
      // ⚠️ Spread so an `undefined` probe omits the key entirely, which is a distinct wire case.
      ...(requested === undefined ? {} : { protocolVersion: requested }),
      capabilities: {},
      clientInfo: { name: 'protocol-negotiation-transport', version: '1.0.0' },
    },
  })}\n`);
  return await answered as Readonly<{ result?: Readonly<Record<string, unknown>>; error?: Readonly<{ code: number; message: string }> }>;
};

describe('initialize over the real stdio transport', () => {
  test.each([...WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS])(
    'a %s client gets a session at that exact revision',
    async version => {
      // Given a client on a revision this server declares
      const response = await initializeWith(version);
      // When it initializes
      // Then it is NOT refused, and the negotiated revision is the one it asked for
      expect(response.error).toBeUndefined();
      expect(response.result?.protocolVersion).toBe(version);
      expect(response.result?.serverInfo).toMatchObject({ name: 'beehexa-workflow-designer' });
    },
    30_000,
  );

  test('`2024-11-05` is no longer answered with -32602', async () => {
    /**
     * ⛔ THE REGRESSION THIS FILE EXISTS FOR. The exact bytes this server used to emit:
     *   {"error":{"code":-32602,"message":"Unsupported MCP protocol version; expected 2025-06-18."}}
     * `2024-11-05` is the revision the published sibling negotiates and the one Codex is the unprobed
     * risk for, so an error here is an uninstallable server for every client not already on 2025-06-18.
     */
    const response = await initializeWith('2024-11-05');
    expect(response.error).toBeUndefined();
    expect(response.result?.protocolVersion).toBe('2024-11-05');
  }, 30_000);

  test.each([
    ['the SDK latest we deliberately do not declare', '2025-11-25'],
    ['a far-future revision', '2099-01-01'],
    ['an ancient revision', '1999-01-01'],
    ['an SDK revision we deliberately exclude', '2024-10-07'],
  ] as const)(
    'answers %s with our preferred revision, never an error and never the SDK latest',
    async (_label, requested) => {
      // Given a client asking for something outside the closed list
      const response = await initializeWith(requested);
      // When it initializes
      // Then the spec-mandated behaviour happens: a session opens at a revision WE support
      expect(response.error).toBeUndefined();
      expect(response.result?.protocolVersion).toBe(WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION);
      // And ⛔ the SDK's own fallback never leaks through
      expect(response.result?.protocolVersion).not.toBe('2025-11-25');
      expect(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS)
        .toContain(response.result?.protocolVersion);
    },
    30_000,
  );

  test('a MALFORMED initialize is still -32602, and that is a different thing entirely', async () => {
    /**
     * ⛔ NEGOTIATION IS NOT LENIENCE, and this is the line between them.
     *
     * Relaxing the version check must not relax SCHEMA validation. `protocolVersion` is a required
     * field of `InitializeRequestSchema`; a request omitting it is not "a client on an old revision",
     * it is a malformed request, and `-32602 Invalid initialize parameters.` is the correct answer. The
     * negotiation path is reached only AFTER the schema parses, so the two cannot be confused — and if
     * someone later moves the negotiation above the parse to "be helpful", this test fails.
     */
    const response = await initializeWith(undefined);
    expect(response.result).toBeUndefined();
    expect(response.error).toMatchObject({ code: -32602 });
    expect(response.error?.message).toContain('Invalid initialize parameters');
  }, 30_000);
});
