# Whiteboard

| Reader need | Outcome |
| --- | --- |
| Let users sketch on the graph | Rectangle and freehand annotations stored as graph nodes |
| Let users erase and lasso-select | An eraser that removes annotations (and, opt-in, graph elements) and a lasso that selects nodes |
| Hit-test exactly against what is drawn | Host predicates, exact geometry helpers and a geometry worker for costly tests |

An **annotation** is a node created by the whiteboard (`createWhiteboardAnnotation`). Its style lives in `data.whiteboard.style`.

```mermaid
sequenceDiagram
  participant U as User
  participant W as Whiteboard session
  participant H as Host
  participant S as Graph state
  U->>W: Draw, erase or lasso gesture
  W->>H: request(plan)
  H-->>W: accept, reject or defer
  alt accepted, no apply
    W->>S: Sync the planned graph
  else host apply
    W->>H: apply(plan)
    H->>S: Commit or propose
    H-->>W: committed, partial, proposed or cancelled
  end
```

## Create a whiteboard

```ts
import { createWorkflowWhiteboard, type WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
let next = 0;
const whiteboard = createWorkflowWhiteboard({
  state: canvas.graphState,
  bounds: node => canvas.getNodeAbsoluteBounds(node.id) ?? null,
  createId: () => `note-${++next}`,
  annotationLabel: kind => (kind === 'rectangle' ? 'Box' : 'Sketch'),
  annotationStyle: () => ({ tone: 'blue', strokeWidth: 2 }),
  request: () => 'accept',
  confirmErase: async () => true,
});
console.log(whiteboard.getAnnotationStyle());
```

| Option | Use |
| --- | --- |
| `state` | The graph state |
| `bounds(node)` | Graph-space bounds of visible, hit-testable nodes; `null` excludes hidden or offscreen nodes |
| `createId()` | ID of a new annotation |
| `request(plan)` | Accept, reject or defer each gesture |
| `apply(plan)` | Own how accepted path edits are committed |
| `transact(operation)` | Wrap one commit in your history; must run synchronously |
| `confirmErase(nodes, signal)` | Confirm erasing nodes |
| `annotationLabel(kind)` | Persisted label of a new annotation |
| `annotationStyle(kind)` | Brush style snapshot at gesture start |
| `canErase(node)` | Opt-in erasing of non-annotation nodes |
| `graphErase` | Opt-in erasing of graph elements |
| `lassoMode` | `'full'` or `'partial'` |
| `eraserRadius()` | Eraser radius in graph space; update it when the viewport changes |
| `annotationStrokeRadius(node)` | Half-width of an annotation stroke |
| `annotationIntersectsStroke`, `annotationIntersectsStrokeAsync` | Custom annotation hit tests |
| `onLateError(error)` | Errors from host work that rejects after cancellation |

## Gestures and commits

| `apply` result | Meaning |
| --- | --- |
| `committed` | The full graph matches the plan |
| `partial` | The graph holds a proper subset of the planned record changes and no unrelated changes |
| `proposed` | Awaiting the host |
| `cancelled` | Unchanged |

- Without `apply`, accepting a path edit authorizes the library to sync the graph, including controlled collections.
- The plan passed to `apply` is detached; do not keep it as live graph state.
- Invalid results throw. Side effects you already performed cannot be rolled back by this check.
- `transact` can record committed or partial changes in your history.
- Graph erasure uses its prepared deletion transaction and does not call `apply`.

### Ending a session

- `end()` resolves `cancelled` promptly when the session is cancelled or disposed, even if host confirmation ignores its abort signal.
- Check that signal before committing async work; cancellation cannot roll back host side effects.
- Unexpected errors from cancelled host work go to `onLateError` while the session is alive, or surface asynchronously when no handler exists.

## Annotations

| Topic | Rule |
| --- | --- |
| Labels | `annotationLabel(kind)` chooses the persisted label of a new rectangle or freehand node. Without it labels are English. It must return a non-empty string |
| Style | `annotationStyle(kind)` snapshots a palette tone (`blue`, `red`, `green` or `yellow`) and a positive finite `strokeWidth` in screen pixels when drawing starts. Without a style, the brand tokens apply |
| Theme | Built-in renderers resolve tone roles through CSS variables, so theme changes never rewrite graph data |
| Edits | Update `data.whiteboard.style` through your normal graph proposal and history transaction |
| Retired tones | A stored annotation with a tone outside `WHITEBOARD_TONES` is rejected as `Invalid annotation tone.` |

The browser demo offers labelled tone and width controls.

### Freehand point editing

`bindWorkflowFreehandPointEditor` exposes editable point handles on freehand annotations.

