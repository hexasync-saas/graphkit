# Selection, dragging and deletion

Let users select, move and delete nodes and edges with the pointer and the keyboard, and decide which of these actions your app allows.

| Item | Detail |
| --- | --- |
| Use it when | Users pick, move or delete nodes, or you need a read-only canvas |
| Entry point | `canvas.interaction` switches dragging, connecting and selecting; `canvas.on('selectionChangeNodes')` reports selection |
| Keyboard | `keymap` option and `canvas.setKeymap(keys)` |
| Bounded context | [Interaction](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Connections](connections.md), [Resize](resize.md), [Viewport](viewport.md), [Editing](editing.md) |

Connections and handles are on [Connections](connections.md). Resizing is on [Resize and edit geometry](resize.md).

## Guides

### React to a selection change

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Subscribe to `selectionChangeNodes`. Keep the returned function.

   ```ts
   // selection.ts
   const stop = canvas.on('selectionChangeNodes', (nodes) => {
     console.log(nodes.map((node) => node.id));
   });
   ```

2. Read the current selection at any time.

   ```ts
   // selection.ts
   const nodes = canvas.getSelectedNodes();
   const edges = canvas.getSelectedEdges();
   console.log(nodes.length, edges.length);
   ```

3. Clear the selection from code.

   ```ts
   // selection.ts
   canvas.graphState.resetSelectedElements();
   ```

4. Stop listening when your view closes.

   ```ts
   // selection.ts
   stop();
   ```

**Result:** your code logs the selected node IDs each time the user changes the [selection](concepts.md#glossary).

### Let users box-select by dragging the pane

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

By default, the user holds `Shift` and drags to draw a selection box.

1. Turn on box selection without a key, and select nodes that the box only touches.

   ```ts
   // selection.ts
   canvas.setGesturePolicy({
     selectionOnDrag: true,
     selectionMode: 'partial',
   });
   ```

2. Optional: let users pan with the middle or right button. With box selection on, a left drag on the pane always selects; `Space` and drag still pans.

   ```ts
   // selection.ts
   canvas.setGesturePolicy({ panOnDrag: [1, 2] });
   ```

**Result:** dragging on empty canvas draws a box, and every node it touches is selected.

### Snap dragged nodes to a grid

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Pass `snapGrid` when you create the canvas. Snapping turns on with it.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     snapGrid: [20, 20],
   });
   ```

2. Optional: show alignment guides and snap to them while dragging.

   ```ts
   // main.ts
   const aligned = createWorkflowCanvas(host, graph, {
     alignment: { tolerance: 5, snap: true },
   });
   ```

3. Optional: align the selected nodes from a button or a shortcut.

   ```ts
   // main.ts
   canvas.alignSelected('left');
   ```

**Result:** dragged nodes land on the 20 × 20 grid, and guides appear when a node lines up with another.

### Make the canvas read-only

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Turn off dragging, connecting and selecting, and turn off edge reconnection.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     interaction: {
       nodesDraggable: false,
       nodesConnectable: false,
       elementsSelectable: false,
     },
     edgesReconnectable: false,
   });
   ```

2. Optional: unbind the Delete key as well.

   ```ts
   // main.ts
   canvas.setKeymap({ delete: null });
   ```

3. Optional: switch editing back on later. `setInteractive` sets all three flags together.

   ```ts
   // main.ts
   canvas.interaction.setInteractive(true);
   ```

**Result:** users can pan, zoom, find and trace, but cannot move, connect, select or delete. Your code can still update the graph.

A node or edge that sets its own `draggable`, `connectable` or `selectable` keeps that value. Remove it for a fully read-only canvas.

### Protect a node from deletion

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Set `deletable: false` on the node that must stay.

   ```ts
   // main.ts
   const start = { id: 'start', label: 'Start', position: { x: 0, y: 0 } };
   const protectedStart = { ...start, deletable: false };
   ```

