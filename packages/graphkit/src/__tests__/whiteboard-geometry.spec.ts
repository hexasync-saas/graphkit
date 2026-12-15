import { describe, expect, it, vi } from 'vitest';
import { createWhiteboardAnnotation, createWhiteboardLassoEvaluator, whiteboardEraserHitsPath, whiteboardEraserHitsRect, whiteboardLassoHitsRect } from '../whiteboard-geometry.js';

describe('whiteboard geometry', () => {
  it('matches independent lasso checks across repeated rectangles and retraced boundaries', () => {
    const polygon = [{x:0,y:0},{x:12,y:0},{x:12,y:12},{x:0,y:12},{x:0,y:0},{x:3,y:3},{x:9,y:3},{x:9,y:9},{x:3,y:9},{x:3,y:3},{x:0,y:0}];
    const original = polygon.map(point => ({ ...point }));
    const evaluate = createWhiteboardLassoEvaluator(polygon);
    polygon[0]!.x = 100;
    const rectangles = [{x:1,y:1,width:10,height:10},{x:1,y:1,width:1,height:1},{x:2,y:2,width:4,height:4},{x:3,y:3,width:6,height:6},{x:-1,y:-1,width:1,height:1},{x:5,y:5,width:0,height:0}];
    for (const rect of [...rectangles, ...rectangles.reverse()]) {
      for (const mode of ['full', 'partial'] as const) expect(evaluate(rect, mode)).toBe(whiteboardLassoHitsRect(original, rect, mode));
    }
  });
  it('normalizes reverse rectangles and converts freehand to local coordinates', () => {
    expect(createWhiteboardAnnotation('rectangle', [{ x: 10, y: 12 }, { x: -5, y: -8 }])).toEqual({ kind: 'rectangle', x: -5, y: -8, width: 15, height: 20, points: [] });
    expect(createWhiteboardAnnotation('freehand', [{ x: -2, y: 4 }, { x: 3, y: -1 }])).toEqual({ kind: 'freehand', x: -2, y: -1, width: 5, height: 5, points: [{ x: 0, y: 5 }, { x: 5, y: 0 }] });
    expect(createWhiteboardAnnotation('freehand', [{ x: 2, y: 3 }]).width).toBe(0);
    expect(() => createWhiteboardAnnotation('freehand', [{ x: Infinity, y: 1 }])).toThrow();
  });
  it('distinguishes partial, full, containment, boundary and negative coordinates', () => {
    const polygon = [{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }];
    expect(whiteboardLassoHitsRect(polygon, { x: -1, y: -1, width: 2, height: 2 }, 'full')).toBe(true);
    expect(whiteboardLassoHitsRect(polygon, { x: 9, y: 9, width: 4, height: 4 }, 'partial')).toBe(true);
    expect(whiteboardLassoHitsRect(polygon, { x: 9, y: 9, width: 4, height: 4 }, 'full')).toBe(false);
    expect(whiteboardLassoHitsRect(polygon, { x: 10, y: 0, width: 3, height: 3 })).toBe(true);
    expect(whiteboardLassoHitsRect(polygon, { x: -20, y: -20, width: 40, height: 40 })).toBe(true);
    expect(whiteboardLassoHitsRect([], { x: 0, y: 0, width: 0, height: 0 })).toBe(false);
  });
  it('treats point and line lassos as geometry without inventing filled area', () => {
    const rect = { x: 0, y: 0, width: 10, height: 10 };
    expect(whiteboardLassoHitsRect([{ x: 3, y: 3 }], rect)).toBe(true);
    expect(whiteboardLassoHitsRect([{ x: 3, y: 3 }], rect, 'full')).toBe(false);
    expect(whiteboardLassoHitsRect([{ x: -1, y: 5 }, { x: 11, y: 5 }], rect)).toBe(true);
    expect(whiteboardLassoHitsRect([{ x: -1, y: 5 }, { x: 11, y: 5 }], rect, 'full')).toBe(false);
  });
  it('does not fully select a rectangle spanning a concave lasso notch', () => {
    const lasso = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 6, y: 10 }, { x: 6, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 10 }, { x: 0, y: 10 }];
    expect(whiteboardLassoHitsRect(lasso, { x: 2, y: 2, width: 6, height: 6 }, 'full')).toBe(false);
    expect(whiteboardLassoHitsRect(lasso, { x: 2, y: 2, width: 6, height: 6 }, 'partial')).toBe(true);
  });
  it('hits rects and strokes across the whole eraser segment, including degenerate paths', () => {
    const a = { x: -10, y: 0 }; const b = { x: 10, y: 0 };
    expect(whiteboardEraserHitsRect(a, b, { x: -1, y: -1, width: 2, height: 2 })).toBe(true);
    expect(whiteboardEraserHitsRect(a, b, { x: -1, y: 2, width: 2, height: 1 }, 1)).toBe(false);
    expect(whiteboardEraserHitsPath(a, b, [{ x: 0, y: 2 }], 2)).toBe(true);
    expect(whiteboardEraserHitsPath(a, b, [{ x: 0, y: -1 }, { x: 0, y: 1 }])).toBe(true);
    expect(whiteboardEraserHitsPath(a, b, [])).toBe(false);
    expect(() => whiteboardEraserHitsPath(a, b, [], -1)).toThrow();
  });
});

