import { describe, expect, it } from 'vitest';
import { lassoCross, lassoOnSegment, type WhiteboardPoint } from '../whiteboard-geometry.js';
import { createIndexedLassoSideMembership, lassoSideMembership } from '../lasso-side-membership.js';
import { createLassoPointIndex } from '../lasso-point-index.js';

type Segment = readonly [WhiteboardPoint,WhiteboardPoint];
const p=(x:number,y:number):WhiteboardPoint=>({x,y});
function source(point:WhiteboardPoint,segments:readonly Segment[]):boolean {
  let inside=false;
  for(const [a,b] of segments){if(lassoOnSegment(a,b,point))return true;if((a.y>point.y)!==(b.y>point.y)&&(b.y>a.y?lassoCross(a,b,point)>0:lassoCross(a,b,point)<0))inside=!inside;}
  return inside;
}
function compare(points:WhiteboardPoint[],segments:Segment[],horizontal:boolean){
  const before=points.map(p=>({...p}));
  expect(lassoSideMembership(points,segments,horizontal)).toEqual(points.map(point=>source(point,segments)));
  expect(points).toEqual(before);
}
describe('batch full lasso midpoint membership',()=>{
  it('matches source crossings and boundary at horizontal and vertical points in both orders',()=>{
    const seg:Segment[]=[
      [p(-3,-2),p(8,7)],[p(8,7),p(-3,-2)],[p(0,0),p(10,0)],
      [p(4,-4),p(4,8)],[p(1,1),p(1,1)],[p(2,-5),p(-7,3)],
    ];
    const vals=[-20,-7,-3,-1,0,1,2,3,4,5,7,8,10,20];
    for(const y of [-4,-2,0,1,4,7,8]){const q=vals.map(x=>p(x,y));compare(q,seg,true);compare([...q].reverse(),seg,true);}
    for(const x of [-7,-3,0,1,2,4,8,10]){const q=vals.map(y=>p(x,y));compare(q,seg,false);compare([...q].reverse(),seg,false);}
  });
  it('falls back to the source predicate on overflow instead of assuming monotonic crossing',()=>{
    const a=p(8.988465674311596e307,-Number.MAX_VALUE),b=p(-1.4381545078898526e308,Number.MAX_VALUE),y=1.7976931348623155e308;
    const q=[p(-1.438154507889853e308,y),p(-1.4381545078898528e308,y)];
    expect(lassoCross(a,b,q[0]!)).toBe(0);expect(lassoCross(a,b,q[1]!)).toBeGreaterThan(0);
    expect(lassoSideMembership(q,[[a,b]],true)).toEqual([false,true]);compare(q,[[a,b]],true);
  });
  it('matches source for finite extremes, subnormal values and identical/retraced segments',()=>{
    const tiny=Number.MIN_VALUE,huge=Number.MAX_VALUE;
    const seg:Segment[]=[[p(-huge,-huge),p(huge,tiny)],[p(0,tiny),p(tiny,0)],[p(tiny,0),p(0,tiny)],[p(-0,0),p(0,-0)]];
    const v=[-huge,-1,-tiny,-0,0,tiny,1,huge];
    for(const y of [-tiny,0,tiny])compare(v.map(x=>p(x,y)),seg,true);
    for(const x of [-tiny,0,tiny])compare(v.map(y=>p(x,y)),seg,false);
  });
  it('matches a bounded deterministic set of varied multi-segment queries',()=>{
    let seed=0x5eeda;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%31-15;};
    for(let trial=0;trial<80;trial++){
      const polygon=Array.from({length:1+trial%12},()=>p(next(),next()));
      const segments:Segment[]=polygon.map((a,i)=>[a,polygon[(i+1)%polygon.length]!]);
      const fixed=next(),values=Array.from({length:16},()=>next()).sort((a,b)=>a-b);
      compare(values.map(x=>p(x,fixed)),segments,true);compare(values.map(y=>p(fixed,y)),segments,false);
    }
  });
  it('matches source for bounded binary64 endpoint and adjacent-ULP queries',()=>{
    let seed=20261n;const buffer=new ArrayBuffer(8), view=new DataView(buffer);
    const random=()=>{seed^=seed<<13n;seed^=seed>>7n;seed^=seed<<17n;seed&=(1n<<64n)-1n;let bits=seed;if(((bits>>52n)&2047n)===2047n)bits^=1n<<52n;view.setBigUint64(0,bits);return view.getFloat64(0);};
    const adjacent=(value:number,up:boolean)=>{if(value===0)return up?Number.MIN_VALUE:-Number.MIN_VALUE;view.setFloat64(0,value);let bits=view.getBigUint64(0);bits+=(value>0)===up?1n:-1n;view.setBigUint64(0,bits);return view.getFloat64(0);};
    for(let trial=0;trial<40;trial++){
      const a=p(random(),random()),b=p(random(),random());const centers={x:a.x/2+b.x/2,y:a.y/2+b.y/2};
      for(const horizontal of [true,false]){
        const axis=horizontal?'x':'y',other=horizontal?'y':'x';
        const coordinates=[a[axis],b[axis],centers[axis],-Number.MAX_VALUE,0,Number.MAX_VALUE,random(),random()];
        const values=coordinates.flatMap(v=>[adjacent(v,false),v,adjacent(v,true)]).filter(Number.isFinite).sort((x,y)=>x<y?-1:x>y?1:0);
        for(const fixed of [0,centers[other],a[other],b[other]])compare(values.map(value=>horizontal?p(value,fixed):p(fixed,value)),[[a,b]],horizontal);
      }
    }
  });
  it('uses the exact source predicate for non-monotone or non-axis-aligned input',()=>{
    const seg:Segment[]=[[p(0,0),p(8,8)],[p(8,8),p(8,0)],[p(8,0),p(0,0)]];
    compare([p(2,2),p(0,0),p(4,4),p(1,5)],seg,true);
    compare([p(NaN,0),p(0,Infinity)],seg,false);
  });
});


