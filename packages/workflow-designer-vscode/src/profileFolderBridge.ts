/**
 * Story 4.3 — the `vscode.workspace.fs` profile-folder bridge.
 *
 * ⚠️ BUILTIN-FREE BY CONTRACT. This module is reached from `extension.browser.ts`, so a single
 * `node:*` import here fails `scripts/check-web-bundle.mjs` by name and `test/webHostPurity.spec.ts`
 * alongside it. There is no exemption to add and none may be added: the whole point of the story is
 * that ONE bridge serves the desktop, Remote-SSH, Coder and browser hosts.
 *
 * ⛔ NO FOLDER SEMANTICS LIVE HERE. Story 2.7 built the reader, Story 2.8 built the atomic
 * publication port and the save session, and both were written against injected `workspaceFs` /
 * `joinUri` ports precisely so that a `vscode` host could be dropped in later. This file is the
 * delegation table and nothing else — no second reader, no second hasher, no second staging format,
 * no second conflict model.
 *
 * ⛔ URIs STAY OPAQUE. Never `fsPath`, never a string round-trip for IO, never a path separator,
 * never a scheme branch — with ONE deliberate exception, `fs.isWritableFileSystem(root.scheme)`,
 * which is the editor's own per-scheme writability question and the only way to ask it.
 */
import * as vscode from 'vscode';
import {
  createProfileFolderAtomicSaveSession,
  createWorkspaceFsProfileFolderAdapter,
  createWorkspaceFsProfileFolderAtomicPublicationPort,
  type LoadedProfileFolderWorkspace,
  type ProfileFolderAtomicSaveSession,
  type ProfileFolderDiagnostic,
  type ProfileFolderDigest,
  type ProfileFolderView,
} from '@beehexa/workflow-designer-playground/profileFolderSession';
import {
  DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY,
  DESIGNER_PROFILE_FOLDER_NO_WORKSPACE,
  DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED,
  DESIGNER_PROFILE_FOLDER_READ_FAILED,
  DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED,
  EMPTY_PROFILE_FOLDER_WORKSPACE,
  profileFolderBridgeDiagnostic,
  type WorkflowDesignerProfileFolderAction,
  type WorkflowDesignerProfileFolderCapability,
  type WorkflowDesignerProfileFolderResult,
} from './profileFolderBridgeContracts.js';

type Uri = vscode.Uri;
type Disposable = Readonly<{ dispose(): unknown }>;

/**
 * The slice of `vscode.workspace` the bridge uses, declared structurally.
 *
 * Structural rather than `typeof vscode.workspace` so the same factory is constructible against the
 * real namespace and against a test double without either one being cast — a cast is how a bridge
 * ends up proven against a surface the editor does not have.
 */
export interface WorkflowDesignerProfileFolderWorkspaceHost {
  readonly workspaceFolders?: readonly Readonly<{ uri: Uri }>[] | undefined;
  /** Absent on hosts older than the trust API; absence is NOT distrust. See `isRefused`. */
  readonly isTrusted?: boolean;
  /**
   * Fires ONCE, when the user grants trust to a workspace that did not have it.
   *
   * Optional for the same reason `isTrusted` is: a host older than the trust API has neither, and a
   * required member would make this bridge unconstructible there and force a cast in every test
   * double. There is no corresponding "trust revoked" event — the editor reloads the window instead,
   * which takes the whole extension host with it.
   */
  readonly onDidGrantWorkspaceTrust?: (listener: () => unknown) => Disposable;
  readonly fs: Readonly<{
    stat(uri: Uri): Thenable<Readonly<{ type: number; size: number }>>;
    readDirectory(uri: Uri): Thenable<readonly (readonly [string, number])[]>;
    readFile(uri: Uri): Thenable<Uint8Array>;
    createDirectory(uri: Uri): Thenable<void>;
    writeFile(uri: Uri, content: Uint8Array): Thenable<void>;
    delete(
      uri: Uri,
      options?: Readonly<{ recursive?: boolean; useTrash?: boolean }>,
    ): Thenable<void>;
    /** `boolean | undefined` — `undefined` means "scheme unknown", which is not a refusal. */
    isWritableFileSystem?(scheme: string): boolean | undefined;
  }>;
  createFileSystemWatcher(pattern: vscode.RelativePattern): Readonly<{
    onDidCreate(listener: (event: never) => unknown): Disposable;
    onDidChange(listener: (event: never) => unknown): Disposable;
    onDidDelete(listener: (event: never) => unknown): Disposable;
    dispose(): unknown;
  }>;
}

