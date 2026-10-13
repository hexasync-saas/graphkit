<!-- Canonical source: bwd://docs/embedding-vue; section 1 -->
# Embedding in Vue

Save the complete TypeScript unit as `vue-designer.browser.ts` in your Vue application after installing the locally packed Workflow Designer packages and their dependency closure. Include it in your browser bundler or module host. For package development, build the standalone Graphkit checkout with `corepack yarn install` and `corepack yarn build:packages`. Registry publication and an extension are not prerequisites.

Direct imports and peer assumptions:

- `vue` — exact supported peer range `^3.5.0`.
- `@vue-flow/core` — exact supported peer range `^1.47.0`; both `dist/style.css` and `dist/theme-default.css` are imported.
- `@beehexa/workflow-designer-core` — compilation, Model facade, profile, workflow, design, registration, diagnostic, and interaction contracts. The Vue adapter does not re-export Core.
- `@beehexa/workflow-designer-vue` — renderer, content registry, and exposed-ref contracts.

```ts
import { createApp, defineComponent, h, markRaw, shallowRef, type ComponentPublicInstance } from 'vue';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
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
  VueWorkflowRenderer,
  type VueWorkflowContentRegistry,
  type VueWorkflowRendererExpose,
} from '@beehexa/workflow-designer-vue';

type ObservableDiagnostic = Readonly<{ code: string; safeMessage?: string }>;

const profile: DesignerProfile = {
  schemaVersion: 1,
  metadata: { id: 'vue-mount', name: 'Vue mount profile' },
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
  id: 'vue-workflow',
  name: 'Vue workflow',
  steps: [{ id: 'task-1', type: 'TASK', rootStep: true }],
};

let design: WorkflowDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['vue-workflow'],
  nodes: {
    'task-1': {
      workflowPath: ['vue-workflow'],
      nodeId: 'task-1',
      position: { x: 48, y: 48 },
      size: { width: 220, height: 96 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 800, height: 480, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = [{
  hostId: 'vue-browser-host',
  routeId: 'vue-workflow',
  protocolVersion: 1,
  adapter: { id: 'vue', protocolVersion: 1, capabilities: [] },
}];

const firstCompilation = await compile({ profile, workflow, design, registrations });
if (!firstCompilation.ok) {
  throw new Error(firstCompilation.diagnostics
    .map(diagnostic => `${diagnostic.code}: ${diagnostic.safeMessage}`)
    .join('\n'));
}
const scene = shallowRef<WorkflowRendererScene>(firstCompilation.scene);

const TaskCard = markRaw(defineComponent({
  name: 'TaskCard',
  setup: () => () => h('strong', 'Trusted host task content'),
}));
const content: VueWorkflowContentRegistry = {
  'task-card': {
    schemaVersion: CONTENT_REGISTRATION_SCHEMA_VERSION,
    adapter: 'vue',
    slots: { body: TaskCard },
  },
};

const handlers = defineWorkflowInteractionHandlers({
  ready: context => console.info('designer ready', context.workflowPath),
});
const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.value.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.value.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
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
async function acceptDesignChange(
  context: WorkflowInteractionContextMap['designChange'],
): Promise<void> {
  const request = ++newestDesignChange;
  const candidate = defineWorkflowDesign(context.designState);
  const recompiled = await compile({ profile, workflow, design: candidate, registrations });
  if (request !== newestDesignChange) return;
  if (!recompiled.ok) {
    for (const diagnostic of recompiled.diagnostics) reportDiagnostic(diagnostic);
    designer.applyDesign(design);
    return;
  }
  design = candidate;
  scene.value = recompiled.scene;
}

type RendererRef = ComponentPublicInstance & VueWorkflowRendererExpose;
const renderer = shallowRef<RendererRef | null>(null);
const Root = defineComponent({
  name: 'WorkflowDesignerHost',
  setup: () => () => h(VueWorkflowRenderer, {
    ref: renderer,
    workflow,
    scene: scene.value,
    designer,
    handlers,
    content,
    onGetDesigner: () => console.info(renderer.value?.getDesigner()),
    onNodeClick: (context: WorkflowInteractionContextMap['nodeClick']) => console.info(context),
    onNodeDoubleClick: (context: WorkflowInteractionContextMap['nodeDoubleClick']) => console.info(context),
    onNodeDrag: (context: WorkflowInteractionContextMap['nodeDrag']) => console.info(context),
    onNodeResize: (context: WorkflowInteractionContextMap['nodeResize']) => console.info(context),
    onEdgeClick: (context: WorkflowInteractionContextMap['edgeClick']) => console.info(context),
    onDesignChange: acceptDesignChange,
    onDiagnostic: (context: WorkflowInteractionContextMap['diagnostic']) => reportDiagnostic(context.diagnostic),
    onError: (context: WorkflowInteractionContextMap['error']) => console.error(context.error),
  }),
});

const host = document.createElement('div');
host.setAttribute('aria-label', 'Vue workflow designer');
host.style.cssText = 'position:relative;width:100%;height:480px;min-height:480px';
document.body.append(host);
const app = createApp(Root);
try {
  app.mount(host);
} catch (cause) {
  try {
    app.unmount();
  } catch {
    // Preserve the original mount failure after completing host-owned cleanup.
  } finally {
    designer.dispose();
    host.remove();
  }
  throw cause;
}

let disposed = false;
export const disposeVueDesigner = (): void => {
  if (disposed) return;
  disposed = true;
  window.removeEventListener('pagehide', disposeOnPageHide);
  app.unmount();
  renderer.value = null;
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) disposeVueDesigner();
};
window.addEventListener('pagehide', disposeOnPageHide);
```

The profile and Vue content registry intentionally select the same exact `task-card` key. Compiler `registrations` describe the host/protocol route and remain separate from trusted executable Vue content registrations. The same interaction-handler registry is passed to the facade and renderer; native Vue listeners observe emits, while `ready` exists only in that shared handler registry and is not a Vue emit.

The host owns the controlled scene. A `design-change` emit carries the candidate design; the host awaits compilation and replaces the scene only when the newest request succeeds. A failed newest edit reports its compile diagnostics, restores the facade to the last accepted design, and leaves the last successful scene mounted; a stale result cannot overwrite or roll back a newer edit. Successful scene diagnostics flow once through the renderer's `diagnostic` listener. The exposed ref is nullable around mount/unmount and calls `getDesigner()` only after Vue supplies the component instance. Mount failure releases the partial app, facade, and host. Teardown is idempotent, ignores persisted page transitions, and unmounts Vue before disposing the facade and removing the host.