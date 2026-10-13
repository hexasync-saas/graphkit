import { DESIGNER_NODE_RULE_RESULT_FIELDS } from '@beehexa/workflow-designer-profile';
import type {
  DesignerNodeClassification,
  DesignerProfileJsonObject,
  DesignerProfileJsonValue,
} from '@beehexa/workflow-designer-profile';

export type JsonataEvaluationTier = 'T1' | 'T2' | 'T3';

export interface JsonataEvaluationRule {
  readonly ruleId: string;
  readonly declarationIndex: number;
  readonly expression: string;
}

export interface JsonataEvaluationInput {
  readonly evaluationId: string;
  readonly snapshot: DesignerProfileJsonObject;
  readonly rules: readonly JsonataEvaluationRule[];
}

export interface JsonataEvaluationBatchRequest {
  readonly schemaVersion: 1;
  readonly batchId: string;
  readonly tier: JsonataEvaluationTier;
  readonly inputs: readonly JsonataEvaluationInput[];
}

export interface JsonataEvaluationSuccess {
  readonly evaluationId: string;
  readonly ruleId: string;
  readonly declarationIndex: number;
  readonly status: 'matched' | 'not-matched';
  readonly outcome: 'matched' | 'not-matched';
  readonly classification?: DesignerNodeClassification;
  readonly trace: Readonly<{
    readonly inputSchemaVersion: 1;
    readonly inputDigest: string;
  }>;
}

export interface JsonataEvaluationFailure {
  readonly evaluationId: string;
  readonly ruleId: string;
  readonly declarationIndex: number;
  readonly status: 'failed';
  readonly outcome: 'unknown';
  readonly fallback: Readonly<{ readonly shapeId: 'unknown' }>;
  readonly diagnostic: Readonly<{
    readonly code: string;
    readonly severity: 'warning';
    readonly safeDetails: Readonly<Record<string, DesignerProfileJsonValue>>;
  }>;
}

export interface JsonataEvaluationBatchResponse {
  readonly schemaVersion: 1;
  readonly batchId: string;
  readonly status: 'completed' | 'terminated';
  readonly terminated: boolean;
  readonly reaped: boolean;
  readonly outputTruncated: boolean;
  readonly evaluations: readonly (JsonataEvaluationSuccess | JsonataEvaluationFailure)[];
}

export interface JsonataEvaluator {
  readonly limits: Readonly<{
    readonly memoryMiB: 64;
    readonly oldGenerationMiB: 48;
    readonly youngGenerationMiB: 16;
    readonly outputBytes: number;
    readonly deadlineMsByTier: Readonly<{ readonly T1: 250; readonly T2: 1_000; readonly T3: 5_000 }>;
  }>;
  readonly evaluateBatch: (request: JsonataEvaluationBatchRequest) => Promise<JsonataEvaluationBatchResponse>;
  readonly isAlive: () => boolean;
  readonly dispose: () => Promise<void>;
}

interface WorkerLike {
  postMessage(value: unknown): void;
  terminate(): Promise<number> | void;
  on(event: 'message' | 'error' | 'exit', listener: (...arguments_: unknown[]) => void): void;
  off(event: 'message' | 'error' | 'exit', listener: (...arguments_: unknown[]) => void): void;
}

interface NodeWorkerConstructor {
  new (source: string, options: Readonly<Record<string, unknown>>): WorkerLike;
}

const DEADLINE_MS_BY_TIER = Object.freeze({ T1: 250, T2: 1_000, T3: 5_000 } as const);
const EVALUATOR_LIMITS = Object.freeze({
  memoryMiB: 64 as const,
  oldGenerationMiB: 48 as const,
  youngGenerationMiB: 16 as const,
  outputBytes: 256 * 1024,
  deadlineMsByTier: DEADLINE_MS_BY_TIER,
});
const RESULT_STRING_LENGTH = 16_384;
const textEncoder = new TextEncoder();

const SAFE_BUILT_INS: Readonly<Record<string, true>> = Object.freeze({
  abs: true, append: true, average: true, boolean: true, ceil: true, contains: true,
  count: true, decodeUrl: true, decodeUrlComponent: true, distinct: true, each: true,
  encodeUrl: true, encodeUrlComponent: true, exists: true, filter: true, floor: true,
  formatBase: true, fromMillis: true, join: true, keys: true, length: true, lookup: true,
  lowercase: true, map: true, max: true, merge: true, min: true, not: true, number: true,
  power: true, reduce: true, replace: true, reverse: true, round: true,
  sort: true, split: true, sqrt: true, string: true, substring: true,
  substringAfter: true, substringBefore: true, sum: true, toMillis: true, trim: true,
  type: true, uppercase: true, zip: true,
});


