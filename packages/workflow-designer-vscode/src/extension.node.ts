import type { ExtensionContext } from 'vscode';
import { installWorkflowDesignerAiToolkit } from './aiToolkit.node.js';
import {
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  registerWorkflowDesignerShutdownHook,
  setWorkflowDesignerPlaygroundRunning,
} from './activation.js';
import { observeWorkflowDesignerHostFacts } from './observeHost.js';
import { lazyModule } from './lazyModule.js';
import { EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT } from './generatedReleaseCohort.js';
import { projectProfileFolderStatus } from './profileFolderBridgeContracts.js';
/**
 * ⛔ THE ONE STATIC IMPORT OF A `.node.ts` MODULE IN THIS FILE, AND IT IS NOT A REGRESSION OF THE
 * RULE BELOW.
 *
 * The rule below is about COST, measured: the five bridge factories each reach the playground barrel
 * and through it `vue` / `@vue-flow/core` / `react-dom` / `@xyflow/react`, which is why they are
 * `lazyModule`d. `mcpProvider.node.ts`'s entire static closure is `vscode` plus
 * `mcpCommandContracts.js`; its runtime import is a dependency-free protocol identity leaf,
 * already needed by the eager cohort comparison. It adds no parser/compiler initialization.
 *
 * And it cannot be deferred the way a command body can. A capability port is loaded on first
 * INVOCATION; an MCP server definition provider has no invocation — the editor asks it, and a
 * provider registered after it asked is a provider the editor never sees. So registration is eager
 * and the EXPENSIVE half is deferred instead: the provider resolves its launch descriptor inside
 * `provideMcpServerDefinitions`, through the already-lazy `mcpBridge` holder, long after activation
 * has returned.
 */
import { registerWorkflowDesignerMcpServerProvider } from './mcpProvider.node.js';

/**
 * ⛔ EVERY BRIDGE BELOW IS LOADED ON FIRST COMMAND INVOCATION, NOT AT ACTIVATION, and that is a
 * MEASURED requirement (AD-38 cold-activation work, 2026-09-30). See `lazyModule.ts` for the
 * numbers: static imports of these five modules were 365–388 ms of the ~390 ms `require()` that
 * dominated cold activation, against 2.4 ms for `activate()` itself, because each one reaches the
 * playground barrel and through it `vue`, `@vue-flow/core`, `react-dom` and `@xyflow/react`.
 *
 * ⚠️ NOTHING OBSERVABLE MOVES LATE. All commands are still registered by
 * `activateWorkflowDesignerExtension` before it resolves, all three capability keys are still
 * published there, and the release-cohort gate still runs eagerly and fails closed — `activation.ts`
 * is shared by every command. Port PRESENCE is what the gate tests (`commandId in ports`), and every port below is
 * present from activation; only the work behind it is deferred.
 *
 * ⚠️ A STATIC `import` ADDED BACK FOR ANY OF THESE IS A COLD-ACTIVATION REGRESSION, and no test in
 * this package will see it — the budget that does is the host smoke in `scripts/verify-vscode-*.mjs`.
 */

/**
 * ⛔ THE HOLDERS ARE BUILT PER ACTIVATION, INSIDE `activate`, not once per module.
 *
 * A module-scope memo would outlive `deactivate()`, and the second activation in one extension host
 * — which the ATDD specs and a reloaded window both do — would then reuse a folder bridge whose
 * watcher was already disposed. Lazy must not mean shared across lifetimes.
 */
