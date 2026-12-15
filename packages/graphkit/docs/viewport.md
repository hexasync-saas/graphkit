# Viewport and navigation

Let users pan and zoom the canvas, frame the whole graph or one part of it, and follow long edges without scrolling.

| Item | Detail |
| --- | --- |
| Use it when | You fit the graph after loading, drive pan and zoom from your own controls, or keep the view in your own state |
| Entry point | `canvas.fitViewAsync(options)`, `canvas.setViewport(viewport)` and the `navigation` canvas option |
| Bounded context | [Interaction](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Selection, dragging and deletion](interaction.md), [Controls and panels](controls-and-panels.md), [Large graphs](large-graphs.md) |

The [viewport](concepts.md#glossary) is `{ x, y, zoom }`, type `WorkflowViewport`. **Flow coordinates** are graph coordinates. **Screen coordinates** are browser pixels.

## Guides

### Zoom to fit after loading a graph

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Wait for the nodes to be measured, then fit them. `settle` also waits for the canvas size to stop changing.

   ```ts
   // main.ts
   const outcome = await canvas.fitViewAsync({
     padding: 24,
     settle: true,
     duration: 300,
   });
   ```

2. Optional: give up after two seconds.

   ```ts
   // main.ts
   const timed = await canvas.fitViewAsync({ timeoutMs: 2000 });
   ```

**Result:** the whole graph is in view with 24 pixels of space around it. `outcome` is `committed`, `proposed` or `cancelled`.

### Frame chosen nodes

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Pass the node IDs to fit.

   ```ts
   // focus.ts
   canvas.fitView({
     nodes: [{ id: 'start' }, { id: 'end' }],
     padding: '10%',
     maxZoom: 1,
   });
   ```

**Result:** the two nodes fill the view, never above 100% zoom. `fitView` returns `false` when it could not fit.

### Fit a graph so it stays readable

**Before you start:** you have a `canvas` and a `host` from the [tutorial](tutorial.md).

1. Call `readableWorkflowFit` with the element that holds the canvas.

   ```ts
   // main.ts
   import { readableWorkflowFit } from '@beehexa/graphkit';

   readableWorkflowFit(canvas, host, { topInset: 48 });
   ```

**Result:** a small graph is fitted whole. A large graph shows its full width from the top at 75% zoom or more, so the rest is a pan away.

### Zoom and pan from your own buttons

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Zoom in or out with an animation.

   ```ts
   // toolbar.ts
   await canvas.zoomIn({ duration: 200 });
   await canvas.zoomOut({ duration: 200 });
   ```

2. Center a point at a zoom.

   ```ts
   // toolbar.ts
   await canvas.setCenterAsync({ x: 400, y: 300 }, { zoom: 1.5 });
   ```

3. Set the viewport at once, without animation.

   ```ts
   // toolbar.ts
   canvas.setViewport({ x: 0, y: 0, zoom: 1 });
   ```

**Result:** the view moves as each call resolves. Users who prefer reduced motion get the final view at once.

### Limit zoom and pan

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Pass zoom limits and a pan extent in `navigation`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     navigation: {
       minZoom: 0.25,
       maxZoom: 2,
       translateExtent: { minX: -500, minY: -500, maxX: 3000, maxY: 2000 },
     },
   });
   ```

2. Optional: change the limits later. `null` removes the extent.

   ```ts
   // main.ts
   canvas.setViewportPolicy({ maxZoom: 4, translateExtent: null });
   ```

3. Optional: let the wheel pan instead of zoom.

   ```ts
   // main.ts
   const panning = createWorkflowCanvas(host, graph, {
     navigation: { wheel: 'pan' },
   });
   ```

**Result:** users cannot zoom past the limits or pan outside the extent.

### Keep the viewport in your own state

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Set `controlled: true` and decide each proposal in `request`. Return `'defer'` to decide later.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     navigation: {
       controlled: true,
       request: (viewport, { proposalId }) => {
         queueMicrotask(() => canvas.setViewport(viewport, { proposalId }));
         return 'defer';
       },
     },
   });
   ```

**Result:** every pan and zoom reaches your code first. The view moves only when you call `setViewport` with the proposal.

### Place your own element over a node

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Convert the node position to screen coordinates.

   ```ts
   // overlay.ts
   const bounds = canvas.getNodeBounds('start');
   const point = bounds && canvas.flowToScreenPosition(bounds);
   ```

