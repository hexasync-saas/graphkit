# Whiteboard

Let users draw notes and sketches on the graph, select nodes with a lasso, and erase annotations or graph elements.

| Item | Detail |
| --- | --- |
| Use it when | Users mark up a graph with rectangles and freehand strokes, or select and erase with a pen-like gesture |
| Entry point | `createWorkflowWhiteboard(options)` returns a whiteboard session |
| Pointer input | `bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition, onError })` |
| Drawing | `registerWorkflowWhiteboardRenderers(registry)` draws annotation nodes |
| Bounded context | [Interaction](concepts.md#bounded-contexts) for gestures, [Presentation](concepts.md#bounded-contexts) for annotation looks |
| FSD layer | widgets |
| Related | [Editing](editing.md), [Selection](interaction.md), [Theming](theming.md), [Custom renderers](renderers.md) |

An annotation is an ordinary graph [node](concepts.md#glossary) of type `whiteboard-rectangle` or `whiteboard-freehand`. Its shape and style live in `data.whiteboard`, so saving the graph saves the annotations.

## Guides

### Let users add sticky notes

**Before you start:** you have the `host` and `graph` from the [tutorial](tutorial.md).

1. Register the whiteboard renderers and create the canvas with them.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     createWorkflowRendererRegistry,
     registerWorkflowWhiteboardRenderers,
     type WorkflowCanvasRendererContext,
   } from '@beehexa/graphkit';

   type Context = WorkflowCanvasRendererContext;
   const renderers = createWorkflowRendererRegistry<Context>((failure) => {
     console.error(failure.error);
   });
   registerWorkflowWhiteboardRenderers(renderers);

   const canvas = createWorkflowCanvas(host, graph, { renderers });
   ```

2. Create the whiteboard. Notes get a yellow fill and the label `Note`.

   ```ts
   // main.ts
   import { createWorkflowWhiteboard } from '@beehexa/graphkit';

   const whiteboard = createWorkflowWhiteboard({
     state: canvas.graphState,
     bounds: (node) =>
       node.hidden ? null : canvas.getNodeBounds(node.id) ?? null,
     createId: () => `note-${crypto.randomUUID()}`,
     annotationLabel: () => 'Note',
     annotationStyle: () => ({ tone: 'yellow' }),
     eraserRadius: () => 8 / canvas.getViewport().zoom,
     request: () => 'accept',
     confirmErase: () => true,
   });
   ```

3. Connect pointer input to the whiteboard.

   ```ts
   // main.ts
   import { bindWorkflowWhiteboardPointer } from '@beehexa/graphkit';

   const root = host.querySelector<HTMLElement>('.graphkit-canvas');
   if (!root) throw new Error('The canvas is not mounted.');

   const pointer = bindWorkflowWhiteboardPointer({
     root,
     session: whiteboard,
     screenToFlowPosition: (point) => canvas.screenToFlowPosition(point),
     onError: (error) => console.error(error),
   });
   ```

4. Add a button that selects the rectangle tool.

   ```ts
   // main.ts
   const noteButton = document.createElement('button');
   noteButton.type = 'button';
   noteButton.textContent = 'Sticky note';
   noteButton.onclick = () => whiteboard.setTool('rectangle');
   document.body.append(noteButton);
   ```

5. Clean up in this order when you unmount.

   ```ts
   // main.ts
   pointer.destroy();
   whiteboard.dispose();
   canvas.destroy();
   ```

**Result:** after a click on **Sticky note**, a drag on the canvas draws a yellow note. The note is a `whiteboard-rectangle` node with the label `Note`.

### Let users sketch, lasso and erase

**Before you start:** you have the `canvas` and `whiteboard` from [Let users add sticky notes](#let-users-add-sticky-notes).

1. Choose a tool. `select` gives the pointer back to the canvas.

   ```ts
   // main.ts
   whiteboard.setTool('freehand');
   ```

2. Show the result of each gesture.

   ```ts
   // main.ts
   const stop = whiteboard.subscribe((event) => {
     if (event.type === 'end' || event.type === 'cancel') {
       console.log(`${event.tool}: ${event.outcome ?? 'cancelled'}`);
     }
   });
   ```

3. Call `stop()` when you no longer need the messages.

**Result:** `freehand` draws strokes, `lasso` selects the nodes it touches, and `erase` removes annotations under the eraser.

### Let users erase graph nodes and edges

By default the eraser removes annotations only. Opt in to erase other nodes and straight edges, with a confirmation.

**Before you start:** you have the `canvas` from [Let users add sticky notes](#let-users-add-sticky-notes).

1. Create the whiteboard with `canErase` and `graphErase`.

   ```ts
   // main.ts
   import { createWorkflowWhiteboard } from '@beehexa/graphkit';

   const whiteboard = createWorkflowWhiteboard({
     state: canvas.graphState,
     bounds: (node) =>
       node.hidden ? null : canvas.getNodeBounds(node.id) ?? null,
     createId: () => `note-${crypto.randomUUID()}`,
     eraserRadius: () => 8 / canvas.getViewport().zoom,
     request: () => 'accept',
     confirmErase: () => true,
     canErase: () => true,
     graphErase: {
       edgePath: (edge) => {
         const geometry = canvas.getEdgeRoute(edge.id)?.geometry;
         if (!geometry?.segments.every((s) => s.type === 'L')) return null;
         return [geometry.start, ...geometry.segments.map((s) => s.to)];
       },
       confirm: ({ nodes, edges }) =>
         window.confirm(`Erase ${nodes.length} nodes, ${edges.length} edges?`),
     },
   });
   ```

2. Select the eraser.

   ```ts
   // main.ts
   whiteboard.setTool('erase');
   ```

**Result:** the eraser asks once for the full deletion, including connected edges and child nodes. Curved edges stay, because `edgePath` returns `null` for them.

### Let users move freehand points

**Before you start:** you have the `canvas` and `whiteboard` from [Let users add sticky notes](#let-users-add-sticky-notes).

1. Bind the point editor to the canvas.

   ```ts
   // main.ts
   import {
     bindWorkflowFreehandPointEditor,
     type WhiteboardTool,
   } from '@beehexa/graphkit';

   const pointEditor = bindWorkflowFreehandPointEditor(canvas, {
     request: () => 'accept',
     onError: (error) => console.error(error),
   });
   ```

2. Enable it only while no drawing tool is active.

   ```ts
   // main.ts
   const chooseTool = (tool: WhiteboardTool) => {
     whiteboard.setTool(tool);
     pointEditor.setEnabled(tool === 'select');
   };
   ```

3. Destroy the editor before you destroy the canvas.

   ```ts
   // main.ts
   pointEditor.destroy();
   ```

**Result:** each point of a freehand stroke has a handle. Users drag it or move it with the arrow keys.

### Preview what the lasso will select

**Before you start:** you have the `canvas`, `root` and `whiteboard` from [Let users add sticky notes](#let-users-add-sticky-notes).

1. Bind the preview and give it the bounds of each selectable node.

   ```ts
   // main.ts
   import { bindWhiteboardLassoPreview } from '@beehexa/graphkit';

   const preview = bindWhiteboardLassoPreview({
     session: whiteboard,
     state: canvas.graphState,
     targets: (snapshot) =>
       snapshot.nodes.flatMap((node) => {
         const rect = node.hidden ? undefined : canvas.getNodeBounds(node.id);
         return rect ? [{ id: node.id, rect }] : [];
       }),
     onChange: ({ added, removed }) => {
       for (const id of added) mark(id, true);
       for (const id of removed) mark(id, false);
     },
   });
   ```

2. Draw the feedback yourself, for example with an attribute your CSS styles.

   ```ts
   // main.ts
   function mark(id: string, on: boolean) {
     const node = root.querySelector(`[data-node-id="${CSS.escape(id)}"]`);
     node?.toggleAttribute('data-lasso-preview', on);
   }
   ```

3. Call `preview.destroy()` when you unmount.

**Result:** nodes are marked while the lasso moves. The selection itself is decided again when the gesture ends.

### Test curved edges in a worker

Exact hit tests on curves can be slow. Run them in the geometry worker that ships with the package.

**Before you start:** you have the `canvas` from [Let users add sticky notes](#let-users-add-sticky-notes).

1. Serve `@beehexa/graphkit/whiteboard-geometry-worker` with your bundler or asset server. This example serves it at `/workers/`.

   ```ts
   // edge-hit.ts
   const createWorker = () =>
     new Worker('/workers/whiteboard-geometry-worker.js', { type: 'module' });
   ```

2. Write the edge hit test. Each call creates a fresh worker.

   ```ts
   // edge-hit.ts
   import {
     runWhiteboardHitInWorker,
     type WhiteboardGeometryWorkerJob,
     type WhiteboardPoint,
     type WorkflowCanvasEdge,
   } from '@beehexa/graphkit';

   export function hitEdgeInWorker(
     edge: WorkflowCanvasEdge,
     from: WhiteboardPoint,
     to: WhiteboardPoint,
     radius: number,
     signal: AbortSignal,
   ): Promise<boolean> {
     const geometry = canvas.getEdgeRoute(edge.id)?.geometry;
     if (!geometry) return Promise.resolve(false);
     const job: WhiteboardGeometryWorkerJob = {
       type: 'route', from, to, geometry, radius,
     };
     return runWhiteboardHitInWorker(createWorker, job, signal);
   }
   ```

3. Pass `hitEdgeInWorker` as `graphErase.edgeIntersectsStrokeAsync` in the whiteboard options from [Let users erase graph nodes and edges](#let-users-erase-graph-nodes-and-edges).

**Result:** the eraser hits curved edges along their route, and the page stays responsive. A cancelled gesture terminates the worker.

### Let the eraser hit the canvas default arrow

The canvas ends each edge with a default arrow. Tell the worker its size, so a brush that touches only the arrow erases the edge.

**Before you start:** you have `hitEdgeInWorker` from [Test curved edges in a worker](#test-curved-edges-in-a-worker).

1. Read the size of the arrow the canvas painted on the edge. It returns `undefined` for an explicit, open or custom arrow.

   ```ts
   // edge-hit.ts
   import { WORKFLOW_DEFAULT_END_MARKER as ARROW } from '@beehexa/graphkit';

   function defaultArrowSize(edgeId: string): number | undefined {
     const path = document.querySelector(
       `path[data-edge-id="${CSS.escape(edgeId)}"]`,
     );
     const id = path?.getAttribute('marker-end')?.match(/^url\(#(.+)\)$/);
     const marker = id ? document.getElementById(id[1]!) : null;
     if (
       !marker ||
       marker.getAttribute('viewBox') !== ARROW.viewBox.join(' ') ||
       marker.getAttribute('refX') !== String(ARROW.refX) ||
       marker.querySelector('path')?.getAttribute('d') !== ARROW.path
     ) return undefined;
     const size = Number(marker.getAttribute('markerWidth'));
     return size > 0 ? size : undefined;
   }
   ```

2. In `hitEdgeInWorker`, add the arrow to the job. The default `outline: true` includes the one-unit outline the canvas paints around the arrow.

   ```ts
   // edge-hit.ts
   const size = defaultArrowSize(edge.id);
   const job: WhiteboardGeometryWorkerJob = {
     type: 'route', from, to, geometry, radius,
     ...(size ? { canvasDefaultEndMarker: { size } } : {}),
   };
   ```

**Result:** a brush that touches only the arrowhead erases the edge, and a brush just outside the arrowhead does not.

## How it works

```mermaid
sequenceDiagram
  participant User
  participant Session as Whiteboard session
  participant App as Your app
  participant Graph as Graph state
  User->>Session: Draw, lasso or erase gesture
  Session->>App: request(plan) with the planned graph
  App-->>Session: accept, reject or defer
  alt Accepted and you supplied no apply
    Session->>Graph: Write the planned graph
  else You supplied apply
    Session->>App: apply(plan)
    App->>Graph: Commit or propose the change
    App-->>Session: committed, partial, proposed or cancelled
  end
```

Each gesture becomes one plan: the graph before and the graph after. Your `request` decides whether the plan may run. Graph erasure is different: it uses the graph's prepared deletion and your `confirm`, not `apply`.

The session never guesses what is visible. Your `bounds`, `edgePath` and hit test callbacks say what the user can see, in graph coordinates.

## Reference

### Whiteboard options

| Option | Default | Use |
| --- | --- | --- |
| `state` | Required | The graph state, usually `canvas.graphState` |
| `bounds(node)` | Required | Graph-space bounds of a visible, hit-testable node. `null` leaves out hidden or offscreen nodes |
| `createId()` | Required | A unique ID for a new annotation |
| `request(plan)` | Required | Returns `'accept'`, `'reject'` or `'defer'` for each gesture |
| `confirmErase(nodes, signal)` | Required | Confirms erasing annotations. Returns a boolean or a promise |
| `apply(plan)` | Library writes the graph | Your own commit of accepted path edits |
| `transact(operation)` | None | Wraps one commit in your history. Must run `operation` once, synchronously |
| `annotationLabel(kind)` | `Rectangle annotation`, `Freehand annotation` | Stored label of a new annotation. Must be non-empty |
| `annotationStyle(kind)` | Brand tokens | Brush style, read when a gesture starts. See [annotations](#annotations) |
| `canErase(node)` | Annotations only | Return `true` to allow erasing another node |
| `graphErase` | Off | Erasing nodes and edges. See [graph erase](#graph-erase) |
| `lassoMode` | `'partial'` | `'partial'` selects touched nodes, `'full'` only enclosed nodes |
| `eraserRadius()` | `0` | Eraser radius in graph units. Recompute it from the zoom |
| `annotationStrokeRadius(node)` | `0` | Half the stroke width in graph units. See [eraser](#eraser) |
| `annotationIntersectsStroke`, `annotationIntersectsStrokeAsync` | Built-in test | Your annotation hit test |
| `onLateError(error)` | Thrown later | Errors from your work that fails after cancellation |

### Session methods

| Method | Use |
| --- | --- |
| `getTool()`, `setTool(tool)` | `'select'`, `'lasso'`, `'erase'`, `'freehand'` or `'rectangle'`. Changing the tool cancels a gesture |
| `begin(point, { additive })`, `move(point)`, `end(point?)` | Drive a gesture from code. `begin` returns `false` for `select` |
| `cancel()` | Cancels the current gesture |
| `getState()` | The current gesture, or `null` |
| `getAnnotationStyle()` | The style captured when the current gesture started |
| `subscribe(listener)` | `start`, `progress`, `end` and `cancel` events with tool, point and outcome. Returns an unsubscribe function |
| `dispose()` | Ends the session |

### Apply results

| Result | Meaning |
| --- | --- |
| `committed` | The graph matches the plan |
| `partial` | The graph holds part of the planned changes and nothing else |
| `proposed` | Waiting for your app |
| `cancelled` | The graph did not change |

| Rule | Detail |
| --- | --- |
| Without `apply` | Accepting a path edit lets the library write the graph, including controlled collections |
| The plan | Detached. Do not keep it as live graph state |
| History | `transact` can record committed or partial changes |
| `end()` | Resolves `cancelled` at once when the session is cancelled or disposed, even if your confirmation ignores its signal |
| Async work | Check the signal before you commit. Cancellation cannot undo side effects you already made |

### Annotations

| Topic | Rule |
| --- | --- |
| Style | `{ tone, strokeWidth }`. `tone` is one of `WHITEBOARD_TONES`: `blue`, `red`, `green`, `yellow` |
| Stroke width | Screen pixels, positive and finite |
| Theme | Renderers read tone colours from CSS variables, so a theme change never rewrites graph data |
| Edits | Change `data.whiteboard.style` through your normal graph proposal and history transaction |
| Data | `createWhiteboardAnnotation(kind, points)` gives the box and the points relative to it |

### Freehand point editor

`bindWorkflowFreehandPointEditor(canvas, options)` shows handles for the points of freehand annotations.

| Option or method | Use |
| --- | --- |
| `request(plan)` | Accepts, rejects or defers each point edit |
| `transact(operation)` | Wraps the commit in your history |
| `onOutcome(outcome)`, `onError(error)` | Reports each edit and each failure |
| `pointLabel(node, index)` | Accessible name of a point. `index` starts at zero. Default: English |
| `setPointLabel(formatter?)` | Changes the names after a locale change. No argument restores English |
| `setEnabled(enabled)`, `destroy()` | Turns the handles on or off, and removes them |

| Rule | Detail |
| --- | --- |
| Geometry | Uses the canvas geometry policy and the current measured bounds |
| Input | Pointer drag and arrow keys |
| Size | A 14 px dot with a separate target of at least 24 px for a mouse and 44 px for touch. Targets follow zoom and pointer type |
| Tokens | Target tokens accept `px` and `rem`. Other CSS expressions use the Beehexa defaults |
| Labels | Follow node updates without remounting the focused control |

### Lasso

| Rule | Detail |
| --- | --- |
| Full mode | Uses even-odd polygon coverage and counts contact with the boundary. Retraced segments cancel each other |
| Preview | `bindWhiteboardLassoPreview` reports added and removed IDs. It never changes the selection |
| Preview mode | `mode: 'partial'` by default, with an incremental interval index |
| Preview frames | At most one full-mode evaluation per animation frame when frames are available. `frame` overrides scheduling |
| Preview lifetime | Discarded on cancellation, graph change, gesture end or destroy. It may stay while a commit is pending |

### Eraser

| Topic | Rule |
| --- | --- |
| Thick strokes | `annotationStrokeRadius(node)` is added to `eraserRadius`. For example: stroke width divided by twice the zoom |
| Single-point strokes | Also have a scaled circle inside, so the half-width alone is not exact after a resize or transform |
| Your test | `annotationIntersectsStroke(node, from, to, radius, bounds)` replaces the built-in test. It returns a boolean synchronously |
| Coordinates | `from`, `to`, `radius` and `bounds` are graph coordinates. `radius` is only the eraser, so add stroke width yourself |
| Precedence | `annotationStrokeRadius` is ignored while your test is present |
| Data | Your test gets a copy of the graph data. Opaque objects keep their identity |
| Preview | `bindWhiteboardErasePreview` takes the same test in each target's `intersects` |
| Built-in freehand test | `whiteboardEraserHitsPath` reads each point once, validates the path, then tests with exact integer arithmetic |
| Rectangle test | `whiteboardEraserHitsRect(from, to, rect, radius)` |
| Ellipse test | `whiteboardEraserHitsFilledEllipse(from, to, ellipse, radius)` for a filled, unclipped ellipse inside your test |

| Ellipse field | Meaning |
| --- | --- |
| `center` | The centre |
| `axisX`, `axisY` | Columns of a non-singular transform from the unit circle |
| `strokeRadius` | Optional radius of an even stroke. Default `0` |

All ellipse inputs share one coordinate space. You resolve paint, visibility, clipping and transforms, including non-uniform stroke transforms. The step count is fixed, but exact arithmetic cost depends on the values.

### Graph erase

| Field | Use |
| --- | --- |
| `edgePath(edge)` | A graph-space polyline for a visible edge, or `null` |
| `edgeIntersectsStroke(edge, from, to, radius)` | Your hit test for custom edge geometry |
| `edgeIntersectsStrokeAsync(edge, from, to, radius, signal)` | Async test. Wins over the sync test |
| `confirm(selection, signal)` | Confirms the complete node and edge deletion |

Deletion hooks, protected elements and controlled ownership still apply. `partial` means only part of a controlled deletion was committed locally.

### Async hit tests and workers

| Rule | Detail |
| --- | --- |
| Precedence | `annotationIntersectsStrokeAsync` and `edgeIntersectsStrokeAsync` win over their sync versions and receive an `AbortSignal` |
| Final deletion | Waits for the result. It cancels when the graph changes or the gesture is cancelled |
| Preview | A target can add `intersectsAsync` next to `intersects`. Its errors go to the preview's `onError` |
| Same geometry | Use the same geometry and radius in the preview and the final test |
| `runWhiteboardHitInWorker(factory, job, signal)` | Posts `job` to a new worker, which replies `{ hit: boolean }`. The worker is terminated after the reply or on abort |

### Attested edge hits

`createWhiteboardAttestedEdgeHit(options)` turns your evidence about an edge's geometry and paint into an `edgeIntersectsStrokeAsync` test.

| Option | Meaning |
| --- | --- |
| `version(edge)` | A token that changes whenever geometry, CSS, viewport or envelope changes |
| `capture(edge)` | `{ version, envelope?, paint? }`, or `null` when you cannot attest the edge. Do not mutate it |
| `baseline(...)` | Your authoritative test, such as centreline and markers |
| `paint(...)` | Runs only on paint you attest, for example as a worker job |
| `nativePositive(...)` | Optional check that can only prove a hit |
| `onLateError(error)` | Errors after abort |

A brush outside the attested envelope is a proven miss after the baseline. A brush near the edge needs your `paint` test. CSS text alone is not an attestation.

### Geometry worker

The package entry `@beehexa/graphkit/whiteboard-geometry-worker` is a module worker. Create a fresh worker for each `runWhiteboardHitInWorker` call, and type its job with `WhiteboardGeometryWorkerJob`. The worker treats finite numbers as exact values.

| Job `type` | Input |
| --- | --- |
| `route` | `from`, `to`, a graph-space `geometry` of L, Q and C segments, a non-negative `radius`, and an optional non-negative `strokeRadius` |
| `ellipse` | `from`, `to`, an `ellipse` and a `radius` |

### Route stroke modes

| `strokeMode` | Geometry |
| --- | --- |
| `round` (default) | The whole eraser segment against the widened route centreline, tangency included |
| `axis-butt` | One axis-aligned L segment: the centreline plus the solid butt-capped stroke rectangle |
| `axis-dash` | One axis-aligned L segment with `dash: { length, gap, offset }`. Checks at most two neighbouring dashes |
| `axis-dash-point` | The earlier dash mode for a point brush |
| `axis-round-dash`, `rational-round-dash` | Round-capped dashes and zero-length dots, on axis-aligned and other lines |
| `axis-square-dash`, `line-square-dash` | Square-capped dashes and dots on an axis-aligned line or any line |
| `axis-pattern-butt`, `axis-pattern-round`, `axis-pattern-square` | Axis-aligned line with `dashPattern: { values, offset }` |
| `line-pattern-butt`, `line-pattern-round`, `line-pattern-square` | The same pattern rules on a line of any direction |
| `rational-dash` | One non-axis-aligned line, exact for dyadic and irrational lengths |

| Pattern rule | Detail |
| --- | --- |
| `values` | Any non-empty, non-negative list. An odd list repeats |
| Zero-length dashes | Round caps draw dots. Butt caps draw nothing |
| All zeros | A pattern mode draws a solid line. A two-value mode rejects it; resolve it as solid yourself |
| Cost | At most two candidate dashes per pattern entry, summed with exact integers |

### End markers

Select at most one marker option per job. Use `canvasDefaultEndMarker` for the arrow the canvas draws.

| Option | Geometry |
| --- | --- |
| `canvasDefaultEndMarker: { size, outline? }` | The canvas default arrow, `WORKFLOW_DEFAULT_END_MARKER`, on any L, Q or C route, using the SVG end tangent |
| `axisDefaultEndMarkerStrokeWidth` | Legacy arrow on an axis-aligned L segment: the 7×7 triangle, viewBox `0 0 10 10`, ref `9 5`, stroke-width units |
| `axisDefaultEndMarkerOutline: true` | Legacy arrow: also the clipped outline of a solid one-unit miter stroke with miter limit 3 or more |
| `orientedDefaultEndMarkerStrokeWidth`, `orientedDefaultEndMarkerOutline` | The legacy arrow on any L, Q or C route, using the SVG end tangent |
| `orientedExplicitEndMarker` | An end arrow with viewBox `-10 -10 20 20`, ref `0 0`, a solid round 1-unit stroke. See below |

| `canvasDefaultEndMarker` field | Meaning |
| --- | --- |
| `size` | Required. The marker box in graph units: the computed `--bh-flow-edge-marker` length on the canvas root, 16 by default |
| `outline` | Default `true`: the one-unit miter outline the canvas paints, clipped by the marker box. `false`: the fill only |

| `WORKFLOW_DEFAULT_END_MARKER` field | Value |
| --- | --- |
| `viewBox` | `[-0.5, -0.5, 11, 11]`. The viewBox includes the outline, so the painted arrow is exactly `size` wide |
| `path`, `vertices` | `'M 0 0 L 10 5 L 0 10 z'`, a filled triangle |
| `refX`, `refY` | `9`, `5` |
| `orient`, `markerUnits` | `'auto'`, `'userSpaceOnUse'`; the box is square, so `meet` and `slice` scale alike |
| `outlineWidth` | `1`, in the marker colour, miter-joined with the default miter limit |
| `sizeProperty`, `defaultSize` | `'--bh-flow-edge-marker'`, `16` |

| `orientedExplicitEndMarker` field | Meaning |
| --- | --- |
| `edgeStrokeWidth`, `closed` | Required. `closed` tests the closed stroke and fill; otherwise the open stroke |
| `size` | The smaller viewport dimension. Default `7` |
| `units` | `'strokeWidth'` (default) or `'userSpaceOnUse'` |
| `direction` | `0`, `90`, `180` or `270`. Omitted: the route tangent |

## Limits and errors

### Gestures and data

| Condition | Result | What to do |
| --- | --- | --- |
| `createId` returns an empty or existing ID | Throws `Whiteboard annotation ID must be unique.` | Return a new ID each time |
| `annotationLabel` returns an empty string | Throws `TypeError` | Return a non-empty label |
| A tone outside `WHITEBOARD_TONES` | Throws `Invalid annotation tone.` | Use `blue`, `red`, `green` or `yellow` |
| A stroke width that is not positive and finite | Throws `TypeError` | Pass a positive number of pixels |
| `eraserRadius` returns a negative or non-finite number | Throws `Invalid eraser radius.` | Return zero or more |
| `apply` returns another value, or a result that does not match the graph | Throws | Return the outcome that matches what you did. Side effects you made are not undone |
| `transact` does not run its operation exactly once, synchronously | Throws | Call `operation()` once and return its result |
| The graph changes during a request, commit or hit test | The gesture is cancelled | Draw again |
| A lasso with very close or nearly collinear segments | Can be numerically indistinguishable | Expect floating-point limits at extreme scales |
| Full-mode lasso preview | Can cost O(N × P²) for N targets and P points in the worst case | Prefer `partial` mode for large graphs |
| Preview and final tests use host geometry that changes | The final selection can differ from the preview | Use the same predicate and geometry in both |

### Edges and the worker

| Condition | Result | What to do |
| --- | --- | --- |
| A Bézier route or custom SVG path | Not converted into an exact test | Supply `edgePath`, your own test or the worker |
| Not enough evidence for an attested edge | Rejects with `WhiteboardEdgePaintUnresolvedError` | Attest the paint, or treat the edge as not erasable |
| Caps, dashes, markers, clipping or custom renderers | The worker infers none of them | Resolve the stroke and choose the mode yourself |
| The legacy `axisDefaultEndMarker*` and `orientedDefaultEndMarker*` options | Model the old 7×7 stroke-width arrow, not the canvas default arrow | Use `canvasDefaultEndMarker` |
| `canvasDefaultEndMarker` on an edge with an open, explicit or own marker | Tests the wrong shape | Check the rendered marker first, as in the guide |
| CSS that changes the default arrow's stroke, join, miter limit or overflow | `canvasDefaultEndMarker` no longer matches the paint | Keep the canvas styles, or write a different test |
| `canvasDefaultEndMarker.size` is not finite and positive, or `outline` is not a boolean | Throws `Invalid canvas default marker geometry.` | Pass the positive arrow size |
| `canvasDefaultEndMarker` with another marker option | Throws `Select one end marker geometry.` | Select one marker option |
| Other marker styles, orientations or non-uniform aspect ratios | Not covered | Write a different test |
| Very large or detailed inputs | Cost depends on the numbers; no graph-size limit applies | Run the test in a worker so it can be cancelled |
| The worker is terminated | The test is cancelled without blocking the UI | Nothing |
| The ellipse helper in a costly case | Runs synchronously | Run it in a worker when you need cancellation |

## Related

- [Editing](editing.md): undo history and other graph edits.
- [Selection and interaction](interaction.md): selection, pointer input and keyboard.
- [Theming](theming.md): the tone colours of annotations.
- [Custom renderers](renderers.md): the renderer registry used by annotations.
