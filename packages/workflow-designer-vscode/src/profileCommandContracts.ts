/**
 * Story 4.4 — the frozen profile-command vocabulary.
 *
 * ⚠️ Builtin-free AND `vscode`-free by contract, exactly like `profileFolderBridgeContracts.ts`:
 * this module is re-exported from `src/index.ts`, imported by `src/profileCommands.ts` and reached
 * from `extension.browser.ts`, so `scripts/check-web-bundle.mjs` and `test/webHostPurity.spec.ts`
 * both scan it.
 *
 * ⛔ THE CODES HERE ARE EXTENSION-LOCAL ON PURPOSE and must not be added to
 * `packages/workflow-designer-model/src/designerDiagnosticCatalog.ts`. Story 4.1 set that precedent
 * with `DESIGNER_RELEASE_COHORT_INCOMPATIBLE`, 4.2 and 4.3 followed it, and
 * `workflow-designer-docs`'s `canonicalGuidelines.spec.ts` requires every catalog code to be
 * claimed by a documentation topic. "No folder is open in this window", "this host gave the folder
 * no save session", "the user dismissed a modal" and "the open folder's members are not a
 * projectable exchange state" are host-operational facts about a COMMAND INVOCATION, not
 * profile-authoring facts, so none of them has a topic to belong to.
 *
 * ⛔ EVERY OTHER CODE A COMMAND CAN CARRY IS PASSED THROUGH UNCHANGED. The canonical
 * `DESIGNER_PROFILE_*` diagnostics come from `prepareDesignerProfileYamlImport`, the
 * `DESIGNER_BUNDLE_*` ones from the Story 2.9 exchange session, and the
 * `DESIGNER_PROFILE_FOLDER_*` ones from the Story 2.8 save session. Nothing here reinterprets,
 * re-wraps, re-orders or re-severities one of them.
 */
import { DESIGNER_DIAGNOSTIC_SCHEMA_VERSION } from '@beehexa/workflow-designer-profile/internal/release-identity';
import type { DesignerDiagnostic } from '@beehexa/workflow-designer-core';
import type {
  LoadedProfileFolderWorkspace,
  ProfileFolderResolutionAction,
  ProfileFolderWorkspaceStatus,
  ProfileSampleBundleArtifact,
  ProfileSampleBundleState,
} from '@beehexa/workflow-designer-playground/profileFolderSession';
import type { WorkflowDesignerCommandId } from './contracts.js';

/** No URI argument was supplied and no profile folder is open in this window. */
export const DESIGNER_PROFILE_COMMAND_NO_TARGET =
  'DESIGNER_PROFILE_COMMAND_NO_TARGET' as const;
/**
 * The folder opened WITHOUT a Story 2.8 save session.
 *
 * Story 4.3 returns `session: undefined` whenever the host filesystem is read-only or the workspace
 * is untrusted, and the absence is structural rather than a flag — so a command that must write has
 * nothing to write through. It is a distinct fact from `NO_TARGET`: a folder IS open, and
 * `validateProfile` and `exportProfile` keep working against it.
 */
export const DESIGNER_PROFILE_COMMAND_NO_SESSION =
  'DESIGNER_PROFILE_COMMAND_NO_SESSION' as const;
/** The conflict prompt was dismissed, so `resolve` was never called and nothing was written. */
export const DESIGNER_PROFILE_COMMAND_CANCELLED =
  'DESIGNER_PROFILE_COMMAND_CANCELLED' as const;
/**
 * The open folder's members could not be READ, or could not be projected onto a Story 2.9 exchange
 * state.
 *
 * ⛔ REPORTED RATHER THAN PAPERED OVER. A `samples/<id>.yaml` member this host did not write — a
 * hand-authored YAML sample, say — cannot be admitted as a bundle sample without a second YAML
 * parser, which this story may not add. Dropping such a member from the projection would be worse
 * than failing: `session.save` publishes the WHOLE folder, so a member missing from the candidate
 * is a member deleted from the folder. Export and import therefore refuse, and say so.
 */
export const DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE =
  'DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE' as const;

export const WORKFLOW_DESIGNER_PROFILE_COMMAND_DIAGNOSTIC_CODES = Object.freeze([
  DESIGNER_PROFILE_COMMAND_NO_TARGET,
  DESIGNER_PROFILE_COMMAND_NO_SESSION,
  DESIGNER_PROFILE_COMMAND_CANCELLED,
  DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE,
] as const);

export type WorkflowDesignerProfileCommandCode =
  typeof WORKFLOW_DESIGNER_PROFILE_COMMAND_DIAGNOSTIC_CODES[number];

/**
 * ⛔ ONE FIXED SENTENCE PER CODE, interpolating nothing.
 *
 * A safe message is what reaches a log. A workspace name, a URI, a scheme or an exception message
 * would name a machine or a path; a `vscode-remote://ssh-remote+box/...` root names a host.
 */
