import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactDashedStrokeSweep } from './whiteboard-axis-dash-sweep-hit.js';
import { exactSegmentsWithinDistance } from './whiteboard-axis-butt-hit.js';
/** Ideal square-capped two-value dashed stroke on one axis-aligned line. */
export function whiteboardEraserHitsAxisSquareDashedStroke(from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,geometry:Readonly<RouteGeometry>,radius:number,strokeRadius:number,dashLength:number,gapLength:number,dashOffset:number):boolean {
 const segment=geometry.segments[0];
 if(geometry.segments.length!==1||!segment||segment.type!=='L'||(geometry.start.x!==segment.to.x&&geometry.start.y!==segment.to.y))throw new TypeError('Square dashed stroke requires one axis-aligned line.');
 const values=[from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset];
 if(!values.every(Number.isFinite)||radius<0||strokeRadius<0||dashLength<0||gapLength<0||dashLength+gapLength===0)throw new TypeError('Invalid square dashed stroke geometry.');
 const [fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,o]=dyadicIntegers(values) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
 if(!h)return false;
 const horizontal=ay===by,delta=horizontal?bx-ax:by-ay,length=delta<0n?-delta:delta,forward=(x:bigint)=>delta<0n?-x:x;
 const u0=forward(horizontal?fx-ax:fy-ay),u1=forward(horizontal?tx-ax:ty-ay),v0=horizontal?fy-ay:fx-ax,v1=horizontal?ty-ay:tx-ax;
 if(!length){
  const period=d+g,phase=((o%period)+period)%period;if(!(d===0n?phase===0n:phase<d))return false;
  const a:[bigint,bigint]=[u0,v0],b:[bigint,bigint]=[u1,v1],corners:[bigint,bigint][]=[[-h,-h],[h,-h],[h,h],[-h,h]];
  const inside=(p:readonly [bigint,bigint])=>p[0]>=-h&&p[0]<=h&&p[1]>=-h&&p[1]<=h;
  return inside(a)||inside(b)||corners.some((point,index)=>exactSegmentsWithinDistance(a,b,point,corners[(index+1)%4]!,r));
 }
 return exactDashedStrokeSweep(u0,v0,u1,v1,length,r,h,d,g,o,true,h);
}
