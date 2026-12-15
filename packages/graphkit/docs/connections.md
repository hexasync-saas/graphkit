# Connections and handles

| Reader need | Outcome |
| --- | --- |
| Let users draw a new edge | Dragging from a handle (or clicking two handles) proposes a connection |
| Accept only valid connections | Handle and canvas validators decide; the host can commit several edges as one change |
| Let users move an edge end | Reconnect controls on edge endpoints propose a reconnection |
| Style the line while connecting | Built-in preview line types, markers and classes, or a custom line renderer |

A **handle** (`WorkflowCanvasHandle`) is a connection point on a node side. It has a `kind` (`source` or `target`), a `side` and an optional `id`.

```mermaid
sequenceDiagram
  participant U as User
  participant C as Canvas
  participant V as Validators
  participant H as Host
  U->>C: Drag from a source handle
  C->>V: Check the hovered target handle
  V-->>C: true or false
  U->>C: Release on a valid target
  C->>H: connection.onCommit(connection)
  H-->>C: committed, proposed, cancelled, or undefined for the default edge
  C-->>U: Edge drawn when committed
```

## Connect two nodes

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, {
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, sourcePosition: 'right' },
    { id: 'b', label: 'B', position: { x: 320, y: 0 }, targetPosition: 'left', connectOnBody: true },
  ],
  edges: [],
}, {
  connection: {
    validate: connection => connection.source !== connection.target,
    createEdgeId: connection => `${connection.source}-${connection.target}`,
  },
});
canvas.on('connection', event => console.log(event.type));
```

## Handles

| Node field | Effect |
| --- | --- |
| `handles` | Explicit handle list; takes precedence, including an empty array |
| `sourcePosition`, `targetPosition` | On built-in `default`, `input` and `output` nodes, add the default handle on that side |
| `connectable` | Per-node connect permission |
| `connectOnBody` | Let a connection end on the node body (see below) |

| Handle field | Effect |
| --- | --- |
| `id`, `kind`, `side` | Identity, `source` or `target`, and side |
| `connectable`, `canStart`, `canEnd` | Per-handle permissions |
| `validate(connection)` | Handle validator (see [Validation](#validation)) |
| `capacityAdvisory` | `'single'` or a number; informational only |

### Default handles

- Input nodes expose a source handle, output nodes a target handle, and default nodes can expose both.
- Existing graphs without `sourcePosition` or `targetPosition` keep their existing handles.
- `defaultHandles: 'vue-flow'` creates the default handles for built-in nodes even when positions are omitted: default nodes get source bottom and target top, input nodes source bottom, output nodes target top.
- A registered custom renderer owns its handles. Explicit `handles` stay authoritative.

### Connect on the node body

- Set `connectOnBody: true` on a node and give it a compatible handle. The canvas picks its first enabled compatible handle.
- Validation and controlled-state rules still apply.
- Handles also give a keyboard-accessible way to connect.

## Connection options

| `connection` option | Default | Effect |
| --- | --- | --- |
| `mode` | `'strict'` | `'strict'` or `'loose'` handle matching |
| `radius` | 20 | Target proximity, in screen pixels |
| `radiusUnits` | `'screen'` | `'flow'` measures the radius in flow coordinates, as Vue Flow does; the committed viewport zoom converts it. Direct handle hits are unchanged |
| `dragThreshold` | 1 | Pixels before a drag connection starts |
| `connectOnClick` | `true` | Click one handle, then another |
| `autoPan`, `autoPanSpeed`, `autoPanAcceleration` | `true`, 8, `'legacy'` | Auto-pan near the edge (see [Auto-pan](interaction.md#auto-pan)) |
| `touchBehavior` | `'legacy'` | `'vue-flow'`: document-level touch lifecycle (see below) |
| `validate(connection)` | none | Canvas-wide validator |
| `onCapacityAdvisory(advisory)` | none | Receives handle capacity advisories |
| `createEdgeId(connection)` | built-in | ID for the default new edge |
| `onCommit(connection, reconnect?)` | none | Host-owned commit (see below) |
| `lineType`, `lineClass`, `lineStyle`, `lineMarkerStart`, `lineMarkerEnd`, `lineContainerStyle` | legacy straight line | Preview line appearance |
| `line(context)`, `lineRenderer(container, context)` | none | Custom preview line |

- When a controlled host defers a viewport proposal, connection auto-pan pauses until the host applies the matching viewport (and proposal ID when supplied). Rejection or clamping stops the loop.

## Validation

| Gesture | Validator used |
| --- | --- |
| Pointer connection | The starting handle's `validate`, else `connection.validate` |
| Click connection | The ending handle's `validate`, else `connection.validate` |

- Validators must return a synchronous boolean. `undefined` is accepted for legacy JavaScript callers.
- Any other value, including a promise, rejects the gesture with a `TypeError`. A later promise rejection is reported as `CONNECTION_VALIDATOR_ASYNC_REJECTED` through `reportError` or the console.
- A handle's `capacityAdvisory` is reported through `connection.onCapacityAdvisory`. It is informational, even at zero, and never rejects a connection. A failure in that callback goes to the canvas diagnostic handler and does not become a connection limit.
- `connectionExists` reports whether directed endpoints and handles match an existing edge. The host owns the decision to add or keep connections.

## Host-owned commit

`connection.onCommit` lets the host apply several connections as one change without first creating an extra edge.

| Return | Meaning |
| --- | --- |
| `committed` | The host applied the change |
| `proposed` | The host is waiting for a decision |
| `cancelled` | Nothing changes |
| `undefined` | Use the default single-edge behaviour |

## Touch connections

`connection.touchBehavior: 'vue-flow'` uses a document-level lifecycle for touch:

- Movement follows the first active touch. The gesture ends when the last touch is released.
- Start carries the original `touchstart`, progress carries `touchmove`, and terminal events carry `touchend` or `touchcancel`.
- Mouse, pen and the default pointer behaviour are unchanged.
- Unlike Vue Flow, this mode cancels on `touchcancel`, on a terminal event blocked by the host, or if the validated handle policy or hit target changes before release. It does not rerun the validator at release.
- Host touch propagation and default handling stay intact.

## Reconnect an edge

| Option | Default | Effect |
| --- | --- | --- |
| `edgesReconnectable` | `true` | Default reconnect capability |
| Edge `reconnectable` | inherits | `true`, `false`, `'source'` or `'target'`; takes precedence |
| `reconnectRadius` | 6 | Control radius in flow coordinates, independent of connection proximity |
| `reconnectAnchorMode` | `'legacy'` | `'vue-flow'` places controls one radius outward from the routed endpoint on its side |
| `reconnectPresentation` | `'legacy'` | `'vue-flow'` uses transparent controls that appear only while at least one `canvas.on('connection', …)` observer is registered |

- `canvas.setReconnectPolicy` updates these at runtime. Disabling a pending reconnect cancels it.
- The `connection` event carries both connection and reconnect events, unlike Vue Flow's separate hooks. An `onCommit` callback alone is not an observer.
- Removing the last observer cancels an active reconnect.
- Custom handles and reconnect controls can call `preventDefault()` on their pointer or click event to keep that interaction; the canvas leaves a cancelled event to the host.

For dropping a reconnected end on empty space, see [Editing](editing.md#reconnect-and-ghost-cleanup).

## Connection line

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
canvas.setConnectionLineAppearance({
  lineType: 'smoothstep',
  lineStyle: { 'stroke-dasharray': '4 4' },
  lineMarkerEnd: { type: 'arrowclosed' },
});
```

