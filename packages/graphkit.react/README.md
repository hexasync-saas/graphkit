# @beehexa/graphkit.react

Show a graphkit canvas in your React 18 or 19 app with one component, follow its graph with one hook, and draw nodes with your own React components.

| Item | Detail |
| --- | --- |
| Use it when | Your app is built with React and React DOM 18.2 or 19 |
| Entry points | `GraphkitCanvas`, `useGraphkit`, `createReactRenderer` |
| What it adds | React lifecycle and state. The canvas, routing, layout, interaction and look come from `@beehexa/graphkit` |
| FSD layer | app |
| Core docs | [Tutorial](https://www.npmjs.com/package/@beehexa/graphkit#tutorial-your-first-canvas), [Concepts](https://www.npmjs.com/package/@beehexa/graphkit#concepts), [API reference](https://www.npmjs.com/package/@beehexa/graphkit#api-reference) |

| Export | What it does |
| --- | --- |
| `GraphkitCanvas` | Creates a canvas in its own `<div>`, follows the `graph` prop, hands the canvas to its `ref` and destroys it on unmount |
| `useGraphkit` | Follows a canvas or graph state with `useSyncExternalStore` and returns its revision and graph |
| `createReactRenderer` | Draws a node, edge, edge label or handle with your own React component |

## Install

```sh
npm install @beehexa/graphkit @beehexa/graphkit.react react react-dom
```

`@beehexa/graphkit`, `react` and `react-dom` are peer dependencies, so your app controls their versions.

## Quick start

1. Import the theme once and render your app.

   ```tsx
   // main.tsx
   import '@beehexa/graphkit/theme.css';
   import { StrictMode } from 'react';
   import { createRoot } from 'react-dom/client';
   import { App } from './App';

   createRoot(document.getElementById('app')!).render(
     <StrictMode>
       <App />
     </StrictMode>,
   );
   ```

2. Write the graph data in its own module, outside any render, so the object stays the same between renders.

   ```ts
   // graph.ts
   import type { WorkflowCanvasGraph } from '@beehexa/graphkit';

   export const graph: WorkflowCanvasGraph = {
     nodes: [
       { id: 'receive', label: 'Receive order', position: { x: 0, y: 0 } },
       { id: 'ship', label: 'Ship order', position: { x: 280, y: 0 } },
     ],
     edges: [{ id: 'receive-ship', source: 'receive', target: 'ship' }],
   };
   ```

3. Write a component that follows the graph with `useGraphkit`.

   ```tsx
   // NodeCount.tsx
   import type { WorkflowCanvas } from '@beehexa/graphkit';
   import { useGraphkit } from '@beehexa/graphkit.react';

   export function NodeCount({ canvas }: { canvas: WorkflowCanvas | null }) {
     const { graph } = useGraphkit(canvas);
     return <p>{graph?.nodes.length ?? 0} nodes</p>;
   }
   ```

4. Render the canvas with a height, and fit the view when the canvas arrives in the `ref`.

   ```tsx
   // App.tsx
   import { useCallback, useState } from 'react';
   import type { WorkflowCanvas } from '@beehexa/graphkit';
   import { GraphkitCanvas } from '@beehexa/graphkit.react';
   import { graph } from './graph';
   import { NodeCount } from './NodeCount';

   export function App() {
     const [canvas, setCanvas] = useState<WorkflowCanvas | null>(null);
     const ready = useCallback((handle: WorkflowCanvas | null) => {
       setCanvas(handle);
       handle?.fitView();
     }, []);
     return (
       <>
         <GraphkitCanvas ref={ready} graph={graph} style={{ height: 480 }} />
         <NodeCount canvas={canvas} />
       </>
     );
   }
   ```

**Result:** the page shows two connected cards, fitted to a 480 px area, and the text "2 nodes". The core [tutorial](https://www.npmjs.com/package/@beehexa/graphkit#tutorial-your-first-canvas) explains each part of the canvas.

## Guides

### Replace the graph

**Before you start:** you have `App.tsx` from the [Quick start](#quick-start).

1. Keep the graph in state.

   ```tsx
   // App.tsx
   const [shown, setShown] = useState(graph);
   ```

2. Set a new graph object in an event handler.

   ```tsx
   // App.tsx
   const addStep = () =>
     setShown((current) => ({
       ...current,
       nodes: [
         ...current.nodes,
         { id: 'notify', label: 'Notify', position: { x: 560, y: 0 } },
       ],
     }));
   ```

3. Pass `shown` to the `graph` prop.

   ```tsx
   // App.tsx
   <GraphkitCanvas ref={ready} graph={shown} style={{ height: 480 }} />
   ```

**Result:** each new object replaces the graph with `canvas.setGraph`, and the viewport stays where it is. User edits on the canvas do not need to flow back through the prop.

### Listen to canvas events

**Before you start:** you have `App.tsx` from the [Quick start](#quick-start).

1. Subscribe in a `useEffect` that depends on the canvas, and return the unsubscribe function.

   ```tsx
   // App.tsx
   useEffect(() => {
     if (!canvas) return;
     return canvas.on('selectionChange', (nodeId) => {
       console.log(`Selected node: ${nodeId ?? 'none'}`);
     });
   }, [canvas]);
   ```

**Result:** the console logs the selected node ID. React unsubscribes when the canvas changes or the component unmounts. The [API reference](https://www.npmjs.com/package/@beehexa/graphkit#api-reference) lists every event.

### Change options after the canvas is created

**Before you start:** you have `App.tsx` from the [Quick start](#quick-start).

1. Call a setter on the canvas handle. The `options` prop is read only once.

   ```tsx
   // App.tsx
   const hideJumpLinks = () => canvas?.setJumpsEnabled(false);
   ```

2. Optional: to start over with new options, keep them in state with a version number. Import the `WorkflowCanvasOptions` type from `@beehexa/graphkit`.

   ```tsx
   // App.tsx
   const [setup, setSetup] = useState({
     version: 0,
     options: { jumps: true } as WorkflowCanvasOptions,
   });
   const useNewOptions = (options: WorkflowCanvasOptions) =>
     setSetup((current) => ({ version: current.version + 1, options }));
   ```

3. Pass the version as `key`, so a new version creates a new canvas.

   ```tsx
   // App.tsx
   <GraphkitCanvas
     key={setup.version}
     ref={ready}
     graph={graph}
     options={setup.options}
     style={{ height: 480 }}
   />
   ```

**Result:** the setter changes the live canvas. A new `key` destroys the canvas and creates a new one with the new options.

### Draw nodes with your own React components

**Before you start:** you have `App.tsx` from the [Quick start](#quick-start).

1. Write a component that takes one prop, `context`.

   ```tsx
   // StepCard.tsx
   import type { ReactRendererProps } from '@beehexa/graphkit.react';

   export function StepCard({ context }: ReactRendererProps) {
     const { label } = context.state as { label?: string };
     return <strong>{label}</strong>;
   }
   ```

2. Register it for a node type, once, outside any render.

   ```ts
   // renderers.ts
   import {
     createWorkflowRendererRegistry,
     type WorkflowCanvasRendererContext,
   } from '@beehexa/graphkit';
   import { createReactRenderer } from '@beehexa/graphkit.react';
   import { StepCard } from './StepCard';

   export const renderers =
     createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(
       (failure) => console.error(failure.error),
     );
   renderers.register('node', 'step', createReactRenderer(StepCard));
   ```

3. Pass the registry in `options`, and set `type: 'step'` on the nodes it draws.

   ```tsx
   // App.tsx
   <GraphkitCanvas
     graph={graph}
     options={{ renderers }}
     style={{ height: 480 }}
   />
   ```

**Result:** every node with `type: 'step'` is drawn by `StepCard`. The [renderer contract](https://www.npmjs.com/package/@beehexa/graphkit#custom-renderers-1) describes the full context.

## How it works

| When | What `GraphkitCanvas` does |
| --- | --- |
| First commit | In a microtask, calls `createWorkflowCanvas` with its `<div>`, `graph` and `options`, then hands the canvas to `ref` |
| A new `graph` object arrives | In a microtask, calls `canvas.setGraph` with it |
| Unmount | Hands `null` to `ref`, then calls `canvas.destroy()` in a microtask |

The component creates, updates and destroys the canvas in a microtask after React commits, never inside the commit. Renderers built with `createReactRenderer` can then render their own React roots synchronously.

The component compares the `graph` prop by identity, so only a new object reaches `setGraph`. `useGraphkit` reads the graph once per committed revision.

## Reference

### GraphkitCanvas props

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `graph` | `WorkflowCanvasGraph` | Yes | The initial graph. A new object later replaces it with `canvas.setGraph`; the same object again does nothing |
| `options` | `WorkflowCanvasOptions` | No | The third argument of `createWorkflowCanvas`, read once when the canvas is created |
| `ref` | `Ref<WorkflowCanvas \| null>` | No | Receives the canvas once it exists, and `null` before and after. A state setter or callback re-renders your component |
| `className`, `style`, `aria-*` and other `<div>` attributes | — | No | Go to the component's `<div>` |

### GraphkitCanvas events

| Event | How to receive it |
| --- | --- |
| Any canvas event | The component has no event props. Subscribe with `canvas.on(type, listener)` in an effect that depends on the canvas |

### GraphkitCanvas children

| Children | Content |
| --- | --- |
| None | The component renders one `<div>` that the canvas owns |

### Lifecycle

| Behaviour | Detail |
| --- | --- |
| Timing | The canvas is created, updated and destroyed in a microtask after React commits |
| `StrictMode` | Supported |
| Errors on creation | Thrown during the next render, where your error boundary catches them |

### useGraphkit

`useGraphkit(source)` returns `{ revision, graph }`.

| Value of `source` | What it follows |
| --- | --- |
| A canvas handle | Its `graphState` |
| A graph state | The graph state directly |
| `null` or `undefined` | Nothing yet; both results are `undefined` |

| Return | Type | Meaning |
| --- | --- | --- |
| `revision` | `number \| undefined` | Changes on every committed graph change. `undefined` while there is no source |
| `graph` | `GraphStateSnapshot \| undefined` | A detached snapshot at `revision`, read once per revision. `undefined` while there is no source |

### createReactRenderer

`createReactRenderer(Component)` returns a renderer for `registry.register(kind, type, renderer)`.

| Item | Detail |
| --- | --- |
| Kinds | `node`, `edge`, `edge-label` or `handle` |
| Component props | One prop, `context`: the state, its geometry and the canvas `commands` (`ReactRendererProps`) |
| Rendering | Each mount is its own React root inside the element the canvas owns (SVG for edges and edge labels) |
| Timing | Rendered synchronously, so the canvas measures the drawn content |
| Commands | `context.commands` always call the newest context, and do nothing after the renderer is disposed |

### Exported types

| Type | Meaning |
| --- | --- |
| `GraphkitCanvasProps` | The props of `GraphkitCanvas` |
| `GraphkitSource` | What `useGraphkit` follows: a canvas handle or a graph state |
| `GraphkitGraph` | The return value of `useGraphkit` |
| `ReactRendererProps` | The props a renderer component receives |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| You create the `graph` object during render | Each render replaces the graph on the canvas | Create it outside render, in state, or with `useMemo` |
| You change the same `graph` object in place | The canvas does not update | Pass a new object |
| You change `options` after mount | The canvas ignores the change | Use a canvas setter, or give the component a new `key` |
| The component has no height | The canvas has no area | Set a height through `style` or `className` |
| `createWorkflowCanvas` throws, for example on duplicate node IDs | The error is thrown during the next render | Wrap the component in an error boundary |
| You read the ref before the canvas exists or after unmount | It is `null` | Use a state setter or callback as `ref`, and check for `null` |
| The graph state has no revision support | `useGraphkit` throws `Framework store requires graph revision support.` | Pass a canvas, or a graph state with `getRevision` |
| A renderer component needs context from providers around `GraphkitCanvas` | It does not see them, because it is a separate React root | Wrap the renderer component in the providers it needs |
| You call a canvas method that re-renders custom nodes, such as `setGraph`, inside an effect | React postpones the nested render and warns | Call it from an event handler, or outside React's render and commit |
| A removed component still calls `context.commands` | Nothing happens | Nothing |

## Related

- [Tutorial](https://www.npmjs.com/package/@beehexa/graphkit#tutorial-your-first-canvas): the canvas from zero, in plain TypeScript.
- [Concepts](https://www.npmjs.com/package/@beehexa/graphkit#concepts): the terms and bounded contexts.
- [Graph data](https://www.npmjs.com/package/@beehexa/graphkit#graph-data-and-updates): replace, control and save the graph.
- [Custom renderers](https://www.npmjs.com/package/@beehexa/graphkit#custom-renderers-1): the renderer contract and context.
- [API reference](https://www.npmjs.com/package/@beehexa/graphkit#api-reference): every option, method and event.
- [Vue binding](https://www.npmjs.com/package/@beehexa/graphkit.vue): the same features for Vue.

## Licence

| Item | Detail |
| --- | --- |
| Licence | Source-available; see `LICENSE` in the package |
| Covers | `@beehexa/graphkit`, `@beehexa/graphkit.vue` and `@beehexa/graphkit.react` |
| Website | [www.beehexa.com](https://www.beehexa.com/) |
