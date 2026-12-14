import type { WorkflowCanvasGraph, WorkflowCanvasNode } from './canvas.js';
import { createWorkflowLayeredLayout } from './layout-layered.js';

/** A graph and the stage (layered column) of every node; every node must have exactly one. */
export interface WorkflowStagedLayoutInput {
  readonly graph: WorkflowCanvasGraph;
  readonly stages: readonly { readonly id: string; readonly stage: number }[];
}

export interface WorkflowStagedLayoutOptions {
  readonly signal?: AbortSignal;
  /** Nodes kept where they are. When any node is pinned, clusters are not packed, so a manual arrangement never moves. */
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
 * from placement (`layout: false`) and feedback edges; edges never change the supplied stages. Without pinned nodes,
 * whole clusters are then packed into landscape shelves (see below). Returns a new graph with every node's size set;
 * the input is not changed. Rejects duplicate IDs, a missing or invalid stage, a non-positive size, and an aborted
 * signal.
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
  const adapter = createWorkflowLayeredLayout({ components: 'cluster', pinned: options.pinned, stage: node => stages.get(node.id), size: node => sizes.get(node.id)! });
  const positions = await adapter({ nodes, edges }, { direction: 'right', signal: options.signal ?? new AbortController().signal });
  const byId = new Map(positions.map(position => [position.id, { ...position, position: { ...position.position } }]));
  if (!options.pinned?.size) packClusters(nodes, edges, byId, sizes);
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
 * Pack whole clusters into landscape shelves. The layered layout stacks staged clusters one per row (it shares the
 * stage columns across clusters), so a graph of many small clusters became a column thousands of pixels tall. Each
 * cluster keeps its own stage columns and its order (top first, then left); the shelves are about one view wide (at
 * most 1.8 times their height), and never narrower than the widest cluster. Positions are moved in place.
 */
function packClusters(nodes: readonly WorkflowCanvasNode[], edges: readonly { source: string; target: string }[], at: Map<string, { position: { x: number; y: number } }>, sizes: ReadonlyMap<string, { width: number; height: number }>): void {
  const parent = new Map(nodes.map(node => [node.id, node.id]));
  const root = (id: string): string => { let current = id; while (parent.get(current) !== current) current = parent.get(current)!; parent.set(id, current); return current; };
  for (const edge of edges) if (parent.has(edge.source) && parent.has(edge.target)) parent.set(root(edge.source), root(edge.target));
  const members = new Map<string, string[]>();
  for (const node of nodes) { const key = root(node.id); members.set(key, [...(members.get(key) ?? []), node.id]); }
  if (members.size < 2) return;
  const clusters = [...members.values()].map(ids => {
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
    for (const id of ids) { const { x, y } = at.get(id)!.position; const size = sizes.get(id)!; left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + size.width); bottom = Math.max(bottom, y + size.height); }
    return { ids, left, top, width: right - left, height: bottom - top };
  }).sort((a, b) => a.top - b.top || a.left - b.left);
  const area = clusters.reduce((sum, cluster) => sum + (cluster.width + CLUSTER_GAP) * (cluster.height + CLUSTER_GAP), 0);
  // About one view wide at a readable zoom, so the chart reads down like a list and seldom needs a sideways pan.
  const budget = Math.max(Math.max(...clusters.map(cluster => cluster.width)), Math.min(SHELF_WIDTH, Math.sqrt(area * 1.8)));
  let x = 0; let y = 0; let shelf = 0;
  for (const cluster of clusters) {
    if (x > 0 && x + cluster.width > budget) { x = 0; y += shelf + CLUSTER_GAP; shelf = 0; }
    for (const id of cluster.ids) { const position = at.get(id)!.position; position.x += x - cluster.left; position.y += y - cluster.top; }
    x += cluster.width + CLUSTER_GAP * 2; shelf = Math.max(shelf, cluster.height);
  }
}