export interface WorkflowDesignerProfileFolderWindowHost {
  showWorkspaceFolderPick(): Thenable<Readonly<{ uri: Uri }> | undefined>;
}

export interface WorkflowDesignerProfileFolderBridge {
  readonly open: () => Promise<WorkflowDesignerProfileFolderResult>;
  /**
   * The last SUCCESSFUL `open()` result, or `undefined` once it has been released.
   *
   * ⛔ Additive, and the only way anything outside this file can reach the live Story 2.8 `session`.
   * Story 4.4's four profile commands operate on the folder THIS bridge opened, and the bridge is
   * the thing that holds the session, the watcher and the `lastValid` workspace; a second opener
   * would mean a second reader, a second watcher and a second compare-and-swap over one folder.
   * Cleared by `releaseOpen`, so a disposed session is never handed out — and cleared by a workspace
   * trust GRANT when the cached result is read-only, so a view carrying a now-false
   * `DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED` is never handed out either. See `onTrustGranted`.
   */
  readonly current: () => WorkflowDesignerProfileFolderResult | undefined;
  readonly dispose: () => void;
}

/**
 * The publication port's private directory, restated.
 *
 * ⛔ It is `PRIVATE_DIRECTORY` in `profileFolderAtomicPublicationAdapters.ts` and
 * `ATOMIC_PRIVATE_DIRECTORY` in `profileFolderAdapters.ts`, and neither is exported. It is restated
 * here — under a test that reads the playground source and fails if the two ever differ — because
 * the watcher MUST NOT refresh on the bridge's own staging and manifest writes: Epic 2's commit now
 * writes canonical members through, so a self-triggered refresh mid-commit can drive the session to
 * `externally-changed` against a change the session itself made.
 */
const PUBLICATION_PRIVATE_DIRECTORY = '.hexasync-profile-workspace';

const READ_ONLY_ACTIONS: readonly WorkflowDesignerProfileFolderAction[] = Object.freeze(['open']);
const WRITABLE_ACTIONS: readonly WorkflowDesignerProfileFolderAction[] = Object.freeze([
  'open',
  'save',
]);

/**
 * The view reported when nothing was opened at all.
 *
 * `folderOpen: true` on purpose: AC-5's "canonical import and export stay available whenever
 * `canUseWorkspaceFs` is true" is about the CAPABILITY, and "no folder is open in this window" is
 * not a statement about what this host can do.
 */
const UNOPENED_VIEW: ProfileFolderView = Object.freeze({
  adapter: 'workspace-fs',
  permission: 'not-applicable',
  readOnly: true,
  capabilities: Object.freeze({
    folderOpen: true,
    canonicalImport: true,
    canonicalExport: true,
  }),
});

/**
 * ⛔ `!== false`, NEVER a truthiness test.
 *
 * `isWritableFileSystem` answers `boolean | undefined` and `undefined` means the scheme is unknown
 * to the host — an unregistered-but-writable scheme, not a refusal. A truthiness test would open
 * every such workspace read-only and report a read-only diagnostic for a folder that saves fine.
 * The same reasoning covers `isTrusted` on a host that predates the trust API.
 */
const isRefused = (value: boolean | undefined): boolean => value === false;

