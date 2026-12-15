import type { WorkflowCanvasGraph, WorkflowCanvasNode } from './canvas.js';
import { createWorkflowLayeredLayout } from './layout-layered.js';
import { alignStagedCluster } from './layout-staged-align.js';

/** A graph and the stage (layered column) of every node; every node must have exactly one. */
export interface WorkflowStagedLayoutInput {
  readonly graph: WorkflowCanvasGraph;
  readonly stages: readonly { readonly id: string; readonly stage: number }[];
}

export interface WorkflowStagedLayoutOptions {
  readonly signal?: AbortSignal;
  /**
   * Nodes kept where they are. A cluster with a pinned node is not moved as a whole; its other nodes are lined up with
   * their neighbours around the pinned ones, never within the column gap of one. Every other cluster is aligned and
   * packed as usual, clear of those clusters.
   */
  readonly pinned?: ReadonlySet<string>;
  /** Node size. Defaults to the node's width and height, else 240 × 72. */
  readonly size?: (node: Readonly<WorkflowCanvasNode>) => { readonly width: number; readonly height: number };
}

/**
 * Keep the pinned nodes where they are and place every other node below them in a square-ish grid, one cell per
 * node, each cell as large as the largest free node plus a 56 px gap. Returns a new graph; the input is not changed.
 */
export function layoutWorkflowFallbackGrid(graph: WorkflowCanvasGraph, pinned: ReadonlySet<string>): WorkflowCanvasGraph {
  const fixed = graph.nodes.filter(node => pinned.has(node.id)); const free = graph.nodes.filter(node => !pinned.has(node.id));
  const gap = 56; const columns = Math.ceil(Math.sqrt(free.length));
  const width = free.reduce((largest, node) => Math.max(largest, node.width ?? 240), 0) + gap;
  const height = free.reduce((largest, node) => Math.max(largest, node.height ?? 72), 0) + gap;
  const left = fixed.length ? fixed.reduce((min, node) => Math.min(min, node.position.x), Infinity) : 0;
  const top = fixed.length ? fixed.reduce((max, node) => Math.max(max, node.position.y + (node.height ?? 72)), -Infinity) + gap : 0;
  const placed = new Map(free.map((node, index) => [node.id, { x: left + (index % columns) * width, y: top + Math.floor(index / columns) * height }]));
  return { nodes: graph.nodes.map(node => ({ ...node, position: { ...(placed.get(node.id) ?? node.position) } })), edges: graph.edges.map(edge => ({ ...edge })) };
}

/**
 * Lay out a graph from left to right in the supplied stages. Every edge joins a cluster, including edges excluded
 * from placement (`layout: false`) and feedback edges; edges never change the supplied stages. Inside each cluster,
 * every stage column is then ordered and placed next to its layout neighbours (see `alignStagedCluster`); pinned nodes
 * stay where they are and anchor their neighbours. The clusters without a pinned node are packed into landscape
 * shelves around the clusters that hold one (see below). A group and its children always share a cluster. Hidden nodes
 * and nodes inside a collapsed group keep their position and take no part in alignment or packing. Returns a new graph with every node's size set; the input is not changed. Rejects duplicate IDs, a
 * missing or invalid stage, a non-positive size, and an aborted signal.
 */