it('handles huge finite eraser coordinates without overflow or squared-distance underflow', () => {
  const a = { x: 0, y: 0 }; const b = { x: 1e200, y: 0 };
  expect(whiteboardEraserHitsPath(a, b, [{ x: 5e199, y: 1 }], 2)).toBe(true);
  expect(whiteboardEraserHitsPath(a, b, [{ x: 5e199, y: 3 }], 2)).toBe(false);
  expect(whiteboardEraserHitsPath(a, b, [{ x: 5e199, y: -1e200 }, { x: 5e199, y: 1e200 }], 0)).toBe(true);
  expect(whiteboardEraserHitsPath({ x: -1e308, y: 0 }, { x: 1e308, y: 0 }, [{ x: 0, y: 3 }], 2)).toBe(false);
  expect(whiteboardEraserHitsPath({ x: -1e308, y: 0 }, { x: 1e308, y: 0 }, [{ x: 0, y: 1 }], 2)).toBe(true);
});

it('classifies points against a lasso at huge finite coordinates in either winding', () => {
  const lasso = [{ x: 0, y: 0 }, { x: 1e200, y: 1e200 }, { x: 0, y: 1e200 }];
  for (const polygon of [lasso, [...lasso].reverse()]) {
    expect(whiteboardLassoHitsRect(polygon, { x: 7e199, y: 5e199, width: 0, height: 0 })).toBe(false);
    expect(whiteboardLassoHitsRect(polygon, { x: 3e199, y: 5e199, width: 0, height: 0 })).toBe(true);
    expect(whiteboardLassoHitsRect(polygon, { x: 5e199, y: 5e199, width: 0, height: 0 })).toBe(true);
  }
  const spanning = [{ x: -1e308, y: -1e308 }, { x: 1e308, y: 1e308 }, { x: -1e308, y: 1e308 }];
  for (const polygon of [spanning, [...spanning].reverse()]) {
    expect(whiteboardLassoHitsRect(polygon, { x: 5e307, y: 0, width: 0, height: 0 })).toBe(false);
    expect(whiteboardLassoHitsRect(polygon, { x: -5e307, y: 0, width: 0, height: 0 })).toBe(true);
  }
});

