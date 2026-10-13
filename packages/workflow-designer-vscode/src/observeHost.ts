import * as vscode from 'vscode';
import type { WorkflowDesignerHostFacts } from './hostCapabilities.js';

/**
 * The workspace host the activation entry was loaded by. The Node entry may still find
 * itself in a host without a Node runtime, so the runtime itself is observed rather than
 * assumed from the entry point.
 */
export type WorkflowDesignerHostRuntime = 'node' | 'browser';

const observeUiKind = (): 'desktop' | 'web' => {
  const webKind = (vscode as { UIKind?: { Web?: unknown } }).UIKind?.Web;
  const uiKind = (vscode as { env?: { uiKind?: unknown } }).env?.uiKind;
  if (webKind !== undefined && uiKind !== undefined) {
    return uiKind === webKind ? 'web' : 'desktop';
  }
  return 'desktop';
};

const observeWorkspaceFs = (): boolean =>
  typeof (vscode as { workspace?: { fs?: { readFile?: unknown } } })
    .workspace?.fs?.readFile === 'function';

const observeNodeRuntime = (runtime: WorkflowDesignerHostRuntime): boolean => {
  if (runtime !== 'node') return false;
  const candidate = (globalThis as { process?: { versions?: { node?: unknown } } }).process;
  return typeof candidate?.versions?.node === 'string';
};

/**
 * The INITIAL fact only: at activation nothing has been started, so the playground is not running.
 *
 * Story 4.2 supplies every subsequent value through `setWorkflowDesignerPlaygroundRunning`, which
 * re-publishes the context key on each lifecycle transition. ⛔ It is deliberately NOT observed from
 * the bridge here: `observeHost.ts` is builtin-free and runs in the browser entry too, and reaching
 * for a process from it would put `child_process` on the web host's path.
 */
export const observeWorkflowDesignerHostFacts = (
  runtime: WorkflowDesignerHostRuntime,
): WorkflowDesignerHostFacts => Object.freeze({
  uiKind: observeUiKind(),
  extensionKind: 'workspace' as const,
  hasWorkspaceFs: observeWorkspaceFs(),
  hasNodeRuntime: observeNodeRuntime(runtime),
  playgroundRunning: false,
});
