import { approximateWorkflowEdgeStroke } from '../../../packages/graphkit/test/prototypes/control-adaptive-edge-outline.js';
import type { RouteGeometry } from '../../../packages/graphkit/src/routing/index.js';
const ns='http://www.w3.org/2000/svg';
const cases:{name:string;d:string;geometry:RouteGeometry}[]=[
  {name:'quadratic',d:'M10 30 Q50 -30 90 30',geometry:{start:{x:10,y:30},segments:[{type:'Q',control:{x:50,y:-30},to:{x:90,y:30}}]}},
  {name:'loop',d:'M0 0 C100 -100 -100 -100 0 0',geometry:{start:{x:0,y:0},segments:[{type:'C',control1:{x:100,y:-100},control2:{x:-100,y:-100},to:{x:0,y:0}}]}},
];
const results:{name:string;scale:number;pieces:number;bound:number;innerMiss:number;outerExcess:number;boundaryMismatch:number}[]=[];
for (const test of cases) for(const scale of [.5,1,4]) {
  const output=approximateWorkflowEdgeStroke({id:test.name,zIndex:2,geometry:test.geometry,strokeWidth:16,screenScale:scale,toleranceScreen:.5});
  if(output.status!=='approximate') throw new Error(output.occluder.unresolvedReason);
  const svg=document.createElementNS(ns,'svg');document.body.append(svg);
  const makePath=(width:number)=>{const path=document.createElementNS(ns,'path');path.setAttribute('d',test.d);path.setAttribute('fill','none');path.setAttribute('stroke','black');path.setAttribute('stroke-width',String(width));svg.append(path);return path;};
  const error=output.maxDeviationScreen/scale,inner=makePath(Math.max(.01,16-2*error)),outer=makePath(16+2*error);
  const polygons=output.occluders.map(item=>{const path=document.createElementNS(ns,'path');path.setAttribute('d',item.polygon.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(' ')+' Z');svg.append(path);return path;});
  let innerMiss=0,outerExcess=0;
  for(let x=-36;x<=100;x+=4)for(let y=-90;y<=38;y+=4) {
    const point=new DOMPoint(x,y), p0=test.geometry.start, p1=test.geometry.segments[0]!.to;
    if(Math.hypot(x-p0.x,y-p0.y)<10 || Math.hypot(x-p1.x,y-p1.y)<10) continue;
    const inside=polygons.some(poly=>poly.isPointInFill(point));if(inner.isPointInStroke(point)&&!inside)innerMiss++;if(inside&&!outer.isPointInStroke(point))outerExcess++;
  }
  let boundaryMismatch=0;
  if(test.name==='quadratic' && scale===1) { const native=makePath(16); for(const x of [20,30,40,50,60,70,80]) { let previous=false; for(let y=-20;y<=60;y++) {const current=native.isPointInStroke(new DOMPoint(x,y));if(current!==previous) {let low=y-1,high=y;for(let k=0;k<20;k++){const mid=(low+high)/2;if(native.isPointInStroke(new DOMPoint(x,mid))===previous)low=mid;else high=mid;}for(let k=-5;k<=5;k++){const point=new DOMPoint(x,(low+high)/2+k*.01);if(native.isPointInStroke(point)!==polygons.some(poly=>poly.isPointInFill(point)))boundaryMismatch++;}} previous=current;} } }
  results.push({name:test.name,scale,pieces:polygons.length,bound:output.maxDeviationScreen,innerMiss,outerExcess,boundaryMismatch});svg.remove();
}
Object.assign(window,{adaptiveEdgeProbe:results});
