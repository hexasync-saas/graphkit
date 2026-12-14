# @beehexa/graphkit.react

Use the graphkit canvas in a React 18 or 19 application. This package is a thin binding over
[`@beehexa/graphkit`](https://www.beehexa.com/): the canvas, its routing, interaction and default
beehexa.design look all come from the core. The binding gives you three things:

| Export | What it does |
| --- | --- |
| `GraphkitCanvas` | A component that creates a canvas in its own `<div>`, follows the `graph` prop, hands the canvas handle to its `ref` and destroys the canvas on unmount |
| `useGraphkit` | A hook that follows a canvas or graph state with `useSyncExternalStore` and returns its revision and graph |
| `createReactRenderer` | Draws a node, edge, edge label or handle with your own React component |

## Install

```sh
npm install @beehexa/graphkit @beehexa/graphkit.react react react-dom
```

The core, `react` and `react-dom` are peer dependencies, so your application controls their versions.

## Draw a graph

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

- `graph` is the initial graph. Pass a **new** graph object to replace it; the canvas keeps its
  viewport. Re-rendering with the same object does nothing, so create the graph outside render or
  with `useMemo`. Edits the user makes on the canvas do not need to flow back through the prop.
- `options` (the third argument of `createWorkflowCanvas`) are read once, when the canvas is created.
  Change them later with the canvas handle's setters, or give the component a new `key`.
- The `ref` receives the canvas handle once the canvas exists, and `null` before and after. A state
  setter as the ref (`ref={setCanvas}`) re-renders your component when the canvas arrives.
- The canvas is created, updated and destroyed in a microtask after React commits, so renderers can
  render their own React roots synchronously. `StrictMode` is supported.
- If creating the canvas throws (for example on duplicate node ids), the error is thrown during the
  next render, where your error boundary catches it.
- Other props (`className`, `style`, `aria-*`) go to the `<div>`. Give it an explicit height.

## Follow the graph

`useGraphkit(source)` accepts a canvas handle or a graph state, or `null` until it exists. It returns
`{ revision, graph }`: `revision` changes on every committed graph change, and `graph` is a detached
snapshot read once per revision.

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

The component receives one prop, `context`: the node, edge or handle state, its geometry and the
canvas `commands`. Each mount is its own React root inside the element the canvas owns (SVG for
edges and edge labels), rendered synchronously so the canvas measures the drawn content.

- `context.commands` always call the newest context, and do nothing after the renderer is disposed.
- Being a separate root, the component does not see the context providers around
  `GraphkitCanvas`. Wrap it in the providers it needs.
- Call canvas methods that re-render custom nodes (such as `setGraph`) from event handlers or
  outside React's render and commit. Inside an effect, React postpones the nested render and warns.

## Licence

Source-available; see [LICENSE](./LICENSE). The same text covers `@beehexa/graphkit`,
`@beehexa/graphkit.vue` and `@beehexa/graphkit.react`. Website: https://www.beehexa.com/
