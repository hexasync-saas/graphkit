# Resize and edit geometry

Let users resize a node, bend an edge through control points, and rotate a node, with the pointer or the keyboard.

| Item | Detail |
| --- | --- |
| Use it when | Users change the size or shape of nodes and edges by hand |
| Entry point | Node `resizable: true`, edge `editable: true`, and `bindWorkflowNodeRotation(canvas, options)` |
| Events | `canvas.on('resize')` and `canvas.on('edgeGeometry')` |
| Bounded context | [Interaction](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Selection, dragging and deletion](interaction.md), [Edge routing](routing.md), [Custom renderers](renderers.md) |

## Guides

### Let users resize a node

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Make a node resizable. Its controls appear when it is selected.

   ```ts
   // resize.ts
   canvas.graphState.updateNode('note', { resizable: true });
   ```

2. Optional: show only the bottom-right handle and the right and bottom lines.

   ```ts
   // resize.ts
   canvas.graphState.updateNode('note', {
     resizeControls: { handles: ['se'], lines: ['e', 's'] },
   });
   ```

3. Listen for the final size.

   ```ts
   // resize.ts
   canvas.on('resize', (event) => {
     if (event.type === 'resizeEnd') console.log(event.state.rect);
   });
   ```

**Result:** the user drags a handle or a side line, and the node takes the new size. Arrow keys on a focused handle resize too.

### Keep a node within a size range

**Before you start:** you have a `host`, a `graph` and a `canvas` from the [tutorial](tutorial.md), with a resizable node `note`.

1. Set `resizeConstraints` on the node.

   ```ts
   // resize.ts
   canvas.graphState.updateNode('note', {
     resizeConstraints: {
       minWidth: 120,
       maxWidth: 480,
       minHeight: 60,
       keepAspectRatio: false,
     },
   });
   ```

2. Optional: refuse single resize steps from code. Return `false` to refuse.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const checked = createWorkflowCanvas(host, graph, {
     shouldResize: (rect) => rect.width % 10 === 0,
   });
   ```

**Result:** the node never becomes narrower than 120, wider than 480 or shorter than 60.

### Let users resize along one axis only

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md), with a resizable node `note`.

1. Set `resizeAxes` per side line and per handle.

   ```ts
   // resize.ts
   canvas.graphState.updateNode('note', {
     resizeAxes: {
       lines: { e: 'horizontal', s: 'vertical' },
       handles: { nw: 'horizontal' },
     },
   });
   ```

**Result:** the right line changes only the width, the bottom line only the height, and the top-left handle only the width.

### Style the resize controls

**Before you start:** you have a `host`, a `graph` and a `canvas` from the [tutorial](tutorial.md), with a resizable node `note`.

1. Set a colour and classes in `resizeAppearance`.

   ```ts
   // resize.ts
   canvas.graphState.updateNode('note', {
     resizeAppearance: {
       color: '#7c3aed',
       handleClassName: 'note-handle',
       lineStyle: { opacity: 0.5 },
     },
   });
   ```

2. Optional: put your own content in every control.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const custom = createWorkflowCanvas(host, graph, {
     renderResizeControl: (container, context) => {
       container.textContent = context.variant === 'handle' ? '◢' : '';
     },
   });
   ```

**Result:** the handles and lines use your colour and classes. The canvas keeps the accessible buttons and their pointer targets.

### Let users bend an edge

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md), with an edge `a-b`.

1. Make the edge editable.

   ```ts
   // edge-points.ts
   canvas.graphState.updateEdge('a-b', { editable: true });
   ```

2. Optional: add or remove a control point from code.

   ```ts
   // edge-points.ts
   canvas.addEdgeControlPoint('a-b', { x: 200, y: 80 });
   canvas.removeEdgeControlPoint('a-b', 0);
   ```

3. Listen for changes.

   ```ts
   // edge-points.ts
   canvas.on('edgeGeometry', (event) => {
     if (event.type === 'end') console.log(event.controlPoints);
   });
   ```

**Result:** the edge shows control points that the user can drag. The new points are saved in the edge's `controlPoints`.

### Let users rotate a node

**Before you start:** you have a `canvas` and a `host` from the [tutorial](tutorial.md).

1. Store the angle in the node's `data`, and bind rotation to the node element.

   ```ts
   // rotation.ts
   import { bindWorkflowNodeRotation } from '@beehexa/graphkit';

   const angleOf = (data: unknown) =>
     (data as { angle?: number } | undefined)?.angle ?? 0;

   const rotation = bindWorkflowNodeRotation(canvas, {
     nodeId: 'note',
     element: () =>
       host.querySelector<HTMLElement>('[data-node-id="note"]'),
     angle: (node) => angleOf(node.data),
     withAngle: (node, angle) => ({
       ...node,
       data: { ...(node.data as object), angle },
     }),
     request: () => 'accept',
   });
   ```

