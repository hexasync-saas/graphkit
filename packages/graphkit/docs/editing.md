# Editing, history and clipboard

| Reader need | Outcome |
| --- | --- |
| Give users undo and redo | `createWorkflowHistory` records host-defined transactions and asks the host before each undo or redo |
| Copy, cut and paste | Clipboard helpers write and read graph fragments through your clipboard and your decisions |
| Insert, remove or reconnect nodes in one step | Planners and executors build one ordered transaction that the host accepts or proposes |
| Add context menus and drag-in from a palette | `installWorkflowEditorInteractions` wires host actions and typed drops into the canvas |

Every helper here leaves the decision with the host. Each returns an outcome such as `committed`, `proposed`, `partial` or `cancelled`.

## Undo and redo

```ts
import { createWorkflowHistory, type WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const history = createWorkflowHistory(canvas.graphState, { measurementSource: canvas.measurementSource });

history.begin();
canvas.graphState.updateNode('a', { label: 'Renamed' });
history.commit();

history.undo(() => 'accept');
console.log(history.getStatus()); // { canUndo, canRedo, recording }
```

| Topic | Rule |
| --- | --- |
| Transactions | The host opens and commits transactions around its gestures |
| Decisions | Undo and redo need a host decision. For a deferred decision, accept it by syncing the proposed `after` snapshot with `graphState.sync(after, { source: proposalId })`; the history moves its entry only after that matching commit |
| Cancel | `history.cancelPending(proposalId)` cancels a pending proposal; stale tokens return `false` |
| Proposal token | A unique symbol. A host crossing a serialization boundary must keep it and map it locally |
| Invalidation | New history operations or unrelated graph changes invalidate the pending proposal |

### Measurement-only commits

- Canvas-owned dimension changes carry `canvas.measurementSource`.
- Pass `{ measurementSource: canvas.measurementSource }` to keep history across those measurement-only commits. Untagged changes and commits that also change graph content still invalidate history.
- On undo or redo, current measurements are kept only for nodes whose intrinsic model is unchanged. Otherwise the historical measurement is removed so the canvas remeasures.
- A measurement received while a deferred history proposal is pending invalidates that proposal.
- Without this option, history keeps its previous behaviour.

## Copy, cut and paste

`copyWorkflowSelection`, `cutWorkflowSelection` and `pasteWorkflowSelection` use a host-provided clipboard and explicit host decisions.

| Topic | Rule |
| --- | --- |
| Detached children | When copying or cutting a child without its parent, supply `defaultOrigin` matching the source canvas geometry policy and `measureNode` for rendered sizes. Measured values override graph dimensions on the detached ancestor chain when its origin needs them |
| Recorded origin | `defaultOrigin` is recorded on copied nodes without an explicit origin, so their geometry stays stable in a destination with another default origin. Without it, implicit origins depend on the destination |
| Edges without nodes | Copying a connection without its nodes keeps its endpoint IDs; pasting requires those endpoints to exist |
| Paste validation | Paste waits for an asynchronous `validate` callback before it requests or applies a change. A rejection propagates. A committed graph change during validation rejects the stale paste |

### Cut

| Step | Rule |
| --- | --- |
| Prepare | Cut prepares deletion first, running the host before-delete hook once |
| Write | It writes the resulting node and edge selection before requesting confirmation |
| Blocked | A veto, a protected or excluded incident edge, a surviving child, an invalid selection, a missing capability or a hook error prevents both the clipboard write and the deletion |
| Fragment | Includes deleted incident edges even when their other endpoint stays in the source graph. Pasting into a destination without that endpoint reports an error and applies nothing |
| Confirmation | Must resolve to a boolean. A rejected confirmation or clipboard operation propagates its error |
| Stale graph | If the graph changes while preparation, write or confirmed deletion is pending, cut reports an error and does not apply the stale deletion. A completed clipboard write remains |
| Change delivery | The graph host must deliver committed changes through `subscribeChanges`, so stale cuts are detected even without a revision token |

| Commit mode | Behaviour |
| --- | --- |
| Default (`accept`) | Authorizes one atomic graph sync, including controlled collections |
| `commitMode: 'controlled'` | Emits deletion proposals and keeps controlled ownership. The outcome can be `partial`; local nodes stay while incident edges or children remain |

- Host callbacks that synchronously mutate graph state own those effects. Incompatible changes are reported, never silently overwritten or rolled back.
- Custom `GraphState` adapters must implement `prepareDeletion`, `commitPreservingIncidentEdges` and, for the default mode, `commitAcceptedPreservingIncidentEdges` before using cut. Copy and paste do not need them.
- Custom graph states must emit committed changes through `subscribeChanges`, so changes that return to an earlier value are detected.

## Editor interactions

`installWorkflowEditorInteractions` adds host-provided context actions and typed external drops.

| Topic | Rule |
| --- | --- |
| Prevented events | A `dragover` or `drop` already prevented by the host is left to the host and keeps bubbling |
| Native controls | Editable and other interactive controls keep their own drop behaviour. For controls in a closed shadow root, mark the host with `data-no-drag` |
| Context menu | Stays in the canvas theme tree and uses the Popover API when available. Otherwise it is constrained to the root, which must be a positioned containing block. Transformed or clipped roots need host verification |
| Touch hold | Cancelled when that pointer moves or ends, when the window loses focus, or when a second uncancelled touch starts in the same canvas. The host can prevent the initial pointer event. A second touch in another canvas does not cancel the hold |

