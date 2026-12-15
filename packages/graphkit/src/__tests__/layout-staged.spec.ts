// Ported from the extension's `test/profileOverview/layout.spec.ts` (staged layout, cluster packing and the fallback
// grid) with neutral names; the fixtures are the graphs that spec projected. The exact placements are what the
// extension's layout returned for the same input before the move, except where a stage column is now lined up with its
// layout neighbours (backorder and arrangement, 2026-12-14): there only the y inside a column changed.
import { describe, expect, it } from 'vitest';
import type { WorkflowCanvasGraph } from '../canvas.js';
import { layoutWorkflowFallbackGrid, layoutWorkflowStaged, type WorkflowStagedLayoutInput } from '../layout-staged.js';

/** Fixtures the extension projected (`profileOverviewCanvasGraph`) for its layout spec, with order-preserving neutral IDs: nodes [id, label], edges [id, source, target, layout?], one stage per `ids` entry. */
const FIXTURES = {
  backorder: {"nodes":[["n0","n0"],["n1","n1"],["n2","n2"],["n3","n3"],["n4","n4"],["n5","n5"],["n6","n6"]],"edges":[["e0","n0","n5"],["e1","n5","n0"],["e2","n1","n5"],["e3","n2","n5"],["e4","n5","n3"],["e5","n6","n3"],["e6","n5","n4"],["e7","n0","n1",false],["e8","n0","n1",false],["e9","n0","n1",false],["e10","n2","n2",false],["e11","n2","n2",false],["e12","n4","n3",false],["e13","n3","n4",false]],"stages":[1,1,1,3,3,2,2],"ids":["n0","n1","n2","n3","n4","n5","n6"]},
  five: {"nodes":[["n0","a"],["n1","b"],["n2","c"],["n3","d"],["n4","e"]],"edges":[],"stages":[1,1,1,1,1],"ids":["n0","n1","n2","n3","n4"]},
  one: {"nodes":[["n0","a"]],"edges":[],"stages":[1],"ids":["n0"]},
  arrangement: {"nodes":[["n0","a"],["n1","b"],["n2","c"],["n3","d"],["n4","e"],["n5","f"],["n6","g"],["n7","n7"],["n8","n8"],["n9","n9"],["n10","n10"],["n11","n11"]],"edges":[["e0","n0","n7"],["e1","n8","n0"],["e2","n9","n0"],["e3","n1","n9"],["e4","n7","n1"],["e5","n2","n9"],["e6","n7","n2"],["e7","n3","n10"],["e8","n11","n4"],["e9","n3","n5",false]],"stages":[1,3,3,1,1,1,1,2,0,4,2,0],"ids":["n0","n1","n2","n3","n4","n5","n6","n7","n8","n9","n10","n11"]},
  ten: {"nodes":[["n0","a"],["n1","b"],["n2","c"],["n3","d"],["n4","e"],["n5","f"],["n6","g"],["n7","h"],["n8","i"],["n9","j"]],"edges":[],"stages":[1,1,1,1,1,1,1,1,1,1],"ids":["n0","n1","n2","n3","n4","n5","n6","n7","n8","n9"]},
} as const;
/**
 * [x, y, width, height] per node. `ten` is what the extension's `layoutProfileOverview` returned for the same input.
 * In `backorder` the stage-2 node fed by all three stage-1 nodes now sits level with the middle one (y 128, was 0), and
 * its stage-3 targets follow it; in `arrangement` the core chain sits midway between its two stage-3 targets (y 374, was
 * 316). Every x is unchanged.
 */
const PLACED = {
  backorder: [[0,0,240,72],[0,128,240,72],[0,256,240,72],[592,213,240,72],[592,85,240,72],[296,128,240,72],[296,256,240,72]],
  arrangement: [[156,374,100,60],[468,316,100,60],[468,432,100,60],[0,100,100,60],[336,0,100,60],[0,216,100,60],[0,0,100,60],[312,374,100,60],[0,374,100,60],[624,374,100,60],[156,100,100,60],[180,0,100,60]],
  ten: [[0,0,100,60],[180,0,100,60],[360,0,100,60],[0,100,100,60],[180,100,100,60],[360,100,100,60],[0,200,100,60],[180,200,100,60],[360,200,100,60],[0,300,100,60]],
} as const;

