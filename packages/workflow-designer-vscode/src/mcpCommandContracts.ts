/**
 * Story 4.5 — the frozen vocabulary of the three MCP / Guidelines capability ports.
 *
 * ⚠️ BUILTIN-FREE AND `vscode`-FREE BY CONTRACT, exactly like `profileCommandContracts.ts`: this
 * module is re-exported from `src/index.ts`, imported by `src/guidelinesView.ts` and therefore
 * reached from `extension.browser.ts`, so `scripts/check-web-bundle.mjs` and
 * `test/webHostPurity.spec.ts` both scan it.
 *
 * ⛔ THE MCP RESULT TYPES ARRIVE THROUGH `import type`, AND ONLY THROUGH `import type`.
 * `@beehexa/workflow-designer-mcp`'s root entry pulls `node:child_process`, `node:fs`,
 * `node:crypto`, `node:path`, `node:url`, `node:events` and `node:util`, and the package declares
 * `hexasync.host: "node"` — which makes those builtins INVISIBLE to the web guard's source scan
 * (`webSafeClosure`). A value import here would typecheck, build, pass the source scan, and fail
 * only in `dist/extension.browser.js`. `import type` erases at compile time and reaches no bundle;
 * `mcpBridge.node.ts` is the one module that may take the values, lazily, at call time.
 *
 * ⛔ THE FOUR CODES HERE ARE EXTENSION-LOCAL ON PURPOSE and must not be added to the model's
 * `designerDiagnosticCatalog.ts`. Story 4.1 set that precedent with
 * `DESIGNER_RELEASE_COHORT_INCOMPATIBLE` and 4.2–4.4 followed it, and
 * `workflow-designer-docs`'s `canonicalGuidelines.spec.ts` requires every catalog code to be claimed
 * by a documentation topic. "This command was given no target", "this target is not a local file",
 * "no folder is open in this window" and "the MCP package could not be loaded in this host" are host
 * facts about a COMMAND INVOCATION, not profile-authoring facts, so none of them has a topic.
 *
 * ⛔ EVERY OTHER CODE THESE COMMANDS CAN CARRY IS PASSED THROUGH UNCHANGED. The
 * `DESIGNER_MCP_CLIENT_*` and `DESIGNER_MCP_DOCTOR_*` diagnostics come from
 * `generateWorkflowDesignerMcpRegistration`, `installWorkflowDesignerMcpRegistration` and
 * `runWorkflowDesignerMcpDoctor`; `DESIGNER_GUIDELINE_TOPIC_NOT_FOUND` is
 * `canonicalTopicNotFoundDiagnostic` itself. Nothing here reinterprets, re-wraps, re-orders or
 * re-severities one of them.
 */
import { DESIGNER_DIAGNOSTIC_SCHEMA_VERSION } from '@beehexa/workflow-designer-profile/internal/release-identity';
import type { DesignerDiagnostic } from '@beehexa/workflow-designer-core';
import type {
  WorkflowDesignerMcpDoctorReport,
  WorkflowDesignerMcpRegistrationInstallResult,
  WorkflowDesignerMcpRegistrationResult,
} from '@beehexa/workflow-designer-mcp';
import type { WorkflowDesignerCommandId } from './contracts.js';

/** `install: true` was requested, or Doctor was run, without a configuration target. */
export const DESIGNER_MCP_COMMAND_NO_TARGET =
  'DESIGNER_MCP_COMMAND_NO_TARGET' as const;
/**
 * The target exists but is not an absolute path on THIS machine's filesystem.
 *
 * `installWorkflowDesignerMcpRegistration` opens, locks, stages and renames through `node:fs`, so a
 * `vscode-vfs://` or `vscode-remote://` target names a file only the editor's own provider can see.
 * Refused BEFORE the package is loaded, because handing such a path to the installer would either
 * fail obscurely or — worse — write to a same-named local path that is a different file.
 */
export const DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL =
  'DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL' as const;
/** Doctor measures workspace access, so it has nothing to measure with no folder open. */
export const DESIGNER_MCP_COMMAND_NO_WORKSPACE =
  'DESIGNER_MCP_COMMAND_NO_WORKSPACE' as const;
/**
 * `await import('@beehexa/workflow-designer-mcp')` failed.
 *
 * The package's root entry reads its own manifest with a top-level `readFileSync` and THROWS when
 * the version is missing, so a packaging accident is a real possibility. It degrades one command
 * rather than killing activation for the whole registered command surface — which is why the import
 * is lazy and inside the handler rather than at module scope.
 */
export const DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE =
  'DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE' as const;
