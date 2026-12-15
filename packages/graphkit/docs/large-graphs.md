# Large graphs

| Reader need | Outcome |
| --- | --- |
| Keep a graph with many nodes responsive | Viewport culling keeps only visible elements in the live DOM |
| Show a large graph quickly on first load | Progressive mounting draws priority nodes first from host-supplied geometry |

Both features are opt-in and need host capabilities. When the host cannot provide them safely, the canvas keeps the content connected and renders everything.

## Viewport culling

Turn it on with `onlyRenderVisibleElements: true` and a `culling` capability.

| Capability member | Host responsibility |
| --- | --- |
| `nodeBounds(node, element)` | Conservative full visual bounds, or `null` |
| `edgeBounds(edge, geometry, parts)` | Bounds including stroke and hit area, markers, labels and every edge control |
| `subscribeInvalidation(listener)` | Notify synchronously when theme, stylesheet or CSSOM, fonts, resources or external geometry may change |
| Revision | A token covering everything export-visible |
| `stage(context)` | A connected, isolated-document stage that rebuilds every detached node and edge part for PNG capture |
| `onFallback()` | Called once when safe culling is unavailable |
| `customNode`, `customEdge`, `canStageCustomScene()` | Certify custom renderers (see below) |

### Fallback rules

- If the capability or safe bounds are unavailable, the affected content stays in the live DOM. The canvas calls `onFallback` or reports `CULLING_UNAVAILABLE` through `onDiagnostic`.
- Unknown bounds and selected nodes stay connected.
- Do not mutate the live scene while staging.
- Eligible built-in cards, groups and nodes keep accessible placeholders. Group controls stay connected. Resource changes remount a detached card.

### Geometry refresh

- When an invalidation restores a culled node with a changed positive `offsetWidth` or `offsetHeight`, the canvas refreshes node geometry and routes before the call returns. A later `fitView` uses the new geometry. Browsers round these values to whole CSS pixels.
- Without `ResizeObserver`, font completion or failure refreshes node shapes and reroutes the graph.
- For flat graphs with a current culling capability, built-in cards are remeasured and unchanged certified custom nodes and edges can stay suspended. Changed culled edges are restored one by one before their renderer updates.
- A controlled host can label its synchronous measurement acceptance with `canvas.measurementSource` to keep this path. Unlabelled or changed host commits, nested nodes, custom nodes that need measurement and invalidated capabilities use the full refresh.
- Report font and other resource changes through your invalidation contract. The refresh traverses nodes and edges and rebuilds the culling index; sorting and routing cost extra.

### Custom renderers under culling

| Part | Contract |
| --- | --- |
| `culling.customNode` | Certifies a custom node renderer's suspend and resume lifecycle and provides an accessible, focus-restoring proxy |
| `snapshotForExport(element, signal)` | Returns a detached visual and `dispose()`. Serialize your own shadow DOM, canvas pixels and other opaque state |
| `canStageCustomScene()` | Certifies that the stage keeps all connected custom content |
| `stage` | Must replace the supplied `connectedCustom` elements as well as detached placeholders |
| `culling.customEdge` | For a custom SVG edge or label: a lease that keeps renderer state, an accessible focus-restoring SVG proxy and a self-contained SVG snapshot. The stage replaces every detached edge part by edge ID and part name, keeping SVG layer order |
| Revision getters | Side-effect-free; return a new token for every export-visible renderer change |

- Without serialization or stage certification, the canvas restores culled elements and uses its live export path.
- Known open shadow content without a serializer fails explicitly. Closed shadow roots cannot be discovered and must be declared by the host.
- Without a suitable lease, serializer, full edge bounds or stage certification, a custom edge stays connected.
- The host certifies full visual bounds and revision and invalidation behaviour.
- Custom SVG edge suspension and export have prepared automated coverage; browser and unit verification are still pending.

The playground's culling and custom-renderer pages show examples.

### Export with culling

- A stale or unsafe staged export fails explicitly so the host can retry.
- A custom stage must rebuild the rendered scene, keep referenced SVG definitions in its own tree, and let image selection and decoding settle before capture. See [Export](export.md#svg-definitions).

## Progressive mounting

`progressive: { geometry, priorityIds?, captureTimeoutMs? }` mounts the graph in priority order from host geometry.

| Rule | Detail |
| --- | --- |
| Geometry | A revisioned snapshot of the visible graph's flow-coordinate node boxes and edge anchors. The revision must change whenever layout, relevant styling or handle geometry changes, and is never reused |
| Adapter | `createWorkflowProgressiveGeometryHost` adapts host geometry resolvers to this contract |
| Validation | Mounted geometry is checked. A stale, incomplete or mismatching snapshot falls back to a full render |
| Timeout | A capture not done within `captureTimeoutMs` (default 1000 ms) is aborted, reported and replaced by a full render. React to abort; you may return a `dispose` callback for capture resources, also run when a late result is discarded |
| Interaction | Focus, export, graph changes and other interactions fall back to a full render |
| Full-render cases | Culling, built-in group headers, required measurement, custom routing measurement, and snapshots with visual regions or envelopes |
| Thresholds | None: there is no node or edge count threshold |

### Standalone scheduler

`createWorkflowProgressiveMount` is an independent scheduling primitive.

- The host supplies the graph, a clock, synchronous mount callbacks and `hasNode` and `hasEdge` checks. Callbacks must throw before committing on failure.
- It mounts requested nodes and their ancestors first, queues edges after both endpoints and passes each source index to the host.
- Missing parents, cycles and dangling edges produce diagnostics.
- `materializeNode`, `whenComplete(signal)`, `cancel` and `destroy` support focus, waiting and cleanup.
- `createWorkflowProgressiveClock` uses animation frames while visible and timers while hidden.