export async function layoutWorkflowStaged(input: WorkflowStagedLayoutInput, options: WorkflowStagedLayoutOptions = {}): Promise<WorkflowCanvasGraph> {
  const nodes = input.graph.nodes.map(node => ({ ...node, position: { ...node.position } }));
  const edges = input.graph.edges.map(edge => ({ ...edge }));
  const ids = new Set(nodes.map(node => node.id));
  if (ids.size !== nodes.length || nodes.some(node => !node.id)) throw new TypeError('Staged layout requires unique node IDs.');
  const stages = new Map<string, number>();
  for (const { id, stage } of input.stages) {
    if (!ids.has(id) || stages.has(id) || !Number.isSafeInteger(stage) || stage < 0) throw new TypeError('Staged layout requires one valid stage per node.');
    stages.set(id, stage);
  }
  if (stages.size !== nodes.length) throw new TypeError('Staged layout requires one valid stage per node.');
  const sizes = new Map(nodes.map(node => {
    const size = options.size?.(node) ?? { width: node.width ?? 240, height: node.height ?? 72 };
    if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) throw new TypeError('Staged layout requires positive finite node dimensions.');
    return [node.id, { width: size.width, height: size.height }] as const;
  }));
  const clusters = clustersOf(nodes, edges); const pinned = options.pinned ?? new Set<string>();
  const held = clusters.map(ids => ids.some(id => pinned.has(id)));
  // Clusters with a pinned node are laid out apart from the others, so unrelated clusters never push their free nodes
  // away from the pinned ones, and a free cluster is laid out as if nothing were pinned.
  const heldIds = new Set(clusters.filter((_, at) => held[at]).flat());
  const signal = options.signal ?? new AbortController().signal; const byId = new Map<string, { id: string; position: { x: number; y: number } }>();
  for (const part of heldIds.size ? [false, true] : [false]) {
    const members = heldIds.size ? nodes.filter(node => heldIds.has(node.id) === part) : nodes; if (!members.length) continue;
    const inside = heldIds.size ? edges.filter(edge => heldIds.has(edge.source) === part) : edges;
    const adapter = createWorkflowLayeredLayout({ components: 'cluster', pinned: part ? pinned : undefined, stage: node => stages.get(node.id), size: node => sizes.get(node.id)! });
    for (const position of await adapter({ nodes: members, edges: inside }, { direction: 'right', signal })) {
      byId.set(position.id, { id: position.id, position: { ...position.position } });
      // The layered layout can grow an expanded group around its children; that size is the one packed and returned.
      if (position.width !== undefined || position.height !== undefined) { const size = sizes.get(position.id)!; sizes.set(position.id, { width: position.width ?? size.width, height: position.height ?? size.height }); }
    }
  }
  // The layered layout omits hidden nodes and those inside a collapsed group: they keep their geometry and take no part
  // in alignment or packing.
  const omitted = nodes.filter(node => !byId.has(node.id));
  const shown = omitted.length ? clusters.map(ids => ids.filter(id => byId.has(id))) : clusters;
  const links = new Map<string, string[]>(); const linked = new Set<string>();
  for (const edge of edges) {
    if (edge.layout === false || !byId.has(edge.source) || !byId.has(edge.target) || !stages.has(edge.source) || !stages.has(edge.target) || stages.get(edge.source) === stages.get(edge.target)) continue;
    const pair = edge.source < edge.target ? `${edge.source}\u0000${edge.target}` : `${edge.target}\u0000${edge.source}`; if (linked.has(pair)) continue;
    linked.add(pair); for (const [from, to] of [[edge.source, edge.target], [edge.target, edge.source]] as const) { const list = links.get(from); if (list) list.push(to); else links.set(from, [to]); }
  }
  const origin = new Map(nodes.map(node => [node.id, (node.origin?.[1] ?? 0) * sizes.get(node.id)!.height]));
  const anchors = new Map(nodes.map(node => [node.id, node.origin ?? ([0, 0] as const)] as const));
  const boxes = new Map(nodes.filter(node => byId.has(node.id)).map(node => { const size = sizes.get(node.id)!; return [node.id, { x: byId.get(node.id)!.position.x - (node.origin?.[0] ?? 0) * size.width, width: size.width, height: size.height }] as const; }));
  const parented = new Set(nodes.filter(node => node.parentId !== undefined).map(node => node.id));
  const align = (ids: readonly string[], fixed?: ReadonlySet<string>) => {
    if (ids.some(id => parented.has(id))) return;
    const top = new Map(ids.map(id => [id, byId.get(id)!.position.y - origin.get(id)!]));
    alignStagedCluster(ids, stages, top, boxes, links, fixed);
    for (const id of ids) byId.get(id)!.position.y = top.get(id)! + origin.get(id)!;
  };
  for (const [at, ids] of shown.entries()) if (!held[at] && ids.length) align(ids);
  // The clusters with a pinned node share their stage columns, so they are lined up together, around the pinned nodes.
  if (heldIds.size) align(nodes.filter(node => heldIds.has(node.id) && byId.has(node.id)).map(node => node.id), pinned);
  if (options.signal?.aborted) throw new DOMException('Layout cancelled.', 'AbortError');
  const packed = shown.map((ids, at) => [ids, held[at]!] as const).filter(([ids]) => ids.length);
  const parents = new Map(nodes.filter(node => node.parentId !== undefined).map(node => [node.id, node.parentId!] as const));
  packClusters(packed.map(([ids]) => ids), packed.map(([, isHeld]) => isHeld), byId, sizes, anchors, parents);
  for (const node of omitted) byId.set(node.id, { id: node.id, position: { ...node.position } });
  return {
    nodes: nodes.map(node => {
      const position = byId.get(node.id);
      if (!position) throw new Error(`Staged layout omitted node ${node.id}.`);
      const size = sizes.get(node.id)!;
      return { ...node, ...size, position: { ...position.position } };
    }),
    edges,
  };
}