2. Optional: decide each deletion in `onBeforeDelete`. Return `false` to cancel.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     onBeforeDelete: async (selection) => {
       return window.confirm(`Delete ${selection.nodes.length} nodes?`);
     },
   });
   ```

3. Optional: report failed deletions to the user.

   ```ts
   // main.ts
   canvas.lifecycle.subscribe((event) => {
     if (event.type === 'error' && event.diagnostic.code === 'DELETE_FAILED') {
       console.warn(event.diagnostic.message);
     }
   });
   ```

**Result:** pressing `Delete` removes the selection only when your hook agrees, and the protected node stays in the graph.

### Change a keyboard shortcut

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Pass the actions you want to change in `keymap`. Use a string, a list of strings, or `null` to unbind.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     keymap: {
       find: ['/', 'f'],
       delete: ['delete', 'backspace'],
       legend: null,
     },
   });
   ```

2. Optional: handle an action yourself. Return `true` to skip the built-in behaviour.

   ```ts
   // main.ts
   const custom = createWorkflowCanvas(host, graph, {
     onShortcut: (action) => action === 'help',
   });
   ```

3. Optional: change the keys later. This call replaces every earlier override.

   ```ts
   // main.ts
   canvas.setKeymap({ find: ['/', 'f'] });
   ```

