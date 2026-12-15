import { describe, expect, it } from 'vitest';
import { geometryEntersObstacles, obstaclesFor, type RouteGeometry } from '../routing/geometry.js';
import { createWorkflowRotatedRouteVisual } from '../routing/rotated-clearance.js';
import { routeEdges, routeEdgesFromSnapshot, type RoutableEdge } from '../routing/route-edges.js';
import type { NodeShape, Rect, Side } from '../routing/types.js';

// Story 6.3 F19 extension of the route differential beyond the earlier ≤6-node probe (ledger L2154).
// Evidence (temporary probe, removed; source workflow-canvas 1374069 `core/routing`, read only): 1,500 random graphs
// with 7–14 nodes, 0–2 group frames holding children (`parent`), pinned `sourcePort`/`targetPort` on ~35% of ends,
// self-loops and duplicated parallels: 16,094 routes. 15,318 matched the source exactly; 774 differences matched the
// "exact-source" router (source with only its two sampled clearance predicates made exact), i.e. the known
// sampled-clearance class; 2 (one graph seen twice) were the degenerate self-loop class fixed below. Pinned ports were
// honoured on every non-self route. Rotation has no source counterpart (source boxes are axis aligned), so rotated
// cases assert only the "never less safe" rule.
// This spec is self-contained (no source checkout): it locks the new divergence class and the invariants the
// differential relied on, over the same graph classes.

const SHAPES: readonly (NodeShape | undefined)[] = [undefined, 'stadium', 'hexagon', 'diamond', 'ellipse', 'delay', 'subroutine'];
const SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right'];

function generator(seed: number) {
  let state = seed * 7919 + 101;
  const rnd = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  return { rnd, ri };
}

interface Case { rects: Rect[]; edges: RoutableEdge[]; groups: number }

