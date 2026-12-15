import type { RouteGeometry } from './geometry.js'
import type { WorkflowRotatedBox, WorkflowRotatedShapeKind } from './rotated-geometry.js'

/**
 * A node's drawn outline in its box (PRD §8 I1). Geometric names, not flowchart meanings: the app maps its kinds to
 * them. `rect` when absent.
 */
export type NodeShape = 'rect' | 'stadium' | 'hexagon' | 'diamond' | 'ellipse' | 'delay' | 'subroutine'

/** An axis-aligned box: a node's border in canvas coordinates. */
export interface WorkflowRoutingVisualRegion {
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  intersects(geometry: RouteGeometry): boolean
}
/** Optional narrow-phase region snapshots. Providers must remain stable for a routing pass. */
export interface WorkflowRoutingVisual {
  readonly clearance: WorkflowRoutingVisualRegion
  readonly inner: WorkflowRoutingVisualRegion
  /** Explicit physical regions outside the body. Omit to keep a host envelope conservative. */
  readonly extras?: readonly { readonly clearance: WorkflowRoutingVisualRegion; readonly own: WorkflowRoutingVisualRegion; readonly exact?: boolean }[]
  /** Optional visual outline used by opt-in graph-space queries. */
  readonly geometry?: { readonly box: Readonly<WorkflowRotatedBox>; readonly angle: number; readonly shape: WorkflowRotatedShapeKind }
  /** False denotes a conservative broad-phase region rather than exact clearance. */
  readonly clearanceExact?: boolean
}
export interface Rect {
  /** Optional opt-in rotated body; legacy boxes omit this field. */
  visual?: WorkflowRoutingVisual
  id: string
  x: number
  y: number
  w: number
  h: number
  /** The outline drawn in the box; routing puts endpoints on it (story 4.1, I2). A rectangle when absent. */
  shape?: NodeShape
  /** The frame the box is drawn inside (a group node's id); absent at the top level. Routing reads it for obstacles. */
  parent?: string
  /**
   * The whole box the node takes, canvas coordinates, when the outlined box above is only part of it (a collapsed
   * group: its card, then its toggle). Other edges keep out of all of it; the node's own edges attach to the outlined
   * box. The outlined box when absent.
   */
  envelope?: { x: number; y: number; w: number; h: number }
}

/** A side of a box, where an arrow leaves or enters it. */
export type Side = 'top' | 'bottom' | 'left' | 'right'

export interface Point {
  x: number
  y: number
}

/**
 * A node as layout and routing see it. `width`/`height` are what they read: in a canvas, Vue Flow's
 * measured dimensions; in tests, the fixture loader's fixed size.
 */
export interface GraphNode {
  id: string
  width: number
  height: number
  position?: Point
  /** Free string; the library never interprets it. */
  kind?: string
  data?: unknown
  /**
   * The group node this node is drawn inside. A node whose parent is missing, is not a group or lies on a parent cycle
   * is not drawn (`drawnGraph`). Its position is relative to the parent's.
   */
  parent?: string
  /**
   * Present on a group: a frame whose header is this node's own box. Collapsed, its descendants are not drawn and it
   * lays out as an ordinary node; expanded, it frames its drawn children.
   */
  group?: { expanded: boolean }
  /**
   * The node's stage in a layered reading order: a non-negative integer. When any node of a container has one, that
   * container is laid out in stages: every node of stage `k` comes after every node of stages below `k` along the
   * layout direction, whatever its edges, and the nodes inside a stage are ordered to minimise crossings. A node
   * without one is placed by its edges alone. Any other value is ignored.
   */
  layer?: number
  /**
   * The part of the node's box its edges attach to, offset in the box (layout px), when that is not the whole box: a
   * collapsed group's card, beside its toggle (routing reads it as the outlined `Rect`, the box as its `envelope`). The
   * layout lines this part's centre up across the flow with the nodes before and after it, so a straight relation is
   * drawn straight, and keeps the rest of the box (the toggle) free. Ignored on a frame. The whole box when absent.
   */
  card?: { x: number; y: number; width: number; height: number }
}

export type EdgeVariant = 'default' | 'failure'

export interface GraphEdge {
  id: string
  source: string
  target: string
  /** Pin the endpoint to this side of the source outline; absent lets routing choose. */
  sourcePort?: Side
  /** Pin the endpoint to this side of the target outline; absent lets routing choose. */
  targetPort?: Side
  label?: string
  variant: EdgeVariant
  /**
   * `false`: drawn and routed, but the layout never places a node by it (an overlay relation: neither layering nor
   * crossing minimisation sees it). `true` or absent: laid out.
   */
  layout?: boolean
}
