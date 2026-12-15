# Editing, history and clipboard

Let users undo and redo edits, copy and paste parts of the graph, and insert or remove nodes in one step, while your app decides what is applied.

| Item | Detail |
| --- | --- |
| Use it when | Your app is an editor, not only a viewer |
| Entry point | `createWorkflowHistory(canvas.graphState)`, `copyWorkflowSelection`, `installWorkflowEditorInteractions`, `applyPathEdit` |
| Bounded context | [Interaction](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Selection, dragging and deletion](interaction.md), [Connections](connections.md), [Groups](groups.md) |

Every helper here leaves the decision with you. Each returns an outcome such as `committed`, `proposed`, `partial` or `cancelled`.

## Guides

### Undo and redo an edit

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Create a history for the canvas graph state.

   ```ts
   // history.ts
   import { createWorkflowHistory } from '@beehexa/graphkit';

   const history = createWorkflowHistory(canvas.graphState, {
     measurementSource: canvas.measurementSource,
   });
   ```

2. Wrap each edit in a transaction.

   ```ts
   // history.ts
   history.begin();
   canvas.graphState.updateNode('a', { label: 'Renamed' });
   history.commit();
   ```

3. Undo or redo, and accept the change.

   ```ts
   // history.ts
   history.undo(() => 'accept');
   history.redo(() => 'accept');
   ```

4. Enable your buttons from the history status.

   ```ts
   // history.ts
   const { canUndo, canRedo } = history.getStatus();
   console.log(canUndo, canRedo);
   ```

5. Optional: confirm an undo before it applies. Return `'defer'`, then sync the proposed graph with its `proposalId`.

   ```ts
   // history.ts
   history.undo((request) => {
     queueMicrotask(() => {
       if (window.confirm(`Apply ${request.direction}?`)) {
         canvas.graphState.sync(request.after, {
           source: request.proposalId,
         });
       } else {
         history.cancelPending(request.proposalId);
       }
     });
     return 'defer';
   });
   ```

**Result:** the label change is undone, then redone. `undo` and `redo` return `committed`, `proposed`, `cancelled` or `empty`. A deferred entry moves only after your matching `sync` commits.

### Copy and paste the selection

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Copy the selected nodes to the system clipboard.

   ```ts
   // clipboard.ts
   import {
     copyWorkflowSelection,
     pasteWorkflowSelection,
   } from '@beehexa/graphkit';

   const nodeIds = canvas.getSelectedNodes().map((node) => node.id);
   await copyWorkflowSelection(canvas.graphState, navigator.clipboard, {
     nodeIds,
   });
   ```

2. Paste them with an offset, and accept the change.

   ```ts
   // clipboard.ts
   const outcome = await pasteWorkflowSelection(
     canvas.graphState,
     navigator.clipboard,
     { offset: { x: 40, y: 40 }, request: () => 'accept' },
   );
   ```

**Result:** a copy of the selection appears 40 units down and right, with new IDs. `outcome` is `committed`.

### Cut the selection

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Call `cutWorkflowSelection` with a confirmation and a decision.

   ```ts
   // clipboard.ts
   import { cutWorkflowSelection } from '@beehexa/graphkit';

   const outcome = await cutWorkflowSelection(
     canvas.graphState,
     navigator.clipboard,
     {
       nodeIds: canvas.getSelectedNodes().map((node) => node.id),
       confirmDelete: () => true,
       request: () => 'accept',
     },
   );
   ```

**Result:** the selection is on the clipboard and removed from the graph. If anything blocks the deletion, nothing is written or removed.

### Add a context menu

**Before you start:** you have a `canvas` and a `host` from the [tutorial](tutorial.md).

1. Install the editor interactions with your actions for each target.

   ```ts
   // editor.ts
   import { installWorkflowEditorInteractions } from '@beehexa/graphkit';

   const interactions = installWorkflowEditorInteractions({
     root: host,
     canvas,
     actions: (target) =>
       target.kind === 'node'
         ? [{
           id: 'remove',
           label: 'Remove',
           run: () => { canvas.graphState.removeNodes([target.id]); },
         }]
         : [],
     onDrop: () => 'cancelled',
     onError: (error) => console.error(error),
   });
   ```

