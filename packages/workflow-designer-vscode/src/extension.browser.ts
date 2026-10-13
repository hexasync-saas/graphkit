import type { ExtensionContext } from 'vscode';
import {
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  registerWorkflowDesignerShutdownHook,
} from './activation.js';
import { observeWorkflowDesignerHostFacts } from './observeHost.js';
import { lazyModule } from './lazyModule.js';
import { EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT } from './generatedReleaseCohort.js';
import { projectProfileFolderStatus } from './profileFolderBridgeContracts.js';

/**
 * ⛔ THE SAME LAZY SHAPE AS `extension.node.ts`, and for the same measured reason — MORE so here.
 *
 * The browser entry is loaded over the wire by a web client, so the module graph it evaluates at
 * activation costs transfer as well as parse time. The three modules below are all builtin-free and
 * all reach the playground barrel (and through it `vue`, `@vue-flow/core`, `react-dom`,
 * `@xyflow/react`) or the ~31 KB canonical guidelines payload. None of it is needed until a command
 * is actually invoked. Commands and capability keys are still published eagerly by
 * `activateWorkflowDesignerExtension`; only the work behind a port is deferred. See `lazyModule.ts`.
 *
 * ⛔ AND THE IMPORT LIST IS STILL THE WHOLE POINT. Deferring a module does not widen what this entry
 * may reach: a `.node.ts` module named in a dynamic `import()` here would fail
 * `test/webHostPurity.spec.ts` exactly as a static one does.
 */
