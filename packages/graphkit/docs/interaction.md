# Selection, dragging and deletion

| Reader need | Outcome |
| --- | --- |
| Let users select and move nodes | Pointer, keyboard and box selection; drag with snapping, alignment guides and auto-pan |
| Turn interaction off, globally or per element | Interaction flags and per-node and per-edge overrides |
| Let users delete with the keyboard | `Delete` requests deletion through graph state and your deletion hook |
| Embed inputs and scroll areas inside nodes | Gesture markers keep their own pointer and wheel input |

Connections and handles are on [Connections](connections.md). Resizing is on [Resize and edit geometry](resize.md).

## Selection

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const stop = canvas.on('selectionChangeNodes', nodes => console.log(nodes.map(node => node.id)));
console.log(canvas.getSelectedNodes(), canvas.getSelectedEdges());
canvas.graphState.resetSelectedElements();
stop();
```

| API | Behaviour |
| --- | --- |
| `getSelectedNodes()`, `getSelectedEdges()` | Selected records |
| `getVisibleNodes()`, `getVisibleEdges()` | Committed records visible through hierarchy expansion and `hidden`, independent of viewport culling |
| `on('selectionChangeNodes')`, `on('selectionChangeEdges')`, `on('selectionChange')` | Selection updates |
| `graphState.resetSelectedElements()` | Uses the current `canvas.interaction` selection flag, including runtime changes. When selection is disabled it leaves selection intact |
| `graphState.removeSelectedNodes()`, `removeSelectedEdges()` | Explicit removal, always available |

- Nodes and edges can be selected by pointer or keyboard.
- A standalone graph state uses its own `elementsSelectable` option.

### Box selection

| `gesture` option | Default | Effect |
| --- | --- | --- |
| `selectionKey` | `Shift` | Key that starts box selection |
| `multiSelectionKey` | `Control` or `Meta` | Key that adds to the selection |
| `selectionOnDrag` | `false` | Start box selection by dragging the pane |
| `selectionMode` | `'full'` | `'full'` or `'partial'` overlap |
| `selectionThresholdMode` | `'legacy'` | `'vue-flow'`: box selection starts after movement exceeds the pane threshold, or any nonzero movement while the selection key is held |
| `paneDragThreshold` | 3 | Pane movement in pixels before a gesture starts |
| `panOnDrag` | `true` | `true`, `false` or a list of mouse buttons that pan |
| `panActivationKey` | `Space` | Key that pans while held |
| `zoomActivationKey` | `Control` or `Meta` | Key that zooms while held |

Change these at runtime with `setGesturePolicy`.

### Selection rectangle

- After a completed box selection, a focusable rectangle covers the visible selected nodes.
- Drag its empty area to move the selected group, or use arrow keys (Shift moves farther). Controlled graphs receive proposals.
- After a deferred box selection, the rectangle appears only when the next committed node and edge selection matches the proposed IDs. Another host sync invalidates it.
- The rectangle is excluded from PNG export. Localize its accessible name with `texts.accessibility.selectionGroup`.
- `on('selectionContextMenu', listener)` supplies the native context event and a detached snapshot of the selected nodes. It fires for a selected node or for the pane inside the selection bounds. Node and pane context events stay separate from events on the rectangle.

### Source-style selection changes

`sourceSelection` opts selection into source-style node and edge changeset notifications.

| Part | Behaviour |
| --- | --- |
| `onNodesChange`, `onEdgesChange` | Receive input changes in source order, including empty notifications where applicable |
| `managed.nodes`, `managed.edges` | Default `true`; disable separately to apply changes yourself |
| `selectNodesSource(ids)`, `selectEdgesSource(ids)` | The same input actions from code; return `dispatched`, `apply-requested` or `superseded`, not a commit confirmation |
| Gestures | Click, keyboard and box selection use the source adapter. Box changes are emitted during movement and include selectable connected edges |
| Reentrancy | A reentrant host change cancels stale managed work |

- Controlled graph collections stay host-owned. The default selection behaviour is unchanged.

`createWorkflowSourceChangesDispatcher` adds `removeEdges(input)` for source-style removal:

| Input or rule | Behaviour |
| --- | --- |
| Edge reference | Uses its own `deletable` |
| String ID | Resolves the current edge |
| No `deletable` value | `defaultEdgeDeletable` applies |
| Delivery | Source-grouped removal changes go to `onEdgesChange`, including IDs absent from graph state |
| `managed.edges` | Requests application through graph state |
| Reentrant graph change during preparation | Returns `superseded` |

The ordinary graph-state `removeEdges` is unchanged.

## Dragging nodes

| Option | Default | Effect |
| --- | --- | --- |
| `gesture.nodeDragThreshold` | 3 | Pixels of movement before a drag starts; at `0` a drag starts on pointer down |
| `gesture.selectNodesOnDrag` | `true` | `false` drags an unselected node without selecting it |
| `gesture.interactiveDragHandle` | `'legacy'` | `'vue-flow'` lets a matching `dragHandle` start from interactive descendants, including inputs |
| `snapGrid` | none | `[x, y]` grid; enables snapping |
| `snapToGrid` | `true` when `snapGrid` is set | Snap while dragging |
| `multiDragSnapReference` | `'dragged'` | `'selection'` snaps to the first selected draggable node in graph order |
| `alignment` | off | `{ tolerance: 5, snap? }` shows guides and snaps while dragging; tolerance in screen pixels |
| Node `draggable` | `true` | Per-node override |
| Node `dragHandle` | none | CSS selector that restricts where a drag can start |

### Drag rules

- With a positive threshold, movement exactly at the threshold stays a click.
- At threshold `0`, a stationary release still produces the native click, and its drag stop reports `cancelled` because nothing moved.
- Interactive drag handles keep delayed pointer capture until movement.
- `nodeDrag` fires when the snapped and constrained position of a dragged node changes. Moving inside the same snap cell does not propose a change, and releasing over the node keeps its click.
- If a position changed at any point, even a drag that returns to its start, the gesture suppresses the click.
- With `selectNodesOnDrag: false`, existing selection is cleared through your selection policy when the drag begins. Clicking still selects. Dragging an already selected node keeps group dragging.
- With the multi-selection key held, a drag moves the grabbed node and the other selected nodes. With select-on-drag on, the grabbed node is added to or removed from selection at drag start; controlled hosts own that change.

### Snapping

- With `multiDragSnapReference: 'selection'`, each moved node's absolute position is rounded relative to the anchor. The default `'dragged'` uses the node under the pointer.
- Keyboard movement is configured separately.

### Drag handles

- An empty or omitted `dragHandle` leaves dragging unrestricted.
- No-drag markers, interactive controls and connection handles keep precedence; `nodrag` always wins.
- Matching follows the composed event path through open shadow roots. For a closed shadow root, expose the handle on its host.
- The selector is evaluated at pointer down. An invalid selector raises the browser's selector error.
- A click without drag keeps the native target and keyboard behaviour.

### Alignment

- Call `canvas.alignSelected(mode)` for a keyboard-accessible alignment action.
- When alignment changes the CSS size of a restored, ordinary flat node, the canvas checks its rendered bounds at unit zoom before publishing the drag.
- If the snap exceeds an extent and the prior constrained position fits, the canvas keeps that position.
- Other transforms, nested or custom nodes, and cases where neither position can be verified keep the existing behaviour.

### Drag events

| Event | Payload |
| --- | --- |
| `nodeDragStart`, `nodeDrag`, `nodeDragStop` | `{ node, nodes, nativeEvent, outcome? }`: the active node, the moved nodes and the native pointer event when available. The stop event's `outcome` is `committed`, `proposed` or `cancelled` |
| `move` | Keyboard movement: `{ type, positions }` |

### Hover events

- `nodeMouseEnter`, `nodeMouseMove` and `nodeMouseLeave` carry the native pointer event.
- They stop for the actively dragged node once `nodeDragStart` has fired.
- The pointer event that first crosses the drag threshold is seen before `nodeDragStart`, so it can still emit `nodeMouseMove`. Vue Flow sees a later compatibility mouse event and suppresses that first move.
- Hover on other selected nodes stays independent.

## Auto-pan

Dragging near the viewport edge pans the view.

| Gesture | Option | Default speed (screen pixels per frame) |
| --- | --- | --- |
| Node drag | `nodeAutoPan: { enabled, speed, acceleration }` | 8 |
| Box selection | `selectionAutoPan: { enabled, speed }` | 15 |
| Connection | `connection.autoPan`, `autoPanSpeed`, `autoPanAcceleration` | 8 |

- Read and update all three with `getAutoPanPolicy()` and `setAutoPanPolicy({ node, selection, connection })`, even during a gesture.
- Updates validate every supplied setting before applying. Disabling a policy stops its pending auto-pan but keeps the gesture active.
- Node and connection auto-pan use constant speed by default. Set `acceleration: 'vue-flow'` for the 40 px proximity curve.
- Set the speed to 15 to match the Vue Flow default. Box selection already uses the proximity curve.
- Controlled viewports stay host-owned. Auto-pan waits for the host to apply each deferred proposal, with the matching proposal ID when supplied. Rejected or clamped proposals stop it.

## Interaction flags

The `canvas.interaction` controller switches node dragging, connecting and element selection independently.

| Flag | Per-element override |
| --- | --- |
| `nodesDraggable` | Node `draggable` |
| `nodesConnectable` | Node `connectable`, handle `connectable` |
| `elementsSelectable` | Node and edge `selectable` |

- Flags affect user interaction only. They never stop the host from updating graph state.
- The optional interactive dock control (`accessibility.showInteractiveControl`) switches these flags.

## Delete

| Rule | Detail |
| --- | --- |
| Key | With the canvas focused, `Delete` requests deletion of selected nodes and edges through `graphState.deleteElements`, including `onBeforeDelete` and controlled proposals |
| Remap | Override the `delete` keymap action, or set it to `null` to disable it |
| Backspace | Stays jump Back by default. If mapped to deletion, deletion wins while there is a selection |
| Failures | Reported as lifecycle `DELETE_FAILED` errors |
| Protected nodes | Node `deletable: false` stays in the graph when deletion is requested; omitted or `true` allows deletion subject to your hook |
| Edges | Edge `deletable`, then `defaultEdgeOptions.deletable`, then `true` |
| Controlled | The host still decides whether to apply the proposed deletion |

## Embedded content and gesture markers

| Marker | Keeps |
| --- | --- |
| `nodrag` class | Pointer input from starting a node drag |
| `nowheel` class | Wheel input from zooming or panning |
| `nopan` class | Pointer input from panning |
| `data-no-drag` attribute | No-drag on a closed shadow host |
| `data-workflow-no-keys` attribute | Keyboard shortcuts out of that element |

- Rename the classes with `noDragClassName`, `noWheelClassName` and `noPanClassName` in `gesture` or `setGesturePolicy`.
- These markers affect pointer and wheel gestures, not keyboard input.
- Wheel events already cancelled by a descendant are left to the host.

### Vue Flow gesture semantics

With `navigation.vueFlowGestures: true`:

- Middle-button pan on a node or edge follows Vue Flow and wins over `nopan` when `panOnDrag` is `true` or includes button 1. Pane `nopan` still applies.
- `nopan` also lets wheel input reach the host while pan-on-scroll is active, unless the zoom activation key is held.
- Pan gestures may start on non-draggable node content; an unmoved click keeps node selection.
- With double-click zoom on, double-click also zooms on non-draggable node content. Native controls and `nopan` descendants keep their input; host-cancelled events do not zoom. Vue Flow may also zoom on controls inside such nodes, and Vue Flow 2.0.3 pans in this case despite its pan filter.

### Custom control ownership

- The canvas recognizes a custom control by the first concrete WAI-ARIA 1.2 role in its `role` token list. Abstract and unknown tokens are skipped; a recognized noninteractive role stops the search.
- The role is read on each event, so a change takes effect immediately. Browser-specific or future roles can differ from this versioned policy.
- Closed shadow contents are invisible to event-path inspection. Put `data-no-drag` and `data-workflow-no-keys` on the shadow host, or the minimap's `nopan` and `nowheel` markers.

### Cancelled events

- Node and selection drags, resize and edge controls, pane and edge clicks, group toggles and canvas buttons honour events already cancelled when their handlers receive them.
- Capture listeners can see cancellation by earlier capture listeners, not cancellation that happens later at the target.

## Events

| Event | Payload |
| --- | --- |
| `selectionChange` | Selected node ID or `null` |
| `selectionChangeNodes`, `selectionChangeEdges` | Selected records |
| `selectionGesture` | Box and keyboard selection gesture progress |
| `selectionContextMenu` | `{ nativeEvent, nodes }` |
| `nodeDragStart`, `nodeDrag`, `nodeDragStop` | See [Drag events](#drag-events) |
| `move` | Keyboard movement |
| `nodeClick`, `nodeDoubleClick`, `nodeContextMenu`, `nodeMouseEnter`, `nodeMouseMove`, `nodeMouseLeave` | Pointer events on nodes |
| `edgeClick`, `edgeDoubleClick`, `edgeContextMenu`, `edgeMouseEnter`, `edgeMouseMove`, `edgeMouseLeave` | Pointer events on edges |

See [API reference](api-reference.md#events) for every event.