| Rule | Detail |
| --- | --- |
| Line types | The five built-in types (`straight`, `bezier`, `simplebezier`, `step`, `smoothstep`) use source-compatible geometry and measured handle centres. An omitted type keeps the straight line; pass `null` to restore it or to clear a marker |
| Markers | Strings refer to host-owned SVG IDs. Built-in marker descriptors get per-canvas definitions. Markers stay available to both preview modes |
| `display` style | Reserved for the preview lifecycle |
| Precedence | Custom `line` and `lineRenderer` win over built-in geometry; custom renderers own their appearance |
| Runtime | `setConnectionLineAppearance` updates the line during or between gestures. Values are validated first |
| Container | `lineContainerStyle` styles the SVG that holds the built-in or custom preview, separately from graph edges. Pass `{}` to restore its defaults. Host CSS still controls stacking and clipping |
| Export | The preview wrapper is excluded from PNG export |

### Custom line context

| Field | Meaning |
| --- | --- |
| `from`, `to`, `valid` | Endpoints and validity |
| `fromNode`, `toNode` | Endpoint node snapshots |
| `fromHandle`, `toHandle` | Measured handle boxes |
| `fromHandleCenter`, `toHandleCenter` | Handle centres |
| `fromPosition`, `toPosition` | Handle sides |
| `connectionStatus` | `valid`, `invalid` or `null` |
| `lineType`, `lineStyle`, `markerStart`, `markerEnd` | Current appearance |

- Target fields are `null` until a target exists or is measured.
- Plain records are detached and frozen. Supported collections are detached; opaque host objects stay host-owned.
- Appearance changes show in the next progress update.

## Observe a connection in progress

| API | Gives |
| --- | --- |
| `canvas.getConnectionState()` | The current connection session |
| `canvas.createConnectionObserver()` | A subscription to it, including pointer position in flow coordinates |
| `canvas.createConnectionGeometryObserver()` | Source and target nodes and measured handles. `from` and `toFlow` are in graph space; `to` and `pointer` in pane pixels; unmeasured geometry is `null` |

- Renderer commands can create observers whose lifetime follows the renderer.
- If surrounding layout moves the canvas without a scroll or resize event, call the observer's `refresh()`.

## Events

| Event | Payload |
| --- | --- |
| `connection` | `{ type, state, nativeEvent? }`. `type` is `connectStart`, `reconnectStart`, `connectionProgress`, `connect`, `reconnect`, `connectEnd`, `reconnectEnd`, `clickConnectStart` or `clickConnectEnd` |

Custom handle renderers receive handle permissions and connection state; see [Custom renderers](renderers.md#custom-handles).
