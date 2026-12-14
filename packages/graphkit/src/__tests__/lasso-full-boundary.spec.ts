import { describe, expect, it, vi } from 'vitest';
import * as yIndex from '../lasso-y-index.js';
import { createWhiteboardLassoFullEvaluator, lassoCross, lassoRectCorners, whiteboardLassoHitsRect, whiteboardLassoFullHitsRectWithBoundary, type WhiteboardPoint, type WhiteboardRect } from '../whiteboard-geometry.js';
import { createLassoFullBoundary } from '../lasso-full-boundary.js';
import { createLassoPointIndex } from '../lasso-point-index.js';
import { lassoSideMembership } from '../lasso-side-membership.js';

/** Source oracle: original grouping and parity-boundary test, evaluated afresh. */
function sourceBoundary(points: readonly WhiteboardPoint[], rect: WhiteboardRect): boolean {
  if (!rect.width || !rect.height) return false;
  type Group = { a: WhiteboardPoint; b: WhiteboardPoint; useX: boolean; endpoints: { value: number; point: WhiteboardPoint }[] };
  const segments = points.length === 1 ? [[points[0]!, points[0]!] as const] : points.map((p, i) => [p, points[(i + 1) % points.length]!] as const);
  const groups: Group[] = [];
  for (const [a,b] of segments) {
    if (a.x === b.x && a.y === b.y) continue;
    let group = groups.find(g => lassoCross(g.a,g.b,a) === 0 && lassoCross(g.a,g.b,b) === 0);
    if (!group) { group = { a,b,useX:a.x !== b.x,endpoints:[] }; groups.push(group); }
    group.endpoints.push({value:group.useX?a.x:a.y,point:a},{value:group.useX?b.x:b.y,point:b});
  }
  const corners=lassoRectCorners(rect), right=rect.x+rect.width, bottom=rect.y+rect.height;
  for (const group of groups) {
    group.endpoints.sort((a,b)=>a.value<b.value?-1:a.value>b.value?1:0);
    let odd=false; let previous: WhiteboardPoint | undefined;
    for (let i=0;i<group.endpoints.length;) {
      const e=group.endpoints[i]!;
      if (odd && previous) {
        const a=previous,b=e.point;
        if (!(Math.max(a.x,b.x)<=rect.x || Math.min(a.x,b.x)>=right || Math.max(a.y,b.y)<=rect.y || Math.min(a.y,b.y)>=bottom)) {
          let plus=false,minus=false;
          for (const c of corners) { const side=lassoCross(a,b,c); plus ||= side>0; minus ||= side<0; }
          if (plus && minus) return true;
        }
      }
      let end=i+1; while(end<group.endpoints.length && group.endpoints[end]!.value===e.value) end++;
      if ((end-i)%2) odd=!odd;
      previous=e.point; i=end;
    }
  }
  return false;
}
const p=(x:number,y:number):WhiteboardPoint=>({x,y});
const rects: WhiteboardRect[] = [
  {x:0,y:0,width:0,height:0}, {x:1,y:1,width:2,height:2}, {x:-5,y:-5,width:10,height:10},
  {x:0,y:0,width:Number.MAX_VALUE,height:Number.MAX_VALUE}, {x:0,y:0,width:Number.MIN_VALUE,height:Number.MIN_VALUE},
];
function compare(path: WhiteboardPoint[]) {
  const index=createLassoFullBoundary(), prefix: WhiteboardPoint[]=[];
  for(const point of path){ prefix.push(point); index.append(point); for(const rect of rects) expect(index.intersectsInterior(rect)).toBe(sourceBoundary(prefix,rect)); }
}
describe('incremental full lasso parity boundary', () => {
  it('matches the source per prefix for nonconvex, crossing, retraced, degenerate and extreme strokes', () => {
    for (const path of [
      [p(0,0),p(10,0),p(0,0),p(10,0),p(10,10),p(0,10)],
      [p(0,0),p(10,0),p(10,10),p(5,5),p(0,10)],
      [p(0,-1e308),p(1+Number.EPSILON,1),p(1+Number.EPSILON,1+Number.EPSILON),p(1+Number.EPSILON,-1)],
      [p(1+Number.EPSILON,-1),p(1+Number.EPSILON,1+Number.EPSILON),p(1+Number.EPSILON,1),p(0,-1e308)],
      [p(0,Number.MIN_VALUE),p(Number.MIN_VALUE,0),p(2*Number.MIN_VALUE,2*Number.MIN_VALUE),p(0,0)],
      [p(0,0),p(0,0),p(5,5),p(0,0),p(0,0)],
    ]) compare(path);
  });
  it('matches bounded deterministic varied prefix and rectangle inputs', () => {
    let seed=123; const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%31-15;};
    for(let i=0;i<80;i++) compare(Array.from({length:1+i%15},()=>p(next(),next())));
  });
  it('matches the full source containment result for every prefix when sharing the boundary', () => {
    let seed=753; const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%31-15;};
    const paths = Array.from({length:80}, (_v,i)=>Array.from({length:1+i%15},()=>p(next(),next())));
    paths.push([p(0,0),p(10,0),p(0,0),p(10,0),p(10,10),p(0,10)], [p(0,-1e308),p(1+Number.EPSILON,1),p(1+Number.EPSILON,1+Number.EPSILON),p(1+Number.EPSILON,-1)], [p(0,Number.MIN_VALUE),p(Number.MIN_VALUE,0),p(2*Number.MIN_VALUE,2*Number.MIN_VALUE),p(0,0)]);
    for(const path of paths){const boundary=createLassoFullBoundary(),prefix:WhiteboardPoint[]=[];for(const point of path){prefix.push(point);boundary.append(point);const pointIndex=createLassoPointIndex(prefix);for(const rect of rects){expect(whiteboardLassoFullHitsRectWithBoundary(prefix,rect,boundary,pointIndex,lassoSideMembership)).toBe(whiteboardLassoHitsRect(prefix,rect,'full'));}}}
  });
  it('copies incoming points and rejects invalid input without changing its state', () => {
    const index=createLassoFullBoundary(), first=p(0,0); expect(index.intersectsInterior({x:0,y:0,width:1,height:1})).toBe(false); index.append(first); index.append(p(6,0)); first.x=999;
    index.append(p(0,6)); const rect={x:1,y:1,width:1,height:1};
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary([p(0,0),p(6,0),p(0,6)],rect));
    const before=index.intersectsInterior(rect); expect(()=>index.append(p(Infinity,0))).toThrow(TypeError); expect(index.intersectsInterior(rect)).toBe(before);
    expect(()=>index.intersectsInterior({x:0,y:0,width:-1,height:1})).toThrow(TypeError);
  });
});