type Fixture = (typeof FIXTURES)[keyof typeof FIXTURES];
const inputOf = (fixture: Fixture): { graph: WorkflowCanvasGraph; stages: { id: string; stage: number }[] } => ({
  graph: {
    nodes: fixture.nodes.map(([id, label]) => ({ id, label, position: { x: 0, y: 0 } })),
    edges: fixture.edges.map(([id, source, target, layout]) => ({ id, source, target, ...(layout === false ? { layout: false } : {}) })),
  },
  stages: fixture.ids.map((id, index) => ({ id, stage: fixture.stages[index]! })),
});
const placed = (graph: WorkflowCanvasGraph) => graph.nodes.map(node => [node.position.x, node.position.y, node.width, node.height]);
const disjoint = (a: WorkflowCanvasGraph['nodes'][number], b: WorkflowCanvasGraph['nodes'][number]) =>
  a.position.x + a.width! <= b.position.x || b.position.x + b.width! <= a.position.x || a.position.y + a.height! <= b.position.y || b.position.y + b.height! <= a.position.y;

describe('staged layout', () => {
  it('preserves the stages and every parallel, feedback and self edge', async () => {
    const source = inputOf(FIXTURES.backorder); const original = structuredClone(source);
    const result = await layoutWorkflowStaged(source);
    expect(source).toEqual(original); expect(result.edges).toEqual(source.graph.edges);
    const stages = new Map(source.stages.map(item => [item.id, item.stage]));
    for (const a of result.nodes) for (const b of result.nodes) {
      if (stages.get(a.id)! < stages.get(b.id)!) expect(a.position.x).toBeLessThan(b.position.x);
      if (a.id !== b.id) expect(a.position.x === b.position.x && a.position.y === b.position.y).toBe(false);
    }
    expect(placed(result)).toEqual(PLACED.backorder);
  });

  it('places disconnected clusters and isolated nodes without collisions', async () => {
    const input = inputOf(FIXTURES.five);
    const [a, b, c, d] = input.graph.nodes;
    input.graph.edges = [{ id: 'ab', source: a!.id, target: b!.id }, { id: 'cd', source: c!.id, target: d!.id }];
    const result = await layoutWorkflowStaged(input, { size: () => ({ width: 100, height: 60 }) });
    expect(result.nodes).toHaveLength(5);
    expect(result.edges).toHaveLength(2);
    for (let i = 0; i < result.nodes.length; i++) for (let j = i + 1; j < result.nodes.length; j++) expect(disjoint(result.nodes[i]!, result.nodes[j]!)).toBe(true);
  });

  it('rejects missing or malformed stages and honours cancellation', async () => {
    const input = inputOf(FIXTURES.one);
    await expect(layoutWorkflowStaged({ ...input, stages: [] })).rejects.toThrow('stage');
    await expect(layoutWorkflowStaged({ ...input, stages: [{ id: input.graph.nodes[0]!.id, stage: -1 }] })).rejects.toThrow('stage');
    const controller = new AbortController(); controller.abort();
    await expect(layoutWorkflowStaged(input, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects duplicate IDs and sizes that are not positive and finite', async () => {
    const input = inputOf(FIXTURES.one); const node = input.graph.nodes[0]!;
    await expect(layoutWorkflowStaged({ ...input, graph: { ...input.graph, nodes: [node, node] } })).rejects.toThrow('unique node IDs');
    for (const size of [{ width: 0, height: 10 }, { width: 10, height: Number.NaN }]) await expect(layoutWorkflowStaged(input, { size: () => size })).rejects.toThrow('positive finite');
  });
});

it('fallback keeps pinned nodes and places every free node below them without mutating the graph', () => {
  const graph = { nodes: [
    { id: 'p', label: 'p', position: { x: -20, y: 80 }, width: 90, height: 60 },
    { id: 'a', label: 'a', position: { x: 2, y: 3 }, width: 100, height: 30 },
    { id: 'b', label: 'b', position: { x: 5, y: 7 }, width: 60, height: 80 },
    { id: 'c', label: 'c', position: { x: 0, y: 0 }, width: 50, height: 20 },
  ], edges: [{ id: 'edge', source: 'p', target: 'a' }] };
  const original = structuredClone(graph); const result = layoutWorkflowFallbackGrid(graph, new Set(['p']));
  expect(graph).toEqual(original); expect(result.nodes[0]!.position).toEqual({ x: -20, y: 80 }); expect(result.edges).toEqual(graph.edges);
  const free = result.nodes.slice(1); expect(free.every(node => node.position.y >= 196)).toBe(true);
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) expect(disjoint(free[i]!, free[j]!)).toBe(true);
  // Cells are the largest free size plus 56: 156 × 136, two columns, starting at the pinned node's left edge.
  expect(free.map(node => node.position)).toEqual([{ x: -20, y: 196 }, { x: 136, y: 196 }, { x: -20, y: 332 }]);
});

describe('staged arrangement', () => {
  const size = { width: 100, height: 60 };
  const arrange = async (input: WorkflowStagedLayoutInput) => {
    const result = await layoutWorkflowStaged(input, { size: () => size });
    const parent = new Map(result.nodes.map(node => [node.id, node.id])); const root = (id: string): string => parent.get(id) === id ? id : root(parent.get(id)!);
    for (const item of result.edges) parent.set(root(item.source), root(item.target));
    const members = new Map<string, typeof result.nodes[number][]>(); for (const node of result.nodes) members.set(root(node.id), [...(members.get(root(node.id)) ?? []), node]);
    const clusters = [...members.values()].map(nodes => ({
      ids: nodes.map(node => node.id), top: Math.min(...nodes.map(node => node.position.y)), bottom: Math.max(...nodes.map(node => node.position.y + size.height)),
      left: Math.min(...nodes.map(node => node.position.x)), right: Math.max(...nodes.map(node => node.position.x + size.width)),
    })).sort((a, b) => a.ids.length - b.ids.length);
    return { result, clusters, at: new Map(result.nodes.map(node => [node.id, node.position])) };
  };

  it('puts the dense core below every smaller cluster, and no cluster inside another', async () => {
    const { clusters, result } = await arrange(inputOf(FIXTURES.arrangement));
    expect(clusters.map(cluster => cluster.ids.length)).toEqual([1, 2, 3, 6]);
    const core = clusters.at(-1)!;
    for (const cluster of clusters.slice(0, -1)) expect(core.top).toBeGreaterThanOrEqual(cluster.bottom);
    for (const [at, a] of clusters.entries()) for (const b of clusters.slice(at + 1)) expect(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left).toBe(true);
    expect(placed(result)).toEqual(PLACED.arrangement);
  });

  it('uses one column per stage in every cluster, in reading order', async () => {
    const input = inputOf(FIXTURES.arrangement); const { at, clusters } = await arrange(input); const stage = new Map(input.stages.map(item => [item.id, item.stage]));
    for (const cluster of clusters) {
      const columns = new Map<number, Set<number>>(); for (const id of cluster.ids) columns.set(stage.get(id)!, (columns.get(stage.get(id)!) ?? new Set()).add(at.get(id)!.x));
      for (const [index, xs] of columns) expect(xs.size, `stage ${index}`).toBe(1);
      const lefts = [...columns].sort(([a], [b]) => a - b).map(([, xs]) => [...xs][0]!);
      expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    }
  });

  it('packs small clusters side by side instead of one per row', async () => {
    const result = await layoutWorkflowStaged(inputOf(FIXTURES.ten), { size: () => size });
    expect(new Set(result.nodes.map(node => node.position.y)).size).toBeLessThan(result.nodes.length);
    expect(new Set(result.nodes.map(node => node.position.x)).size).toBeGreaterThan(1);
    expect(placed(result)).toEqual(PLACED.ten);
  });

  it('lets an excluded edge join clusters without placing any node', async () => {
    const input = inputOf(FIXTURES.arrangement); const core = input.graph.nodes.filter(node => ['a', 'b', 'c'].includes(node.label!)).map(node => node.id);
    const gated = (...gates: [number, number][]) => ({ ...input, graph: { ...input.graph, edges: [...input.graph.edges, ...gates.map(([source, target], at) => ({ id: `gate${at}`, source: core[source]!, target: core[target]!, layout: false }))] } });
    const without = await arrange(input);
    // Every pair, both ways and against the stages: the core keeps the arrangement it has with no excluded edge at all.
    for (const gates of [[[0, 1]], [[1, 0]], [[2, 0], [0, 2], [1, 2]]] as [number, number][][]) expect((await arrange(gated(...gates))).at).toEqual(without.at);
    const joined = without.clusters.find(cluster => cluster.ids.length === 3)!;
    expect(input.graph.edges.filter(item => item.layout === false && joined.ids.includes(item.source) && joined.ids.includes(item.target))).toHaveLength(1);
  });

  it('keeps the order of the nodes when crossing excluded edges change their ends', async () => {
    const node = (id: string, stage: number) => ({ id, stage }); const stages = [node('t0', 1), node('t1', 1), node('p', 2), node('t2', 3), node('t3', 3)];
    const nodes = stages.map(({ id }) => ({ id, label: id, position: { x: 0, y: 0 } }));
    const links = [['t0', 'p'], ['t1', 'p'], ['p', 't2'], ['p', 't3']].map(([source, target]) => ({ id: `${source}${target}`, source: source!, target: target! }));
    const place = async (gates: string[][], layout: boolean) => new Map((await layoutWorkflowStaged({ stages, graph: { nodes, edges: [...links, ...gates.map(([source, target]) => ({ id: `gate${source}${target}`, source: source!, target: target!, ...(layout ? {} : { layout: false }) }))] } }, { size: () => size })).nodes.map(item => [item.id, item.position]));
    const crossed = [['t0', 't3'], ['t1', 't2']]; const without = await place([], false);
    // The same edges do place nodes when they are not excluded, so this arrangement can tell.
    expect(await place(crossed, true)).not.toEqual(without);
    for (const gates of [crossed, [['t0', 't2'], ['t1', 't3']], [['t3', 't0']]]) expect(await place(gates, false)).toEqual(without);
  });
});

type Node = WorkflowCanvasGraph['nodes'][number];
const boxOf = (nodes: readonly Node[]) => ({ left: Math.min(...nodes.map(node => node.position.x)), top: Math.min(...nodes.map(node => node.position.y)), right: Math.max(...nodes.map(node => node.position.x + node.width!)), bottom: Math.max(...nodes.map(node => node.position.y + node.height!)) });
const centre = (node: Node) => node.position.y + node.height! / 2;

describe('staged columns next to their layout neighbours', () => {
  // Three sources in stage 0 feed 3, 1 and 2 targets in stage 1; two excluded edges join them into one cluster. The
  // layered layout stacks the six targets from the top, so the last ones end far below their source.
  const fanInput = (): WorkflowStagedLayoutInput => {
    const fan: [string, string[]][] = [['s0', ['t0', 't1', 't2']], ['s1', ['t3']], ['s2', ['t4', 't5']]];
    const ids = fan.flatMap(([source, targets]) => [source, ...targets]);
    return {
      graph: { nodes: ids.map(id => ({ id, label: id, position: { x: 0, y: 0 } })), edges: [...fan.flatMap(([source, targets]) => targets.map(target => ({ id: `${source}${target}`, source, target }))), { id: 'gate0', source: 's0', target: 's1', layout: false }, { id: 'gate1', source: 's1', target: 's2', layout: false }] },
      stages: ids.map(id => ({ id, stage: id.startsWith('s') ? 0 : 1 })),
    };
  };
  const size = { width: 100, height: 60 };

  it('keeps every target level with its source and the stage columns where they were', async () => {
    const result = await layoutWorkflowStaged(fanInput(), { size: () => size }); const at = new Map(result.nodes.map(node => [node.id, node]));
    expect(new Set(result.nodes.filter(node => node.id.startsWith('s')).map(node => node.position.x)).size).toBe(1);
    expect(new Set(result.nodes.filter(node => node.id.startsWith('t')).map(node => node.position.x)).size).toBe(1);
    // A single target sits exactly level with its source; a fan is centred on it.
    expect(centre(at.get('t3')!)).toBe(centre(at.get('s1')!));
    expect(centre(at.get('t1')!)).toBe(centre(at.get('s0')!));
    expect((centre(at.get('t4')!) + centre(at.get('t5')!)) / 2).toBe(centre(at.get('s2')!));
    const spans = result.edges.filter(edge => edge.layout !== false).map(edge => Math.abs(centre(at.get(edge.source)!) - centre(at.get(edge.target)!)));
    expect(Math.max(...spans)).toBe(size.height + 56);
    for (let i = 0; i < result.nodes.length; i++) for (let j = i + 1; j < result.nodes.length; j++) expect(disjoint(result.nodes[i]!, result.nodes[j]!)).toBe(true);
    // Each column keeps the layered layout's 56 px gap between consecutive nodes.
    const targets = result.nodes.filter(node => node.id.startsWith('t')).map(node => node.position.y).sort((a, b) => a - b);
    for (let i = 1; i < targets.length; i++) expect(targets[i]! - targets[i - 1]!).toBeGreaterThanOrEqual(size.height + 56);
  });

  it('gives the same output for the same input', async () => {
    const first = await layoutWorkflowStaged(fanInput(), { size: () => size }); const second = await layoutWorkflowStaged(fanInput(), { size: () => size });
    expect(second).toEqual(first);
  });

  it('is not moved by an excluded edge', async () => {
    const input = fanInput(); const without = await layoutWorkflowStaged(input, { size: () => size });
    const crossed = { ...input, graph: { ...input.graph, edges: [...input.graph.edges, { id: 'far', source: 's0', target: 't5', layout: false }] } };
    expect((await layoutWorkflowStaged(crossed, { size: () => size })).nodes.map(node => node.position)).toEqual(without.nodes.map(node => node.position));
  });
});

describe('staged packing around pinned clusters', () => {
  const size = { width: 100, height: 60 };
  /** `count` two-node clusters (stage 0 to stage 1) and a three-node chain `p0 -> p1 -> p2`. */
  const pairs = (count: number): WorkflowStagedLayoutInput => {
    const nodes = [...Array.from({ length: count }, (_, at) => [`a${at}`, `b${at}`]).flat(), 'p0', 'p1', 'p2'];
    return {
      graph: { nodes: nodes.map(id => ({ id, label: id, position: { x: 0, y: 0 } })), edges: [...Array.from({ length: count }, (_, at) => ({ id: `e${at}`, source: `a${at}`, target: `b${at}` })), { id: 'p01', source: 'p0', target: 'p1' }, { id: 'p12', source: 'p1', target: 'p2' }] },
      stages: nodes.map(id => ({ id, stage: id.startsWith('a') ? 0 : id.startsWith('b') ? 1 : Number(id.slice(1)) })),
    };
  };
  const at = (input: WorkflowStagedLayoutInput, positions: Record<string, { x: number; y: number }>) => ({ ...input, graph: { ...input.graph, nodes: input.graph.nodes.map(node => ({ ...node, position: positions[node.id] ?? node.position })) } });
  const clear = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>, gap: number) => a.right + gap <= b.left || b.right + gap <= a.left || a.bottom + gap <= b.top || b.bottom + gap <= a.top;

  it('gives the unpinned packing for an empty pinned set', async () => {
    const input = pairs(12);
    expect(await layoutWorkflowStaged(input, { size: () => size, pinned: new Set() })).toEqual(await layoutWorkflowStaged(input, { size: () => size }));
  });

  it('keeps pinned nodes exactly, lines their cluster up with them and packs every other cluster clear of it', async () => {
    const input = at(pairs(12), { p1: { x: 517, y: 263 } }); const pinned = new Set(['p1']);
    const result = await layoutWorkflowStaged(input, { size: () => size, pinned }); const byId = new Map(result.nodes.map(node => [node.id, node]));
    expect(byId.get('p1')!.position).toEqual({ x: 517, y: 263 });
    // The held cluster's free nodes keep their stage columns and sit level with the pinned one.
    for (const id of ['p0', 'p2']) expect(centre(byId.get(id)!)).toBe(centre(byId.get('p1')!));
    expect(byId.get('p0')!.position.x).toBeLessThan(byId.get('p2')!.position.x);
    const held = boxOf(['p0', 'p1', 'p2'].map(id => byId.get(id)!));
    for (let pair = 0; pair < 12; pair++) expect(clear(boxOf([byId.get(`a${pair}`)!, byId.get(`b${pair}`)!]), held, 40), `pair ${pair}`).toBe(true);
    for (let i = 0; i < result.nodes.length; i++) for (let j = i + 1; j < result.nodes.length; j++) expect(disjoint(result.nodes[i]!, result.nodes[j]!), `${result.nodes[i]!.id} / ${result.nodes[j]!.id}`).toBe(true);
    expect(await layoutWorkflowStaged(input, { size: () => size, pinned })).toEqual(result);
  });

  it('keeps many small clusters about as low as the unpinned packing when one node is pinned, not in a column', async () => {
    const input = pairs(60); const free = await layoutWorkflowStaged(input, { size: () => size });
    const freeBox = boxOf(free.nodes); const p2 = free.nodes.find(node => node.id === 'p2')!;
    // The reader drags one card a little, as in a saved view: the chain's last node, 30 px right.
    const pinned = await layoutWorkflowStaged(at(input, { p2: { x: p2.position.x + 30, y: p2.position.y } }), { size: () => size, pinned: new Set(['p2']) });
    const height = boxOf(pinned.nodes).bottom - boxOf(pinned.nodes).top;
    expect(height).toBeLessThanOrEqual((freeBox.bottom - freeBox.top) * 1.25);
    // The 60 pairs alone, one per row, would be 60 × 60 + 59 × 40 px tall.
    expect(height).toBeLessThan((60 * 60 + 59 * 40) / 3);
    for (let i = 0; i < pinned.nodes.length; i++) for (let j = i + 1; j < pinned.nodes.length; j++) expect(disjoint(pinned.nodes[i]!, pinned.nodes[j]!)).toBe(true);
  });

  it('moves a cluster down past a pinned cluster that spans the whole shelf', async () => {
    const input = at(pairs(3), { p0: { x: -400, y: 0 }, p2: { x: 2400, y: 0 } }); const pinned = new Set(['p0', 'p2']);
    const result = await layoutWorkflowStaged(input, { size: () => size, pinned }); const byId = new Map(result.nodes.map(node => [node.id, node]));
    const held = boxOf(['p0', 'p1', 'p2'].map(id => byId.get(id)!));
    for (let pair = 0; pair < 3; pair++) expect(clear(boxOf([byId.get(`a${pair}`)!, byId.get(`b${pair}`)!]), held, 40)).toBe(true);
    expect(byId.get('p0')!.position).toEqual({ x: -400, y: 0 }); expect(byId.get('p2')!.position).toEqual({ x: 2400, y: 0 });
  });
});

