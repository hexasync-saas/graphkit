# Connections and handles

Let users draw a new edge between two nodes, move the end of an existing edge, and refuse the connections your app does not allow.

| Item | Detail |
| --- | --- |
| Use it when | Users build or rewire the graph by dragging between nodes |
| Entry point | The `connection` canvas option; `canvas.on('connection')` reports each gesture |
| Bounded context | [Interaction](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Selection, dragging and deletion](interaction.md), [Editing](editing.md), [Custom renderers](renderers.md) |

A **handle** (`WorkflowCanvasHandle`) is a connection point on one side of a node. It has a `kind`, `source` or `target`, a `side` and an optional `id`.

## Guides

### Let users draw an edge between two nodes

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Give every built-in node default handles: a target on top and a source at the bottom.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     defaultHandles: 'vue-flow',
     connection: {
       createEdgeId: (c) => `${c.source}-${c.target}`,
     },
   });
   ```

2. Listen for new edges.

   ```ts
   // main.ts
   canvas.on('connection', (event) => {
     if (event.type === 'connect') console.log(event.state.connection);
   });
   ```

**Result:** the user drags from the bottom handle of one node to the top handle of another, and a new edge appears. A click on one handle, then another, also connects.

To place handles yourself, set `sourcePosition` and `targetPosition` on a node, or give it a `handles` list.

### Refuse a connection your app does not allow

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Pass `connection.validate`. Return `false` to refuse. This example refuses loops and duplicates.

   ```ts
   // main.ts
   import { connectionExists, createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     defaultHandles: 'vue-flow',
     connection: {
       validate: (c) =>
         c.source !== c.target &&
         !connectionExists(c, canvas.graphState.getSnapshot().edges),
     },
   });
   ```

2. Optional: refuse at one handle only, with the handle's own `validate`.

   ```ts
   // main.ts
   const node = {
     id: 'end',
     label: 'End',
     position: { x: 0, y: 200 },
     handles: [{
       id: null,
       kind: 'target' as const,
       side: 'top' as const,
       validate: () => canvas.getIncomers({ id: 'end' }).length === 0,
     }],
   };
   ```

**Result:** while the user drags, a refused target shows as invalid and releasing there creates no edge.

A validator must return a boolean at once. See [validation](#validation).

### Commit several edges as one change

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

Use `onCommit` when your app applies connections itself, for example to add an edge and a node in one change.

1. Collect the connection in `onCommit` and return the outcome.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     type WorkflowConnection,
   } from '@beehexa/graphkit';

   const pending: WorkflowConnection[] = [];

   const canvas = createWorkflowCanvas(host, graph, {
     defaultHandles: 'vue-flow',
     connection: {
       onCommit: (connection) => {
         pending.push({ ...connection });
         return 'proposed';
       },
     },
   });
   ```

2. Apply your edges in one graph change.

   ```ts
   // main.ts
   canvas.graphState.proposeChanges({
     edges: pending.map((c, index) => ({
       type: 'add' as const,
       item: { id: `edge-${index}`, ...c },
     })),
   });
   ```

**Result:** the canvas creates no edge of its own. Your change adds the edges together.

Return `undefined` from `onCommit` to fall back to the default single edge.

### Let users finish a connection on the node body

**Before you start:** you have a `graph` from the [tutorial](tutorial.md).

1. Set `connectOnBody: true` on the target node, and give it a compatible handle.

   ```ts
   // main.ts
   const target = {
     id: 'b',
     label: 'B',
     position: { x: 320, y: 0 },
     targetPosition: 'left' as const,
     connectOnBody: true,
   };
   ```

**Result:** releasing anywhere on node B connects to its first enabled compatible handle. Validation still applies.

### Let users move the end of an edge

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

Edges can be reconnected by default. Each end shows a small control.

1. Optional: allow only the target end, for every edge.

   ```ts
   // reconnect.ts
   canvas.setDefaultEdgeOptions({ reconnectable: 'target' });
   ```

2. Optional: make the controls larger, measured in flow coordinates.

   ```ts
   // reconnect.ts
   canvas.setReconnectPolicy({ reconnectRadius: 10 });
   ```

3. Listen for the result.

   ```ts
   // reconnect.ts
   canvas.on('connection', (event) => {
     if (event.type === 'reconnect') console.log(event.state.reconnect);
   });
   ```