const CLUSTER_GAP = 40;
/** World pixels a 1400 px wide view shows at a readable zoom (0.75), less the fit padding. */
const SHELF_WIDTH = 1800;

/**
 * Connected clusters over every edge (excluded and feedback edges too) and every parent link, in node order, so a group
 * and its children are always laid out together.
 */
function clustersOf(nodes: readonly WorkflowCanvasNode[], edges: readonly { source: string; target: string }[]): string[][] {
  const parent = new Map(nodes.map(node => [node.id, node.id]));
  const root = (id: string): string => { let current = id; while (parent.get(current) !== current) current = parent.get(current)!; parent.set(id, current); return current; };
  for (const edge of edges) if (parent.has(edge.source) && parent.has(edge.target)) parent.set(root(edge.source), root(edge.target));
  for (const node of nodes) if (node.parentId !== undefined && parent.has(node.parentId)) parent.set(root(node.id), root(node.parentId));
  const members = new Map<string, string[]>();
  for (const node of nodes) { const key = root(node.id); members.set(key, [...(members.get(key) ?? []), node.id]); }
  return [...members.values()];
}

type Rect = { left: number; top: number; right: number; bottom: number };

/**
 * Pack whole clusters into landscape shelves. The layered layout stacks staged clusters one per row (it shares the
 * stage columns across clusters), so a graph of many small clusters became a column thousands of pixels tall. Each
 * cluster keeps its own stage columns and its order (top first, then left); the shelves are about one view wide (at
 * most 1.8 times their height), and never narrower than the widest cluster. Bounds are node boxes (a position minus its
 * origin times its size) in world coordinates: a child's position is relative to its parent's box, so each box is
 * resolved once through its parent chain. Only a cluster's hierarchy roots (nodes whose parent is not in the cluster)
 * are moved in place by the box translation; their children follow them.
 *
 * A held cluster (one with a pinned node) never moves; it is an obstacle, grown by the cluster gap on every side.
 * The shelves then start at the held clusters' top left corner, and a cluster that would touch an obstacle moves right
 * past it, or to the next shelf when it no longer fits the shelf width. A shelf where nothing fits moves down to the
 * nearest bottom of an obstacle that blocked it, so every attempt makes progress. Shelves only move down and clusters
 * on one shelf only move right, so packed clusters never meet each other, and the check keeps them off every
 * obstacle. With H held and C free clusters: at most H + 2 shelves and H moves per shelf per cluster, each checked
 * against H obstacles, so O(C log C + C · H³) time (O(C log C) without held clusters) and O(C + H) memory. Without
 * held clusters this is exactly the unpinned packing.
 */
