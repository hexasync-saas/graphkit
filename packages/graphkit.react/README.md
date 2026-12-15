# @beehexa/graphkit.react

**Use the graphkit canvas in a React 18 or 19 application: one component, one hook and a renderer adapter that draws nodes with your own React components.**

[Install](#install) · [Quick start](#quick-start) · [Component API](#graphkitcanvas) · [useGraphkit](#usegraphkit) · [React renderers](#draw-nodes-with-react-components) · [Core documentation](#core-documentation) · [Licence](#licence)

This package is a thin binding. The canvas, routing, layout, interaction and the beehexa.design look all come from `@beehexa/graphkit`.

| Export | What it does |
| --- | --- |
| `GraphkitCanvas` | A component that creates a canvas in its own `<div>`, follows the `graph` prop, hands the canvas handle to its `ref` and destroys the canvas on unmount |
| `useGraphkit` | A hook that follows a canvas or graph state with `useSyncExternalStore` and returns its revision and graph |
| `createReactRenderer` | Draws a node, edge, edge label or handle with your own React component |

## Install

```sh
npm install @beehexa/graphkit @beehexa/graphkit.react react react-dom
```

`@beehexa/graphkit`, `react` and `react-dom` (18.2 or 19) are peer dependencies, so your application controls their versions.

## Quick start

```tsx
import '@beehexa/graphkit/theme.css';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { WorkflowCanvas } from '@beehexa/graphkit';
import { GraphkitCanvas, useGraphkit } from '@beehexa/graphkit.react';

// Keep the graph object stable: a new object replaces the graph on the canvas.
const graph = {
  nodes: [
    { id: 'receive', label: 'Receive order', position: { x: 0, y: 0 } },
    { id: 'ship', label: 'Ship order', position: { x: 280, y: 0 } },
  ],
  edges: [{ id: 'receive-ship', source: 'receive', target: 'ship' }],
};

function App() {
  const [canvas, setCanvas] = useState<WorkflowCanvas | null>(null);
  const { graph: current } = useGraphkit(canvas);
  return (
    <>
      <GraphkitCanvas ref={setCanvas} graph={graph} style={{ height: 480 }} />
      <p>{current?.nodes.length ?? 0} nodes</p>
    </>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
```

Import `@beehexa/graphkit/theme.css` once, and give the component an explicit height.

## GraphkitCanvas

### Props

| Prop | Type | Required | Behaviour |
| --- | --- | --- | --- |
| `graph` | `WorkflowCanvasGraph` | yes | The initial graph. Pass a **new** object to replace it with `canvas.setGraph`, which keeps the viewport. The same object again does nothing, so create the graph outside render or with `useMemo`. User edits on the canvas do not need to flow back through the prop |
| `options` | `WorkflowCanvasOptions` | no | The third argument of `createWorkflowCanvas`, read once at creation. Change them later with the canvas setters, or give the component a new `key` |
| `ref` | `Ref<WorkflowCanvas \| null>` | no | Receives the canvas handle once it exists, and `null` before and after. A state setter (`ref={setCanvas}`) re-renders your component when the canvas arrives |
| `className`, `style`, `aria-*` and other `<div>` attributes | | no | Go to the component's `<div>` |

### Events

The component has no event props. Subscribe on the handle with `canvas.on(type, listener)`, for example in an effect that depends on the canvas; see `docs/api-reference.md` in `@beehexa/graphkit`.

### Children

None. The component renders one `<div>` that the canvas owns.

### Lifecycle

| Behaviour | Detail |
| --- | --- |
| Timing | The canvas is created, updated and destroyed in a microtask after React commits, so renderers can render their own React roots synchronously |
| `StrictMode` | Supported |
| Errors | If creating the canvas throws (for example on duplicate node IDs), the error is thrown during the next render, where your error boundary catches it |

## useGraphkit

```tsx
import type { WorkflowCanvas } from '@beehexa/graphkit';
import { useGraphkit } from '@beehexa/graphkit.react';

function NodeCount({ canvas }: { canvas: WorkflowCanvas | null }) {
  const { revision, graph } = useGraphkit(canvas);
  return <p>{graph?.nodes.length ?? 0} nodes at revision {revision}</p>;
}
```

| Input `source` | Accepted |
| --- | --- |
| A canvas handle | Follows its `graphState` |
| A graph state | Follows it directly |
| `null` or `undefined` | Nothing yet; both results are `undefined` |

| Return | Type | Meaning |
| --- | --- | --- |
| `revision` | `number \| undefined` | Changes on every committed graph change |
| `graph` | snapshot or `undefined` | A detached snapshot, read once per revision |

## Draw nodes with React components

```tsx
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { createReactRenderer, type ReactRendererProps } from '@beehexa/graphkit.react';

function Card({ context }: ReactRendererProps) {
  return <strong>{(context.state as { label?: string }).label}</strong>;
}

const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => console.error(failure.error));
renderers.register('node', 'card', createReactRenderer(Card));
// <GraphkitCanvas graph={graph} options={{ renderers }} /> draws every node with `type: 'card'` with Card.
```

| `createReactRenderer(Component)` | Behaviour |
| --- | --- |
| Kinds | Register the result for `node`, `edge`, `edge-label` or `handle` |
| Props | The component receives one prop, `context`: the state, its geometry and the canvas `commands` |
| Rendering | Each mount is its own React root inside the element the canvas owns (SVG for edges and edge labels), rendered synchronously so the canvas measures the drawn content |
| Commands | `context.commands` always call the newest context and do nothing after disposal |
| Context providers | Being a separate root, the component does not see the providers around `GraphkitCanvas`. Wrap it in the providers it needs |
| Re-rendering | Call canvas methods that re-render custom nodes (such as `setGraph`) from event handlers or outside React's render and commit. Inside an effect, React postpones the nested render and warns |

The renderer contract and the full context are documented in `docs/renderers.md` of `@beehexa/graphkit`.

## Core documentation

Everything the canvas does is documented in `@beehexa/graphkit`: its README has the domain model and a capability index, and its `docs/` folder has one page per capability.

## Licence

Source-available; see `LICENSE` in the package. The same text covers `@beehexa/graphkit`, `@beehexa/graphkit.vue` and `@beehexa/graphkit.react`. Website: https://www.beehexa.com/