**Result:** the user drags the end of an edge to another handle, and the edge moves there. To delete an edge dropped on empty space, see [Editing](editing.md#reconnect-and-ghost-cleanup).

### Style the line while connecting

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Set a line type, a dash and an end marker.

   ```ts
   // connection-line.ts
   canvas.setConnectionLineAppearance({
     lineType: 'smoothstep',
     lineStyle: { 'stroke-dasharray': '4 4' },
     lineMarkerEnd: { type: 'arrowclosed' },
   });
   ```

2. Optional: restore the default straight line.

   ```ts
   // connection-line.ts
   canvas.setConnectionLineAppearance({ lineType: null });
   ```

**Result:** while the user drags, the preview is a dashed smooth-step line with an arrow.

### Draw your own connection line

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

1. Return an SVG path from `connection.line`. The [context](#custom-line-context) gives both ends.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     connection: {
       line: ({ from, to }) => `M ${from.x} ${from.y} L ${to.x} ${to.y}`,
     },
   });
   ```

**Result:** the preview follows your path. Use `lineRenderer` instead to mount your own SVG elements.

## How it works

```mermaid
sequenceDiagram
  participant User
  participant Canvas
  participant Validators
  participant App as Your app
  User->>Canvas: Drag from a source handle
  Canvas->>Validators: Check the hovered target handle
  Validators-->>Canvas: Valid or invalid
  User->>Canvas: Release on a valid target
  Canvas->>App: connection.onCommit(connection)
  App-->>Canvas: committed, proposed, cancelled or nothing
  Canvas-->>User: Draw the edge when it is committed