2. Remove the interactions when your view closes.

   ```ts
   // editor.ts
   interactions.destroy();
   ```

**Result:** right-click, the `ContextMenu` key or `Shift+F10` on a node opens a menu with **Remove**.

### Let users drag new nodes in from a palette

**Before you start:** you have a `canvas` and a `host` from the [tutorial](tutorial.md).

1. Put the node type in the drag data of each palette item.

   ```ts
   // palette.ts
   import { WORKFLOW_NODE_MIME } from '@beehexa/graphkit';

   const item = document.createElement('div');
   item.draggable = true;
   item.addEventListener('dragstart', (event) => {
     const payload = JSON.stringify({ version: 1, type: 'task' });
     event.dataTransfer?.setData(WORKFLOW_NODE_MIME, payload);
   });
   ```

2. Add the node at the drop position in `onDrop`.

   ```ts
   // palette.ts
   import { installWorkflowEditorInteractions } from '@beehexa/graphkit';

   const interactions = installWorkflowEditorInteractions({
     root: host,
     canvas,
     actions: () => [],
     onDrop: (payload, position) => {
       const id = crypto.randomUUID();
       const node = { id, label: payload.type, position };
       canvas.graphState.proposeChanges({
         nodes: [{ type: 'add', item: node }],
       });
       return 'committed';
     },
     onError: (error) => console.error(error),
   });
   ```

3. Optional: support touch. Mouse and pen keep using the native drag.

   ```ts
   // palette.ts
   const unbind = interactions.bindTouchSource(item, {
     payload: () => ({ version: 1, type: 'task' }),
   });
   ```

**Result:** dropping a palette item on the canvas adds a `task` node where it was dropped. Keep a keyboard-accessible way to add nodes too.

### Insert a node on an edge

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md), with an edge `a-b`.

1. Plan the insert. Pass the canvas origin and measured sizes, so bends stay on the right segment.

   ```ts
   // insert.ts
   import { applyPathEdit, planInsertNodeOnEdge } from '@beehexa/graphkit';

   const plan = planInsertNodeOnEdge(canvas.graphState.getSnapshot(), {
     edgeId: 'a-b',
     node: { id: 'c', label: 'C', position: { x: 160, y: 120 } },
     outgoingEdgeId: 'c-b',
     defaultOrigin: canvas.getNodeGeometryPolicy().nodeOrigin,
     measureNode: (node) => canvas.getNodeBounds(node.id),
   });
   ```

2. Apply the plan as one change.

   ```ts
   // insert.ts
   const outcome = applyPathEdit(canvas.graphState, plan, () => 'accept');
   ```

**Result:** edge `a-b` now runs from A to C, and a new edge `c-b` runs from C to B.

### Delete a node and reconnect its neighbours

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Call `executeDeleteIntermediateNode` with how to build each new edge.

   ```ts
   // remove-step.ts
   import { executeDeleteIntermediateNode } from '@beehexa/graphkit';

   const outcome = await executeDeleteIntermediateNode(canvas.graphState, {
     nodeId: 'c',
     createEdge: (incoming, outgoing, connection) => ({
       ...incoming,
       ...connection,
       id: `${incoming.id}+${outgoing.id}`,
     }),
     confirm: () => true,
     request: () => 'accept',
   });
   ```

**Result:** node C is gone and its predecessor connects straight to its successor, in one transaction.

## How it works

```mermaid
sequenceDiagram
  participant App as Your app
  participant Helper as Editing helper
  participant State as Graph state
  App->>Helper: Call with your callbacks
  Helper->>State: Read the current graph
  Helper->>Helper: Build the before and after plan
  Helper->>App: request(plan)
  App-->>Helper: accept, reject or defer
  Helper->>State: Commit or propose the change
  Helper-->>App: Outcome
```

Each helper builds a complete plan before it changes anything. You accept, reject or defer the whole plan, so the graph is never half edited.

Helpers check that the graph did not change while they waited for you. A stale plan is not applied.

