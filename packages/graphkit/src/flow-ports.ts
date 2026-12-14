import type { WorkflowCanvasEdge, WorkflowCanvasNode } from './canvas.js';

type Side = 'top' | 'bottom' | 'left' | 'right';

export interface WorkflowPortsOptions {
  /** Source height used when `heights` has no entry, as for a node not measured yet. Defaults to 72. */
  readonly defaultHeight?: number;
  /** Source width used when the node has no width. Defaults to 280. */
  readonly defaultWidth?: number;
  /** Gap between layers of the layout that placed the nodes; the layered layout's default is 56. */
  readonly layerGap?: number;
}

/**
 * Pin an edge between ADJACENT layers to the flow's sides: it leaves the bottom (`down`) or right (`right`) of its
 * source and enters the top or left of its target. A branch then leaves from under its card instead of from whichever
 * corner the router finds nearest, which can draw a long loop across the canvas.
 *
 * An edge that skips a layer (a gap of two layer gaps or more) leaves from the side its target lies on and still
 * enters from the flow side, so it runs beside the nodes in between; such edges are moved after the others, as the
 * router gives later edges the outer input slot of a target. An edge whose ends overlap or touch along the flow, or a
 * skip edge whose ends are aligned across it, is returned unchanged. Positions are made absolute first (children are
 * relative to their parent). Returns a new array: a pinned edge is a copy, an unchanged edge keeps its object.
 */
export function withWorkflowPorts<E extends WorkflowCanvasEdge>(nodes: readonly WorkflowCanvasNode[], edges: readonly E[], direction: 'down' | 'right', heights: ReadonlyMap<string, number> = new Map(), options: WorkflowPortsOptions = {}): E[] {
  const defaultHeight = options.defaultHeight ?? 72; const defaultWidth = options.defaultWidth ?? 280; const layerGap = options.layerGap ?? 56;
  const byId = new Map(nodes.map(node => [node.id, node]));
  const absolute = (id: string): { x: number; y: number } => {
    const node = byId.get(id);
    if (!node) return { x: 0, y: 0 };
    const parent = node.parentId === undefined ? { x: 0, y: 0 } : absolute(node.parentId);
    return { x: parent.x + node.position.x, y: parent.y + node.position.y };
  };
  const down = direction === 'down';
  const pinned = edges.map((edge): E & { skip?: true } => {
    const source = byId.get(edge.source); const target = byId.get(edge.target);
    if (!source || !target) return edge;
    const from = absolute(source.id); const to = absolute(target.id);
    const extent = down ? heights.get(source.id) ?? defaultHeight : source.width ?? defaultWidth;
    const gap = down ? to.y - (from.y + extent) : to.x - (from.x + extent);
    if (gap <= 0) return edge;
    if (gap < 2 * layerGap) return { ...edge, sourcePort: (down ? 'bottom' : 'right') as Side, targetPort: (down ? 'top' : 'left') as Side };
    const across = down ? to.x - from.x : to.y - from.y;
    if (across === 0) return edge;
    return { ...edge, sourcePort: (down ? (across > 0 ? 'right' : 'left') : (across > 0 ? 'bottom' : 'top')) as Side, targetPort: (down ? 'top' : 'left') as Side, skip: true };
  });
  return [...pinned.filter(edge => !edge.skip), ...pinned.filter(edge => edge.skip).map(({ skip: _skip, ...edge }) => edge as unknown as E)];
}