2. Convert a pointer position back to flow coordinates, snapped to a grid.

   ```ts
   // overlay.ts
   document.addEventListener('click', (event) => {
     const flow = canvas.screenToFlowPosition(
       { x: event.clientX, y: event.clientY },
       { snapToGrid: true, snapGrid: [20, 20] },
     );
     console.log(point, flow);
   });
   ```

**Result:** you can position a tooltip at the node, and turn a click into a graph position.

### Change how long edges become jump links

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

A [jump link](concepts.md#glossary) is a long edge drawn as a chip on its source node instead of a long line.

1. Raise the distance from which an edge becomes a jump.

   ```ts
   // jumps.ts
   canvas.setJumpThreshold(800);
   ```

2. Optional: show up to four chips per node, or turn jumps off.

   ```ts
   // jumps.ts
   canvas.setJumpMaxChips(4);
   canvas.setJumpsEnabled(false);
   ```

**Result:** only edges longer than 800 units become chips, or every edge is drawn as a line.

### Keep the minimap visible

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

The minimap is shown by default and hides itself while the whole graph fits.

1. Turn off auto-hide and set its size.

   ```ts
   // minimap.ts
   canvas.setMinimapOptions({ autoHide: false, width: 240, height: 160 });
   ```

2. Optional: react to clicks on the minimap.

   ```ts
   // minimap.ts
   canvas.on('miniMapClick', (event) => console.log(event));
   ```

**Result:** the minimap stays in the corner and shows the graph and the current view.

## How it works

```mermaid
sequenceDiagram
  participant User
  participant Canvas
  participant App as Your app
  User->>Canvas: Wheel, drag or press a zoom key
  Canvas->>Canvas: Clamp the viewport to zoom limits and pan extent
  Canvas->>App: Controlled only: navigation.request(viewport, proposalId)
  App-->>Canvas: Controlled only: accept, reject or defer
  App->>Canvas: Controlled only: setViewport(viewport, proposalId) later
  Canvas->>Canvas: Apply the accepted viewport
  Canvas-->>App: viewportChange event
```

Every pan and zoom becomes a proposed viewport. The canvas clamps it to your zoom limits and pan extent first.

An uncontrolled canvas applies it at once. A controlled canvas asks you, and the async methods resolve with the real outcome.

## Reference

### Viewport methods

| Method | Behaviour |
| --- | --- |
| `getViewport()` | The current viewport |
| `setViewport(viewport, { proposalId? })` | Set the viewport at once |
| `fitView(options?)` | Fit nodes at once; returns whether it applied |
| `fitViewAsync(options?)` | Wait for the pane and nodes to be measured, then fit |
| `cancelFitView()` | Cancel a pending async fit |
| `panBy`, `zoomTo`, `setCenter`, `fitBounds` | Move at once |
| `animateViewport`, `setViewportAsync`, `panByAsync`, `zoomToAsync` | Transitions; resolve `committed`, `proposed` or `cancelled` |
| `zoomIn`, `zoomOut`, `setCenterAsync`, `fitBoundsAsync` | Transitions; resolve `committed`, `proposed` or `cancelled` |
| `getViewportPolicy()`, `setViewportPolicy(policy)` | Read or change `minZoom`, `maxZoom` and `translateExtent` |
| `setNavigationGestures(options)` | Change the gesture switches |

Transitions accept `duration`, `ease`, `interpolate` and `reducedMotion`.

### Fit options

| Option | Default | Effect |
| --- | --- | --- |
| `nodes` | all visible | IDs to fit |
| `padding` | `'5%'` | Space around the bounds: pixels, `'<n>px'`, `'<n>%'`, or per side |
| `includeHiddenNodes` | `false` | Include hidden nodes. An async fit needs dimensions you supply for them |
| `minZoom`, `maxZoom` | canvas limits | Zoom bounds for this fit |
| `includeComputedEdgeRoutes` | `false` | Also include the current bounds of all computed edge routes |
| `settle` | `false` | Async only. Wait for two unchanged frames, or at most 30 measurable frames |
| `timeoutMs` | none | Async only. Your timeout |
| `signal` | none | Async only. Abort signal |
| `duration`, `ease`, `interpolate` | none | Async only. Transition settings |

### Async fit rules

| Rule | Behaviour |
| --- | --- |
| Nothing to fit | With no eligible nodes and no IDs, a measurable view completes without moving |
| Specific IDs | The fit can wait for them to appear |
| Hidden or unmeasured pane | Waits for a later observation |
| No `ResizeObserver` | Watches DOM, animation, resource, font and window changes, without polling |
| Closed shadow or stylesheet changes | May need a call to `canvas.updateNodeInternals(ids)` |
| `settle` | A heuristic on the viewport size. It does not prove your layout has finished |
| Dock Fit button | `controlsFitViewOptions: { settle: true }` gives it the same behaviour |

### Including edge routes

| Rule | Behaviour |
| --- | --- |
| Where | `fitView`, `fitViewAsync` and `controlsFitViewOptions` |
| Included | Routes outside a node filter, and routes hidden by jumps or culling |
| Excluded | Routes of hidden elements, labels, markers and custom drawing |
| Timing | Uses routes already computed. Wait for a pending route update when later geometry matters |

### Readable fit

| Export | Behaviour |
| --- | --- |
| `readableWorkflowFit(canvas, viewport, options?)` | Fits the whole chart at `READABLE_WORKFLOW_ZOOM` or more, never above 1. Otherwise shows its width from the top |
| `options` | `topInset` (default 0), `padding` (default 24), `readableZoom` (default 0.75) |
| Return | `false`, without moving, when no top-level node is visible or the box has no size |
| Missing sizes | Nodes without a size count as 240 × 64 |
| `readableWorkflowFitOptions` | `{ padding: 24, minZoom: 0.75, maxZoom: 1 }`, for `fitView` while a hidden box waits for a size |
| `READABLE_WORKFLOW_ZOOM`, `READABLE_WORKFLOW_FIT_PADDING` | `0.75` and `24` |

### Navigation options

| `navigation` option | Default | Effect |
| --- | --- | --- |
| `wheel` | `'zoom'` | `'zoom'`, `'pan'`, or `'none'` to leave scrolling to the page |
| `minZoom`, `maxZoom` | no lower limit, `2` | Zoom bounds |
| `translateExtent` | none | Pan limits `{ minX, minY, maxX, maxY }` |
| `controlled` | `false` | You own the viewport |
| `request(viewport, { proposalId })` | none | Return `accept`, `reject` or `defer` for each proposal |
| `jumpAnimation` | `false` | Animate jump and Back on uncontrolled canvases |
| `entryNode` | none | The opening node of a large graph: Reset view centres it, and keyboard navigation starts there |
| `topInset`, `traceBarHeight` | none | Screen-pixel space kept clear for overlays when fitting |
| `zoomOnScroll`, `zoomOnPinch`, `zoomOnDoubleClick` | built in | Gesture switches |
| `panOnScroll`, `panOnScrollSpeed`, `panOnScrollMode`, `preventScrolling` | built in | Gesture switches |
| `vueFlowGestures` | `false` | Vue Flow gesture rules; see [Interaction](interaction.md#vue-flow-gesture-semantics) |

### Controlled viewport

| Rule | Behaviour |
| --- | --- |
| Proposal ID | `request` receives an opaque string. Accept later with `setViewport(viewport, { proposalId })` |
| Wrong ID | A different or stale ID does not commit jump history |
| Older callbacks | One-argument `request` callbacks still work |
| No ID | A matching viewport with no navigation in between counts as acceptance. Identical values from elsewhere look the same |
| Back history | Rejected or deferred jumps add no Back entry until accepted |
| Auto-pan | Waits for each deferred proposal; see [auto-pan](interaction.md#auto-pan) |

### Coordinates

| Function | Converts |
| --- | --- |
| `canvas.screenToFlowPosition(point, { snapToGrid?, snapGrid? })` | Browser pointer coordinates to flow coordinates |
| `canvas.flowToScreenPosition(point)` | Flow coordinates to screen coordinates |
| `pointToRendererPoint(point, transform, snap?, grid?)` | Pane pixels to flow coordinates without a canvas; can snap to a grid |
| `rendererPointToPoint(point, transform)` | Flow coordinates to pane pixels without a canvas |

| Rule | Behaviour |
| --- | --- |
| Canvas methods | Account for the viewport and the canvas position on the page |
| Standalone functions | Work in pane pixels. Subtract the canvas element's offset from client coordinates first |
| Zero | Snapping gives `0`, never `-0`, so positions save cleanly to JSON |

### Jump links

Activating a jump link moves the view to the target and records a Back position.

| Option or method | Default | Effect |
| --- | --- | --- |
| `jumps` canvas option | `true` | `false` draws every edge |
| `setJumpsEnabled(enabled)` | — | Change it on an open canvas |
| `jumpThreshold`, `setJumpThreshold(distance)` | `420` | Distance from which an edge becomes a jump |
| `jumpMaxChips`, `setJumpMaxChips(count)` | `2` | Chips shown directly; the rest go to the overflow list |
| `navigation.jumpAnimation` | `false` | Animate jump and Back |

| Rule | Behaviour |
| --- | --- |
| Jump list | Opening it selects its node. In controlled mode it opens only after you commit that selection |
| Escape | Closes an open list and returns focus to its trigger |
| Your key events | Prevented, composing or modified key events stay with you |
| Animation | Only for uncontrolled canvases without `request`. Reduced motion moves at once |
| Controlled | Controlled canvases and `request` callbacks get the final viewport as one proposal, even with animation |

### Zoom menu

The dock has a zoom-level menu: 50%, 75%, 100%, 150%, 200% and Fit.

| Rule | Behaviour |
| --- | --- |
| Range | Levels outside the zoom limits are disabled |
| Text | `setTexts({ zoomMenu: { zoomLevel, fit } })` localizes the label and the Fit item |
| Escape | Closes the menu and restores focus. Prevented, composing and modified Escape stay with you |
| Placement | Native popovers use the browser top layer and keep the canvas theme. Otherwise the menu stays inside the canvas |

`createWorkflowZoomMenu(host, options)` is the same menu for your own controls. It returns `{ update, setOpen, containsFocus, destroy }`.

| Option | Effect |
| --- | --- |
| `zoom`, `minZoom`, `maxZoom` | Your current zoom and limits; refresh them with `update` |
| `onZoomTo(zoom, { duration })`, `onFit({ duration })` | Your viewport changes |
| `onError(error)` | Receives errors from your callbacks |
| `fallbackSurface` | A positioned ancestor in the same theme, used without the Popover API. Without it the menu can be clipped |
| `reducedMotion`, `texts` | Motion preference and text |

The fallback uses the surface's client box for borders, scrolling and simple scaling. Rotated or clipping parents may need your own placement.

### Minimap options

Set these at creation with `minimap`, or later with `canvas.setMinimapOptions(options)`.

| Option | Default | Effect |
| --- | --- | --- |
| `width`, `height` | `200` × `120` | Size in CSS pixels |
| `bgColor` | panel background token | Background |
| `nodeBorderRadius` | `8` | Corner radius of node outlines, in flow units |
| `nodeStrokeWidth` | `1`; groups `2`; selected `6` | Default widths scale with the map. Your value is in screen pixels |
| `nodeColor`, `nodeStrokeColor`, `nodeClassName` | built in | A value or a function; the function can return `undefined` for the default |
| `maskColor`, `maskStrokeColor`, `maskStrokeWidth`, `maskBorderRadius` | built in | The viewport mask |
| `autoHide` | `true` | `false` keeps the map visible while the graph fits |
| `geometryMode` | `'legacy'` | `'vue-flow'`: Vue Flow margin, 200 × 150 size and a visible empty map |
| `offsetScale` | `5` | Margin in minimap pixels, in `'vue-flow'` geometry |
| `interactionMode` | `'legacy'` | `'vue-flow'`: step dragging and centred wheel zoom, with `pannable` and `zoomable` off |
| `pannable`, `zoomable` | `true` | Allow input |
| `inversePan`, `zoomStep` | `false`, built in | Reverse drag direction; scale wheel input |
| `nodeShapeMode` | `'legacy'` | `'vue-flow'` draws a rectangle for every node, with a radius of 5 |
| `nodeRenderer`, `nodeRenderers` | none | Your SVG per node, or per node type |
| `onClick` | none | Click callback for a standalone minimap |

| Rule | Behaviour |
| --- | --- |
| Precedence | An explicit `autoHide` wins over the geometry mode |
| Mode changes | Changing a mode cancels a minimap drag. Keyboard controls stay when the input is on |
| Empty sizes | In `'vue-flow'` geometry, nodes of zero width or height are not drawn |

### Minimap colours

| Rule | Behaviour |
| --- | --- |
| Variables | `--graphkit-minimap-node`, `-selected`, `-mask`, `--graphkit-group-bg`, `--graphkit-group-border`, `--graphkit-chrome-bg` |
| Fallback | Design-token values when a variable is unset |
| Groups | A node used as a parent, even by a hidden node, uses the group colours |
| Forced colours | Default outlines use system colours and screen-sized widths. Your stroke settings win |
| Precedence | Your node and mask colours win. Variable changes apply without remounting |
| Dragging | Node groups carry `graphkit-minimap-dragging` while a node is dragged. A dragging state you set stays yours |

### Minimap events

| Event | Payload and rules |
| --- | --- |
| `miniMapClick`, or `onClick` | Position in flow coordinates. A node click fires first. Without a screen transform, no event fires |
| `miniMapNodeClick`, `miniMapNodeDoubleClick` | Node pointer events |
| `miniMapNodeMouseEnter`, `miniMapNodeMouseMove`, `miniMapNodeMouseLeave` | Node hover events |
| Node events' `target.connectedEdges` | In graph order, including hidden, parallel, dangling and self-loop edges |

Plain data is copied for each listener. Your own objects keep their identity. The canvas reuses a safe edge index when it can and reads a fresh snapshot otherwise.

### Custom minimap nodes

| Rule | Behaviour |
| --- | --- |
| `nodeRenderer(group, context)` | Mounts your SVG for each visible node; returns `update(context)` and `dispose()` |
| Identity | The group keeps its node event identity across updates |
| `nodeRenderers` | Keyed by node type; mixes custom and built-in shapes. `null` removes either option |
| Context | Includes the default colours and widths |
| Your duties | Forced-colours look, content, accessible names and cleanup |
| Accessibility | Custom content is exposed. Built-in shapes stay decorative |
| Input | Interactive controls keep pointer, wheel and key input. Unused events can bubble to you |
| Panning | Custom graphics stay pannable. A wheel used for minimap zoom is consumed |
| Scroll areas | Add `nowheel`. In a closed shadow root, put `nopan`, `nowheel` and `data-workflow-no-keys` on its host |
| Focus | When a focused custom node is removed, focus returns to the minimap unless you move it |

### Keyboard shortcuts

| Action | Default keys | Option to change it |
| --- | --- | --- |
| Zoom in, ×1.2 | `+` or `=` | `keymap.zoomIn` |
| Zoom out, ÷1.2 | `-` | `keymap.zoomOut` |
| Reset the view | `0` | `keymap.resetView` |
| Fit the view | `1` | `keymap.fit` |
| Jump Back | `Backspace` or `Alt+←` | Not configurable |
| Pan while dragging | `Space` | `gesture.panActivationKey` |
| Zoom with the wheel | `Ctrl` | `gesture.zoomActivationKey` |
| Close a jump list or the zoom menu | `Esc` | Not configurable |

See every shortcut in [Interaction](interaction.md#keyboard-shortcuts).

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| Padding leaves no space to draw | Throws `RangeError` | Use less padding |
| Padding is negative or not a number, `px` or `%` | Throws `TypeError` | Use a valid padding |
| Fit `minZoom` is above `maxZoom`, or a zoom is not positive | Throws `TypeError` | Pass valid zoom bounds |
| `navigation.wheel` is not `zoom`, `pan` or `none` | Throws `TypeError` | Use one of the three |
| The pane or the nodes are hidden | `fitViewAsync` waits | Show the canvas, or pass `timeoutMs` |
| Your layout keeps changing size | `settle` stops after 30 measurable frames | Fit again when your layout is done |
| A host transform cannot be inverted | `screenToFlowPosition` throws `RangeError` | Remove the singular transform |
| A zoom menu surface has rotated or clipping parents | The fallback menu can be misplaced | Place the menu yourself |

## Related

- [Accessibility](accessibility.md#reduced-motion): reduced motion in viewport transitions.
- [Controls and panels](controls-and-panels.md#fullscreen): fullscreen.
- [Edge routing](routing.md): how jump links are chosen.