/**
 * The package RESOLVED and then threw — a distinct fact from not being there at all.
 *
 * ⛔ RESOLUTION FAILURE AND EXECUTION FAILURE ARE NOT THE SAME DIAGNOSIS, and collapsing them is
 * what makes a failure dishonest: `_PACKAGE_UNAVAILABLE` says "this host does not carry the MCP
 * package" (the recorded Story 4.6 residual, whose fix is to ship it), while this one says "it is
 * here and it is broken" — a corrupt manifest, a bad `JSON.parse`, a missing transitive — whose fix
 * is a reinstall. It also covers a throw out of any canonical function, so a command answers a typed
 * refusal rather than rejecting with a raw exception.
 */
export const DESIGNER_MCP_COMMAND_PACKAGE_FAILED =
  'DESIGNER_MCP_COMMAND_PACKAGE_FAILED' as const;
/**
 * The target exists and is local, but its BYTES could not be read — `EACCES`, `EISDIR`, `EIO`.
 *
 * ⛔ NOT `'absent'`. The extension's one contribution to installation is the `expectedTargetSha256`
 * compare-and-swap input, and `'absent'` is the installer's sentinel for "there is no file here",
 * which makes it the one value that DISARMS the swap. Mapping a permission error onto it would ask
 * the installer to create a file over one it could not read. Only `ENOENT` is absence.
 */
export const DESIGNER_MCP_COMMAND_TARGET_UNREADABLE =
  'DESIGNER_MCP_COMMAND_TARGET_UNREADABLE' as const;

export const WORKFLOW_DESIGNER_MCP_COMMAND_DIAGNOSTIC_CODES = Object.freeze([
  DESIGNER_MCP_COMMAND_NO_TARGET,
  DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL,
  DESIGNER_MCP_COMMAND_NO_WORKSPACE,
  DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE,
  DESIGNER_MCP_COMMAND_PACKAGE_FAILED,
  DESIGNER_MCP_COMMAND_TARGET_UNREADABLE,
] as const);

export type WorkflowDesignerMcpCommandCode =
  typeof WORKFLOW_DESIGNER_MCP_COMMAND_DIAGNOSTIC_CODES[number];

/**
 * ⛔ ONE FIXED SENTENCE PER CODE, interpolating nothing.
 *
 * A safe message is what reaches a log. A target path, a workspace name or an exception message
 * would name a machine or a file; `vscode-remote://ssh-remote+box/...` names a host.
 */
export const WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS: Readonly<
  Record<WorkflowDesignerMcpCommandCode, string>
> = Object.freeze({
  // ⛔ NAMES THE ARGUMENT. Story 4.5 shows no file picker — `showOpenDialog` is not even in the test
  // stub — so a target arrives as a command argument and a refusal that did not say so would leave a
  // user in the palette with no next step.
  [DESIGNER_MCP_COMMAND_NO_TARGET]:
    'Supply the MCP client configuration file as this command’s target.',
  [DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL]:
    'MCP client configuration can only be written to a local file on this machine.',
  [DESIGNER_MCP_COMMAND_NO_WORKSPACE]:
    'Open a workspace folder before running the Workflow Designer MCP doctor.',
  [DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE]:
    'The bundled Workflow Designer MCP package could not be loaded in this extension host.',
  [DESIGNER_MCP_COMMAND_PACKAGE_FAILED]:
    'The bundled Workflow Designer MCP package failed while handling this command.',
  [DESIGNER_MCP_COMMAND_TARGET_UNREADABLE]:
    'The MCP client configuration file exists but could not be read.',
});

/**
 * ⛔ AN EXHAUSTIVE RECORD, NOT A CHAIN OF `if`s — the discipline `RESOLUTIONS` in
 * `profileFolderBridgeContracts.ts` established: keyed by the code UNION, a fifth code added later
 * is a type error at the point it is added rather than a silently wrong resolution inherited from an
 * unguarded `else`.
 */
const RESOLUTIONS: Readonly<Record<WorkflowDesignerMcpCommandCode, string>> = Object.freeze({
  [DESIGNER_MCP_COMMAND_NO_TARGET]: 'supply-config-target',
  [DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL]: 'use-local-config-target',
  [DESIGNER_MCP_COMMAND_NO_WORKSPACE]: 'open-workspace-folder',
  [DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE]: 'reinstall-the-extension',
  [DESIGNER_MCP_COMMAND_PACKAGE_FAILED]: 'reinstall-the-extension',
  [DESIGNER_MCP_COMMAND_TARGET_UNREADABLE]: 'check-config-file-permissions',
});

/**
 * Built exactly like `profileCommandDiagnostic`, down to the `id` derivation, so the extension-local
 * diagnostic families are indistinguishable in shape from a canonical one and a consumer needs no
 * special case.
 */
