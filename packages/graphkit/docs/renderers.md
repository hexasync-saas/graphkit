# Custom renderers

Draw a node, edge, edge label or handle with your own code or component, while the canvas keeps layout, routing and interaction.

| Item | Detail |
| --- | --- |
| Use it when | The built-in card, edge line, label or handle cannot show what you need |
| Entry point | `createWorkflowRendererRegistry(onError)`, passed as the `renderers` canvas option |
| Framework-free renderer | `createWorkflowDomRenderer(draw)` |
| Vue and React | `createVueRenderer` from `@beehexa/graphkit.vue`, `createReactRenderer` from `@beehexa/graphkit.react` |
| Bounded context | [Presentation](concepts.md#bounded-contexts) |
| FSD layer | shared |
| Related | [Rendering](rendering.md), [Edge routing](routing.md), [Connections](connections.md), [Export](export.md) |

A [renderer](concepts.md#glossary) draws inside an element the canvas owns. The canvas still positions, measures, selects and routes it.

## Guides

### Render a node with your own component

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

1. Create a renderer registry. Its callback receives every renderer failure.

   ```ts
   // renderers.ts
   import {
     createWorkflowRendererRegistry,
     type WorkflowCanvasRendererContext,
   } from '@beehexa/graphkit';

   export const renderers =
     createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(
       (failure) => console.error(failure.error),
     );
   ```

2. Register a renderer for the node type `badge`. Pick the block for your framework.

   **Vanilla TypeScript**

   ```ts
   // badge.ts
   import { createWorkflowDomRenderer } from '@beehexa/graphkit';
   import { renderers } from './renderers';

   renderers.register('node', 'badge', createWorkflowDomRenderer(
     (context, document) => {
       const label = document.createElement('strong');
       label.textContent = (context.state as { label?: string }).label ?? '';
       return label;
     },
   ));
   ```

   **Vue**

   ```ts
   // badge.ts
   import { defineComponent, h, type PropType } from 'vue';
   import type { WorkflowCanvasRendererContext } from '@beehexa/graphkit';
   import { createVueRenderer } from '@beehexa/graphkit.vue';
   import { renderers } from './renderers';

   const Badge = defineComponent({
     props: {
       context: {
         type: Object as PropType<WorkflowCanvasRendererContext>,
         required: true,
       },
     },
     setup: (props) => () =>
       h('strong', (props.context.state as { label?: string }).label ?? ''),
   });

   renderers.register('node', 'badge', createVueRenderer(Badge));
   ```

   **React**

   ```tsx
   // badge.tsx
   import {
     createReactRenderer,
     type ReactRendererProps,
   } from '@beehexa/graphkit.react';
   import { renderers } from './renderers';

   function Badge({ context }: ReactRendererProps) {
     return <strong>{(context.state as { label?: string }).label}</strong>;
   }

   renderers.register('node', 'badge', createReactRenderer(Badge));
   ```

3. Give the nodes the type, and pass the registry when you create the canvas.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';
   import { renderers } from './renderers';
   import './badge';

   const nodes = graph.nodes.map((node) => ({ ...node, type: 'badge' }));
   const canvas = createWorkflowCanvas(host, { ...graph, nodes }, {
     renderers,
   });
   ```

**Result:** every node of type `badge` shows your bold label. With Vue or React, pass `renderers` in the component's `options` instead.

### Update a node in place instead of redrawing it

**Before you start:** you have the `renderers` registry from [the first guide](#render-a-node-with-your-own-component).

By default, `createWorkflowDomRenderer` draws the view again on each update and replaces it. Return an `update` function to change it in place.

1. Return `{ node, update }` from the draw function.

   ```ts
   // counter.ts
   import { createWorkflowDomRenderer } from '@beehexa/graphkit';
   import { renderers } from './renderers';

   const labelOf = (state: unknown) =>
     (state as { label?: string }).label ?? '';

   renderers.register('node', 'counter', createWorkflowDomRenderer(
     (context, document) => {
       const text = document.createElement('span');
       text.textContent = labelOf(context.state);
       return {
         node: text,
         update: (next) => {
           text.textContent = labelOf(next.state);
         },
       };
     },
   ));
   ```

**Result:** the same element stays in the page across updates; only its text changes.

### Draw your own edge

**Before you start:** you have the `renderers` registry from [the first guide](#render-a-node-with-your-own-component).

1. Register an `edge` renderer. Draw an SVG path from the routed endpoints in `context.geometry`.

   ```ts
   // direct-edge.ts
   import {
     getStraightPath,
     type WorkflowCanvasRendererContext,
   } from '@beehexa/graphkit';
   import { renderers } from './renderers';

   const svg = 'http://www.w3.org/2000/svg';

   renderers.register('edge', 'direct', (element, context) => {
     const path = document.createElementNS(svg, 'path');
     path.setAttribute('fill', 'none');
     element.append(path);
     const draw = (next: WorkflowCanvasRendererContext) => {
       const { source, target } = next.geometry;
       if (!source || !target) return;
       const [d] = getStraightPath({
         sourceX: source.x,
         sourceY: source.y,
         targetX: target.x,
         targetY: target.y,
       });
       path.setAttribute('d', d);
       path.setAttribute('stroke', next.edgePresentation?.stroke ?? 'gray');
       next.commands.setEdgeInteractionPath?.(d);
     };
     draw(context);
     return { update: draw, dispose: () => path.remove() };
   });
   ```

2. Set `type: 'direct'` on the edges that use it.

   ```ts
   // main.ts
   const edges = graph.edges.map((edge) => ({ ...edge, type: 'direct' }));
   ```

**Result:** the edge is a straight line. `setEdgeInteractionPath` makes the pointer hit area and the keyboard focus ring follow your line, not the routed one.

### Show your own content in an edge label

**Before you start:** you have the `renderers` registry from [the first guide](#render-a-node-with-your-own-component).

1. Register an `edge-label` renderer. It draws into an SVG group already moved to the label point.

   ```ts
   // price-label.ts
   import { renderers } from './renderers';

   const svg = 'http://www.w3.org/2000/svg';

   renderers.register('edge-label', 'price', (element, context) => {
     const text = document.createElementNS(svg, 'text');
     text.setAttribute('text-anchor', 'middle');
     element.append(text);
     const draw = (next: typeof context) => {
       text.textContent = (next.state as { label?: string }).label ?? '';
     };
     draw(context);
     return { update: draw, dispose: () => text.remove() };
   });
   ```

2. Set `labelType: 'price'` on the edges that use it.

   ```ts
   // main.ts
   const edges = graph.edges.map((edge) => ({ ...edge, labelType: 'price' }));
   ```

**Result:** your text replaces the built-in label. The built-in edge path and its interaction stay as they are.

### Draw your own connection handle

**Before you start:** you have the `renderers` registry from [the first guide](#render-a-node-with-your-own-component).

1. Register a `handle` renderer. Read `handleConnection.valid` while the user drags a connection.

   ```ts
   // dot-handle.ts
   import { renderers } from './renderers';

   renderers.register('handle', 'dot', (element, context) => {
     const dot = document.createElement('span');
     element.append(dot);
     const draw = (next: typeof context) => {
       const valid = next.handleConnection?.valid;
       dot.textContent = valid === false ? '×' : '•';
     };
     draw(context);
     return { update: draw, dispose: () => dot.remove() };
   });
   ```

2. Set `type: 'dot'` on a handle, and add the node to `graph.nodes`.

   ```ts
   // main.ts
   const node = {
     id: 'review',
     label: 'Review',
     position: { x: 160, y: 120 },
     handles: [
       { id: 'in', kind: 'target' as const, side: 'left' as const },
       { id: 'out', kind: 'source' as const, side: 'right' as const, type: 'dot' },
     ],
   };
   ```

**Result:** the `out` handle shows a dot, and a cross while it is an invalid target. See [Connections](connections.md) for handle rules.

## How it works

```mermaid
sequenceDiagram
  participant Canvas as Canvas
  participant Registry as Renderer registry
  participant Yours as Your renderer
  Canvas->>Registry: Mount the node, edge, label or handle of this type
  Registry->>Yours: Call mount with the element and the context
  Yours-->>Canvas: Return update and dispose
  Canvas->>Yours: Call update with each newer context
  Canvas->>Yours: Call dispose once when the item leaves
  Yours-->>Registry: A thrown error goes to onError
```

The canvas owns the element it hands out. Your renderer draws inside it, and never moves, replaces or restyles it.

`update` always receives a newer context, never an older one. `dispose` runs once and removes everything the renderer added.

When the canvas draws many nodes in one pass, it draws all built-in cards first and then calls the custom renderers in node order. See [Render order](#render-order) for the exact rules.

## Reference

### The renderer contract

```text
mount(element, context) → { update(context), dispose() }
```

| Part | Rule |
| --- | --- |
| `element` | Owned by the canvas. Draw inside it; never move, replace or restyle it |
| `update(context)` | Receives each newer context; never an older one |
| `dispose()` | Removes everything the renderer added; called once |
| Types | `WorkflowRendererMount` and `WorkflowRendererMounted`; the same shape as `WorkflowRendererFactory` |

### Renderer kinds

| Kind | Registered with | Drawn into | Matches |
| --- | --- | --- | --- |
| Node | `register('node', type, mount)` | An HTML element | Node `type` |
| Edge | `register('edge', type, mount)` | An SVG element | Edge `type` |
| Edge label | `register('edge-label', type, mount)` | An SVG group at the label point | Edge `labelType` |
| Handle | `register('handle', type, mount)` | The handle element | Handle `type` |

### Registry

| Method | Description |
| --- | --- |
| `createWorkflowRendererRegistry(onError)` | Creates a registry; `onError(failure)` receives renderer failures |
| `register(kind, type, mount)` | Adds or replaces a renderer and returns a function that removes it |
| `has(kind, type)` | `true` when a renderer is registered |
| `subscribe(listener)` | Calls `listener({ kind, type })` when a registration changes; returns an unsubscribe function |
| `mount(kind, type, element, context)` | Mounts a renderer and returns `{ failed, update, dispose }` |

| Failure field | Meaning |
| --- | --- |
| `kind`, `type`, `id` | The renderer and the item it drew |
| `phase` | `'mount'`, `'update'` or `'dispose'` |
| `error` | The thrown value |

### Framework renderers

| Function | Package | Behaviour |
| --- | --- | --- |
| `createWorkflowDomRenderer(draw)` | `@beehexa/graphkit` | `draw(context, document)` returns a DOM node, or `{ node, update?, dispose? }` |
| `createVueRenderer(component, { appContext? })` | `@beehexa/graphkit.vue` | The component gets one prop, `context`, and is patched in place on each update |
| `createReactRenderer(Component)` | `@beehexa/graphkit.react` | The component gets one prop, `context`; each mount is its own React root, rendered synchronously |

In Vue and React, `context.commands` always reach the newest context and do nothing after disposal.

### Renderer context

| Field | Kinds | Meaning |
| --- | --- | --- |
| `id`, `type` | all | Item ID and registered type |
| `state` | all | The node, edge or handle record |
| `geometry` | all | `{ x, y, width, height }`; edges add `path`, `source`, `target`, `sourceSide`, `targetSide` |
| `commands` | all | See [Commands](#commands) |
| `dragging` | node | `true` only for the node dragged directly, from drag start to stop or cancel. Never in graph data |
| `interaction` | node | Effective `{ draggable, connectable, selectable }`, including per-node overrides |
| `stackingLevel` | node | Resolved stacking level, with parent and selection rules, before DOM layering |
| `deletable` | node, edge | Effective delete permission; see the row below |
| `edgeInteraction` | edge | Effective `{ selectable, reconnectable }`, including per-edge overrides |
| `edgeSemantics`, `edgePresentation` | edge | Immutable execution, tone, selection, hover and trace snapshots, and the resolved stroke |
| `markers` | edge | Resolved `start` and `end` SVG URLs |
| `handleInteraction` | handle | Effective `{ connectable, canStart, canEnd }` |
| `handleConnection` | handle | Transient `{ connectingFrom, connectingTo, valid, indicator }` |

| Rule | Detail |
| --- | --- |
| `deletable` | Nodes default to `true`. Edges use their own value, then `defaultEdgeOptions.deletable`, then `true`. It does not predict your hooks or controlled acceptance |
| `edgeInteraction.reconnectable` | Policy, whether or not a reconnect listener is attached |
| Node `label` and `data` | Reach node renderers and minimap callbacks. Plain data is copied per call; your own objects keep their identity |
| Interaction changes | Update the affected node renderers without adding derived values to the graph |

### Commands

| Command | Kinds | Description |
| --- | --- | --- |
| `selectNode(id)` | all | Selects a node |
| `requestMeasurement()` | all | Measures the item again, for routing and layout |
| `setEdgeInteractionPath(path)` | edge | Aligns the hit path and focus ring with your drawing; `null` restores the routed path |
| `createConnectionObserver()` | all | Observes connections; see [Connections](connections.md) |
| `createConnectionGeometryObserver()` | all | Observes connection geometry; see [Connections](connections.md) |

### Custom edges

| Feature | Rule |
| --- | --- |
| Geometry | `context.geometry` holds the route's `source`, `target`, `sourceSide`, `targetSide`, label position and path, in graph coordinates. It updates when the route changes |
| Interaction path | Pass SVG path data in scene coordinates, including your own transforms. Recompute it when your drawing changes |
| Return value | `setEdgeInteractionPath` returns `false` after disposal. It never changes graph data or routing |
| Validation | Full path syntax is checked when the browser supports CSS SVG path validation |
| Presentation | You decide how to draw the cues. The canvas still dims your container during a trace; `edgePresentation.opacity` may differ from that trace opacity |
| Markers | `context.markers` has URLs only for explicit marker descriptors or local marker IDs. The implicit marker is not included |
| Marker definitions | Built-in marker definitions update before your callbacks and follow trace and theme |

### Path helpers

| Helper | Returns |
| --- | --- |
| `getStraightPath`, `getBezierPath`, `getSimpleBezierPath`, `getSmoothStepPath` | `[path, labelX, labelY, offsetX, offsetY]` for finite endpoints |
| `getEdgeCenter`, `getBezierEdgeCenter` | `[x, y, offsetX, offsetY]`: a label position and source-relative offsets |

`getSmoothStepPath` accepts `centerX`, `centerY`, `offset` and `borderRadius`. Bézier centres are taken at t = 0.5.

### Edge labels

| Rule | Detail |
| --- | --- |
| Input | An SVG group moved to the route's label point, the immutable edge state, geometry in graph coordinates and the commands |
| Built-in parts | The edge path and its interaction stay active |
| Precedence | A custom `edge` renderer owns its whole edge and wins over a label renderer |
| Unregistered `labelType` | Falls back to the string `label` |
| Export | Visible label content is part of the PNG |

### Custom handles

| Rule | Detail |
| --- | --- |
| `handleInteraction` | Applied after canvas, node and handle policies. A policy change updates only the handles whose permissions changed |
| `handleConnection.valid` | `null` when this handle is not a validated target |
| Built-in handles | Expose matching `data-connection-*` attributes and token-based valid and invalid outlines |
| Gesture state | Never written into graph data |
| Cancelled events | Call `preventDefault()` on a pointer or click event to keep it; the canvas leaves it to you. Reconnect controls follow the same rule |
| Custom node renderers | Own their handle configuration |

### Render order

When the canvas draws the nodes of a graph in one pass, it calls your code in this order:

1. It reads the sizes of all nodes, then draws and fits every built-in card of the pass.
2. It calls the custom node and handle renderers, in node order.
3. A pass in which a node changes kind, for example from a card to a custom renderer, keeps node-by-node order.

For nodes `[n0 with a custom renderer, n1 with a built-in card]`, card n1 is complete when n0 mounts. A custom renderer can find later custom-rendered nodes still empty.

| Difference from node-by-node drawing | Detail |
| --- | --- |
| Card icons | `cardIconRenderer` runs while its card is drawn, so before the custom renderers of earlier nodes |
| Text callbacks | `texts` and `ariaLabelConfig` callbacks run before the pass's custom renderers. Handle labels are read when the handle is drawn |
| A renderer changes a card node | The card is drawn with the old data, then again. The final card is the same |
| A renderer changes other sizes | For example by adding a stylesheet: those nodes can get the old size first, then one `update` with the final size |

### Other render hooks

| Hook | Page |
| --- | --- |
| `cardIconRenderer` | [Rendering](rendering.md#card-icons) |
| `findRenderOption` | [Find and trace](find-and-trace.md#custom-result-content) |
| Minimap `nodeRenderer` | [Viewport](viewport.md#custom-minimap-nodes) |
| `renderResizeControl` | [Resize](resize.md#custom-control-content) |
| `viewerActions.dockRenderer`, `dockIcons` | [Controls and panels](controls-and-panels.md#dock-extensions) |
| Legend `renderIcon` | [Controls and panels](controls-and-panels.md#legend) |
| `panel.mount`, `panel.headerIcon` | [Controls and panels](controls-and-panels.md#detail-panel) |
| `connection.lineRenderer` | [Connections](connections.md#custom-line-context) |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| A renderer throws | `onError` receives `{ kind, type, id, phase, error }` | Log it or show a fallback |
| `onError` rethrows during a pass | The pass ends. Drawn cards stay; nodes whose renderer had not drawn, including the failing one, stay empty until the next graph update | Do not rethrow, or update the graph again |
| After a rethrown error | Later nodes get their new size at the next measurement | Nothing |
| A renderer changes the graph or destroys the canvas from `mount` or `update` | Renderers not yet called get the current state; removed ones are not called | Nothing |
| The size at `mount` is not final | One later `update` carries the final size | Always draw from the latest context |
| A node or edge `type` has no registered renderer | The default drawing is used | Register the type. Set `diagnostics.missingRendererTypes` to get `MISSING_NODE_RENDERER` or `MISSING_EDGE_RENDERER` |
| A registered node renderer and `cardLook` | The renderer wins over the built-in card | Remove one of them |
| A custom node renderer | It owns its handles and presentation; the built-in node fields do not apply | Draw them yourself |
| `setEdgeInteractionPath` after disposal | Returns `false` | Nothing |
| A React renderer needs context providers | It is a separate React root and does not see the providers around `GraphkitCanvas` | Wrap the component in the providers it needs |
| A React renderer triggers `setGraph` inside an effect | React postpones the nested render and warns | Call it from an event handler |
| A Vue renderer needs `provide`, plugins or global components | It renders on its own | Pass `{ appContext }` to `createVueRenderer` |

## Related

- [Rendering](rendering.md): the built-in card and edge fields you may not need to replace.
- [Edge routing](routing.md): the route your edge renderer draws along.
- [Connections](connections.md): handles and connection rules.
- [Export](export.md): make custom content exportable.