- The host supplies the edit decision and may wrap commits in a history transaction.
- Disable the binding when another whiteboard tool is active, and destroy it before destroying the canvas.
- It uses the canvas geometry policy and current measured bounds, and supports pointer and arrow-key movement.
- Each point is a 14 px visual dot with a separate screen-space target: at least 24 px for mouse and 44 px for coarse pointers. Targets update with zoom and pointer capability. Target tokens accept `px` and `rem`; other CSS expressions use the Beehexa defaults.
- `pointLabel(node, index)` localizes each point's accessible name; `index` is zero-based. Call `setPointLabel(formatter)` after a locale change, or omit the formatter to restore English. Labels follow node updates without remounting the focused control.

## Lasso

- Full lasso selection uses even-odd polygon coverage and includes boundary contact. Retraced segments cancel by parity.
- Geometry uses JavaScript floating-point numbers. Extremely close or nearly collinear segments can be numerically indistinguishable, especially across extreme coordinate scales.

### Lasso preview

`bindWhiteboardLassoPreview` reports temporary membership as added and removed IDs without changing selection or deciding the commit.

- The host supplies target bounds through a separate `targets` callback and draws the feedback. It does not replace final gesture validation.
- Partial mode keeps an incremental interval index.
- Full mode runs at most one evaluation per animation frame when available, but each costs O(N × P²) for N targets and P polygon points.
- Preview may stay visible while an async commit or confirmation is pending. Pending frames and feedback are discarded on cancellation, graph changes, gesture end or disposal.

## Eraser

### Erase annotations

| Topic | Rule |
| --- | --- |
| Thick strokes | `annotationStrokeRadius(node)` is the stroke half-width in graph units, for example screen stroke width divided by twice the zoom when there are no other transforms. It defaults to zero and is added to `eraserRadius` |
| Single-point freehand | Also has a scaled circle interior, so the half-width alone is not exact after arbitrary resizing or transforms |
| Custom geometry | `annotationIntersectsStroke(node, from, to, radius, bounds)` replaces the built-in test and must return a boolean synchronously |
| Coordinates | `from`, `to`, `radius` and `bounds` are in graph coordinates; `radius` is the eraser radius only, so account for the visible shape, transform and stroke width yourself |
| Precedence | `annotationStrokeRadius` is not used while the override is present |
| Data | The callback gets detached graph data; opaque host objects keep their identity |
| Graph changes | A gesture is cancelled if the graph changes during the callback |
| Preview consistency | Call the same predicate from the matching target's `intersects` in `bindWhiteboardErasePreview`. Preview and final deletion call it separately, so changing host geometry can change the final selection |

- Built-in freehand erase and the playground preview use `whiteboardEraserHitsPath`. It reads each point once in `from`, `to`, path order, validates the whole path, and tests with exact integer arithmetic after a bounding-box rejection. Getter values are captured once per occurrence.

`whiteboardEraserHitsFilledEllipse(from, to, ellipse, radius)` is an opt-in exact test for an authoritative filled, unclipped ellipse, used inside your predicate.

| Rule | Detail |
| --- | --- |
| Coordinates | Centre, non-singular unit-circle axis vectors, optional isotropic stroke radius and eraser coordinates share one space |
| Host duties | Resolve paint, visibility, clipping and transforms, including non-uniform screen-space stroke transforms |
| Arithmetic | Finite numbers are exact values. The operation count is constant; exact arithmetic cost depends on the values |
| Scope | It does not infer browser rendering or replace the default annotation test |


### Erase graph elements

`graphErase` opts into erasing nodes and edges.

| Field | Use |
| --- | --- |
| `edgePath(edge)` | A graph-space polyline for a visible edge, or `null` |
| `edgeIntersectsStroke(edge, from, to, radius)` | Host hit test for custom geometry |
| `edgeIntersectsStrokeAsync(…, signal)` | Async override; wins over the sync callback |
| `confirm(selection, signal)` | Confirm the complete node and edge deletion |

- Graph-state deletion hooks, protected elements and controlled ownership still apply. `partial` means only part of a controlled deletion was committed locally.
- Supply geometry that matches the visible edge. Bézier routes and custom SVG paths are not converted into exact eraser tests automatically.
- The playground demonstrates straight edges, with confirmation and undo.

### Async hit tests and workers

- `annotationIntersectsStrokeAsync` and `graphErase.edgeIntersectsStrokeAsync` take precedence over their sync versions and receive an `AbortSignal`.
- Final deletion waits for the result and cancels if the graph changes or the gesture is cancelled.
- Preview targets can add `intersectsAsync` beside the required sync `intersects`; the async callback wins, and the preview's `onError` reports async failures. Use the same geometry and radius in preview and final callbacks.
- `runWhiteboardHitInWorker(factory, job, signal)` runs a test in a dedicated host-created worker. The worker gets `job` and replies `{ hit: boolean }`; it is terminated after completion or cancellation. You own the worker script and bundler setup.
- The ellipse helper is synchronous exact arithmetic; run it in a worker when you need cancellation during a costly test.

