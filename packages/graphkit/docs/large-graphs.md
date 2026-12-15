# Large graphs

Keep a canvas with many nodes responsive by rendering only what the user can see, and show a big graph quickly on first load.

| Item | Detail |
| --- | --- |
| Use it when | The graph has so many nodes that panning or the first render feels slow |
| Entry point | `onlyRenderVisibleElements: true` with a `culling` capability, or `progressive` with host geometry |
| Without a live canvas | `createWorkflowProgressiveMount` and `createWorkflowProgressiveClock` |
| Bounded context | [Presentation](concepts.md#bounded-contexts) |
| FSD layer | app |
| Related | [Export to PNG](export.md), [Custom renderers](renderers.md), [Layout](layout.md) |

Both features are opt-in and need your app to vouch for geometry the canvas cannot see. When it cannot, the canvas keeps every element connected and renders everything.

## Guides

### Render only the visible part of a large graph

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md). This guide creates the canvas with extra options.

[Viewport culling](concepts.md#glossary) detaches nodes and edges outside the viewport from the live DOM. Your app supplies their bounds and a stage that rebuilds the full scene for PNG export.

1. Write the export stage. It copies the canvas into a hidden, same-origin frame and puts the detached nodes and edges back.

   ```ts
   // culling-stage.ts
   import type { WorkflowCanvasCullingCapability } from '@beehexa/graphkit';

   type Stage = WorkflowCanvasCullingCapability['stage'];

   export const stage: Stage = async (context) => {
     const { root, detached, detachedEdges, signal } = context;
     const frame = document.createElement('iframe');
     frame.setAttribute('sandbox', 'allow-same-origin');
     frame.setAttribute('aria-hidden', 'true');
     frame.style.cssText =
       'position:fixed;left:-10000px;top:0;pointer-events:none;' +
       `width:${root.clientWidth}px;height:${root.clientHeight}px`;
     document.body.append(frame);
     try {
       const doc = frame.contentDocument!;
       for (const { name, value } of document.documentElement.attributes) {
         doc.documentElement.setAttribute(name, value);
       }
       for (const style of document.querySelectorAll('style')) {
         doc.head.append(doc.importNode(style, true));
       }
       const copy = doc.importNode(root, true);
       doc.body.append(copy);
       const scene = copy.querySelector<HTMLElement>('[data-workflow-scene]');
       if (!scene) throw new Error('The staged scene is missing.');
       const nodes = new Map(detached.map((item) => [item.id, item.element]));
       const nodeProxies = scene.querySelectorAll<HTMLElement>(
         '[data-workflow-culling-proxy]',
       );
       for (const proxy of nodeProxies) {
         const element = nodes.get(proxy.dataset.workflowCullingProxy ?? '');
         if (!element) throw new Error('A staged node is missing.');
         proxy.replaceWith(doc.importNode(element, true));
       }
       const edges = new Map(
         detachedEdges.map((item) => [
           item.id,
           new Map(item.parts.map((part) => [part.name, part.element])),
         ]),
       );
       const edgeProxies = scene.querySelectorAll<SVGElement>(
         '[data-workflow-culling-edge-proxy]',
       );
       for (const proxy of edgeProxies) {
         const { workflowCullingEdgeProxy: id, workflowCullingEdgePart: part } =
           proxy.dataset;
         const element = edges.get(id ?? '')?.get(part ?? '');
         if (!element) throw new Error('A staged edge part is missing.');
         proxy.replaceWith(doc.importNode(element, true));
       }
       signal.throwIfAborted();
       return { scene, dispose: () => frame.remove() };
     } catch (error) {
       frame.remove();
       throw error;
     }
   };
   ```

2. Keep a revision token and a list of invalidation listeners. Bump the token whenever the theme or fonts change.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     type WorkflowCanvasCullingCapability,
   } from '@beehexa/graphkit';
   import { stage } from './culling-stage';

   let revision = 0;
   const listeners = new Set<() => void>();
   const invalidate = () => {
     revision++;
     for (const listener of [...listeners]) listener();
   };
   document.fonts.addEventListener('loadingdone', invalidate);
   ```

3. Describe the capability. `nodeBounds` grows each box by its shadow's reach, so default cards, which have shadows, still leave the DOM. It returns `null` only for visuals it cannot vouch for, such as a CSS filter.

   ```ts
   // main.ts
   // The farthest any outer shadow paints past the box, in screen pixels.
   const shadowReach = (value: string): number => {
     if (value === 'none') return 0;
     let reach = 0;
     for (const shadow of value.split(/,(?![^(]*\))/)) {
       if (/\binset\b/.test(shadow)) continue;
       const [x = 0, y = 0, blur = 0, spread = 0] = (
         shadow.replace(/\([^)]*\)/g, '').match(/-?[\d.]+px/g) ?? []
       ).map(parseFloat);
       const offset = Math.max(Math.abs(x), Math.abs(y));
       reach = Math.max(reach, offset + blur + spread);
     }
     return reach;
   };
   // Measure the hover shadow once from a probe card.
   const probe = document.createElement('div');
   probe.style.boxShadow =
     'var(--graphkit-node-shadow-hover, var(--bh-elevation-shadow-overlay))';
   host.append(probe);
   const hoverShadowReach = shadowReach(getComputedStyle(probe).boxShadow);
   probe.remove();

   const culling: WorkflowCanvasCullingCapability = {
     revision: () => revision,
     canCapture: () => true,
     subscribeInvalidation: (listener) => {
       listeners.add(listener);
       return () => listeners.delete(listener);
     },
     nodeBounds: (_node, element) => {
       const style = getComputedStyle(element);
       if (style.filter !== 'none') return null;
       const rect = element.getBoundingClientRect();
       if (!(rect.width > 0 && rect.height > 0)) return null;
       // Shadow lengths are in flow units, because the scene is scaled.
       // Use the hover shadow too, so hovering never clips the ink.
       const ink = Math.max(shadowReach(style.boxShadow), hoverShadowReach);
       const exact = { snapToGrid: false };
       const a = canvas.screenToFlowPosition(
         { x: rect.left, y: rect.top },
         exact,
       );
       const b = canvas.screenToFlowPosition(
         { x: rect.right, y: rect.bottom },
         exact,
       );
       return {
         x: a.x - ink,
         y: a.y - ink,
         width: b.x - a.x + 2 * ink,
         height: b.y - a.y + 2 * ink,
       };
     },
     stage,
     onFallback: () => console.warn('Culling is off; all nodes stay.'),
   };
   ```

4. Create the canvas with culling turned on.

   ```ts
   // main.ts
   const canvas = createWorkflowCanvas(host, graph, {
     onlyRenderVisibleElements: true,
     culling,
   });
   ```

**Result:** nodes outside the viewport leave the live DOM while you pan, and come back as they scroll into view. PNG export still contains the whole graph.

### Show a large graph quickly on first load

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md), and every node has its rendered `width` and `height`.

[Progressive mounting](concepts.md#glossary) draws priority nodes first from geometry your app already knows, then mounts the rest in later frames.

1. Keep a layout revision that changes whenever a node box or handle anchor changes.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     createWorkflowProgressiveGeometryHost,
     type WorkflowCanvasEdge,
     type WorkflowCanvasNode,
   } from '@beehexa/graphkit';

   let layoutRevision = 1;
   ```