## Reference

### History

| Method | Behaviour |
| --- | --- |
| `createWorkflowHistory(state, { measurementSource? })` | Creates a history for a graph state |
| `begin()`, `commit()`, `cancel()` | Open, record or drop a transaction around one gesture |
| `undo(request)`, `redo(request)` | Ask `request` for a decision; return `committed`, `proposed`, `cancelled` or `empty` |
| `cancelPending(proposalId)` | Cancel a deferred proposal. Stale tokens return `false` |
| `getStatus()` | `{ canUndo, canRedo, recording }` |
| `clear()`, `dispose()` | Empty the history, or release it |

| Rule | Behaviour |
| --- | --- |
| Transactions | You open and commit transactions around your gestures. Cancel one when an unrelated update interrupts it |
| Deferred decision | Accept by syncing `after` with `graphState.sync(after, { source: proposalId })`. The entry moves only then |
| Proposal token | A unique symbol. Across a serialization boundary, keep it and map it locally |
| Invalidation | New history operations, or graph changes outside a transaction, cancel the pending proposal |

### Measurement-only commits

| Rule | Behaviour |
| --- | --- |
| Source | Size changes measured by the canvas carry `canvas.measurementSource` |
| Option | Pass `{ measurementSource: canvas.measurementSource }` to keep history across them |
| Other changes | Untagged changes and commits that also change content still clear history |
| Undo and redo | Current sizes are kept only for nodes whose model is unchanged. Others are measured again |
| Pending proposal | A measurement during a deferred proposal cancels that proposal |
| Without the option | History keeps its previous behaviour |

### Copy, cut and paste

| Function | Behaviour |
| --- | --- |
| `copyWorkflowSelection(state, clipboard, options)` | Serializes `nodeIds` and `edgeIds`, then calls `clipboard.writeText` |
| `cutWorkflowSelection(state, clipboard, options)` | Copies, asks `confirmDelete`, then deletes. Returns the outcome |
| `pasteWorkflowSelection(state, clipboard, options)` | Reads, validates, gives new IDs and requests one atomic paste |

| Option | Used by | Effect |
| --- | --- | --- |
| `nodeIds`, `edgeIds` | copy, cut | What to copy. Listed edges are copied even when an end stays behind |
| `parentPolicy` | all | Must match the canvas hierarchy policy |
| `defaultOrigin`, `measureNode` | copy, cut | The source canvas origin and rendered sizes, for a child copied without its parent |
| `offset` | paste | Moves the pasted nodes |
| `createNodeId`, `createEdgeId` | paste | Your new IDs |
| `validate(plan)` | paste | Throw to refuse. A promise is awaited |
| `request(plan)` | cut, paste | `accept`, `reject` or `defer` |
| `confirmDelete(removed)` | cut | Must return or resolve to a boolean |
| `commitMode` | cut | `'accepted'` by default, or `'controlled'` |

| Rule | Behaviour |
| --- | --- |
| Child without its parent | Supply `defaultOrigin` and `measureNode`. Measured sizes win on the detached parent chain |
| Recorded origin | `defaultOrigin` is saved on copied nodes, so their geometry is stable in a canvas with another origin |
| Edges without nodes | Keep their end IDs. Paste needs those nodes to exist |
| Paste validation | Paste waits for `validate`. A rejection propagates. A graph change meanwhile rejects the stale paste |
| Your callbacks | Effects of callbacks that change the graph are yours. Conflicts are reported, never overwritten |
| Custom graph state | Must emit committed changes through `subscribeChanges`, so returning values are detected |
| Cut with a custom graph state | Needs `prepareDeletion`, `commitPreservingIncidentEdges` and, in default mode, `commitAcceptedPreservingIncidentEdges` |

### Cut

