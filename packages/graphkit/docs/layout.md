# Layout

Arrange the nodes of a graph automatically, in layers, columns or groups, while nodes the user placed stay where they are.

| Item | Detail |
| --- | --- |
| Use it when | Your graph has no positions yet, or the user wants a tidy arrangement |
| Entry point | The dock's Auto layout button, or `autoRelayout: true` in the canvas options |
| Without a live canvas | Layout adapters such as `createWorkflowLayeredLayout`, and `layoutWorkflowStaged` |
| Bounded context | [Layout](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Groups and frames](groups.md), [Edge routing](routing.md), [Graph data](graph-data.md) |

A layout adapter is a function that takes a graph snapshot and returns node positions. The canvas proposes the result through its graph state, so a [controlled](graph-data.md#control-the-graph-from-your-store) app decides whether it is applied.

## Guides

### Arrange nodes in layers

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md). This guide creates the canvas with extra options.

1. Create the canvas with `autoRelayout`. Layout runs once the canvas is ready, and again when the visible graph changes. `onLayoutOutcome` reports each result.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     autoRelayout: true,
     viewerActions: {
       onLayoutOutcome: (outcome) => console.log(`Layout ${outcome}`),
     },
   });
   ```

2. Optional: fix the layer of a node with `layer`, a non-negative integer. Other nodes get a layer from their predecessors.

   ```ts
   // main.ts
   canvas.setGraph({
     ...graph,
     nodes: graph.nodes.map((node, index) => ({ ...node, layer: index })),
   });
   ```

3. Listen for each finished layout.

   ```ts
   // main.ts
   canvas.on('layoutApplied', ({ first, fallback }) => {
     console.log(first ? 'First layout' : 'Layout', { fallback });
   });
   ```

**Result:** nodes sit in layers that follow the edges, and edges route around them. The dock's Auto layout button runs the same layout on demand.

### Keep a dragged node in place during layout

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md). This guide creates the canvas with extra options.

1. Keep a map of the positions the user chose.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const pinned = new Map<string, { x: number; y: number }>();
   ```

2. Create the canvas with `initialPositions`. The canvas reads the getter before every built-in layout.

   ```ts
   // main.ts
   const canvas = createWorkflowCanvas(host, graph, {
     initialPositions: () => pinned,
   });
   ```

3. Record each node the user drops.

   ```ts
   // main.ts
   canvas.on('nodeDragStop', ({ nodes }) => {
     for (const node of nodes) pinned.set(node.id, { ...node.position });
   });
   ```

4. Click Auto layout in the dock.

**Result:** the nodes the user dropped stay where they are, and the layout arranges every other node around them.

### Run a layout adapter yourself

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Create an adapter with the spacing you want.

   ```ts
   // arrange.ts
   import { createWorkflowLayeredLayout } from '@beehexa/graphkit';

   const layered = createWorkflowLayeredLayout({ nodeGap: 80, layerGap: 120 });
   ```

2. Run it on the committed graph. The signal lets you cancel a slow run.

   ```ts
   // arrange.ts
   const controller = new AbortController();
   const positions = await layered(canvas.graphState.getSnapshot(), {
     signal: controller.signal,
     direction: 'right',
   });
   ```

3. Apply the positions.

   ```ts
   // arrange.ts
   const byId = new Map(positions.map((item) => [item.id, item]));
   const current = canvas.getSnapshot();
   canvas.setGraph({
     ...current,
     nodes: current.nodes.map((node) => ({ ...node, ...byId.get(node.id) })),
   });
   ```

**Result:** the graph flows left to right with your spacing. Swap in `createWorkflowTreeLayout`, `createWorkflowGridLayout` or `createForceLayoutAdapter` the same way.

### Replace the Auto layout action

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md). This guide creates the canvas with extra options.

