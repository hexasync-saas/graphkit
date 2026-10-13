import * as vscode from 'vscode';
import {
  WORKFLOW_DESIGNER_CAPABILITY_KEYS,
  WORKFLOW_DESIGNER_COMMANDS,
  type WorkflowDesignerCapabilityKey,
  type WorkflowDesignerCommandId,
} from './contracts.js';
import { ACTUAL_WORKFLOW_DESIGNER_RELEASE_COHORT } from './actualReleaseCohort.js';
import { EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT } from './generatedReleaseCohort.js';
import {
  resolveWorkflowDesignerHostCapabilities,
  type WorkflowDesignerHostCapabilities,
  type WorkflowDesignerHostFacts,
} from './hostCapabilities.js';
// ⛔ ONE escaper, shared with `guidelinesView.ts`. See the docblock in `escapeHtml.ts`.
import { escapeHtml } from './escapeHtml.js';
import {
  evaluateWorkflowDesignerReleaseCohort,
  type WorkflowDesignerReleaseCohort,
  type WorkflowDesignerVersionStatus,
} from './releaseCohort.js';
import {
  createHostRegistrationRegistry,
  type HostRegistrationRegistry,
} from '@beehexa/workflow-designer-model';

export type WorkflowDesignerUnavailableReason =
  | 'capability-unavailable'
  | 'release-cohort-incompatible'
  | 'capability-port-unregistered';

export type WorkflowDesignerCommandUnavailable = Readonly<{
  ok: false;
  kind: 'unavailable';
  commandId: WorkflowDesignerCommandId;
  reason: WorkflowDesignerUnavailableReason;
  explanation: string;
  diagnostics: WorkflowDesignerVersionStatus['diagnostics'];
}>;

export type WorkflowDesignerCapabilityPorts = Readonly<
  Partial<Record<WorkflowDesignerCommandId, (...args: readonly unknown[]) => unknown>>
>;

export type WorkflowDesignerActivationOptions = Readonly<{
  hostFacts: WorkflowDesignerHostFacts;
  capabilityPorts?: WorkflowDesignerCapabilityPorts;
  actualCohort?: WorkflowDesignerReleaseCohort;
  /**
   * The open profile folder's facts for `Show Status` (Story 4.2 v2).
   *
   * ⛔ A FUNCTION, sampled when the panel is OPENED, never a value captured at activation: a folder
   * is opened by a command long after `activate` resolved, and a snapshot revision moves on every
   * watcher-driven refresh. ⛔ And it must not LOAD the folder bridge — both entries bind it through
   * their existing `peek()`, so a status panel in a window that never opened a folder costs nothing.
   */
  folderStatus?: () => WorkflowDesignerFolderStatusFacts | undefined;
}>;

export type WorkflowDesignerExtensionApi = Readonly<{
  apiVersion: 1;
  commandIds: readonly WorkflowDesignerCommandId[];
  capabilities: WorkflowDesignerHostCapabilities;
  versionStatus: WorkflowDesignerVersionStatus;
  hostRegistrations: HostRegistrationRegistry<unknown>;
}>;

type Disposable = Readonly<{ dispose(): unknown }>;
type StatusPanel = vscode.WebviewPanel;

let ownedDisposables: Disposable[] = [];
/**
 * The host array the current activation's registrations were pushed into, and the exact entries it
 * was given.
 *
 * ⛔ HELD SO THEY CAN BE TAKEN BACK OUT. `context.subscriptions` is owned by the EDITOR and lives
 * for the whole extension host, while this module explicitly supports re-activation (`activate`
 * deactivates first). Pushing on every cycle and never removing left a dead, already-disposed entry
 * behind each time, so the editor's array grew without bound and disposed every stale registration
 * again at shutdown.
 */
let contextRegistrations: Readonly<{
  list: vscode.ExtensionContext['subscriptions'];
  entries: Disposable[];
}> | undefined;
let statusPanel: StatusPanel | undefined;

/**
 * A disposable that delegates AT MOST ONCE.
 *
 * ⛔ The same registration is owned by two parties — this module (so re-activation can unregister
 * it) and `context.subscriptions` (so the editor tears it down if the extension host dies without
 * calling `deactivate`). Both are legitimate, and both may fire, so a second `dispose()` must be a
 * no-op rather than a second unregistration of a command id that may by then belong to a NEWER
 * activation.
 */