export const WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS: Readonly<
  Record<WorkflowDesignerProfileCommandCode, string>
> = Object.freeze({
  // ⛔ NAMES THE ARGUMENT, because a target is the ONLY way to give one of these commands a file.
  // Story 4.4's boundary is that the extension shows no file picker — targets arrive as command
  // arguments or from the open folder — so a refusal that did not say so left a user in the palette
  // with no next step at all.
  [DESIGNER_PROFILE_COMMAND_NO_TARGET]:
    'Supply a profile or bundle file as this command\u2019s target, or open a profile folder first.',
  [DESIGNER_PROFILE_COMMAND_NO_SESSION]:
    'This profile folder opened without saving, so it cannot be changed from the editor.',
  [DESIGNER_PROFILE_COMMAND_CANCELLED]:
    'The operation was cancelled, so nothing was written.',
  [DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE]:
    'The open profile folder could not be read as canonical profile and sample state.',
});

/**
 * ⛔ AN EXHAUSTIVE RECORD, NOT A CHAIN OF `if`s — the discipline `RESOLUTIONS` in
 * `profileFolderBridgeContracts.ts` enforces, for the same reason: keyed by the code UNION, a fifth
 * code added later is a type error at the point it is added rather than a silently wrong
 * user-facing resolution inherited from an unguarded `else`.
 */
const RESOLUTIONS: Readonly<Record<WorkflowDesignerProfileCommandCode, string>> = Object.freeze({
  [DESIGNER_PROFILE_COMMAND_NO_TARGET]: 'open-profile-folder',
  [DESIGNER_PROFILE_COMMAND_NO_SESSION]: 'use-canonical-import-export',
  [DESIGNER_PROFILE_COMMAND_CANCELLED]: 'run-the-command-again',
  [DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE]: 'check-profile-folder-members',
});

/**
 * Built exactly like `profileFolderBridgeDiagnostic`, down to the `id` derivation, so the two
 * extension-local diagnostic families are indistinguishable in shape from a canonical one and a
 * consumer needs no special case.
 */
export const profileCommandDiagnostic = (
  code: WorkflowDesignerProfileCommandCode,
  member?: Readonly<{ readonly file: string; readonly reason: string }>,
): DesignerDiagnostic => {
  const safeDetails = Object.freeze({ adapter: 'workspace-fs', action: RESOLUTIONS[code], ...member });
  const sourcePath = Object.freeze(member === undefined ? ['$'] : [member.file]);
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:profile-command:${JSON.stringify([code, sourcePath, safeDetails])}`,
    code,
    severity: 'warning' as const,
    phase: 'compatibility' as const,
    workflowPath: Object.freeze([]),
    sourcePath,
    safeMessage: member === undefined
      ? WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS[code]
      : `Profile folder member ${member.file} cannot be projected: ${member.reason}.`,
    safeDetails,
  }) as DesignerDiagnostic;
};

/** The four frozen Story 4.1 command IDs this story binds ports for. */
export const WORKFLOW_DESIGNER_PROFILE_COMMAND_IDS = Object.freeze([
  'beehexa.workflowDesigner.validateProfile',
  'beehexa.workflowDesigner.importProfile',
  'beehexa.workflowDesigner.exportProfile',
  'beehexa.workflowDesigner.reloadProfile',
] as const);

export type WorkflowDesignerProfileCommandId =
  typeof WORKFLOW_DESIGNER_PROFILE_COMMAND_IDS[number];

/**
 * ⛔ A COMPILE-TIME PROOF, NOT A COMMENT. The four IDs above are a subset of the frozen
 * `contracts.ts` union; a typo here fails the build instead of shipping a command that is
 * registered under one name and bound under another.
 */
const _assertProfileCommandIds: readonly WorkflowDesignerCommandId[] =
  WORKFLOW_DESIGNER_PROFILE_COMMAND_IDS;
void _assertProfileCommandIds;

/**
 * What a profile command answers.
 *
 * `active` is a union because the two write paths publish different things: `importProfile`
 * publishes a Story 2.9 exchange state, `reloadProfile` republishes the Story 2.8 view's folder
 * workspace. Neither is re-shaped into the other — a command reports what the session it drove
 * actually returned.
 */
export type WorkflowDesignerProfileCommandActiveState =
  | ProfileSampleBundleState
  | LoadedProfileFolderWorkspace;

export type WorkflowDesignerProfileCommandResult = Readonly<{
  ok: boolean;
  command: WorkflowDesignerProfileCommandId;
  cancelled?: boolean;
  status?: ProfileFolderWorkspaceStatus;
  /** The Story 2.8 vocabulary, never a parallel one. Empty whenever no resolution is pending. */
  actions: readonly ProfileFolderResolutionAction[];
  diagnostics: readonly DesignerDiagnostic[];
  artifact?: ProfileSampleBundleArtifact;
  active?: WorkflowDesignerProfileCommandActiveState;
}>;
