import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  type DesignerDiagnostic,
  type DesignerProfile,
  type WorkflowNavigationIdentity,
} from '@beehexa/workflow-designer-core';
import {
  planPlaygroundCanvasAuthoringEdit,
  resolvePlaygroundWorkflowLevel,
  type PlaygroundCanvasAuthoringCommand,
} from './canvasAuthoring.js';
import type {
  PlaygroundCompositionNodeAddress,
  PlaygroundSampleStep,
  SampleWorkflowCompositionSession,
} from './sampleWorkflowComposition.js';
import type {
  PlaygroundProfileStudioSession,
} from './profileStudios.js';
import {
  createPlaygroundRendererMountDiagnostic,
  createPlaygroundSession,
  type PlaygroundRendererAdapter,
  type PlaygroundRendererMode,
  type PlaygroundResolvedSnapshot,
} from './playgroundSession.js';
import type {
  PlaygroundWorkspaceHistorySession,
} from './workspaceHistory.js';
import {
  historyAuthoringControls,
  profileStudioWorkspaceControls,
} from './workspaceSessionCoordination.js';
import { createWorkflowAuthoringPanel } from './workflowAuthoringPanel.js';
import {
  planPlaygroundThemeAuthoringEdit,
  type PlaygroundThemeAuthoringCommand,
} from './themeAuthoring.js';
import { createThemeAuthoringPanel } from './themeAuthoringPanel.js';
import {
  planPlaygroundShapeAuthoringEdit,
  type PlaygroundShapeAuthoringCommand,
} from './shapeAuthoring.js';
import { createShapeAuthoringPanel } from './shapeAuthoringPanel.js';
import {
  planPlaygroundNodeRuleAuthoringEdit,
  type PlaygroundNodeRuleAuthoringCommand,
} from './nodeRuleAuthoring.js';
import { createNodeRuleAuthoringPanel } from './nodeRuleAuthoringPanel.js';
import {
  planPlaygroundConnectivityRuleAuthoringEdit,
  type PlaygroundConnectivityRuleAuthoringCommand,
} from './connectivityRuleAuthoring.js';
import { createConnectivityRuleAuthoringPanel } from './connectivityRuleAuthoringPanel.js';
import { cloneOwned } from './ownedData.js';
import { createPlaygroundConfigurationExchangeSession } from './configurationExchange.js';
import { createConfigurationExchangePanel } from './configurationExchangePanel.js';

export type PlaygroundWorkspaceDestinationId =
  | 'workbench'
  | 'workflow-composer'
  | 'theme-studio'
  | 'shape-studio'
  | 'node-rule-studio'
  | 'connectivity-studio'
  | 'content-preview'
  | 'import-export'
  | 'storage'
  | 'diagnostics'
  | 'guidelines';

/**
 * Whether a destination has an editor in this release. `not-yet-implemented` destinations render an explicit,
 * labelled statement instead of an empty region (Story 9.4); Stories 9.5–9.13 flip them as editors land.
 */
export type PlaygroundWorkspaceDestinationAvailability = 'implemented' | 'not-yet-implemented';

export interface PlaygroundWorkspaceDestination {
  readonly id: PlaygroundWorkspaceDestinationId;
  readonly label: string;
  readonly availability: PlaygroundWorkspaceDestinationAvailability;
}

export const PLAYGROUND_WORKSPACE_DESTINATIONS: readonly PlaygroundWorkspaceDestination[] =
  Object.freeze([
    Object.freeze({ id: 'workbench', label: 'Workbench', availability: 'implemented' }),
    Object.freeze({ id: 'workflow-composer', label: 'Workflow Composer', availability: 'implemented' }),
    Object.freeze({ id: 'theme-studio', label: 'Theme Studio', availability: 'implemented' }),
    Object.freeze({ id: 'shape-studio', label: 'Shape Studio', availability: 'implemented' }),
    Object.freeze({ id: 'node-rule-studio', label: 'Node Rule Studio', availability: 'implemented' }),
    Object.freeze({ id: 'connectivity-studio', label: 'Connectivity Studio', availability: 'implemented' }),
    Object.freeze({ id: 'content-preview', label: 'Content Preview', availability: 'implemented' }),
    Object.freeze({ id: 'import-export', label: 'Import/Export', availability: 'implemented' }),
    Object.freeze({ id: 'storage', label: 'Storage', availability: 'not-yet-implemented' }),
    Object.freeze({ id: 'diagnostics', label: 'Diagnostics', availability: 'implemented' }),
    Object.freeze({ id: 'guidelines', label: 'Guidelines', availability: 'not-yet-implemented' }),
  ] as const);

/**
 * The renderers the canvas may mount. Adapters are supplied by the caller so this framework-free surface never
 * imports a renderer package: a `./vanilla` consumer registers only `vanilla` and never ships React or Vue.
 */
export interface PlaygroundWorkspaceRendererOptions<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly adapters: Readonly<Partial<Record<PlaygroundRendererMode, PlaygroundRendererAdapter<TStep>>>>;
  readonly initialMode: PlaygroundRendererMode;
}

export type PlaygroundWorkspaceRendererStatus = 'mounting' | 'mounted' | 'failed';

export interface PlaygroundWorkspaceRendererView {
  /** Registered modes, in the order the toolbar offers them. */
  readonly modes: readonly PlaygroundRendererMode[];
  /** The mode the user last selected. */
  readonly requestedMode: PlaygroundRendererMode;
  /** The mode whose output is on the canvas, or `null` when none could be mounted. */
  readonly activeMode: PlaygroundRendererMode | null;
  readonly status: PlaygroundWorkspaceRendererStatus;
  readonly diagnostic: DesignerDiagnostic | null;
}

