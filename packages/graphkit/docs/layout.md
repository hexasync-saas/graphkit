# Layout

| Reader need | Outcome |
| --- | --- |
| Arrange a graph without computing positions | The dock's Auto layout, or `autoRelayout`, places nodes in layers and routes edges around them |
| Keep some nodes where the user put them | Pinned nodes and `initialPositions` stay fixed while the rest is laid out around them |
| Place nodes in fixed stage columns | `layoutWorkflowStaged` puts each node in its stage and lines it up with its neighbours |
| Lay out nested groups and frames | Group-aware adapters reserve header space and grow frames to fit |

A **layout adapter** is a function `(snapshot, { signal, direction }) => positions` (`WorkflowLayoutAdapter`). The canvas proposes its result through graph state, so a controlled host decides whether it is applied.

```mermaid
flowchart LR
  T[Auto layout button or autoRelayout] --> A[Layered adapter]
  A -->|fails| G[Grid adapter]
  A --> P[Proposal through graph state]
  G --> P
  P -->|uncontrolled or host syncs| C[Commit]
  C --> E[layoutApplied event]
  P -->|controlled, deferred| H[Host decides later]
```

## Choose a layout

| Layout | API | Best for |
| --- | --- | --- |
| Layered (default Auto layout) | `createWorkflowLayeredLayout(options)` | Directed flows in layers, with groups |
| Tree | `createWorkflowTreeLayout(options)` | Trees with the same options as layered |
| Grid | `createWorkflowGridLayout(options)` | A safe fallback; explicit pinned IDs and a hierarchy policy |
| Force | `createForceLayoutAdapter(options)` | Undirected or organic graphs |
| Staged columns | `layoutWorkflowStaged(input, options)` | Nodes with a known stage number each |
| Fallback grid | `layoutWorkflowFallbackGrid(graph, pinned)` | Keep pinned nodes, grid the rest below them |
| Two-level hierarchy | `layoutWorkflowHierarchy(input, options)` | Cards that hold frames that hold member cards |

