import type { ExtensionContext } from 'vscode';
import {
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
} from './activation.js';
import { observeWorkflowDesignerHostFacts } from './observeHost.js';

export {
  WORKFLOW_DESIGNER_CAPABILITY_KEYS,
  WORKFLOW_DESIGNER_COMMANDS,
  WORKFLOW_DESIGNER_EXTENSION_ID,
  WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC,
  workflowDesignerExtensionContract,
  type WorkflowDesignerCapabilityKey,
  type WorkflowDesignerCommandDescriptor,
  type WorkflowDesignerCommandId,
} from './contracts.js';
export {
  resolveWorkflowDesignerHostCapabilities,
  type WorkflowDesignerHostCapabilities,
  type WorkflowDesignerHostFacts,
} from './hostCapabilities.js';
export {
  WORKFLOW_DESIGNER_COMPONENT_KEYS,
  WORKFLOW_DESIGNER_PROTOCOL_KEYS,
  evaluateWorkflowDesignerReleaseCohort,
  type WorkflowDesignerComponentKey,
  type WorkflowDesignerProtocolKey,
  type WorkflowDesignerReleaseCohort,
  type WorkflowDesignerReleaseCohortDiagnostic,
  type WorkflowDesignerReleaseCohortMismatchDetails,
  type WorkflowDesignerVersionStatus,
} from './releaseCohort.js';
export {
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  registerWorkflowDesignerShutdownHook,
  setWorkflowDesignerPlaygroundRunning,
  type WorkflowDesignerActivationOptions,
  type WorkflowDesignerCapabilityPorts,
  type WorkflowDesignerCommandUnavailable,
  type WorkflowDesignerExtensionApi,
  type WorkflowDesignerUnavailableReason,
} from './activation.js';
// ⚠️ CONTRACTS AND PURE POLICY ONLY. `index.ts` is bundled `platform: 'node'` but it is SCANNED by
// the web guard, so the two `.node.ts` bridge modules must never be re-exported from here — they
// would put `child_process` and `node:http` on a path the browser bundle can reach.
export {
  DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED,
  DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED,
  DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT,
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_PORT,
  WORKFLOW_DESIGNER_PLAYGROUND_DIAGNOSTIC_CODES,
  WORKFLOW_DESIGNER_PLAYGROUND_REJECTION_REASONS,
  playgroundBridgeDiagnostic,
  type WorkflowDesignerPlaygroundDiagnostic,
  type WorkflowDesignerPlaygroundDiagnosticCode,
  type WorkflowDesignerPlaygroundOpenResult,
  type WorkflowDesignerPlaygroundReadiness,
  type WorkflowDesignerPlaygroundRejectionReason,
  type WorkflowDesignerPlaygroundStartResult,
  type WorkflowDesignerPlaygroundState,
  type WorkflowDesignerPlaygroundStopResult,
} from './playgroundBridgeContracts.js';
export {
  WORKFLOW_DESIGNER_PLAYGROUND_BOOTSTRAP_PATH,
  WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE,
  WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS,
  buildBootstrapUri,
  constantTimeEquals,
  evaluateBridgeRequest,
  readSessionCookie,
  resolveAssetPath,
  type WorkflowDesignerPlaygroundDecision,
  type WorkflowDesignerPlaygroundRejection,
  type WorkflowDesignerPlaygroundRequestFacts,
  type WorkflowDesignerPlaygroundTokenRecord,
} from './playgroundBridgePolicy.js';
export {
  WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS,
  WORKFLOW_DESIGNER_PLAYGROUND_RESTART_JITTER_RATIO,
  WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER,
  WORKFLOW_DESIGNER_PLAYGROUND_START_TIMEOUT_MS,
  createWorkflowDesignerPlaygroundLifecycle,
  jitteredRestartDelay,
  type WorkflowDesignerPlaygroundChild,
  type WorkflowDesignerPlaygroundClock,
  type WorkflowDesignerPlaygroundEntropy,
  type WorkflowDesignerPlaygroundLifecycle,
  type WorkflowDesignerPlaygroundLifecyclePorts,
  type WorkflowDesignerPlaygroundShutdownLadder,
} from './playgroundLifecycle.js';
export {
  DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY,
  DESIGNER_PROFILE_FOLDER_NO_WORKSPACE,
  DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED,
  DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED,
  EMPTY_PROFILE_FOLDER_WORKSPACE,
  WORKFLOW_DESIGNER_PROFILE_FOLDER_ACTIONS,
  WORKFLOW_DESIGNER_PROFILE_FOLDER_DIAGNOSTIC_CODES,
  WORKFLOW_DESIGNER_PROFILE_FOLDER_EXPLANATIONS,
  profileFolderBridgeDiagnostic,
  type WorkflowDesignerProfileFolderAction,
  type WorkflowDesignerProfileFolderBridgeCode,
  type WorkflowDesignerProfileFolderCapability,
  type WorkflowDesignerProfileFolderDiagnosticCode,
  type WorkflowDesignerProfileFolderResult,
  type WorkflowDesignerProfileFolderRoot,
} from './profileFolderBridgeContracts.js';
/**
 * ⛔ `profileFolderBridge.ts` IS DELIBERATELY NOT RE-EXPORTED HERE, and the reason is measured.
 *
 * It is builtin-free, so unlike the two `.node.ts` playground modules above it would be SAFE on a
 * path the browser bundle can reach — the web guard stays green either way. What it is not is
 * cheap: it reaches `@beehexa/workflow-designer-playground`, which is where the folder reader and
 * the atomic save session live. Re-exporting it put that whole graph behind `import('../index.js')`
 * and pushed Story 4.1's first
 * `extensionInstallation.atdd.spec.ts` case — which is the one that pays the cold transform —
 * from well under its 5 s budget to a timeout. That spec is frozen for this story, so the import
 * graph moves instead of the budget.
 *
 * Nothing loses access: both entry points and the Story 4.3 spec import
 * `./profileFolderBridge.js` directly, and the FROZEN half — the codes, the explanations, the
 * result and capability types — is exported above, which is the part other packages would consume.
 */