function packClusters(clusters: readonly (readonly string[])[], held: readonly boolean[], at: Map<string, { position: { x: number; y: number } }>, sizes: ReadonlyMap<string, { width: number; height: number }>, origins: ReadonlyMap<string, readonly [number, number]>, parents: ReadonlyMap<string, string>): void {
  // World box corner of every node, memoised so each parent chain is walked once: O(N) over all clusters.
  const world = new Map<string, { x: number; y: number }>();
  const cornerOf = (id: string): { x: number; y: number } => {
    const known = world.get(id); if (known) return known;
    const chain: string[] = []; let current: string | undefined = id;
    while (current !== undefined && at.has(current) && !world.has(current)) { chain.push(current); current = parents.get(current); }
    let base = current !== undefined && world.has(current) ? world.get(current)! : { x: 0, y: 0 };
    for (let i = chain.length - 1; i >= 0; i--) {
      const item = chain[i]!; const size = sizes.get(item)!; const [ox, oy] = origins.get(item)!; const position = at.get(item)!.position;
      base = { x: base.x + position.x - ox * size.width, y: base.y + position.y - oy * size.height }; world.set(item, base);
    }
    return world.get(id)!;
  };
  const boxes = clusters.map(ids => {
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
    for (const id of ids) { const size = sizes.get(id)!; const { x, y } = cornerOf(id); left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + size.width); bottom = Math.max(bottom, y + size.height); }
    const members = new Set(ids);
    return { ids: ids.filter(id => { const parent = parents.get(id); return parent === undefined || !members.has(parent); }), left, top, width: right - left, height: bottom - top };
  });
  const obstacles: Rect[] = boxes.filter((_, index) => held[index]).map(box => ({ left: box.left - CLUSTER_GAP, top: box.top - CLUSTER_GAP, right: box.left + box.width + CLUSTER_GAP, bottom: box.top + box.height + CLUSTER_GAP }));
  if (!obstacles.length && clusters.length < 2) return;
  const free = boxes.filter((_, index) => !held[index]).sort((a, b) => a.top - b.top || a.left - b.left);
  if (!free.length) return;
  const area = free.reduce((sum, cluster) => sum + (cluster.width + CLUSTER_GAP) * (cluster.height + CLUSTER_GAP), 0);
  // About one view wide at a readable zoom, so the chart reads down like a list and seldom needs a sideways pan.
  const budget = Math.max(Math.max(...free.map(cluster => cluster.width)), Math.min(SHELF_WIDTH, Math.sqrt(area * 1.8)));
  const startX = obstacles.length ? Math.min(...obstacles.map(box => box.left + CLUSTER_GAP)) : 0;
  const startY = obstacles.length ? Math.min(...obstacles.map(box => box.top + CLUSTER_GAP)) : 0;
  const blocking = (box: Rect) => obstacles.filter(item => item.left < box.right && box.left < item.right && item.top < box.bottom && box.top < item.bottom);
  let x = startX; let y = startY; let shelf = 0;
  for (const cluster of free) {
    for (;;) {
      const fits = x === startX || x + cluster.width <= startX + budget;
      const hits = blocking({ left: x, top: y, right: x + cluster.width, bottom: y + cluster.height });
      if (fits && !hits.length) break;
      // Past every obstacle it touches, when the cluster still fits the shelf there.
      const next = hits.length ? Math.max(...hits.map(item => item.right)) : Infinity;
      if (next + cluster.width <= startX + budget) { x = next; continue; }
      if (shelf > 0) { x = startX; y += shelf + CLUSTER_GAP; shelf = 0; continue; }
      // Nothing fits on this empty shelf: go down to the nearest bottom of an obstacle across its width.
      y = Math.min(...blocking({ left: startX, top: y, right: startX + Math.max(budget, cluster.width), bottom: y + cluster.height }).map(item => item.bottom)); x = startX;
    }
    for (const id of cluster.ids) { const position = at.get(id)!.position; position.x += x - cluster.left; position.y += y - cluster.top; }
    x += cluster.width + CLUSTER_GAP * 2; shelf = Math.max(shelf, cluster.height);
  }
}
