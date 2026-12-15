import { describe, expect, it } from 'vitest';
import { obstacleSets, routeEdges, type Route } from './route-edges.js';
import { createCustomRouteResolver, routeThroughControlPoints } from './custom-route.js';
import { obstaclesFor, pathOf, type Obstacle, type RouteGeometry } from './geometry.js';
import type { Point, Rect } from './types.js';

// The pre-optimization calculation is an oracle for observable getter order as
// well as route output, including short-circuit and non-finite endpoint cases.
function previousRoute(base: Route, points: readonly Point[], rects: readonly Rect[], source: string, target: string): Route {
  const byId = new Map(rects.map(rect => [rect.id, rect])); const a = byId.get(source), b = byId.get(target);
  const obstacles = a && b ? obstaclesFor(obstacleSets(rects, byId)(source, target).boxes, a, b) : [];
  if (points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new TypeError('Edge control points must have finite coordinates.');
  if (!points.length) return base;
  const intersects = (from: Point, to: Point, obstacle: Obstacle): boolean => {
    let lo = 0, hi = 1;
    for (const [start, delta, min, max] of [[from.x, to.x - from.x, obstacle.x0, obstacle.x1], [from.y, to.y - from.y, obstacle.y0, obstacle.y1]]) {
      if (delta === 0) { if (start <= min || start >= max) return false; continue; }
      const first = (min - start) / delta, last = (max - start) / delta;
      lo = Math.max(lo, Math.min(first, last)); hi = Math.min(hi, Math.max(first, last));
      if (lo >= hi) return false;
    }
    return lo < hi && hi > 0 && lo < 1;
  };
  const vertices = [base.source, ...points, base.target];
  const geometry: RouteGeometry = { start: { ...base.source }, segments: vertices.slice(1).map(to => ({ type: 'L', to: { ...to } })) };
  const clear = !vertices.slice(1).some((point, index) => obstacles.some(obstacle => intersects(vertices[index]!, point, obstacle)));
  const lengths = vertices.slice(1).map((point, index) => Math.hypot(point.x - vertices[index]!.x, point.y - vertices[index]!.y));
  let distance = lengths.reduce((sum, length) => sum + length, 0) / 2; let label = { ...vertices[0]! };
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!;
    if (distance <= length || index === lengths.length - 1) {
      const from = vertices[index]!, to = vertices[index + 1]!, fraction = length ? Math.min(1, distance / length) : 0;
      label = { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction }; break;
    }
    distance -= length;
  }
  return { ...base, path: pathOf(geometry), geometry, label, clear, laneX: null };
}

