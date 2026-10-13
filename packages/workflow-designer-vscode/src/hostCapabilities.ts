import type { WorkflowDesignerCapabilityKey } from './contracts.js';

export type WorkflowDesignerHostFacts = Readonly<{
  uiKind: 'desktop' | 'web';
  extensionKind: 'workspace';
  hasWorkspaceFs: boolean;
  hasNodeRuntime: boolean;
  playgroundRunning: boolean;
}>;

export type WorkflowDesignerHostCapabilities = Readonly<
  Record<WorkflowDesignerCapabilityKey, boolean>
>;

export const resolveWorkflowDesignerHostCapabilities = (
  input: WorkflowDesignerHostFacts,
): WorkflowDesignerHostCapabilities => Object.freeze({
  /**
   * ⛔ THE UI's LOCATION IS NOT THE EXTENSION HOST's RUNTIME (found by Story 4.6's remoteDesktop
   * host, not by any unit test).
   *
   * This used to also require `uiKind === 'desktop'`, which silently denied the capability on every
   * host where a browser UI talks to a REMOTE Node workspace extension host — serve-web, Coder,
   * vscode.dev over a tunnel. On those hosts `startPlayground` answered `capability-unavailable`
   * with an explanation that literally offers "a desktop or remote workspace extension host" as the
   * remedy, while the extension was already running on exactly that. No unit test caught it because
   * every `uiKind: 'web'` fixture also set `hasNodeRuntime: false`, so the redundant clause was
   * never the deciding one.
   *
   * `hasNodeRuntime` is the real constraint and it is OBSERVED (`observeHost.ts`) rather than
   * inferred from the entry point, so a browser host still answers `false` here.
   */
  'beehexa.workflowDesigner.canRunProcesses':
    input.extensionKind === 'workspace'
    && input.hasNodeRuntime,
  'beehexa.workflowDesigner.canUseWorkspaceFs':
    input.extensionKind === 'workspace' && input.hasWorkspaceFs,
  'beehexa.workflowDesigner.playgroundRunning': input.playgroundRunning,
});
