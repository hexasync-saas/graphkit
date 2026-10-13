import { compileDesignerProfile, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers, type WorkflowDefinition, type WorkflowDesign } from '@beehexa/workflow-designer-core';
import { createVanillaWorkflowRenderer } from '@beehexa/workflow-designer-vanilla';
import { createPlaygroundProfileStudioSession } from './profileStudios.js';
import { createSampleWorkflowCompositionSession, PLAYGROUND_SAMPLE_ROUTE_KEY, type PlaygroundSampleStep } from './sampleWorkflowComposition.js';
import { createPlaygroundWorkspaceHistorySession } from './workspaceHistory.js';
import { mountPlaygroundWorkspace } from './playgroundWorkspace.js';

/** The standalone application is a thin host of the same transactional workspace embedded by consumers. */
export async function mountPlaygroundApplication(container: HTMLElement) {
  const profile = {
    schemaVersion: 1, metadata: { id: 'my-profile', name: 'My profile' }, activeThemeId: 'light',
    themes: {}, tokens: {},
    shapes: {
      default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 80 } },
      unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 80 } },
    },
    nodeRules: [], connectivityRules: [], canvas: {}, sampleWorkflows: [],
  };
  const workflow: WorkflowDefinition<PlaygroundSampleStep> & { id: string } = {
    id: 'my-workflow', name: 'My workflow', steps: [
      { id: 'start', name: 'Start', rootStep: true, next: { routeKey: PLAYGROUND_SAMPLE_ROUTE_KEY, routes: { next: 'done' } } },
      { id: 'done', name: 'Done' },
    ],
  };
  const design: WorkflowDesign = { schemaVersion: 1, workflowPath: [workflow.id], nodes: {}, edges: {} };
  const registrations = [{ hostId: 'standalone', routeId: workflow.id, protocolVersion: 1 as const,
    adapter: { id: 'standalone', protocolVersion: 1 as const, capabilities: [] } }];
  const studio = createPlaygroundProfileStudioSession({ profile, workflow, design, registrations, initialFocus: { kind: 'theme' } });
  const composition = createSampleWorkflowCompositionSession({ profile: compileDesignerProfile(profile), workflow, design, registrations });
  const studioOpened = await studio.open(), compositionOpened = await composition.open();
  if (!studioOpened.ok || !compositionOpened.ok) throw new Error('Could not initialize the playground profile');
  const history = createPlaygroundWorkspaceHistorySession({ profileStudioSession: studio, compositionSession: composition });
  container.replaceChildren();
  const workspace = mountPlaygroundWorkspace({
    container, studioSession: studio, compositionSession: composition, historySession: history,
    initialViewportWidth: container.ownerDocument.defaultView?.innerWidth ?? 1280,
    renderers: { initialMode: 'vanilla', adapters: { vanilla: {
      mode: 'vanilla', mount: input => {
        const { scene, state } = input;
        const handlers = defineWorkflowInteractionHandlers({});
        const designer = createWorkflowDesignerFacade({
          initialDesign: state.design,
          topology: {
            nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
            edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
            workflows: Object.values(state.design.workflows ?? {}).map(entry => ({ workflowPath: entry.workflowPath, workflowId: entry.workflowId })),
          },
          layoutRequest: {
            scene: {
              workflowPath: scene.workflowPath,
              workflows: [{ workflowPath: scene.workflowPath, entryStepIdentity: scene.nodes[0]?.id ?? 'start' }], groups: [],
              nodes: scene.nodes.map(node => ({ id: node.id, workflowPath: node.workflowPath, size: { width: node.bounds.width, height: node.bounds.height } })),
              routes: scene.routes.map(route => ({ id: route.id, workflowPath: route.workflowPath, source: route.source, target: route.target })),
            },
            options: { direction: 'right', horizontalGap: 80, verticalGap: 40, workflowPadding: 24, groupPadding: 16, maxOperations: 100000 },
          },
          navigationRequest: {
            scene: { workflowPath: scene.workflowPath, nodes: scene.nodes, routes: scene.routes },
            viewport: { ...(state.design.viewport ?? { x: 0, y: 0, width: 1280, height: 720, scale: 1 }), overscan: 40 },
            selection: scene.selection, diagnostics: [], preferences: scene.preferences,
            semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 }, options: { maxOperations: 100000, maxOverscan: 128 },
          },
          handlers,
          capabilities: { moveNode: false, resizeNode: false, editWaypoints: false, editNodeStyle: false, editEdgeStyle: false, collapseWorkflow: false },
        });
        const renderer = createVanillaWorkflowRenderer({ container: input.container, scene, workflow: state.workflow, designer, handlers });
        return { dispose: () => { renderer.dispose(); designer.dispose(); } };
      },
    } } },
  });
  await workspace.settleRenderer();
  const view = container.ownerDocument.defaultView;
  const resize = () => workspace.setViewportWidth(view?.innerWidth ?? 1280);
  view?.addEventListener('resize', resize);
  return Object.freeze({ workspace, history, dispose: () => { view?.removeEventListener('resize', resize); workspace.dispose(); history.dispose(); } });
}

const container = document.getElementById('playground');
if (container) {
  mountPlaygroundApplication(container).catch(cause => {
    container.replaceChildren();
    const error = document.createElement('p');
    error.setAttribute('role', 'alert');
    error.textContent = `Playground startup failed: ${cause instanceof Error ? cause.message : String(cause)}`;
    container.append(error);
  });
}