const failedEvaluation = (
  evaluationId: string,
  rule: JsonataEvaluationRule,
  code: string,
  details: Readonly<Record<string, DesignerProfileJsonValue>>,
): JsonataEvaluationFailure => Object.freeze({
  evaluationId,
  ruleId: rule.ruleId,
  declarationIndex: rule.declarationIndex,
  status: 'failed',
  outcome: 'unknown',
  fallback: Object.freeze({ shapeId: 'unknown' as const }),
  diagnostic: Object.freeze({
    code,
    severity: 'warning' as const,
    safeDetails: Object.freeze({
      ruleId: rule.ruleId,
      declarationIndex: rule.declarationIndex,
      ...details,
      fallbackShapeId: 'unknown',
    }),
  }),
});

const allRules = function* (
  request: JsonataEvaluationBatchRequest,
): Generator<readonly [string, JsonataEvaluationRule]> {
  for (const input of request.inputs) {
    for (const rule of input.rules) yield [input.evaluationId, rule] as const;
  }
};

const outcomeKey = (
  evaluationId: string,
  rule: Pick<JsonataEvaluationRule, 'ruleId' | 'declarationIndex'>,
): string => JSON.stringify([evaluationId, rule.ruleId, rule.declarationIndex]);

const outputLimited = (
  evaluationId: string,
  rule: JsonataEvaluationRule,
): JsonataEvaluationFailure => failedEvaluation(
  evaluationId,
  rule,
  'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED',
  { reason: 'output-limit', maximumBytes: EVALUATOR_LIMITS.outputBytes },
);

interface BoundedEvaluationSet {
  readonly evaluations: readonly (JsonataEvaluationSuccess | JsonataEvaluationFailure)[];
  readonly outputTruncated: boolean;
}

const responseBaseBytes = (
  batchId: string,
  reaped: boolean,
  outputTruncated: boolean,
): number => textEncoder.encode(JSON.stringify({
  schemaVersion: 1,
  batchId,
  status: 'completed',
  terminated: false,
  reaped,
  outputTruncated,
  evaluations: [],
})).byteLength;

const boundedEvaluations = (
  batchId: string,
  reaped: boolean,
  ordered: readonly Readonly<{
    readonly evaluationId: string;
    readonly rule: JsonataEvaluationRule;
    readonly outcome: JsonataEvaluationSuccess | JsonataEvaluationFailure;
  }>[],
): BoundedEvaluationSet => {
  const evaluations = ordered.map(entry => entry.outcome);
  const sizes = evaluations.map(outcome => textEncoder.encode(JSON.stringify(outcome)).byteLength);
  let bytes = responseBaseBytes(batchId, reaped, false)
    + sizes.reduce((total, size) => total + size, 0)
    + Math.max(0, sizes.length - 1);
  if (bytes <= EVALUATOR_LIMITS.outputBytes) {
    return Object.freeze({
      evaluations: Object.freeze(evaluations),
      outputTruncated: false,
    });
  }

  bytes += responseBaseBytes(batchId, reaped, true) - responseBaseBytes(batchId, reaped, false);
  for (let index = evaluations.length - 1; index >= 0 && bytes > EVALUATOR_LIMITS.outputBytes; index -= 1) {
    const entry = ordered[index]!;
    const failure = outputLimited(entry.evaluationId, entry.rule);
    const failureBytes = textEncoder.encode(JSON.stringify(failure)).byteLength;
    if (failureBytes >= sizes[index]!) continue;
    bytes -= sizes[index]! - failureBytes;
    evaluations[index] = failure;
    sizes[index] = failureBytes;
  }
  while (evaluations.length > 0 && bytes > EVALUATOR_LIMITS.outputBytes) {
    const removed = sizes.pop()!;
    evaluations.pop();
    bytes -= removed + (evaluations.length === 0 ? 0 : 1);
  }
  return Object.freeze({
    evaluations: Object.freeze(evaluations),
    outputTruncated: true,
  });
};

