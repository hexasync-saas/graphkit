# Edge routing

Let every edge travel around the nodes instead of through them, and tell the canvas the real shape of a node when its box is not enough.

| Item | Detail |
| --- | --- |
| Use it when | Edges must avoid a part that sticks out of a node, end on a card's real outline, or clear a rotated node |
| Entry point | The `routing` option of `createWorkflowCanvas`, and `canvas.getEdgeRoute(id)` to read a result |
| Bounded context | [Routing](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Rendering](rendering.md), [Custom renderers](renderers.md), [Viewport](viewport.md), [Resize](resize.md) |

Routing runs by itself. The canvas computes a [route](concepts.md#glossary) for every edge and computes it again when a node moves or resizes. You never call the router.

## Guides

### Read the route of an edge

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Read the current route of the `next` edge.

   ```ts
   // routes.ts
   const route = canvas.getEdgeRoute('next');
   console.log(route?.path, route?.label);
   ```

2. Subscribe to route updates. The listener receives every route by edge ID.

   ```ts
   // routes.ts
   const stop = canvas.onRoutesChange((routes) => {
     console.log('New path', routes.get('next')?.path);
   });
   ```

3. Stop listening when you no longer need the updates.

   ```ts
   // routes.ts
   stop();
   ```

**Result:** you have the SVG path, the endpoints and the label point of the edge, and you hear about each change. To draw your own edge along the route, see [Custom renderers](renderers.md#custom-edges).

### Let edges avoid a custom obstacle

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

In this example, nodes of type `badged` show a 24 px badge above their box. Edges must not cross the badge.

1. Write a function that returns an obstacle envelope. Coordinates are node-local: `(0, 0)` is the node's top-left corner.

   ```ts
   // badge-geometry.ts
   import type {
     WorkflowCanvasNode,
     WorkflowRoutingBox,
   } from '@beehexa/graphkit';

   const badge = 24;

   export function badgeGeometry(
     node: WorkflowCanvasNode,
     box: WorkflowRoutingBox,
   ) {
     if (node.type !== 'badged') return undefined;
     return {
       outline: { x: 0, y: 0, width: box.width, height: box.height },
       envelope: {
         x: 0,
         y: -badge,
         width: box.width,
         height: box.height + badge,
       },
     };
   }
   ```

2. Pass it as `routing.measureNodeGeometry`. Optional: log the geometry the canvas rejects with `onDiagnostic`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';
   import { badgeGeometry } from './badge-geometry';

   const canvas = createWorkflowCanvas(host, graph, {
     routing: { measureNodeGeometry: badgeGeometry },
     onDiagnostic: (diagnostic) => {
       if (diagnostic.code === 'ROUTING_GEOMETRY_FAILED') {
         console.warn(diagnostic.elementId, diagnostic.message);
       }
     },
   });
   ```

3. Tell the canvas when a badge changes size or place. Do this even when only its position changes.

   ```ts
   // main.ts
   const badged = graph.nodes.filter((node) => node.type === 'badged');
   canvas.updateNodeInternals(badged.map((node) => node.id));
   ```

**Result:** edges end on the node box and travel around the badge. Return `undefined` for every other node to keep whole-node routing.

### End edges on the card instead of the whole node

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

In this example, a 56 px card sits at the top of a taller node, with a caption under it.

1. Return the card box as the `outline`. Without an `envelope`, the whole node stays the obstacle.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     routing: {
       measureNodeGeometry: (node, box) => ({
         outline: { x: 0, y: 0, width: box.width, height: 56 },
       }),
     },
   });
   ```

2. Call `canvas.updateNodeInternals(id)` when the card moves inside the node.

**Result:** edges attach to the card's border, and they still do not cross the caption.

### Hold routes until nodes are measured

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

By default, the canvas routes at once with graph sizes or standard fallback sizes. Use this when a first route with fallback sizes would look wrong.

1. Set `routing.requireMeasured`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     routing: { requireMeasured: true },
   });
   ```

**Result:** routes and jump decisions wait while any visible node has a zero measured size.

### Route around a rotated node

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md). You rotate nodes with `bindWorkflowNodeRotation`, see [Resize](resize.md#rotate-a-node).

1. Read the angle, in degrees, from where you store it. This example uses `node.data.angle`.

   ```ts
   // rotation.ts
   import type { WorkflowCanvasNode } from '@beehexa/graphkit';

   export const angleOf = (node: WorkflowCanvasNode) =>
     (node.data as { angle?: number } | undefined)?.angle ?? 0;
   ```

2. Pass a function that returns a rotated route visual built from the node's box and angle. Optional: add `onPrecisionAdvisory` to hear about conservative clearances.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     createWorkflowRotatedRouteVisual,
   } from '@beehexa/graphkit';
   import { angleOf } from './rotation';

   const canvas = createWorkflowCanvas(host, graph, {
     routing: {
       measureNodeGeometry: (node, box) => {
         const angle = angleOf(node);
         if (!angle) return undefined;
         return {
           outline: { x: 0, y: 0, width: box.width, height: box.height },
           visual: createWorkflowRotatedRouteVisual(box, angle, 'rect'),
         };
       },
       onPrecisionAdvisory: ({ nodeId, message }) => {
         console.info(nodeId, message);
       },
     },
   });
   ```