function randomGraph(seed: number, rotate = false): Case {
  const { rnd, ri } = generator(seed);
  const n = ri(7, 14); const rects: Rect[] = []; const groups = rotate ? 0 : ri(0, 2);
  for (let gi = 0; gi < groups; gi++) rects.push({ id: `g${gi}`, x: ri(0, 900), y: ri(0, 600), w: ri(300, 500), h: ri(220, 360) });
  for (let i = 0; i < n; i++) {
    const shape = SHAPES[ri(0, 6)]; const parent = groups && rnd() < 0.4 ? rects[ri(0, groups - 1)]! : undefined;
    const w = ri(60, 140); const h = ri(40, 80);
    const r: Rect = parent
      ? { id: `n${i}`, x: parent.x + ri(10, Math.max(10, parent.w - w - 10)), y: parent.y + ri(30, Math.max(30, parent.h - h - 10)), w, h, parent: parent.id }
      : { id: `n${i}`, x: ri(0, 1400), y: ri(0, 900), w, h };
    if (shape) r.shape = shape;
    if (rotate && rnd() < 0.5) {
      const kind = shape === 'diamond' || shape === 'ellipse' ? shape : 'rect';
      r.visual = createWorkflowRotatedRouteVisual({ x: r.x, y: r.y, width: w, height: h }, ri(1, 89), kind);
    }
    rects.push(r);
  }
  const ids = rects.map((r) => r.id); const edges: RoutableEdge[] = [];
  for (let k = 0, m = ri(4, 14); k < m; k++) {
    const source = ids[ri(0, ids.length - 1)]!; const target = rnd() < 0.15 ? source : ids[ri(0, ids.length - 1)]!;
    const edge: RoutableEdge = { id: `e${k}`, source, target };
    if (rnd() < 0.35) edge.sourcePort = SIDES[ri(0, 3)]; if (rnd() < 0.35) edge.targetPort = SIDES[ri(0, 3)];
    edges.push(edge); if (rnd() < 0.15) edges.push({ ...edge, id: `d${k}` });
  }
  return { rects, edges, groups };
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** A path that only goes out and back along one line encloses nothing and is invisible as a loop. */
function retraces(geometry: RouteGeometry): boolean {
  const points = [geometry.start, ...geometry.segments.map((s) => s.to)];
  const xs = new Set(points.map((p) => p.x)); const ys = new Set(points.map((p) => p.y));
  return xs.size === 1 || ys.size === 1;
}

describe('F19 extended route cross-check (>6 nodes, ports, groups, rotation)', () => {
  it('draws a visible loop where the source retraces a coincident same-side self-loop (named divergence)', () => {
    // Probe counterexample, minimised: the source spreads both ends of a top-pinned self-loop on a 62px stadium to the
    // same point and returns `M727,680 L727,634 L727,634 L727,680`, which retraces itself. Vanilla
    // `routing/self-loops.ts` (coincident same-side branch in `outlineLoop`) offsets the loop laterally instead.
    const rects: Rect[] = [{ id: 'n', x: 696, y: 680, w: 62, h: 60, shape: 'stadium' }];
    for (const targetPort of [undefined, 'top' as const]) {
      const route = routeEdges(rects, [{ id: 'e', source: 'n', target: 'n', sourcePort: 'top', targetPort }]).get('e')!;
      expect(route.path).not.toBe('M727,680 L727,634 L727,634 L727,680');
      expect(route.path).toBe('M727,680 L727,634 L773,634 L773,588 L727,588 L727,634 L727,680');
      expect([route.kind, route.sourceSide, route.targetSide]).toEqual(['self', 'top', 'top']);
      expect(retraces(route.geometry)).toBe(false);
    }
  });

  it('keeps the source route on non-coincident pinned self-loops (no over-reach of the divergence)', () => {
    // Same probe: these matched the source byte for byte.
    const expected: Record<string, string> = {
      'rect/top': 'M711.5,680 L711.5,634 L742.5,634 L742.5,680',
      'diamond/top': 'M711.5,695 L711.5,634 L742.5,634 L742.5,695',
      'stadium/left': 'M696,710 L650,710 L650,786 L804,786 L804,634 L727,634 L727,680',
    };
    for (const [key, path] of Object.entries(expected)) {
      const [shape, port] = key.split('/') as [NodeShape, Side];
      const rects: Rect[] = [{ id: 'n', x: 696, y: 680, w: 62, h: 60, ...(shape === 'rect' ? {} : { shape }) }];
      expect(routeEdges(rects, [{ id: 'e', source: 'n', target: 'n', sourcePort: port }]).get('e')!.path, key).toBe(path);
    }
  });

  it.each(SEEDS)('honours pinned ports, never reports a clipping route clear and is snapshot-stable (seed %i)', (seed) => {
    const { rects, edges } = randomGraph(seed);
    const routes = routeEdges(structuredClone(rects), edges);
    expect(routeEdgesFromSnapshot(structuredClone(rects), edges)).toEqual(routes);
    expect(routeEdges(structuredClone(rects), edges)).toEqual(routes);
    const byId = new Map(rects.map((r) => [r.id, r]));
    const isGroup = new Set(rects.filter((r) => rects.some((c) => c.parent === r.id)).map((r) => r.id));
    for (const edge of edges) {
      const route = routes.get(edge.id)!; expect(route, edge.id).toBeDefined();
      if (route.kind !== 'self') {
        if (edge.sourcePort) expect(route.sourceSide, `${edge.id} source port`).toBe(edge.sourcePort);
        if (edge.targetPort) expect(route.targetSide, `${edge.id} target port`).toBe(edge.targetPort);
      }
      const a = byId.get(edge.source)!; const b = byId.get(edge.target)!;
      // Siblings in one container, no group end: the obstacle set is unambiguous (the container's other children).
      if (!route.clear || a === b || isGroup.has(a.id) || isGroup.has(b.id) || a.parent !== b.parent) continue;
      const others = rects.filter((r) => r !== a && r !== b && r.parent === a.parent);
      expect(geometryEntersObstacles(route.geometry, obstaclesFor(others, a, b)), `${edge.id} clear but enters`).toBe(false);
    }
  });

  it.each(SEEDS)('never reports clear through a rotated body (seed %i, vanilla-only extension)', (seed) => {
    const { rects, edges } = randomGraph(seed, true);
    const routes = routeEdges(rects, edges);
    for (const edge of edges) {
      const route = routes.get(edge.id)!; if (!route.clear || edge.source === edge.target) continue;
      const a = rects.find((r) => r.id === edge.source)!; const b = rects.find((r) => r.id === edge.target)!;
      const others = rects.filter((r) => r !== a && r !== b);
      expect(geometryEntersObstacles(route.geometry, obstaclesFor(others, a, b)), edge.id).toBe(false);
      for (const o of others) if (o.visual) expect(o.visual.clearance.intersects(route.geometry), `${edge.id} vs ${o.id}`).toBe(false);
    }
  });
});
