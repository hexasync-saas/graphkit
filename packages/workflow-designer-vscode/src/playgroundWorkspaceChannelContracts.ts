/**
 * Story 4.2 (v2) — the frozen vocabulary of the WORKSPACE CHANNEL carried over the playground
 * bridge's existing newline-framed stdio pair.
 *
 * ⚠️ BUILTIN-FREE AND `vscode`-FREE BY CONTRACT, like `playgroundBridgeContracts.ts`. Both processes
 * import this module — the parent (`playgroundBridge.node.ts`, which holds `vscode`) and the child
 * (`playgroundBridgeServer.node.ts`, which must never hold it) — so a single `node:*` import here
 * would be a builtin in a file the web-purity scan reads with NO exemption.
 *
 * ⛔ THERE IS NO SECOND TRANSPORT. The frames below ride the inherited stdio pipes the bridge already
 * owns: no second socket, no named pipe, no new bind. The whole security argument of this bridge is
 * that exactly one socket is bound and gated; a second carrier would be a second authentication
 * problem for no capability the inherited pipes lack.
 *
 * ⛔ DIRECTION IS CHOSEN PER CONCERN, and the asymmetry is the point.
 *
 *   * READS ARE PUSHED, parent → child. The child never names a path and never asks for one; it
 *     serves a map the parent chose to fill. Traversal is therefore impossible BY CONSTRUCTION
 *     rather than by guard — there is no code path in the child that turns a request string into a
 *     filesystem lookup, because the child has no filesystem access to the workspace at all. On
 *     Remote-SSH, Coder and `vscode-vfs:` hosts the profile files are not on the child's local disk
 *     in the first place, so `node:fs` would read nothing even if it were allowed.
 *   * SAVES ARE A CORRELATED RPC, child → parent. The compare-and-swap decision belongs to Epic 2's
 *     `createProfileFolderAtomicSaveSession`, which lives in the extension host beside `vscode`.
 *     The child forwards a request and renders the answer; it decides nothing about publication.
 */

/**
 * The per-frame base64 payload ceiling.
 *
 * ⛔ NEWLINE-FRAMED JSON WITH NO CEILING IS AN UNBOUNDED LINE, and an unbounded line is an unbounded
 * accumulator on the reading side. 192 KiB of raw bytes encodes to 256 KiB of base64, which with the
 * envelope keeps every line comfortably under `MAX_STDIO_LINE_BYTES`.
 */
export const MAX_FRAME_CHUNK_BYTES = 196_608;

/**
 * The longest single stdio LINE either process will accumulate before discarding the run.
 *
 * ⛔ This is the cap the stderr reader at `playgroundBridge.node.ts` has always had and the two
 * stdout/stdin accumulators never did. A line longer than this is garbage by definition — no frame
 * this module defines can reach it — so dropping it keeps both buffers bounded against a hostile or
 * wedged peer.
 */
export const MAX_STDIO_LINE_BYTES = 2_097_152;

/** One workspace member larger than this is EXCLUDED from the push and marked, never truncated. */
export const MAX_MEMBER_BYTES = 1_048_576;

/** The whole pushed snapshot's raw byte budget. Members beyond it are excluded and marked. */
export const MAX_SNAPSHOT_BYTES = 8_388_608;

/**
 * The largest `POST /workspace/save` body the child will buffer.
 *
 * ⛔ Read AFTER the gate has accepted the request, never before — see the request handler in
 * `playgroundBridgeServer.node.ts`. Sized so the resulting child → parent `workspaceSave` line
 * (base64, ~4/3 expansion, plus envelope) stays inside `MAX_STDIO_LINE_BYTES`.
 */
export const MAX_SAVE_BODY_BYTES = 1_048_576;

/** A save RPC is one line out and one line in over a local pipe; a slow one is already pathological. */
export const WORKSPACE_SAVE_TIMEOUT_MS = 15_000;

/**
 * How long `GET /workspace/changes` parks before answering "nothing yet".
 *
 * Bounded on purpose: a long-poll that never times out is a socket the browser cannot distinguish
 * from a wedged bridge, and a timer that outlives the process is a shutdown that hangs.
 */
export const WORKSPACE_CHANGES_TIMEOUT_MS = 25_000;

/**
 * The BOUNDED workspace rejection vocabulary, on exactly the terms as
 * `WORKFLOW_DESIGNER_PLAYGROUND_REJECTION_REASONS`.
 *
 * ⛔ A reason is a closed enum rather than a message, because a message is how a workspace path, a
 * member name or an exception ends up in a diagnostic somebody logs. These are ADDITIVE: the
 * frozen gate vocabulary in `playgroundBridgeContracts.ts` is untouched, and a `403` rejection still
 * carries one of ITS reasons and a body of `{}`.
 */
export const WORKFLOW_DESIGNER_PLAYGROUND_WORKSPACE_REASONS = Object.freeze([
  'workspace-member-unknown',
  'workspace-unavailable',
  'workspace-read-only',
  'workspace-oversize',
  /**
   * The request body arrived INSIDE the ceiling and was not a save request — not JSON at all, or
   * JSON without a `members` array.
   *
   * ⛔ ADDED because `workspace-oversize` was previously answered for both, which reported a
   * malformed 200-byte body as a size refusal: a closed enum that names the wrong cause is worse
   * than a message, because it is believed.
   */
  'workspace-malformed',
] as const);

