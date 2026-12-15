# Edge routing

| Reader need | Outcome |
| --- | --- |
| Edges that do not cross nodes | The canvas routes every edge around node obstacles and reroutes when nodes move or resize |
| Route against the real card shape | A measured outline and obstacle envelope replace the node box for routing |
| Route around rotated nodes | A rotated route visual keeps routes clear of rotated bodies |

A **route** is the computed path of one edge, in flow coordinates. Routing runs in the canvas; you do not call it directly.

## Read routes

| API | Returns |
| --- | --- |
| `canvas.getEdgeRoute(id)` | The current route of one edge |
| `canvas.onRoutesChange(listener)` | A subscription to route updates; returns an unsubscribe function |
| `canvas.onNodeGeometryChange(listener)` | A subscription to node geometry changes |

To draw your own edge along the route, see [Custom renderers](renderers.md#custom-edges).

## Routing options

| Option | Type | Default | Effect |
| --- | --- | --- | --- |
| `routing.requireMeasured` | `boolean` | `false` | Hold existing routes while a visible node has zero measured size. The default uses graph dimensions or standard fallback sizes |
| `routing.measureNodeGeometry(node, geometry)` | function | none | Return a card `outline` and an optional obstacle `envelope` in node-local flow coordinates, or `undefined` to route against the whole node |
| `routing.onPrecisionAdvisory` | function | none | Reports nodes whose rotated clearance is conservative |
| `edgeGeometry` | object | none | Path geometry options for built-in edge types |

## Measured node geometry

- The envelope must contain the node and the outline.
- When host geometry changes, call `canvas.updateNodeInternals(id)` or the renderer's `requestMeasurement()`. This includes position-only changes. The measurement is not written to graph state.
- Invalid geometry reports `ROUTING_GEOMETRY_FAILED` and falls back to the node box.

## Rotated nodes

For a node rotated with `bindWorkflowNodeRotation` (see [Resize and edit geometry](resize.md#rotate-a-node)), return `visual` from `routing.measureNodeGeometry`, built with `createWorkflowRotatedRouteVisual` from the node's flow-coordinate box and current angle.

| Body shape | Clearance |
| --- | --- |
| Rectangle, diamond | An L-infinity clearance polygon |
| Ellipse | A bounded predicate that marks numerically indeterminate cases as blocked |

- `routing.onPrecisionAdvisory` and `canvas.getConservativeRoutingNodes()` expose the ellipse limitation.
- Hosts with visuals outside the body may provide explicit visual regions. An unspecified envelope stays conservative.
- `getNodeVisualBounds` and `isNodeVisualIntersecting` are opt-in visual queries. The graph-coordinate bounds and intersection APIs keep their original, unrotated behaviour.
- Custom renderers must supply their own visual geometry for these queries.
- Exact floating-point behaviour for extreme coordinates and arbitrary custom visual providers is not verified across browsers.

## Related

- [Viewport and navigation](viewport.md#jump-links) for long edges drawn as jump links.
- [Rendering](rendering.md#measurement) for measurement before first paint.
- [Large graphs](large-graphs.md) for culling and its route refresh rules.