| Step | Behaviour |
| --- | --- |
| Prepare | Prepares the deletion first, running your before-delete hook once |
| Write | Writes the resulting nodes and edges before asking for confirmation |
| Blocked | A veto, a protected edge, a surviving child, an invalid selection, a missing capability or a hook error stops both write and delete |
| Fragment | Includes deleted edges whose other end stays. Pasting where that end is missing reports an error and applies nothing |
| Confirmation | Must resolve to a boolean. A rejected confirmation or clipboard call propagates its error |
| Stale graph | A change during preparation, write or deletion reports an error. The clipboard write stays |
| Change delivery | Your graph must deliver commits through `subscribeChanges`, so stale cuts are found without a revision |
| `'accepted'` mode | Allows one atomic graph sync, including controlled collections |
| `'controlled'` mode | Emits proposals. The outcome can be `partial` while edges or children remain |

### Editor interactions

`installWorkflowEditorInteractions(options)` returns `{ openMenu, drop, bindTouchSource, destroy }`.

| Option | Effect |
| --- | --- |
| `root` | The canvas host element |
| `canvas` | The canvas |
| `actions(target)` | Menu items `{ id, label, disabled?, run }` for a `node`, `edge`, `selection` or `pane` target |
| `onDrop(payload, position, edgeId?)` | Add the dropped node. `payload` is `{ version: 1, type, data? }`; `edgeId` is set over an edge |
| `onError(error)` | Receives menu and drop errors |

| Rule | Behaviour |
| --- | --- |
| Drag data | Uses the MIME type `WORKFLOW_NODE_MIME`, `application/x-graphkit-node+json`, with a JSON payload |
| Prevented events | A `dragover` or `drop` you already prevented is left to you and keeps bubbling |
| Native controls | Editable and interactive controls keep their own drop. In a closed shadow root, mark the host with `data-no-drag` |
| Menu placement | Uses the Popover API when available, in the canvas theme. Otherwise it stays inside the root |
| Menu root | Without popovers, the root must be a positioned containing block. Check transformed or clipped roots yourself |
| Touch hold | Cancelled when the pointer moves or ends, the window blurs, or a second touch starts in the same canvas |
| Touch hold, other canvas | A second touch in another canvas does not cancel it. You can prevent the first pointer event |

### Touch drag from a palette

`interactions.bindTouchSource(element, { payload, threshold, onPreview })` returns a function that unbinds it.

| Rule | Behaviour |
| --- | --- |
| Touch only | Sets `touch-action: none` on the element while bound. Mouse and pen drags stay yours |
| Preview | `onPreview` receives screen coordinates while dragging, then `null`. You draw the preview |
| Drop | A completed gesture uses the same `onDrop` and coordinate conversion as a native drop |
| Cancel | Cancel, blur, removal and unbinding end the gesture without a drop |
| Nested canvases | The `pointerup` goes to the innermost canvas |
| Prevented events | A prevented `pointerdown` does not start. A `pointerup` prevented during propagation cancels the drop |

### Graph edit plans

| Function | What it does |
| --- | --- |
| `planInsertNodeOnEdge`, `planInsertExistingNodeOnEdge` | Split an edge with a new or existing node |
| `planInsertNodeOnConnection` | Insert a new node between the ends of a connection not yet committed |
| `planDeleteIntermediateNode` | Plan removing a node and connecting its neighbours |
| `executeDeleteIntermediateNode` | Prepare, confirm and commit that removal as one transaction |
| `executeReconnectDrop` | Delete an edge dropped on empty pane, when enabled, through prepared deletion |
| `executeReconnectWithGhostCleanup` | Reconnect an edge, optionally add end nodes, and delete unused ghost nodes in one transaction |
| `applyPathEdit(state, plan, request)` | Apply any plan; returns `committed`, `cancelled` or `proposed` |
| `onNodeDropOnEdge` canvas option | Handle one node dropped over an edge as one transaction |

### Insert a node on an edge

| Rule | Behaviour |
| --- | --- |
| Geometry | With `defaultOrigin` and `measureNode`, bends go to the segment nearest the new node |
| Explicit origin | A node's own `origin` wins |
| Measurements | Read only for the new node, both ends and their parents. Missing sizes use graph dimensions |
| Override | `controlPointSplitIndex` sets how many bends stay on the incoming segment |
| Your checks | You check for stale geometry and accept the transaction |

### Delete an intermediate node

