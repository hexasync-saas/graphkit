<!-- Canonical source: bwd://docs/quickstart; section 1 -->
# Quickstart — first workflow rendering

Save this complete TypeScript ESM entry as `quickstart.browser.ts` in your application. Install the locally packed Workflow Designer packages and their required dependencies, then include it in a browser TypeScript bundler or module host with a standards DOM providing `document` and `window`. Alternatively, build Graphkit with `corepack yarn install` and `corepack yarn build:packages` and use the workspace packages during development. No extension or HexaSync checkout is required.

Direct imports and peer assumptions:

- `@beehexa/workflow-designer-docs` — no peer dependencies.
- `@beehexa/workflow-designer-core` — no peer dependencies.
- `@beehexa/workflow-designer-vanilla` — no peer dependencies; a standards DOM is required.

```ts
import { canonicalProfileExamples } from '@beehexa/workflow-designer-docs';
import {
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type WorkflowDefinition,
} from '@beehexa/workflow-designer-core';
import {
  createVanillaWorkflowRenderer,
  type VanillaWorkflowRendererHandle,
} from '@beehexa/workflow-designer-vanilla';

const starter = canonicalProfileExamples.find(example => example.id === 'starter-profile');
if (starter === undefined) {
  throw new Error('The shipped starter-profile example is unavailable.');
}

const workflow: WorkflowDefinition = {
  id: 'quickstart-workflow',
  name: 'Quickstart workflow',
  steps: [{ id: 'first-step', type: 'quickstart', rootStep: true }],
};

const design = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['quickstart-workflow'],
  nodes: {
    'first-step': {
      workflowPath: ['quickstart-workflow'],
      nodeId: 'first-step',
      position: { x: 48, y: 48 },
      size: { width: 180, height: 88 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 640, height: 360, scale: 1 },
});

const compiled = await compile({
  profile: starter.profile,
  workflow,
  design,
  registrations: [],
});

if (!compiled.ok) {
  throw new Error(compiled.diagnostics
    .map(diagnostic => `${diagnostic.code}: ${diagnostic.safeMessage}`)
    .join('\n'));
}
for (const diagnostic of compiled.diagnostics) {
  console.warn(`${diagnostic.code}: ${diagnostic.safeMessage}`);
}

const { scene } = compiled;
if (scene.nodes.length === 0) {
  throw new Error('Compilation succeeded without a renderable workflow node.');
}

const handlers = defineWorkflowInteractionHandlers({});
const viewport = design.viewport ?? { x: 0, y: 0, width: 640, height: 360, scale: 1 };
const host = document.createElement('div');
host.setAttribute('aria-label', 'Quickstart workflow');
host.style.cssText = 'position:relative;min-height:360px;overflow:auto';

const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    workflows: [],
  },
  layoutRequest: {
    scene: {
      workflowPath: scene.workflowPath,
      workflows: [{
        workflowPath: scene.workflowPath,
        entryStepIdentity: scene.nodes[0]!.id,
      }],
      groups: [],
      nodes: scene.nodes.map(node => ({
        id: node.id,
        workflowPath: node.workflowPath,
        size: { width: node.bounds.width, height: node.bounds.height },
      })),
      routes: scene.routes.map(route => ({
        id: route.id,
        workflowPath: route.workflowPath,
        source: route.source,
        target: route.target,
      })),
    },
    options: {
      direction: 'right',
      horizontalGap: 80,
      verticalGap: 40,
      workflowPadding: 24,
      groupPadding: 16,
      maxOperations: 100_000,
    },
  },
  navigationRequest: {
    scene: {
      workflowPath: scene.workflowPath,
      nodes: scene.nodes,
      routes: scene.routes,
    },
    viewport: { ...viewport, overscan: 40 },
    selection: scene.selection,
    diagnostics: [],
    preferences: scene.preferences,
    semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
    options: { maxOperations: 100_000, maxOverscan: 128 },
  },
  handlers,
  capabilities: {
    moveNode: false,
    resizeNode: false,
    editWaypoints: false,
    editNodeStyle: false,
    editEdgeStyle: false,
    collapseWorkflow: false,
  },
});

let renderer: VanillaWorkflowRendererHandle | undefined;
let disposed = false;
export const disposeQuickstart = () => {
  if (disposed) return;
  disposed = true;
  window.removeEventListener('pagehide', disposeOnPageHide);
  renderer?.dispose();
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent) => {
  if (!event.persisted) disposeQuickstart();
};

try {
  document.body.append(host);
  renderer = createVanillaWorkflowRenderer({
    container: host,
    scene,
    workflow,
    designer,
    handlers,
  });
  const rendererRoot = host.querySelector<HTMLElement>('[data-hexasync-workflow-renderer]');
  if (rendererRoot === null) {
    throw new Error('The Vanilla renderer did not mount its workflow root.');
  }
  rendererRoot.style.height = `${viewport.height}px`;
  window.addEventListener('pagehide', disposeOnPageHide);
} catch (error) {
  disposeQuickstart();
  throw error;
}
```

The `compile` call is asynchronous and requires own data properties for `profile`, `workflow`, `design`, and `registrations`. In particular, `design.nodes` and every node entry must be own data records: a missing, inherited, or accessor-backed value is rejected with `TypeError`, and an accessor is not invoked. Prefer object literals or `defineWorkflowDesign(...)` as above.

Read `scene` only after `ok` is true. A failed result formats each stable diagnostic code with its safe message and throws before mounting; successful recoverable diagnostics remain observable through `console.warn`. Missing starter data, a successful compile without a node, or a failed mount also throws, after disposing any resource already owned by the entry.

The renderer root receives the documented viewport height so its absolutely positioned canvas is visible. Navigation away disposes owned resources unless the page enters the browser back/forward cache. An in-document host, such as a single-page application, must call the exported idempotent `disposeQuickstart()` when it unmounts this entry.

Once dependencies are installed and `build:packages` has completed, this chapter, its starter profile, compilation, and Vanilla mount use artifact-local code and require no network fetch. That does not mean the first dependency installation works offline. This first result is intentionally read-only and does not cover editing, persistence, custom content, custom renderers, profile vocabulary, Playground usage, Vue/React adapters, or a standalone browser runner.