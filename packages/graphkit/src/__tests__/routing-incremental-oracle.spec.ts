import { expect, it } from 'vitest';
import * as frozenJumps from './frozen-routing/jump-links.js';
import * as frozen from './frozen-routing/route-edges.js';
import { classifyJumpsFromSnapshot } from '../jump-links.js';
import { createWorkflowRouteCache } from '../routing/route-cache.js';
import { measureRoutingWork } from '../routing/routing-work.js';
import { graphShapes, randomGraph, randomKinds, seeded, type RoutingGraph } from './routing-graphs.js';

/** The seeds a test run compares. `ROUTING_ORACLE_SEEDS=from-to` compares another range, for a longer search. */
const [from, to] = (process.env.ROUTING_ORACLE_SEEDS ?? '0-32').split('-').map(Number) as [number, number];
const seeds = Array.from({ length: to - from }, (_, index) => from + index);

/** One random edit of a graph, as new objects: the cache must not depend on the identity of unchanged ones. */
function edit({ rects, edges }: RoutingGraph, random: () => number, step: number): RoutingGraph {
  const int = (count: number) => Math.floor(random() * count); const next = structuredClone({ rects, edges });
  const rect = next.rects[int(next.rects.length)]!; const edge = next.edges[int(next.edges.length)];
  const scale = Math.max(1, Math.abs(rect.x) / 10);
  const acts = [
    () => { rect.x += (random() - 0.5) * 300 * scale; rect.y += (random() - 0.5) * 300; if (rect.envelope) { rect.envelope.x = rect.x; rect.envelope.y = rect.y; } },
    () => { rect.x += (random() - 0.5) * 1e-6; },
    () => { rect.w += random() * 40; rect.h += random() * 40; },
    () => { next.rects.push({ id: `added${step}`, x: rect.x + int(400) - 200, y: rect.y + int(400) - 200, w: 120, h: 50, ...(rect.parent ? { parent: rect.parent } : {}) }); next.edges.push({ id: `link${step}`, source: rect.id, target: `added${step}` }); },
    () => { if (next.rects.length > 2) next.rects.splice(next.rects.indexOf(rect), 1); },
    () => { const at = next.rects.indexOf(rect); if (at > 0) rect.parent = next.rects[int(at)]!.id; else delete rect.parent; },
    () => { if (rect.envelope) delete rect.envelope; else rect.envelope = { x: rect.x - 10, y: rect.y - 10, w: rect.w + 60, h: rect.h + 20 }; },
    () => { rect.shape = rect.shape === 'diamond' ? 'rect' : 'diamond'; },
    () => { if (edge) next.edges.splice(next.edges.indexOf(edge), 1); },
    () => { if (edge) { edge.target = rect.id; delete edge.targetAnchor; } },
    () => { if (edge && !edge.sourceAnchor) edge.sourcePort = edge.sourcePort ? undefined : 'left'; },
    () => { const at = int(next.rects.length); next.rects.push(...next.rects.splice(at, 1)); },
    () => {},
  ];
  // A reordered parent may come later than its child, so only keep edits that leave the parents without a cycle.
  acts[int(acts.length)]!();
  const parents = new Map(next.rects.map(item => [item.id, item.parent]));
  for (const id of parents.keys()) { const seen = new Set<string>(); for (let at: string | undefined = id; at !== undefined && parents.has(at); at = parents.get(at)) { if (seen.has(at)) return { rects, edges }; seen.add(at); } }
  return next;
}
const sets = (result: object) => Object.entries(result).map(([name, ids]) => [name, [...ids as Set<string>]]);
const attempt = <T>(action: () => T) => { try { return { value: action() }; } catch (error) { return { error: String(error) }; } };

it.each(randomKinds)('routes every state of an edited graph as the former routing does from scratch: %s', kind => {
  for (const seed of seeds.filter(seed => randomKinds[seed % randomKinds.length] === kind)) {
    const random = seeded(seed + 1e6); const cache = createWorkflowRouteCache(); let graph = randomGraph(seed);
    for (let step = 0; step < 12; step++) {
      const { rects, edges } = graph; const nodes = rects.map(rect => ({ id: rect.id, width: rect.w, height: rect.h }));
      const expected = attempt(() => { const routes = frozen.routeEdgesFromSnapshot(rects, edges); return { routes: [...routes], jumps: sets(frozenJumps.classifyJumpsFromSnapshot(nodes, rects, edges, 500, new Set(), routes)) }; });
      const now = attempt(() => { const prepared = cache.prepare(rects, edges); const result = { routes: [...prepared.routes], jumps: sets(classifyJumpsFromSnapshot(nodes, rects, edges, 500, new Set(), prepared.routes, prepared.passes)) }; prepared.commit(); return result; });
      expect(now, `seed ${seed}, step ${step}`).toStrictEqual(expected);
      graph = edit(graph, random, step);
    }
  }
});

it('chooses another curve when moving one node reorders the arrows on a box of an edge it does not touch', () => {
  const at = (c: number) => ({ rects: [{ id: 'a', x: 0, y: 0, w: 100, h: 40 }, { id: 'b', x: 300, y: 400, w: 100, h: 40 }, { id: 'c', x: c, y: 400, w: 100, h: 40 }], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ac', source: 'a', target: 'c' }] });
  const cache = createWorkflowRouteCache(); const before = cache.prepare(at(-300).rects, at(-300).edges).routes.get('ab')!; const after = cache.prepare(at(900).rects, at(900).edges).routes;
  expect(after.get('ab')).not.toEqual(before);
  expect([...after]).toStrictEqual([...frozen.routeEdgesFromSnapshot(at(900).rects, at(900).edges)]);
});

it('checks the drawn line again when its lane moves and its ends do not', () => {
  // Both lanes are fixed to the right side, so neither can become a curve. The second placement moves a lane away from the
  // small box; a check kept from the first placement still reports that the line enters a box.
  const box = (id: string, x: number, y: number, w = 100, h = 40) => ({ id, x, y, w, h }); const right = { sourcePort: 'right', targetPort: 'right' } as const;
  const rects = [box('n0', 0, 0), box('n2', 0, 240), box('n3', 0, 360), box('o0', 142, 38, 40, 8)];
  const edges = [{ id: 'e0', source: 'n0', target: 'n3', ...right }, { id: 'e4', source: 'n2', target: 'n0', ...right }];
  expect([...createWorkflowRouteCache().prepare(rects, edges).routes]).toStrictEqual([...frozen.routeEdgesFromSnapshot(rects, edges)]);
});

it.each(['chain', 'grid', 'loopBacks'])('tests only edges near the moved node again: %s', shape => {
  const work = [200, 800].map(count => {
    const { rects, edges } = graphShapes[shape]!(count); const cache = createWorkflowRouteCache(); cache.prepare(rects, edges);
    const moved = rects.map((rect, i) => i === 5 ? { ...rect, x: rect.x + 7 } : rect);
    return measureRoutingWork(() => { cache.prepare(moved, edges.map(edge => ({ ...edge }))); }).curvesTested / edges.length;
  });
  expect(work[1]!).toBeLessThanOrEqual(shape === 'loopBacks' ? 0.1 : 0.01);
});

it('tests nothing again when only other data of the graph changed', () => {
  const { rects, edges } = graphShapes.longEdges!(120); const cache = createWorkflowRouteCache(); const first = cache.prepare(rects, edges); first.passes(edges.slice(3)); first.commit();
  const work = measureRoutingWork(() => { const again = cache.prepare(structuredClone(rects), structuredClone(edges)); again.passes(structuredClone(edges.slice(3))); });
  expect(work.curvesTested).toBe(0);
});