2. Adapt your geometry to the progressive capability. Boxes use flow coordinates.

   ```ts
   // main.ts
   const geometry = createWorkflowProgressiveGeometryHost({
     revision: () => layoutRevision,
     nodeRect: (node: WorkflowCanvasNode) => ({
       id: node.id,
       x: node.position.x,
       y: node.position.y,
       w: node.width ?? 0,
       h: node.height ?? 0,
     }),
     edgeRoute: (edge: WorkflowCanvasEdge) => ({
       id: edge.id,
       source: edge.source,
       target: edge.target,
     }),
   });
   ```

3. Create the canvas with `progressive`. List the nodes the user sees first.

   ```ts
   // main.ts
   const canvas = createWorkflowCanvas(host, graph, {
     progressive: { geometry, priorityIds: ['start'] },
   });
   ```

**Result:** the start node appears at once and the rest follows frame by frame. If the geometry does not match the DOM, the canvas renders everything in one pass.

### Mount a graph in priority order in your own renderer

Use this when your app renders nodes itself and wants the canvas's scheduling only.

1. Create a clock and keep a record of what is mounted.

   ```ts
   // mount.ts
   import {
     createWorkflowProgressiveClock,
     createWorkflowProgressiveMount,
   } from '@beehexa/graphkit';

   const clock = createWorkflowProgressiveClock(document);
   const mounted = new Set<string>();
   ```

2. Create the scheduler. Each callback mounts one item or throws before it changes anything.

   ```ts
   // mount.ts
   const scheduler = createWorkflowProgressiveMount({
     clock,
     hasNode: (id) => mounted.has(id),
     hasEdge: (id) => mounted.has(id),
     mountNode: (node) => void mounted.add(node.id),
     mountEdge: (edge) => void mounted.add(edge.id),
     onDiagnostic: (diagnostic) => console.warn(diagnostic.type),
     onError: (error) => console.error(error),
   });
   ```