### Touch drag from a palette

`interactions.bindTouchSource(element, { payload, threshold, onPreview })` enables an opt-in touch drag from a host palette and returns a disposer.

- It sets `touch-action: none` on the source while bound. Mouse and pen drags stay with the host.
- `onPreview` receives screen coordinates while dragging and `null` when the preview ends. The host draws the preview.
- A completed gesture uses the same `drop` callback and coordinate conversion as a typed native drop.
- Cancel, blur, removal and disposal end the gesture without a drop. Nested canvases attribute the `pointerup` to the innermost canvas.
- A host-prevented `pointerdown` does not start a drag. A `pointerup` prevented during propagation cancels the drop after its preview is cleared.
- Keep keyboard-accessible alternatives.

The playground's clipboard and drop editors show working examples.

## Graph edit plans

| API | What it does |
| --- | --- |
| `planInsertNodeOnEdge`, `planInsertExistingNodeOnEdge` | Split an edge with a node |
| `planDeleteIntermediateNode` | Plan removing a node and reconnecting its neighbours |
| `executeDeleteIntermediateNode` | Prepare, confirm and commit that removal as one transaction |
| `executeReconnectDrop` | Delete an edge dropped on the empty pane (when enabled) through prepared deletion |
| `executeReconnectWithGhostCleanup` | Reconnect an edge, optionally add endpoint nodes and delete unused ghost nodes in one transaction |
| `applyPathEdit` | Generic host-owned application of a plan |
| `onNodeDropOnEdge` (canvas option) | Handle a single node dropped over an edge as one host transaction |

### Insert a node on an edge

- Supply `defaultOrigin` from the source canvas and `measureNode` for rendered sizes. Existing control points are then placed on the segment nearest the inserted node.
- Explicit node origins take precedence.
- The planner reads measurements only for the inserted node, the endpoints and their ancestors. Missing measurements fall back to graph dimensions.
- `controlPointSplitIndex` is the explicit host override.
- The host owns stale geometry checks and transaction acceptance.

### Delete an intermediate node

| API | Behaviour |
| --- | --- |
| `planDeleteIntermediateNode` | Rejects the whole plan when any reconnection fails validation. Pass `invalidConnectionPolicy: 'skip'` to keep only valid reconnections, and inspect `skippedConnections` before accepting: those connections are removed with no replacement. Planning does not mutate the graph |
| `executeDeleteIntermediateNode` | Prepares the node's complete deletion through the graph policy, confirms the hook-transformed nodes and edges, and commits removal and reconnection as one ordered transaction |

- A hook that excludes the intermediate node or an incident edge causes an explicit failure, not a partial delete.
- A hook may add other deletions if their relationships and the planned reconnections stay valid.
- `commitMode: 'controlled'` emits the complete transaction as a proposal. Mixed ownership never commits an unsafe half locally. Explicit acceptance applies the result atomically.
- If a reentrant host applies a partial or unrelated graph, the operation reports an error and keeps the host's actual effects. A cancelled confirmation does not roll back changes the host callback made.
- Hosts using `planDeleteIntermediateNode` with `applyPathEdit` own their deletion policy.

### Reconnect and ghost cleanup

- Both executors require the host to confirm the complete hook-transformed deletion, check the graph revision before committing, and support abort and host decisions.
- Accepted mode applies the approved transaction atomically. Controlled mode emits proposals.
- For additions spanning controlled and uncontrolled collections, the whole transaction stays proposed until the host applies it, so no edge dangles locally.
- Host callbacks that mutate the graph own those effects; a rejected or stale operation does not roll them back.
- Use a synchronous transaction wrapper to record history. It must call its operation exactly once.
- Graph records made from plain objects are detached for the pending operation. Other host objects, including nested class instances, stay host-owned references; keep them stable until the operation finishes.
- The adapter detects changes to enumerable top-level replacement and added-node fields before committing. It cannot detect changes inside opaque host objects.
- The async helpers return the actual outcome. A synchronous canvas connection callback can return `proposed` while the host awaits confirmation and report the final result separately.

### Prepared-deletion adapters

Custom prepared-deletion adapters must call the optional commit guard after host callbacks and immediately before mutation or publication. Older adapters that ignore the guard stay callable but cannot guarantee that cancellation stops an in-progress commit.

### Drop a node on an edge

`onNodeDropOnEdge` uses native hit testing. If routing changes during the gesture, it can fall back to the edge path captured at drag start.

| Fallback rule | Detail |
| --- | --- |
| Hidden by `clip-path: inset(100%)` | A path whose own or in-canvas ancestor clip makes the hit region empty is excluded |
| Clipped axis-aligned scene | Where native hit testing proves a point is excluded by clipping on the scene or an ancestor, it is excluded |
| Solid straight lines | With integer endpoints that exactly match native measurements, translated under a certified uniform viewport scale, a native SVG check also excludes direct inset, circle, ellipse or polygon clips with the default reference box |
| `view-box` reference | Handled when the captured line stays in exactly the same position. Translated `view-box` clips keep the fallback because the clip is viewport-relative |

- These cases are checked in Chromium. Other engines are not verified.
- Near a clip boundary, for other shapes or transforms, and when native geometry cannot be certified, captured-path hits can be false positives. Validate those drops before applying them.

## Related

- [Groups and frames](groups.md#reparent-and-ungroup) for reparenting and ungrouping.
- [Interaction](interaction.md#delete) for the Delete key.
- [Whiteboard](whiteboard.md) for erasing and annotations.