### Attested edge hits

`createWhiteboardAttestedEdgeHit` adapts host evidence of the complete edge geometry and paint to `edgeIntersectsStrokeAsync`.

| Input | Meaning |
| --- | --- |
| Version token | Immutable; change it on every geometry, CSS, viewport or envelope change that affects the evidence |
| Snapshot | Optional paint data and a graph-space envelope enclosing all rendered paint, including markers. Do not mutate it |
| Baseline | An authoritative test such as centreline and markers |
| Native check | Optional positive check |

- A brush outside an attested envelope is a proven miss after the baseline. A near brush needs your attested paint callback.
- Without enough evidence the adapter rejects with `WhiteboardEdgePaintUnresolvedError` instead of claiming a miss.
- CSS serialization alone is not an attestation. Abort propagates; handle late errors with `onLateError`.

## Geometry worker

The package ships a module worker entry: `@beehexa/graphkit/whiteboard-geometry-worker`. Configure its URL with your bundler or asset server and create a fresh module worker for each `runWhiteboardHitInWorker` call. Type the job you post with `WhiteboardGeometryWorkerJob`.

| Job `type` | Input |
| --- | --- |
| `route` | `from`, `to`, a graph-space `geometry` of L, Q and C segments, a non-negative graph-space `radius`, and an optional non-negative `strokeRadius` added exactly without overflow |
| `ellipse` | An authoritative filled ellipse |

### Route stroke modes

| `strokeMode` | Geometry |
| --- | --- |
| `round` (default) | The whole eraser segment against the expanded route centreline, including tangency |
| `axis-butt` | One axis-aligned L segment: centreline hit plus the solid butt-capped stroke rectangle |
| `axis-dash` with `dash: { length, gap, offset }` | One axis-aligned L segment: an ideal two-value butt-capped dash for a point or swept brush; checks at most two neighbouring dashes with exact integers |
| `axis-dash-point` | The earlier point-brush dash mode |
| `axis-round-dash`, `rational-round-dash` | Two-value round-capped dashes, including zero-length dots, on axis-aligned and other lines. The axis mode includes the zero-length route when its initial phase paints it |
| `axis-square-dash`, `line-square-dash` | Square-capped dashes and dots on an axis-aligned or any line |
| `axis-pattern-butt`, `axis-pattern-round`, `axis-pattern-square` | Axis-aligned line with `dashPattern: { values, offset }`: any non-empty non-negative list. Odd lists repeat, zero-length round dashes form dots, an all-zero list is solid |
| `line-pattern-butt`, `line-pattern-round`, `line-pattern-square` | The same contract on any line orientation |
| `rational-dash` | One non-axis-aligned line: exact rotated integers for dyadic lengths, exact quadratic algebraic arithmetic for irrational lengths |

- Pattern modes inspect at most two candidate dashes per pattern entry and sum in exact integer arithmetic.
- A zero-length dash paints no butt-capped stroke. For two-value modes, an all-zero pattern is rejected; resolve it as solid yourself.

### End markers

| Option | Geometry |
| --- | --- |
| `axisDefaultEndMarkerStrokeWidth` | A non-zero axis-aligned L segment: the filled triangle of the default end marker (fixed 7×7 viewport, 10×10 viewBox, reference 9 5, stroke-width units, auto orientation) |
| `axisDefaultEndMarkerOutline: true` | Also the exact clipped outline, only when it is the verified solid one-unit miter stroke with miter limit at least 3 and the default viewport clip |
| `orientedDefaultEndMarkerStrokeWidth`, `orientedDefaultEndMarkerOutline` | Any L, Q or C route, including a moveto-only route, using the SVG terminal tangent (including zero-length segments) with exact algebraic arithmetic |
| `orientedExplicitEndMarker: { edgeStrokeWidth, closed }` | An attested end arrow with `viewBox="-10 -10 20 20"`, `refX=refY=0`, uniform scale, auto or certified cardinal orientation and a solid round 1-unit stroke. Optional `size` (smaller viewport dimension, default 7), `units` (`strokeWidth` default, or `userSpaceOnUse`), `direction` (0, 90, 180 or 270; omitted uses the route tangent). Checks the swept brush against the open stroke, or the closed stroke and fill |

- Select only one marker option per job.
- Verify the actual SVG geometry, marker paint and transforms before opting in. Non-uniform aspect ratios, other orientations and other marker styles need a different test.

### Worker limits

- Finite input numbers are treated as exact dyadics.
- You resolve the actual stroke width and choose geometry for caps, dashes, markers, clipping and custom renderers; the worker infers none of them.
- The route test uses an exact bounding-box rejection and degree-bounded root isolation per segment; cost depends on numeric values.
- Terminating the worker cancels without blocking the UI. No graph-size limit is imposed.
