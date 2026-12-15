import { expect, it } from 'vitest';
import { classifyJumpsFromSnapshot } from '../jump-links.js';
import { createSnapshotRoutingPasses } from '../routing/route-edges.js';
import { measureRoutingWork, type RoutingWork } from '../routing/routing-work.js';
import { graphShapes } from './routing-graphs.js';

// These tests count operations, which do not depend on the machine. They bound how work grows, not how long it takes.

/** One complete routing as the canvas does it: every edge, then the jump passes. */
const workOf = (shape: string, count: number): RoutingWork => {
  const { rects, edges } = graphShapes[shape]!(count); const nodes = rects.map(rect => ({ id: rect.id, width: rect.w, height: rect.h }));
  return measureRoutingWork(() => { const route = createSnapshotRoutingPasses(rects); classifyJumpsFromSnapshot(nodes, rects, edges, 500, new Set(), route(edges), route); });
};

it.each(['chain', 'grid'])('grows almost in proportion to the graph for edges between neighbours: %s', shape => {
  const small = workOf(shape, 500); const large = workOf(shape, 2000);
  // Four times the graph. The index adds a logarithmic factor, so five allows for it and excludes quadratic growth (16).
  for (const key of ['boxesVisited', 'exactTests', 'curvesTested', 'routesBuilt', 'drawnChecks'] as const) expect(large[key], key).toBeLessThanOrEqual(small[key] * 5);
});

it('spaces nested loop-backs without reading all placed lanes for each lane', () => {
  const small = workOf('nestedLoops', 100); const large = workOf('nestedLoops', 400);
  expect(large.lanesVisited).toBeLessThanOrEqual(small.lanesVisited * 6);
});

it.each(Object.keys(graphShapes))('tests no curve again in the jump passes: %s', shape => {
  const { rects, edges } = graphShapes[shape]!(120); const route = createSnapshotRoutingPasses(rects);
  route(edges);
  expect(measureRoutingWork(() => { route(edges); }).curvesTested).toBe(0);
});