```

The canvas tracks one connection gesture at a time. It checks each target handle as the pointer moves over it.

On release, your `onCommit` decides. Without it, or when it returns `undefined`, the canvas adds one edge through the graph state.

## Reference

### Handles

| Node field | Effect |
| --- | --- |
| `handles` | Explicit handle list. It wins, even when empty |
| `sourcePosition`, `targetPosition` | On built-in `default`, `input` and `output` nodes, add the default handle on that side |
| `connectable` | Per-node connect permission |
| `connectOnBody` | Let a connection end on the node body |

| Handle field | Effect |
| --- | --- |
| `id`, `kind`, `side` | Identity, `source` or `target`, and side |
| `connectable`, `canStart`, `canEnd` | Per-handle permissions |
| `validate(connection)` | Handle validator |
| `capacityAdvisory` | `'single'` or a number; informational only |

| Default handle rule | Behaviour |
| --- | --- |
| Built-in nodes | Input nodes have a source handle, output nodes a target handle, and default nodes can have both |
| No positions | Graphs without `sourcePosition` or `targetPosition` keep their existing handles |
| `defaultHandles: 'vue-flow'` | Adds handles without positions: default nodes source bottom and target top, input source bottom, output target top |
| Custom renderer | A registered renderer owns its handles. Explicit `handles` stay in charge |
| Keyboard | Handles also give a keyboard-accessible way to connect |

### Connection options

| `connection` option | Default | Effect |
| --- | --- | --- |
| `mode` | `'strict'` | `'strict'` connects source to target only; `'loose'` also matches handles of the same kind |
| `radius` | `20` | Distance to a target, in screen pixels |
| `radiusUnits` | `'screen'` | `'flow'` measures the radius in flow coordinates, as Vue Flow does. Direct handle hits are unchanged |
| `dragThreshold` | `1` | Pixels before a drag connection starts |
| `connectOnClick` | `true` | Click one handle, then another |
| `autoPan`, `autoPanSpeed`, `autoPanAcceleration` | `true`, `8`, `'legacy'` | See [auto-pan](interaction.md#auto-pan) |
| `touchBehavior` | `'legacy'` | `'vue-flow'` uses a document-level touch lifecycle |
| `validate(connection)` | none | Canvas-wide validator |
| `onCapacityAdvisory(advisory)` | none | Receives handle capacity advisories |
| `createEdgeId(connection)` | `workflow-edge-<n>` | ID of the default new edge |
| `onCommit(connection, reconnect?)` | none | Apply the connection yourself |
| `reconnectReplaceId` | `true` | A reconnected edge gets the ID `xy-edge__<source><handle>-<target><handle>`. `false` keeps its ID |
| `lineType`, `lineClass`, `lineStyle` | straight line | Preview line appearance |
| `lineMarkerStart`, `lineMarkerEnd`, `lineContainerStyle` | none | Preview markers and the style of its SVG container |
| `line(context)`, `lineRenderer(container, context)` | none | Custom preview line |

### Validation

| Gesture | Validator used |
| --- | --- |
| Pointer connection | The starting handle's `validate`, else `connection.validate` |
| Click connection | The ending handle's `validate`, else `connection.validate` |

| Rule | Behaviour |
| --- | --- |
| Return value | A boolean, returned at once. `undefined` is accepted for older JavaScript callers |
| Other values | Any other value, including a promise, rejects the gesture with a `TypeError` |
| Late promise rejection | Reported as `CONNECTION_VALIDATOR_ASYNC_REJECTED` through `reportError` or the console |
| Capacity advisory | Sent to `onCapacityAdvisory`. Informational, even at zero; it never refuses a connection |
| Advisory callback failure | Goes to the canvas diagnostics as `HANDLE_CAPACITY_ADVISORY_FAILED`; it never limits connections |
| `connectionExists(connection, edges)` | `true` when an edge with the same direction, ends and handles exists. You decide what to do |

### Commit outcomes

| `onCommit` returns | Meaning |
| --- | --- |
| `'committed'` | You applied the change |
| `'proposed'` | You are waiting for a decision |
| `'cancelled'` | Nothing changes |
| `undefined` | The canvas adds the default single edge |

### Touch connections

These apply with `connection.touchBehavior: 'vue-flow'`.

| Rule | Behaviour |
| --- | --- |
| Movement | Follows the first active touch. The gesture ends when the last touch lifts |
| Events | Start carries the `touchstart`, progress the `touchmove`, and the end `touchend` or `touchcancel` |
| Other input | Mouse, pen and default pointer handling are unchanged |
| Cancel | On `touchcancel`, a blocked end event, or a changed handle policy or hit target before release. Vue Flow does not cancel here |
| Release | The validator does not run again at release |
| Your listeners | Touch propagation and default handling stay intact |

### Reconnect options

| Option | Default | Effect |
| --- | --- | --- |
| `edgesReconnectable` | `true` | Whether edges can be reconnected |
| Edge `reconnectable` | inherits | `true`, `false`, `'source'` or `'target'`; wins over the canvas value |
| `reconnectRadius` | `6` | Control radius in flow coordinates, separate from the connection radius |
| `reconnectAnchorMode` | `'legacy'` | `'vue-flow'` places controls one radius outward from the edge end |
| `reconnectPresentation` | `'legacy'` | `'vue-flow'` uses transparent controls, shown only while a `connection` listener exists |

| Rule | Behaviour |
| --- | --- |
| Runtime | `canvas.setReconnectPolicy(options)` changes these. Turning reconnection off cancels a pending reconnect |
| Events | The `connection` event carries connect and reconnect events, unlike Vue Flow's separate hooks |
| Observers | `onCommit` alone is not a listener. Removing the last listener cancels an active reconnect |
| Your controls | A custom handle or control can call `preventDefault()` on its pointer or click event to keep it |

### Connection line

| Rule | Behaviour |
| --- | --- |
| Line types | `straight`, `bezier`, `simplebezier`, `step` and `smoothstep`, drawn from measured handle centres |
| Default | No type keeps the straight line. `null` restores it, or clears a marker |
| Markers | A string is the ID of your own SVG marker. Built-in marker objects get per-canvas definitions |
| `display` style | Reserved for the preview lifecycle |
| Precedence | `line` and `lineRenderer` win over built-in geometry and own their appearance |
| Runtime | `setConnectionLineAppearance` works during and between gestures. Values are checked first |
| Container | `lineContainerStyle` styles the SVG around the preview. `{}` restores its defaults. Your CSS still controls stacking |
| Export | The preview is left out of PNG export |

### Custom line context

| Field | Meaning |
| --- | --- |
| `from`, `to`, `valid` | The two ends and whether the target is valid |
| `fromNode`, `toNode` | Node snapshots at each end |
| `fromHandle`, `toHandle` | Measured handle boxes |
| `fromHandleCenter`, `toHandleCenter` | Handle centres |
| `fromPosition`, `toPosition` | Handle sides |
| `connectionStatus` | `valid`, `invalid` or `null` |
| `lineType`, `lineStyle`, `markerStart`, `markerEnd` | The current appearance |

| Rule | Behaviour |
| --- | --- |
| Target fields | `null` until a target exists or is measured |
| Copies | Plain records are detached and frozen. Your own opaque objects are passed as they are |
| Updates | Appearance changes show in the next progress update |

### Observe a connection in progress

| Method | Gives |
| --- | --- |
| `canvas.getConnectionState()` | The current connection gesture, or `null` |
| `canvas.createConnectionObserver()` | A subscription to it, with the pointer in flow coordinates |
| `canvas.createConnectionGeometryObserver()` | Both nodes and measured handles. `from` and `toFlow` are in flow space; `to` and `pointer` in pane pixels |

Renderer commands can create observers that live as long as the renderer. Unmeasured geometry is `null`.

### Events

| Event | Payload |
| --- | --- |
| `connection` | `{ type, state, nativeEvent?, outcome? }` |
| `type` values | `connectStart`, `reconnectStart`, `connectionProgress`, `connect`, `reconnect`, `connectEnd`, `reconnectEnd`, `clickConnectStart`, `clickConnectEnd` |

Custom handle renderers receive handle permissions and the connection state. See [Custom renderers](renderers.md#custom-handles).

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| A validator returns a promise or a non-boolean | The gesture is refused with a `TypeError` | Validate synchronously |
| A validator's promise rejects later | Error `CONNECTION_VALIDATOR_ASYNC_REJECTED` | Validate synchronously |
| `createEdgeId` returns an empty or existing ID | Throws an error | Return a new, unique ID |
| A controlled viewport defers an auto-pan proposal | Auto-pan pauses until you apply it; rejecting or clamping stops it | Apply the proposal |
| The canvas moves without a scroll or resize event | Observers keep stale positions | Call the observer's `refresh()` |
| `reconnectPresentation: 'vue-flow'` with no `connection` listener | Reconnect controls do not appear | Add a `connection` listener |
| A reconnected edge's new ID already exists | The reconnect is cancelled | Set `connection.reconnectReplaceId: false` |

## Related

- [Selection, dragging and deletion](interaction.md): auto-pan and interaction flags.
- [Editing, history and clipboard](editing.md): plans that add nodes and edges in one change.
- [Custom renderers](renderers.md#custom-handles): draw your own handles.
