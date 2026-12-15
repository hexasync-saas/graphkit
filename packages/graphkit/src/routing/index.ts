// Routing core (story 1.2): pure functions, no Vue, no DOM.
export type { NodeShape, Point, Rect, Side } from './types.js'
export * from './constants.js'
export { bezierAt, type PathSegment, type RouteGeometry, sampleGeometry } from './geometry.js'
export { type RoutableEdge, type Route, type RouteAnchor, type RouteKind, routeEdges } from './route-edges.js'
export { preferredSides, type SidePair } from './sides.js'
// Flowchart shapes (story 4.1). Of these the package exports `shapeOutline` only (R1-A-S5).
export { HEXAGON_POINT, shapeBands, shapeOutline, shapePadding, spreadPoint, SUBROUTINE_BAND } from './shapes.js'

export { routeThroughControlPoints, createCustomRouteResolver } from './custom-route.js';
