/**
 * Story 4.2 (v2) — where the Story 4.3 profile-folder bridge meets the Story 4.2 playground bridge.
 *
 * ⚠️ BUILTIN-FREE AND `vscode`-FREE. It takes the two bridges as PORTS and imports neither `node:*`
 * nor the editor namespace, so `scripts/check-web-bundle.mjs` scans it with no exemption and
 * `test/webHostPurity.spec.ts` asserts that it stays scanned. The only `vscode` in this chain is the
 * one `profileFolderBridge.ts` already holds.
 *
 * ⛔ IT INVENTS NO FOLDER SEMANTICS. Every decision it makes was already made somewhere else:
 *   * WHAT the workspace contains — Story 2.7's adapter, through `folderBridge.current().active`.
 *   * WHETHER a save may proceed — Story 2.8's `session.save()` compare-and-swap, verbatim.
 *   * WHAT a conflict offers — the session's own `view.actions` and its single-use `confirmation`.
 *   * WHEN the folder changed — Story 4.3's watcher, which already calls `session.refresh()`.
 *
 * What is genuinely new is only the direction of travel: reads are PUSHED to the child so it can
 * never name a path, and saves come BACK as a correlated request so the compare-and-swap stays in
 * the process that holds `vscode.workspace.fs`.
 */
import type {
  WorkflowDesignerPlaygroundWatchMode,
  WorkflowDesignerPlaygroundWorkspaceMeta,
  WorkflowDesignerPlaygroundWorkspaceSaveFrame,
  WorkflowDesignerPlaygroundWorkspaceSaveResultFrame,
  WorkflowDesignerPlaygroundWorkspaceSaveView,
} from './playgroundWorkspaceChannelContracts.js';
import {
  decodeBase64,
  workspaceSnapshotTag,
  type WorkflowDesignerPlaygroundWorkspaceSource,
} from './playgroundWorkspaceSnapshot.js';
import type { WorkflowDesignerProfileFolderResult } from './profileFolderBridgeContracts.js';

/**
 * How often the link samples the save session's view.
 *
 * ⛔ A POLL, because Story 2.8's session emits NO event and Story 4.3's watcher is wired straight to
 * `session.refresh()` without a listener seam. Adding an emitter to either would widen a frozen Epic 2
 * contract for a host concern, so the host does the cheap thing instead: `getView()` is synchronous
 * and allocates nothing, and the only work that follows a sample is the one that follows a CHANGE.
 */
export const WORKSPACE_LINK_POLL_INTERVAL_MS = 500;

/** The Story 4.3 bridge, narrowed to the one accessor this link needs. */
export interface WorkflowDesignerPlaygroundWorkspaceFolderHost {
  current(): WorkflowDesignerProfileFolderResult | undefined;
}

export interface WorkflowDesignerPlaygroundWorkspaceLinkPorts {
  readonly folderBridge: WorkflowDesignerPlaygroundWorkspaceFolderHost;
  readonly pushWorkspace: (
    loaded: WorkflowDesignerPlaygroundWorkspaceSource,
    meta: WorkflowDesignerPlaygroundWorkspaceMeta,
  ) => Promise<void>;
  /** The release BOM the host is running, projected onto the manifest for the app's status strip. */
  readonly bomHash: string;
  /** Injected so the ATDD spec can drive the timer; defaults to the ambient one. */
  readonly setInterval?: (handler: () => void, milliseconds: number) => unknown;
  readonly clearInterval?: (handle: unknown) => void;
}

export interface WorkflowDesignerPlaygroundWorkspaceLink {
  /** Reads the folder, pushes it, and answers what it pushed — or `undefined` when nothing is open. */
  readonly publish: () => Promise<WorkflowDesignerPlaygroundWorkspaceMeta | undefined>;
  /** The extension-host end of the correlated save RPC, handed straight to the bridge. */
  readonly onSave: (
    request: Omit<WorkflowDesignerPlaygroundWorkspaceSaveFrame, 'type' | 'id'>,
  ) => Promise<Omit<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame, 'type' | 'id'>>;
  /** Starts sampling the session so a watcher-driven refresh reaches the browser. */
  readonly start: () => void;
  readonly dispose: () => void;
}

const refused = (
  reason: 'workspace-unavailable' | 'workspace-read-only' | 'workspace-oversize',
): Omit<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame, 'type' | 'id'> =>
  Object.freeze({ status: 'refused' as const, reason });