export const createWorkflowDesignerProfileFolderBridge = (options: Readonly<{
  workspace?: WorkflowDesignerProfileFolderWorkspaceHost;
  window?: WorkflowDesignerProfileFolderWindowHost;
  digest?: ProfileFolderDigest;
}> = {}): WorkflowDesignerProfileFolderBridge => {
  const workspace = options.workspace
    ?? (vscode.workspace as unknown as WorkflowDesignerProfileFolderWorkspaceHost);
  const window = options.window
    ?? (vscode.window as unknown as WorkflowDesignerProfileFolderWindowHost);

  let openDisposables: Disposable[] = [];
  let lastValid: LoadedProfileFolderWorkspace = EMPTY_PROFILE_FOLDER_WORKSPACE;
  // ⛔ Cleared BY `releaseOpen`, alongside the disposables that own the session it carries — the
  // result and the session's lifetime are one fact, so they cannot be released separately.
  let lastResult: WorkflowDesignerProfileFolderResult | undefined;

  const releaseOpen = (): void => {
    lastResult = undefined;
    for (const disposable of openDisposables.splice(0)) {
      try {
        disposable.dispose();
      } catch {
        // A watcher the host already tore down is not a failure to report.
      }
    }
  };

  /**
   * ⛔ INVALIDATE THE STALE READ-ONLY OPEN. NEVER MUTATE A LIVE RESULT.
   *
   * Trust is the one capability input that changes mid-session, and the original review refused a
   * naive subscription on exactly the right ground: a listener that re-derived `writable` would have
   * to mutate or replace a frozen result the caller may already be holding — including a `session`
   * it is mid-save on — and no handler that runs on a watcher's timeline can know whether a
   * compare-and-swap is in flight inside it.
   *
   * So this handler writes to NOTHING a caller can be mid-save on, by construction rather than by
   * guard. The only state it touches is `lastResult`, and only when that result is `writable: false`
   * — and a non-writable open is precisely the shape that has NO publication port, NO save session
   * and NO watcher (see `runOpen`: the read-only branch returns before any of the three is built).
   * There is nothing to tear down and nothing to disturb; the stale answer simply stops being
   * offered. A `writable: true` result is left untouched and undisposed, which is also the only
   * correct thing to do with it: it was already trusted, so a trust GRANT cannot have invalidated it.
   *
   * What the user gets is the second half of the original design, now actually true: the NEXT
   * `open()` re-derives trust and writability from the host — it always did, unconditionally — while
   * `current()` no longer hands out a read-only view carrying a
   * `DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED` diagnostic that the host has since falsified.
   * `openDisposables` is deliberately NOT spliced here: `releaseOpen` is the one owner of session and
   * watcher lifetime, and a second place that disposes them is how a caller's session gets torn down
   * underneath it.
   */
  const onTrustGranted = (): void => {
    if (lastResult === undefined || lastResult.writable) return;
    lastResult = undefined;
  };

  // Registered at construction, disposed by `dispose` — NOT by `releaseOpen`, which runs at the top
  // of every `runOpen` and would leave the bridge deaf to trust from the second open onwards.
  const trustSubscription = workspace.onDidGrantWorkspaceTrust?.(onTrustGranted);

  /** The bridge's whole lifetime: the open's disposables AND the construction-time subscription. */
  const disposeBridge = (): void => {
    releaseOpen();
    try {
      trustSubscription?.dispose();
    } catch {
      // A host that already tore its own emitter down is not a failure to report.
    }
  };

  const failed = (
    code: Parameters<typeof profileFolderBridgeDiagnostic>[0],
    capability: WorkflowDesignerProfileFolderCapability,
    root?: Uri,
  ): WorkflowDesignerProfileFolderResult => Object.freeze({
    ok: false as const,
    ...(root === undefined ? {} : { root }),
    writable: false,
    capability,
    view: UNOPENED_VIEW,
    // ⛔ The EXACT last valid workspace, not a fresh empty one: Story 2.7's contract is that a
    // failed open leaves whatever was open untouched.
    active: lastValid,
    actions: READ_ONLY_ACTIONS,
    diagnostics: Object.freeze([profileFolderBridgeDiagnostic(code)]),
  });

  const resolveRoot = async (
    capability: WorkflowDesignerProfileFolderCapability,
  ): Promise<Uri | WorkflowDesignerProfileFolderResult> => {
    const folders = workspace.workspaceFolders;
    if (folders === undefined || folders.length === 0) {
      return failed(DESIGNER_PROFILE_FOLDER_NO_WORKSPACE, capability);
    }
    if (folders.length === 1) return folders[0]!.uri;
    let picked: Readonly<{ uri: Uri }> | undefined;
    try {
      picked = await window.showWorkspaceFolderPick();
    } catch {
      picked = undefined;
    }
    if (picked === undefined) {
      return failed(DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED, capability);
    }
    return picked.uri;
  };

  const runOpen = async (): Promise<WorkflowDesignerProfileFolderResult> => {
    releaseOpen();
    const hasWorkspaceFs = typeof workspace.fs?.readFile === 'function';
    const baseCapability: WorkflowDesignerProfileFolderCapability = Object.freeze({
      workspaceFs: hasWorkspaceFs,
      writable: false,
      trusted: !isRefused(workspace.isTrusted),
    });
    const resolved = await resolveRoot(baseCapability);
    if (typeof resolved === 'object' && 'ok' in resolved) return resolved;
    const root = resolved;

    // The delegation table, and the ONLY place this package touches a filesystem. Epic 2 owns every
    // decision about WHAT to read; the host owns HOW.
    const workspaceFs = Object.freeze({
      stat: async (uri: Uri) => await workspace.fs.stat(uri),
      readDirectory: async (uri: Uri) => await workspace.fs.readDirectory(uri),
      readFile: async (uri: Uri) => await workspace.fs.readFile(uri),
      createDirectory: async (uri: Uri) => {
        await workspace.fs.createDirectory(uri);
      },
      writeFile: async (uri: Uri, content: Uint8Array) => {
        await workspace.fs.writeFile(uri, content);
      },
      delete: async (
        uri: Uri,
        deleteOptions?: Readonly<{ recursive?: boolean; useTrash?: boolean }>,
      ) => {
        await workspace.fs.delete(uri, deleteOptions);
      },
    });
    const joinUri = (base: Uri, ...segments: readonly string[]): Uri =>
      vscode.Uri.joinPath(base, ...segments);

    const adapter = createWorkspaceFsProfileFolderAdapter<Uri>({
      workspaceFs,
      joinUri,
      ...(options.digest === undefined ? {} : { digest: options.digest }),
    });
    const opened = await adapter.open({ root, lastValid });

    // ⛔ Writability and trust are resolved AFTER the read, per root, per session — never at
    // activation. `canUseWorkspaceFs` is the coarse host fact and hides the command; these two are
    // the per-root facts and disable saving WITH an explanation. Two layers, not one.
    const trusted = !isRefused(workspace.isTrusted);
    const hostWritable = !isRefused(workspace.fs.isWritableFileSystem?.(root.scheme));
    const writable = opened.ok && hostWritable && trusted;
    const capability: WorkflowDesignerProfileFolderCapability = Object.freeze({
      workspaceFs: hasWorkspaceFs,
      writable: hostWritable,
      trusted,
    });

    // ⛔ TWO INDEPENDENT FACTS, TWO INDEPENDENT DIAGNOSTICS — not an `if/else if`.
    //
    // A chain reported only the trust one on a workspace that is BOTH untrusted and read-only, so
    // the user was told trust was the fix, granted trust, re-ran the command and still could not
    // save. Granting trust does not make `vscode-vfs:` writable and making a filesystem writable
    // does not trust a workspace; whichever is true is stated.
    const degradation: ProfileFolderDiagnostic[] = [];
    if (opened.ok && !trusted) {
      degradation.push(profileFolderBridgeDiagnostic(DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED));
    }
    if (opened.ok && !hostWritable) {
      degradation.push(profileFolderBridgeDiagnostic(DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY));
    }

    if (!opened.ok) {
      return Object.freeze({
        ok: false as const,
        root,
        writable: false,
        capability,
        view: opened.view,
        active: opened.active,
        actions: READ_ONLY_ACTIONS,
        diagnostics: opened.diagnostics,
      });
    }

    lastValid = opened.active;

    if (!writable) {
      // No publication port, no save session, NO WATCHER. A read-only host must record no write and
      // no registration at all, so the absence is structural rather than a guard somebody can drop.
      lastResult = Object.freeze({
        ok: true as const,
        root,
        writable: false,
        capability,
        view: opened.view,
        active: opened.active,
        actions: READ_ONLY_ACTIONS,
        diagnostics: Object.freeze([...opened.diagnostics, ...degradation]),
      });
      return lastResult;
    }

    const publication = createWorkspaceFsProfileFolderAtomicPublicationPort<Uri>({
      root,
      workspaceFs,
      joinUri,
      loaded: opened.active,
      ...(options.digest === undefined ? {} : { digest: options.digest }),
    });
    const session: ProfileFolderAtomicSaveSession = await createProfileFolderAtomicSaveSession({
      loaded: opened.active,
      publication,
      ...(options.digest === undefined ? {} : { digest: options.digest }),
    });

    // The one thing Epic 2 could not supply: `refresh()` is the external-change re-inspection, and
    // nothing in the playground package watches a filesystem. `RelativePattern` keeps the base URI,
    // so the glob is scoped to THIS root — a bare string glob would watch every folder in a
    // multi-root workspace and refresh this session for another folder's edit.
    const watcher = workspace.createFileSystemWatcher(new vscode.RelativePattern(root, '**/*'));
    // ⛔ The bridge's OWN writes are not external changes. The root-wide glob matches the
    // publication port's private directory too, so staging a file and committing a manifest would
    // each refresh the session against itself. Compared as an opaque PREFIX of the URI's own string form — this is a
    // comparison, never IO, and it reads no `fsPath` and no path separator of its own.
    const privatePrefix = vscode.Uri
      .joinPath(root, PUBLICATION_PRIVATE_DIRECTORY)
      .toString();
    const onEvent = (event: { toString(): string }) => {
      if (String(event).startsWith(privatePrefix)) return;
      // ⛔ `.catch` is not decoration: this handler is fire-and-forget by construction (a host
      // cannot await a watcher callback), so a rejecting `refresh()` would be an unhandled
      // rejection in the extension host. `refresh()` already reports its own failures on the view.
      void Promise.resolve(session.refresh()).catch(() => undefined);
    };
    openDisposables = [
      watcher.onDidCreate(onEvent as (event: never) => unknown),
      watcher.onDidChange(onEvent as (event: never) => unknown),
      watcher.onDidDelete(onEvent as (event: never) => unknown),
      watcher,
      { dispose: () => session.dispose() },
    ];

    lastResult = Object.freeze({
      ok: true as const,
      root,
      writable: true,
      capability,
      view: opened.view,
      active: opened.active,
      actions: WRITABLE_ACTIONS,
      session,
      diagnostics: opened.diagnostics,
    });
    return lastResult;
  };

  /**
   * ⛔ ONE OPEN AT A TIME, queued — the Story 4.2 lifecycle's discipline, for the same reason.
   *
   * `runOpen` starts by releasing the previous open's disposables and ends by installing its own,
   * so two overlapping calls interleave: the second's `releaseOpen()` runs while the first is still
   * awaiting its adapter, and the first then overwrites `openDisposables` with a watcher and a
   * session nobody will ever dispose — while a caller still holding the first result has had its
   * session torn down underneath it. Serializing makes the second open begin only once the first
   * has finished installing, which is the state `releaseOpen` is written against.
   */
  let queue: Promise<unknown> = Promise.resolve();
  const open = (): Promise<WorkflowDesignerProfileFolderResult> => {
    const next = queue.then(guardedOpen, guardedOpen);
    // The queue tracks COMPLETION, not success: a rejected link must not poison every later open.
    queue = next.catch(() => undefined);
    return next;
  };

  /**
   * ⛔ `open()` ANSWERS, IT DOES NOT THROW.
   *
   * Story 2.7's adapter catches its own read failures, but everything around it can still reject —
   * `createFileSystemWatcher` on a host with no watcher for the scheme, the save session's opening
   * inspection, a `workspace.fs` that answers `ENOPRO` because a virtual provider went away. A
   * rejection from a command handler surfaces as an editor error notification with a raw message in
   * it; a typed failure result is what every other row of this story's matrix returns.
   */
  const guardedOpen = async (): Promise<WorkflowDesignerProfileFolderResult> => {
    try {
      return await runOpen();
    } catch {
      releaseOpen();
      return failed(DESIGNER_PROFILE_FOLDER_READ_FAILED, Object.freeze({
        workspaceFs: typeof workspace.fs?.readFile === 'function',
        writable: false,
        trusted: !isRefused(workspace.isTrusted),
      }));
    }
  };

  return Object.freeze({ open, current: () => lastResult, dispose: disposeBridge });
};