const completedResponse = (
  request: JsonataEvaluationBatchRequest,
  outcomes: ReadonlyMap<string, JsonataEvaluationSuccess | JsonataEvaluationFailure>,
  reaped = false,
  workerOutputTruncated = false,
): JsonataEvaluationBatchResponse => {
  const ordered = Array.from(allRules(request), ([evaluationId, rule]) => ({
    evaluationId,
    rule,
    outcome: outcomes.get(outcomeKey(evaluationId, rule)) ?? (
      workerOutputTruncated
        ? outputLimited(evaluationId, rule)
        : failedEvaluation(
            evaluationId,
            rule,
            'DESIGNER_JSONATA_OUTPUT_INVALID',
            { reason: 'output-invalid' },
          )
    ),
  }));
  const bounded = boundedEvaluations(request.batchId, reaped, ordered);
  return Object.freeze({
    schemaVersion: 1,
    batchId: request.batchId,
    status: 'completed',
    terminated: false,
    reaped,
    outputTruncated: workerOutputTruncated || bounded.outputTruncated,
    evaluations: bounded.evaluations,
  });
};

const terminatedResponse = (
  request: JsonataEvaluationBatchRequest,
  kind: 'deadline' | 'memory-limit',
  reaped: boolean,
): JsonataEvaluationBatchResponse => {
  const timeout = kind === 'deadline';
  const outcomes = new Map<string, JsonataEvaluationFailure>();
  for (const [evaluationId, rule] of allRules(request)) {
    const key = outcomeKey(evaluationId, rule);
    if (!outcomes.has(key)) {
      outcomes.set(key, failedEvaluation(
        evaluationId,
        rule,
        timeout ? 'DESIGNER_JSONATA_TIMEOUT' : 'DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED',
        timeout
          ? { tier: request.tier, maximumMs: DEADLINE_MS_BY_TIER[request.tier], reason: 'deadline' }
          : { maximumMiB: EVALUATOR_LIMITS.memoryMiB, reason: 'memory-limit' },
      ));
    }
  }
  const completed = completedResponse(request, outcomes, reaped);
  return Object.freeze({ ...completed, status: 'terminated', terminated: true, reaped });
};

const runtimeUnavailableResponse = (
  request: JsonataEvaluationBatchRequest,
  reaped: boolean,
): JsonataEvaluationBatchResponse => {
  const outcomes = new Map<string, JsonataEvaluationFailure>();
  for (const [evaluationId, rule] of allRules(request)) {
    const key = outcomeKey(evaluationId, rule);
    if (!outcomes.has(key)) {
      outcomes.set(key, failedEvaluation(
        evaluationId,
        rule,
        'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE',
        { reason: 'runtime-unavailable', tier: request.tier },
      ));
    }
  }
  return completedResponse(request, outcomes, reaped);
};

/**
 * The worker's own source, as text, evaluated by Node in a module worker.
 *
 * ⛔ It obtains `parentPort` / `workerData` through a DYNAMIC import, exactly as `createWorker` below
 * does for the same module — and for the same two reasons. This file is in `@beehexa/workflow-designer-core`,
 * which must load in the browser extension host, where `node:worker_threads` does not exist; the runtime is
 * reached only after `nodeRuntimeAvailable()` says there is one, and everything else degrades through
 * `runtimeUnavailableResponse`. A static top-level import of that module, written here, is still only
 * TEXT, but it is text this repository's web-purity guard cannot tell from a real import
 * (`scripts/check-web-bundle.mjs`, `test/webHostPurity.spec.ts` — both scan source, deliberately, so an
 * unreferenced module cannot smuggle a builtin in). Keeping the two spellings the same makes the rule this
 * module follows legible in one place instead of contradicted in the string beside it.
 */
