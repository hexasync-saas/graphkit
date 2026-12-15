import { expect, it } from 'vitest';
import * as frozenJumps from './frozen-routing/jump-links.js';
import * as frozenLanes from './frozen-routing/lanes.js';
import * as frozen from './frozen-routing/route-edges.js';
import * as frozenIndex from './frozen-routing/obstacle-index.js';
import { classifyJumpsFromSnapshot } from '../jump-links.js';
import { placeLanes, placeLanesFromSnapshot } from '../routing/lanes.js';
import { createObstacleOrdinalIndex } from '../routing/obstacle-index.js';
import { createWorkflowRotatedRouteVisual } from '../routing/rotated-clearance.js';
import { createSnapshotRoutingPasses, routeEdges, routeEdgesFromSnapshot } from '../routing/route-edges.js';
import type { RouteGeometry } from '../routing/geometry.js';
import type { Rect } from '../routing/types.js';
import { graphShapes, randomGraph, randomKinds, seeded, type RoutingGraph } from './routing-graphs.js';

/** The seeds a test run compares. `ROUTING_ORACLE_SEEDS=from-to` compares another range, for a longer search. */
const [from, to] = (process.env.ROUTING_ORACLE_SEEDS ?? '0-128').split('-').map(Number) as [number, number];
const seeds = Array.from({ length: to - from }, (_, index) => from + index);

const attempt = <T>(action: () => T) => { try { return { value: action() }; } catch (error) { return { error: String(error) }; } };
// Equality here is exact: `toStrictEqual` tells 0 from -0 and compares order, because maps and sets become arrays.
const listed = (routes: ReturnType<typeof attempt<ReadonlyMap<string, unknown>>>) => 'value' in routes && routes.value ? [...routes.value] : routes;

const compare = ({ rects, edges }: RoutingGraph, label: string) => {
  const before = attempt(() => frozen.routeEdgesFromSnapshot(rects, edges));
  const expected = listed(before);
  expect(listed(attempt(() => routeEdgesFromSnapshot(rects, edges))), `${label} snapshot`).toStrictEqual(expected);
  expect(listed(attempt(() => routeEdges(rects, edges))), `${label} public`).toStrictEqual(expected);
  const passes = createSnapshotRoutingPasses(rects);
  expect(listed(attempt(() => passes(edges))), `${label} shared passes`).toStrictEqual(expected);
  const nodes = rects.map(rect => ({ id: rect.id, width: rect.w, height: rect.h }));
  const sets = (result: object) => Object.entries(result).map(([name, ids]) => [name, [...ids as Set<string>]]);
  const jumps = attempt(() => sets(frozenJumps.classifyJumpsFromSnapshot(nodes, rects, edges, 500, new Set(), before.value)));
  expect(attempt(() => sets(classifyJumpsFromSnapshot(nodes, rects, edges, 500, new Set(), before.value, passes))), `${label} jumps`).toStrictEqual(jumps);
  return [...before.value?.values() ?? []];
};

it.each(randomKinds)('returns exactly the former routes and jump sets for random graphs: %s', kind => {
  const seen = { lane: 0, curve: 0, self: 0, blocked: 0 };
  for (const seed of seeds.filter(seed => randomKinds[seed % randomKinds.length] === kind)) for (const route of compare(randomGraph(seed), `seed ${seed}`)) { seen[route.kind]++; if (!route.clear) seen.blocked++; }
  expect(seen.curve).toBeGreaterThan(0);
  expect(seen.blocked).toBeGreaterThan(0);
  if (kind === 'column' || kind === 'near') expect(seen.lane).toBeGreaterThan(0);
});

it.each(Object.keys(graphShapes))('returns exactly the former routes for %s', name => { compare(graphShapes[name]!(60), name); });

