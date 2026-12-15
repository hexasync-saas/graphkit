# Graph data and updates

Load, read, save and observe the graph that the canvas shows, or keep the graph in your own store.

| Item | Detail |
| --- | --- |
| Use it when | You load or save a graph, keep it in your own store, or react to changes |
| Entry point | `canvas.setGraph(graph)`, `canvas.getSnapshot()` and `canvas.graphState` |
| Without a live canvas | `createGraphState`, `serializeWorkflowGraph` and `deserializeWorkflowGraph` |
| Bounded context | [Graph model](concepts.md#bounded-contexts) |
| FSD layer | entities |
| Related | [Groups and frames](groups.md), [Editing](editing.md), [API reference](api-reference.md#graph-model) |

The canvas keeps the committed [graph snapshot](concepts.md#glossary) in its graph state, `canvas.graphState`. Your app owns persistence.

## Guides

### Replace the graph and read it back

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Subscribe to committed changes. The call returns an unsubscribe function.

   ```ts
   // main.ts
   const stop = canvas.on('change', (next) => {
     console.log(`${next.nodes.length} nodes`);
   });
   ```

2. Replace the graph with `setGraph`. The viewport does not move.

   ```ts
   // main.ts
   canvas.setGraph({
     ...graph,
     nodes: [
       ...graph.nodes,
       { id: 'review', label: 'Review', position: { x: 280, y: 0 } },
     ],
   });
   ```

3. Read a detached copy of the committed graph.

   ```ts
   // main.ts
   const copy = canvas.getSnapshot();
   console.log(copy.nodes.map((node) => node.id));
   ```

4. Stop listening when you no longer need the events.

   ```ts
   // main.ts
   stop();
   ```

**Result:** the canvas shows the new node, your listener logs the new count, and `copy` holds the graph you can change freely.

### Control the graph from your store

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md). This guide creates the canvas with extra options.

1. Keep the graph in a store variable.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     type GraphStateSnapshot,
     type WorkflowCanvasEdge,
     type WorkflowCanvasNode,
   } from '@beehexa/graphkit';

   type Graph = GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
   let stored: Graph = { nodes: [...graph.nodes], edges: [...graph.edges] };
   ```

2. Write the function that checks a proposed graph, saves it and commits it to the canvas with `sync`. Return `false` to reject it.

   ```ts
   // main.ts
   function accept(proposed: Graph): boolean {
     if (proposed.nodes.length > 200) return false;
     stored = proposed;
     canvas.graphState.sync(stored);
     return true;
   }
   ```

3. Create the canvas with `controlled` and pass `accept` as `onChange`.

   ```ts
   // main.ts
   const canvas = createWorkflowCanvas(host, stored, {
     controlled: { nodes: true, edges: true },
     onChange: accept,
   });
   ```

4. Optional: log each proposal to see what the user changed.

   ```ts
   // main.ts
   canvas.graphState.subscribeProposals((proposal) => {
     console.log(proposal.collection, proposal.changes);
   });
   ```

**Result:** every user edit reaches `accept` first. The canvas changes only after `sync`, and a rejected edit leaves it unchanged.

### Save and restore a graph

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Serialize the graph and the viewport into one JSON string, and store it.

   ```ts
   // save.ts
   import { serializeWorkflowGraph } from '@beehexa/graphkit';

   const json = serializeWorkflowGraph(
     canvas.getSnapshot(),
     canvas.getViewport(),
   );
   localStorage.setItem('graph', json);
   ```

2. Read the string back and parse it. Parsing validates the document and does not touch the canvas.

   ```ts
   // restore.ts
   import {
     deserializeWorkflowGraph,
     type WorkflowCanvasEdge,
     type WorkflowCanvasNode,
   } from '@beehexa/graphkit';

   const text = localStorage.getItem('graph') ?? '';
   const saved = deserializeWorkflowGraph<
     WorkflowCanvasNode,
     WorkflowCanvasEdge
   >(text);
   ```

3. Apply the graph and the viewport.

   ```ts
   // restore.ts
   canvas.setGraph(saved.graph);
   canvas.setViewport(saved.viewport);
   ```

**Result:** the canvas shows the saved graph at the saved pan and zoom.

### Reset the graph to empty

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Optional: describe the configuration that the reset also restores. Here it is the three interaction flags.

   ```ts
   // reset.ts
   type Flags = ReturnType<typeof canvas.interaction.get>;

   const flags = {
     get: (): Flags => canvas.interaction.get(),
     defaults: (): Flags => ({
       nodesDraggable: true,
       nodesConnectable: true,
       elementsSelectable: true,
     }),
     clone: (value: Flags): Flags => ({ ...value }),
     equals: (a: Flags, b: Flags) =>
       a.nodesDraggable === b.nodesDraggable &&
       a.nodesConnectable === b.nodesConnectable &&
       a.elementsSelectable === b.elementsSelectable,
   };
   ```

2. Call `resetFlow`, apply every value of the plan, and return `'committed'`.

   ```ts
   // reset.ts
   const outcome = canvas.resetFlow((plan) => {
     canvas.setGraph(plan.after);
     canvas.setViewport(plan.after.viewport);
     canvas.interaction.setFlags(plan.configuration.after);
     return 'committed';
   }, flags);
   ```

**Result:** the canvas is empty at the default viewport, and `outcome` is `'committed'`. The canvas throws if a planned value was not applied.

### Follow the data of one node

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Create an observer for the node IDs you need.

   ```ts
   // inspector.ts
   import { observeWorkflowNodesData } from '@beehexa/graphkit';

   const observer = observeWorkflowNodesData(canvas.graphState, 'review');
   ```

2. Subscribe to changes of the committed `data`.

   ```ts
   // inspector.ts
   observer.subscribe((value) => console.log(value));
   ```

3. Change the followed IDs when the user picks another node.

   ```ts
   // inspector.ts
   observer.setIds(['review', 'approve']);
   ```

4. Destroy the observer when the view unmounts.

   ```ts
   // inspector.ts
   observer.destroy();
   ```

**Result:** your listener runs only when the `data` of a followed node really changes.

### Connect the graph to a framework store

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md). The Vue and React `useGraphkit` helpers already wrap this store.

1. Create a framework store from the graph state.

   ```ts
   // graph-store.ts
   import { createWorkflowFrameworkStore } from '@beehexa/graphkit';

   export const store = createWorkflowFrameworkStore(canvas.graphState);
   ```

2. Read the revision with `useSyncExternalStore`, then read the graph.

   ```tsx
   // NodeCount.tsx
   import { useSyncExternalStore } from 'react';
   import { store } from './graph-store';

   export function NodeCount() {
     useSyncExternalStore(
       store.subscribe,
       store.getSnapshot,
       store.getServerSnapshot,
     );
     return <span>{store.getGraph().nodes.length} nodes</span>;
   }
   ```

3. Dispose the store when your app tears down the canvas.

   ```ts
   // graph-store.ts
   export const disposeStore = () => store.dispose();
   ```

**Result:** the component renders again after each committed change, and not between commits.

### Compute values that flow along edges

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Create the computing engine. `compute` returns each node's outputs by source handle; `null` is the default handle.

   ```ts
   // totals.ts
   import {
     createWorkflowComputing,
     type WorkflowCanvasEdge,
     type WorkflowCanvasNode,
   } from '@beehexa/graphkit';

   const totals = createWorkflowComputing<
     WorkflowCanvasNode,
     WorkflowCanvasEdge,
     number
   >({
     state: canvas.graphState,
     compute: (node, inputs) =>
       new Map([[null, inputs.reduce((sum, item) => sum + item.value, 1)]]),
     publish: (results, snapshot, source) => {
       const nodes = snapshot.nodes.map((node) => ({
         ...node,
         data: { ...Object(node.data), total: results.get(node.id)?.get(null) },
       }));
       canvas.graphState.sync({ ...snapshot, nodes }, { source });
     },
     onError: (error) => console.error(error),
   });
   ```

2. Run the first computation. Later graph changes start a new run on their own.

   ```ts
   // totals.ts
   const outcome = await totals.refresh();
   ```

3. Destroy the engine when you no longer need it.

   ```ts
   // totals.ts
   totals.destroy();
   ```

**Result:** each node's `data.total` holds its computed value, and `outcome` is `published`, `cancelled` or `failed`.

### Find the neighbours of a node

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Read the nodes with an edge into and out of the node.

   ```ts
   // neighbours.ts
   const upstream = canvas.getIncomers({ id: 'review' });
   const downstream = canvas.getOutgoers({ id: 'review' });
   ```

2. Read the edges attached to the node.

   ```ts
   // neighbours.ts
   const edges = canvas.getConnectedEdges([{ id: 'review' }]);
   console.log(upstream.length, downstream.length, edges.length);
   ```

**Result:** you have the related nodes and edges over the full committed graph, hidden and dangling records included.

## How it works

```mermaid
sequenceDiagram
  participant User as User
  participant State as Canvas graph state
  participant Host as Your store
  participant Screen as Canvas scene
  User->>State: Edit by drag, connect or delete
  State->>Host: onChange with the proposed graph
  Host->>State: sync the accepted graph
  State->>Screen: Render the committed graph
  State->>Host: change event and subscribeChanges
```

Every edit becomes a proposal first. When a collection is uncontrolled, the canvas commits the proposal itself; when it is controlled, nothing changes until your app calls `sync`.

The canvas hands out detached copies. Plain objects, arrays, dates, maps and sets are copied, so changing a copy never changes the canvas. Functions and host objects keep their references.

## Reference

### Canvas methods

| Method | Returns | Description |
| --- | --- | --- |
| `setGraph(graph)` | `void` | Replaces the graph. The viewport does not change |
| `getSnapshot()` | `WorkflowCanvasGraph` | A detached copy of the committed graph |
| `toObject()` | `{ nodes, edges, viewport }` | The graph and the viewport |
| `resetFlow(request, configuration?)` | `'committed'`, `'proposed'` or `'cancelled'` | Plans an empty graph at the default viewport and verifies your commit |
| `on('change', listener)` | Unsubscribe function | Receives each committed graph |
| `destroy()` | `void` | Releases the canvas. Calling it again does nothing |

### Graph state options

These are fields of the canvas options.

| Option | Type | Description |
| --- | --- | --- |
| `controlled` | `{ nodes?, edges? }` | Your app owns those collections; edits become proposals |
| `onChange` | `(proposed) => void \| boolean` | Runs before a proposed change. Return `false` to cancel it |
| `onBeforeDelete` | `(selection) => boolean \| selection` | Return `false` to cancel, `true` to accept, or a replacement deletion set. May be async |
| `elementsSelectable` | `boolean` | Whether `resetSelectedElements` may clear the selection |
| `dataIdentity` | `'source'` | Tracks source data identity apart from detached snapshots |
| `defaultEdgeDeletable` | `() => boolean \| undefined` | Fallback for edges without `deletable`; an edge's own value wins |

### Graph state API

| Member | Returns | Description |
| --- | --- | --- |
| `sync(graph, { source? })` | `void` | Your app commits a graph without a proposal |
| `subscribeProposals(listener)` | Unsubscribe function | Reports proposed changes by collection |
| `subscribeChanges(listener)` | Unsubscribe function | Reports committed changes in order, including later syncs |
| `subscribeDeletion(listener)` | Unsubscribe function | Ordered pre-removal proposals: `edges`, `nodes`, then `delete` |
| `deleteElements({ nodes?, edges? })` | Promise of a deletion result | Status `cancelled`, `proposed`, `partial` or `committed` |
| `getNodes()` | Node array | Detached nodes in graph order. Optional on a graph state you supply |
| `getRevision()` | `number` | Committed-state token. Optional on a graph state you supply |

A deletion result's `nodes` and `edges` hold only the elements removed when the call returns. Its `proposed` field holds the validated proposal.

### Graph changes

A `GraphChange` is one of `add`, `remove`, `replace`, `update`, `select`, `position` or `dimensions`. Changes apply in array order.

| Field of `add` | Type | Description |
| --- | --- | --- |
| `item` | Node or edge | The record to add |
| `index` | `number` | Optional zero-based position, read at that point in the changeset. Omitted appends |

### Save format

| Version | Used for |
| --- | --- |
| 1 | Graphs with finite node coordinate extents |
| 2 | Graphs with unbounded extents. A `null` extent cell is negative infinity in the lower bound and positive infinity in the upper bound |

`serializeWorkflowGraph(graph, viewport)` returns the JSON string. `deserializeWorkflowGraph(text)` returns `{ version, graph, viewport }`.

### Reset

| Part | Description |
| --- | --- |
| `plan.before`, `plan.after` | The graph and viewport before and after the reset |
| `plan.configuration` | `before` and `after` values from your adapter, when you pass one |
| Adapter `get`, `defaults`, `clone`, `equals` | Define the configuration and defaults your app owns |
| Outcome `committed` | You applied every value synchronously before returning |
| Outcome `proposed` or `cancelled` | Graph, viewport and configuration are unchanged; you can request a reset again |

### Observers

| Function | Description |
| --- | --- |
| `observeWorkflowNodesData(state, ids, options?)` | Follows committed `data` of nodes. `get`, `setIds`, `subscribe`, `destroy` |
| `observeWorkflowEdgesData(state, ids, options?)` | The same for edges |
| `observeWorkflowNodeConnections(state, filter, options?)` | Follows a node's committed connections. `setFilter`, `onConnect` and `onDisconnect` |
| `observeWorkflowNodesInitialized(canvas.lifecycle, options?)` | Follows measurement readiness. `includeHiddenNodes` also waits for hidden nodes |
| `createWorkflowFrameworkStore(state, { serverRevision? })` | `subscribe`, `getSnapshot`, `getServerSnapshot`, `getGraph` and `dispose` |
| `createWorkflowComputing(options)` | `refresh()` returns `published`, `cancelled` or `failed`; `destroy()` stops it |

The data observers compare values structurally. Set `equality: 'source'` to compare by source identity; it needs `dataIdentity: 'source'`.

### Queries

| Method | Returns |
| --- | --- |
| `getSelectedNodes()`, `getSelectedEdges()` | Selected records |
| `getVisibleNodes()`, `getVisibleEdges()` | Records visible through group expansion and `hidden`, whatever the viewport shows |
| `getConnectedEdges(nodes)`, `getIncomers(node)`, `getOutgoers(node)` | Relationships over the full committed graph |
| `getNodeConnections(filter)` | Connections of a node, filtered by handle type and ID |
| `getInternalNode(id)` | The node, its absolute position, measured size and handle bounds |
| `getNodeBounds(id)`, `getNodeAbsoluteBounds(id)` | A node's flow-space rectangle |
| `getNodesBounds(items)` | The rectangle around several nodes |
| `getNodesInside(pane, options?)` | Nodes inside a pane rectangle; `partially`, `excludeNonSelectable` and `mode` |
| `getIntersectingNodes(input, partially?, mode?)` | Nodes that intersect a node or rectangle |
| `isNodeIntersecting(input, area, partially?, mode?)` | Whether a node or rectangle intersects an area |

Standalone `getNodesInside`, `getViewportForBounds` and `planWorkflowNodeNavigation` work without a canvas; see the [API reference](api-reference.md#graph-model).

### Intersection modes

| Mode | Meaning |
| --- | --- |
| `'geometric'` (default) | Actual containment |
| `'vue-flow'` | Vue Flow's rounded overlap-area comparison |

## Limits and errors

### Graph input

| Condition | Result | What to do |
| --- | --- | --- |
| An identifier or position is invalid | Throws | Fix the record before you pass it |
| An edge names a missing endpoint | Stays in the graph and emits a diagnostic | It appears once both endpoints exist |
| An `add` change has an `index` outside 0 to the collection length, or not a safe integer | Rejected | Pass a valid index or omit it |
| Your graph state has no `getNodes` | Canvas search uses `getSnapshot` | Nothing |

### Controlled graphs

| Condition | Result | What to do |
| --- | --- | --- |
| `onChange` calls `sync` before it returns | That commit comes before the deletion notifications | Nothing; this differs from Vue Flow because `onChange` can veto |
| Your app syncs removals, then returns `false` | The deletion result reports the removals present at return | Read the result, not your intent |
| `onChange` throws after a sync | The error propagates; the sync is not rolled back | Validate before you sync |
| You replay proposals into your store | Additions carry `index` | Honour `index` to keep node and edge order |
| A path deletion is proposed | Edges are listed before nodes | Replay in order so no edge dangles |
| You want one observable commit | Several syncs produce several commits | Apply the complete proposed graph in one `sync` |
| Ascending indexed additions follow removals | Merged in linear time | Nothing; mixed changes insert one by one |

### Save and reset

| Condition | Result | What to do |
| --- | --- | --- |
| A version 1 reader gets a version 2 document | It cannot read it | Upgrade the reader |
| The graph holds functions, DOM objects or other non-JSON values | Serialization rejects them | Keep such values out of saved data |
| `null` values in node `data` | Saved and restored unchanged | Nothing |
| You return `committed` but skipped a value | Throws; nothing is rolled back | Apply every value of `plan.after` |
| You return `proposed` or `cancelled` but changed a value | Throws; nothing is rolled back | Change nothing, or return `committed` |
| `resetFlow` is called during another reset | Throws | Wait for the first reset to return |
| A configuration change alters viewport limits | The planned viewport can become invalid | Check the planned viewport under the new limits |

### Observers and stores

| Condition | Result | What to do |
| --- | --- | --- |
| Server and client start from different revisions | Hydration mismatch | Build both from the same saved graph, or pass `serverRevision` |
| Your graph state has no `getRevision()` | The framework store rejects it | Implement `getRevision` |
| Many connection observers on one graph | They share one index | Change a filter or dispose each one alone |
| `includeHiddenNodes` is set | Hidden nodes need real sizes and resolved handles | Unmounted nodes are never assumed measured |

### Derived data

| Condition | Result | What to do |
| --- | --- | --- |
| `dependency` returns a non-boolean | The run fails before compute or publish | Return `true` or `false`; `undefined` keeps the edge |
| A later rejection from an async `dependency` | `onError` gets `COMPUTING_DEPENDENCY_ASYNC_REJECTED`; the engine stays alive | Make `dependency` synchronous |
| `publish` returns a promise | The run returns `failed`; started work is not rolled back | Publish synchronously |
| That promise rejects later | Reported to `onError` while alive; consumed after destroy | Nothing |
| A promise subclass has a throwing `Symbol.species` getter | The host promise can still reject unhandled | Return nothing from `publish` |
| `refresh()` is cancelled | Settles `cancelled` without waiting for compute | Honour the `signal` in `compute` |
| Your writes are asynchronous | The engine cannot detect stale writes | Check staleness and report failures yourself |

### Queries

| Condition | Result | What to do |
| --- | --- | --- |
| A graph update runs inside another update | `getInternalNode` keeps the last reconciled node and size | Read again after the update |
| Handle bounds are still resolving | `handleBounds` is absent | Wait for `nodesInitialized` |
| `mode: 'vue-flow'` | Can count fractional overlaps as full, match a zero-area rectangle outside a node, and keep zero-area nodes | Use it only for Vue Flow parity |
| Any query mode | Routing, rendering and hit testing ignore it | Nothing |

## Related

- [Groups and frames](groups.md): parent and child nodes.
- [Editing](editing.md): undo, redo, clipboard and edit plans.
- [Selection, dragging and deletion](interaction.md): the gestures that produce proposals.
- [API reference](api-reference.md#graph-model): every Graph model method, event and export.