export const activate = async (context: ExtensionContext) => {
  /**
   * ⛔ THE FIRST BRIDGE THIS ENTRY MAY REACH, and it must stay that way.
   *
   * `profileFolderBridge.ts` is builtin-free — it reaches the filesystem through `vscode.workspace.fs`
   * and identifies members through `vscode.Uri.joinPath`, both of which a web host has. That is what
   * makes AC-2's "supported read-only operations continue" true in a browser client rather than
   * aspirational: without this binding the command answers `capability-port-unregistered` here while
   * working on the desktop. A `.node.ts` module referenced beside it fails `test/webHostPurity.spec.ts`.
   */
  const profileFolder = lazyModule(async () => {
    const { createWorkflowDesignerProfileFolderBridge } = await import('./profileFolderBridge.js');
    return createWorkflowDesignerProfileFolderBridge();
  });
  /**
   * ⛔ THE SECOND BRIDGE THIS ENTRY MAY REACH, for exactly the reason above.
   *
   * `profileCommands.ts` reads and writes through `vscode.workspace.fs`, validates through the
   * canonical profile package and exchanges bundles through the playground's host-agnostic session:
   * no `node:*`, no DOM, no `crypto`. The frozen `when` clause makes all four commands visible in a
   * browser client, so leaving them unbound here would answer `capability-port-unregistered` in the
   * one host that has no other way to touch a profile. It shares the folder memo above, so the four
   * profile commands and `openProfileFolder` still read ONE folder session however they are ordered.
   */
  const profileCommands = lazyModule(async () => {
    const { createWorkflowDesignerProfileCommands } = await import('./profileCommands.js');
    return createWorkflowDesignerProfileCommands({ folder: await profileFolder.get() });
  });
  /**
   * ⚠️ Story 4.5. Builtin-free, and bound by BOTH entries on purpose — the frozen `when` clause is
   * `canUseWorkspaceFs`, so the command is VISIBLE in every browser client, and an unbound port
   * there answers `capability-port-unregistered` in the one host that most needs the pack.
   *
   * ⛔ IT TAKES `context.extensionUri` AND NOTHING ELSE FROM THE HOST. The schemas are assets read
   * through `vscode.workspace.fs`; the module imports no Node builtin and no profile package, so
   * `check-web-bundle.mjs` scans it with NO exemption and finds nothing.
   */
  const intellisense = lazyModule(async () => {
    const { createWorkflowDesignerIntellisenseCommands } = await import('./intellisenseCommands.js');
    return createWorkflowDesignerIntellisenseCommands({ extensionUri: context.extensionUri });
  });
  /**
   * ⛔ THE FOURTH — AND LAST — MODULE THIS ENTRY MAY REACH, and the one Story 4.5 exists to keep
   * reachable from here. (It was the third until Story 4.5 added `intellisenseCommands.ts` above,
   * which is builtin-free on exactly the same terms; the LIST is what is closed, not its length.)
   *
   * `guidelinesView.ts` reads `@beehexa/workflow-designer-docs` and nothing else: `hexasync.layer:
   * "core"`, zero `node:*`, and the SAME `canonicalTopicDocuments` / `canonicalGuidelines` objects the
   * MCP contract publishes at `canonicalDocumentation`. `openGuidelines` has NO `when` clause in the
   * frozen contract, so it is visible in a browser client and an unbound port here would answer
   * `capability-port-unregistered` in the one host that has no other way to read the guidelines.
   *
   * ⛔ AND `mcpBridge.node.ts` IS DELIBERATELY NOT REACHED, nor are its two ports bound.
   * `registerMcp` and `runMcpDoctor` are `canRunProcesses`-gated, and `activation.ts` answers
   * `capability-unavailable` BEFORE it tests port presence — which is the honest result for a host
   * that cannot spawn a process. Reaching it would put `node:child_process` into
   * `dist/extension.browser.js` and fail `test/webHostPurity.spec.ts` by name.
   */
  const guidelinesView = lazyModule(async () => {
    const { createWorkflowDesignerGuidelinesCommand } = await import('./guidelinesView.js');
    return createWorkflowDesignerGuidelinesCommand();
  });

  // ⛔ A HOOK FOR A MODULE THAT NEVER LOADED IS A NO-OP, via `peek()` — deactivation must not load
  // the very modules activation declined to.
  const guidelines = { dispose: () => guidelinesView.peek()?.dispose() };
  const folder = { dispose: () => profileFolder.peek()?.dispose() };

  const api = await activateWorkflowDesignerExtension(context, {
    /**
     * ⛔ `peek()`, NEVER `get()`. Sampling the folder for a status panel must not LOAD the folder
     * bridge: a window that never opened a profile folder would then pay for one the first time
     * anybody looked at Show Status, which is the cold-activation discipline this file exists for.
     */
    folderStatus: () => projectProfileFolderStatus(
      profileFolder.peek()?.current(),
      EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.bomHash,
    ),
    hostFacts: observeWorkflowDesignerHostFacts('browser'),
    capabilityPorts: {
      'beehexa.workflowDesigner.openProfileFolder': async () => (await profileFolder.get()).open(),
      'beehexa.workflowDesigner.validateProfile': async (target?: unknown) =>
        (await profileCommands.get()).validateProfile(target),
      'beehexa.workflowDesigner.importProfile': async (source?: unknown) =>
        (await profileCommands.get()).importProfile(source),
      'beehexa.workflowDesigner.exportProfile': async (input?: unknown) =>
        (await profileCommands.get()).exportProfile(input),
      'beehexa.workflowDesigner.reloadProfile': async () =>
        (await profileCommands.get()).reloadProfile(),
      // ⛔ Story 4.5. Bound in BOTH entries; `activation.ts` tests port PRESENCE with `in`, and a
      // lazily-loaded body does not change presence.
      'beehexa.workflowDesigner.installIntellisensePack': async () =>
        (await intellisense.get()).installIntellisensePack(),
      'beehexa.workflowDesigner.openGuidelines': async (target?: unknown) =>
        (await guidelinesView.get()).openGuidelines(target),
    },
  });
  // AFTER activation: `activateWorkflowDesignerExtension` deactivates first, which clears the
  // shutdown registry, so a hook registered earlier would be discarded.
  registerWorkflowDesignerShutdownHook(() => folder.dispose());
  registerWorkflowDesignerShutdownHook(() => guidelines.dispose());
  return api;
};

export const deactivate = deactivateWorkflowDesignerExtension;