/**
 * Story 4.4's frozen vocabulary stays public without importing `profileCommands.ts` through this
 * barrel: the folder/exchange graph would exceed the cold-activation budget. Commands import the
 * shared browser-standard container codec from the playground's renderer-free profileFolderSession.
 * Consumers need the vocabulary, not the command factory; entry points import the factory directly.
 *
 * ⚠️ AD-38 cold-activation work: the three modules now take
 * `@beehexa/workflow-designer-playground/profileFolderSession` rather than that package's barrel,
 * which is what removed Vue, React, `@vue-flow/core` and `@xyflow/react` — 2.26 MiB — from the
 * extension bundles. The barrel is still the wrong import HERE for the budget reason above.
 */
export {
  DESIGNER_PROFILE_COMMAND_CANCELLED,
  DESIGNER_PROFILE_COMMAND_NO_SESSION,
  DESIGNER_PROFILE_COMMAND_NO_TARGET,
  DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE,
  WORKFLOW_DESIGNER_PROFILE_COMMAND_DIAGNOSTIC_CODES,
  WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS,
  WORKFLOW_DESIGNER_PROFILE_COMMAND_IDS,
  profileCommandDiagnostic,
  type WorkflowDesignerProfileCommandActiveState,
  type WorkflowDesignerProfileCommandCode,
  type WorkflowDesignerProfileCommandId,
  type WorkflowDesignerProfileCommandResult,
} from './profileCommandContracts.js';
/**
 * Story 4.5's frozen vocabulary, exported for the same reason Story 4.3's and 4.4's are — and
 * `guidelinesView.ts` and `mcpBridge.node.ts` are deliberately NOT.
 *
 * `mcpBridge.node.ts` would put `node:child_process`, `node:fs` and `node:crypto` — everything
 * `@beehexa/workflow-designer-mcp`'s root entry drags in — on a path the browser bundle can reach,
 * which is the exact failure `check:web-bundle` exists to catch. `guidelinesView.ts` is builtin-free
 * and would be SAFE, but it is left out for the measured Story 4.3/4.4 reason: a factory re-exported
 * here lands behind `import('../index.js')` and pays a cold transform inside Story 4.1's frozen 5 s
 * ATDD budget. Consumers need the vocabulary; both entry points and the Story 4.5 spec import the
 * factory modules directly.
 *
 * ⚠️ `mcpCommandContracts.ts` reaches the MCP package through `import type` ONLY, which erases at
 * compile time — so this export adds no value import of a Node-only package to the web-scanned entry.
 */