1. Create the canvas with your own `relayout`. Automatic requests pass a `signal`.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     createWorkflowGridLayout,
   } from '@beehexa/graphkit';

   const grid = createWorkflowGridLayout({ gap: 40 });
   const canvas = createWorkflowCanvas(host, graph, {
     viewerActions: {
       relayout: async (context) => {
         const signal = context?.signal ?? new AbortController().signal;
         const snapshot = canvas.graphState.getSnapshot();
         const positions = await grid(snapshot, { signal, direction: 'down' });
         if (signal.aborted) return;
         const byId = new Map(positions.map((item) => [item.id, item]));
         const nodes = snapshot.nodes.map((node) => ({
           ...node,
           ...byId.get(node.id),
         }));
         canvas.setGraph({ ...snapshot, nodes });
       },
     },
   });
   ```

2. Click Auto layout in the dock.

**Result:** the Auto layout button runs your grid layout, and a cancelled request writes nothing.

### Place nodes in stage columns

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Give every node a stage number. Each node needs exactly one.

   ```ts
   // staged.ts
   import { layoutWorkflowStaged } from '@beehexa/graphkit';

   const current = canvas.getSnapshot();
   const stages = current.nodes.map((node) => ({
     id: node.id,
     stage: node.layer ?? 0,
   }));
   ```

2. Lay out the graph. Pinned nodes keep their positions.

   ```ts
   // staged.ts
   const laidOut = await layoutWorkflowStaged(
     { graph: current, stages },
     { pinned: new Set(['start']) },
   );
   ```

3. Show the result.

   ```ts
   // staged.ts
   canvas.setGraph(laidOut);
   ```

**Result:** each node sits in its stage column, left to right, level with the neighbours it connects to.

| Node | What the staged layout does |
| --- | --- |
| Hidden, or inside a collapsed group | Keeps its position and is left out of alignment and packing |
| Group and its children | Always laid out and packed together, even when no edge joins them; the group keeps any size the layout grew it to, and its children keep their positions inside it |
| Custom `origin` | Packed by its real box, so it never overlaps a neighbour |

### Lay out cards that hold frames

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Describe the top-level cards and their edges. `sourceSite` names the child the edge really starts at.

   ```ts
   // hierarchy.ts
   import { layoutWorkflowHierarchy } from '@beehexa/graphkit';

   const origin = { x: 0, y: 0 };
   const nodes = [
     { id: 'order', label: 'Order', position: origin },
     { id: 'ship', label: 'Ship', position: origin },
   ];
   const edges = [
     { id: 'order-ship', source: 'order', target: 'ship', sourceSite: 'pay' },
   ];
   ```

2. Describe what each expandable card holds: frames, and the member cards inside them.

   ```ts
   // hierarchy.ts
   const checks = { id: 'checks', label: 'Checks', position: origin };
   const pay = { id: 'pay', label: 'Pay', position: origin };
   const groups = new Map([
     ['order', { frames: [{ node: checks, members: [pay] }] }],
   ]);
   ```

3. Lay out the open cards and frames, then show the result.

   ```ts
   // hierarchy.ts
   const laidOut = await layoutWorkflowHierarchy({
     nodes,
     edges,
     groups,
     expanded: ['order', 'checks'],
   });
   canvas.setGraph(laidOut);
   ```

**Result:** "Order" holds the "Checks" frame with "Pay" inside it, and the edge to "Ship" starts at "Pay".

### Lay out a group the user expanded

**Before you start:** you have a `canvas` with groups from [Groups and frames](groups.md#show-nodes-inside-a-collapsible-group). Your app applies toggles itself.

1. Write the function that builds the next graph with the group flipped.

   ```ts
   // group-flip.ts
   import {
     createWorkflowGridLayout,
     createWorkflowLayeredLayout,
     type WorkflowCanvasGraph,
     type WorkflowCanvasGroupFlipMeasurement,
   } from '@beehexa/graphkit';

   function flipped(id: string, expanded: boolean): WorkflowCanvasGraph {
     const current = canvas.getSnapshot();
     const nodes = current.nodes.map((node) =>
       node.id === id && node.group
         ? { ...node, group: { ...node.group, expanded } }
         : node,
     );
     return { ...current, nodes };
   }
   ```

2. Write the function that lays out the plan with the layered adapter, and falls back to the grid adapter.

   ```ts
   // group-flip.ts
   type Lease = WorkflowCanvasGroupFlipMeasurement;

   async function place(lease: Lease, signal: AbortSignal) {
     const options = {
       pinned: lease.plan.pinned,
       headerAnchors: lease.plan.headerAnchors,
       headerOffset: lease.headerOffset,
       ...(lease.frameHeaders
         ? { frameGrowth: { headers: lease.frameHeaders } }
         : {}),
     };
     const context = { direction: 'down' as const, signal };
     try {
       return await createWorkflowLayeredLayout(options)(
         lease.plan.graph,
         context,
       );
     } catch (error) {
       if (signal.aborted || !lease.isCurrent()) throw error;
       return createWorkflowGridLayout(options)(lease.plan.graph, context);
     }
   }
   ```

3. Write the flip: capture headers, lay out, check the lease and apply. Dispose the lease in `finally`.

   ```ts
   // group-flip.ts
   async function flip(id: string, expanded: boolean, requestId: number) {
     const next = flipped(id, expanded);
     const lease = canvas.prepareGroupFlipLayout(next, [id], {
       captureFrameHeaders: true,
     });
     try {
       const signal = new AbortController().signal;
       const positions = await place(lease, signal);
       const byId = new Map(positions.map((item) => [item.id, item]));
       const nodes = lease.plan.graph.nodes.map((node) => ({
         ...node,
         ...byId.get(node.id),
       }));
       if (lease.isCurrent()) {
         canvas.applyGroupLayout(requestId, { ...lease.plan.graph, nodes });
       }
     } finally {
       lease.dispose();
     }
   }
   ```

4. Run the flip for each toggle request.

   ```ts
   // group-flip.ts
   canvas.on('groupToggle', ({ id, expanded, requestId }) => {
     void flip(id, expanded, requestId);
   });
   ```

**Result:** the group opens or closes, its header stays in place, nodes outside it do not move, and frames grow to fit their children.

### Animate a layout

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Create a frame scheduler from animation frames.

   ```ts
   // animated-layout.ts
   import {
     createWorkflowLayeredLayout,
     createWorkflowLayoutController,
     createWorkflowLayoutTransition,
     type WorkflowCanvasNode,
   } from '@beehexa/graphkit';

   const frames = {
     now: () => performance.now(),
     request: (callback: (time: number) => void) =>
       requestAnimationFrame(callback),
     cancel: (handle: unknown) => cancelAnimationFrame(handle as number),
   };
   const box = (node: WorkflowCanvasNode) => ({
     id: node.id,
     ...node.position,
     width: node.width ?? 240,
     height: node.height ?? 48,
   });
   ```

2. Create a layout controller whose `preview` moves the nodes from the old to the new positions.

   ```ts
   // animated-layout.ts
   const controller = createWorkflowLayoutController({
     state: canvas.graphState,
     adapters: { layered: createWorkflowLayeredLayout() },
     request: () => 'accept',
     preview: async (plan, context) => {
       const session = canvas.beginLayoutPreview(() => controller.cancel());
       const transition = createWorkflowLayoutTransition(frames, {
         preview: (frame) => session.update(frame),
         clear: () => session.clear(),
       });
       const result = await transition.start({
         from: plan.before.nodes.map(box),
         to: plan.after.nodes.map(box),
         duration: 250,
         reducedMotion: canvas.isReducedMotion(),
         signal: context.signal,
         isCurrent: context.isCurrent,
       });
       return {
         outcome: result.outcome,
         release: () => {
           result.release();
           transition.destroy();
           session.clear();
         },
       };
     },
   });
   ```

3. Run the layout.

   ```ts
   // animated-layout.ts
   const outcome = await controller.run('layered', { direction: 'right' });
   ```

**Result:** nodes glide to their new places in 250 ms, then the graph commits once. With reduced motion they jump straight to the end.

### Pin edges to the flow sides

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md), laid out from top to bottom.

1. Compute port sides for the laid-out nodes.

   ```ts
   // ports.ts
   import { withWorkflowPorts } from '@beehexa/graphkit';

   const current = canvas.getSnapshot();
   const edges = withWorkflowPorts(current.nodes, current.edges, 'down');
   ```

2. Show the graph with the new edges.

   ```ts
   // ports.ts
   canvas.setGraph({ ...current, edges });
   ```

**Result:** each edge between adjacent layers leaves the bottom of its source and enters the top of its target.

## How it works

```mermaid
flowchart LR
  Trigger[Auto layout button or autoRelayout] --> Layered[Layered adapter]
  Layered -->|adapter fails| Grid[Grid adapter]
  Layered --> Proposal[Proposal through graph state]
  Grid --> Proposal
  Proposal -->|uncontrolled, or your app syncs| Commit[Commit]
  Commit --> Event[layoutApplied event]
  Proposal -->|controlled, deferred| Later[Your app decides later]
