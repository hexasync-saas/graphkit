# Graph data and updates

| Reader need | Outcome |
| --- | --- |
| Load, replace, read and save the graph the canvas shows | `setGraph`, `getSnapshot` and the serializer move plain graph data in and out without touching the viewport |
| Keep the graph in your own store | A controlled graph turns every user edit into a proposal that your store accepts with `sync` |
| React to changes | `on('change')`, observers and a framework store notify you of committed changes |

The canvas keeps the committed graph in its **graph state** (`canvas.graphState`). The host owns persistence.

## Read and replace the graph

```ts
import { createWorkflowCanvas, type WorkflowCanvasGraph } from '@beehexa/graphkit';

const graph: WorkflowCanvasGraph = {
  nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }],
  edges: [],
};
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, graph);

const stop = canvas.on('change', next => console.log(`${next.nodes.length} nodes`));
canvas.setGraph({ ...graph, nodes: [...graph.nodes, { id: 'b', label: 'B', position: { x: 280, y: 0 } }] });
const copy = canvas.getSnapshot();
stop();
```

| Method | Behaviour |
| --- | --- |
| `setGraph(graph)` | Replaces the graph. The viewport does not change |
| `getSnapshot()` | Returns a copy. Plain objects, arrays, dates, maps and sets are copied; functions and host objects keep their references |
| `graphState.getNodes()` | A detached node-only snapshot in graph order. It preserves shared and cyclic data with the same host-object rules as `getSnapshot` |
| `on('change', listener)` | Subscribes to graph changes; returns an unsubscribe function |
| `toObject()` | Returns the graph and the viewport |
| `destroy()` | Releases the canvas; idempotent |

A host-supplied graph state may omit `getNodes`. Canvas search then uses `getSnapshot`.

## Validation

| Input | Result |
| --- | --- |
| Invalid identifiers or positions | Throw an error |
| An edge whose endpoint is missing | Stays in the graph and emits a diagnostic. It appears when its endpoints exist |
| A `GraphChange` addition `index` outside `0`…collection length, or not a safe integer | Rejected |

## Control the graph from your store

Set `controlled` to make the host the owner of nodes, edges or both. User gestures then produce **proposals**; nothing changes until the host calls `sync`.

```ts
import { createWorkflowCanvas, type GraphStateSnapshot, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '@beehexa/graphkit';

let stored: GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge> = { nodes: [], edges: [] };
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, stored, {
  controlled: { nodes: true, edges: true },
  onChange: proposed => {
    stored = proposed; // validate, then accept
    return true;
  },
});
canvas.graphState.subscribeProposals(proposal => console.log(proposal.collection, proposal.changes));
// After the store accepts a change:
canvas.graphState.sync(stored);
```

| Graph state option | Effect |
| --- | --- |
| `controlled` | `{ nodes?, edges? }`: the host owns those collections |
| `onChange(proposed)` | Called before a proposed mutation; return `false` to cancel |
| `onBeforeDelete(selection)` | Return `false` to cancel, `true` to accept, or a replacement deletion set; may be async |
| `elementsSelectable` | Whether `resetSelectedElements` may clear selection |
| `dataIdentity: 'source'` | Track source data identity independently of detached snapshots |

| Graph state API | Behaviour |
| --- | --- |
| `subscribeProposals(listener)` | Reports proposed changes |
| `sync(graph, { source? })` | The host commits a graph |
| `subscribeChanges(listener)` | Reports committed changes, including later host syncs |
| `subscribeDeletion(listener)` | Emits ordered pre-removal proposals |
| `deleteElements({ nodes?, edges? })` | Resolves `cancelled`, `proposed`, `partial` or `committed`. Its `nodes` and `edges` hold only elements removed when the call returns |

### Ordering rules

- If `onChange` calls `sync` synchronously before returning, that host commit comes before the deletion proposal notifications. This differs from Vue Flow's order because `onChange` may also veto without emitting deletion events.
- If the host syncs removals and then returns `false`, the deletion result reports the removals present at return.
- A thrown host error still propagates and does not roll back the host sync.

### Indexed additions

- `GraphChange` additions accept an optional zero-based `index`, read at that point in the ordered changeset. Omitted indices append.
- Controlled hosts replaying proposals must honour `index` to keep node and edge order.
- Path-deletion proposals list edges before nodes, so a host replaying the collections separately does not leave dangling edges.
- To get one observable commit, apply the complete graph passed to `request` or `onChange` in one `sync`.
- Ascending indexed additions after removals merge in linear time. General mixed changes use sequential insertion.

## Save and restore

```ts
import { deserializeWorkflowGraph, serializeWorkflowGraph, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '@beehexa/graphkit';

function save(canvas: WorkflowCanvas): string {
  return serializeWorkflowGraph(canvas.getSnapshot(), canvas.getViewport());
}
function restore(canvas: WorkflowCanvas, json: string): void {
  const saved = deserializeWorkflowGraph<WorkflowCanvasNode, WorkflowCanvasEdge>(json);
  canvas.setGraph(saved.graph);
  canvas.setViewport(saved.viewport);
}
```

| Format | When |
| --- | --- |
| Version 1 | Finite graphs |
| Version 2 | Graphs with unbounded node coordinate extents. A `null` extent cell is negative infinity in the lower bound and positive infinity in the upper bound. `null` values in node data are unchanged |

- Readers that only know version 1 cannot read version 2.
- Keep functions, DOM objects and other non-JSON values out of the saved document. Serialization rejects values JSON would silently lose.

## Reset the graph