2. Center the rotation in your CSS.

   ```css
   /* styles.css */
   [data-node-id='note'] {
     transform-origin: center;
   }
   ```

3. Destroy the binding when the node no longer rotates.

   ```ts
   // rotation.ts
   rotation.destroy();
   ```

**Result:** a rotate control appears on the node. Dragging it, or pressing `←` and `→` on it, rotates the node and saves the angle.

## How it works

```mermaid
sequenceDiagram
  participant User
  participant Control as Resize control
  participant Canvas
  participant App as Your app
  User->>Control: Drag a handle or press an arrow key
  Control->>Canvas: Candidate rectangle
  Canvas->>Canvas: Apply axis locks, constraints and extents
  Canvas->>App: shouldResize(rect, state, direction)
  App-->>Canvas: Allow or refuse the step
  Canvas->>App: resize event with the new rectangle
  User->>Control: Release
  Canvas->>App: resizeEnd event with the outcome
```

Each pointer move gives a candidate rectangle. The canvas applies axis locks, size limits, extents and child positions, then asks `shouldResize`.

On release, the size is proposed to the graph state. The `resizeEnd` event reports `committed`, `proposed`, `cancelled` or `error`.

## Reference

### Resize a node

| Node field | Default | Effect |
| --- | --- | --- |
| `resizable` | `false` | Show resize controls |
| `resizeVisible` | when selected | `true` or `false` overrides when controls show |
| `resizeAutoScale` | `true` | Keep the handle at least its base screen size when zoomed out, as Vue Flow does. `false` scales it |
| `resizeControls` | all | `{ handles, lines }`: handles `n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`; lines `n`, `e`, `s`, `w` |
| `resizeAxes` | both axes | `'horizontal'` or `'vertical'` per handle and per line |
| `resizeConstraints` | none | `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `keepAspectRatio`, `aspectRatioAnchor`, `extent` |
| `resizeAppearance` | design tokens | `color`, `handleClassName`, `lineClassName`, `handleStyle`, `lineStyle`, `positions` |

| Canvas option | Effect |
| --- | --- |
| `shouldResize(rect, state, direction, nativeEvent)` | Return `false` to refuse a resize step |
| `renderResizeControl(container, context)` | Your content inside every resize control |
| `onResizeControlError(failure)` | Receives renderer failures. Without it they are lifecycle error `RESIZE_CONTROL_RENDERER_FAILED` |

| Event | Payload |
| --- | --- |
| `resize` | `{ type, state, outcome?, direction?, nativeEvent? }`; `type` is `resizeStart`, `resize` or `resizeEnd` |
| `state.axisPlan` | `extentAdjusted` or `childAdjusted` is `true` when an extent or a child changed the candidate |

### Controls and visibility

| Rule | Behaviour |
| --- | --- |
| Lists | An omitted list keeps all defaults. An empty list hides that kind |
| Update during a gesture | Unchanged controls stay. Removing the active control cancels the gesture |
| Hide during a gesture | Cancels the resize without committing, and moves focus to the node. This is specific to graphkit |
| Appearance and constraints | Still apply to enabled controls |
| Pointer target | At least the minimum or touch target size from the design tokens, at any zoom |
| Token or pointer changes | Update clipping at a fixed zoom when `ResizeObserver` is available |

### Axis locks

| Rule | Behaviour |
| --- | --- |
| Omitted control | Keeps two-axis behaviour |
| Position | Follows the candidate even when the other size is locked. Extents and constrained children win |
| Group resize | Children keep their absolute positions, including with a nonzero origin |
| Cancel | A change to the node's constraints, a parent's geometry or a direct child's geometry cancels the gesture |
| Unrelated changes | Metadata changes do not cancel it. A dependent element's size is checked again just before commit |

### Appearance

| Rule | Behaviour |
| --- | --- |
| `color` | Applies to the handle surface and the four side lines. A matching style can override it |
| Styles | Accept the same values as node styles |
| `positions` | Per-control class and style, keyed by handle or `line-n`, `line-e`, `line-s`, `line-w`. Applied last |
| Scope | Classes and styles apply to the visible parts. The canvas keeps the buttons and their pointer targets |
| Reset | Omitting or removing the appearance restores the default look |

### Custom control content

| Rule | Behaviour |
| --- | --- |
| Ownership | The canvas owns `container`; you own its children. The container lets pointer events through, so dragging still resizes |
| Context | `nodeId`, `control`, `variant`, `direction`, `enabled`, `width` and `height` |
| Glyph | While content is mounted, the control has `data-resize-content` |
| Hide the default glyph | `[data-resize-content] > [data-resize-glyph] { visibility: hidden }` |
| Updates | Return `{ update, dispose }`. `update` runs only when width, height or `enabled` changes |
| Interactive content | A child with `pointer-events: auto` gets input. Call `stopPropagation()` on its `pointerdown` to keep a press |
| Failures | A mount or update failure empties the control; it gets no more calls. A dispose failure is reported and cleanup continues |

### Resize from a clipped edge

| Rule | Behaviour |
| --- | --- |
| When | An untransformed node clipped by `overflow: hidden` or `clip` |
| Behaviour | An exposed resize line can also be dragged from empty canvas next to it |
| Precedence | Your content and other controls win. Multi-touch never starts it |
| Events | The pointer event still targets the canvas scene. A started pane pan is cancelled first |
| Unverifiable cases | Stacking or transforms that cannot be checked keep native hit behaviour |

### Edit edge control points

| Field or method | Effect |
| --- | --- |
| Edge `editable` | Show control points on that edge |
| Edge `controlPoints` | The stored points |
| `addEdgeControlPoint(id, point, index?)` | Add a point. Returns `committed`, `proposed` or `cancelled` |
| `removeEdgeControlPoint(id, index)` | Remove a point. Returns `committed`, `proposed` or `cancelled` |
| `on('edgeGeometry')` | `{ type, edgeId, controlPoints, outcome? }`; `type` is `start`, `progress`, `end` or `cancel` |

| Pointer rule | Behaviour |
| --- | --- |
| Larger target | A gesture starting on empty pane can reach a point within 24 px, or 44 px for touch and coarse pointers |
| Start | The drag starts on movement. A pane click and your own targets keep their behaviour |
| Certified only | Works only when the point's visible target, clipping and transform can be verified |
| Pinch | A second touch turns a point drag into pinch zoom. A cancelled second touch keeps the drag |
| Cost | Rebuild O(P log P); query expected O(log P + K + U), worst O(P), for P points, K matches, U unindexed |
| Size | There is no graph-size cutoff |

### Rotate a node

`bindWorkflowNodeRotation(canvas, options)` returns `{ setLabel, setAngle, destroy }`.

| Option | Effect |
| --- | --- |
| `nodeId` | The node to rotate |
| `element()` | The mounted node element. Its content and handles rotate |
| `angle(node)`, `withAngle(node, angle)` | Read and write the angle in your node data |
| `request(plan)` | `accept`, `reject` or `defer` |
| `transact`, `onOutcome`, `onEvent`, `onError` | History wrapper, outcome, gesture events and errors |
| `label` | The accessible name of the control |

| Rule | Behaviour |
| --- | --- |
| Style | The binding sets the element's CSS `rotate`. Use a centred `transform-origin` |
| Handles | Handle positions are measured again after rotation |
| Queries | The older intersection queries use unrotated rectangles. See [Edge routing](routing.md#rotated-nodes) |
| Target | The control grows on coarse pointers and follows zoom and pointer changes |
| Name | Set `label`, or call `setLabel(label)` when the locale changes. `setLabel(undefined)` restores the default |
| Default name | Follows the node's label |

### Keyboard shortcuts

| Action | Default keys | Option to change it |
| --- | --- | --- |
| Resize from a focused handle | `↑`, `↓`, `←`, `→` | Not configurable |
| Resize in larger steps | `Shift` and an arrow key | Not configurable |
| Rotate by 1° | `←`, `→` on the rotate control | Not configurable |
| Rotate by 15° | `Shift+←`, `Shift+→` | Not configurable |
| Cancel a rotation drag | `Esc` | Not configurable |

Localize the resize key instructions with `texts.accessibility.resizeDescription(label, direction, axis)`. The control's name uses `texts.accessibility.resize`.

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| Controls are hidden during a gesture | The resize is cancelled; focus moves to the node | Nothing |
| The node's constraints or a parent or child change during a gesture | The resize is cancelled | Resize again |
| A resize renderer throws | The control is emptied; error `RESIZE_CONTROL_RENDERER_FAILED` | Fix the renderer, or pass `onResizeControlError` |
| Stacking or transforms around a clipped node cannot be verified | Resizing from outside the node is off | Resize from the visible control |
| `addEdgeControlPoint` gets a non-finite point | Throws `TypeError` | Pass finite numbers |
| A control point index is out of range | Throws `RangeError` | Use an index from 0 to the point count |
| The edge is not `editable` | `addEdgeControlPoint` returns `cancelled` | Set `editable: true` |
| A point's target cannot be verified | The larger pointer target is off | Drag the point itself |

## Related

- [Edge routing](routing.md#rotated-nodes): routing around rotated nodes.
- [Selection, dragging and deletion](interaction.md): move nodes.
- [Custom renderers](renderers.md): draw your own node content.