## Automatic layout on the canvas

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, { nodes: [], edges: [] }, {
  autoRelayout: true,
  initialPositions: new Map([['start', { x: 0, y: 0 }]]),
});
canvas.on('layoutApplied', ({ first, fallback, anchor }) => console.log({ first, fallback, anchor }));
```

| Option | Type | Default | Effect |
| --- | --- | --- | --- |
| `autoRelayout` | `boolean` | `false` | Request layout once the canvas is ready and after visible topology or jump policy changes |
| `initialPositions` | map, promise or getter | none | Saved parent-relative positions, read on each built-in layout. A group value is its header point |
| `hint` | `(nodes, edges) => …` | built-in | Choose edges to omit from placement when jumps are enabled |
| `viewerActions.relayout` | function | built-in | Replace the Auto layout action |
| `viewerActions.layoutTransaction` | function | none | Wrap the synchronous application, for example in history |
| `viewerActions.onLayoutOutcome` | function | none | Receives `committed`, `proposed` or `cancelled` |
| Node `layer` | non-negative integer | inferred | An explicit stage for the default layered layout; invalid or absent values leave it inferred |

| Event | Payload | When |
| --- | --- | --- |
| `layoutApplied` | `{ first, fallback, anchor }` | After an actual canvas-owned layout commit or an accepted group layout. `first` is the first such commit, not mount. `anchor` is the group ID for a group layout, otherwise `null`. Deferred controlled proposals emit nothing |

### Default Auto layout rules

- The dock's Auto layout uses the built-in layered adapter and proposes node changes through graph state.
- If layered layout fails, the canvas reports `LAYOUT_FALLBACK` through its error event and tries the grid adapter. A failed grid still reports an error.
- The adapters use measured node border-box sizes when available, restoring culled nodes before measuring. Without measurements they use graph or default sizes.
- A stale measured layout is rejected before publishing. If a controlled host already synced a proposal, its changes stay and the stale layout is reported.
- Without `initialPositions`, the default does not infer pinned nodes. Positions kept by an automatic group flip take precedence.
- `initialPositions` read failures report a layout error and use the grid fallback. Stale reads cannot apply over a newer graph.
- A newer request cancels the previous built-in layout. Changing jump or relevant default-edge policy cancels an in-flight default layout.
- Automatic group expansion and collapse keep the measured group header and outside positions when the adapter can measure them. If header capture fails, the graph change stays applied and the canvas reports `AUTO_LAYOUT_GROUP_MEASUREMENT_FAILED`.

### Layout hints and jumps

- With jumps enabled, the default applies `layoutHint` (or your `hint(nodes, edges)`) to leave selected edges out of placement while keeping them for routing.
- Main arrows, `jump: false` edges and edges between staged nodes stay placement constraints.
- Overlay edges (`layout: false`) are excluded from the hint input.
- The built-in hint applies only above 12 nodes, but layout runs at every graph size.
- Disabling jumps disables hints on the next layout.

### Custom relayout

- An overridden `viewerActions.relayout` receives an optional `{ signal }` on automatic requests.
- Observe the signal and guard your own async writes. A callback that ignores cancellation may finish after a newer request or destruction.
- Controlled hosts own deferred proposals and must validate them before a later sync. The canvas cannot roll back host changes.

## Layout with groups and extents

### Group headers

- For an expanded group with a measurable, untransformed header and unconstrained children, the default layered layout reserves space below the header and grows the group when needed, including for nonzero child origins.
- Header measurements are checked during application. A host change can make the proposal fail after the host has applied its own changes.
- Explicit child extents, transformed headers and pinned group-flip layouts keep their existing paths.
- Standalone layered adapters may pass a `headerBottom` map in parent coordinates. Without it they keep their existing placement.
- With pinned children and explicit tuple or `parent` extents, the adapter can stack direct children in input order while keeping pinned positions, when the frame and all extents allow it.
- Grouping and applying the shifts cost O(V) extra work, plus browser measurement.

### Extents of root nodes

- For flat, visible root nodes, the default can translate the whole arrangement into coordinate extents when one shared translation fits and keeps nodes apart.
- For separated rows with uniform height in each row, it can also place nodes inside individual extents in their original order, keeping at least the original gaps when possible.
- Without that proof (nested groups, unmeasurable nodes, incompatible extents), the existing layout is kept. Those cases can still overlap after extent clamping.

### Children inside frames

For expanded built-in groups whose visible direct non-group children have `parent` or tuple extents, the default can place children inside each measured frame below its header.

| Rule | Detail |
| --- | --- |
| Measuring | Independent groups are measured together. A group flip keeps other pinned groups |
| Mixed extents | `parent` and tuple extents may be mixed. If rows do not fit, children stack vertically in input order |
| Group flip | Auto group flip uses the same placement for this direct-child case and keeps the header anchor and outside pinned nodes |
| Integer coordinates | When fractional geometry needs integers, placement is used only if the rounded coordinates still satisfy the extents and avoid overlaps |
| Fractional sizes | Require zero origins and native frame, border and visual bounds that pass geometry checks |
| Zoom not a power of two | Also requires horizontal, untransformed layout and native `ResizeObserver` border-box measurements. When browser layout rounds the initial coordinates, it requires matching absolute positioning and zero margins in the shared containing block |

At zoom levels that are not exact powers of two:

- The canvas observes border boxes before proposing the layout and again after the commit. The layout transaction stays synchronous.
- The canvas waits for verification before fitting, emitting `layoutApplied` or reporting a committed `onLayoutOutcome`.
- A post-commit geometry failure, including CSS that shifts the placement into an overlap, reports an error and keeps the changes already applied.
- A controlled host that accepts a deferred proposal later owns validation of that commit.
- More complex hierarchies, pinned and group-flip layouts, unsupported origins or CSS, missing initial measurements and incompatible extents use their existing paths and may overlap after clamping.

## Host-owned group flip

When the host expands or collapses a group itself, it measures the current headers before accepting the next graph.

```ts
import { createWorkflowGridLayout, createWorkflowLayeredLayout, type WorkflowCanvas, type WorkflowCanvasGraph } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
declare const nextGraph: WorkflowCanvasGraph;
declare const groupId: string;
declare const requestId: number;
declare const signal: AbortSignal;
declare function hostAccepts(graph: WorkflowCanvasGraph): boolean;

