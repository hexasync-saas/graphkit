# graphkit

graphkit is a framework-free canvas for graphs and workflows. It draws nodes,
groups and edges with the DOM and SVG, routes edges around obstacles, and
supports selection, history, clipboard, search, minimap, PNG export and a
whiteboard layer. Its default look follows beehexa.design, and a host can
override every colour, renderer and CSS variable.

| Package | What it gives you |
| --- | --- |
| [`@beehexa/graphkit`](packages/graphkit) | The canvas core: `createWorkflowCanvas`, layout, routing, renderers and `theme.css` |
| [`@beehexa/graphkit.vue`](packages/graphkit.vue) | A thin Vue 3 binding: `GraphkitCanvas`, `useGraphkit`, `createVueRenderer` |
| [`@beehexa/graphkit.react`](packages/graphkit.react) | A thin React 18/19 binding: `GraphkitCanvas`, `useGraphkit`, `createReactRenderer` |

## Quick start

Every host imports `@beehexa/graphkit/theme.css` once. It loads the Beehexa
design tokens, and with no other styling option the canvas draws the
beehexa.design look: an icon control dock, cards with an icon tile and kind
line, brand-blue edges and pill edge labels, in light, dark and high contrast.
Give the canvas container an explicit height.

### Vanilla

```sh
npm install @beehexa/graphkit
```

```ts
import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.getElementById('canvas')!, {
  nodes: [
    { id: 'a', label: 'Start', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 0 } },
    { id: 'b', label: 'Finish', cardLook: { kindLabel: 'Action' }, position: { x: 280, y: 0 } },
  ],
  edges: [{ id: 'a-b', source: 'a', target: 'b' }],
});
```

### Vue 3

```sh
npm install @beehexa/graphkit @beehexa/graphkit.vue vue
```

```ts
import '@beehexa/graphkit/theme.css';
import { createApp, defineComponent, h } from 'vue';
import { GraphkitCanvas } from '@beehexa/graphkit.vue';

const graph = {
  nodes: [
    { id: 'a', label: 'Start', position: { x: 0, y: 0 } },
    { id: 'b', label: 'Finish', position: { x: 280, y: 0 } },
  ],
  edges: [{ id: 'a-b', source: 'a', target: 'b' }],
};

createApp(defineComponent({
  setup: () => () => h(GraphkitCanvas, { graph, style: { height: '480px' }, onReady: canvas => canvas.fitView() }),
})).mount('#app');
```

### React 18 or 19

```sh
npm install @beehexa/graphkit @beehexa/graphkit.react react react-dom
```

```tsx
import '@beehexa/graphkit/theme.css';
import { createRoot } from 'react-dom/client';
import { GraphkitCanvas } from '@beehexa/graphkit.react';

// Create the graph once, outside render: a new graph object replaces the graph on the canvas.
const graph = {
  nodes: [
    { id: 'a', label: 'Start', position: { x: 0, y: 0 } },
    { id: 'b', label: 'Finish', position: { x: 280, y: 0 } },
  ],
  edges: [{ id: 'a-b', source: 'a', target: 'b' }],
};

createRoot(document.getElementById('app')!).render(
  <GraphkitCanvas graph={graph} style={{ height: 480 }} ref={canvas => canvas?.fitView()} />,
);
```

Each binding also renders a graph node with a framework component
(`createVueRenderer`, `createReactRenderer`) and exposes the graph reactively
(`useGraphkit`). The runnable apps under [`examples/`](examples) show both.

See [`packages/graphkit/README.md`](packages/graphkit/README.md) for the full
API, and [`packages/graphkit/MIGRATION.md`](packages/graphkit/MIGRATION.md)
if you are moving from `@beehexa/hexasync-workflow-vanilla`.

## Repository layout

| Folder | Content |
| --- | --- |
| `packages/` | The published packages |
| `examples/` | Runnable consumer apps: `vanilla`, `vue`, `react` (built from the packed packages) and `playground` (every canvas feature) |
| `.github/` | Issue and pull request templates |

## Develop

```sh
corepack enable
yarn install --immutable
yarn build
yarn test
yarn test:e2e   # builds the examples from the packed packages and captures light and dark screenshots
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request.

## Licence

graphkit is source-available. See [LICENSE](LICENSE); each package ships the
same text. Website: https://www.beehexa.com/
