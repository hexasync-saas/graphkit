/**
 * The frozen Story 4.3 profile-folder-bridge vocabulary.
 *
 * ⚠️ Builtin-free AND `vscode`-free by contract. The bridge, both entry points, the public entry and
 * the tests import THIS module, so it is scanned by `scripts/check-web-bundle.mjs` and by
 * `test/webHostPurity.spec.ts` exactly like `contracts.ts` and `playgroundBridgeContracts.ts`.
 *
 * ⛔ The three diagnostic codes are extension-local ON PURPOSE and must not be added to
 * `packages/workflow-designer-model/src/designerDiagnosticCatalog.ts` — Story 4.1 set that precedent
 * with `DESIGNER_RELEASE_COHORT_INCOMPATIBLE` and Story 4.2 followed it. `workflow-designer-docs`'s
 * `canonicalGuidelines.spec.ts` requires every catalog code to be claimed by a documentation topic's
 * `relatedDiagnosticCodes`, and "this host has no folder / cannot write / is not trusted" is a
 * host-operational fact rather than a profile-authoring one, so it has no topic to belong to.
 *
 * Every OTHER code a folder open can carry — `DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED`,
 * `DESIGNER_PROFILE_FOLDER_MEMBER_MISSING`, the Story 2.8 conflict set — is Epic 2's and is passed
 * through unchanged. Nothing here reinterprets one.
 */
import { DESIGNER_DIAGNOSTIC_SCHEMA_VERSION } from '@beehexa/workflow-designer-profile/internal/release-identity';
import type {
  LoadedProfileFolderWorkspace,
  ProfileFolderAtomicSaveSession,
  ProfileFolderDiagnostic,
  ProfileFolderView,
} from '@beehexa/workflow-designer-playground/profileFolderSession';

export const DESIGNER_PROFILE_FOLDER_NO_WORKSPACE =
  'DESIGNER_PROFILE_FOLDER_NO_WORKSPACE' as const;
export const DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY =
  'DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY' as const;
export const DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED =
  'DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED' as const;

export const WORKFLOW_DESIGNER_PROFILE_FOLDER_DIAGNOSTIC_CODES = Object.freeze([
  DESIGNER_PROFILE_FOLDER_NO_WORKSPACE,
  DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY,
  DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED,
] as const);

export type WorkflowDesignerProfileFolderDiagnosticCode =
  typeof WORKFLOW_DESIGNER_PROFILE_FOLDER_DIAGNOSTIC_CODES[number];

/**
 * ⛔ NOT A NEW CODE. `DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED` is Story 2.7's, and it already lives
 * in `packages/workflow-designer-model/src/designerDiagnosticCatalog.ts`. It is restated here only
 * because the playground exports the code's *behaviour* (the browser picker path) and not the
 * string, and the `vscode` folder pick is the same user act with the same answer. The message and
 * the resolution below are copied from `profileFolderAdapters.ts` verbatim so the two cannot drift
 * into two different explanations of one cancellation.
 */
export const DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED =
  'DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED' as const;

/**
 * ⛔ ALSO NOT A NEW CODE — Story 2.7's, restated for the same reason as the one above.
 *
 * It is what a folder open answers when the HOST itself refuses the read: `ENOPRO` from a virtual
 * filesystem whose provider has gone, an `EACCES` from a mounted volume, a workspace folder deleted
 * between the pick and the stat. Story 2.7 already emits it from inside the adapter; the bridge
 * needs it for the failures that happen AROUND the adapter — building the save session, registering
 * the watcher — which would otherwise escape `open()` as a rejection instead of a typed result.
 */
export const DESIGNER_PROFILE_FOLDER_READ_FAILED =
  'DESIGNER_PROFILE_FOLDER_READ_FAILED' as const;

export type WorkflowDesignerProfileFolderBridgeCode =
  | WorkflowDesignerProfileFolderDiagnosticCode
  | typeof DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED
  | typeof DESIGNER_PROFILE_FOLDER_READ_FAILED;