it('detects an off-center notch in full lasso mode with very large coordinates', () => {
  const unit = 1e200;
  const polygon = [[0,0],[10,0],[10,10],[7,10],[7,4],[6,4],[6,10],[0,10]].map(([x,y]) => ({x:x! * unit,y:y! * unit}));
  expect(whiteboardLassoHitsRect(polygon, {x:2*unit,y:2*unit,width:6*unit,height:6*unit}, 'full')).toBe(false);
});
it('does not fully select a rectangle containing an even-odd lasso hole', () => {
  const polygon=[[0,0],[10,0],[10,10],[0,10],[0,0],[3,3],[3,7],[7,7],[7,3],[3,3],[0,0]].map(([x,y])=>({x:x!,y:y!}));
  expect(whiteboardLassoHitsRect(polygon,{x:2,y:2,width:6,height:6},'partial')).toBe(true);
  expect(whiteboardLassoHitsRect(polygon,{x:2,y:2,width:6,height:6},'full')).toBe(false);
});
it('keeps retraced and tangent segments from creating false holes',()=>{
 const outer=[{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10},{x:0,y:0}]; const rect={x:2,y:2,width:6,height:6};
 const retraced=[...outer,{x:4,y:4},{x:6,y:6},{x:4,y:4},{x:0,y:0}];
 expect(whiteboardLassoHitsRect(retraced,rect,'full')).toBe(true);
 const tangent=[...outer,{x:2,y:2},{x:0,y:0}];expect(whiteboardLassoHitsRect(tangent,rect,'full')).toBe(true);
 const partialRetrace=[...outer,{x:4,y:4},{x:6,y:6},{x:5,y:5},{x:4,y:4},{x:0,y:0}];expect(whiteboardLassoHitsRect(partialRetrace,rect,'full')).toBe(true);
});
it('uses parity for repeated holes and preserves large and degenerate geometry',()=>{
 const outer=[[0,0],[10,0],[10,10],[0,10],[0,0]],hole=[[3,3],[3,7],[7,7],[7,3],[3,3],[0,0]];
 const once=[...outer,...hole].map(([x,y])=>({x:x!,y:y!}));const twice=[...outer,...hole,...hole].map(([x,y])=>({x:x!,y:y!}));
 expect(whiteboardLassoHitsRect(twice,{x:2,y:2,width:6,height:6},'full')).toBe(true);
 expect(whiteboardLassoHitsRect(once.map(p=>({x:p.x*1e200,y:p.y*1e200})),{x:2e200,y:2e200,width:6e200,height:6e200},'full')).toBe(false);
 expect(whiteboardLassoHitsRect(once,{x:2,y:2,width:0,height:0},'full')).toBe(true);
 expect(whiteboardLassoHitsRect([{x:2,y:2}],{x:2,y:2,width:0,height:0},'full')).toBe(true);
});

it('does not erase a near-collinear stroke that is exactly disjoint at extreme scales',()=>{
 const brush=[{x:0,y:0},{x:1e300,y:1}],path=[{x:1e-300,y:0},{x:1e-300,y:-1e-300}];
 expect(whiteboardEraserHitsPath(brush[0]!,brush[1]!,path,0)).toBe(false);
});
it('validates and snapshots every path point before returning an earlier hit',()=>{
 const calls:string[]=[];const point=(id:string,x:number,y:number)=>({get x(){calls.push(`${id}.x`);return x;},get y(){calls.push(`${id}.y`);return y;}});
 const path=[point('first',0,0),point('second',1,0),point('last',2,0)];
 expect(whiteboardEraserHitsPath(point('from',0,0),point('to',1,0),path,0)).toBe(true);
 expect(calls.slice(0,10)).toEqual(['from.x','from.y','to.x','to.y','first.x','first.y','second.x','second.y','last.x','last.y']);
});
it('stops reading host getters when an earlier coordinate is invalid',()=>{
 const read=vi.fn(()=>{throw Error('must not read');});
 expect(()=>whiteboardEraserHitsPath({x:NaN,get y(){return read();}},{x:0,y:0},[],0)).toThrow('Whiteboard points must have finite coordinates.');
 expect(read).not.toHaveBeenCalled();
});

it('uses the first coordinate read for each occurrence, even for changing getters and cyclic objects', () => {
  let reads = 0;
  const point = { get x() { return ++reads === 1 ? 0 : 100; }, y: 0, self: null as unknown };
  point.self = point;
  expect(whiteboardEraserHitsPath({ x: 0, y: 0 }, { x: 1, y: 0 }, [point])).toBe(true);
  expect(reads).toBe(1);
});

it('rejects invalid later path coordinates even if an earlier segment intersects', () => {
  expect(() => whiteboardEraserHitsPath({ x: 0, y: 0 }, { x: 1, y: 0 }, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: Infinity, y: 0 }])).toThrow('Whiteboard points must have finite coordinates.');
});