| Rule | Behaviour |
| --- | --- |
| Validation | `planDeleteIntermediateNode` refuses the whole plan when any new connection fails `validate` |
| Skip | `invalidConnectionPolicy: 'skip'` keeps only valid connections. Read `skippedConnections` before you accept |
| Planning | Planning never changes the graph |
| Execution | `executeDeleteIntermediateNode` prepares the full deletion, confirms it, and commits removal and reconnection together |
| Hook exclusions | A hook that keeps the node or one of its edges causes an error, not a partial delete |
| Hook additions | A hook may add other deletions while the planned connections stay valid |
| `commitMode: 'controlled'` | Emits the full transaction as a proposal. Mixed ownership never commits half locally |
| Reentrant changes | If your callback applies another graph, an error is reported and your effects stay |
| Cancelled confirmation | Does not undo changes your callback made |
| `applyPathEdit` | With `planDeleteIntermediateNode`, you own the deletion policy |

### Reconnect and ghost cleanup

| Rule | Behaviour |
| --- | --- |
| Confirmation | Both executors ask you to confirm the full deletion and check the graph revision before committing |
| Abort | Both accept `signal` and your decisions |
| Modes | Accepted mode applies the transaction atomically. Controlled mode emits proposals |
| Mixed collections | Additions across controlled and uncontrolled collections stay proposed until you apply them |
| Your callbacks | Effects of callbacks that change the graph are yours. A rejected or stale operation does not undo them |
| History | Pass `transact` to record history. It must be synchronous and call its operation exactly once |
| Plain objects | Records are detached while the operation is pending |
| Your own objects | Other objects, including nested class instances, stay as references. Keep them stable until done |
| Change detection | Top-level fields of replacements and added nodes are checked. Changes inside opaque objects are not |
| Outcome | The async helpers return the real outcome. A connection callback can return `proposed` and report later |

Custom prepared-deletion adapters must call the optional commit guard after your callbacks, just before mutation. Older adapters that ignore it cannot stop a commit in progress.

### Drop a node on an edge

`onNodeDropOnEdge({ nodeId, edgeId, before, afterMove })` returns `committed`, `proposed` or `cancelled`. It uses native hit testing. If routing changed during the drag, it can use the edge path captured at drag start.

| Fallback rule | Behaviour |
| --- | --- |
| `clip-path: inset(100%)` | A path whose own or parent clip leaves no hit area is excluded |
| Clipped scene | A point that native hit testing proves is clipped is excluded |
| Straight solid lines | With integer ends that match native measurements, inset, circle, ellipse and polygon clips are also checked |
| `view-box` clips | Handled when the line stays in place. A moved `view-box` clip keeps the fallback |

### Keyboard shortcuts

| Action | Default keys | Option to change it |
| --- | --- | --- |
| Open the context menu | `ContextMenu` or `Shift+F10` | Not configurable |
| Close the context menu | `Esc` | Not configurable |

Undo, redo, copy, cut and paste have no built-in keys. Bind them in your app.

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| The graph changes while a cut or paste waits | Error; the stale change is not applied | Try again |
| A pasted edge's end node is missing | Error; nothing is pasted | Paste with its nodes |
| `confirmDelete` returns a non-boolean | Error | Return `true` or `false` |
| A custom graph state lacks the cut methods | Cut fails | Implement them, or use copy only |
| A new connection fails validation when deleting a node | The whole plan is refused | Use `invalidConnectionPolicy: 'skip'` |
| A dropped payload is not `{ version: 1, type }` | `onError` receives a `TypeError` | Fix the drag data |
| Drop-on-edge fallback in browsers other than Chromium | Not verified | Validate drops before you apply them |
| A drop near a clip edge, or with other shapes or transforms | The captured path can report a false hit | Validate drops before you apply them |

## Related

- [Groups and frames](groups.md#move-a-node-into-or-out-of-a-group): reparent and ungroup.
- [Selection, dragging and deletion](interaction.md#delete): the Delete key.
- [Whiteboard](whiteboard.md): erasing and annotations.
- The playground's clipboard and drop editors show working examples.