const NODE_WORKER_SOURCE = String.raw`
const { parentPort, workerData } = await import('node:worker_threads');
// INTERPOLATED, NOT RETYPED. These two were hand-copied literals inside the string the parent ships as
// the worker's whole program, so they were a second source of truth for values the parent also
// enforces. Adding a field to DESIGNER_NODE_RULE_RESULT_FIELDS used to be accepted by the schema and by
// the static rule path and then classified invalid by this worker, silently falling the node back to
// shape unknown; and changing EVALUATOR_LIMITS.outputBytes moved the parent's truncation threshold and
// the maximumBytes it reports to users while leaving the worker's own cut-off behind.
const OUTPUT_LIMIT = ${EVALUATOR_LIMITS.outputBytes};
const STRING_LIMIT = ${RESULT_STRING_LENGTH};
const RESULT_FIELDS = ${JSON.stringify([...DESIGNER_NODE_RULE_RESULT_FIELDS])};
const SAFE_BUILT_INS = ${JSON.stringify(SAFE_BUILT_INS)};
// Validate the pinned parser's AST in isolation, never a second lexer on the host thread.
const unsupported = (node, locals = new Set(), procedurePosition = false) => {
  if (node === null || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(child => unsupported(child, new Set(locals)));
  if (node.type === 'lambda' || node.type === 'partial' || node.type === 'transform') return true;
  if (node.tuple === true || node.focus !== undefined || node.index !== undefined
    || node.type === 'index') return true;
  if (node.type === 'variable' && !procedurePosition
    && node.value !== '' && node.value !== '$' && !locals.has(node.value)) return true;
  let scope = locals;
  if (node.type === 'block') {
    scope = new Set(locals);
    for (const child of node.expressions) if (unsupported(child, scope)) return true;
  }
  if (node.type === 'bind') {
    if (node.lhs.type !== 'variable'
      || Object.prototype.hasOwnProperty.call(SAFE_BUILT_INS, node.lhs.value)
      || unsupported(node.rhs, scope)) return true;
    scope.add(node.lhs.value);
    // Binding targets can also carry parser-attached executable metadata.
    if (unsupported(node.lhs, scope)) return true;
  }
  if (node.type === 'apply' && (node.rhs.type !== 'function'
    || node.rhs.procedure?.value === 'toMillis'
    || node.rhs.procedure?.value === 'fromMillis')) return true;
  if (node.type === 'function') {
    const procedure = node.procedure;
    if (procedure.type !== 'variable' || scope.has(procedure.value)
      || !Object.prototype.hasOwnProperty.call(SAFE_BUILT_INS, procedure.value)) return true;
    if ((procedure.value === 'toMillis' || procedure.value === 'fromMillis')
      && node.arguments.length !== 1) return true;
    if (unsupported(procedure, scope, true)) return true;
    // Unlike array constructors, function arguments evaluate sequentially in one environment.
    for (const argument of node.arguments) if (unsupported(argument, scope)) return true;
  }
  if (node.type === 'binary') {
    if (unsupported(node.lhs, scope) || unsupported(node.rhs, scope)) return true;
  }
  if (node.type === 'condition') {
    if (unsupported(node.condition, scope)
      || unsupported(node.then, new Set(scope))
      || unsupported(node.else, new Set(scope))) return true;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key === 'value' || key === 'type' || key === 'position'
      || (node.type === 'block' && key === 'expressions')
      || ((node.type === 'bind' || node.type === 'binary') && (key === 'lhs' || key === 'rhs'))
      || (node.type === 'function' && (key === 'procedure' || key === 'arguments'))
      || (node.type === 'condition' && (key === 'condition' || key === 'then' || key === 'else'))) continue;
    // Predicates, grouping and path stages remain executable even on variables/blocks/procedures.
    if (child === null || typeof child !== 'object') continue;
    if (unsupported(child, new Set(scope))) return true;
  }
  return false;
};
const encoder = new TextEncoder();
const deepFreeze = value => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')) deepFreeze(descriptor.value);
  }
  return Object.freeze(value);
};
const digest = async value => {
  const bytes = encoder.encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
};
const failure = (evaluationId, rule, code, reason, extra = {}) => ({
  evaluationId, ruleId: rule.ruleId, declarationIndex: rule.declarationIndex,
  status: 'failed', outcome: 'unknown', fallback: { shapeId: 'unknown' },
  diagnostic: { code, severity: 'warning', safeDetails: {
    ruleId: rule.ruleId, declarationIndex: rule.declarationIndex, reason, ...extra, fallbackShapeId: 'unknown'
  }}
});
const stringAdmitted = value => {
  if (value.length < 1 || value.length > STRING_LIMIT) return false;
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
};
const classification = value => {
  if (value === null) return { kind: 'not-matched' };
  let serialized;
  try { serialized = JSON.stringify(value); }
  catch { return { kind: 'invalid' }; }
  if (typeof serialized !== 'string') return { kind: 'invalid' };
  if (encoder.encode(serialized).byteLength > OUTPUT_LIMIT) return { kind: 'limit' };
  if (typeof value !== 'object' || Array.isArray(value)
    || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    return { kind: 'invalid' };
  }
  const keys = Reflect.ownKeys(value);
  if (keys.some(key => typeof key !== 'string' || !RESULT_FIELDS.includes(key))) return { kind: 'invalid' };
  const result = {};
  for (const key of RESULT_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    const field = value[key];
    if (typeof field !== 'string' || !stringAdmitted(field)) return { kind: 'invalid' };
    if (key === 'contentKey' && /^\s*$/u.test(field)) continue;
    result[key] = field;
  }
  if (!Object.prototype.hasOwnProperty.call(result, 'shapeId')) return { kind: 'invalid' };
  return { kind: 'matched', value: result };
};
const responseBaseBytes = batchId => encoder.encode(JSON.stringify({
  schemaVersion: 1, batchId, status: 'completed', terminated: false, reaped: false,
  outputTruncated: false, evaluations: []
})).byteLength;
const appendBounded = (evaluations, state, evaluationId, rule, outcome) => {
  const separator = evaluations.length === 0 ? 0 : 1;
  let admitted = outcome;
  let bytes = encoder.encode(JSON.stringify(admitted)).byteLength;
  if (bytes > OUTPUT_LIMIT - state.bytes - separator) {
    admitted = failure(evaluationId, rule, 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED', 'output-limit', {
      maximumBytes: OUTPUT_LIMIT
    });
    bytes = encoder.encode(JSON.stringify(admitted)).byteLength;
  }
  if (bytes > OUTPUT_LIMIT - state.bytes - separator) {
    state.outputTruncated = true;
    return false;
  }
  state.bytes += separator + bytes;
  evaluations.push(admitted);
  return true;
};
const jsonataPromise = import(workerData.jsonataUrl);
jsonataPromise.then(
  () => parentPort.postMessage({ ready: true }),
  () => parentPort.postMessage({ setupFailure: true })
);
parentPort.on('message', async message => {
  const request = message.request;
  try {
    const jsonata = (await jsonataPromise).default;
    const evaluations = [];
    const output = { bytes: responseBaseBytes(request.batchId), outputTruncated: false };
    evaluationLoop:
    for (const input of request.inputs) {
      const snapshot = deepFreeze(input.snapshot);
      const inputDigest = await digest(snapshot);
      for (const rule of input.rules) {
        let compiled;
        try { compiled = jsonata(rule.expression); }
        catch {
          if (!appendBounded(evaluations, output, input.evaluationId, rule,
            failure(input.evaluationId, rule, 'DESIGNER_JSONATA_SYNTAX_INVALID', 'syntax-invalid'))) {
            break evaluationLoop;
          }
          continue;
        }
        if (unsupported(compiled.ast())) {
          if (!appendBounded(evaluations, output, input.evaluationId, rule,
            failure(input.evaluationId, rule, 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED', 'function-unsupported'))) {
            break evaluationLoop;
          }
          continue;
        }
        let value;
        try { value = await compiled.evaluate(snapshot); }
        catch (error) {
          const text = error && typeof error === 'object' && typeof error.message === 'string'
            ? error.message
            : '';
          const code = error && typeof error === 'object' ? error.code : undefined;
          if (code === 'D2014' || /heap|allocation|array length|out of memory|sequence.{0,32}(?:size|limit)|range.{0,32}(?:size|limit)/i.test(text)) {
            parentPort.postMessage({ id: message.id, memoryLimit: true });
            return;
          }
          if (!appendBounded(evaluations, output, input.evaluationId, rule,
            failure(input.evaluationId, rule, 'DESIGNER_JSONATA_OUTPUT_INVALID', 'output-invalid'))) {
            break evaluationLoop;
          }
          continue;
        }
        const admitted = classification(value);
        let outcome;
        if (admitted.kind === 'invalid') {
          outcome = failure(input.evaluationId, rule, 'DESIGNER_JSONATA_OUTPUT_INVALID', 'output-invalid');
        } else if (admitted.kind === 'limit') {
          outcome = failure(
            input.evaluationId,
            rule,
            'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED',
            'output-limit',
            { maximumBytes: OUTPUT_LIMIT }
          );
        } else {
          outcome = {
            evaluationId: input.evaluationId,
            ruleId: rule.ruleId,
            declarationIndex: rule.declarationIndex,
            status: admitted.kind,
            outcome: admitted.kind,
            ...(admitted.kind === 'matched' ? { classification: admitted.value } : {}),
            trace: { inputSchemaVersion: 1, inputDigest }
          };
        }
        if (!appendBounded(evaluations, output, input.evaluationId, rule, outcome)) {
          break evaluationLoop;
        }
      }
    }
    parentPort.postMessage({ id: message.id, response: {
      schemaVersion: 1, batchId: request.batchId, status: 'completed',
      terminated: false, reaped: false, outputTruncated: output.outputTruncated, evaluations
    }});
  } catch {
    parentPort.postMessage({ id: message.id, setupFailure: true });
  }
});
`;