```

The built-in Auto layout measures each node's rendered border box, restoring culled nodes first. Without measurements it uses the graph size or a default.

A newer request cancels the one in progress. A layout whose measurements went stale is rejected before it is published, so it never applies over a newer graph.

## Reference

### Layouts

| Layout | Function | Best for |
| --- | --- | --- |
| Layered (default Auto layout) | `createWorkflowLayeredLayout(options)` | Directed flows in layers, with groups |
| Tree | `createWorkflowTreeLayout(options)` | Trees; takes the same options as layered |
| Grid | `createWorkflowGridLayout(options)` | A safe fallback with pinned nodes and groups |
| Force | `createForceLayoutAdapter(options)` | Undirected or organic graphs |
| Stage columns | `layoutWorkflowStaged(input, options)` | Nodes that each have a known stage number |
| Fallback grid | `layoutWorkflowFallbackGrid(graph, pinned)` | Keep pinned nodes and grid the rest below them |
| Two-level hierarchy | `layoutWorkflowHierarchy(input, options)` | Cards that hold frames that hold member cards |

An adapter has the type `WorkflowLayoutAdapter`: `(snapshot, { signal, direction }) => positions`. `direction` is `'down'` or `'right'`; each position is `{ id, position, width?, height? }`.

### Canvas options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `autoRelayout` | `boolean` | `false` | Lays out once the canvas is ready, and after visible topology or jump policy changes |
| `initialPositions` | Map, promise, or getter of either | none | Parent-relative positions kept fixed on each built-in layout. A group's value is its header point |
| `hint` | `(nodes, edges) => Set` | `layoutHint` | Edges to leave out of placement when jumps are on |
| `viewerActions.relayout` | `(context?) => void \| Promise<void>` | built-in | Replaces the Auto layout action |
| `viewerActions.layoutTransaction` | `(operation) => outcome` | none | Wraps the synchronous commit, for example in history |
| `viewerActions.onLayoutOutcome` | `(outcome) => void` | none | Receives `committed`, `proposed` or `cancelled` |

The node field `layer` sets a fixed stage for the default layered layout. A missing or invalid value leaves the stage inferred.

### Events

| Event | Payload | When |
| --- | --- | --- |
| `layoutApplied` | `{ first, fallback, anchor }` | After a canvas-owned layout commits, or after an accepted group layout |

`first` is `true` for the first such commit, not for mount. `fallback` is `true` when the grid adapter ran. `anchor` is the group ID for a group layout, otherwise `null`.

### Canvas methods

| Method | Returns | Description |
| --- | --- | --- |
| `prepareGroupFlipLayout(next, flippedIds, options?)` | Group flip lease | Captures group headers before you accept a flip |
| `applyGroupLayout(requestId, graph)` | `boolean` | Applies your graph for a toggle request; see [Groups](groups.md#expand-and-collapse-a-group) |
| `beginLayoutPreview(onCancel)` | `{ update(frame), clear() }` | Shows temporary geometry without changing the graph |

### Layered and tree options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `nodeGap` | `number` | `56` | Space between nodes in a layer |
| `layerGap` | `number` | `56` | Space between layers |
| `groupPadding` | `number` | `16` | Space inside a group frame |
| `size(node)` | `{ width, height }` | node size, else 240 × 48 | Measured size of a node, read once per run |
| `pinned` | `Set<string>` | none | Nodes that keep their parent-relative position |
| `headerAnchors`, `headerOffset` | Map, function | none | Header points that a group flip keeps in place |
| `headerBottom` | `Map<string, number>` | none | Lower header edge per group, in parent coordinates |
| `stage(node)` | `number \| undefined` | none | A fixed non-negative integer stage; unstaged nodes follow their predecessors. Auto layout passes `node.layer` |
| `components` | `'together'` or `'cluster'` | `'together'` | `'cluster'` packs connected components apart |
| `edgeParticipates(edge)` | `boolean` | all edges | Excluded edges still join clusters and infer stages |
| `frameGrowth` | `{ headers, headerGap?, mode? }` | none | Grows frames around their children; `headerGap` defaults to 12 |
| `parentPolicy` | `'workflow'` or `'any-node'` | `'workflow'` | Which nodes may be parents |

### Frame growth modes

| `frameGrowth.mode` | Effect |
| --- | --- |
| `'grow-only'` (default) | Keeps the existing frame size and only grows it |
| `'fit-content'` | Fits expanded frames around header, visible children and lane clearance; frames may shrink. Collapsed and hidden groups keep their size |

### Grid, force and other options

| Function | Options and defaults |
| --- | --- |
| `createWorkflowGridLayout` | `gap` 56, `groupPadding` 16, `groupHeaderHeight` 48, `headerHeight(node)`, `size(node)`, `pinned`, `headerAnchors`, `headerOffset` |
| `createForceLayoutAdapter` | `iterations` 80, `gap` 16, `pinned` as an array, `size(node)`, `onDiagnostic` for overlaps |
| `layoutWorkflowStaged` | `pinned`, `size(node)` (node size, else 240 × 72), `signal` |
| `layoutWorkflowHierarchy` | `direction` `'right'`, `cardWidth` 240, `cardHeight` 64, `gap` 16, `headers`, `groupType` `'wf-group'`, `signal` |
| `withWorkflowPorts(nodes, edges, direction, heights?, options?)` | `defaultHeight` 72, `defaultWidth` 280, `layerGap` 56 |

### Group flip lease

| Part | Description |
| --- | --- |
| `plan.graph`, `plan.pinned`, `plan.headerAnchors` | Input for the layered or grid adapter |
| `headerOffset(node, size)` | Header point relative to `node.position` at the size the adapter produced |
| `frameHeaders` | Header sizes, when you pass `captureFrameHeaders: true` |
| `isCurrent()` | Check it right before you apply the result |
| `dispose()` | Call it in `finally` |

| Option of `prepareGroupFlipLayout` | Description |
| --- | --- |
| `measureHeader(node, size)` | Your header offset, relative to `node.position` including origin. Overrides the built-in measurement |
| `captureFrameHeaders` | Captures header sizes once, for frame growth |
| `measureFrameHeader(node)` | Header width and height for an unmounted or custom header |
| `isCurrent()` | Invalidates the lease when your CSS or renderer geometry changes apart from the graph |

### Layout controller and transition

| Function | Members |
| --- | --- |
| `createWorkflowLayoutController(options)` | Options `state`, `adapters`, `request`, `apply`, `transact`, `preview`, `onApplied`, `onError`. Returns `run(name, { fallback?, direction? })`, `cancel()`, `dispose()` |
| `createWorkflowLayoutTransition(scheduler, host)` | `start({ from, to, duration?, ease?, reducedMotion?, signal?, isCurrent })`, `finishToEnd()`, `cancel()`, `destroy()` |

The transition's `duration` defaults to 0. A finished preview stays visible until `release()`; the controller releases it before its single commit.

### Other exports

| Export | Description |
| --- | --- |
| `layoutHint` | The built-in hint: edges to leave out of placement |
| `hintedEdges(nodes, edges, hint)` | Applies a hint while protecting edges that must stay placement constraints |
| `planWorkflowGroupFlipLayout(input)` | Flip plan for a host that measures headers itself |
| `resolveWorkflowGroupHeaderAnchor(node, size, anchor, measure)` | Header anchor after the layout sized the frame |
| `mergeWorkflowInitialPositions(plan, initial)` | Adds saved positions to a flip plan as pins and anchors |

## Limits and errors

### Auto layout

| Condition | Result | What to do |
| --- | --- | --- |
| The layered adapter fails | Reports `LAYOUT_FALLBACK` through the `error` event, then runs the grid adapter | Read `fallback` in `layoutApplied` |
| The grid adapter also fails | Reports an error | Check the diagnostic message |
| `initialPositions` fails to load or has an invalid point | Reports a layout error and uses the grid fallback | Return finite points |
| `initialPositions` names an unknown node | Ignored | Nothing |
| You pass no `initialPositions` | No node is pinned, except positions kept by an automatic group flip | Pass the positions to keep |
| A newer request starts | The running layout is cancelled | Nothing |
| Jumps or default-edge policy change during a layout | The running default layout is cancelled | Nothing |
| Measurements went stale | The layout is rejected before publishing | A controlled app's synced changes stay |
| A controlled app defers the proposal | No `layoutApplied` event | Validate the proposal before a later sync |
| A custom `relayout` fails | Calls `viewerActions.onError`, else reports `VIEWER_ACTION_FAILED` | Handle the error in `onError` |
| A custom `relayout` ignores its `signal` | It can finish after a newer request or destroy | Guard your own async writes |

### Layout hints and jumps

| Condition | Result | What to do |
| --- | --- | --- |
| Jumps are on | The hint leaves chosen edges out of placement; they still route | Pass `hint` to change the choice |
| Main arrows, `jump: false` edges, edges between staged nodes | Always placement constraints | Nothing |
| Overlay edges with `layout: false` | Not passed to the hint | Nothing |
| The graph has 12 nodes or fewer | The built-in hint picks no edges; layout still runs | Nothing |
| Jumps are turned off | The next layout uses no hint | Nothing |

### Groups and extents

| Condition | Result | What to do |
| --- | --- | --- |
| An expanded group has a measurable, untransformed header | Children start below the header and the group grows | Nothing |
| A header changes while the layout applies | The proposal can fail after your changes applied | Lay out again |
| Header capture fails during an automatic expand or collapse | The graph change stays and `AUTO_LAYOUT_GROUP_MEASUREMENT_FAILED` is reported | Lay out again |
| Pinned children with tuple or `parent` extents | Direct children can stack in input order, pins kept | Nothing |
| Flat root nodes with extents | One shared shift, or row placement in original order when rows fit | Nothing |
| Nested groups, unmeasurable nodes or incompatible extents | The existing layout is kept and may overlap after clamping | Simplify the extents |
| Children with extents inside measured frames | Placed below the header; rows that do not fit stack vertically | Nothing |
| Fractional geometry that needs integers | Used only if rounded positions still fit and do not overlap | Nothing |
| Fractional sizes | Need zero origins and frame geometry that passes checks | Use whole pixels |
| Zoom is not a power of two | Needs horizontal, untransformed layout and `ResizeObserver` measurements; checked again after commit | Nothing |
| A geometry check fails after commit | Reports an error and keeps the applied changes | Lay out again |
| Header work for groups | Costs O(V) extra work plus browser measurement | Nothing |

### Group flip

| Condition | Result | What to do |
| --- | --- | --- |
| The graph or a captured header changes | The lease is no longer current | Check `isCurrent()` before you apply, also after a deferred proposal |
| A custom group renderer, icon or media header | The built-in measurement cannot prove it | Pass `measureHeader` |
| Header CSS depends on width | Clone measurement checks only the captured size | Pass `measureHeader` |
| `measureFrameHeader` returns nothing | Layout error | Return the header size |
| The default adapter with pins | Keeps pinned positions and ignores frame growth | Use your own flip for frame growth |
| Graph size | No limit | Nothing |

### Force and stage columns

| Condition | Result | What to do |
| --- | --- | --- |
| Measured sizes change during an async layout | The result can be stale | Snapshot and check sizes before you apply |
| A node is larger than its extent | No fully contained position; it is clamped | Enlarge the extent |
| Siblings still overlap after force placement | `onDiagnostic` reports the first pair | Increase `gap` or `iterations` |
| Force placement with extents | Worst case O(N log N) per node among N siblings | Nothing |
| Hidden descendants and dangling edges | Exert no force | Nothing |
| A stage is missing, invalid or duplicated | `layoutWorkflowStaged` rejects | Give each node exactly one stage |
| A size is not positive, or the signal aborted | `layoutWorkflowStaged` rejects | Fix the size, or ignore the cancellation |

Stage columns keep a 56 px gap and pack clusters into shelves about 1800 px wide, 40 px apart. Pinned clusters never move as a whole, and the same input always gives the same output.

### Animation

| Condition | Result | What to do |
| --- | --- | --- |
| A user gesture, graph or geometry-policy change, export or destroy | Cancels the active preview | Nothing |
| `beginLayoutPreview` during a drag, resize or connection | Throws | Wait for the gesture to end |
| Reduced motion | Skips the frames | See [Accessibility](accessibility.md) |

## Related

- [Groups and frames](groups.md): group toggles and reparenting.
- [Edge routing](routing.md): how edges travel after layout.
- [Controls and panels](controls-and-panels.md): the dock with the Auto layout button.
- [API reference](api-reference.md#layout): every Layout method, event and export.