export const mcpCommandDiagnostic = (
  code: WorkflowDesignerMcpCommandCode,
): DesignerDiagnostic => {
  const safeDetails = Object.freeze({ adapter: 'mcp-command', action: RESOLUTIONS[code] });
  const sourcePath = Object.freeze(['$']);
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:mcp-command:${JSON.stringify([code, sourcePath, safeDetails])}`,
    code,
    severity: 'warning' as const,
    phase: 'compatibility' as const,
    workflowPath: Object.freeze([]),
    sourcePath,
    safeMessage: WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS[code],
    safeDetails,
  }) as DesignerDiagnostic;
};

/** The two frozen Story 4.1 command IDs the Node-only MCP bridge binds. */
export const WORKFLOW_DESIGNER_MCP_COMMAND_IDS = Object.freeze([
  'beehexa.workflowDesigner.registerMcp',
  'beehexa.workflowDesigner.runMcpDoctor',
] as const);

export type WorkflowDesignerMcpCommandId =
  typeof WORKFLOW_DESIGNER_MCP_COMMAND_IDS[number];

/** The frozen Story 4.1 command ID the web-safe Guidelines view binds. */
export const WORKFLOW_DESIGNER_GUIDELINES_COMMAND_ID =
  'beehexa.workflowDesigner.openGuidelines' as const;

export type WorkflowDesignerGuidelinesCommandId =
  typeof WORKFLOW_DESIGNER_GUIDELINES_COMMAND_ID;

/**
 * ⛔ A COMPILE-TIME PROOF, NOT A COMMENT. The three IDs above are a subset of the frozen
 * `contracts.ts` union; a typo here fails the build instead of shipping a command that is registered
 * under one name and bound under another.
 */
const _assertMcpCommandIds: readonly WorkflowDesignerCommandId[] = [
  ...WORKFLOW_DESIGNER_MCP_COMMAND_IDS,
  WORKFLOW_DESIGNER_GUIDELINES_COMMAND_ID,
];
void _assertMcpCommandIds;

/**
 * What `registerMcp` and `runMcpDoctor` answer.
 *
 * ⛔ THE THREE PAYLOAD FIELDS ARE THE CANONICAL PACKAGE'S OWN FROZEN OBJECTS, returned untouched —
 * that is the whole of this story's "the same client matrix and validation" claim, and
 * `mcpGuidelines.atdd.spec.ts` proves it by calling the package's functions directly in the same
 * spec and comparing field for field.
 *
 * ⛔ `ok` MEANS THREE DIFFERENT THINGS, AND THE THREE RULES ARE WRITTEN DOWN HERE RATHER THAN
 * NORMALISED AWAY. Each command answers "did the canonical operation I actually ran succeed?", and
 * the three operations have three different success states — flattening them would force this module
 * to re-interpret a canonical `status`, which is the one thing it may not do:
 *
 * | call | `ok` is | why |
 * |------|---------|-----|
 * | `registerMcp` without `install` | `registration.status !== 'unsupported'` | `manual` IS a success: `generic-stdio` gets a usable launch descriptor and no error diagnostic. Only `unsupported` produced nothing. |
 * | `registerMcp` with `install: true` | `install.status === 'installed'` | the installer's own two-valued verdict; `rejected` is a failure however good the registration was. |
 * | `runMcpDoctor` | `report.status === 'healthy'` | the report's own three-valued status; `could-not-measure` is not a pass. |
 *
 * A caller that needs more than "did this work" reads the canonical field — `registration.status`,
 * `install.status`, `report.status` — which is always present alongside.
 *
 * `diagnostics` is `readonly unknown[]` deliberately: the canonical MCP diagnostics
 * (`WorkflowDesignerMcpDiagnostic`, with its own `topicId` field) and the four extension-local
 * `DesignerDiagnostic`s above are different shapes, and narrowing to either would force a re-wrap of
 * the other — which is exactly the mutation this story forbids.
 */
export type WorkflowDesignerMcpCommandResult = Readonly<{
  ok: boolean;
  command: WorkflowDesignerMcpCommandId;
  registration?: WorkflowDesignerMcpRegistrationResult;
  install?: WorkflowDesignerMcpRegistrationInstallResult;
  report?: WorkflowDesignerMcpDoctorReport;
  /**
   * ⛔ PRESENT ONLY WHEN IT IS TRUE, and never on `runMcpDoctor`.
   *
   * An ANNOTATION, not a status: `ok`, `registration`, `install` and `diagnostics` are untouched when
   * it is set, because the canonical registration genuinely succeeded. It says one extra thing the
   * canonical generator cannot know — that THIS editor already carries the same server through
   * `contributes.mcpServerDefinitionProviders`, so the configuration just generated would be a
   * duplicate row. See `WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID`.
   *
   * ⚠️ OPTIONAL AND ABSENT BY DEFAULT, deliberately: `mcpGuidelines.atdd.spec.ts` compares
   * `result.registration` field-for-field with the canonical generator over EVERY shipped client id,
   * and a field added to the canonical sub-objects would break that proof. This one hangs off the
   * extension's own envelope instead.
   */
  nativeProviderDuplicate?: true;
  diagnostics: readonly unknown[];
}>;

/**
 * What `openGuidelines` answers.
 *
 * `content` and `canonicalHash` come from `renderGuidelines` — the ONE renderer in
 * `@beehexa/workflow-designer-docs` — and `relatedTopicIds` / `relatedDiagnosticCodes` are the
 * addressed `TopicDocument`'s own arrays, by reference. Every string in either of them is itself a
 * valid argument to this same command; that is what makes "related diagnostic topics are directly
 * accessible" a resolution rule rather than a link widget.
 *
 * ⚠️ `topicId` CARRIES THE REQUESTED IDENTIFIER EVEN WHEN `ok` IS FALSE. The canonical
 * `canonicalTopicNotFoundDiagnostic` is a fixed object with an empty `safeDetails` and must not be
 * edited, so it cannot say WHICH id missed; without this field neither the caller nor a log could
 * tell `openGuidelines('nope')` from `openGuidelines('also-nope')`.
 */
export type WorkflowDesignerGuidelinesResult = Readonly<{
  ok: boolean;
  topicId?: string;
  content: string;
  canonicalHash: string;
  topicIds: readonly string[];
  relatedTopicIds: readonly string[];
  relatedDiagnosticCodes: readonly string[];
  diagnostics: readonly DesignerDiagnostic[];
}>;

/**
 * ⛔ THE NATIVE MCP SERVER DEFINITION PROVIDER — its id, its label, and the ONE client the native
 * provider makes redundant.
 *
 * These are plain strings and this module is web-scanned, which is exactly why they live here rather
 * than in `mcpProvider.node.ts`: the manifest assertion in `extensionInstallation.atdd.spec.ts` and
 * the Node-only provider both need them, and a web-scanned spec may not import a `.node.ts` module.
 * The same split `src/lib/mcpServerPath.ts` makes in the sibling root extension, for the same reason.
 */

/** `contributes.mcpServerDefinitionProviders[].id`. */
export const WORKFLOW_DESIGNER_MCP_PROVIDER_ID = 'beehexa.workflowDesignerMcp' as const;

/** The label a user sees in the editor's MCP servers list. Folder-qualified only in a multi-root window. */
export const WORKFLOW_DESIGNER_MCP_SERVER_LABEL = 'Beehexa Workflow Designer MCP Server' as const;

/**
 * ⛔ THE CLIENT THE NATIVE PROVIDER DUPLICATES, and the reason `registerMcp` now annotates instead of
 * silently writing a second row.
 *
 * VERIFIED, not assumed. `workflowDesignerMcpClientProfiles` marks `vscode-copilot` as
 * `support: 'supported'` with `format: 'json-servers'` and `configLocations` naming VS Code's own
 * `mcp.json`, so `registerMcp({ clientId: 'vscode-copilot', install: true })` writes a
 * `beehexa-workflow-designer` entry into the very file the editor reads — while
 * `contributes.mcpServerDefinitionProviders` already offers the same server, launched from the same
 * `process.execPath` + `dist/stdio.js` descriptor. The user sees TWO rows for one server, and the
 * hand-written one does not follow the extension's version.
 *
 * ⚠️ THE CAPABILITY IS NOT REMOVED. `vscode-copilot` is one of only two `supported` rows in the
 * canonical matrix — the one with five pieces of recorded evidence behind it — and
 * `mcpGuidelines.atdd.spec.ts` asserts, exhaustively over every shipped client id, that this
 * extension's answer is field-for-field the canonical generator's. Refusing the id here would make
 * that equivalence false and would also strand a user on an editor older than the provider API, or
 * on a second VS Code install, with no way to configure it at all. So the registration is unchanged
 * and the caller is TOLD, which is the smaller claim and the honest one.
 */
export const WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID = 'vscode-copilot' as const;

/**
 * ⛔ ONE FIXED SENTENCE, interpolating nothing — the same rule as
 * `WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS`.
 */
export const WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_WARNING =
  'This editor already offers the Beehexa Workflow Designer MCP server natively, so writing VS Code '
  + 'MCP configuration adds a second, duplicate entry for the same server.';
