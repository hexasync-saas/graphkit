import { describe, expect, it } from 'vitest';
import { lassoCross, lassoOnSegment, type WhiteboardPoint } from '../whiteboard-geometry.js';
import { createLassoPointIndex } from '../lasso-point-index.js';

/** Independent ordered source oracle, evaluated against all segments. */
function sourceInside(p: WhiteboardPoint, polygon: readonly WhiteboardPoint[]): boolean {
  if (polygon.length === 1) return p.x === polygon[0]!.x && p.y === polygon[0]!.y;
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j]!,b=polygon[i]!;
    if(lassoOnSegment(a,b,p))return true;
    if((a.y>p.y)!==(b.y>p.y) && (b.y>a.y?lassoCross(a,b,p)>0:lassoCross(a,b,p)<0))inside=!inside;
  }
  return inside;
}
const p=(x:number,y:number):WhiteboardPoint=>({x,y});
function compare(polygon:WhiteboardPoint[],points:WhiteboardPoint[]){const index=createLassoPointIndex(polygon);for(const point of points)expect(index.contains(point)).toBe(sourceInside(point,polygon));}
describe('lasso point interval index',()=>{
  it('matches the source on concave, crossing, retraced and degenerate polygons',()=>{
    const paths=[
      [],[p(1,2)],[p(0,0),p(8,0)],[p(0,0),p(8,0),p(8,8),p(4,4),p(0,8)],
      [p(0,0),p(8,8),p(0,8),p(8,0)],[p(0,0),p(8,0),p(0,0),p(8,0),p(8,8),p(0,8)],
    ];
    const points=[p(0,0),p(4,4),p(8,0),p(2,1),p(100,-50),p(NaN,0),p(0,Infinity)];
    for(const path of paths)compare(path,points);
  });
  it('matches bounded deterministic varied polygons and source vertices',()=>{
    let seed=123456;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%31-15;};
    for(let j=0;j<40;j++){const polygon=Array.from({length:1+j%12},()=>p(next(),next()));const points=Array.from({length:16},(_v,i)=>i%3===0?polygon[i%polygon.length]!:p(next(),next()));compare(polygon,points);}
  });
  it('matches boundary, subnormal and extreme finite coordinates',()=>{
    const tiny=Number.MIN_VALUE, huge=Number.MAX_VALUE;
    const polygons=[[p(-huge,-huge),p(huge,tiny),p(0,huge)],[p(0,tiny),p(tiny,0),p(2*tiny,2*tiny),p(0,0)],[p(-0,-0),p(huge,huge),p(-huge,huge),p(0,-huge)]];
    for(const polygon of polygons)compare(polygon,[...polygon,p(0,0),p(tiny,-tiny),p(1,1),p(-1,-1)]);
  });
  it('captures immutable point values and rejects nonfinite polygon input',()=>{
    const polygon=[p(0,0),p(4,0),p(4,4),p(0,4)], index=createLassoPointIndex(polygon);
    expect(index.contains(p(1,1))).toBe(true);polygon[1]!.x=0;polygon[2]!.x=0;expect(index.contains(p(1,1))).toBe(true);
    expect(()=>createLassoPointIndex([p(0,0),p(NaN,1)])).toThrow(TypeError);
  });
});

it('matches fresh source and side membership after every incremental prefix and invalid append', async () => {
  const { createIncrementalLassoPointIndex } = await import('../lasso-point-index.js');
  const { createIndexedLassoSideMembership, lassoSideMembership } = await import('../lasso-side-membership.js');
  const tiny=Number.MIN_VALUE, huge=Number.MAX_VALUE;
  const paths=[[],[p(1,2),p(1,2),p(8,0),p(0,0),p(8,0),p(8,8),p(0,8)],[p(-huge,-huge),p(huge,tiny),p(0,huge),p(0,tiny),p(-huge,-huge)],[p(-0,-0),p(tiny,0),p(0,tiny),p(-0,-0)]];
  for(const path of paths){
    const index=createIncrementalLassoPointIndex(), prefix:WhiteboardPoint[]=[];
    for(const point of path){
      index.append(point);prefix.push({...point});
      const segments=prefix.map((a,i)=>[a,prefix[(i+1)%prefix.length]!] as const);
      for(const query of [p(0,0),p(1,1),p(-1,-1),point,p(NaN,0),p(0,Infinity)]) expect(index.contains(query)).toBe(sourceInside(query,prefix));
      const batch=createIndexedLassoSideMembership(index);
      for(const points of [[p(-1,0),p(0,0),p(1,0)],[p(0,-1),p(0,0),p(0,1)],[p(NaN,0),p(0,Infinity)]]) for(const horizontal of [true,false]) expect(batch(points,segments,horizontal)).toEqual(lassoSideMembership(points,segments,horizontal));
    }
    expect(()=>index.append(p(Infinity,0))).toThrow(TypeError);
    expect(index.contains(p(0,0))).toBe(sourceInside(p(0,0),prefix));
  }
});