export type WorkflowDesignerPlaygroundWorkspaceReason =
  typeof WORKFLOW_DESIGNER_PLAYGROUND_WORKSPACE_REASONS[number];

/** Whether the host registered a filesystem watcher for this folder, or only answers manual refresh. */
export type WorkflowDesignerPlaygroundWatchMode = 'watcher' | 'refresh-only';

/** One member as it travels and as the manifest reports it. `bytes` is the RAW length, not base64. */
export type WorkflowDesignerPlaygroundWorkspaceMember = Readonly<{
  path: string;
  hash: string;
  bytes: number;
  /** `true` when the member exceeded `MAX_MEMBER_BYTES` and was excluded from the push. */
  oversize?: boolean;
}>;

/**
 * The facts repeated on EVERY frame of a push run.
 *
 * Repeated rather than sent once because the assembler must be able to reject a frame that belongs
 * to a different run without holding state from a run it already discarded.
 */
export type WorkflowDesignerPlaygroundWorkspaceMeta = Readonly<{
  revision: number | null;
  hash: string;
  watch: WorkflowDesignerPlaygroundWatchMode;
  writable: boolean;
  /** The release BOM the extension host is running, projected for the app's status strip. */
  bomHash: string;
  /** `root.toString()` — OPAQUE. Never `fsPath`, never split, never parsed. */
  label: string;
}>;

/** Parent → child. One run is `seq: 0 … total - 1`; the child swaps only on a complete run. */
export type WorkflowDesignerPlaygroundWorkspacePushFrame = Readonly<{
  type: 'workspace';
  seq: number;
  total: number;
  revision: number | null;
  hash: string;
  watch: WorkflowDesignerPlaygroundWatchMode;
  writable: boolean;
  bomHash: string;
  label: string;
  /** A base64 slice of the UTF-8 JSON body, at most `MAX_FRAME_CHUNK_BYTES` of raw bytes. */
  chunk: string;
}>;

/** The reassembled body a complete push run carries. */
export type WorkflowDesignerPlaygroundWorkspaceBody = Readonly<{
  members: readonly Readonly<{
    path: string;
    hash: string;
    bytes: number;
    oversize?: boolean;
    /** Absent exactly when `oversize` is `true`. */
    data?: string;
  }>[];
}>;

/** Child → parent. The correlated save request; `id` matches a `workspaceSaveResult`. */
export type WorkflowDesignerPlaygroundWorkspaceSaveFrame = Readonly<{
  type: 'workspaceSave';
  id: number;
  expectedRevision: number | null;
  members: readonly Readonly<{ path: string; data: string }>[];
  /** Story 2.8's single-use conflict token, replayed verbatim. Never minted here. */
  confirmation?: string;
}>;

/** What the save answered, as the Story 2.8 session reported it. */
export type WorkflowDesignerPlaygroundWorkspaceSaveStatus = 'saved' | 'conflict' | 'refused';

/**
 * The Story 2.8 view, projected for the wire.
 *
 * ⛔ A PROJECTION, NOT A RE-DERIVATION. `status`, `actions`, `confirmation` and the diagnostics are
 * copied out of `ProfileFolderAtomicSaveView` unchanged — `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE`
 * and its `expectedRevision`/`currentRevision` details reach the browser exactly as Epic 2 emitted
 * them, and nothing in this package constructs one.
 */
export type WorkflowDesignerPlaygroundWorkspaceSaveView = Readonly<{
  status: string;
  revision: number | null;
  actions: readonly string[];
  confirmation?: string;
  diagnostics: readonly Readonly<{
    code: string;
    safeMessage: string;
    safeDetails: Readonly<Record<string, unknown>>;
  }>[];
}>;

/** Parent → child, correlated by `id`. */
export type WorkflowDesignerPlaygroundWorkspaceSaveResultFrame = Readonly<{
  type: 'workspaceSaveResult';
  id: number;
  status: WorkflowDesignerPlaygroundWorkspaceSaveStatus;
  view?: WorkflowDesignerPlaygroundWorkspaceSaveView;
  reason?: WorkflowDesignerPlaygroundWorkspaceReason;
}>;

export type WorkflowDesignerPlaygroundWorkspaceFrame =
  | WorkflowDesignerPlaygroundWorkspacePushFrame
  | WorkflowDesignerPlaygroundWorkspaceSaveFrame
  | WorkflowDesignerPlaygroundWorkspaceSaveResultFrame;

/** What the child holds in memory and serves. `data` is absent for an oversize member. */
export type WorkflowDesignerPlaygroundWorkspaceSnapshot = Readonly<{
  meta: WorkflowDesignerPlaygroundWorkspaceMeta;
  members: readonly WorkflowDesignerPlaygroundWorkspaceMember[];
  /** Canonical member path → raw bytes. A `Map.get`, and the only lookup the child performs. */
  data: ReadonlyMap<string, Uint8Array>;
}>;

/** The manifest body `GET /workspace/manifest` answers. */
export type WorkflowDesignerPlaygroundWorkspaceManifest = Readonly<{
  revision: number | null;
  hash: string;
  watch: WorkflowDesignerPlaygroundWatchMode;
  writable: boolean;
  bomHash: string;
  label: string;
  members: readonly WorkflowDesignerPlaygroundWorkspaceMember[];
}>;