export const activate = async (context: ExtensionContext) => {
  // The production entry externalizes this single private group. Source consumers resolve the
  // same literal .js import to its .ts source; activation never loads either representation.
  const playground = lazyModule(async () => {
    const { createWorkflowDesignerPlaygroundBridge } = await import('./nodePorts.node.js');
    return createWorkflowDesignerPlaygroundBridge({
      onRunningChanged: setWorkflowDesignerPlaygroundRunning,
    });
  });
  /**
   * Story 4.2 (v2) — the workspace channel, BEHIND THE PLAYGROUND COMMAND.
   *
   * ⛔ Lazy, like everything else in this file, and lazy in BOTH directions: the memo loads the link
   * module only when the playground starts, and it reaches the folder bridge through the SAME memo
   * the profile commands use, so there is still exactly one reader, one watcher and one Story 2.8
   * save session over the open folder. A second `createWorkflowDesignerProfileFolderBridge()` here
   * would be a second compare-and-swap against one directory.
   */
  const workspaceLink = lazyModule(async () => {
    /**
     * ⛔ THE PLAYGROUND STARTS EVEN IF THE CHANNEL CANNOT BE BUILT, and that is a decision rather
     * than defensiveness. The bridge's own acceptance criteria — bind loopback, gate every request,
     * reap the child — do not depend on a profile folder, and a host whose `workspace` namespace is
     * unusable must still get a running, GATED bridge. Without the channel the child simply holds no
     * snapshot, so every `/workspace/*` route answers its bounded `409 workspace-unavailable`.
     */
    try {
      const { createPlaygroundWorkspaceLink } = await import('./nodePorts.node.js');
      const bridge = await playground.get();
      const link = createPlaygroundWorkspaceLink({
        folderBridge: await profileFolder.get(),
        pushWorkspace: bridge.pushWorkspace,
        bomHash: EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.bomHash,
      });
      bridge.setSavePort(link.onSave);
      link.start();
      return link;
    } catch {
      // The fallback must carry the same shape the start/stop ports drive, or a host that cannot
      // build the channel would take the restart path down with it.
      return { start: (): void => undefined, dispose: (): void => undefined };
    }
  });
  // ⚠️ Builtin-free, and bound by BOTH entries on purpose — see `extension.browser.ts`.
  const profileFolder = lazyModule(async () => {
    const { createWorkflowDesignerProfileFolderBridge } = await import('./nodePorts.node.js');
    return createWorkflowDesignerProfileFolderBridge();
  });
  // Story 4.4. Built on the folder the bridge opened — `current()` is the only way to reach the live
  // Story 2.8 save session, and a second opener would be a second reader over one folder. The folder
  // bridge is therefore loaded through the SAME memo, so a `validateProfile` that arrives first and an
  // `openProfileFolder` that arrives second still share one instance.
  const profileCommands = lazyModule(async () => {
    const { createWorkflowDesignerProfileCommands } = await import('./nodePorts.node.js');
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
    const { createWorkflowDesignerIntellisenseCommands } = await import('./nodePorts.node.js');
    return createWorkflowDesignerIntellisenseCommands({ extensionUri: context.extensionUri });
  });
  // MCP shares the same deferred owner; the provider itself remains eagerly registered below.
  const mcpBridge = lazyModule(async () => {
    const { createWorkflowDesignerMcpBridge } = await import('./nodePorts.node.js');
    return createWorkflowDesignerMcpBridge();
  });
  // ⚠️ Builtin-free, and bound by BOTH entries — `openGuidelines` has NO `when` clause in the frozen
  // contract, so it is visible, and must work, in every host.
  const guidelinesView = lazyModule(async () => {
    const { createWorkflowDesignerGuidelinesCommand } = await import('./nodePorts.node.js');
    return createWorkflowDesignerGuidelinesCommand();
  });

  /**
   * The shutdown facades.
   *
   * ⛔ A HOOK FOR A MODULE THAT NEVER LOADED IS A NO-OP, via `peek()`. Loading a bridge during
   * deactivation in order to dispose it would pay the entire cost this file exists to avoid, at the
   * one moment the editor is waiting on us.
   */
  const bridge = { shutdown: async () => playground.peek()?.shutdown() };
  const guidelines = { dispose: () => guidelinesView.peek()?.dispose() };
  const folder = { dispose: () => profileFolder.peek()?.dispose() };
  // The workspace sampler is a timer this extension owns, on the same ladder as the rest. `peek()`,
  // so deactivation never LOADS the link in order to dispose it.
  const workspace = { dispose: () => workspaceLink.peek()?.dispose() };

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
    hostFacts: observeWorkflowDesignerHostFacts('node'),
    // The Story 4.1 seam, used exactly as it was designed: three ports, no change to the
    // cohort → capability → port-presence gating order in `activation.ts`.
    capabilityPorts: {
      'beehexa.workflowDesigner.installAiToolkit': () => installWorkflowDesignerAiToolkit(context),
      // ⛔ THE LINK IS ESTABLISHED BEFORE THE BROWSER IS OPENED, not after. `start()` ends by
      // forwarding the URI and calling `openExternal`, so a link built afterwards would race the
      // first `GET /workspace/manifest` and answer it `409 workspace-unavailable`.
      'beehexa.workflowDesigner.startPlayground': async () => {
        const bridge = await playground.get();
        // ⛔ `start()` EXPLICITLY, not just `get()`. The memo only starts the sampler on the FIRST
        // load, and `stopPlayground` now stops it — so a restart over an already-loaded link would
        // otherwise come back with a bridge and no workspace channel. `start()` is idempotent.
        (await workspaceLink.get()).start();
        return bridge.start();
      },
      /**
       * ⛔ THE SAMPLER MUST NOT OUTLIVE THE BRIDGE. It polls the save session every 500 ms and
       * ADOPTS an `externally-changed` view by calling `resolve({ action: 'reload' })` — which
       * re-bases the session's compare-and-swap onto the external change. Left running behind a
       * stopped playground it re-bases a folder nothing is displaying, and the next save over an
       * external edit raced it: a lost update, measured once in nine cold host runs.
       *
       * `peek()`, so stopping a playground that never loaded the link still loads nothing.
       */
      'beehexa.workflowDesigner.stopPlayground': async () => {
        workspaceLink.peek()?.dispose();
        return (await playground.get()).stop();
      },
      'beehexa.workflowDesigner.openPlayground': async () => {
        const bridge = await playground.get();
        await workspaceLink.get();
        return bridge.open();
      },
      // Story 4.3. The same builtin-free port the browser entry binds.
      'beehexa.workflowDesigner.openProfileFolder': async () => (await profileFolder.get()).open(),
      // ⛔ Story 4.4. Unbound, these four answered Story 4.1's `capability-port-unregistered` in
      // every host while the machinery behind them was complete — which is the defect that story
      // closes. Presence is what `activation.ts` tests with `in`, so binding is the whole fix, and
      // a lazily-loaded body does not change presence.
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
      // ⛔ Story 4.5. The last three of the original twelve to be bound, while the canonical machinery
      // behind all three was already complete.
      //
      // ⚠️ Unbound, they did NOT all answer the same thing, and the difference is the gating order:
      // `activation.ts` tests the capability BEFORE port presence, so `registerMcp` / `runMcpDoctor`
      // answered `capability-port-unregistered` only in a host that CAN run processes — this one —
      // and `capability-unavailable` in the browser. `openGuidelines` has no capability at all, so
      // it answered `capability-port-unregistered` in every host, which is why binding it in BOTH
      // entries is what closes it.
      'beehexa.workflowDesigner.registerMcp': async (request?: unknown) =>
        (await mcpBridge.get()).registerMcp(request),
      'beehexa.workflowDesigner.runMcpDoctor': async (request?: unknown) =>
        (await mcpBridge.get()).runMcpDoctor(request),
      'beehexa.workflowDesigner.openGuidelines': async (target?: unknown) =>
        (await guidelinesView.get()).openGuidelines(target),
    },
  });
  // AFTER activation: `activateWorkflowDesignerExtension` deactivates first, which clears the
  // shutdown registry along with the disposables, so a hook registered earlier would be discarded.
  registerWorkflowDesignerShutdownHook(() => bridge.shutdown());
  // The folder watcher is a disposable this extension owns, so it is torn down on the same hook
  // ladder as the playground child.
  // ⛔ BEFORE the folder bridge, so the sampler cannot touch a session the next hook disposes.
  registerWorkflowDesignerShutdownHook(() => workspace.dispose());
  registerWorkflowDesignerShutdownHook(() => folder.dispose());
  // The Guidelines panel is a disposable this extension owns, on the same ladder as the rest.
  registerWorkflowDesignerShutdownHook(() => guidelines.dispose());
  /**
   * ⛔ THE NATIVE MCP SERVER, OFFERED WITH NO SETUP — and registered AFTER activation, because
   * `activateWorkflowDesignerExtension` deactivates first and would discard a disposable pushed
   * before it, exactly as the shutdown hooks above are ordered for.
   *
   * ⚠️ `push(...)` of a possibly EMPTY array: the factory degrades to `[]` on a host without the
   * 1.101 API and on a registration that throws, and it never throws itself — a throw here would
   * propagate out of `activate` and disable every command.
   *
   * ⛔ THE DESCRIPTOR COMES FROM THE LAZY `mcpBridge` HOLDER, not from a second expression here. It
   * is the same `resolveWorkflowDesignerMcpLaunchDescriptor` call the `registerMcp` command makes, so
   * the server this editor launches and the configuration written for a third-party client cannot
   * disagree — and `get()` runs only when the editor actually asks, so nothing is loaded at
   * activation.
   */
  context.subscriptions.push(...registerWorkflowDesignerMcpServerProvider(context, {
    resolveLaunch: async () => (await mcpBridge.get()).resolveLaunchDescriptor(),
  }));
  return api;
};

export const deactivate = deactivateWorkflowDesignerExtension;