`resetFlow(request)` gives the host a plan to clear the graph and viewport, then verifies the reported commit. Pass a configuration adapter as the second argument to reset host-owned configuration in the same plan.

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
type Flags = ReturnType<typeof canvas.interaction.get>;
const configuration = {
  get: () => canvas.interaction.get(),
  defaults: (): Flags => ({ nodesDraggable: true, nodesConnectable: true, elementsSelectable: true }),
  clone: (value: Flags) => ({ ...value }),
  equals: (a: Flags, b: Flags) =>
    a.nodesDraggable === b.nodesDraggable && a.nodesConnectable === b.nodesConnectable && a.elementsSelectable === b.elementsSelectable,
};
canvas.resetFlow(plan => {
  canvas.setGraph(plan.after);
  canvas.setViewport(plan.after.viewport);
  canvas.interaction.setFlags(plan.configuration.after);
  return 'committed';
}, configuration);
```

| Outcome | Meaning |
| --- | --- |
| `committed` | The host applied every value synchronously before returning |
| `proposed`, `cancelled` | Graph, viewport and configuration are unchanged; a later reset can be requested again |

- The adapter defines which configuration and defaults belong to the host.
- Verification detects incomplete changes. It does not roll them back or make sequential notifications atomic.
- If a configuration change modifies viewport constraints, make sure the planned viewport is valid under the new constraints.

## Observe committed data

| API | Use |
| --- | --- |
| `observeWorkflowNodesData(state, ids)`, `observeWorkflowEdgesData(state, ids)` | Follow committed `data` for one or more IDs. Change IDs with `setIds`; call `destroy` on unmount. Equivalent data is compared structurally |
| `observeWorkflowNodeConnections` | Watch committed connections of a node with an optional handle filter. Observers share a graph-level index; each can change its filter or be disposed alone |
| `observeWorkflowNodesInitialized` | Follow measurement readiness. With `includeHiddenNodes`, hidden nodes need real dimensions and resolved handles; unmounted nodes are not assumed measured |
| `createWorkflowFrameworkStore(state)` | `subscribe`, `getSnapshot` and `getServerSnapshot` return a stable numeric revision; `getGraph()` returns the detached graph |

Results are detached according to the snapshot rules above.

### Framework store

```ts
import { createWorkflowFrameworkStore, type WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const store = createWorkflowFrameworkStore(canvas.graphState);
const unsubscribe = store.subscribe(() => console.log(store.getSnapshot(), store.getGraph().nodes.length));
// React: useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot), then read store.getGraph().
unsubscribe();
store.dispose();
```

- Build the server and the client from the same serialized graph. If their initial revision tokens differ, pass the server token as `serverRevision` when creating the client store.
- Dispose the store on host teardown.
- A host-supplied graph state without `getRevision()` is rejected.
- The Vue and React `useGraphkit` helpers wrap this store.

## Derived data

`createWorkflowComputing` computes and publishes derived values from the graph.

| Rule | Detail |
| --- | --- |
| Dependency decisions | Must be synchronous booleans; `undefined` keeps legacy inclusion |
| Invalid decision results | Fail the run before computation or publication. A later rejection from an invalid async decision is reported through `onError` as `COMPUTING_DEPENDENCY_ASYNC_REJECTED`; the engine stays alive |
| Publication | Synchronous. The host labels its state writes with the supplied source token |
| `publish` returns a promise or thenable | A contract error; the run returns `failed`. Started side effects cannot be cancelled or rolled back |
| Later rejection of that promise | Reported through `onError` while the instance is alive; consumed after destruction |
| Promise subclasses | May run their `Symbol.species` getter before the error is reported. If that getter throws and prevents handler registration, the registration error is reported but the host promise can still reject unhandled |
| Cancellation | `refresh()` settles `cancelled` without waiting for a compute callback that ignores its signal. Late compute failures reach `onError` while the instance is alive |

Hosts with asynchronous writes own their stale-write checks and failure reporting.

## Query nodes and geometry

| API | Returns |
| --- | --- |
| `getSelectedNodes()`, `getSelectedEdges()` | Selected records |
| `getVisibleNodes()`, `getVisibleEdges()` | Committed records visible through hierarchy expansion and `hidden`, independent of viewport culling |
| `getConnectedEdges`, `getIncomers`, `getOutgoers`, `getNodeConnections` | Relationships over the full committed graph, including hidden and dangling records |
| `getInternalNode(id)` | A copy of the node from the latest canvas-reconciled graph, its absolute position, measured dimensions and resolved handle bounds |
| `getNodeBounds(id)`, `getNodeAbsoluteBounds(id)`, `getNodesBounds(items)` | Flow-space rectangles |
| `getNodesInside(pane, options)` | Nodes inside a pane rectangle |
| `getIntersectingNodes(input, partially, mode)`, `isNodeIntersecting(input, area, partially, mode)` | Intersection queries |

### Internal node rules

- During a reentrant graph update, `getInternalNode` keeps the node and measured geometry from the same reconciled view until the canvas processes that update.
- Handle bounds use graph coordinates. `handleBounds` is absent while resolution is incomplete.

### Intersection modes

| Mode | Semantics |
| --- | --- |
| `'geometric'` (default) | Actual containment |
| `'vue-flow'` | Vue Flow's rounded overlap-area comparison. It can count fractional overlaps as full intersections, can match a zero-area rectangle outside a node, and keeps zero-area nodes |

- Canvas `getNodesInside(pane, { mode: 'vue-flow' })` opts in for that query. Visibility, selectability and measured-handle rules still apply.
- The standalone `getNodesInside` accepts the same `mode`. The canvas-bound query otherwise keeps geometric behaviour.
- Routing, rendering and hit testing never use the query mode. Choose `'vue-flow'` only when you need those semantics.

### Standalone helpers

`getNodesInside`, `getViewportForBounds` and `planWorkflowNodeNavigation` work without a mounted canvas. See [API reference](api-reference.md#standalone-utilities) for more.
