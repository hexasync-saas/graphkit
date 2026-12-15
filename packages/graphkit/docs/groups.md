# Groups and frames

| Reader need | Outcome |
| --- | --- |
| Show nodes inside a box that can collapse | A group node draws a frame with a header and a chevron toggle; its children move with it |
| Move nodes in and out of a group | Reparent helpers keep each node's absolute position |
| Remove a group and keep its edges | An ungroup plan remaps the group's edges to the remaining nodes |

A **group** is a node with `group: { expanded }`. Its **children** set `parentId` to the group's ID. The group is drawn as a **frame**: a box with a header.

## Define a group

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, {
  nodes: [
    { id: 'retry', label: 'Retry flow', position: { x: 0, y: 0 }, width: 240, height: 200, group: { expanded: true } },
    { id: 'read', label: 'Read', parentId: 'retry', position: { x: 16, y: 88 }, width: 140, height: 56 },
  ],
  edges: [],
});

canvas.on('groupToggle', ({ id, expanded, requestId }) => {
  const before = canvas.getSnapshot();
  const next = { ...before, nodes: before.nodes.map(node => node.id === id && node.group ? { ...node, group: { ...node.group, expanded } } : node) };
  canvas.applyGroupLayout(requestId, next);
});
```

| Node field | Effect |
| --- | --- |
| `group: { expanded, collapsible? }` | Makes the node a group; `expanded` shows or hides its children |
| `parentId` | Makes the node a child of that group |
| `extent` | `'parent'` keeps the child inside its parent; a tuple sets explicit bounds; `null` or omitted means no bounds |
| `expandParent` | Grow the parent when the child moves past its edge |
| `origin` | Anchor point of the node's position |
| `cardLook.groupName` | Overrides the title in the toggle's accessible name |

| Canvas option or method | Effect |
| --- | --- |
| `parentPolicy` | `'workflow'` (default): only group nodes are parents. `'any-node'`: ordinary nodes can be parents, as in Vue Flow |
| `nodeOrigin`, `nodeExtent` | Default origin and absolute flow-space bounds; change with `setNodeGeometryPolicy` |
| `requestGroupToggle(id)` | Request a toggle from code; returns the request ID |
| `applyGroupLayout(requestId, graph)` | Apply the host's graph for that request |
| `texts.group.expand(name)`, `texts.group.collapse(name)` | Accessible names and tooltips of the toggle |

| Event | Payload |
| --- | --- |
| `groupToggle` | `{ id, expanded, requestId }` |

For laying out groups, measuring headers and growing frames, see [Layout](layout.md#layout-with-groups-and-extents) and [Host-owned group flip](layout.md#host-owned-group-flip).

## Reparent and ungroup

| API | What it does |
| --- | --- |
| `canvas.changeParent(id, parentId?)`, `changeWorkflowParent(state, id, parentId?, geometry?)` | Move a node into or out of a group while keeping its absolute position. The outcome is `unchanged`, `committed`, `proposed` or `cancelled` |
| `createWorkflowGroup(nodes, group, ids)`, `reparentWorkflowNodes(nodes, ids, parentId?)` | Pure helpers that return a new node list |
| `planWorkflowUngroup` | Returns a detached before and after graph for removing a group, without applying it |

### Ungroup plan rules

- The host maps each endpoint attached to the removed group to a remaining node and handle. A self-loop needs a mapping for each end.
- `handleId: null` chooses the node outline when no handle of that kind exists, or its first unnamed handle.
- Missing, duplicate and invalid mappings are rejected.
- Edge identities, data and control points are kept. The old port side on a remapped endpoint is removed.
- Supply current measured sizes when needed to keep child positions.
- The host owns stale checks, acceptance and the atomic commit, for example through `applyPathEdit` and history.

## Query nested graphs

`createWorkflowNestedQueries(isFrame)` answers three questions about a graph whose top-level nodes own subgraphs of frames and members.

| Query | Answers |
| --- | --- |
| `nodeById` | Which node is drawn |
| `edgeEnd` | Where an edge end is drawn |
| `isGroup` | Which nodes can expand |

Each graph is indexed once, on its first query. For the matching layout, see [Two-level hierarchy](layout.md#two-level-hierarchy).

## Edge cases

- Built-in group controls sit in a scene overlay and carry `data-workflow-control-owner`; see [Stacking](rendering.md#stacking).
- The minimap colours any node referenced as a parent, even by a hidden node, with the group colours.
- Clipboard helpers need `defaultOrigin` and `measureNode` to copy a child without its parent; see [Editing](editing.md#copy-cut-and-paste).
