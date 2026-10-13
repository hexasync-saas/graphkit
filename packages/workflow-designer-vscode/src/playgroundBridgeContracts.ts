/**
 * The frozen Story 4.2 playground-bridge vocabulary.
 *
 * ⚠️ Builtin-free by contract. The pure policy, the pure lifecycle, the Node adapter, the child
 * server and every test import THIS module, so it is scanned by `scripts/check-web-bundle.mjs`
 * and by `test/webHostPurity.spec.ts` exactly like `contracts.ts`.
 *
 * ⛔ The three diagnostic codes are extension-local ON PURPOSE and must not be added to
 * `packages/workflow-designer-model/src/designerDiagnosticCatalog.ts`. Story 4.1 set that precedent
 * with `DESIGNER_RELEASE_COHORT_INCOMPATIBLE`: `workflow-designer-docs`'s
 * `canonicalGuidelines.spec.ts` requires every catalog code to be claimed by a documentation topic's
 * `relatedDiagnosticCodes`, and a bridge lifecycle failure is a host-operational fact rather than a
 * profile-authoring one, so it has no topic to belong to.
 */

export const DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED =
  'DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED' as const;
export const DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT =
  'DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT' as const;
export const DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED =
  'DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED' as const;

export const WORKFLOW_DESIGNER_PLAYGROUND_DIAGNOSTIC_CODES = Object.freeze([
  DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED,
  DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT,
  DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED,
] as const);

export type WorkflowDesignerPlaygroundDiagnosticCode =
  typeof WORKFLOW_DESIGNER_PLAYGROUND_DIAGNOSTIC_CODES[number];

/**
 * The BOUNDED rejection vocabulary.
 *
 * ⛔ A reason is a closed enum rather than a message, because a message is how a workspace path, a
 * header echo or a token ends up in a rejection body. Nothing outside this list may be recorded, and
 * a rejection body is `{}` regardless of which one applies.
 */
export const WORKFLOW_DESIGNER_PLAYGROUND_REJECTION_REASONS = Object.freeze([
  'host-invalid',
  'origin-invalid',
  'token-expired',
  'token-reused',
  'token-unknown',
  'token-malformed',
  'session-missing',
  'path-invalid',
  'method-invalid',
] as const);

export type WorkflowDesignerPlaygroundRejectionReason =
  typeof WORKFLOW_DESIGNER_PLAYGROUND_REJECTION_REASONS[number];

/**
 * What a started child reports back on stdout, once, as one JSON line.
 *
 * `tokenHandle` is a HANDLE — a non-secret identifier for the minting session — not the bootstrap
 * token itself. The token is requested over the child's stdin on demand (see
 * `playgroundLifecycle.ts`), so no secret is ever present in the readiness line, which is the line
 * most likely to be logged by whoever debugs a spawn failure.
 *
 * `bomHash` is what makes AD-37's "reconnect reuses only a live matching BOM" checkable.
 */
export type WorkflowDesignerPlaygroundReadiness = Readonly<{
  port: number;
  basePath: string;
  pid: number;
  tokenHandle: string;
  bomHash: string;
}>;

export type WorkflowDesignerPlaygroundState =
  | 'stopped'
  | 'starting'
  | 'ready'
  | 'restarting'
  | 'failed';

export type WorkflowDesignerPlaygroundDiagnostic = Readonly<{
  schemaVersion: 1;
  id: string;
  code: WorkflowDesignerPlaygroundDiagnosticCode;
  severity: 'error';
  phase: 'playground-bridge';
  workflowPath: readonly [];
  safeMessage: string;
  safeDetails: Readonly<{
    reason?: WorkflowDesignerPlaygroundRejectionReason;
    state?: WorkflowDesignerPlaygroundState;
    attempts?: number;
    timeoutMs?: number;
  }>;
}>;

export type WorkflowDesignerPlaygroundFailure = Readonly<{
  ok: false;
  kind: 'failed';
  state: WorkflowDesignerPlaygroundState;
  diagnostics: readonly WorkflowDesignerPlaygroundDiagnostic[];
}>;

export type WorkflowDesignerPlaygroundStartResult =
  | Readonly<{
    ok: true;
    kind: 'ready';
    state: 'ready';
    port: number;
    basePath: string;
    pid: number;
    /** Exactly what `asExternalUri` returned, treated as an opaque string end to end. */
    openedUri: string;
  }>
  | WorkflowDesignerPlaygroundFailure;

export type WorkflowDesignerPlaygroundOpenResult =
  | Readonly<{ ok: true; kind: 'opened'; state: 'ready'; openedUri: string }>
  | WorkflowDesignerPlaygroundFailure;

export type WorkflowDesignerPlaygroundStopResult =
  | Readonly<{
    ok: true;
    kind: 'stopped';
    state: 'stopped';
    /** Empty when nothing was running — stopping a stopped bridge is not a failure. */
    terminatedPids: readonly number[];
  }>
  | WorkflowDesignerPlaygroundFailure;

/** The loopback address AD-28/AD-31 fix. Never `0.0.0.0`, never `::`, never a configured value. */
export const WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST = '127.0.0.1' as const;
/** Port `0` — the OS assigns. A fixed port is a parallel-test collision and a predictable target. */
export const WORKFLOW_DESIGNER_PLAYGROUND_BIND_PORT = 0 as const;

export const playgroundBridgeDiagnostic = (
  code: WorkflowDesignerPlaygroundDiagnosticCode,
  safeDetails: WorkflowDesignerPlaygroundDiagnostic['safeDetails'],
): WorkflowDesignerPlaygroundDiagnostic => Object.freeze({
  schemaVersion: 1 as const,
  id: `designer:playground-bridge:${code}:${safeDetails.reason ?? safeDetails.state ?? 'lifecycle'}`,
  code,
  severity: 'error' as const,
  phase: 'playground-bridge' as const,
  workflowPath: Object.freeze([]) as readonly [],
  // ⛔ One fixed sentence per code. The safe message may never interpolate a header, a path, a
  // token or an exception, because this record is the thing that gets written to a log.
  safeMessage: code === DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED
    ? 'The Workflow Designer playground bridge rejected a request.'
    : code === DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT
      ? 'The Workflow Designer playground bridge did not report readiness in time.'
      : 'The Workflow Designer playground bridge process failed.',
  safeDetails: Object.freeze({ ...safeDetails }),
});