/**
 * ⛔ ONE FIXED SENTENCE PER CODE. A safe message may never interpolate a workspace folder name, a
 * URI, a scheme or an exception: this record is the thing that gets written to a log, and a
 * `vscode-remote://ssh-remote+box/...` root names a machine.
 */
export const WORKFLOW_DESIGNER_PROFILE_FOLDER_EXPLANATIONS: Readonly<
  Record<WorkflowDesignerProfileFolderBridgeCode, string>
> = Object.freeze({
  [DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED]: 'No profile folder was selected.',
  [DESIGNER_PROFILE_FOLDER_READ_FAILED]:
    'A canonical profile workspace member could not be read.',
  [DESIGNER_PROFILE_FOLDER_NO_WORKSPACE]:
    'Open a workspace folder before opening a profile folder.',
  [DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY]:
    'This workspace filesystem is read-only, so the profile folder opened without saving.',
  [DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED]:
    'This workspace is not trusted, so the profile folder opened without saving.',
});

/**
 * The per-root host facts that CANNOT be known at activation.
 *
 * `workspaceFs` is the coarse Story 4.1 capability (`canUseWorkspaceFs`); `writable` and `trusted`
 * are resolved inside the command, because a multi-root workspace can hold one writable and one
 * read-only root, and `canUseWorkspaceFs` reports neither. That is why there is no fourth context
 * key: a context key states one constant for the whole window, and writability is per root.
 *
 * ⚠️ SAMPLED AT OPEN, AND INVALIDATED ON A TRUST GRANT (2026-10-01). Every field here is derived
 * per root inside the command, never at activation. `writable` is still sampled once — a filesystem
 * provider's writability has no change event to subscribe to — but `trusted` no longer is: the bridge
 * subscribes to `onDidGrantWorkspaceTrust` and DISCARDS a cached read-only open when trust arrives,
 * so `current()` stops reporting a `DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED` the host has since
 * falsified and the next `Open Profile Folder` opens writable.
 *
 * ⛔ It INVALIDATES, it does not re-derive in place. The earlier design refused a subscription on the
 * ground that a live listener "would have to mutate or replace a result the caller may be mid-save
 * on", and that objection stands — which is why the handler only ever drops a `writable: false`
 * result, the one shape that by construction carries no save session and no watcher. A writable
 * result is never touched: it was already trusted, so a grant cannot invalidate it. See
 * `onTrustGranted` in `profileFolderBridge.ts`.
 */
export type WorkflowDesignerProfileFolderCapability = Readonly<{
  workspaceFs: boolean;
  writable: boolean;
  trusted: boolean;
}>;

/**
 * What the result offers the caller — NOT `ProfileFolderResolutionAction`, which is the Story 2.8
 * conflict vocabulary and is empty in the ordinary `saved` state. `save` is the affordance AC-4 is
 * about, so it has to be nameable on a freshly opened, never-conflicted folder.
 */
export const WORKFLOW_DESIGNER_PROFILE_FOLDER_ACTIONS = Object.freeze([
  'open',
  'save',
  'reload',
  'recover',
  'discard',
  'overwrite',
] as const);

export type WorkflowDesignerProfileFolderAction =
  typeof WORKFLOW_DESIGNER_PROFILE_FOLDER_ACTIONS[number];

/**
 * An OPAQUE root. `{ toString(): string }` is the whole of the contract deliberately: a `vscode.Uri`
 * satisfies it, and nothing downstream can read `fsPath`, split on a separator or branch on a scheme
 * through this type.
 */
export type WorkflowDesignerProfileFolderRoot = Readonly<{ toString(): string }>;

