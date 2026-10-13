<!-- Canonical source: bwd://docs/embedding-react; section 1 -->
# Embedding in React

Save the complete TypeScript unit as `react-designer.browser.ts` in your React application after installing the locally packed Workflow Designer packages and their dependency closure. Include it in your browser bundler or module host. For package development, build the standalone Graphkit checkout with `corepack yarn install` and `corepack yarn build:packages`. Registry publication and an extension are not prerequisites.

Direct imports and peer assumptions:

- `react` — exact supported peer range `^19.0.0`.
- `react-dom` — exact supported peer range `^19.0.0`.
- `@xyflow/react` — exact supported peer range `^12.11.6`; `dist/style.css` is imported.
- `@beehexa/workflow-designer-core` — compilation, Model facade, profile, workflow, design, registration, diagnostic, and interaction contracts. The React adapter does not re-export Core.
- `@beehexa/workflow-designer-react` — renderer, content registry, and forwarded-ref contracts.

```ts
import { createElement, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import {
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type DesignerProfile,
  type DesignerRegistration,
  type DesignerCompileResult,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionContextMap,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import {
  ReactWorkflowRenderer,
  type ReactWorkflowContentRegistry,
  type ReactWorkflowRendererRef,
} from '@beehexa/workflow-designer-react';

type ObservableDiagnostic = Readonly<{ code: string; safeMessage?: string }>;

const profile: DesignerProfile = {
  schemaVersion: 1,
  metadata: { id: 'react-mount', name: 'React mount profile' },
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
  id: 'react-workflow',
  name: 'React workflow',
  steps: [{ id: 'task-1', type: 'TASK', rootStep: true }],
};

let design: WorkflowDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['react-workflow'],
  nodes: {
    'task-1': {
      workflowPath: ['react-workflow'],
      nodeId: 'task-1',
      position: { x: 48, y: 48 },
      size: { width: 220, height: 96 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 800, height: 480, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = [{
  hostId: 'react-browser-host',
  routeId: 'react-workflow',
  protocolVersion: 1,
  adapter: { id: 'react', protocolVersion: 1, capabilities: [] },
}];

const firstCompilation = await compile({ profile, workflow, design, registrations });
if (!firstCompilation.ok) {
  throw new Error(firstCompilation.diagnostics
    .map(diagnostic => `${diagnostic.code}: ${diagnostic.safeMessage}`)
    .join('\n'));
}
let scene: WorkflowRendererScene = firstCompilation.scene;

const content: ReactWorkflowContentRegistry = {
  'task-card': {
    schemaVersion: CONTENT_REGISTRATION_SCHEMA_VERSION,
    adapter: 'react',
    slots: { body: () => createElement('strong', null, 'Trusted host task content') },
  },
};

const handlers = defineWorkflowInteractionHandlers({
  ready: context => console.info('designer ready interaction', context.workflowPath),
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

let newestDesignChange = 0;
let disposed = false;
async function acceptDesignChange(
  context: WorkflowInteractionContextMap['designChange'],
): Promise<void> {
  const request = ++newestDesignChange;
  const candidate = defineWorkflowDesign(context.designState);
  let recompiled: DesignerCompileResult;
  try {
    recompiled = await compile({ profile, workflow, design: candidate, registrations });
  } catch (cause) {
    if (disposed || request !== newestDesignChange) return;
    designer.applyDesign(design);
    console.error('Workflow recompilation failed', cause);
    return;
  }
  if (disposed || request !== newestDesignChange) return;
  if (!recompiled.ok) {
    for (const diagnostic of recompiled.diagnostics) reportDiagnostic(diagnostic);
    designer.applyDesign(design);
    return;
  }
  design = candidate;
  scene = recompiled.scene;
  renderDesigner();
}

const renderer = createRef<ReactWorkflowRendererRef>();
const host = document.createElement('div');
host.setAttribute('aria-label', 'React workflow designer');
host.style.cssText = 'position:relative;width:100%;height:480px;min-height:480px';
document.body.append(host);
let root: Root | null = null;

function renderDesigner(): void {
  if (disposed || root === null) return;
  root.render(createElement(ReactWorkflowRenderer, {
    ref: renderer,
    workflow,
    scene,
    designer,
    handlers,
    content,
    onReady: readyDesigner => {
      if (readyDesigner !== designer || renderer.current?.getDesigner() !== designer) {
        throw new Error('React renderer exposed an unexpected designer facade.');
      }
    },
    onNodeClick: (context: WorkflowInteractionContextMap['nodeClick']) => console.info(context),
    onNodeDoubleClick: (context: WorkflowInteractionContextMap['nodeDoubleClick']) => console.info(context),
    onNodeDrag: (context: WorkflowInteractionContextMap['nodeDrag']) => console.info(context),
    onNodeResize: (context: WorkflowInteractionContextMap['nodeResize']) => console.info(context),
    onEdgeClick: (context: WorkflowInteractionContextMap['edgeClick']) => console.info(context),
    onDesignChange: acceptDesignChange,
    onDiagnostic: (context: WorkflowInteractionContextMap['diagnostic']) => reportDiagnostic(context.diagnostic),
    onError: (context: WorkflowInteractionContextMap['error']) => console.error(context.error),
  }));
}

export const disposeReactDesigner = (): void => {
  if (disposed) return;
  disposed = true;
  newestDesignChange += 1;
  window.removeEventListener('pagehide', disposeOnPageHide);
  if (root !== null) root.unmount();
  root = null;
  renderer.current = null;
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) disposeReactDesigner();
};

try {
  root = createRoot(host, {
    onUncaughtError: cause => {
      console.error('React render failed', cause);
      queueMicrotask(disposeReactDesigner);
    },
  });
  renderDesigner();
} catch (cause) {
  disposeReactDesigner();
  throw cause;
}
window.addEventListener('pagehide', disposeOnPageHide);
```

The profile and React content registry intentionally select the same exact `task-card` key. Compiler `registrations` describe the host/protocol route and remain separate from trusted executable React content registrations. The same interaction-handler registry is passed to the facade and renderer; native React callbacks observe adapter events, while the handler registry's `ready` interaction is separate from the one-shot `onReady` prop and does not duplicate its business effect.

The host owns the controlled scene. A terminal `onDesignChange` callback carries the candidate design; the host awaits compilation and rerenders only when the newest request succeeds. A failed newest edit reports its compile diagnostics, restores the facade to the last accepted design, and leaves the last successful scene mounted. If compilation throws, the current live request restores that same accepted design, reports the original cause, and absorbs the callback promise rejection; stale or post-disposal continuations cannot report, overwrite, roll back, or render. Successful scene diagnostics flow once through `onDiagnostic`. The forwarded ref is nullable and calls `getDesigner()` only from post-commit `onReady`. Synchronous root/render failures use the same guarded disposer, while React 19 asynchronous render or commit failures are reported through `onUncaughtError` and schedule that disposer. Teardown invalidates pending generations, is idempotent, ignores persisted page transitions, and unmounts React before disposing the facade and removing the host.