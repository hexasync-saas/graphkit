<!-- Canonical source: bwd://docs/embedding-vanilla; section 1 -->
# Embedding with vanilla DOM

Save the complete TypeScript unit as `vanilla-designer.browser.ts` in your application after installing the locally packed Workflow Designer packages and their dependency closure. Include it in your browser bundler or module host. For package development, build the standalone Graphkit checkout with `corepack yarn install` and `corepack yarn build:packages`. No Vue, React, extension or HexaSync checkout is required.

Direct imports and runtime assumptions:

- `@beehexa/workflow-designer-vanilla` declares no peer dependencies. It requires standards DOM primitives at runtime and is not a headless renderer.
- `@beehexa/workflow-designer-core` supplies compilation, facade, profile, workflow, design, registration, diagnostic, and interaction contracts. The vanilla adapter does not re-export Core.
- `@beehexa/workflow-designer-vanilla` supplies the factory, callback, content-registry, and handle contracts.

```ts
import {
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type DesignerProfile,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionContextMap,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import {
  createVanillaWorkflowRenderer,
  type VanillaWorkflowContentRegistry,
  type VanillaWorkflowRendererCallbacks,
  type VanillaWorkflowRendererHandle,
} from '@beehexa/workflow-designer-vanilla';

type ObservableDiagnostic = Readonly<{ code: string; safeMessage?: string }>;

const profile: DesignerProfile = {
  schemaVersion: 1,
  metadata: { id: 'vanilla-mount', name: 'Vanilla mount profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    task: {
      geometry: 'rectangle',
      sizing: {
        mode: 'resizable',
        initialWidth: 220,
        initialHeight: 96,
        minWidth: 160,
        minHeight: 72,
        maxWidth: 480,
        maxHeight: 240,
      },
    },
  },
  nodeRules: [{
    id: 'task',
    enabled: true,
    priority: 10,
    matcher: { type: 'TASK' },
    result: { shapeId: 'task', contentKey: 'task-card', semanticRole: 'action' },
    description: 'Select the task card.',
  }],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
};

const workflow: WorkflowDefinition = {
  id: 'vanilla-workflow',
  name: 'Vanilla workflow',
  steps: [{ id: 'task-1', type: 'TASK', rootStep: true }],
};

let design: WorkflowDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['vanilla-workflow'],
  nodes: {
    'task-1': {
      workflowPath: ['vanilla-workflow'],
      nodeId: 'task-1',
      position: { x: 48, y: 48 },
      size: { width: 220, height: 96 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 800, height: 480, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = [{
  hostId: 'vanilla-browser-host',
  routeId: 'vanilla-workflow',
  protocolVersion: 1,
  adapter: { id: 'vanilla', protocolVersion: 1, capabilities: [] },
}];

const firstCompilation = await compile({ profile, workflow, design, registrations });
if (!firstCompilation.ok) {
  throw new Error(firstCompilation.diagnostics
    .map(diagnostic => `${diagnostic.code}: ${diagnostic.safeMessage}`)
    .join('\n'));
}
let scene: WorkflowRendererScene = firstCompilation.scene;

const content: VanillaWorkflowContentRegistry = {
  'task-card': {
    schemaVersion: CONTENT_REGISTRATION_SCHEMA_VERSION,
    adapter: 'vanilla',
    slots: {
      body: ({ document: ownerDocument }) => {
        const strong = ownerDocument.createElement('strong');
        strong.textContent = 'Trusted host task content';
        return strong;
      },
    },
  },
};

const handlers = defineWorkflowInteractionHandlers({
  ready: context => console.info('designer ready', context.workflowPath),
});
const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    workflows: [],
  },
  layoutRequest: () => { throw new Error('This mount does not request automatic layout.'); },
  navigationRequest: () => { throw new Error('This mount does not request navigation.'); },
  handlers,
  capabilities: {
    moveNode: true,
    resizeNode: true,
    editWaypoints: false,
    editNodeStyle: false,
    editEdgeStyle: false,
    collapseWorkflow: false,
  },
});

function reportDiagnostic(diagnostic: ObservableDiagnostic): void {
  console.warn(`${diagnostic.code}: ${diagnostic.safeMessage}`);
}

let renderer: VanillaWorkflowRendererHandle | undefined;
let disposed = false;
let newestDesignChange = 0;
async function acceptDesignChange(
  context: WorkflowInteractionContextMap['designChange'],
): Promise<void> {
  const request = ++newestDesignChange;
  const candidate = defineWorkflowDesign(context.designState);
  let recompiled;
  try {
    recompiled = await compile({ profile, workflow, design: candidate, registrations });
  } catch (cause) {
    if (disposed || request !== newestDesignChange) return;
    designer.applyDesign(design);
    console.error('Vanilla recompilation failed', cause);
    return;
  }
  if (disposed || request !== newestDesignChange) return;
  if (!recompiled.ok) {
    for (const diagnostic of recompiled.diagnostics) reportDiagnostic(diagnostic);
    designer.applyDesign(design);
    return;
  }
  const activeRenderer = renderer;
  if (activeRenderer === undefined) {
    designer.applyDesign(design);
    return;
  }
  try {
    activeRenderer.update({
      scene: recompiled.scene,
      workflow,
      designer,
      handlers,
      callbacks,
      content,
    });
  } catch (cause) {
    designer.applyDesign(design);
    console.error('Vanilla update failed', cause);
    return;
  }
  if (disposed || request !== newestDesignChange) return;
  design = candidate;
  scene = recompiled.scene;
}

const callbacks: VanillaWorkflowRendererCallbacks = {
  ready: context => console.info('adapter ready', context.workflowPath),
  nodeClick: context => console.info('node click', context),
  nodeDoubleClick: context => console.info('node double click', context),
  nodeDrag: context => console.info('node drag', context),
  nodeResize: context => console.info('node resize', context),
  edgeClick: context => console.info('edge click', context),
  designChange: context => { void acceptDesignChange(context); },
  diagnostic: context => reportDiagnostic(context.diagnostic),
  error: context => console.error(context.error),
};

const host = document.createElement('div');
host.setAttribute('aria-label', 'Vanilla workflow designer');
host.style.cssText = 'position:relative;width:100%;height:480px;min-height:480px';
document.body.append(host);
try {
  renderer = createVanillaWorkflowRenderer({
    container: host,
    scene,
    workflow,
    designer,
    handlers,
    callbacks,
    content,
  });
  console.info('facade identity', renderer.getDesigner() === designer);
} catch (cause) {
  try {
    renderer?.dispose();
  } finally {
    designer.dispose();
    host.remove();
  }
  throw cause;
}

export const disposeVanillaDesigner = (): void => {
  if (disposed) return;
  disposed = true;
  newestDesignChange += 1;
  window.removeEventListener('pagehide', disposeOnPageHide);
  renderer?.dispose();
  renderer = undefined;
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) disposeVanillaDesigner();
};
window.addEventListener('pagehide', disposeOnPageHide);
```

The profile and vanilla content registry intentionally select the same exact `task-card` key. Compiler `registrations` describe the host/protocol route and remain separate from trusted executable DOM content registrations. A content renderer returns an owned DOM `Node` (as above) or an owned disposable. The shared handler registry performs no design persistence work: callbacks and the matching bubbling `hexasync:workflow:*` CustomEvents are notification surfaces, and only the `designChange` callback above owns the controlled recompile effect.

Construction emits `ready` synchronously, before the factory returns, so that callback must not dereference `renderer`. The returned handle's `getDesigner()` is checked only after assignment. A terminal design candidate is accepted only after the newest compilation and synchronous full controlled update succeed; the host rechecks current ownership after update because notification dispatch may synchronously reenter host code. Compilation or update failure restores the facade and retains the last successful renderer, design, and scene; stale and post-disposal completions do nothing. Constructor failure releases any partial renderer before the facade and host. Teardown invalidates pending work, removes the listener, disposes renderer before facade, removes the host, is idempotent, and preserves a persisted bfcache page.