describe('staged columns around pinned anchors', () => {
  const size = { width: 100, height: 60 }; const gap = 56;
  /** Sources s0..s2 (stage 0) feed 1, 4 and 1 targets (stage 1); excluded edges join everything into one cluster. */
  const input = (positions: Record<string, { x: number; y: number }> = {}): WorkflowStagedLayoutInput => {
    const fan: [string, string[]][] = [['s0', ['t0']], ['s1', ['t1', 't2', 't3', 't4']], ['s2', ['t5']]];
    const ids = fan.flatMap(([source, targets]) => [source, ...targets]);
    return {
      graph: {
        nodes: ids.map(id => ({ id, label: id, position: positions[id] ?? { x: 0, y: 0 } })),
        edges: [...fan.flatMap(([source, targets]) => targets.map(target => ({ id: `${source}${target}`, source, target }))), { id: 'g0', source: 's0', target: 's1', layout: false }, { id: 'g1', source: 's1', target: 's2', layout: false }],
      },
      stages: ids.map(id => ({ id, stage: id.startsWith('s') ? 0 : 1 })),
    };
  };
  const run = async (positions: Record<string, { x: number; y: number }>) => {
    const result = await layoutWorkflowStaged(input(positions), { size: () => size, pinned: new Set(Object.keys(positions)) });
    return { result, at: new Map(result.nodes.map(node => [node.id, node])) };
  };
  /** Clear of `pinned` by the column gap, in one axis at least. */
  const clearOf = (a: Node, pinned: Node) => a.position.x + a.width! + gap <= pinned.position.x || pinned.position.x + pinned.width! + gap <= a.position.x || a.position.y + a.height! + gap <= pinned.position.y || pinned.position.y + pinned.height! + gap <= a.position.y;

  it('keeps pinned nodes exactly and lines their unpinned neighbours up with them', async () => {
    const pinned = { s2: { x: 0, y: 900 }, t0: { x: 156, y: -300 } }; const { at } = await run(pinned);
    for (const [id, position] of Object.entries(pinned)) expect(at.get(id)!.position).toEqual(position);
    // The target of a pinned source and the source of a pinned target sit level with it; stage x is kept.
    expect(centre(at.get('t5')!)).toBe(centre(at.get('s2')!)); expect(centre(at.get('s0')!)).toBe(centre(at.get('t0')!));
    expect((centre(at.get('t2')!) + centre(at.get('t3')!)) / 2).toBe(centre(at.get('s1')!));
    expect(at.get('t5')!.position.x).toBe(156); expect(at.get('s0')!.position.x).toBe(0);
  });

  it('never puts an unpinned node within the column gap of a pinned one, in its own column or dragged into it', async () => {
    // t0 is pinned in the middle of the fan's column, and s0 is dragged into that column.
    const { result, at } = await run({ t0: { x: 156, y: 30 }, s0: { x: 150, y: 300 } });
    expect(at.get('t0')!.position).toEqual({ x: 156, y: 30 }); expect(at.get('s0')!.position).toEqual({ x: 150, y: 300 });
    for (const node of result.nodes) if (!['t0', 's0'].includes(node.id)) for (const pinned of ['t0', 's0']) expect(clearOf(node, at.get(pinned)!), `${node.id} / ${pinned}`).toBe(true);
    for (let i = 0; i < result.nodes.length; i++) for (let j = i + 1; j < result.nodes.length; j++) expect(disjoint(result.nodes[i]!, result.nodes[j]!)).toBe(true);
    // The fan still reads in order down its column, as close to its source as the pinned cards allow.
    const fan = ['t1', 't2', 't3', 't4'].map(id => at.get(id)!.position.y); expect(fan).toEqual([...fan].sort((a, b) => a - b));
  });

  it('moves nodes out of a gap between two pinned nodes that is too short for them', async () => {
    // t0 and t5 are pinned 150 px apart in the fan's column: no 60 px node fits between them with 56 px on each side.
    const { result, at } = await run({ t0: { x: 156, y: 0 }, t5: { x: 156, y: 150 } });
    for (const node of result.nodes.filter(node => node.id.startsWith('t') && !['t0', 't5'].includes(node.id))) for (const pinned of ['t0', 't5']) expect(clearOf(node, at.get(pinned)!), `${node.id} / ${pinned}`).toBe(true);
    for (let i = 0; i < result.nodes.length; i++) for (let j = i + 1; j < result.nodes.length; j++) expect(disjoint(result.nodes[i]!, result.nodes[j]!)).toBe(true);
  });

  it('gives the same output for the same input', async () => {
    const pinned = { t0: { x: 156, y: 30 }, s2: { x: 0, y: 500 } };
    expect((await run(pinned)).result).toEqual((await run(pinned)).result);
  });
});