/**
 * `Promise.withResolvers`, file-locally, because this module is bundled into runtimes BELOW the
 * version that has it.
 *
 * ⛔ V8 12.0 / Node 22.0 / Chrome 119. This file ships two ways that are both older than that: into
 * `@beehexa/workflow-designer-mcp`, whose `engines.node` is `>= 20.9` (plain Node 20 has no
 * `Promise.withResolvers` — measured on v20.19.0 and v20.20.2), and into the extension's browser
 * bundle, which esbuild targets at `chrome102`. esbuild does not polyfill runtime APIs, only
 * syntax, so the built-in would have reached both as a `TypeError` at first use rather than as a
 * build error. Four lines of local code make the declared floors true.
 */
const deferredWorker = (): {
  promise: Promise<WorkerLike>;
  resolve: (value: WorkerLike) => void;
  reject: (reason?: unknown) => void;
} => {
  let resolve!: (value: WorkerLike) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<WorkerLike>((settle, fail) => { resolve = settle; reject = fail; });
  return { promise, resolve, reject };
};

const awaitWorkerReady = (worker: WorkerLike): Promise<WorkerLike> => {
  const { promise, resolve, reject } = deferredWorker();
  let settled = false;
  const cleanup = (): void => {
    worker.off('message', nodeMessage);
    worker.off('error', nodeError);
    worker.off('exit', nodeExit);
  };
  const finish = (error?: Error): void => {
    if (settled) return;
    settled = true;
    cleanup();
    if (error === undefined) resolve(worker);
    else reject(error);
  };
  const nodeMessage = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return;
    const ready = Object.getOwnPropertyDescriptor(value, 'ready');
    if (ready !== undefined && 'value' in ready && ready.value === true) {
      finish();
      return;
    }
    const setupFailure = Object.getOwnPropertyDescriptor(value, 'setupFailure');
    if (setupFailure !== undefined && 'value' in setupFailure && setupFailure.value === true) {
      finish(new Error('JSONata evaluator worker failed to initialize.'));
    }
  };
  const nodeError = (): void => finish(new Error('JSONata evaluator worker failed to initialize.'));
  const nodeExit = (): void => finish(new Error('JSONata evaluator worker exited during initialization.'));
  worker.on('message', nodeMessage);
  worker.on('error', nodeError);
  worker.on('exit', nodeExit);
  return promise;
};