describe('custom route obstacles with groups', () => {
  it('judges an own diamond end by its outline, as the router does after spreading', () => {
    const diamond = { id: 'd', x: 0, y: 0, w: 100, h: 100, shape: 'diamond' as const };
    const target = { id: 't', x: 300, y: 0, w: 50, h: 50 };
    const rects = [diamond, target];
    const base = routeEdges(rects, [{ id: 'dt', source: 'd', target: 't', sourcePort: 'right', targetPort: 'left' }]).get('dt')!;
    // A spread endpoint on the diamond's upper-right side, leaving outward through the empty box corner.
    const route = routeThroughControlPoints({ ...base, source: { x: 75, y: 25 } }, [{ x: 200, y: 25 }], rects, 'd', 't');
    expect(route.clear).toBe(true);
    expect(routeThroughControlPoints({ ...base, source: { x: 75, y: 25 } }, [{ x: 10, y: 50 }, { x: 200, y: 25 }], rects, 'd', 't').clear).toBe(false);
  });
  it('does not treat an enclosing frame as an obstacle, but detects sibling nodes', () => {
    const frame = { id: 'g', x: 0, y: 0, w: 500, h: 300 };
    const a = { id: 'a', parent: 'g', x: 40, y: 80, w: 40, h: 40 };
    const b = { id: 'b', parent: 'g', x: 400, y: 80, w: 40, h: 40 };
    const obstacle = { id: 'o', parent: 'g', x: 220, y: 40, w: 40, h: 40 };
    const rects = [frame, a, b, obstacle];
    const route = routeEdges(rects, [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }]).get('ab')!;
    expect(routeThroughControlPoints(route, [{ x: 240, y: 140 }], rects, 'a', 'b').clear).toBe(true);
    expect(routeThroughControlPoints(route, [{ x: 240, y: 60 }], rects, 'a', 'b').clear).toBe(false);
  });
  it('keeps self-loop endpoints independent and ignores their enclosing frame', () => {
    const rects = [{ id: 'g', x: 0, y: 0, w: 500, h: 300 }, { id: 'a', parent: 'g', x: 100, y: 100, w: 40, h: 40 }];
    const route = routeEdges(rects, [{ id: 'loop', source: 'a', target: 'a', sourcePort: 'top', targetPort: 'right' }]).get('loop')!;
    const result = routeThroughControlPoints(route, [{ x: 120, y: 40 }, { x: 200, y: 40 }, { x: 200, y: 120 }], rects, 'a', 'a');
    expect(result.clear).toBe(true); expect(result.source).toEqual(route.source); expect(result.target).toEqual(route.target);
  });
  it('routes across groups without counting the source holder as an obstacle and retains collapsed-group obstacles', () => {
    const rects = [
      { id: 'g', x: 0, y: 0, w: 200, h: 200 },
      { id: 'a', parent: 'g', x: 40, y: 80, w: 40, h: 40 },
      { id: 'collapsed', x: 250, y: 50, w: 80, h: 100 },
      { id: 'b', x: 500, y: 80, w: 40, h: 40 },
    ];
    const base = routeEdges(rects, [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }]).get('ab')!;
    const custom = createCustomRouteResolver(rects);
    expect(custom(base, [{ x: 300, y: 250 }], 'a', 'b').clear).toBe(true);
    expect(custom(base, [{ x: 290, y: 100 }], 'a', 'b').clear).toBe(false);
    expect(custom(base, [{ x: 300, y: 250 }], 'a', 'b').clear).toBe(true);
  });

  it('preserves outputs and observable coordinate reads against the previous segment scan', () => {
    const rects = [
      { id: 'a', x: 0, y: 0, w: 40, h: 40 },
      { id: 'obstacle', x: 100, y: 0, w: 40, h: 40 },
      { id: 'b', x: 240, y: 0, w: 40, h: 40 },
    ];
    const original = routeEdges(rects, [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }]).get('ab')!;
    const scenarios: { points: Point[]; moving?: boolean; invalidSource?: boolean }[] = [
      { points: [{ x: 120, y: 20 }] },
      { points: [{ x: 60, y: -8 }, { x: 200, y: -8 }] },
      { points: [{ x: 40, y: 20 }, { x: 40, y: 20 }] },
      { points: [{ x: 80, y: 75 }, { x: 175, y: -15 }], moving: true },
      { points: [{ x: 120, y: 20 }], invalidSource: true },
      { points: [{ x: NaN, y: 5 }] },
    ];
    for (const scenario of scenarios) {
      const makeInput = () => {
        const trace: string[] = []; const counts = new Map<string, number>();
        const point = (name: string, value: Point): Point => new Proxy({ ...value }, {
          ownKeys(target) { trace.push(`${name}.ownKeys`); return Reflect.ownKeys(target); },
          getOwnPropertyDescriptor(target, key) { trace.push(`${name}.descriptor:${String(key)}`); return Reflect.getOwnPropertyDescriptor(target, key); },
          get(target, key, receiver) {
            if (key !== 'x' && key !== 'y') return Reflect.get(target, key, receiver);
            trace.push(`${name}.${key}`); const field = `${name}.${key}`; const count = counts.get(field) ?? 0; counts.set(field, count + 1);
            const number = Reflect.get(target, key, receiver) as number;
            return scenario.moving && Number.isFinite(number) ? number + (count % 2) : number;
          },
        });
        const base = { ...original, source: point('source', { ...original.source, ...(scenario.invalidSource ? { x: NaN } : {}) }), target: point('target', original.target) };
        return { base, points: scenario.points.map((value, index) => point(`point-${index}`, value)), trace };
      };
      const run = (old: boolean) => {
        const input = makeInput(); let output: string;
        try { output = JSON.stringify(old ? previousRoute(input.base, input.points, rects, 'a', 'b') : routeThroughControlPoints(input.base, input.points, rects, 'a', 'b')); }
        catch (error) { output = `${(error as Error).name}: ${(error as Error).message}`; }
        return { output, trace: input.trace };
      };
      expect(run(false)).toEqual(run(true));
    }
  });
});
it('keeps a finite half-length label and detects an obstacle on huge finite custom-route segments',()=>{
  const baseRects=[{id:'a',x:0,y:0,w:10,h:10},{id:'b',x:100,y:0,w:10,h:10}];const normal=routeEdges(baseRects,[{id:'e',source:'a',target:'b'}]).get('e')!;
  const rects=[{id:'a',x:-1e308,y:0,w:1,h:1},{id:'o',x:-10,y:-10,w:20,h:20},{id:'b',x:1e308,y:0,w:1,h:1}];const base={...normal,source:{x:-1e308,y:0},target:{x:1e308,y:0}};
  const result=routeThroughControlPoints(base,[{x:1e308,y:0}],rects,'a','b');expect(result.clear).toBe(false);expect(result.label.x).toBe(0);expect(result.label.y).toBe(0);
  const withMidpoint=routeThroughControlPoints(base,[{x:0,y:0}],rects,'a','b');expect(withMidpoint.label).toEqual({x:0,y:0});
});
it('preserves open obstacle boundaries and clear misses for overflowing segments',()=>{
 const small=[{id:'a',x:0,y:0,w:10,h:10},{id:'b',x:100,y:0,w:10,h:10}];const normal=routeEdges(small,[{id:'e',source:'a',target:'b'}]).get('e')!;const rects=[{id:'a',x:-1e308,y:0,w:1,h:1},{id:'o',x:-10,y:-10,w:20,h:20},{id:'b',x:1e308,y:0,w:1,h:1}];
 for(const y of [18,19,100]) {const base={...normal,source:{x:-1e308,y},target:{x:1e308,y}};const route=routeThroughControlPoints(base,[{x:1e308,y}],rects,'a','b');expect(route.clear).toBe(true);expect(route.label).toEqual({x:0,y});}
});
it('finds a midpoint when multiple finite segment lengths overflow only in total',()=>{
 const rects=[{id:'a',x:0,y:0,w:10,h:10},{id:'b',x:100,y:0,w:10,h:10}];const normal=routeEdges(rects,[{id:'e',source:'a',target:'b'}]).get('e')!;const base={...normal,source:{x:-1e308,y:0},target:{x:1e308,y:0}};
 expect(routeThroughControlPoints(base,[{x:0,y:0}],rects,'missing','missing').label).toEqual({x:0,y:0});
});