export interface PlaygroundWorkspaceView<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly destination: PlaygroundWorkspaceDestinationId;
  readonly toolbarMode: 'expanded' | 'collapsed';
  readonly canvasMode: 'full' | 'single-level-navigation';
  readonly activeWorkflowPath: readonly string[];
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly diagnostics: PlaygroundResolvedSnapshot<TStep>['scene']['diagnostics'];
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly renderer: PlaygroundWorkspaceRendererView;
}

export type PlaygroundWorkspaceAuthoringResult<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> =
  | Readonly<{ readonly ok: true; readonly view: PlaygroundWorkspaceView<TStep> }>
  | Readonly<{
      readonly ok: false;
      readonly view: PlaygroundWorkspaceView<TStep>;
      readonly diagnostics: readonly DesignerDiagnostic[];
    }>;

export interface PlaygroundWorkspaceMount<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly getView: () => PlaygroundWorkspaceView<TStep>;
  readonly navigate: (
    destination: PlaygroundWorkspaceDestinationId,
  ) => PlaygroundWorkspaceView<TStep>;
  readonly setViewportWidth: (width: number) => PlaygroundWorkspaceView<TStep>;
  readonly enterSubworkflow: (
    owner: PlaygroundCompositionNodeAddress,
  ) => PlaygroundWorkspaceView<TStep>;
  readonly leaveSubworkflow: () => PlaygroundWorkspaceView<TStep>;
  /** Mounts a registered renderer; a failed mount keeps the previous renderer and reports the failure. */
  readonly setRendererMode: (mode: PlaygroundRendererMode) => Promise<PlaygroundWorkspaceView<TStep>>;
  /** Resolves once every queued renderer mount or re-render has settled. */
  readonly settleRenderer: () => Promise<PlaygroundWorkspaceView<TStep>>;
  /**
   * Applies one Workflow Composer command at the active workflow level as exactly one transactional edit
   * and one history entry. A refusal changes nothing and is announced.
   */
  readonly author: (command: PlaygroundCanvasAuthoringCommand) => Promise<PlaygroundWorkspaceAuthoringResult<TStep>>;
  /** Resolves once every queued authoring command, and the renderer update it caused, has settled. */
  readonly settleAuthoring: () => Promise<PlaygroundWorkspaceView<TStep>>;
  /**
   * Applies one Theme Studio command as exactly one profile edit and one history entry.
   * The profile contract validates the candidate first; a refusal changes nothing and is announced.
   * Queued with `author`, so `settleAuthoring` covers it.
   */
  readonly authorTheme: (
    command: PlaygroundThemeAuthoringCommand,
  ) => Promise<PlaygroundWorkspaceAuthoringResult<TStep>>;
  /**
   * Applies one Shape Studio command as exactly one profile edit and one history entry.
   * The profile contract validates the candidate first; deleting a shape a node rule references is refused
   * naming the rules. A refusal changes nothing and is announced. Queued with `author`, so `settleAuthoring` covers it.
   */
  readonly authorShape: (
    command: PlaygroundShapeAuthoringCommand,
  ) => Promise<PlaygroundWorkspaceAuthoringResult<TStep>>;
  /**
   * Applies one Node Rule Studio command as exactly one profile edit and one history entry.
   * The profile contract validates the candidate first; a refusal changes nothing and is announced. The
   * studio's trace shows the selected step's compiled classification trace. Queued with `author`, so
   * `settleAuthoring` covers it.
   */
  readonly authorNodeRule: (
    command: PlaygroundNodeRuleAuthoringCommand,
  ) => Promise<PlaygroundWorkspaceAuthoringResult<TStep>>;
  /**
   * Applies one Connectivity Studio command as exactly one profile edit and one history entry.
   * The profile contract validates the candidate first; a refusal changes nothing and is announced. The
   * studio's trace shows the selected connection's compiled connection trace and the paint the renderers use.
   * Queued with `author`, so `settleAuthoring` covers it.
   */
  readonly authorConnectivityRule: (
    command: PlaygroundConnectivityRuleAuthoringCommand,
  ) => Promise<PlaygroundWorkspaceAuthoringResult<TStep>>;
  readonly dispose: () => void;
}

export interface MountPlaygroundWorkspaceOptions<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly container: HTMLElement;
  readonly studioSession: PlaygroundProfileStudioSession<TStep>;
  readonly compositionSession: SampleWorkflowCompositionSession<TStep>;
  readonly historySession: PlaygroundWorkspaceHistorySession<TStep>;
  readonly renderers: PlaygroundWorkspaceRendererOptions<TStep>;
  readonly initialDestination?: PlaygroundWorkspaceDestinationId;
  readonly initialViewportWidth: number;
}

const TOOLBAR_COLLAPSE_WIDTH = 960;
const SINGLE_LEVEL_CANVAS_WIDTH = 600;

const RENDERER_LABELS: Readonly<Record<PlaygroundRendererMode, string>> = Object.freeze({
  vanilla: 'Vanilla',
  react: 'React',
  vue: 'Vue',
});
const RENDERER_MODE_ORDER = Object.freeze(Object.keys(RENDERER_LABELS) as PlaygroundRendererMode[]);