class RuntimeUnavailableError extends Error {
  constructor() {
    super('The built-in JSONata evaluator requires the Node worker runtime.');
    this.name = 'RuntimeUnavailableError';
  }
}

const nodeRuntimeAvailable = (): boolean => {
  const nodeProcess = (globalThis as Readonly<{
    process?: Readonly<{ versions?: Readonly<{ node?: string }> }>;
  }>).process;
  return nodeProcess?.versions?.node !== undefined;
};

const createWorker = async (
  retain: (worker: WorkerLike) => Promise<void> | undefined,
): Promise<WorkerLike> => {
  const workerSpecifier = 'node:worker_threads';
  const moduleSpecifier = 'node:module';
  const urlSpecifier = 'node:url';
  const modules = await Promise.all([
    import(workerSpecifier),
    import(moduleSpecifier),
    import(urlSpecifier),
  ]);
  const workerModule = modules[0] as unknown as Readonly<{
    readonly Worker: NodeWorkerConstructor;
  }>;
  const moduleModule = modules[1] as unknown as Readonly<{
    readonly createRequire: (url: string) => Readonly<{ resolve(id: string): string }>;
  }>;
  const urlModule = modules[2] as unknown as Readonly<{
    readonly pathToFileURL: (path: string) => URL;
  }>;
  const require = moduleModule.createRequire(import.meta.url);
  const jsonataUrl = urlModule.pathToFileURL(require.resolve('jsonata')).href;
  const worker = new workerModule.Worker(NODE_WORKER_SOURCE, {
    workerData: { jsonataUrl },
    eval: true,
    type: 'module',
    env: Object.create(null),
    execArgv: [],
    resourceLimits: {
      maxOldGenerationSizeMb: EVALUATOR_LIMITS.oldGenerationMiB,
      maxYoungGenerationSizeMb: EVALUATOR_LIMITS.youngGenerationMiB,
    },
  });
  const retainedTermination = retain(worker);
  if (retainedTermination !== undefined) {
    await retainedTermination;
    throw new RuntimeUnavailableError();
  }
  return awaitWorkerReady(worker);
};