it('detects diagonal obstacle crossings without collapsing corners at extreme scales', () => {
  const small = [{ id: 'a', x: 0, y: 0, w: 10, h: 10 }, { id: 'b', x: 100, y: 0, w: 10, h: 10 }];
  const normal = routeEdges(small, [{ id: 'e', source: 'a', target: 'b' }]).get('e')!;
  const source = { x: -1e308, y: -1e308 }; const target = { x: 1e308, y: 1e308 };
  const base = { ...normal, source, target };
  for (const [obstacleY, clear] of [[0, false], [36, true], [40, true]] as const) {
    const rects = [{ id: 'a', ...source, w: 1, h: 1 }, { id: 'o', x: 0, y: obstacleY, w: 20, h: 20 }, { id: 'b', ...target, w: 1, h: 1 }];
    expect(routeThroughControlPoints(base, [target], rects, 'a', 'b').clear).toBe(clear);
  }
});

it('distinguishes a crossing from a corner touch when axis parameters round to the same value', () => {
  const small = [{ id: 'a', x: 0, y: 0, w: 10, h: 10 }, { id: 'b', x: 100, y: 0, w: 10, h: 10 }];
  const normal = routeEdges(small, [{ id: 'e', source: 'a', target: 'b' }]).get('e')!;
  const source = { x: -1e17, y: -1e17 }; const target = { x: 1e17, y: 1e17 };
  const base = { ...normal, source, target };
  for (const [obstacleY, clear] of [[74, false], [125, true], [130, true]] as const) {
    const rects = [{ id: 'a', ...source, w: 1, h: 1 }, { id: 'o', x: 91, y: obstacleY, w: 18, h: 14 }, { id: 'b', ...target, w: 1, h: 1 }];
    expect(routeThroughControlPoints(base, [target], rects, 'a', 'b').clear).toBe(clear);
  }
});