it.each(randomKinds.filter(kind => kind !== 'huge'))('repeats the former order of host predicate calls: %s', kind => {
  const run = (seed: number, route: typeof routeEdgesFromSnapshot) => {
    const calls: [string, RouteGeometry][] = [];
    const { rects, edges } = randomGraph(seed); const random = seeded(seed);
    const held: Rect[] = rects.map(rect => {
      if (random() > 0.3 || ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) || rect.w < 0 || rect.h < 0) return rect;
      const visual = createWorkflowRotatedRouteVisual({ x: rect.x, y: rect.y, width: rect.w, height: rect.h }, Math.floor(random() * 8) * 22.5, 'diamond');
      const watch = (name: string, region: typeof visual.clearance) => ({ ...region, intersects: (geometry: RouteGeometry) => { calls.push([`${rect.id} ${name}`, geometry]); return region.intersects(geometry); } });
      return { ...rect, visual: { ...visual, clearance: watch('clearance', visual.clearance), inner: watch('inner', visual.inner) } };
    });
    return { routes: listed(attempt(() => route(held, edges))), calls };
  };
  let calls = 0;
  for (const seed of seeds.filter(seed => randomKinds[seed % randomKinds.length] === kind).slice(0, 6)) {
    const before = run(seed, frozen.routeEdgesFromSnapshot); calls += before.calls.length;
    expect(run(seed, routeEdgesFromSnapshot), `seed ${seed}`).toStrictEqual(before);
  }
  expect(calls).toBeGreaterThan(10);
});

it('places exactly the former lanes on both sides, beside obstacles, near ties and large coordinates', () => {
  const seen = { left: 0, right: 0, blocked: 0 };
  for (const seed of seeds) {
    const random = seeded(seed); const int = (count: number) => Math.floor(random() * count);
    const tie = seed % 3 === 1; const origin = seed % 6 === 5 ? [2 ** 26 - 150, 2 ** 33, 2 ** 45, 1e17, -(2 ** 26) + 90][int(5)]! : 0;
    const jitter = () => tie ? (int(9) - 4) * 4e-7 : 0;
    const rects: Rect[] = Array.from({ length: 4 + int(40) }, (_, i) => ({ id: `n${i}`, x: origin + int(6) * 20 + jitter(), y: i * 70 + int(3) * 10, w: 100 + int(3) * 20 + jitter(), h: 40 }));
    for (let i = int(6); i > 0; i--) rects.push({ id: `o${i}`, x: origin + int(40) * 20 - 400 + jitter(), y: int(rects.length * 70), w: 20 + int(120), h: 20 + int(300) });
    const lanes = Array.from({ length: 1 + int(60) }, () => {
      const pinned = random(); const list = random() < 0.1 ? { boxes: rects.slice(0, 1 + int(rects.length)) } : {};
      return { a: rects[int(rects.length)]!, b: rects[int(rects.length)]!, ...(pinned < 0.2 ? { laneSide: 'left' as const } : pinned < 0.3 ? { laneSide: 'right' as const } : {}), ...list };
    });
    const expected = frozenLanes.placeLanes(lanes, rects);
    const query = (create: (boxes: readonly Rect[], precise?: boolean) => ReturnType<typeof createObstacleOrdinalIndex>) => {
      const known = new Map<readonly Rect[], (geometry: RouteGeometry, whole?: boolean) => readonly Rect[]>();
      return (boxes: readonly Rect[]) => { let found = known.get(boxes); if (!found) { const index = create(boxes, true)!; found = (geometry, whole) => index(geometry, whole)?.map(ordinal => boxes[ordinal]!) ?? boxes; known.set(boxes, found); } return found; };
    };
    expect(frozenLanes.placeLanesFromSnapshot(lanes, rects, query(frozenIndex.createObstacleOrdinalIndex)), `seed ${seed} frozen`).toStrictEqual(expected);
    expect(placeLanes(lanes, rects), `seed ${seed} public`).toStrictEqual(expected);
    expect(placeLanesFromSnapshot(lanes, rects, query(createObstacleOrdinalIndex)), `seed ${seed} snapshot`).toStrictEqual(expected);
    for (const lane of expected) { seen[lane.side]++; if (!lane.clear) seen.blocked++; }
  }
  expect(Object.values(seen).every(count => count > 0)).toBe(true);
});