const lease = canvas.prepareGroupFlipLayout(nextGraph, [groupId]);
try {
  const options = { pinned: lease.plan.pinned, headerAnchors: lease.plan.headerAnchors, headerOffset: lease.headerOffset };
  let positions;
  try {
    positions = await createWorkflowLayeredLayout(options)(lease.plan.graph, { direction: 'down', signal });
  } catch (error) {
    if (signal.aborted || !lease.isCurrent()) throw error;
    positions = await createWorkflowGridLayout(options)(lease.plan.graph, { direction: 'down', signal });
  }
  const byId = new Map(positions.map(position => [position.id, position]));
  const result = { ...lease.plan.graph, nodes: lease.plan.graph.nodes.map(node => ({ ...node, ...byId.get(node.id) })) };
  if (!signal.aborted && lease.isCurrent() && hostAccepts(result)) canvas.applyGroupLayout(requestId, result);
} finally {
  lease.dispose();
}
```

| Lease part | Meaning |
| --- | --- |
| `plan.graph`, `plan.pinned`, `plan.headerAnchors` | Input for the layered or grid adapter |
| `headerOffset(node, size)` | Header point relative to `node.position` at the size the adapter produced |
| `isCurrent()` | Check it immediately before accepting and applying the result |
| `dispose()` | Call it in `finally` |
| `frameHeaders` | Header sizes captured when `captureFrameHeaders: true` |

- The canvas measures mounted built-in headers and the resulting frame without opening another canvas.
- A graph change or captured header geometry change invalidates the lease.
- The host controls acceptance, history and any fallback to grid.
- No graph-size limit is imposed.

### Header measurement options

| Option of `prepareGroupFlipLayout` | Use |
| --- | --- |
| `measureHeader(node, size)` | Required for custom group or icon renderers, embedded media, unmeasurable headers or changed header content. Returns the offset relative to `node.position` including origin. Overrides the built-in measurement |
| `isCurrent()` | Invalidate the lease when your CSS or renderer geometry can change independently of the graph |
| `captureFrameHeaders` | Capture header sizes once for frame growth |
| `measureFrameHeader(node)` | Actual header width and height for an unmounted or custom header. A missing measurement is a layout error |

Automatic clone measurement checks the mounted header against its clone at the captured size. It cannot prove arbitrary width-dependent host CSS or resources at other sizes; use `measureHeader` for those.

### Frame growth

- Opt in on the layered or tree adapter with `frameGrowth: { headers: lease.frameHeaders }`.
- It reserves routed lane room and can shift frame-local child coordinates while keeping pinned frame content in place. Header anchors take precedence.
- Check `lease.isCurrent()` before applying the result, including after a deferred controlled proposal.
- The default adapter keeps pinned parent-relative positions and does not use this policy.

| `frameGrowth.mode` | Effect |
| --- | --- |
| `'grow-only'` (default) | Keeps the existing frame size |
| `'fit-content'` | Recalculates expanded frames around their measured header, visible children and lane clearance; frames may shrink. Collapsed and hidden groups keep their size |

The resulting size is a layout proposal and follows your normal acceptance and history policy.

`planWorkflowGroupFlipLayout` stays available for independently measured hosts. It takes a next graph, visible IDs, flipped IDs and committed positions with measured header offsets. Pass its pins and anchors to the adapter with a matching `headerOffset`.

## Staged columns

```ts
import { layoutWorkflowStaged, type WorkflowCanvasGraph } from '@beehexa/graphkit';