const disposeOnce = (inner: Disposable): Disposable => {
  let done = false;
  return Object.freeze({
    dispose: () => {
      if (done) return undefined;
      done = true;
      return inner.dispose();
    },
  });
};

/**
 * The capability record ACTUALLY published to the editor, which is not the same object as the frozen
 * one command gating reads.
 *
 * Story 4.1 published `playgroundRunning` once at activation and never again, so the frozen `when`
 * clauses in `contracts.ts` — `canRunProcesses && playgroundRunning` on Stop/Open — could never
 * become true and those two commands were permanently invisible in the palette. Gating stays on the
 * frozen snapshot (a capability cannot be granted by a later state change); VISIBILITY tracks this.
 */
let publishedCapabilities: Record<WorkflowDesignerCapabilityKey, boolean> | undefined;

/** Async work deactivation must WAIT for, not merely start. See `deactivateWorkflowDesignerExtension`. */
let shutdownHooks: (() => unknown | Promise<unknown>)[] = [];

/**
 * Registers work that must complete before the extension is considered deactivated.
 *
 * ⛔ Story 4.1's `deactivate` disposed synchronously and awaited nothing, which is correct while the
 * extension owns only command registrations and wrong the moment it owns a PROCESS: the editor would
 * consider the extension gone while a detached playground child was still listening on a port.
 *
 * Register AFTER `activateWorkflowDesignerExtension` resolves — activation deactivates first, which
 * clears this registry along with the disposables.
 */
export const registerWorkflowDesignerShutdownHook = (
  hook: () => unknown | Promise<unknown>,
): Disposable => {
  shutdownHooks.push(hook);
  return Object.freeze({
    dispose: () => {
      shutdownHooks = shutdownHooks.filter(candidate => candidate !== hook);
    },
  });
};

/**
 * Re-publishes `beehexa.workflowDesigner.playgroundRunning` on every playground transition.
 *
 * No-ops before activation and after deactivation, so a late transition from a child that outlived
 * its activation cannot resurrect a context key for an extension that is no longer running.
 */
export const setWorkflowDesignerPlaygroundRunning = async (running: boolean): Promise<void> => {
  if (publishedCapabilities === undefined) return;
  if (publishedCapabilities['beehexa.workflowDesigner.playgroundRunning'] === running) return;
  // ⛔ THE CACHE RECORDS WHAT THE EDITOR WAS TOLD, so it may only be written once the editor has
  // ACKNOWLEDGED it. `setContext` is an RPC, and on a remote or websocket host it can reject;
  // writing the cache first claimed the key was published, and the next identical transition then
  // early-returned above — leaving the frozen `when` clauses permanently wrong with no path back.
  await vscode.commands.executeCommand(
    'setContext',
    'beehexa.workflowDesigner.playgroundRunning',
    running,
  );
  // Re-read: deactivation may have cleared the registry while the round trip was in flight, and a
  // late transition from a child that outlived its activation must not resurrect the record.
  if (publishedCapabilities === undefined) return;
  publishedCapabilities['beehexa.workflowDesigner.playgroundRunning'] = running;
};

/**
 * The open profile folder's facts, as the status surface states them (Story 4.2 v2, AC-1).
 *
 * ⛔ A PROJECTION, NOT A CONTRACT CHANGE. `profileFolderBridgeContracts.ts`'s result shape has no
 * BOM-hash field and no watch-mode field, and this story does not add either to that frozen type: a
 * later story that needs them STRUCTURALLY will have to widen it, and widening it here for a webview
 * table would be the tail wagging the dog. What is rendered is derived at the call site, from facts
 * the bridge already exposes (`root`, `writable`, `session`, `active.snapshot.revision`) plus the
 * cohort BOM this module already holds.
 */
export type WorkflowDesignerFolderStatusFacts = Readonly<Record<string, string>>;

