import { describe, expect, it } from 'vitest';
import { whiteboardLassoHitsRect, type WhiteboardPoint, type WhiteboardRect } from '../whiteboard-geometry.js';
import { createPartialLassoIndex } from '../lasso-partial-index.js';

type Target = { id: string; rect: WhiteboardRect };
const point = (x: number, y: number): WhiteboardPoint => ({ x, y });
const scenarios: WhiteboardPoint[][] = [
  [point(0,0),point(10,0),point(10,10),point(0,10),point(0,0)],
  [point(-5,5),point(15,5),point(5,-5),point(5,15),point(-5,5)],
  [point(0,0),point(10,0),point(0,0),point(10,0),point(10,10),point(0,10)],
  [point(0,0),point(10,0),point(10,10),point(5,5),point(0,10)],
  [point(0,0),point(0,0),point(10,0),point(0,0),point(0,10)],
  [point(-1e308,0),point(1e308,0),point(1e308,1e308),point(-1e308,1e308)],
];
const targets: Target[] = [
  { id:'inner', rect:{ x:1,y:1,width:2,height:2 } },
  { id:'centre', rect:{ x:4,y:4,width:2,height:2 } },
  { id:'point', rect:{ x:0,y:0,width:0,height:0 } },
  { id:'outside', rect:{ x:11,y:11,width:1,height:1 } },
  { id:'flat', rect:{ x:-2,y:0,width:4,height:0 } },
];
function compare(points: readonly WhiteboardPoint[], inputs = targets) {
  const index = createPartialLassoIndex(inputs); const selected = new Set<string>(); const prefix: WhiteboardPoint[] = [];
  for (const p of points) {
    prefix.push(p); const delta = index.append(p);
    for (const id of delta.removed) selected.delete(id);
    for (const id of delta.added) selected.add(id);
    expect([...selected].sort()).toEqual(inputs.filter(t => whiteboardLassoHitsRect(prefix, t.rect, 'partial')).map(t => t.id).sort());
    expect(index.getSelectedIds()).toEqual(inputs.filter(t => whiteboardLassoHitsRect(prefix, t.rect, 'partial')).map(t => t.id));
  }
}
describe('incremental partial lasso index', () => {
  it('matches each prefix for concavity, self-intersection, retrace, degeneracy and extreme coordinates', () => { for (const points of scenarios) compare(points); });
  it('matches bounded deterministic varied polygons and rectangle shapes', () => {
    let seed = 0x12345678; const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed % 21) - 10; };
    for (let trial = 0; trial < 40; trial++) {
      const input = Array.from({length: 8}, (_, i) => ({id:String(i), rect:{x:next(), y:next(), width:Math.abs(next()), height:Math.abs(next())}}));
      compare(Array.from({length: 12}, () => point(next(), next())), input);
    }
  });
  it('matches difficult finite floating point prefixes and degenerate bounds', () => {
    const tiny = Number.MIN_VALUE; const huge = Number.MAX_VALUE;
    const cases = [
      [point(0, tiny),point(tiny, 0),point(2*tiny, 2*tiny),point(0,0),point(tiny,tiny)],
      [point(-huge,0),point(huge,tiny),point(0,-huge),point(0,huge),point(-huge,0)],
      [point(-0,-0),point(huge,huge),point(-huge,huge),point(0,-huge)],
    ];
    const inputs = [
      {id:'tiny',rect:{x:0,y:0,width:tiny,height:tiny}},
      {id:'zero',rect:{x:tiny,y:-tiny,width:0,height:0}},
      {id:'large',rect:{x:0,y:0,width:huge,height:huge}},
      {id:'line',rect:{x:-huge,y:0,width:huge,height:0}},
    ];
    for (const points of cases) compare(points, inputs);
  });
  it('reports removals when a closing edge changes and isolates target/point input changes', () => {
    const rect={x:1,y:1,width:1,height:1}; const targets=[{id:'a',rect}]; const index=createPartialLassoIndex(targets);
    const a=point(0,0); index.append(a); a.x=100; rect.x=100;
    index.append(point(4,0)); index.append(point(0,4)); expect(index.getSelectedIds()).toEqual(['a']);
    index.append(point(-5,-5)); expect(index.getSelectedIds()).toEqual(whiteboardLassoHitsRect([point(0,0),point(4,0),point(0,4),point(-5,-5)],{x:1,y:1,width:1,height:1}) ? ['a'] : []);
  });
  it('rejects invalid geometry and does not change accumulated membership after invalid point', () => {
    expect(() => createPartialLassoIndex([{id:'a',rect:{x:0,y:0,width:-1,height:1}}])).toThrow(TypeError);
    expect(() => createPartialLassoIndex([{id:'a',rect:{x:0,y:0,width:1,height:1}},{id:'a',rect:{x:2,y:2,width:1,height:1}}])).toThrow();
    const index=createPartialLassoIndex(targets); index.append(point(0,0)); const before=index.getSelectedIds();
    expect(() => index.append(point(Infinity,0))).toThrow(TypeError); expect(index.getSelectedIds()).toEqual(before);
  });
});