const admitRendererModes = <TStep extends PlaygroundSampleStep>(
  renderers: PlaygroundWorkspaceRendererOptions<TStep> | undefined,
): readonly PlaygroundRendererMode[] => {
  if (renderers === null || typeof renderers !== 'object') {
    throw new TypeError('Playground workspace renderers must name the renderer adapters the canvas may mount.');
  }
  const adapters = renderers.adapters;
  if (adapters === null || typeof adapters !== 'object') {
    throw new TypeError('Playground workspace renderer adapters must be an object keyed by renderer mode.');
  }
  const modes = RENDERER_MODE_ORDER.filter(mode => {
    const adapter = adapters[mode];
    if (adapter === undefined) return false;
    if (adapter === null || adapter.mode !== mode || typeof adapter.mount !== 'function') {
      throw new TypeError(`Playground workspace renderer adapter "${mode}" is not registered correctly.`);
    }
    return true;
  });
  if (modes.length === 0) {
    throw new TypeError('Playground workspace renderers must register at least one renderer adapter.');
  }
  if (!modes.includes(renderers.initialMode)) {
    throw new TypeError(`Playground workspace initial renderer mode "${String(renderers.initialMode)}" is not registered.`);
  }
  return Object.freeze(modes);
};

const destinationFor = (
  id: PlaygroundWorkspaceDestinationId,
): PlaygroundWorkspaceDestination => {
  const destination = PLAYGROUND_WORKSPACE_DESTINATIONS.find(candidate => candidate.id === id);
  if (destination === undefined) throw new TypeError(`Unknown playground workspace destination: ${id}`);
  return destination;
};