**Result:** `/` and `F` open Find, `Backspace` also deletes, and `L` does nothing. See the [shortcut table](#keyboard-shortcuts).

### Keep pointer input inside an embedded control

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Add `nodrag` to an input or button inside a node card, so a press does not start a node drag.

   ```ts
   // card.ts
   const input = document.createElement('input');
   input.classList.add('nodrag');
   ```

2. Add `nowheel` to a scroll area, so the wheel scrolls it instead of zooming.

   ```ts
   // card.ts
   const list = document.createElement('ul');
   list.classList.add('nowheel');
   ```

3. Add `data-workflow-no-keys` where canvas shortcuts must not fire.

   ```ts
   // card.ts
   list.setAttribute('data-workflow-no-keys', '');
   ```

**Result:** the control receives its own pointer, wheel and key input. See [gesture markers](#embedded-content-and-gesture-markers).

### Let users drag a node only by its header

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Set `dragHandle` to a CSS selector inside the node, in the node data you pass to the canvas.

   ```ts
   // main.ts
   const node = {
     id: 'note',
     label: 'Note',
     position: { x: 0, y: 0 },
     dragHandle: '.note-header',
   };
   ```

2. Optional: let the handle start a drag from inputs inside it.

   ```ts
   // main.ts
   canvas.setGesturePolicy({ interactiveDragHandle: 'vue-flow' });
   ```

**Result:** the node moves only when the drag starts on `.note-header`.

## How it works

```mermaid
sequenceDiagram
  participant User
  participant Canvas
  participant State as Graph state
  participant App as Your app
  User->>Canvas: Press on a node and move past the drag threshold
  Canvas->>App: nodeDragStart event
  Canvas->>State: Propose the snapped node position
  State->>App: Ask a controlled host to apply the change
  App-->>State: Apply, defer or reject
  Canvas->>App: nodeDragStop event with the outcome
```

A press becomes a drag only after the pointer moves past the threshold. Until then it stays a click.

Every move, selection and deletion is a proposal to the graph state. An uncontrolled canvas applies it at once; a controlled host decides, and the canvas reports the actual outcome.

Interaction flags only limit what the user can do. Your code can always change the graph.

## Reference

### Selection

| Method or event | Behaviour |
| --- | --- |
| `getSelectedNodes()`, `getSelectedEdges()` | Selected records |
| `getVisibleNodes()`, `getVisibleEdges()` | Committed records visible through hierarchy expansion and `hidden`, independent of viewport culling |
| `on('selectionChange')` | The selected node ID or `null` |
| `on('selectionChangeNodes')`, `on('selectionChangeEdges')` | The selected records |
| `on('selectionGesture')` | Box and keyboard selection progress: `kind`, `phase`, `selection`, `proposal`, `outcome` |
| `graphState.resetSelectedElements()` | Uses the current `canvas.interaction` selection flag. When selection is off, it leaves the selection intact |
| `graphState.removeSelectedNodes()`, `removeSelectedEdges()` | Explicit removal; always available |

Users select nodes and edges with the pointer or the keyboard. A standalone graph state uses its own `elementsSelectable` option.

### Gesture options

Pass these as `gesture` in the canvas options, or change them later with `canvas.setGesturePolicy(options)`.

| Option | Default | Effect |
| --- | --- | --- |
| `selectionKey` | `'Shift'` | Key that starts box selection |
| `multiSelectionKey` | `['Control', 'Meta']` | Key that adds to the selection |
| `selectionOnDrag` | `false` | Drag the pane to box-select without a key |
| `selectionMode` | `'full'` | `'full'` or `'partial'` overlap |
| `selectionThresholdMode` | `'legacy'` | `'vue-flow'`: box selection waits for the pane threshold, or any movement with the selection key held |
| `paneDragThreshold` | `3` | Pane movement in pixels before a gesture starts |
| `panOnDrag` | `true` | `true`, `false` or a list of mouse buttons that pan |
| `panActivationKey` | `'Space'` | Key that pans while held |
| `zoomActivationKey` | `'Control'` | Key that zooms with the wheel while held |
| `nodeDragThreshold` | `3` | Pixels before a node drag starts; at `0` a drag starts on pointer down |
| `selectNodesOnDrag` | `true` | `false` drags an unselected node without selecting it |
| `interactiveDragHandle` | `'legacy'` | `'vue-flow'` lets a matching `dragHandle` start from interactive children, such as inputs |
| `noDragClassName`, `noWheelClassName`, `noPanClassName` | `nodrag`, `nowheel`, `nopan` | Rename the [gesture markers](#embedded-content-and-gesture-markers) |

### Selection rectangle

| Rule | Behaviour |
| --- | --- |
| Appearance | After a completed box selection, a focusable rectangle covers the visible selected nodes |
| Move | Drag its empty area, or use the arrow keys; `Shift` moves farther. Controlled graphs receive proposals |
| Deferred selection | The rectangle appears only when the next committed selection matches the proposed IDs. Another host sync removes it |
| Export | Left out of PNG export |
| Name | Localize with `texts.accessibility.selectionGroup` |
| Context menu | `on('selectionContextMenu')` gives `{ nativeEvent, nodes }`, a detached copy of the selected nodes |
| Context menu target | Fires for a selected node, or the pane inside the selection bounds. Node and pane context events stay separate |

### Source-style selection changes

The `sourceSelection` option sends selection as Vue Flow-style node and edge change lists.

| Part | Behaviour |
| --- | --- |
| `onNodesChange`, `onEdgesChange` | Receive changes in source order, including empty notifications where applicable |
| `managed.nodes`, `managed.edges` | Default `true`; set either to `false` to apply those changes yourself |
| `selectNodesSource(ids)`, `selectEdgesSource(ids)` | The same changes from code. Return `dispatched`, `apply-requested` or `superseded`, not a commit confirmation |
| Gestures | Click, keyboard and box selection use it. Box changes arrive during movement and include selectable connected edges |
| Reentrancy | A reentrant host change cancels stale managed work |
| Default | Without `sourceSelection`, selection behaviour is unchanged. Controlled collections stay yours |

`createWorkflowSourceChangesDispatcher(state, options)` adds `removeEdges(input)` for source-style removal. The graph-state `removeEdges` is unchanged.

| Input or rule | Behaviour |
| --- | --- |
| Edge record | Uses its own `deletable` |
| String ID | Resolves the current edge |
| No `deletable` value | `defaultEdgeDeletable` applies |
| Delivery | Removal changes go to `onEdgesChange`, grouped by source, including IDs missing from graph state |
| `managed.edges` | Requests application through graph state |
| Reentrant change during preparation | Returns `superseded` |

### Drag options

| Canvas option | Default | Effect |
| --- | --- | --- |
| `snapGrid` | none | `[x, y]` grid; turns snapping on |
| `snapToGrid` | `true` when `snapGrid` is set | Snap while dragging |
| `multiDragSnapReference` | `'dragged'` | `'selection'` snaps to the first selected draggable node in graph order |
| `alignment` | off | `{ tolerance, snap }`; tolerance `5` screen pixels. Shows guides and optionally snaps |
| Node `draggable` | `true` | Per-node override |
| Node `dragHandle` | none | CSS selector where a drag may start |
| `canvas.alignSelected(mode)` | — | `left`, `center-x`, `right`, `top`, `center-y` or `bottom`. Returns the outcome |

### Drag rules

| Rule | Behaviour |
| --- | --- |
| Threshold | With a positive threshold, movement exactly at the threshold stays a click |
| Threshold `0` | A release without movement still clicks, and the stop event reports `cancelled` |
| Interactive drag handles | Keep delayed pointer capture until the pointer moves |
| `nodeDrag` | Fires when the snapped position changes. Moving inside one snap cell proposes nothing, and a release there keeps the click |
| Click after a move | Any position change suppresses the click, even when the node returns to its start |
| `selectNodesOnDrag: false` | Starting a drag clears the selection through your policy. Clicking still selects; dragging a selected node moves the group |
| Multi-selection key held | The drag moves the grabbed node and the other selected nodes. With select-on-drag, the grabbed node toggles in the selection |
| Snap `'selection'` | Each moved node's absolute position is rounded relative to the anchor node |
| Keyboard movement | Configured separately from pointer snapping |

### Drag handles

| Rule | Behaviour |
| --- | --- |
| Empty or no `dragHandle` | Dragging is not restricted |
| Precedence | No-drag markers, interactive controls and connection handles win; `nodrag` always wins |
| Shadow DOM | Matching follows the event path through open shadow roots. For a closed root, put the handle on its host |
| Evaluation | At pointer down. An invalid selector throws the browser's selector error |
| Click | A click without a drag keeps its native target and keyboard behaviour |

### Alignment guides

| Rule | Behaviour |
| --- | --- |
| Size check | When alignment changes the size of a plain flat node, the canvas checks its rendered bounds at zoom 1 first |
| Extents | If the snap leaves the extent and the earlier constrained position fits, that position is kept |
| Other cases | Transforms, nested or custom nodes, and positions that cannot be verified keep the existing behaviour |

### Drag events

| Event | Payload |
| --- | --- |
| `nodeDragStart`, `nodeDrag`, `nodeDragStop` | `{ node, nodes, nativeEvent, outcome? }`: the grabbed node, the moved nodes and the pointer event |
| `nodeDragStop` outcome | `committed`, `proposed` or `cancelled` |
| `move` | Keyboard movement: `{ type, positions }`, where `type` is `start`, `progress`, `end` or `cancel` |

### Hover events

| Rule | Behaviour |
| --- | --- |
| Events | `nodeMouseEnter`, `nodeMouseMove` and `nodeMouseLeave` carry the pointer event |
| During a drag | They stop for the dragged node once `nodeDragStart` has fired |
| First move | The event that crosses the threshold comes before `nodeDragStart`, so it can still emit `nodeMouseMove`. Vue Flow suppresses it |
| Other nodes | Hover on other selected nodes is not affected |

### Auto-pan

Dragging near the edge of the viewport pans the view.

| Gesture | Option | Default speed |
| --- | --- | --- |
| Node drag | `nodeAutoPan: { enabled, speed, acceleration }` | 8 screen pixels per frame |
| Box selection | `selectionAutoPan: { enabled, speed }` | 15 screen pixels per frame |
| Connection | `connection.autoPan`, `autoPanSpeed`, `autoPanAcceleration` | 8 screen pixels per frame |

| Rule | Behaviour |
| --- | --- |
| Runtime | `getAutoPanPolicy()` and `setAutoPanPolicy({ node, selection, connection })` work even during a gesture |
| Validation | Every value is checked before any is applied. Turning a policy off stops its pan but keeps the gesture |
| Acceleration | Node and connection pans use constant speed. `acceleration: 'vue-flow'` uses the 40 px proximity curve |
| Vue Flow speed | Set the speed to 15 to match Vue Flow. Box selection already uses the proximity curve |
| Controlled viewport | Auto-pan waits until you apply each proposal, matched by proposal ID when given. A rejected or clamped one stops it |

### Interaction flags

`canvas.interaction` switches the three user actions independently. Pass the initial values as the `interaction` option.

| Flag | Default | Per-element value that wins |
| --- | --- | --- |
| `nodesDraggable` | `true` | Node `draggable` |
| `nodesConnectable` | `true` | Node `connectable`, handle `connectable` |
| `elementsSelectable` | `true` | Node and edge `selectable` |

| Method | Effect |
| --- | --- |
| `interaction.get()` | The current flags |
| `interaction.setFlags(flags)` | Change some flags. Throws `TypeError` for an unknown flag or a non-boolean |
| `interaction.setInteractive(enabled)` | Set all three together |
| `interaction.subscribe(listener)` | Called after each change; returns an unsubscribe function |

The optional dock control, `accessibility.showInteractiveControl`, switches all three flags.

### Delete

| Rule | Behaviour |
| --- | --- |
| Key | With the canvas focused, `Delete` asks `graphState.deleteElements` to remove the selected nodes and edges |
| Hook | `onBeforeDelete` runs first. Return `false` to cancel, `true` to accept, or a new selection |
| Controlled | You still decide whether to apply the proposed deletion |
| Node `deletable: false` | The node stays. Omitted or `true` allows deletion, subject to your hook |
| Edge `deletable` | Edge value, then `defaultEdgeOptions.deletable`, then `true` |
| Remap | Change the `delete` action in the keymap, or set it to `null` |
| `Backspace` | Jumps Back by default. If you map it to `delete`, deletion wins while something is selected |
| Failure | Reported as lifecycle error `DELETE_FAILED` |

### Keyboard shortcuts

Shortcuts act while the canvas has focus. With focus on the page body, they act on the innermost canvas under the pointer.

| Action | Default keys | Option to change it |
| --- | --- | --- |
| Focus the next node | `↓` | `keymap.next` |
| Focus the previous node | `↑` | `keymap.previous` |
| Focus the previous sibling | `←` | `keymap.prevSibling` |
| Focus the next sibling | `→` | `keymap.nextSibling` |
| Open the focused node | `Enter` | `keymap.open` |
| Expand or collapse a group | `Shift+Enter` | `keymap.toggleGroup` |
| Clear selection and trace | `Esc` | `keymap.clear` |
| Delete the selection | `Delete` | `keymap.delete` |
| Open Find | `/` | `keymap.find` |
| Open the shortcuts dialog | `?` | `keymap.help` |
| Zoom in | `+` or `=` | `keymap.zoomIn` |
| Zoom out | `-` | `keymap.zoomOut` |
| Reset the view | `0` | `keymap.resetView` |
| Fit the view | `1` | `keymap.fit` |
| Show the legend | `L` | `keymap.legend` |
| Trace in, out, both | `I`, `O`, `B` | `keymap.traceIn`, `traceOut`, `traceBoth` |
| Trace depth down, up, all | `[`, `]`, `A` | `keymap.depthDown`, `depthUp`, `depthAll` |
| Move selected nodes by 20 | `Shift+↑`, `Shift+↓`, `Shift+←`, `Shift+→` | `keymap.moveUp`, `moveDown`, `moveLeft`, `moveRight` |
| Jump Back | `Backspace` or `Alt+←` | Not configurable |
| Box-select | `Shift` and drag | `gesture.selectionKey` |
| Add to the selection | `Ctrl` or `⌘` and click | `gesture.multiSelectionKey` |
| Pan | `Space` and drag | `gesture.panActivationKey` |
| Zoom with the wheel | `Ctrl` and wheel | `gesture.zoomActivationKey` |

| Keymap rule | Behaviour |
| --- | --- |
| Binding | A `KeyboardEvent.key` value with modifiers, such as `'shift+enter'`. A list binds several keys; `null` unbinds |
| Modifiers | `mod` is `Ctrl` or `⌘`. `ctrl` and `control`, and `meta` and `cmd`, are aliases. `space` names the space key |
| `setKeymap(keys)` | Replaces all earlier overrides. Actions you leave out return to their defaults |
| Collisions | When two actions share a key, the first action in the table wins |
| `onShortcut(action, event)` | Runs before the built-in action. Return `true` to handle it yourself |
| `Find`, `help`, `legend` | Also emit the `command` event `{ action }`. `Enter` emits `{ action: 'open', nodeId }` |

### Embedded content and gesture markers

| Marker | Keeps |
| --- | --- |
| `nodrag` class | Pointer input from starting a node drag |
| `nowheel` class | Wheel input from zooming or panning |
| `nopan` class | Pointer input from panning |
| `data-no-drag` attribute | No-drag on a closed shadow host |
| `data-workflow-no-keys` attribute | Keyboard shortcuts out of that element |

| Rule | Behaviour |
| --- | --- |
| Rename | `noDragClassName`, `noWheelClassName` and `noPanClassName` in `gesture` or `setGesturePolicy` |
| Scope | The class markers affect pointer and wheel gestures, not keyboard input |
| Cancelled wheel | A wheel event that a child already cancelled is left to you |
| Keys in controls | Shortcuts never fire in inputs, text areas, selects, editable content, buttons or links |
| Custom control role | The canvas reads the first concrete WAI-ARIA 1.2 role in `role`. Abstract and unknown tokens are skipped |
| Noninteractive role | A recognized noninteractive role stops the search |
| Role changes | The role is read on each event, so a change applies at once |
| Closed shadow roots | Their content is hidden from the event path. Put `data-no-drag` and `data-workflow-no-keys` on the shadow host |
| Minimap markers | For the minimap, put `nopan` and `nowheel` on the shadow host |
| Cancelled events | Drags, resize and edge controls, pane and edge clicks, group toggles and buttons skip events already cancelled |
| Capture listeners | See cancellation by earlier capture listeners, not cancellation later at the target |

### Vue Flow gesture semantics

These apply with `navigation.vueFlowGestures: true`.

| Rule | Behaviour |
| --- | --- |
| Middle-button pan | On a node or edge, it wins over `nopan` when `panOnDrag` is `true` or includes button 1. Pane `nopan` still applies |
| Wheel with `nopan` | Reaches your code while pan-on-scroll is on, unless the zoom key is held |
| Pan on content | Pans may start on non-draggable node content. A click without movement keeps node selection |
| Double-click zoom | Also zooms on non-draggable node content. Native controls, `nopan` children and cancelled events do not zoom |

### Events

| Event | Payload |
| --- | --- |
| `selectionChange` | The selected node ID or `null` |
| `selectionChangeNodes`, `selectionChangeEdges` | The selected records |
| `selectionGesture` | Box and keyboard selection progress |
| `selectionContextMenu` | `{ nativeEvent, nodes }` |
| `nodeDragStart`, `nodeDrag`, `nodeDragStop` | See [drag events](#drag-events) |
| `move` | Keyboard movement |
| `nodeClick`, `nodeDoubleClick`, `nodeContextMenu` | Pointer events on nodes |
| `nodeMouseEnter`, `nodeMouseMove`, `nodeMouseLeave` | Hover on nodes |
| `edgeClick`, `edgeDoubleClick`, `edgeContextMenu` | Pointer events on edges |
| `edgeMouseEnter`, `edgeMouseMove`, `edgeMouseLeave` | Hover on edges |
| `command` | `{ action }` for Find, help and legend keys |

See the [API reference](api-reference.md#interaction-events) for every event.

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| A node or edge sets its own `draggable`, `connectable` or `selectable` | It ignores the matching interaction flag | Remove the per-element value |
| `setInteractive` or `setFlags` gets a non-boolean or unknown flag | Throws `TypeError` | Pass only the three boolean flags |
| `onBeforeDelete` throws or deletion fails | Lifecycle error `DELETE_FAILED` | Read lifecycle errors |
| A key is a browser shortcut, such as `F5` or `Ctrl+T` | The browser keeps it, even when mapped | Choose another key |
| `setKeymap` is called with only some actions | Earlier overrides for other actions are lost | Pass the full set of overrides each time |
| A touch drag on the pane with `panOnDrag: true` | Pans, even with `selectionOnDrag` | Set `panOnDrag: [1, 2]`, or hold `Shift` |
| A `dragHandle` selector is invalid | Throws the browser's selector error at pointer down | Fix the selector |
| Content is in a closed shadow root | Markers inside it are not seen | Put the marker on the shadow host |
| Vue Flow may also zoom on controls inside non-draggable nodes | graphkit does not, by design | Nothing |
| Vue Flow 2.0.3 pans on a double-click zoom despite its pan filter | graphkit does not, by design | Nothing |

## Related

- [Connections](connections.md): draw and reconnect edges.
- [Resize and edit geometry](resize.md): resize nodes and bend edges.
- [Viewport and navigation](viewport.md): pan, zoom and jump links.
- [Editing, history and clipboard](editing.md): undo, copy and paste.
- [Accessibility](accessibility.md): keyboard navigation and screen readers.