/**
 * The Story 2.8 view, PROJECTED.
 *
 * ⛔ Copied, never re-derived. `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE` and its
 * `expectedRevision`/`currentRevision` safe details reach the browser exactly as Epic 2 emitted
 * them, and the `confirmation` is the session's own single-use token — this file mints nothing.
 */
const projectView = (view: Readonly<{
  status: string;
  active: Readonly<{ snapshot: Readonly<{ revision: number | null }> }>;
  actions: readonly string[];
  confirmation?: string;
  diagnostics: readonly Readonly<{
    code: string;
    safeMessage: string;
    safeDetails?: Readonly<Record<string, unknown>>;
  }>[];
}>): WorkflowDesignerPlaygroundWorkspaceSaveView => Object.freeze({
  status: view.status,
  revision: view.active.snapshot.revision,
  actions: Object.freeze([...view.actions]),
  ...(view.confirmation === undefined ? {} : { confirmation: view.confirmation }),
  diagnostics: Object.freeze(view.diagnostics.map(diagnostic => Object.freeze({
    code: diagnostic.code,
    safeMessage: diagnostic.safeMessage,
    safeDetails: Object.freeze({ ...(diagnostic.safeDetails ?? {}) }),
  }))),
});

export const createPlaygroundWorkspaceLink = (
  ports: WorkflowDesignerPlaygroundWorkspaceLinkPorts,
): WorkflowDesignerPlaygroundWorkspaceLink => {
  const setTimer = ports.setInterval ?? ((handler, milliseconds) => setInterval(handler, milliseconds));
  const clearTimer = ports.clearInterval
    ?? ((handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>));
  let timer: unknown;
  let lastPublished = '';
  let publishing: Promise<WorkflowDesignerPlaygroundWorkspaceMeta | undefined> = Promise.resolve(undefined);

  /**
   * ⛔ `'watcher'` IS A STATEMENT ABOUT THE OPEN, NOT A WISH.
   *
   * `profileFolderBridge.ts` registers the watcher ONLY on the writable branch — the read-only
   * branch returns before the publication port, the save session and the watcher are built, which is
   * exactly why `session !== undefined` is the honest test. Reporting `watcher` on a read-only or
   * untrusted host would promise the browser an update that can never arrive.
   */
  const watchModeOf = (
    result: WorkflowDesignerProfileFolderResult,
  ): WorkflowDesignerPlaygroundWatchMode =>
    (result.writable && result.session !== undefined ? 'watcher' : 'refresh-only');

  const runPublish = async (): Promise<WorkflowDesignerPlaygroundWorkspaceMeta | undefined> => {
    const result = ports.folderBridge.current();
    if (result === undefined || !result.ok) return undefined;
    // The session's view is the LIVE workspace; `result.active` is what the open read. They differ
    // the moment a save or a reload has committed, and the browser must see the live one.
    const loaded = result.session?.getView().active ?? result.active;
    const meta: WorkflowDesignerPlaygroundWorkspaceMeta = Object.freeze({
      revision: loaded.snapshot.revision,
      hash: workspaceSnapshotTag(
        loaded.snapshot.revision,
        loaded.files.map(file => Object.freeze({ path: file.path, hash: file.hash })),
      ),
      watch: watchModeOf(result),
      writable: result.writable,
      bomHash: ports.bomHash,
      // ⛔ `toString()`, NEVER `fsPath`. A remote, Coder or `vscode-vfs:` root has no local path at
      // all, and the opaque form is the only one every host can state.
      label: result.root === undefined ? '' : String(result.root),
    });
    const identity = `${meta.revision ?? 'null'}|${meta.hash}|${meta.watch}|${meta.writable}|${meta.label}`;
    if (identity === lastPublished) return meta;
    await ports.pushWorkspace(
      Object.freeze({ files: loaded.files }) as WorkflowDesignerPlaygroundWorkspaceSource,
      meta,
    );
    lastPublished = identity;
    return meta;
  };

  // Serialised: two overlapping publishes would interleave their frames on one pipe.
  const publish = (): Promise<WorkflowDesignerPlaygroundWorkspaceMeta | undefined> => {
    const next = publishing.then(runPublish, runPublish);
    publishing = next.then(() => undefined, () => undefined) as typeof publishing;
    return next;
  };

  /**
   * One sample of the save session.
   *
   * ⛔ `externally-changed` IS ADOPTED, `conflict` AND `recovery` ARE NOT.
   *
   * The watcher has already called `session.refresh()`, which reports that the published folder
   * moved but deliberately does NOT adopt it — Epic 2 leaves that to an explicit `reload`, because a
   * caller may have unsaved state. The playground has none: it displays what the folder says and
   * saves only on an explicit request. So adopting the external change here is the documented
   * `resolve({ action: 'reload' })`, not a second reader.
   *
   * A `conflict` or `recovery` view is never adopted, because reloading would destroy the decision
   * the user is being asked to make — and with it the single-use `confirmation` token that is the
   * only way to complete the documented overwrite.
   */
  const sample = async (): Promise<void> => {
    const result = ports.folderBridge.current();
    const session = result?.session;
    if (session !== undefined && session.getView().status === 'externally-changed') {
      await session.resolve({ action: 'reload' });
    }
    await publish();
  };

  const onSave = async (
    request: Omit<WorkflowDesignerPlaygroundWorkspaceSaveFrame, 'type' | 'id'>,
  ): Promise<Omit<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame, 'type' | 'id'>> => {
    const result = ports.folderBridge.current();
    if (result === undefined || !result.ok) return refused('workspace-unavailable');
    const session = result.session;
    // ⛔ STRUCTURAL, not a flag check. A read-only or untrusted open has no session at all, so there
    // is nothing here that could write even if the branch were wrong.
    if (!result.writable || session === undefined) return refused('workspace-read-only');

    // The documented overwrite: the session's own single-use token, replayed. A reused or absent one
    // comes back as `CONFIRMATION_INVALID` / `CONFIRMATION_REQUIRED` from Epic 2, not from here.
    if (request.confirmation !== undefined) {
      const resolved = await session.resolve({
        action: 'overwrite',
        confirmation: request.confirmation,
      });
      const projected = projectView(resolved);
      if (resolved.status === 'saved') {
        await publish();
        return Object.freeze({ status: 'saved' as const, view: projected });
      }
      return Object.freeze({ status: 'conflict' as const, view: projected });
    }

    const candidate: { path: string; bytes: Uint8Array }[] = [];
    for (const member of request.members) {
      const bytes = decodeBase64(member.data);
      if (bytes === undefined) return refused('workspace-oversize');
      candidate.push({ path: member.path, bytes });
    }
    /**
     * ⛔ THE COMPARE-AND-SWAP IS THE SESSION'S, AND ONLY THE SESSION'S.
     *
     * `request.expectedRevision` is NOT re-checked here, and that is deliberate: the browser's idea
     * of the revision is advisory, while the authoritative comparison is `save()`'s own inspection of
     * the published folder against the snapshot the session is holding. Checking it twice would be
     * two answers to one question, and the one in this file would be the one that is wrong.
     */
    // ⛔ THE HASHES ARE NOT COMPUTED HERE — the same decision, and the same cast, as
    // `projectStateToCandidate` in `profileCommands.ts`. `save` canonicalises the candidate and
    // hashes every member with the session's own digest; a hash carried in from the browser would be
    // a second hasher, and worse, a hasher the browser chose.
    const saved = await session.save(
      candidate as unknown as Parameters<typeof session.save>[0],
    );
    const projected = projectView(saved);
    if (saved.status === 'saved') {
      await publish();
      return Object.freeze({ status: 'saved' as const, view: projected });
    }
    return Object.freeze({ status: 'conflict' as const, view: projected });
  };

  return Object.freeze({
    publish,
    onSave,
    start: () => {
      if (timer !== undefined) return;
      void publish();
      timer = setTimer(() => void sample().catch(() => undefined), WORKSPACE_LINK_POLL_INTERVAL_MS);
      // The extension host must not be held open by a sampler; the hook in `extension.node.ts`
      // disposes it, and an unreffed timer keeps a test runner from hanging on a stray link.
      (timer as Readonly<{ unref?: () => void }>)?.unref?.();
    },
    /**
     * ⛔ `lastPublished` IS RESET HERE, and that is the whole point of this method beyond the timer.
     *
     * The de-duplication key is a statement about what THIS CHILD has been told, not about what the
     * folder looks like. `stopPlayground` disposes the link but `lazyModule` memoises the bridge, so
     * `startPlayground` spawns a NEW child holding an EMPTY snapshot while this closure still
     * remembered the identity it pushed to the dead one — `publish()` early-returned on the
     * unchanged identity, `pushWorkspace` was never called, and every `/workspace/*` route on the
     * restarted bridge answered `409 workspace-unavailable` until the folder happened to change.
     */
    dispose: () => {
      lastPublished = '';
      if (timer === undefined) return;
      clearTimer(timer);
      timer = undefined;
    },
  });
};
