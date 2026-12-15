# Custom renderers

| Reader need | Outcome |
| --- | --- |
| Draw a node, edge, edge label or handle your own way | Register a renderer for a type; the canvas mounts, updates and disposes it |
| Use Vue or React components inside the canvas | The bindings adapt components to the same renderer contract |
| Draw an edge that still hit-tests and focuses correctly | Renderer commands align the canvas hit path with your drawing |

## The renderer contract

Every renderer, and every framework binding, implements one contract:

```text
mount(element, context) → { update(context), dispose() }
```

| Part | Rule |
| --- | --- |
| `element` | Owned by the canvas. The renderer draws inside it and never moves, replaces or restyles it |
| `update(context)` | Receives each newer context; never an older one |
| `dispose()` | Removes everything the renderer added; called once |
| Types | `WorkflowRendererMount` and `WorkflowRendererMounted`; the same shape as `WorkflowRendererFactory` |

```ts
import { createWorkflowCanvas, createWorkflowDomRenderer, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';

const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => console.error(failure.error));
renderers.register('node', 'badge', createWorkflowDomRenderer((context, document) => {
  const label = document.createElement('strong');
  label.textContent = (context.state as { label?: string }).label ?? '';
  return label;
}));

createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, {
  nodes: [{ id: 'a', type: 'badge', label: 'Custom', position: { x: 0, y: 0 } }],
  edges: [],
}, { renderers });
```

| Kind | Registered with | Drawn into |
| --- | --- | --- |
| Node | `register('node', type, mount)` | An HTML element; matches node `type` |
| Edge | `register('edge', type, mount)` | An SVG element; matches edge `type` |
| Edge label | `register('edge-label', type, mount)` | An SVG group; matches edge `labelType` |
| Handle | `register('handle', type, mount)` | The handle element; matches handle `type` |

- `createWorkflowDomRenderer(draw)` is the framework-free renderer. `draw(context, document)` returns a node, or `{ node, update, dispose }` to update in place. Without `update`, the view is drawn again and replaced.
- The registry's `onError` receives renderer failures. See [Render order](#render-order) for what happens when it rethrows.
- For Vue and React, use `createVueRenderer` and `createReactRenderer`; see their package READMEs.

## Renderer context

| Field | Kinds | Meaning |
| --- | --- | --- |
| `id`, `type` | all | Record ID and registered type |
| `state` | all | The node, edge or handle record |
| `geometry` | all | `{ x, y, width, height }`; edges add `path`, `source`, `target`, `sourceSide`, `targetSide` |
| `commands` | all | `selectNode`, `requestMeasurement`, `setEdgeInteractionPath`, `createConnectionObserver`, `createConnectionGeometryObserver` |
| `dragging` | node | `true` only for the directly dragged node between drag start and stop or cancel; other selected nodes get `false`. Transient, never in graph data |
| `interaction` | node | Effective `{ draggable, connectable, selectable }`, including per-node overrides |
| `stackingLevel` | node | Resolved stacking level including parent and selection rules, before DOM-layer projection |
| `deletable` | node, edge | Effective element deletion permission. Nodes default to `true`; edges use their own value, then `defaultEdgeOptions.deletable`, then `true`. It does not predict host hooks or controlled acceptance |
| `edgeInteraction` | edge | Effective `{ selectable, reconnectable }`, including per-edge overrides. Reconnectability is policy, whether or not a reconnect listener is attached |
| `edgeSemantics`, `edgePresentation` | edge | Immutable execution, tone, selection, hover and trace snapshots |
| `markers` | edge | Resolved `start` and `end` SVG URLs |
| `handleInteraction` | handle | Effective `{ connectable, canStart, canEnd }` |
| `handleConnection` | handle | Transient `{ connectingFrom, connectingTo, valid, indicator }` |

- Node `label` and `data` reach custom node renderers and minimap callbacks. Plain data is copied per callback, so a renderer cannot change the canvas through it; opaque host objects keep their identity.
- Canvas interaction changes update affected node renderers without adding derived values to the graph.

## Custom edges