3. Optional: list the nodes that route with a conservative clearance, such as rotated ellipses.

   ```ts
   // main.ts
   console.log(canvas.getConservativeRoutingNodes());
   ```

**Result:** routes stay clear of the rotated body, not of its unrotated box.

## How it works

```mermaid
flowchart LR
  Box["Node box in flow coordinates"] --> Ask{"Your measureNodeGeometry returns a measurement?"}
  Ask -- "Yes" --> Yours["Outline, envelope and visual from your app"]
  Ask -- "No" --> Whole["Whole node box as outline and obstacle"]
  Yours --> Router["Router finds a path around every obstacle"]
  Whole --> Router
  Router --> Clear{"A clear path exists?"}
  Clear -- "Yes" --> Line["Edge drawn as a routed line"]
  Clear -- "No" --> Jump["Edge drawn as a jump link"]
```

The canvas routes in flow coordinates, so pan and zoom never change a route. It routes again when a node moves or resizes, and when you call `canvas.updateNodeInternals(id)`.

When no clear path exists, the edge becomes a [jump link](viewport.md#jump-links) instead of crossing a node. Set `jumps: false` to draw every edge, including blocked routes.

For a group header, the canvas measures the header card itself when your function returns `undefined`. Your measurement is never written to the graph data.

## Reference

### Routing options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `routing.requireMeasured` | `boolean` | `false` | Holds existing routes while a visible node has a zero measured size |
| `routing.measureNodeGeometry` | `(node, box) => measurement \| undefined` | none | Returns the [measured geometry](#measured-node-geometry) of a node |
| `routing.onPrecisionAdvisory` | `({ nodeId, message }) => void` | none | Reports nodes whose rotated clearance is conservative |
| `jumps` | `boolean` | `true` | `false` draws every edge, including blocked routes, instead of jump links |
| `edgeGeometry` | `WorkflowVueEdgeGeometryOptions` | none | Path options for edges with a built-in `type`; see [Built-in edge types](#built-in-edge-types) |

### Measured node geometry

`measureNodeGeometry(node, box)` receives a copy of the node and its box `{ x, y, width, height }` in flow coordinates. It returns `undefined` or this measurement. All boxes are node-local flow units, independent of pan and zoom.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `outline` | `{ x, y, width, height }` | yes | The card border that edges end on. Width and height must be above 0 |
| `envelope` | `{ x, y, width, height }` | no | The obstacle edges avoid. Must contain the node box and the outline. Defaults to the node box |
| `visual` | `WorkflowRoutingVisual` | no | A rotated body built with `createWorkflowRotatedRouteVisual` |

### Route

`canvas.getEdgeRoute(id)` returns this object, or `undefined` for an unknown edge.

| Field | Type | Meaning |
| --- | --- | --- |
| `source`, `target` | `{ x, y }` | Endpoints on the node borders, after spreading |
| `sourceSide`, `targetSide` | `'top' \| 'right' \| 'bottom' \| 'left'` | The side each endpoint leaves or enters |
| `path` | `string` | SVG path data |
| `label` | `{ x, y }` | Where the label is drawn |
| `geometry` | `RouteGeometry` | The drawn geometry as segments |
| `clear` | `boolean` | `false` when no path avoids every node; the edge is then drawn as a jump link |
| `laneX` | `number \| null` | x of a lane's vertical leg; `null` for curves and self-loops |

### Methods

| Method | Returns | Description |
| --- | --- | --- |
| `getEdgeRoute(id)` | `Route \| undefined` | The current route of one edge |
| `onRoutesChange(listener)` | `() => void` | Calls `listener(routes)` with a `Map` of routes on each update; returns an unsubscribe function |
| `onNodeGeometryChange(listener)` | `() => void` | Calls `listener()` when node geometry changes; returns an unsubscribe function |
| `updateNodeInternals(id \| ids)` | `void` | Measures the nodes again and routes their edges again |
| `getConservativeRoutingNodes()` | `string[]` | IDs of nodes whose rotated clearance is conservative |
| `getNodeVisualBounds(id)` | `{ x, y, width, height } \| undefined` | Opt-in bounds of the rotated visual |
| `isNodeVisualIntersecting(id, area, partially?)` | `boolean` | Opt-in intersection test against the rotated visual |

A custom renderer can call `context.commands.requestMeasurement()` instead of `updateNodeInternals`.

### Rotated nodes

`createWorkflowRotatedRouteVisual(box, angle, shape)` takes the node box in flow coordinates and an angle in degrees.

| `shape` | Clearance |
| --- | --- |
| `'rect'`, `'diamond'` | An exact L-infinity clearance polygon |
| `'ellipse'` | A bounded test that marks numerically uncertain cases as blocked; conservative |

`getNodeVisualBounds` and `isNodeVisualIntersecting` use the rotated visual. The graph-coordinate bounds and intersection methods keep their unrotated behaviour.

### Built-in edge types

An edge `type` of `straight`, `bezier`, `simplebezier`, `step` or `smoothstep` draws that path shape between routed endpoints.

| Field of `edgeGeometry` | Applies to |
| --- | --- |
| `compatibility` | Always `'vue-flow'` |
| `curvature` | `bezier` |
| `offset`, `borderRadius`, `stepPosition`, `centerX`, `centerY` | `step`, `smoothstep` |

An edge's own `pathOptions` override `edgeGeometry` for that edge.

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| The envelope does not contain the node box or the outline | `ROUTING_GEOMETRY_FAILED` diagnostic; the node routes as its whole box | Grow the envelope |
| A box is not finite, or the outline has a zero width or height | `ROUTING_GEOMETRY_FAILED` diagnostic; the node routes as its whole box | Return finite, non-empty boxes |
| `measureNodeGeometry` throws | `ROUTING_GEOMETRY_FAILED` diagnostic; the node routes as its whole box | Fix the function |
| Your geometry moves without the node resizing | The route keeps the old geometry | Call `updateNodeInternals(id)` or `requestMeasurement()` |
| A rotated ellipse | Clearance is conservative; a valid path can be reported blocked | Read `onPrecisionAdvisory` or `getConservativeRoutingNodes()` |
| A rotated visual has parts outside the body and no explicit regions | The envelope stays conservative | Add `extras` regions to your `WorkflowRoutingVisual` |
| `onPrecisionAdvisory` throws | `ROUTING_ADVISORY_FAILED` diagnostic | Fix the listener |
| A custom node renderer draws a rotated body | Visual queries know nothing about it | Supply its `visual` from `measureNodeGeometry` |
| Extreme coordinates or your own visual regions | Exact floating-point behaviour is not verified across browsers | Test in your target browsers |
| An edge has a built-in `type` such as `bezier` | Its path uses routed endpoints but does not avoid obstacles | Leave `type` unset for an obstacle-avoiding route |
| No path avoids every node | The edge is drawn as a jump link | Set `jumps: false` to draw it anyway |
| `requireMeasured` is on and a visible node never gets a size | Its routes stay held | Give the node a size or make it measurable |

## Related

- [Viewport](viewport.md#jump-links): long and blocked edges drawn as jump links.
- [Rendering](rendering.md#measurement): node sizes before the first measurement.
- [Large graphs](large-graphs.md): culling and when routes refresh.
- [Custom renderers](renderers.md#custom-edges): draw your own edge along the route.