const renderStatusHtml = (
  versionStatus: WorkflowDesignerVersionStatus,
  folder?: WorkflowDesignerFolderStatusFacts,
): string => {
  const folderRows = folder === undefined
    ? ''
    : '<h2>Profile Folder</h2><table><tbody>'
      + Object.entries(folder)
        .map(([key, value]) =>
          `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
        .join('')
      + '</tbody></table>';
  return renderStatusBody(versionStatus, folderRows);
};

const renderStatusBody = (
  versionStatus: WorkflowDesignerVersionStatus,
  folderRows: string,
): string => {
  const componentRows = Object.entries(versionStatus.actual.components)
    .map(([key, value]) => `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
    .join('');
  const protocolRows = Object.entries(versionStatus.actual.protocols)
    .map(([key, value]) => `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
    .join('');
  const diagnosticRows = versionStatus.diagnostics
    .map(diagnostic => `<li>${escapeHtml(diagnostic.code)}: ${escapeHtml(diagnostic.safeMessage)}</li>`)
    .join('');
  return '<!doctype html><html><head><meta charset="UTF-8">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\';">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
    + '<title>Beehexa Workflow Designer Status</title>'
    + '<style>body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:1rem}'
    + 'table{border-collapse:collapse}th,td{text-align:left;padding:.25rem .75rem .25rem 0}</style></head><body>'
    + '<h1>Beehexa Workflow Designer Status</h1>'
    + `<p>Compatibility: <strong>${escapeHtml(versionStatus.status)}</strong></p>`
    + '<h2>Components</h2><table><tbody>' + componentRows + '</tbody></table>'
    + '<h2>Protocols</h2><table><tbody>' + protocolRows + '</tbody></table>'
    // ⛔ BEFORE the Release BOM block, and every value through `escapeHtml`. The CSP at the head of
    // this document forbids scripts, so these rows are static escaped HTML like every other row — a
    // workspace label is attacker-influenced text in exactly the way a component version is not.
    + folderRows
    + `<h2>Release BOM</h2><p>${escapeHtml(versionStatus.actual.bomHash)}</p>`
    + (diagnosticRows === '' ? '' : `<h2>Diagnostics</h2><ul>${diagnosticRows}</ul>`)
    + '</body></html>';
};

/**
 * ⛔ SAMPLED AT EVERY OPEN, never once. `folderStatus` is a FUNCTION precisely so the revision, the
 * writable flag and the label are read when the panel is shown; a throw is swallowed because a
 * status panel must never fail to open because a folder fact could not be read.
 */
const sampleFolderStatus = (
  folderStatus?: () => WorkflowDesignerFolderStatusFacts | undefined,
): WorkflowDesignerFolderStatusFacts | undefined => {
  try {
    return folderStatus?.();
  } catch {
    return undefined;
  }
};

const showStatus = (
  versionStatus: WorkflowDesignerVersionStatus,
  folderStatus?: () => WorkflowDesignerFolderStatusFacts | undefined,
): void => {
  if (statusPanel !== undefined) {
    // ⛔ RE-RENDERED, THEN REVEALED. Revealing alone showed the facts sampled at the FIRST open
    // forever — a revision that had moved on every watcher-driven refresh, a `writable` that had
    // flipped, a label for a folder that had since been closed — and the surface a user opens to
    // find out what the extension currently sees is the one surface that may not be stale.
    statusPanel.webview.html = renderStatusHtml(versionStatus, sampleFolderStatus(folderStatus));
    statusPanel.reveal(vscode.ViewColumn.Active, false);
    return;
  }
  const panel = vscode.window.createWebviewPanel(
    'beehexaWorkflowDesignerStatus',
    'Beehexa Workflow Designer Status',
    vscode.ViewColumn.Active,
    { enableScripts: false },
  );
  // Sampled HERE, at open time. See `folderStatus` in `WorkflowDesignerActivationOptions`.
  const folder = sampleFolderStatus(folderStatus);
  panel.webview.html = renderStatusHtml(versionStatus, folder);
  const disposal = panel.onDidDispose(() => {
    statusPanel = undefined;
    disposal.dispose();
  });
  statusPanel = panel;
};

const unavailable = (
  commandId: WorkflowDesignerCommandId,
  reason: WorkflowDesignerUnavailableReason,
  explanation: string,
  versionStatus: WorkflowDesignerVersionStatus,
): WorkflowDesignerCommandUnavailable => Object.freeze({
  ok: false as const,
  kind: 'unavailable' as const,
  commandId,
  reason,
  explanation,
  diagnostics: versionStatus.diagnostics,
});

const requiredCapability = (
  commandId: WorkflowDesignerCommandId,
): keyof WorkflowDesignerHostCapabilities | undefined => {
  if (commandId === 'beehexa.workflowDesigner.startPlayground'
    || commandId === 'beehexa.workflowDesigner.stopPlayground'
    || commandId === 'beehexa.workflowDesigner.openPlayground'
    || commandId === 'beehexa.workflowDesigner.registerMcp'
    || commandId === 'beehexa.workflowDesigner.installAiToolkit'
    || commandId === 'beehexa.workflowDesigner.runMcpDoctor') {
    return 'beehexa.workflowDesigner.canRunProcesses';
  }
  if (commandId === 'beehexa.workflowDesigner.validateProfile'
    || commandId === 'beehexa.workflowDesigner.importProfile'
    || commandId === 'beehexa.workflowDesigner.exportProfile'
    || commandId === 'beehexa.workflowDesigner.reloadProfile'
    || commandId === 'beehexa.workflowDesigner.openProfileFolder'
    // ⛔ SETTINGS, NOT PROCESSES. Installing the IntelliSense Pack writes YAML schema associations
    // and reads bundled schemas, so it belongs with the `workspace.fs` cohort and stays available in
    // browser hosts. See the descriptor's docblock in `contracts.ts`.
    || commandId === 'beehexa.workflowDesigner.installIntellisensePack') {
    return 'beehexa.workflowDesigner.canUseWorkspaceFs';
  }
  return undefined;
};

/**
 * ⛔ EVERY COMMAND GOES THROUGH ONE GATE, IN ONE ORDER: cohort, then capability, then port presence.
 *
 * `openGuidelines` used to have its own branch ABOVE the incompatible-cohort check, which made it
 * the one non-status command that stayed live under a cohort AC-4 says must expose nothing usable.
 * It has no branch of its own now, and no per-command explanation either: Story 4.5 bound its port,
 * so the sentence that named that story as the future deliverer would report a live command as
 * unimplemented.
 */
const commandHandler = (
  commandId: WorkflowDesignerCommandId,
  capabilities: WorkflowDesignerHostCapabilities,
  versionStatus: WorkflowDesignerVersionStatus,
  ports: WorkflowDesignerCapabilityPorts,
  folderStatus?: () => WorkflowDesignerFolderStatusFacts | undefined,
): ((...args: unknown[]) => unknown) => {
  if (commandId === 'beehexa.workflowDesigner.showStatus') {
    return () => showStatus(versionStatus, folderStatus);
  }
  return (...args: unknown[]) => {
    if (versionStatus.status === 'incompatible') {
      return unavailable(
        commandId,
        'release-cohort-incompatible',
        'The bundled release cohort is incompatible. Open Workflow Designer Status for exact versions.',
        versionStatus,
      );
    }
    const capability = requiredCapability(commandId);
    if (capability !== undefined && !capabilities[capability]) {
      return unavailable(
        commandId,
        'capability-unavailable',
        capability === 'beehexa.workflowDesigner.canRunProcesses'
          ? 'This workspace host cannot run Node processes. Use a desktop or remote workspace extension host.'
          : 'This workspace host does not expose workspace filesystem access.',
        versionStatus,
      );
    }
    // ⛔ Presence is `in`, not a truthy/`??` test on the call's RESULT. A port that legitimately
    // answers `undefined` or `null` used to be reported as unregistered, which turns a real answer
    // into a fabricated unavailable result.
    if (!(commandId in ports)) {
      return unavailable(
        commandId,
        'capability-port-unregistered',
        'This command is installed, but its operation is delivered by a later Epic 4 story.',
        versionStatus,
      );
    }
    return ports[commandId]?.(...args);
  };
};

export const activateWorkflowDesignerExtension = async (
  context: vscode.ExtensionContext,
  options: WorkflowDesignerActivationOptions,
): Promise<WorkflowDesignerExtensionApi> => {
  await deactivateWorkflowDesignerExtension();
  // The host knows the version it actually installed, so the `extension` component is taken from its
  // manifest rather than from the snapshot the bundle was compiled with.
  const installedVersion = (context.extension as { packageJSON?: { version?: unknown } } | undefined)
    ?.packageJSON?.version;
  const actual = options.actualCohort ?? (typeof installedVersion === 'string'
    ? {
      ...ACTUAL_WORKFLOW_DESIGNER_RELEASE_COHORT,
      components: {
        ...ACTUAL_WORKFLOW_DESIGNER_RELEASE_COHORT.components,
        extension: installedVersion,
      },
    }
    : ACTUAL_WORKFLOW_DESIGNER_RELEASE_COHORT);
  const versionStatus = evaluateWorkflowDesignerReleaseCohort({
    expected: EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT,
    actual,
  });
  const observedCapabilities = resolveWorkflowDesignerHostCapabilities(options.hostFacts);
  const capabilities = versionStatus.status === 'compatible'
    ? observedCapabilities
    : Object.freeze({
      'beehexa.workflowDesigner.canRunProcesses': false,
      'beehexa.workflowDesigner.canUseWorkspaceFs': false,
      'beehexa.workflowDesigner.playgroundRunning': false,
    });
  const ports = options.capabilityPorts ?? Object.freeze({});
  const hostRegistrations = createHostRegistrationRegistry<unknown>();
  if (versionStatus.status === 'incompatible') hostRegistrations.dispose();
  const registrations = WORKFLOW_DESIGNER_COMMANDS.map(command =>
    disposeOnce(vscode.commands.registerCommand(
      command.id,
      commandHandler(command.id, capabilities, versionStatus, ports, options.folderStatus),
    )));
  ownedDisposables = [hostRegistrations, ...registrations];
  // ⛔ THE SAME OBJECTS, not copies, and recorded so `deactivate` can take them back out again.
  context.subscriptions.push(...registrations);
  contextRegistrations = Object.freeze({ list: context.subscriptions, entries: [...registrations] });
  // A mutable COPY: `capabilities` stays frozen and keeps deciding gating, while this one tracks
  // what the editor has been told, so `setWorkflowDesignerPlaygroundRunning` can re-publish.
  publishedCapabilities = { ...capabilities };
  /**
   * ⛔ THE THREE KEYS ARE PUBLISHED CONCURRENTLY, AND THAT IS A MEASURED FIX, NOT A TIDY-UP.
   *
   * They are still all published BEFORE activation resolves — the frozen `when` clauses in
   * `contracts.ts` read all three, so none of them may appear late — and nothing about the gating
   * order moves. What changes is that the three are no longer three SEQUENTIAL round trips.
   *
   * `setContext` is an RPC to the workbench, and on a remote host the workbench is a browser on the
   * other end of a websocket. Measured on `code serve-web` 1.139.1 with the UI in Chromium, the
   * three awaits in series were the whole of this extension's marginal cold-activation cost: ~534 ms
   * above an empty control extension in the same host, against 46 ms for `require()` + `activate()`
   * measured in that server's own Node build. Awaiting them together costs one round trip instead of
   * three. `Promise.all`, not `allSettled`: a `setContext` that rejects must still fail activation.
   */
  try {
    await Promise.all(WORKFLOW_DESIGNER_CAPABILITY_KEYS.map(async key =>
      vscode.commands.executeCommand('setContext', key, capabilities[key])));
  } catch (error) {
    // ⛔ A FAILED ACTIVATION LEAVES NOTHING BEHIND. Thirteen commands are registered and the
    // capability cache is published by the time this rejects, and the editor marks the extension
    // as failed — so without this unwind the window kept thirteen live command registrations whose
    // `when` clauses had never been published, and the next `activate` would have been the first
    // thing to clean them up. The rejection itself is NOT swallowed: `Promise.all` rather than
    // `allSettled` is a deliberate decision that a `setContext` which fails must fail activation.
    await deactivateWorkflowDesignerExtension();
    throw error;
  }
  return Object.freeze({
    apiVersion: 1 as const,
    commandIds: Object.freeze(WORKFLOW_DESIGNER_COMMANDS.map(command => command.id)),
    capabilities,
    versionStatus,
    hostRegistrations,
  });
};

export const deactivateWorkflowDesignerExtension = async (): Promise<void> => {
  // ⛔ Hooks run BEFORE the disposables, and every one of them is AWAITED. A playground child is
  // terminated through a 5 s AD-38 ladder; disposing first would drop the handles the ladder needs.
  // A hook that throws must not strand the rest — one failed shutdown is not a reason to leak the
  // others — so each is settled independently and the registry is cleared either way.
  const hooks = shutdownHooks.splice(0);
  await Promise.allSettled(hooks.map(async hook => hook()));
  statusPanel?.dispose();
  statusPanel = undefined;
  publishedCapabilities = undefined;
  // ⛔ WITHDRAWN FROM THE EDITOR'S ARRAY BEFORE THEY ARE DISPOSED, by identity — a host array may
  // hold other extensions' entries and entries this module never put there, and none of those are
  // ours to remove.
  const registered = contextRegistrations;
  contextRegistrations = undefined;
  if (registered !== undefined) {
    for (const entry of registered.entries) {
      const at = registered.list.indexOf(entry);
      if (at >= 0) registered.list.splice(at, 1);
    }
  }
  for (const disposable of ownedDisposables.splice(0)) disposable.dispose();
};