export type WorkflowDesignerProfileFolderResult = Readonly<{
  ok: boolean;
  root?: WorkflowDesignerProfileFolderRoot;
  writable: boolean;
  capability: WorkflowDesignerProfileFolderCapability;
  view: ProfileFolderView;
  active: LoadedProfileFolderWorkspace;
  actions: readonly WorkflowDesignerProfileFolderAction[];
  session?: ProfileFolderAtomicSaveSession;
  diagnostics: readonly ProfileFolderDiagnostic[];
}>;

/** The empty last-valid workspace a first open falls back to. Shared, frozen, never mutated. */
export const EMPTY_PROFILE_FOLDER_WORKSPACE: LoadedProfileFolderWorkspace = Object.freeze({
  files: Object.freeze([]),
  snapshot: Object.freeze({ revision: null, files: Object.freeze({}) }),
});

/**
 * ⛔ AN EXHAUSTIVE RECORD, NOT A CHAIN OF `if`s.
 *
 * The chain this replaces ended in an unguarded `return 'trust-this-workspace'`, so a fifth code
 * added later would have shipped "trust this workspace" as its user-facing resolution — silently,
 * with no compile error and no failing test. Keyed by the code UNION, a missing entry is a type
 * error at the point the code is added.
 */
const RESOLUTIONS: Readonly<Record<WorkflowDesignerProfileFolderBridgeCode, string>> = Object.freeze({
  [DESIGNER_PROFILE_FOLDER_NO_WORKSPACE]: 'open-a-workspace-folder',
  [DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY]: 'use-canonical-import-export',
  [DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED]: 'trust-this-workspace',
  [DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED]: 'choose-profile-folder',
  [DESIGNER_PROFILE_FOLDER_READ_FAILED]: 'check-folder-read-access',
});

export const profileFolderBridgeDiagnostic = (
  code: WorkflowDesignerProfileFolderBridgeCode,
): ProfileFolderDiagnostic => {
  const safeDetails = Object.freeze({ adapter: 'workspace-fs', action: RESOLUTIONS[code] });
  const sourcePath = Object.freeze(['$']);
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:profile-folder:${JSON.stringify([code, sourcePath, safeDetails])}`,
    code,
    severity: 'warning' as const,
    phase: 'compatibility' as const,
    workflowPath: Object.freeze([]),
    sourcePath,
    safeMessage: WORKFLOW_DESIGNER_PROFILE_FOLDER_EXPLANATIONS[code],
    safeDetails,
  }) as ProfileFolderDiagnostic;
};

/**
 * The open folder's facts, as `Show Status` states them (Story 4.2 v2, task 10).
 *
 * ⛔ A PROJECTION OF THIS FROZEN RESULT, not an addition to it. The result shape above has no
 * BOM-hash field and no watch-mode field, and this story deliberately does not add either: both are
 * DERIVED here — the BOM from the cohort the caller already holds, the watch mode from the one
 * structural fact that decides it.
 *
 * ⛔ `'watcher'` IS `session !== undefined`, and that is not a shortcut. `profileFolderBridge.ts`
 * builds the publication port, the save session and the watcher together on the writable branch and
 * returns BEFORE all three on the read-only one, so the presence of a session is the presence of a
 * watcher. A boolean kept beside them could drift; this cannot.
 *
 * ⛔ `root.toString()`, NEVER `fsPath`. A `vscode-remote://ssh-remote+box/...` root has no local
 * path, and the opaque form is the only one all four hosts can state.
 */
export const projectProfileFolderStatus = (
  result: WorkflowDesignerProfileFolderResult | undefined,
  bomHash: string,
): Readonly<Record<string, string>> | undefined => {
  if (result === undefined) return undefined;
  return Object.freeze({
    Workspace: result.root === undefined ? '(none)' : String(result.root),
    Revision: result.active.snapshot.revision === null
      ? 'none'
      : String(result.active.snapshot.revision),
    'Release BOM': bomHash,
    Watch: result.writable && result.session !== undefined ? 'watcher' : 'refresh-only',
    Writable: result.writable ? 'yes' : 'no',
  });
};