it('matches the full boundary oracle across y interval ties, gaps, retracing and extreme prefixes', () => {
  const path = [p(-5,-20), p(5,-20), p(5,-10), p(-5,-10), p(-5,-20), p(3,0), p(3,10), p(-3,10), p(-3,0), p(3,0), p(-5,-20), p(0,1e308), p(0,-1e308)];
  const targets: WhiteboardRect[] = [
    {x:-1,y:-20,width:2,height:1}, {x:-1,y:-11,width:2,height:1},
    {x:-1,y:-5,width:2,height:1}, {x:-1,y:0,width:2,height:1},
    {x:-1,y:9,width:2,height:1}, {x:-1,y:10,width:2,height:1},
    {x:-1,y:-Number.MIN_VALUE,width:2,height:2*Number.MIN_VALUE},
    {x:-1,y:-1e308,width:2,height:1e308}, {x:0,y:0,width:0,height:1},
  ];
  const index = createLassoFullBoundary(); const prefix: WhiteboardPoint[] = [];
  for (const point of path) {
    index.append(point); prefix.push(point);
    for (const rect of targets) expect(index.intersectsInterior(rect)).toBe(sourceBoundary(prefix, rect));
  }
});


it('builds the interval index only after one nondegenerate query and rebuilds after append', () => {
  const spy = vi.spyOn(yIndex, 'createLassoYIndex');
  try {
    const index = createLassoFullBoundary(); const points = [p(0, 0), p(10, 0), p(10, 10), p(0, 10)];
    for (const point of points) index.append(point);
    const rect = { x: 1, y: 1, width: 3, height: 3 };
    expect(index.intersectsInterior({ ...rect, width: 0 })).toBe(false);
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary(points, rect));
    expect(spy).not.toHaveBeenCalled();
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary(points, rect));
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary(points, rect));
    expect(spy).toHaveBeenCalledTimes(1);
    const next = p(3, 3); index.append(next); points.push(next);
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary(points, rect));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary(points, rect));
    expect(spy).toHaveBeenCalledTimes(2);
  } finally { spy.mockRestore(); }
});

it('stops the indexed interval query after the first intersecting boundary', () => {
  const create = yIndex.createLassoYIndex; let visits = 0; let total = 0;
  const spy = vi.spyOn(yIndex, 'createLassoYIndex').mockImplementation(entries => {
    total = entries.length; const index = create(entries);
    return { query(low, high, visit) { index.query(low, high, value => { visits++; return visit(value); }); } };
  });
  try {
    const index = createLassoFullBoundary();
    const points = [p(-10,0),p(10,0),p(10,1),p(-10,1),p(-10,2),p(10,2),p(10,3),p(-10,3)];
    for (const point of points) index.append(point);
    const rect = { x: -5, y: -1, width: 10, height: 5 };
    expect(index.intersectsInterior(rect)).toBe(true);
    expect(index.intersectsInterior(rect)).toBe(sourceBoundary(points, rect));
    expect(visits).toBeGreaterThan(0); expect(visits).toBeLessThan(total);
  } finally { spy.mockRestore(); }
});


it('reuses a per-prefix full evaluator with source-equivalent containment', () => {
  const path = [p(0,0), p(10,0), p(10,10), p(0,10), p(0,0), p(3,3), p(3,7), p(7,7), p(7,3), p(3,3), p(0,0)];
  const areas = [...rects, {x:2,y:2,width:6,height:6}, {x:20,y:20,width:1,height:1}];
  const boundary = createLassoFullBoundary(); const prefix: WhiteboardPoint[] = [];
  for (const point of path) {
    prefix.push(point); boundary.append(point);
    const evaluate = createWhiteboardLassoFullEvaluator(prefix, boundary, createLassoPointIndex(prefix), lassoSideMembership);
    for (const rect of areas) expect(evaluate(rect)).toBe(whiteboardLassoHitsRect(prefix, rect, 'full'));
  }
  expect(() => createWhiteboardLassoFullEvaluator([p(Infinity,0)], boundary)).toThrow(TypeError);
});

it('keeps the prepared polygon detached and validates each queried rectangle', () => {
  const polygon = [p(0,0),p(10,0),p(10,10),p(0,10)];
  const boundary = createLassoFullBoundary(); for (const point of polygon) boundary.append(point);
  const evaluate = createWhiteboardLassoFullEvaluator(polygon, boundary, createLassoPointIndex(polygon), lassoSideMembership);
  const rect = {x:2,y:2,width:2,height:2}; const expected = whiteboardLassoHitsRect(polygon, rect, 'full');
  polygon[0]!.x = 1000; polygon.push(p(300,300));
  expect(evaluate(rect)).toBe(expected);
  expect(() => evaluate({x:0,y:0,width:-1,height:2})).toThrow(TypeError);
});
