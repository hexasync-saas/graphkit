# Viewport and navigation

| Reader need | Outcome |
| --- | --- |
| Show the whole graph, or one part of it | `fitView` and `fitViewAsync` frame all nodes or chosen nodes |
| Pan and zoom from code or from your own controls | Viewport setters, async transitions and a zoom menu |
| Keep the viewport in your own state | A controlled viewport sends proposals that you accept |
| Follow long edges without scrolling | Jump links replace long edges with chips and remember a Back position |
| See where you are in a large graph | The minimap shows the graph and the current view |

The **viewport** is `{ x, y, zoom }` (`WorkflowViewport`). **Flow coordinates** are graph coordinates; **screen coordinates** are browser pixels.

## Fit and move the view

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
canvas.fitView({ padding: 0.1 });
const outcome = await canvas.fitViewAsync({ nodes: [{ id: 'start' }], settle: true, duration: 300 });
console.log(outcome); // 'committed' | 'proposed' | 'cancelled'
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
```

| Method | Behaviour |
| --- | --- |
| `getViewport()`, `setViewport(viewport, { proposalId? })` | Read or set the viewport |
| `fitView(options)` | Fit selected IDs with padding and optional hidden nodes; returns whether it applied |
| `fitViewAsync(options)` | Waits for the pane and the selected visible nodes to be measured; accepts transition settings and an abort signal |
| `cancelFitView()` | Cancel a pending async fit |
| `panBy`, `zoomTo`, `setCenter`, `fitBounds` | Immediate moves |
| `animateViewport`, `setViewportAsync`, `panByAsync`, `zoomToAsync`, `zoomIn`, `zoomOut`, `setCenterAsync`, `fitBoundsAsync` | Transitions that resolve `committed`, `proposed` or `cancelled` |
| `getViewportPolicy()`, `setViewportPolicy(policy)` | Read or change zoom and pan limits |

### Fit options

| Option | Default | Effect |
| --- | --- | --- |
| `nodes` | all eligible | IDs to fit |
| `padding` | none | Space around the fitted bounds |
| `includeHiddenNodes` | `false` | Include hidden nodes; an async fit needs host-supplied dimensions for them |
| `minZoom`, `maxZoom` | canvas limits | Zoom bounds for this fit |
| `includeComputedEdgeRoutes` | `false` | Also include the current conservative bounds of all computed edge routes (see below) |
| `settle` (async) | `false` | Wait for two unchanged viewport frames, or at most 30 measurable frames if the size keeps changing |
| `timeoutMs` (async) | none | Host timeout |
| `signal` (async) | none | Abort signal |

### Async fit rules

- A measurable view with no eligible nodes and no explicit node IDs completes as a successful no-op, without moving or proposing a viewport.
- Requests for specific IDs can wait for them to appear.
- A hidden or unmeasured pane waits for a later observation.
- Without `ResizeObserver`, the pending fit watches intersection, ancestor and node DOM changes, animation and transition completion, resource and font completion, and window resize, without polling. Closed-shadow changes or stylesheet-only changes may need a host call to `updateNodeInternals`.
- Settling is a viewport-size heuristic. It does not prove that a host layout has finished.
- `controlsFitViewOptions: { settle: true }` gives the dock's Fit button the same behaviour. The default fit is unchanged.

### Including edge routes

- `includeComputedEdgeRoutes: true` works on `fitView`, `fitViewAsync` and `controlsFitViewOptions`.
- It includes routes unrelated to an explicit node filter and routes hidden by jump presentation or culling.
- It excludes routes of hidden graph elements, labels, markers and custom visual ink.
- It uses routes already computed when the fit runs. Wait for a pending route update if later geometry matters.

### Readable fit

| Helper | Behaviour |
| --- | --- |
| `readableWorkflowFit(canvas, viewport, { topInset })` | Fits the whole chart when it stays readable: a zoom of `READABLE_WORKFLOW_ZOOM` (0.75) or more, never above 1:1. Otherwise it shows the chart's width from its top, so the rest is a pan away |
| `readableWorkflowFitOptions` | Use with `fitView` while waiting for a hidden box to get a size |
| `READABLE_WORKFLOW_FIT_PADDING` | 24 |

## Navigation options

| `navigation` option | Default | Effect |
| --- | --- | --- |
| `wheel` | `'zoom'` | `'zoom'`, `'pan'`, or `'none'` to leave scrolling to the page |
| `minZoom`, `maxZoom` | no lower limit, `2` | Zoom bounds |
| `translateExtent` | none | Pan limits `{ minX, minY, maxX, maxY }` |
| `controlled` | `false` | The host owns the viewport |
| `request(viewport, { proposalId })` | none | Accept, reject or defer each proposal |
| `jumpAnimation` | `false` | Animate jump and Back on uncontrolled canvases |
| `entryNode` | none | The opening node for a large graph |
| `topInset`, `traceBarHeight` | none | Measured screen-pixel clearance for overlays when fitting |
| `zoomOnScroll`, `zoomOnPinch`, `panOnScroll`, `panOnScrollSpeed`, `panOnScrollMode`, `zoomOnDoubleClick`, `preventScrolling` | built-in | Gesture switches; change them at runtime with `setNavigationGestures` |
| `vueFlowGestures` | `false` | Vue Flow gesture semantics (see [Interaction](interaction.md#embedded-content-and-gesture-markers)) |

## Controlled viewport

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, { nodes: [], edges: [] }, {
  navigation: {
    controlled: true,
    request: (viewport, { proposalId }) => {
      queueMicrotask(() => canvas.setViewport(viewport, { proposalId })); // accept later
      return 'defer';
    },
  },
});
```