it('indexed side batches preserve full-scan source membership for gaps, contact, overflow and non-finite queries', () => {
  const min=Number.MIN_VALUE, max=Number.MAX_VALUE;
  const polygon=[p(-max,-max),p(max,0),p(2,0),p(2,10),p(-2,10),p(-2,0),p(max,0),p(0,min),p(-max,-max)];
  const segments:Segment[]=polygon.map((a,i)=>[a,polygon[(i+1)%polygon.length]!]);
  const batch=createIndexedLassoSideMembership(createLassoPointIndex(polygon));
  for(const points of [
    [p(-max,0),p(-2,0),p(-0,0),p(min,0),p(2,0),p(max,0)],
    [p(0,-max),p(0,-min),p(0,-0),p(0,min),p(0,10),p(0,max)],
    [p(3,11),p(-3,11)], [p(NaN,0),p(0,Infinity)], [],
  ]) {
    for(const horizontal of [true,false]) expect(batch(points,segments,horizontal)).toEqual(lassoSideMembership(points,segments,horizontal));
  }
});

it('skips segments with disjoint y ranges while preserving horizontal and vertical results', () => {
  const polygon=[p(-2,0),p(2,0),p(2,3),p(8,100),p(10,101),p(8,102),p(-2,3)];
  const segments:Segment[]=polygon.map((a,i)=>[a,polygon[(i+1)%polygon.length]!]);
  const index=createLassoPointIndex(polygon); let considered=0;
  const batch=createIndexedLassoSideMembership({segmentsForY(low,high){const found=index.segmentsForY(low,high);considered=found.length;return found;}});
  for(const [points,horizontal] of [[[-1,0,1].map(x=>p(x,0)),true], [[-1,0,1].map(y=>p(0,y)),false]] as const) {
    expect(batch(points,segments,horizontal)).toEqual(lassoSideMembership(points,segments,horizontal));
    expect(considered).toBeLessThan(segments.length);
  }
});