export {
  DESIGNER_MCP_COMMAND_NO_TARGET,
  DESIGNER_MCP_COMMAND_NO_WORKSPACE,
  DESIGNER_MCP_COMMAND_PACKAGE_FAILED,
  DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE,
  DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL,
  DESIGNER_MCP_COMMAND_TARGET_UNREADABLE,
  WORKFLOW_DESIGNER_GUIDELINES_COMMAND_ID,
  WORKFLOW_DESIGNER_MCP_COMMAND_DIAGNOSTIC_CODES,
  WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS,
  WORKFLOW_DESIGNER_MCP_COMMAND_IDS,
  mcpCommandDiagnostic,
  type WorkflowDesignerGuidelinesCommandId,
  type WorkflowDesignerGuidelinesResult,
  type WorkflowDesignerMcpCommandCode,
  type WorkflowDesignerMcpCommandId,
  type WorkflowDesignerMcpCommandResult,
} from './mcpCommandContracts.js';
/**
 * Story 4.5's IntelliSense-pack vocabulary, on exactly the terms above: the FROZEN half — codes,
 * explanations, the diagnostic builder, the command id and the result union — is exported, and
 * `intellisenseCommands.ts` (the factory) deliberately is NOT, for the same measured cold-transform
 * reason as Story 4.3's and 4.4's factories. Both entry points and the Story 4.5 spec import it
 * directly.
 */
export {
  DESIGNER_INTELLISENSE_CANCELLED,
  DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE,
  DESIGNER_INTELLISENSE_NO_WORKSPACE,
  DESIGNER_INTELLISENSE_WRITE_FAILED,
  WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID,
  WORKFLOW_DESIGNER_INTELLISENSE_DIAGNOSTIC_CODES,
  WORKFLOW_DESIGNER_INTELLISENSE_EXPLANATIONS,
  intellisenseCommandDiagnostic,
  type WorkflowDesignerInstalledSchema,
  type WorkflowDesignerIntellisenseCode,
  type WorkflowDesignerIntellisenseResult,
} from './intellisenseCommandContracts.js';
export {
  observeWorkflowDesignerHostFacts,
  type WorkflowDesignerHostRuntime,
} from './observeHost.js';
export { EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT } from './generatedReleaseCohort.js';
/**
 * Story 4.2 (v2) — the workspace channel's frozen vocabulary and its pure framer.
 *
 * ⛔ BOTH ARE BUILTIN-FREE AND `vscode`-FREE, so re-exporting them here reaches nothing new: this
 * barrel is bundled `platform: 'node'` to `dist/index.js` and carries no size cap, and the modules
 * themselves are the ones the CHILD process imports, which is the strongest possible statement that
 * they hold no editor authority.
 *
 * The exported encoder allows bridge consumers to frame workspace snapshots with the same codec
 * as the production workspace channel.
 */
export {
  MAX_FRAME_CHUNK_BYTES,
  MAX_MEMBER_BYTES,
  MAX_SAVE_BODY_BYTES,
  MAX_SNAPSHOT_BYTES,
  MAX_STDIO_LINE_BYTES,
  WORKFLOW_DESIGNER_PLAYGROUND_WORKSPACE_REASONS,
  type WorkflowDesignerPlaygroundWatchMode,
  type WorkflowDesignerPlaygroundWorkspaceManifest,
  type WorkflowDesignerPlaygroundWorkspaceMeta,
  type WorkflowDesignerPlaygroundWorkspaceSnapshot,
} from './playgroundWorkspaceChannelContracts.js';
export {
  createWorkspaceFrameAssembler,
  decodeBase64,
  encodeBase64,
  encodeWorkspacePush,
  lookupMember,
  workspaceSnapshotTag,
} from './playgroundWorkspaceSnapshot.js';

export const activate = async (context: ExtensionContext) =>
  activateWorkflowDesignerExtension(context, {
    hostFacts: observeWorkflowDesignerHostFacts('node'),
  });

export const deactivate = deactivateWorkflowDesignerExtension;