- `navigation.request(viewport, { proposalId })` receives an opaque string for each proposal. Accept it later with `canvas.setViewport(viewport, { proposalId })`.
- A different or stale ID does not commit jump history.
- One-argument callbacks stay supported.
- If the host omits the ID when synchronizing, the canvas infers acceptance from a matching viewport with no navigation in between. Identical values from another source cannot be told apart.
- Rejected or deferred jumps do not create a Back entry until accepted.
- Auto-pan during drags waits for each deferred proposal; see [Interaction](interaction.md#auto-pan).

## Coordinates

| API | Converts |
| --- | --- |
| `canvas.screenToFlowPosition(point, { snapToGrid?, snapGrid? })` | Browser pointer coordinates to flow coordinates |
| `canvas.flowToScreenPosition(point)` | Flow coordinates to screen, for placing host UI |
| `pointToRendererPoint`, `rendererPointToPoint` | Pane-relative screen coordinates to and from flow coordinates, without a mounted canvas. The former can snap to a flow-space grid |

- The canvas methods account for the current viewport and the canvas location.
- For browser client coordinates with the standalone helpers, account for the canvas element's screen offset.
- Grid snapping turns a snapped zero into `0`, so positions near the origin save to JSON without a negative zero.

## Jump links

A **jump link** is a long edge drawn as a chip on its source node instead of a long line. Activating it moves the view to the target and records a Back position.

| Option or method | Default | Effect |
| --- | --- | --- |
| `jumps` (third argument of `createWorkflowCanvas`) | `true` | `false` draws every edge |
| `setJumpsEnabled(enabled)` | | Change it on an open canvas |
| `jumpThreshold`, `setJumpThreshold(distance)` | 420 | Distance from which an edge becomes a jump |
| `jumpMaxChips`, `setJumpMaxChips(count)` | 2 | Outgoing chips shown directly; the rest stay in the overflow list |
| `navigation.jumpAnimation` | `false` | Animated jump and Back |

- Opening a jump list selects its node. In controlled mode the list opens only after the host commits that selection.
- An unmodified Escape closes an open list and returns focus to its trigger. Host-prevented, composing or modified key events stay with the host. An already-prevented Escape does not close the list.
- `jumpAnimation` applies to uncontrolled canvases without a `request` callback. Reduced-motion preferences use immediate navigation.
- Controlled canvases and canvases with `navigation.request` always receive the final viewport as one immediate proposal, even with animation requested. This keeps deferred and rejected proposal semantics.

## Zoom menu

The dock has a zoom-level menu: 50%, 75%, 100%, 150%, 200% and Fit.

- Presets outside the current zoom range are disabled.
- `setTexts({ zoomMenu: { zoomLevel, fit } })` localizes its label and Fit item.
- Unmodified Escape closes the menu and restores focus. Host-prevented, composing and modified Escape stay with the host.
- Native popovers use the browser top layer to escape scroll clipping and keep the canvas theme. Without that API, the canvas places the menu on its own surface, constrained to the canvas.

`createWorkflowZoomMenu` is the same menu for your own controls:

- The host supplies viewport callbacks, and current zoom and limits through `update`.
- Pass a positioned same-tree ancestor as `fallbackSurface`, in the same theme scope. Without a surface the inline menu can be clipped.
- The fallback uses the surface client box for border, scrolling and axis-aligned scale. Surfaces with rotated or clipping ancestors may need host placement.

## Minimap

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, { nodes: [], edges: [] }, {
  minimap: { width: 240, height: 160, nodeBorderRadius: 4 },
});
canvas.on('miniMapClick', event => console.log(event));
canvas.setMinimapOptions({ autoHide: false });
```

| Minimap option | Default | Effect |
| --- | --- | --- |
| `width`, `height` | 200 × 120 | Positive CSS pixels |
| `bgColor` | panel background token | Background |
| `nodeBorderRadius` | 8 | Radius of rectangular node outlines, in flow coordinates |
| `nodeStrokeWidth` | group 2 and selected 6 flow units | An explicit value is in screen pixels |
| `nodeColor`, `nodeStrokeColor`, `nodeClassName` | built-in | Value or callback; a callback can return `undefined` for the default |
| `maskColor`, `maskStrokeColor`, `maskStrokeWidth`, `maskBorderRadius` | built-in | Viewport mask |
| `autoHide` | built-in | `false` keeps the map visible when the graph fits |
| `geometryMode` | `'legacy'` | `'vue-flow'`: the source viewport margin, 200 × 150 default size and a visible empty map |
| `offsetScale` | 5 | Source-mode margin in minimap pixels |
| `interactionMode` | `'legacy'` | `'vue-flow'`: incremental dragging and centred wheel scaling, with `pannable` and `zoomable` off by default |
| `pannable`, `zoomable` | `true` (legacy) | Enable input |
| `inversePan`, `zoomStep` | | Reverse drag direction; scale wheel input |
| `nodeShapeMode` | `'legacy'` | `'vue-flow'` draws a rectangle for every node |
| `nodeRenderer`, `nodeRenderers` | none | Host SVG per node or per type (see below) |
| `onClick` | none | Standalone minimap click callback |

- Set options at mount or with `canvas.setMinimapOptions`. Explicit `autoHide` takes precedence over geometry mode.
- Runtime mode changes cancel an active minimap drag. Keyboard controls stay available when the matching input is enabled.
- In source geometry mode, nodes with zero width or height do not render until their size is positive.

### Minimap colours

- The minimap reads `--graphkit-minimap-node`, `--graphkit-minimap-selected`, `--graphkit-minimap-mask`, `--graphkit-group-bg`, `--graphkit-group-border` and `--graphkit-chrome-bg`, with Beehexa token fallbacks.
- A node referenced as a parent, even by a hidden node, uses the group colours.
- In forced-colours mode, default outlines use system colours and screen-sized widths. Explicit stroke settings keep precedence.
- Explicit node and mask colours take precedence. CSS variable changes apply without remounting.
- Node groups carry `graphkit-minimap-dragging` while a node is dragged, for built-in and custom renderers. The canvas clears its gesture state on end or cancel; a host-supplied dragging state stays host-owned.

### Minimap events

| Event | Payload and rules |
| --- | --- |
| `miniMapClick` (canvas) or `onClick` (standalone) | Position in flow coordinates, from the SVG screen transform. A node click fires before the minimap click as the native event bubbles. If the screen transform is unavailable, no event fires |
| Node pointer events | `target.connectedEdges` in graph order, including hidden, parallel, dangling and self-loop edges. Plain data is detached for each listener; opaque host objects keep their identity |

The canvas indexes incident edges for proven-safe graph snapshots and reads a fresh snapshot when it cannot reuse one.

### Custom minimap nodes

- `nodeRenderer(group, context)` mounts host SVG for each visible node and returns `update(context)` and `dispose()`. The group keeps its node event identity across updates.
- `nodeRenderers` keyed by node type mixes custom and built-in shapes. Pass `null` to either option to remove it.
- Custom renderers receive the default colours and widths in their context and own their forced-colours presentation, contents, accessible names and cleanup.
- Custom content is exposed to accessibility APIs; built-in shapes stay decorative.
- Interactive controls keep their pointer, wheel and keyboard input; unconsumed pointer and wheel events can bubble to the host. Custom graphics stay pannable; a wheel event used for minimap zoom is consumed.
- Use `nowheel` on custom scroll areas. For content in a closed shadow root, put `nopan`, `nowheel` and `data-workflow-no-keys` on its shadow host.
- When a focused custom renderer is removed, focus returns to the minimap unless the host moves it.

## Related

- [Accessibility](accessibility.md#reduced-motion) for reduced motion in viewport transitions.
- [Controls and panels](controls-and-panels.md#fullscreen) for fullscreen.
