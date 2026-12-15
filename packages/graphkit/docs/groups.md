# Groups and frames

Let users fold related nodes into a group that collapses, and move nodes in and out of it while they keep their place on screen.

| Item | Detail |
| --- | --- |
| Use it when | Nodes belong together and users want to hide or show them as one box |
| Entry point | A node with `group: { expanded }`, children with `parentId`, and the `groupToggle` event |
| Without a live canvas | `createWorkflowGroup`, `reparentWorkflowNodes`, `planWorkflowUngroup` and `createWorkflowNestedQueries` |
| Bounded context | [Graph model](concepts.md#bounded-contexts) |
| FSD layer | entities |
| Related | [Graph data](graph-data.md), [Layout](layout.md#lay-out-a-group-the-user-expanded), [Editing](editing.md) |

A [group](concepts.md#glossary) is a node with `group: { expanded }`. Its children set `parentId` to the group's ID and move with it. The canvas draws the group as a frame: a box with a header and a chevron toggle.

## Guides

### Show nodes inside a collapsible group

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Add a group node. Give it a size that holds its children.

   ```ts
   // main.ts
   const group = {
     id: 'retry',
     label: 'Retry flow',
     position: { x: 0, y: 0 },
     width: 240,
     height: 200,
     group: { expanded: true },
   };
   ```

2. Add a child. Its `position` is relative to the group.

   ```ts
   // main.ts
   const child = {
     id: 'read',
     label: 'Read',
     parentId: 'retry',
     position: { x: 16, y: 88 },
     width: 140,
     height: 56,
   };
   ```

3. Show both nodes. List the group before its children.

   ```ts
   // main.ts
   canvas.setGraph({ nodes: [group, child], edges: [] });
   ```

**Result:** the canvas draws a frame titled "Retry flow" with "Read" inside it and a chevron in the header.

### Expand and collapse a group

**Before you start:** you have a `canvas` with a group from the guide above.

The canvas never toggles a group by itself. A click on the chevron, or the keyboard toggle action, emits `groupToggle`, and your app applies the change.

1. Listen for toggle requests.

   ```ts
   // groups.ts
   canvas.on('groupToggle', ({ id, expanded, requestId }) => {
     applyToggle(id, expanded, requestId);
   });
   ```

2. Build the next graph with the new `expanded` value, and apply it for that request.

   ```ts
   // groups.ts
   function applyToggle(id: string, expanded: boolean, requestId: number) {
     const before = canvas.getSnapshot();
     const nodes = before.nodes.map((node) =>
       node.id === id && node.group
         ? { ...node, group: { ...node.group, expanded } }
         : node,
     );
     const applied = canvas.applyGroupLayout(requestId, { ...before, nodes });
     if (!applied) console.warn('The graph changed; the toggle was skipped.');
   }
   ```

**Result:** the group collapses or expands, and its header stays at the same place on screen.

### Toggle a group from your own button

**Before you start:** you have a `canvas` that handles `groupToggle` as in the guide above.

1. Request the toggle. The call emits `groupToggle` and returns the request ID.

   ```ts
   // toolbar.ts
   const requestId = canvas.requestGroupToggle('retry');
   ```

2. Check whether the node can toggle. `undefined` means it is not a group or has `collapsible: false`.

   ```ts
   // toolbar.ts
   if (requestId === undefined) console.warn('This node cannot collapse.');
   ```

**Result:** your `groupToggle` listener applies the change, as if the user clicked the chevron.

### Move a node into or out of a group

**Before you start:** you have a `canvas` with a group from the first guide, and a top-level node `check`.

1. Move the node into the group. Its position on screen does not change.

   ```ts
   // reparent.ts
   const moved = canvas.changeParent('check', 'retry');
   ```

2. Move it back to the top level by leaving out the parent.

   ```ts
   // reparent.ts
   const back = canvas.changeParent('check');
   console.log(moved, back);
   ```

**Result:** each call returns `unchanged`, `committed`, `proposed` or `cancelled`. A controlled graph returns `proposed` until you sync.

### Remove a group and keep its edges

**Before you start:** you have a `canvas` with the group `retry`, its child `read`, and an edge `start-retry` that ends on the group.

1. Read the current graph.

   ```ts
   // ungroup.ts
   import { applyPathEdit, planWorkflowUngroup } from '@beehexa/graphkit';

   const before = canvas.graphState.getSnapshot();
   ```

2. Map every edge end attached to the group to a remaining node. `handleId: null` picks the node outline or its first unnamed handle.

   ```ts
   // ungroup.ts
   const mappings = [
     {
       edgeId: 'start-retry',
       end: 'target' as const,
       nodeId: 'read',
       handleId: null,
     },
   ];
   ```

3. Plan the ungroup. The plan is detached and changes nothing yet.

   ```ts
   // ungroup.ts
   const plan = planWorkflowUngroup(before, 'retry', mappings);
   ```

4. Commit the plan in one transaction.

   ```ts
   // ungroup.ts
   const outcome = applyPathEdit(canvas.graphState, plan, () => 'accept');
   ```

**Result:** the group is gone, `read` keeps its place on screen, and `start-retry` now ends on `read` with its ID and data intact.

## How it works

```mermaid
sequenceDiagram
  participant User as User
  participant Canvas as Canvas
  participant App as Your app
  User->>Canvas: Click the group chevron
  Canvas->>App: groupToggle with id, expanded, requestId
  App->>App: Build the next graph
  App->>Canvas: applyGroupLayout with requestId and graph
  Canvas->>Canvas: Check the request is still current
  Canvas->>User: Show the group, header in place
  Canvas->>App: layoutApplied with the group as anchor
```

Each toggle request carries an ID. `applyGroupLayout` accepts the graph only for the newest request, and only when the graph has not changed since the request.

Child positions are relative to their parent. Reparenting converts them so the node keeps its absolute rectangle.

## Reference

### Node fields

| Field | Type | Description |
| --- | --- | --- |
| `group` | `{ expanded, collapsible? }` | Makes the node a group. `expanded` shows or hides its children. `collapsible: false` hides the toggle |
| `parentId` | `string` | Makes the node a child of that group |
| `extent` | `'parent'`, `[[x1, y1], [x2, y2]]` or `null` | `'parent'` keeps the child inside its parent; a tuple sets bounds; `null` or omitted means none |
| `expandParent` | `boolean` | Grows the parent when the child moves past its edge |
| `origin` | `[number, number]` | Anchor point of the node's position |
| `cardLook.groupName` | `string` | Replaces the title in the toggle's accessible name |

### Canvas options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `parentPolicy` | `'workflow'` or `'any-node'` | `'workflow'` | `'workflow'` allows only groups as parents. `'any-node'` allows any node, as in Vue Flow |
| `nodeOrigin` | `[number, number]` | `[0, 0]` | Origin for nodes without their own `origin` |
| `nodeExtent` | `[[x1, y1], [x2, y2]]` | none | Absolute flow-space bounds for every node |
| `texts.group.expand(name)` | `(name) => string` | built-in | Accessible name and tooltip of an expand toggle |
| `texts.group.collapse(name)` | `(name) => string` | built-in | Accessible name and tooltip of a collapse toggle |

### Canvas methods

| Method | Returns | Description |
| --- | --- | --- |
| `requestGroupToggle(id)` | `number` or `undefined` | Emits `groupToggle` and returns the request ID |
| `applyGroupLayout(requestId, graph)` | `boolean` | Applies your graph for that request; `false` when the request is no longer current |
| `changeParent(id, parentId?)` | `unchanged`, `committed`, `proposed` or `cancelled` | Moves a node into or out of a group, keeping its absolute position |
| `getNodeGeometryPolicy()` | `{ nodeOrigin, nodeExtent?, parentPolicy? }` | The current origin, bounds and parent policy |
| `setNodeGeometryPolicy({ nodeOrigin?, nodeExtent? })` | `void` | Changes the origin and bounds. `nodeExtent: null` removes the bounds |

### Events

| Event | Payload | When |
| --- | --- | --- |
| `groupToggle` | `{ id, expanded, requestId }` | The user or `requestGroupToggle` asks to toggle a group; `expanded` is the requested state |
| `layoutApplied` | `{ first, fallback, anchor }` | After `applyGroupLayout` commits; `anchor` is the group ID |

### Standalone helpers

| Function | Returns | Description |
| --- | --- | --- |
| `changeWorkflowParent(state, id, parentId?, geometry?)` | Same outcomes as `changeParent` | Proposes a parent change on any graph state |
| `createWorkflowGroup(nodes, group, ids)` | New node list | Adds a group and moves the listed nodes into it |
| `reparentWorkflowNodes(nodes, ids, parentId?)` | New node list | Moves nodes into or out of a parent |
| `ungroupWorkflowNode(nodes, id)` | New node list | Removes a group and moves its children to the group's parent |
| `planWorkflowUngroup(graph, groupId, mappings, geometry?)` | `{ before, after }` | Plans an ungroup that remaps the group's edges |
| `resolveWorkflowHierarchy(nodes, edges?)` | Hierarchy result | Resolves every parent chain once; collapsed descendants are hidden |
| `applyWorkflowChildRect(nodes, id, rect)` | New node list | Applies an absolute child rectangle and adjusts parents and siblings |
| `clampWorkflowCoordinateExtent(rect, extent, parent?)` | Rectangle | Clamps a node's top-left to its extent |
| `createWorkflowNestedQueries(isFrame)` | `{ nodeById, edgeEnd, isGroup }` | Queries a graph whose top-level nodes own subgraphs of frames and members |

The `geometry` argument takes `parentPolicy`, `measured` sizes, a `defaultSize` and a `defaultOrigin`.

### Nested graph queries

| Query | Answers |
| --- | --- |
| `nodeById(graph, id, expanded)` | Which node is drawn for `id`, or `undefined` when it is hidden |
| `edgeEnd(graph, end, site, expanded)` | Which drawn node an edge end attaches to: the deepest drawn ancestor of `site` |
| `isGroup(graph, id)` | Whether the node can expand: a top-level node with a subgraph, or a frame |

For the matching layout, see [Lay out cards that hold frames](layout.md#lay-out-cards-that-hold-frames).

## Limits and errors

### Toggle and reparent

| Condition | Result | What to do |
| --- | --- | --- |
| The node is not a group, or has `collapsible: false` | `requestGroupToggle` returns `undefined` | Nothing to toggle |
| The graph changed after the request, or a newer request exists | `applyGroupLayout` returns `false` | Wait for the next `groupToggle` |
| Your graph's `expanded` differs from the requested state | `applyGroupLayout` returns `false` | Set `expanded` to the event's value |
| A group method runs after `destroy` | Throws | Do not call the canvas after destroy |
| `parentPolicy` is `'workflow'` and the parent is not a group | Reparenting throws | Make the parent a group, or use `'any-node'` |
| `changeParent` names an unknown node | Throws | Pass an existing node ID |
| `autoRelayout` is on | An accepted toggle also runs layout | See [Layout](layout.md#arrange-nodes-in-layers) |

### Ungroup plans

| Condition | Result | What to do |
| --- | --- | --- |
| An edge end on the group has no mapping | Rejected | Map every end; a self-loop needs one mapping per end |
| A mapping is duplicated or invalid | Rejected | Map each end once, to a remaining node |
| A remapped end had a port side | The side is removed | Nothing; the router chooses a side |
| Children must keep their exact place | Uses graph sizes by default | Pass current measured sizes in `geometry.measured` |
| The graph changes before you commit | The plan is stale | Commit through `applyPathEdit`, which checks staleness |

Edge IDs, data and control points survive an ungroup. Your app owns acceptance and history.

### Display

| Condition | Result | What to do |
| --- | --- | --- |
| Group controls are drawn | They sit in a scene overlay and carry `data-workflow-control-owner` | See [Rendering](rendering.md) for stacking |
| A node is named as a parent, even by a hidden node | The minimap colours it as a group | Nothing |
| You copy a child without its parent | The clipboard helpers need `defaultOrigin` and `measureNode` | See [Editing](editing.md) |
| Nested queries run on a graph | Each graph is indexed once on its first query | Pass the same graph object to reuse the index |

## Related

- [Graph data and updates](graph-data.md): replace and read the graph.
- [Layout](layout.md#lay-out-a-group-the-user-expanded): measure headers and lay out a group after it flips.
- [Editing](editing.md): undo, redo and clipboard for grouped nodes.
- [API reference](api-reference.md#graph-model): every Graph model method and export.