declare const graph: WorkflowCanvasGraph;
const laidOut = await layoutWorkflowStaged(
  { graph, stages: graph.nodes.map((node, index) => ({ id: node.id, stage: index % 3 })) },
  { pinned: new Set(['start']) },
);
```

| Rule | Detail |
| --- | --- |
| Columns | Each node goes in its supplied stage column, left to right. A missing or invalid stage is rejected |
| Alignment | Inside each cluster with no pinned node, every column is ordered by its layout neighbours, and each node sits as close as the 56 px column gap allows to the mean of its neighbours, so a target is level with its source |
| `layout: false` edges | Join clusters but never move a node |
| Packing | Clusters are packed into shelves about one view wide, so many small clusters read down like a list |
| Pinned clusters | Never move as a whole. Pinned nodes keep their positions and anchor their neighbours, which line up with them and never come within 56 px of a pinned node. Shelves start at that cluster's top-left corner and pass around it, 40 px clear |
| `size(node)` | Node size; defaults to the node's `width` and `height`, else 240 × 72 |
| Determinism | The same input always gives the same output |

`layoutWorkflowFallbackGrid(graph, pinned)` keeps the pinned nodes and places every other node below them in a grid.

## Two-level hierarchy

`layoutWorkflowHierarchy(input, options)` lays out cards that hold frames that hold member cards.

- Top-level cards are placed left to right by the layered layout, with connected components packed as clusters.
- Each expandable card can hold frames, and frames hold member cards. Further members can sit directly in the card.
- Open frames and members stack inside the card, each starting below a measured header (`headers`) when one is supplied.
- An edge with a `sourceSite` or `targetSite` is drawn from or to the deepest drawn ancestor of that child. Edges between children are drawn when both ends are visible.
- Groups and frames get the `wf-group` type (`groupType`) and lose their card `style`.
- `cardWidth`, `cardHeight` and `gap` default to 240, 64 and 16.

## Ports for layered flows

`withWorkflowPorts(nodes, edges, direction, heights)` pins an edge between adjacent layers to the flow sides: bottom to top going down, right to left going right. An edge that skips a layer leaves from the side its target lies on and is ordered last, so it takes the outer input slot.

## Force layout

| Rule | Detail |
| --- | --- |
| `size(node)` | Optional synchronous callback for host-measured border-box sizes, also accepted by the tree and layered adapters. Each visible node's size is read once per run. Without it, graph dimensions or defaults are used |
| Measured sizes | Guide placement and are not written to the graph, except when a group must actually grow. Snapshot and validate measurements before applying the result, because styles can change during async layout |
| Extents | Explicit coordinate extents of movable nodes are honoured in parent-local coordinates. Constrained placement considers contact positions and reports remaining overlaps through `onDiagnostic` |
| Pinned positions | Stay host-owned |
| Oversized nodes | A node larger than its extent has no fully contained position. The adapter follows the hierarchy's finite clamp and does not claim containment |
| Cost | Constrained placement is worst-case O(N log N) per node among N placed siblings. The unconstrained spatial-hash path is unchanged |
| Cross-group edges | Attract the two sibling frames in their deepest shared container. A frame-to-descendant edge has no sibling pair. Hidden descendants and dangling edges exert no force |

## Animate a layout

`createWorkflowLayoutTransition` with `canvas.beginLayoutPreview` animates an accepted layout without writing intermediate frames to graph state.

1. Pass the controller's cancellation signal and validity check to the transition.
2. Release the finished preview before its single graph commit.
3. Wrap that commit in your history transaction when needed.

- Reduced motion skips intermediate frames. For reduced-motion changes during a preview, see [Accessibility](accessibility.md#reduced-motion).
- User gestures, graph or geometry-policy changes, export and disposal cancel an active preview.