3. Start mounting the graph, with priority nodes first.

   ```ts
   // mount.ts
   scheduler.replace(graph, ['start']);
   ```

4. Wait until every item is mounted.

   ```ts
   // mount.ts
   const outcome = await scheduler.whenComplete();
   console.log(outcome, scheduler.getProgress());
   ```

**Result:** `outcome` is `complete` once every node and edge is mounted, with requested nodes and their parents first.

## How it works

```mermaid
flowchart TD
  Frame[Each animation frame] --> Check{Capability current and safe?}
  Check -->|no| Full[Keep every element connected]
  Check -->|yes| Index[Index node and edge bounds]
  Index --> Query[Query the visible rectangle]
  Query --> Detach[Detach elements outside it, leave placeholders]
  Query --> Keep[Keep selected and unknown-bounds elements]
  Export[PNG export] --> Stage[Your stage rebuilds the full scene]
```

Culling builds a spatial index of the bounds you vouch for and detaches what lies outside the viewport. Elements with unknown bounds, selected nodes and active gestures stay connected.

Progressive mounting trusts your geometry snapshot only while its revision is current. A stale, incomplete or mismatching snapshot falls back to a full render.

## Reference

### Canvas options

| Option | Type | Description |
| --- | --- | --- |
| `onlyRenderVisibleElements` | `boolean` | Turns viewport culling on |
| `culling` | `WorkflowCanvasCullingCapability` | Bounds, invalidation and export stage from your app |
| `progressive.geometry` | Progressive geometry capability | A revisioned snapshot of node boxes and edge anchors |
| `progressive.priorityIds` | `string[]` | Nodes mounted first |
| `progressive.captureTimeoutMs` | `number` | Time to wait for your geometry; default 1000 ms |

### Culling capability

| Member | Required | Your responsibility |
| --- | --- | --- |
| `nodeBounds(node, element)` | Yes | Conservative full visual bounds in flow coordinates, or `null` |
| `edgeBounds(edge, geometry, parts)` | No | Bounds including stroke, hit area, markers, labels and every edge control |
| `subscribeInvalidation(listener)` | Yes | Call the listener synchronously when theme, CSS, fonts, resources or outside geometry may change |
| `revision()` | Yes | A token that changes with everything visible in an export |
| `canCapture()` | Yes | `false` when stylesheets, resources or custom content are not safely available |
| `stage(context)` | Yes | A connected, isolated stage that rebuilds every detached node and edge part |
| `onFallback()` | No | Called once when safe culling is unavailable |
| `customNode(node, element)` | No | Certifies a custom node renderer; see below |
| `customEdge(edge, part, element)` | No | Certifies a custom SVG edge or label renderer |
| `canStageCustomScene()` | No | Certifies that your stage keeps all connected custom content |

`workflowCullingRouteBounds(route, padding?)` returns convex-hull bounds for a built-in route, without stroke, labels or markers. Use it inside `edgeBounds`.

### Stage context

| Field | Description |
| --- | --- |
| `root`, `scene` | The live canvas root and scene to copy |
| `detached` | Detached nodes: `{ id, element }` |
| `connectedCustom` | Connected custom elements your stage must also replace |
| `detachedEdges` | Detached edges: `{ id, parts: { name, element }[] }` |
| `signal` | Cancels the stage |

The stage returns `{ scene, dispose }`.

### Custom renderers under culling

| Part | Contract |
| --- | --- |
| `customNode` returns | `revision()`, `prepare(element, restore)` and an optional `snapshotForExport(element, signal)` |
| `prepare` returns | A lease with an accessible, focus-restoring `proxy` and `suspended()`, `resume()`, `abort()` |
| `snapshotForExport` returns | A detached, self-contained visual and `dispose()`. Serialize your shadow DOM and canvas pixels |
| `customEdge` | The same contract for an SVG edge or label; the proxy is an SVG element |
| Revision getters | Free of side effects; a new token for every export-visible change |

### Progressive mounting

| Function | Description |
| --- | --- |
| `createWorkflowProgressiveGeometryHost({ revision, nodeRect, edgeRoute })` | Adapts your layout to the progressive capability |
| `prepareWorkflowProgressiveGeometry(graph, snapshot)` | Validates and detaches a snapshot; `undefined` means a full render |
| `createWorkflowProgressiveMount(options)` | Schedules mounting; your callbacks own the DOM |
| `createWorkflowProgressiveClock(document)` | Animation frames while visible, timers while hidden |