describe('staged layout of hidden, nested and origin-anchored nodes', () => {
  const size = { width: 100, height: 60 };
  it('keeps the geometry of a hidden node and lays out the visible ones without it', async () => {
    const result = await layoutWorkflowStaged({
      graph: { nodes: [{ id: 'a', label: 'a', position: { x: 0, y: 0 } }, { id: 'b', label: 'b', position: { x: 0, y: 0 } }, { id: 'h', label: 'h', hidden: true, position: { x: 7, y: 9 } }], edges: [{ id: 'e', label: 'e', source: 'a', target: 'b' }, { id: 'f', label: 'f', source: 'b', target: 'h' }] },
      stages: [{ id: 'a', stage: 0 }, { id: 'b', stage: 1 }, { id: 'h', stage: 2 }],
    }, { size: () => size });
    const byId = new Map(result.nodes.map(node => [node.id, node]));
    expect(byId.get('h')).toMatchObject({ position: { x: 7, y: 9 }, ...size });
    expect(byId.get('a')!.position.y).toBe(byId.get('b')!.position.y);
    expect(byId.get('b')!.position.x).toBeGreaterThan(byId.get('a')!.position.x);
  });

  it('lays out an expanded group with its pinned child when no edge joins them', async () => {
    const result = await layoutWorkflowStaged({
      graph: { nodes: [{ id: 'g', label: 'g', group: { expanded: true }, position: { x: 0, y: 0 } }, { id: 'c', label: 'c', parentId: 'g', position: { x: 20, y: 30 } }], edges: [] },
      stages: [{ id: 'g', stage: 0 }, { id: 'c', stage: 0 }],
    }, { size: node => node.id === 'g' ? { width: 400, height: 300 } : size, pinned: new Set(['c']) });
    expect(result.nodes.find(node => node.id === 'c')!.position).toEqual({ x: 20, y: 30 });
  });

  it('packs a free group with its child by world bounds and moves only the group, so the child stays inside it', async () => {
    const result = await layoutWorkflowStaged({
      graph: { nodes: [{ id: 'g', label: 'g', group: { expanded: true }, position: { x: 0, y: 0 } }, { id: 'c', label: 'c', parentId: 'g', position: { x: 0, y: 0 } }, { id: 'p', label: 'p', position: { x: 500, y: 500 } }], edges: [] },
      stages: [{ id: 'g', stage: 0 }, { id: 'c', stage: 0 }, { id: 'p', stage: 0 }],
    }, { size: node => node.id === 'g' ? { width: 400, height: 300 } : size, pinned: new Set(['p']) });
    const [g, c, p] = result.nodes;
    expect(p!.position).toEqual({ x: 500, y: 500 });
    expect(g!.position).not.toEqual({ x: 0, y: 0 });
    expect(c!.position).toEqual({ x: 16, y: 16 });
    expect(c!.position.x + c!.width! <= g!.width! && c!.position.y + c!.height! <= g!.height!).toBe(true);
    const gap = 40;
    expect(g!.position.x >= 600 + gap || g!.position.y >= 560 + gap || g!.position.x + g!.width! + gap <= 500 || g!.position.y + g!.height! + gap <= 500).toBe(true);
  });

  it('returns the size the layered layout grew an expanded group to', async () => {
    const result = await layoutWorkflowStaged({
      graph: { nodes: [{ id: 'g', label: 'g', group: { expanded: true }, position: { x: 0, y: 0 } }, { id: 'c', label: 'c', parentId: 'g', position: { x: 20, y: 30 } }], edges: [] },
      stages: [{ id: 'g', stage: 0 }, { id: 'c', stage: 0 }],
    }, { size: node => node.id === 'c' ? { width: 200, height: 80 } : size, pinned: new Set(['c']) });
    const [g, c] = result.nodes;
    expect(c!.position).toEqual({ x: 20, y: 30 });
    expect({ width: g!.width, height: g!.height }).toEqual({ width: 236, height: 126 });
  });

  it('packs a free cluster clear of a pinned one by its box, not its origin anchor', async () => {
    const result = await layoutWorkflowStaged({
      graph: { nodes: [{ id: 'p', label: 'p', position: { x: 0, y: 0 } }, { id: 'f', label: 'f', origin: [0.5, 0.5], position: { x: 0, y: 0 } }], edges: [] },
      stages: [{ id: 'p', stage: 0 }, { id: 'f', stage: 0 }],
    }, { size: node => node.id === 'p' ? size : { width: 100, height: 200 }, pinned: new Set(['p']) });
    const [p, f] = result.nodes;
    expect(p!.position).toEqual({ x: 0, y: 0 });
    const left = f!.position.x - 50; const top = f!.position.y - 100;
    expect(left >= 100 + 40 || top >= 60 + 40).toBe(true);
  });
});