| Feature | Rule |
| --- | --- |
| Geometry | `context.geometry` holds immutable `source`, `target`, `sourceSide` and `targetSide` from the computed route, in graph coordinates, with the label position and route path. They update when the route changes |
| Interaction path | `context.commands.setEdgeInteractionPath(path)` aligns the canvas pointer hit path and keyboard focus ring with your drawing. Pass SVG path data in scene coordinates, including your own transforms; `null` restores the routed path |
| Updating it | Recompute the path when your drawing changes. The command returns `false` after disposal and never changes graph data or routing. Full syntax is validated when the browser exposes CSS SVG path validation |
| Presentation | You decide how to draw the semantic cues. The canvas still applies trace dimming to your container; presentation opacity describes the style and may differ from that trace opacity |
| Markers | `context.markers` holds URLs only for explicit marker descriptors or local marker IDs. Omitted or `null` markers have no property; the implicit semantic marker is not an authored marker. Built-in marker definitions update before your callbacks and follow trace and theme |

### Path helpers

| Helper | Returns |
| --- | --- |
| `getStraightPath`, `getBezierPath`, `getSimpleBezierPath`, `getSmoothStepPath` | An SVG path and label values for finite endpoints. Smooth-step supports centre overrides, offset and bend radius. Bézier centres are evaluated at t = 0.5 |
| `getEdgeCenter`, `getBezierEdgeCenter` | A label position and source-relative offsets |

## Edge labels

- An edge sets `labelType` to a type registered with `register('edge-label', type, factory)`.
- The factory gets an SVG group translated to the route label point, the immutable edge state, graph-coordinate geometry and renderer commands. It owns its content and returns `update` and `dispose`.
- The built-in edge path and interaction stay active.
- A custom edge renderer owns its entire edge and takes precedence over a label renderer.
- Unregistered label types fall back to the string label.
- Visible renderer content participates in PNG capture.

## Custom handles

- Handle renderers receive `handleInteraction` after canvas, node and handle policies. Canvas policy changes update only handle renderers whose permissions changed.
- `handleConnection.valid` is `null` when this handle is not a validated target.
- Built-in handle containers expose matching `data-connection-*` attributes and token-based valid or invalid outlines.
- Gesture state is never written into graph data.
- A custom handle can cancel its pointer or click event with `preventDefault()` to keep that interaction; the canvas leaves a cancelled event to the host. Reconnect controls follow the same rule.
- A custom node renderer owns its handle configuration.

## Render order

When the canvas draws the nodes of a graph in one pass, it calls host code in this order:

1. It reads the sizes of all nodes, then draws and fits every built-in card of the pass.
2. It calls the custom node renderers and the custom handle renderers, in node order. For nodes `[n0 with a custom renderer, n1 with a built-in card]`, card n1 is complete when n0 mounts. A custom renderer can find later custom-rendered nodes still empty.
3. A pass in which a node changes from one kind of content to another (for example a card to a custom renderer) keeps node-by-node order.

| Difference from node-by-node drawing | Detail |
| --- | --- |
| Card icons | `cardIconRenderer` runs while its card is drawn, so its calls come before the custom node and handle renderers of earlier nodes |
| Rethrown errors | When a custom renderer throws and the registry's `onError` rethrows, the pass ends. Built-in cards already drawn (with their icon calls) stay. Nodes whose custom renderer had not drawn, including the failing one, are absent until the next graph update |
| Text callbacks | `texts` and `ariaLabelConfig` callbacks for descriptions and labels run before the pass's custom renderers. Handle labels are read when the handle is drawn |
| Renderer changes a card node | The card is first drawn with the old data, then again for the change. The final card is the same |
| Renderer changes other sizes | For example by adding a stylesheet while mounting: those nodes can first get the old size, then one `update` with the final size in `context.geometry`. Draw from the latest context; the mount size may not be final |

- A renderer may change the graph or destroy the canvas from `mount` or `update`. Renderers not yet called then get the current state, and removed ones are not called.
- After a rethrown error, later nodes get their new size at the next measurement.

## Card icons and other hooks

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