| Scheduler member | Description |
| --- | --- |
| `replace(graph, priorityIds?)` | Starts mounting a graph |
| `prioritize(id)` | Moves a node forward in the queue |
| `materializeNode(id)` | Mounts a node and its parents now, for focus |
| `getProgress()` | `{ mounted, total, pending }` |
| `getDiagnostics()` | Missing parents, parent cycles and missing endpoints |
| `whenComplete(signal?)` | Resolves `complete`, `incomplete`, `cancelled` or `failed` |
| `cancel()`, `destroy()` | Stop and clean up |

The scheduler mounts requested nodes and their ancestors first, and queues each edge after both endpoints. Each callback receives the item's source index. `budgetMs` limits the work per frame; the default is 6 ms.

## Limits and errors

### Culling

| Condition | Result | What to do |
| --- | --- | --- |
| The capability is missing a required member | `createWorkflowCanvas` throws | Supply every required member |
| `canCapture()` returns `false`, or bounds are unsafe | Everything stays connected; `onFallback` runs, else `CULLING_UNAVAILABLE` reaches `onDiagnostic` | Fix the capability |
| A node has unknown bounds, or is selected | It stays connected | Nothing |
| No `edgeBounds`, or an edge is selected or a jump | The edge stays connected | Supply `edgeBounds` |
| Overlays, background renderers, a layout preview, an active trace, a drag, an edge edit or a connection is active | Culling pauses and restores everything | Nothing |
| Custom nodes without `customNode`, or custom edges without `canStageCustomScene` | Culling pauses | Certify the renderers |
| Your stage changes the live scene | Not supported | Copy only; never mutate the live scene |
| A staged export is stale or unsafe | Export fails explicitly | Export again |

Built-in cards, groups and nodes keep accessible placeholders while detached. Group controls stay connected, and a resource change remounts a detached card.

### Geometry refresh

| Condition | Result | What to do |
| --- | --- | --- |
| A restored node has a new `offsetWidth` or `offsetHeight` | Geometry and routes refresh before the call returns | Nothing; browsers round to whole CSS pixels |
| No `ResizeObserver` | Font load or failure refreshes node shapes and routes | Nothing |
| Flat graph with a current capability | Built-in cards are remeasured; unchanged certified custom elements stay suspended | Nothing |
| A controlled app accepts measurements | Label the sync with `canvas.measurementSource` to keep the fast path | Pass it as the sync `source` |
| Nested nodes, custom nodes that need measuring, or a changed capability | The full refresh runs | Nothing |
| Fonts or resources change | You must report it | Call your invalidation listeners |

A full refresh walks every node and edge and rebuilds the culling index; sorting and routing cost extra.

### Custom renderers

| Condition | Result | What to do |
| --- | --- | --- |
| No serializer or stage certification | The canvas restores culled elements and uses the live export path | Supply `snapshotForExport` and `canStageCustomScene` |
| Open shadow content without a serializer | Export fails explicitly | Supply `snapshotForExport` |
| A closed shadow root | The canvas cannot find it | Declare it through your capability |
| A custom edge without a lease, serializer, full bounds or stage certification | It stays connected | Supply all four |
| A custom stage | Must keep referenced SVG definitions in its own tree and let images decode first | See [Export to PNG](export.md) |

Custom SVG edge suspension has prepared automated coverage; browser and unit verification are still pending. The playground's culling and custom-renderer pages show working examples.

### Progressive mounting

| Condition | Result | What to do |
| --- | --- | --- |
| The `progressive` option is malformed | `createWorkflowCanvas` throws | Supply `capture` and `isCurrent`, string IDs and a non-negative timeout |
| The snapshot is stale, incomplete or does not match the DOM | Full render | Keep the revision in step with your layout |
| A revision is reused for different geometry | Wrong geometry can be trusted | Never reuse a revision |
| Capture takes longer than `captureTimeoutMs` | Aborted, reported, and replaced by a full render | Honour the abort; return `dispose` for capture resources |
| A late capture result arrives | Discarded; its `dispose` runs | Nothing |
| Focus, export, a graph change or another interaction | Falls back to a full render | Nothing |
| Culling, built-in group headers, required measurement, custom routing measurement, or visual regions in the snapshot | Full render | Nothing |
| Graph size | No node or edge count threshold | Nothing |
| A standalone scheduler callback fails | It must throw before it commits | Keep callbacks atomic |

## Related

- [Export to PNG](export.md): export a culled canvas.
- [Custom renderers](renderers.md): renderers that can be suspended.
- [Viewport and navigation](viewport.md): pan, zoom and fit.
- [API reference](api-reference.md#presentation): every option and export on this page.