export const mountPlaygroundWorkspace = <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  options: MountPlaygroundWorkspaceOptions<TStep>,
): PlaygroundWorkspaceMount<TStep> => {
  if (!Number.isFinite(options.initialViewportWidth) || options.initialViewportWidth < 0) {
    throw new TypeError('Playground workspace viewport width must be a finite non-negative number.');
  }
  const studioView = options.studioSession.getView();
  const compositionView = options.compositionSession.getView();
  if (studioView === null || compositionView === null) {
    throw new TypeError('Profile studio and composition sessions must be open before mounting the workspace.');
  }
  let destination = options.initialDestination ?? 'workbench';
  destinationFor(destination);
  const rendererModes = admitRendererModes(options.renderers);
  const registeredAdapters = options.renderers.adapters;
  const profileControls = profileStudioWorkspaceControls<TStep>(options.studioSession);
  const historySession = options.historySession;
  const authoringControls = historySession === undefined ? null : historyAuthoringControls<TStep>(historySession);
  if (profileControls === null || authoringControls === null) {
    throw new TypeError('Playground workspace requires coordinated sessions and their transaction owner.');
  }
  const initialHistoryView = historySession.getView();
  if (studioView.snapshot !== initialHistoryView.snapshot || compositionView.snapshot !== initialHistoryView.snapshot) {
    throw new TypeError('Playground workspace sessions must belong to the supplied transaction owner.');
  }
  let currentSnapshot = initialHistoryView.snapshot;

  const document = options.container.ownerDocument;
  const rendererStage = document.createElement('div');
  rendererStage.setAttribute('data-playground-renderer-stage', '');
  rendererStage.style.position = 'relative';
  rendererStage.style.width = '100%';
  // A DEFINITE height: React Flow and Vue Flow fill `100%` of their container, which resolves to zero under a
  // `min-height`-only parent and leaves a mounted renderer invisible.
  rendererStage.style.height = 'max(480px, 60vh)';
  // The stage IS the viewport: a panned or zoomed renderer transforms its world, and the embedder clips it, so an
  // authored viewport never paints over the authoring controls around the canvas (Story 9.5).
  rendererStage.style.overflow = 'hidden';
  // ⛔ `createPlaygroundSession` owns the transactional mount, switch and disposal; it requires an adapter per
  // mode, so unregistered modes get one that refuses. The toolbar never offers them and `setRendererMode`
  // rejects them first, so it is unreachable rather than a fallback.
  const unregisteredAdapter = (mode: PlaygroundRendererMode): PlaygroundRendererAdapter<TStep> => Object.freeze({
    mode,
    mount: () => {
      throw new TypeError(`Playground renderer mode "${mode}" is not registered with this workspace.`);
    },
  });
  const rendererSession = createPlaygroundSession<TStep>({
    container: rendererStage,
    snapshot: currentSnapshot,
    adapters: {
      vanilla: registeredAdapters.vanilla ?? unregisteredAdapter('vanilla'),
      react: registeredAdapters.react ?? unregisteredAdapter('react'),
      vue: registeredAdapters.vue ?? unregisteredAdapter('vue'),
    },
  });
  let requestedMode = options.renderers.initialMode;
  let rendererDiagnostic: DesignerDiagnostic | null = null;
  let pendingRendererOperations = 0;
  let rendererTail: Promise<void> = Promise.resolve();
  let renderedSnapshot: PlaygroundResolvedSnapshot<TStep> = currentSnapshot;

  let renderSubscribedView = (): void => undefined;
  const unsubscribeHistory = historySession.subscribe(nextView => {
    currentSnapshot = nextView.snapshot;
    renderSubscribedView();
  });

  const root = document.createElement('section');
  const navigation = document.createElement('nav');
  navigation.setAttribute('role', 'navigation');
  navigation.setAttribute('aria-label', 'Playground workspace');
  const buttons = Object.create(null) as Record<
    PlaygroundWorkspaceDestinationId,
    HTMLButtonElement
  >;
  for (const destination of PLAYGROUND_WORKSPACE_DESTINATIONS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = destination.label;
    navigation.append(button);
    buttons[destination.id] = button;
  }

  const panel = document.createElement('section');
  panel.setAttribute('role', 'tabpanel');
  const toolbar = document.createElement('div');
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', 'Playground controls');
  const toolbarControls = document.createElement('div');
  const workspaceControlsLabel = document.createElement('span');
  workspaceControlsLabel.textContent = 'Workspace controls';
  const undoButton = document.createElement('button');
  undoButton.type = 'button';
  undoButton.textContent = 'Undo';
  const redoButton = document.createElement('button');
  redoButton.type = 'button';
  redoButton.textContent = 'Redo';
  toolbarControls.append(workspaceControlsLabel, undoButton, redoButton);
  const workspaceStatus = document.createElement('span');
  workspaceStatus.setAttribute('role', 'status');
  workspaceStatus.setAttribute('aria-label', 'Workspace state');
  const rendererGroup = document.createElement('div');
  rendererGroup.setAttribute('role', 'group');
  rendererGroup.setAttribute('aria-label', 'Renderer');
  const rendererButtons = Object.create(null) as Partial<Record<PlaygroundRendererMode, HTMLButtonElement>>;
  for (const mode of rendererModes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = RENDERER_LABELS[mode];
    rendererGroup.append(button);
    rendererButtons[mode] = button;
  }
  toolbarControls.append(rendererGroup);
  toolbar.append(toolbarControls, workspaceStatus);

  const destinationStatement = document.createElement('section');
  destinationStatement.setAttribute('role', 'region');
  const destinationStatementText = document.createElement('p');
  destinationStatement.append(destinationStatementText);

  const canvas = document.createElement('section');
  canvas.setAttribute('role', 'region');
  canvas.setAttribute('aria-label', 'Workflow canvas');
  const workflowLevel = document.createElement('section');
  workflowLevel.setAttribute('role', 'region');
  const rendererStatus = document.createElement('p');
  rendererStatus.setAttribute('role', 'status');
  rendererStatus.setAttribute('aria-label', 'Renderer status');
  rendererStatus.setAttribute('aria-live', 'polite');
  canvas.append(workflowLevel, rendererStatus, rendererStage);
  const authoringPanel = createWorkflowAuthoringPanel<TStep>(document, {
    author: command => {
      void author(command);
    },
    toggleSelection: nodeId => toggleSelection(nodeId),
    enterSubworkflow: nodeId => navigateLevel(() => {
      const composition = options.compositionSession.getView();
      if (composition !== null) enterSubworkflow({ workflowPath: composition.activeWorkflowPath, nodeId });
    }),
    leaveSubworkflow: () => navigateLevel(leaveSubworkflow),
  });
  const themePanel = createThemeAuthoringPanel(document, {
    authorTheme: (command, onOutcome) => {
      void runProfileCommand(themeStudio, planPlaygroundThemeAuthoringEdit, command, onOutcome);
    },
  });
  const shapePanel = createShapeAuthoringPanel(document, {
    authorShape: (command, onOutcome) => {
      void runProfileCommand(shapeStudio, planPlaygroundShapeAuthoringEdit, command, onOutcome);
    },
  });
  const nodeRulePanel = createNodeRuleAuthoringPanel<TStep>(document, {
    authorNodeRule: (command, onOutcome) => {
      void runProfileCommand(
        nodeRuleStudio, planPlaygroundNodeRuleAuthoringEdit, command, onOutcome,
      );
    },
    selectStep: nodeId => selectTraceStep(nodeId),
  });
  const connectivityPanel = createConnectivityRuleAuthoringPanel<TStep>(document, {
    authorConnectivityRule: (command, onOutcome) => {
      void runProfileCommand(
        connectivityStudio, planPlaygroundConnectivityRuleAuthoringEdit, command, onOutcome,
      );
    },
    selectRoute: routeId => selectTraceRoute(routeId),
  });
  const themeStudio = Object.freeze({ subject: 'theme', panel: themePanel, valueField: 'value' as const });
  const shapeStudio = Object.freeze({ subject: 'shape', panel: shapePanel, valueField: 'value' as const });
  const nodeRuleStudio = Object.freeze({ subject: 'rule', panel: nodeRulePanel, valueField: 'rule' as const });
  const connectivityStudio = Object.freeze({
    subject: 'connectivity rule', panel: connectivityPanel, valueField: 'rule' as const,
  });
  const configurationPanel = createConfigurationExchangePanel(document,
    createPlaygroundConfigurationExchangeSession({ historySession, studioSession: options.studioSession }));
  const contentPreview = document.createElement('section');
  contentPreview.setAttribute('role', 'region');
  contentPreview.setAttribute('aria-label', 'Resolved content preview');
  const previewHeading = document.createElement('h2');
  previewHeading.textContent = 'Content Preview';
  const previewDescription = document.createElement('p');
  previewDescription.textContent = 'Read-only resolved content for this workflow level. The canvas below renders it.';
  const previewContents = document.createElement('pre');
  previewContents.tabIndex = 0;
  previewContents.setAttribute('aria-label', 'Resolved content');
  previewContents.style.maxHeight = '24rem';
  previewContents.style.overflow = 'auto';
  previewContents.style.whiteSpace = 'pre-wrap';
  contentPreview.append(previewHeading, previewDescription, previewContents);
  const diagnosticsPanel = document.createElement('section');
  diagnosticsPanel.setAttribute('role', 'region');
  diagnosticsPanel.setAttribute('aria-label', 'Current diagnostics');
  const diagnosticsHeading = document.createElement('h2');
  diagnosticsHeading.textContent = 'Diagnostics';
  const diagnosticsList = document.createElement('ul');
  diagnosticsList.setAttribute('aria-label', 'Compiler diagnostics');
  const diagnosticsEmpty = document.createElement('p');
  diagnosticsEmpty.textContent = 'No diagnostics in the current accepted scene.';
  diagnosticsPanel.append(diagnosticsHeading, diagnosticsEmpty, diagnosticsList);
  let previewSnapshot: PlaygroundResolvedSnapshot<TStep> | null = null;
  let previewPath = '';
  panel.append(
    destinationStatement, toolbar, authoringPanel.element, themePanel.element, shapePanel.element,
    nodeRulePanel.element, connectivityPanel.element, contentPreview, diagnosticsPanel, configurationPanel.element, canvas,
  );
  root.append(navigation, panel);
  options.container.append(root);

  let viewportWidth = options.initialViewportWidth;
  let disposed = false;

  const rendererView = (): PlaygroundWorkspaceRendererView => {
    const activeMode = rendererSession.getActiveMode();
    const status: PlaygroundWorkspaceRendererStatus = pendingRendererOperations > 0
      ? 'mounting'
      : rendererDiagnostic !== null || activeMode !== requestedMode ? 'failed' : 'mounted';
    return Object.freeze({
      modes: rendererModes,
      requestedMode,
      activeMode,
      status,
      diagnostic: rendererDiagnostic,
    });
  };

  const currentView = (): PlaygroundWorkspaceView<TStep> => {
    if (disposed) throw new Error('Playground workspace is disposed.');
    const currentStudio = options.studioSession.getView();
    const currentComposition = options.compositionSession.getView();
    if (currentStudio === null || currentComposition === null) {
      throw new TypeError('Playground workspace sessions no longer expose committed views.');
    }
    const model = historySession.getView();
    const toolbarMode = viewportWidth < TOOLBAR_COLLAPSE_WIDTH ? 'collapsed' : 'expanded';
    const canvasMode = viewportWidth < SINGLE_LEVEL_CANVAS_WIDTH
      ? 'single-level-navigation'
      : 'full';
    return Object.freeze({
      destination,
      toolbarMode,
      canvasMode,
      activeWorkflowPath: currentComposition.activeWorkflowPath,
      snapshot: model.snapshot,
      diagnostics: model.diagnostics,
      dirty: model.dirty,
      canUndo: model.canUndo,
      canRedo: model.canRedo,
      renderer: rendererView(),
    });
  };

  const render = (): PlaygroundWorkspaceView<TStep> => {
    const view = currentView();
    const activeDestination = destinationFor(view.destination);
    panel.setAttribute('aria-label', activeDestination.label);
    toolbar.setAttribute('aria-expanded', view.toolbarMode === 'expanded' ? 'true' : 'false');
    toolbarControls.hidden = view.toolbarMode === 'collapsed';
    workspaceStatus.textContent = view.dirty ? 'Unsaved changes' : 'Clean';
    undoButton.disabled = !view.canUndo;
    redoButton.disabled = !view.canRedo;
    for (const candidate of PLAYGROUND_WORKSPACE_DESTINATIONS) {
      const button = buttons[candidate.id];
      const active = candidate.id === view.destination;
      button.setAttribute('aria-current', active ? 'page' : 'false');
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const composition = options.compositionSession.getView();
    if (composition === null) {
      throw new TypeError('The composition session no longer exposes a committed view.');
    }
    const activeBreadcrumb = composition.breadcrumbs[composition.breadcrumbs.length - 1];
    if (activeBreadcrumb === undefined) {
      throw new TypeError('The composition session does not expose an active workflow breadcrumb.');
    }
    workflowLevel.setAttribute('aria-label', `Workflow level: ${activeBreadcrumb.label}`);
    workflowLevel.hidden = view.canvasMode !== 'single-level-navigation';
    canvas.setAttribute('data-canvas-mode', view.canvasMode);

    const implemented = activeDestination.availability === 'implemented';
    destinationStatement.hidden = implemented;
    destinationStatement.setAttribute('aria-label', `${activeDestination.label} status`);
    destinationStatementText.textContent = implemented
      ? ''
      : `${activeDestination.label} is not yet implemented. This destination has no editor yet; `
        + 'the workflow canvas below still shows the active workflow.';

    // The Workflow Composer authors the active level; the Theme, Shape, Node Rule and Connectivity Studios author the
    // profile; Workbench stays the read canvas.
    authoringPanel.element.hidden = view.destination !== 'workflow-composer';
    themePanel.element.hidden = view.destination !== 'theme-studio';
    themePanel.update(view.snapshot.state.profile);
    shapePanel.element.hidden = view.destination !== 'shape-studio';
    shapePanel.update(view.snapshot.state.profile);
    nodeRulePanel.element.hidden = view.destination !== 'node-rule-studio';
    nodeRulePanel.update({ snapshot: view.snapshot, workflowPath: composition.activeWorkflowPath });
    connectivityPanel.element.hidden = view.destination !== 'connectivity-studio';
    connectivityPanel.update({ snapshot: view.snapshot, workflowPath: composition.activeWorkflowPath });
    contentPreview.hidden = view.destination !== 'content-preview';
    diagnosticsPanel.hidden = view.destination !== 'diagnostics';
    configurationPanel.element.hidden = view.destination !== 'import-export';
    const pathKey = JSON.stringify(composition.activeWorkflowPath);
    if (previewSnapshot !== view.snapshot || previewPath !== pathKey) {
      const scene = view.snapshot.scene;
      previewContents.textContent = JSON.stringify({
        nodes: scene.nodes.filter(node => node.workflowPath.length === composition.activeWorkflowPath.length
          && node.workflowPath.every((segment, index) => segment === composition.activeWorkflowPath[index])).map(node => ({
          id: node.id, label: node.visualLabel, classification: node.classification, shape: node.shape,
          content: node.content,
        })),
        connections: scene.routes.filter(route => route.workflowPath.length === composition.activeWorkflowPath.length
          && route.workflowPath.every((segment, index) => segment === composition.activeWorkflowPath[index])).map(route => ({
          id: route.id, appearance: route.connectionAppearance, trace: route.connectionTrace,
        })),
        theme: scene.theme,
      }, null, 2);
      diagnosticsList.replaceChildren();
      diagnosticsEmpty.hidden = view.diagnostics.length !== 0;
      for (const diagnostic of view.diagnostics) {
        const item = document.createElement('li');
        const context = {
          workflowPath: diagnostic.workflowPath, sourceStepIdentity: diagnostic.sourceStepIdentity,
          routeId: diagnostic.routeId, targetIdentity: diagnostic.targetIdentity,
          sourcePath: diagnostic.sourcePath, details: diagnostic.safeDetails,
        };
        item.textContent = `${diagnostic.code} — ${diagnostic.severity}: ${diagnostic.safeMessage} `
          + JSON.stringify(context);
        diagnosticsList.append(item);
      }
      previewSnapshot = view.snapshot;
      previewPath = pathKey;
    }
    const levelSteps = resolvePlaygroundWorkflowLevel(view.snapshot.state.workflow, composition.activeWorkflowPath)
      ?.steps ?? [];
    const selectedIds = new Set(composition.selection.nodes
      .filter(identity => identity.kind === 'node')
      .map(identity => identity.id));
    authoringPanel.update({
      snapshot: view.snapshot,
      workflowPath: composition.activeWorkflowPath,
      levelLabel: activeBreadcrumb.label,
      steps: levelSteps,
      selectedNodeIds: levelSteps.filter(step => selectedIds.has(step.id)).map(step => step.id),
      canLeave: composition.activeWorkflowPath.length > 1,
    });

    const renderer = view.renderer;
    const requestedLabel = RENDERER_LABELS[renderer.requestedMode];
    if (renderer.status === 'mounting') {
      rendererStatus.textContent = `Mounting the ${requestedLabel} renderer…`;
    } else if (renderer.status === 'mounted') {
      rendererStatus.textContent = `The ${requestedLabel} renderer is showing the workflow.`;
    } else {
      const code = renderer.diagnostic === null ? '' : ` (${renderer.diagnostic.code})`;
      rendererStatus.textContent = `The ${requestedLabel} renderer could not be mounted${code}.`
        + (renderer.activeMode === null
          ? ' No renderer is showing the workflow.'
          : ` The ${RENDERER_LABELS[renderer.activeMode]} renderer still shows the last workflow it rendered.`);
    }
    for (const mode of rendererModes) {
      rendererButtons[mode]?.setAttribute('aria-pressed', renderer.activeMode === mode ? 'true' : 'false');
    }
    return view;
  };

  /** Every renderer operation is counted while pending and joins the tail `settleRenderer` waits on. */
  const trackRenderer = (operation: Promise<void>): Promise<void> => {
    pendingRendererOperations += 1;
    const settledOperation = operation.finally(() => {
      pendingRendererOperations -= 1;
      renderSubscribedView();
    });
    rendererTail = rendererTail.then(() => settledOperation).then(() => undefined, () => undefined);
    return settledOperation;
  };

  const activateRenderer = (mode: PlaygroundRendererMode): Promise<void> => {
    requestedMode = mode;
    const operation = trackRenderer(rendererSession.activate(mode).then(result => {
      if (requestedMode !== mode) return;
      rendererDiagnostic = result.ok ? null : result.diagnostic;
    }, () => {
      // `activate` rejects only once the session is disposed; there is no canvas left to report on.
    }));
    renderSubscribedView();
    return operation;
  };

  /** Re-renders the mounted renderer whenever a session commits a new snapshot. */
  const syncRenderer = (): void => {
    if (disposed || currentSnapshot === renderedSnapshot) return;
    const snapshot = currentSnapshot;
    renderedSnapshot = snapshot;
    let update: Promise<unknown>;
    try {
      update = rendererSession.updateSharedSnapshot(snapshot);
    } catch (cause) {
      update = Promise.reject(cause);
    }
    void trackRenderer(update.then(() => {
      if (rendererSession.getActiveMode() === requestedMode) rendererDiagnostic = null;
    }, () => {
      if (disposed) return;
      // The session keeps the previous generation mounted; the canvas says it is stale and why.
      rendererDiagnostic = createPlaygroundRendererMountDiagnostic({
        adapter: rendererSession.getActiveMode() ?? requestedMode,
        workflowPath: snapshot.scene.workflowPath,
      });
    }));
  };

  renderSubscribedView = (): void => {
    if (disposed) return;
    syncRenderer();
    render();
  };

  const navigate = (
    nextDestination: PlaygroundWorkspaceDestinationId,
  ): PlaygroundWorkspaceView<TStep> => {
    destinationFor(nextDestination);
    destination = nextDestination;
    return render();
  };

  for (const candidate of PLAYGROUND_WORKSPACE_DESTINATIONS) {
    const button = buttons[candidate.id];
    button.addEventListener('click', () => {
      navigate(candidate.id);
    });
  }
  undoButton.addEventListener('click', () => {
    void historySession.undo();
  });
  redoButton.addEventListener('click', () => {
    void historySession.redo();
  });
  for (const mode of rendererModes) {
    rendererButtons[mode]?.addEventListener('click', () => {
      void activateRenderer(mode);
    });
  }

  const enterSubworkflow = (owner: PlaygroundCompositionNodeAddress): PlaygroundWorkspaceView<TStep> => {
    const composition = options.compositionSession.enterSubworkflow(owner);
    historySession.setSelection(composition.selection);
    return render();
  };
  const leaveSubworkflow = (): PlaygroundWorkspaceView<TStep> => {
    const composition = options.compositionSession.leaveSubworkflow();
    historySession.setSelection(composition.selection);
    return render();
  };
  /** Level navigation from the authoring panel: announce the level reached, or why it was not. */
  const navigateLevel = (move: () => void): void => {
    try {
      move();
      const label = options.compositionSession.getView()?.breadcrumbs.at(-1)?.label;
      authoringPanel.announce(`Now authoring “${label ?? ''}”.`);
    } catch {
      authoringPanel.announce('Could not change the workflow level: the addressed subworkflow is not available.');
    }
  };

  /** Toggles one step of the active level in the selection; selection is not an edit and records no history. */
  const toggleSelection = (nodeId: string): void => {
    const composition = options.compositionSession.getView();
    if (disposed || composition === null) return;
    const path = composition.activeWorkflowPath;
    const current = composition.selection;
    const isTarget = (identity: WorkflowNavigationIdentity): boolean => identity.kind === 'node' && identity.id === nodeId;
    const selecting = !current.nodes.some(isTarget);
    const identity: WorkflowNavigationIdentity = Object.freeze({ kind: 'node', workflowPath: Object.freeze([...path]), id: nodeId });
    const nodes = selecting ? [...current.nodes, identity] : current.nodes.filter(candidate => !isTarget(candidate));
    const focus = selecting ? identity : current.focus !== undefined && !isTarget(current.focus) ? current.focus : undefined;
    const selection = Object.freeze({
      nodes: Object.freeze(nodes),
      routes: current.routes,
      ...(focus === undefined ? {} : { focus }),
    });
    historySession.setSelection(selection);
  };
  /** The Node Rule Studio's trace target: the step becomes the whole selection; selection records no history. */
  const selectTraceStep = (nodeId: string): void => {
    const composition = options.compositionSession.getView();
    if (disposed || composition === null) return;
    const identity: WorkflowNavigationIdentity = Object.freeze({
      kind: 'node', workflowPath: Object.freeze([...composition.activeWorkflowPath]), id: nodeId,
    });
    const selection = Object.freeze({ nodes: Object.freeze([identity]), routes: Object.freeze([]), focus: identity });
    historySession.setSelection(selection);
  };
  /** The Connectivity Studio's trace target: the route becomes the whole selection; selection records no history. */
  const selectTraceRoute = (routeId: string): void => {
    const composition = options.compositionSession.getView();
    if (disposed || composition === null) return;
    const identity: WorkflowNavigationIdentity = Object.freeze({
      kind: 'route', workflowPath: Object.freeze([...composition.activeWorkflowPath]), id: routeId,
    });
    const selection = Object.freeze({ nodes: Object.freeze([]), routes: Object.freeze([identity]), focus: identity });
    historySession.setSelection(selection);
  };

  let authoringTail: Promise<unknown> = Promise.resolve();
  const author = (
    command: PlaygroundCanvasAuthoringCommand,
  ): Promise<PlaygroundWorkspaceAuthoringResult<TStep>> => {
    if (disposed) return Promise.reject(new Error('Playground workspace is disposed.'));
    const admitted = cloneOwned(command);
    const task = authoringControls.run(async (writer): Promise<PlaygroundWorkspaceAuthoringResult<TStep>> => {
      const composition = options.compositionSession.getView();
      if (disposed || composition === null) throw new Error('Playground workspace is disposed.');
      const plan = planPlaygroundCanvasAuthoringEdit(historySession.getView().snapshot, composition.activeWorkflowPath, admitted);
      if (!plan.ok) {
        authoringPanel.announce(`Could not ${plan.attempt}: ${plan.diagnostic.safeMessage}`);
        return Object.freeze({ ok: false, view: render(), diagnostics: Object.freeze([plan.diagnostic]) });
      }
      // One plan is one edit; the history session records it as exactly one entry.
      const result = await writer.applyWorkflow(plan.edit);
      if (disposed) throw new Error('Playground workspace is disposed.');
      if (!result.ok) {
        const reason = result.diagnostics[0];
        authoringPanel.announce(`Could not ${plan.attempt}: `
          + (reason === undefined ? 'the edit was refused.' : `${reason.safeMessage} (${reason.code})`));
        return Object.freeze({ ok: false, view: render(), diagnostics: result.diagnostics });
      }
      authoringPanel.announce(plan.announcement);
      return Object.freeze({ ok: true, view: render() });
    });
    authoringTail = task.then(() => undefined, () => undefined);
    return task;
  };

  /**
   * Runs one Theme, Shape, Node Rule or Connectivity Studio command: plans it against the accepted portable profile
   * (the profile contract validates the candidate before anything is applied, so a refusal lands at the control),
   * then applies the candidate as exactly one profile edit.
   */
  const runProfileCommand = <TField extends string, TCommand>(
    studio: Readonly<{
      subject: string;
      panel: Readonly<{ announce: (message: string) => void }>;
      /** The field a refusal not caused by the command itself (no profile source, session refusal) is reported on. */
      valueField: TField;
    }>,
    planEdit: (profile: DesignerProfile, command: TCommand) =>
      | Readonly<{ ok: true; profile: DesignerProfile; unchanged: boolean; announcement: string; attempt: string }>
      | Readonly<{ ok: false; attempt: string; field: TField; diagnostic: DesignerDiagnostic }>,
    command: TCommand,
    onOutcome: (
      outcome: Readonly<{ ok: true }> | Readonly<{ ok: false; reason: string; field: TField }>,
    ) => void = () => undefined,
  ): Promise<PlaygroundWorkspaceAuthoringResult<TStep>> => {
    if (disposed) return Promise.reject(new Error('Playground workspace is disposed.'));
    const admitted = cloneOwned(command);
    const task = authoringControls.run(async (writer): Promise<PlaygroundWorkspaceAuthoringResult<TStep>> => {
      if (disposed) throw new Error('Playground workspace is disposed.');
      const refused = (
        attempt: string,
        diagnostics: readonly DesignerDiagnostic[],
        field: TField,
      ): PlaygroundWorkspaceAuthoringResult<TStep> => {
        const reason = diagnostics[0]?.safeMessage ?? 'the edit was refused.';
        onOutcome(Object.freeze({ ok: false, reason, field }));
        studio.panel.announce(`Could not ${attempt}: ${reason}`);
        return Object.freeze({ ok: false, view: render(), diagnostics });
      };
      const portableProfile = profileControls.getPortableProfileSource(historySession.getView().snapshot) as DesignerProfile | null;
      if (portableProfile === null) {
        const safeMessage = 'The accepted portable profile source is unavailable.';
        return refused(`edit the ${studio.subject}`, Object.freeze([Object.freeze({
          schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
          id: `designer:playground:${studio.subject}-authoring:profile-source`,
          code: 'DESIGNER_PLAYGROUND_PROFILE_SOURCE_UNAVAILABLE',
          severity: 'error',
          phase: 'profile',
          workflowPath: Object.freeze([]),
          safeMessage,
          safeDetails: Object.freeze({}),
        }) as DesignerDiagnostic]), studio.valueField);
      }
      // The plan is validated by the profile contract before anything is applied: a refusal is at the control.
      const plan = planEdit(portableProfile, admitted);
      if (!plan.ok) return refused(plan.attempt, Object.freeze([plan.diagnostic]), plan.field);
      if (plan.unchanged) {
        onOutcome(Object.freeze({ ok: true }));
        studio.panel.announce(`Nothing changed: the ${studio.subject} already has that value.`);
        return Object.freeze({ ok: true, view: render() });
      }
      // Catalogue-wide edits have no node to focus; the studio's catalogue-wide focus is the theme.
      const focus = Object.freeze({ kind: 'theme' as const });
      const result = await writer.applyProfile(plan.profile, focus);
      if (disposed) throw new Error('Playground workspace is disposed.');
      if (!result.ok) return refused(plan.attempt, result.diagnostics, studio.valueField);
      onOutcome(Object.freeze({ ok: true }));
      studio.panel.announce(plan.announcement);
      return Object.freeze({ ok: true, view: render() });
    });
    authoringTail = task.then(() => undefined, () => undefined);
    return task;
  };

  const settleRenderer = async (): Promise<PlaygroundWorkspaceView<TStep>> => {
    let tail: Promise<void>;
    do {
      tail = rendererTail;
      await tail;
    } while (tail !== rendererTail);
    return render();
  };

  const mount: PlaygroundWorkspaceMount<TStep> = Object.freeze({
    getView: render,
    navigate,
    setViewportWidth: (width: number): PlaygroundWorkspaceView<TStep> => {
      if (!Number.isFinite(width) || width < 0) {
        throw new TypeError('Playground workspace viewport width must be a finite non-negative number.');
      }
      viewportWidth = width;
      return render();
    },
    enterSubworkflow,
    leaveSubworkflow,
    setRendererMode: async (mode: PlaygroundRendererMode): Promise<PlaygroundWorkspaceView<TStep>> => {
      if (disposed) throw new Error('Playground workspace is disposed.');
      if (!rendererModes.includes(mode)) {
        throw new TypeError(`Playground renderer mode "${String(mode)}" is not registered with this workspace.`);
      }
      await activateRenderer(mode);
      return render();
    },
    settleRenderer,
    author,
    authorTheme: (command: PlaygroundThemeAuthoringCommand) =>
      runProfileCommand(themeStudio, planPlaygroundThemeAuthoringEdit, command),
    authorShape: (command: PlaygroundShapeAuthoringCommand) =>
      runProfileCommand(shapeStudio, planPlaygroundShapeAuthoringEdit, command),
    authorNodeRule: (command: PlaygroundNodeRuleAuthoringCommand) =>
      runProfileCommand(nodeRuleStudio, planPlaygroundNodeRuleAuthoringEdit, command),
    authorConnectivityRule: (command: PlaygroundConnectivityRuleAuthoringCommand) =>
      runProfileCommand(connectivityStudio, planPlaygroundConnectivityRuleAuthoringEdit, command),
    settleAuthoring: async (): Promise<PlaygroundWorkspaceView<TStep>> => {
      let tail: Promise<unknown>;
      do {
        tail = authoringTail;
        await tail;
      } while (tail !== authoringTail);
      return settleRenderer();
    },
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      unsubscribeHistory();
      rendererSession.dispose();
      configurationPanel.dispose();
      root.remove();
    },
  });

  render();
  void activateRenderer(requestedMode);
  return mount;
};