interface JsonataRuntimeDependencies {
  readonly available: () => boolean;
  readonly createWorker: (
    retain: (worker: WorkerLike) => Promise<void> | undefined,
  ) => Promise<WorkerLike>;
}

const NODE_RUNTIME: JsonataRuntimeDependencies = Object.freeze({
  available: nodeRuntimeAvailable,
  createWorker,
});

const memoryLimitError = (error: unknown): boolean => {
  if (error === null || typeof error !== 'object') return false;
  const code = Object.getOwnPropertyDescriptor(error, 'code');
  const message = Object.getOwnPropertyDescriptor(error, 'message');
  return (code !== undefined && 'value' in code && code.value === 'ERR_WORKER_OUT_OF_MEMORY')
    || (message !== undefined && 'value' in message && typeof message.value === 'string'
      && /heap|memory limit|out of memory/iu.test(message.value));
};


const createJsonataEvaluatorWithRuntime = (
  runtime: JsonataRuntimeDependencies,
  options: Readonly<{ readonly tier?: JsonataEvaluationTier }> = {},
): JsonataEvaluator => {
  const defaultTier = options.tier ?? 'T1';
  let alive = true;
  let active = false;
  let sequence = 0;
  let rawWorker: WorkerLike | undefined;
  let creation: Promise<WorkerLike> | undefined;
  let termination: Promise<void> | undefined;
  let teardownStarted = false;
  let activeTeardown: (() => void) | undefined;
  let deadlineSignal: Promise<void> | undefined;

  let exitConfirmed = false;
  const terminateRetainedWorker = async (): Promise<void> => {
    if (rawWorker === undefined || exitConfirmed) return;
    try {
      const exitCode = await rawWorker.terminate();
      if (typeof exitCode === 'number') exitConfirmed = true;
    } catch {
      // Only an observed exit or successful termination confirms physical cleanup.
    }
  };
  const retainRawWorker = (candidate: WorkerLike): Promise<void> | undefined => {
    rawWorker = candidate;
    const onExit = (): void => {
      exitConfirmed = true;
      candidate.off('exit', onExit);
    };
    candidate.on('exit', onExit);
    if (!teardownStarted) return undefined;
    termination = terminateRetainedWorker();
    return termination;
  };
  const reap = async (): Promise<boolean> => {
    teardownStarted = true;
    if (rawWorker === undefined && creation !== undefined) {
      try { await Promise.race([creation, deadlineSignal]); } catch { /* unavailable runtime */ }
    }
    termination ??= terminateRetainedWorker();
    await termination;
    return exitConfirmed;
  };

  const dispose = async (): Promise<void> => {
    alive = false;
    activeTeardown?.();
    await reap();
  };

  const evaluateBatch = async (
    suppliedRequest: JsonataEvaluationBatchRequest,
  ): Promise<JsonataEvaluationBatchResponse> => {
    if (!alive) throw new Error('JSONata evaluator has been disposed.');
    if (active) throw new Error('JSONata evaluator accepts only one batch at a time.');
    active = true;
    const request = suppliedRequest.tier === undefined
      ? { ...suppliedRequest, tier: defaultTier }
      : suppliedRequest;
    if (request.inputs.length === 0) {
      active = false;
      alive = false;
      const reaped = await reap();
      return completedResponse(request, new Map(), reaped);
    }

    const id = ++sequence;
    return new Promise<JsonataEvaluationBatchResponse>(resolve => {
      let settled = false;
      let finalizing = false;
      let worker: WorkerLike | undefined;
      let terminalKind: 'deadline' | 'memory-limit' | undefined;
      let unavailableRequested = false;
      let successfulOutcomes:
        | ReadonlyMap<string, JsonataEvaluationSuccess | JsonataEvaluationFailure>
        | undefined;
      let workerOutputTruncated = false;
      const cleanup = (): void => {
        if (timer !== undefined) clearTimeout(timer);
        worker?.off('message', nodeMessage);
        worker?.off('error', nodeError);
        worker?.off('exit', nodeExit);
        activeTeardown = undefined;
      };
      const finish = (response: JsonataEvaluationBatchResponse): void => {
        if (settled) return;
        settled = true;
        active = false;
        cleanup();
        resolve(Object.freeze(response));
      };
      const finalize = async (): Promise<void> => {
        if (settled || finalizing) return;
        finalizing = true;
        // The tier deadline covers startup, evaluation, and confirmed worker reaping.
        alive = false;
        const reaped = await reap();
        if (terminalKind !== undefined) {
          finish(terminatedResponse(request, terminalKind, reaped));
        } else if (unavailableRequested || successfulOutcomes === undefined) {
          finish(runtimeUnavailableResponse(request, reaped));
        } else {
          finish(completedResponse(
            request,
            successfulOutcomes,
            reaped,
            workerOutputTruncated,
          ));
        }
      };
      const terminate = (kind: 'deadline' | 'memory-limit'): void => {
        if (settled) return;
        terminalKind ??= kind;
        void finalize();
      };
      const unavailable = (): void => {
        if (settled || finalizing) return;
        unavailableRequested = true;
        void finalize();
      };
      const accept = (value: unknown): void => {
        if (settled || finalizing || value === null || typeof value !== 'object') return;
        const responseId = Object.getOwnPropertyDescriptor(value, 'id');
        if (responseId === undefined || !('value' in responseId) || responseId.value !== id) return;
        const memory = Object.getOwnPropertyDescriptor(value, 'memoryLimit');
        if (memory !== undefined && 'value' in memory && memory.value === true) {
          terminate('memory-limit');
          return;
        }
        const response = Object.getOwnPropertyDescriptor(value, 'response');
        if (response !== undefined && 'value' in response) {
          const received = response.value as JsonataEvaluationBatchResponse;
          const outcomes = new Map<string, JsonataEvaluationSuccess | JsonataEvaluationFailure>();
          for (const outcome of received.evaluations) {
            outcomes.set(outcomeKey(outcome.evaluationId, outcome), outcome);
          }
          successfulOutcomes = outcomes;
          workerOutputTruncated = received.outputTruncated === true;
          void finalize();
          return;
        }
        unavailable();
      };
      const nodeMessage = (value: unknown): void => accept(value);
      const nodeError = (error: unknown): void => {
        if (memoryLimitError(error)) terminate('memory-limit');
        else unavailable();
      };
      const nodeExit = (): void => {
        if (!settled && !finalizing) unavailable();
      };
      let signalDeadline!: () => void;
      deadlineSignal = new Promise<void>(signal => { signalDeadline = signal; });
      const timer = setTimeout(() => {
        signalDeadline();
        terminate('deadline');
      }, DEADLINE_MS_BY_TIER[request.tier]);

      activeTeardown = unavailable;
      creation = runtime.available()
        ? runtime.createWorker(retainRawWorker)
        : Promise.reject(new RuntimeUnavailableError());
      void creation.then(created => {
        if (settled || finalizing) return;
        worker = created;
        worker.on('message', nodeMessage);
        worker.on('error', nodeError);
        worker.on('exit', nodeExit);
        worker.postMessage({ id, request });
      }, () => {
        unavailable();
      });
    });
  };

  return Object.freeze({
    limits: EVALUATOR_LIMITS,
    evaluateBatch,
    isAlive: () => alive,
    dispose,
  });
};

/** @internal Test-only dependency seam; unreachable from the package export map. */
export const createJsonataEvaluatorForTesting = (
  runtime: JsonataRuntimeDependencies,
  options: Readonly<{ readonly tier?: JsonataEvaluationTier }> = {},
): JsonataEvaluator => createJsonataEvaluatorWithRuntime(runtime, options);

/** @internal Core-only parent for the disposable Node JSONata evaluator worker. */
export const createJsonataEvaluator = (
  options: Readonly<{ readonly tier?: JsonataEvaluationTier }> = {},
): JsonataEvaluator => createJsonataEvaluatorWithRuntime(NODE_RUNTIME, options);
