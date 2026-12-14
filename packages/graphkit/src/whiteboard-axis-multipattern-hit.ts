import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactDashedStrokeSweep } from './whiteboard-axis-dash-sweep-hit.js';
import { exactSegmentsWithinDistance, whiteboardEraserHitsAxisButtStroke } from './whiteboard-axis-butt-hit.js';

/** Ideal axis-aligned stroke with an SVG dash pattern. */
export function whiteboardEraserHitsAxisPatternStroke(from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,geometry:Readonly<RouteGeometry>,radius:number,strokeRadius:number,pattern:readonly number[],offset:number,cap:'butt'|'round'|'square'):boolean {
 const segment=geometry.segments[0];
 if(geometry.segments.length!==1||!segment||segment.type!=='L'||(geometry.start.x!==segment.to.x&&geometry.start.y!==segment.to.y))throw new TypeError('Pattern stroke requires one axis-aligned line.');
 if(!Array.isArray(pattern)||!pattern.length||(cap!=='butt'&&cap!=='round'&&cap!=='square'))throw new TypeError('Invalid pattern stroke.');
 const values=[from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,offset,...pattern];
 if(!values.every(Number.isFinite)||radius<0||strokeRadius<0||pattern.some(x=>x<0))throw new TypeError('Invalid pattern stroke.');
 const ints=dyadicIntegers(values),[ax,ay,bx,by,sx,sy,ex,ey,r,h,o]=ints as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
 const entries=ints.slice(11),count=entries.length*(entries.length%2?2:1);let period=0n;
 for(let i=0;i<count;i++)period+=entries[i%entries.length]!;
 if(!h)return false;
 if(!period && cap!=='square')return cap==='butt'?whiteboardEraserHitsAxisButtStroke(from,to,geometry,radius,strokeRadius):exactSegmentsWithinDistance([ax,ay],[bx,by],[sx,sy],[ex,ey],r+h);
 const horizontal=sy===ey,delta=horizontal?ex-sx:ey-sy,length=delta<0n?-delta:delta,forward=(x:bigint)=>delta<0n?-x:x;
 const u0=forward(horizontal?ax-sx:ay-sy),u1=forward(horizontal?bx-sx:by-sy),v0=horizontal?ay-sy:ax-sx,v1=horizontal?by-sy:bx-sx;
 const square=(lo:bigint,hi:bigint)=>{const a:[bigint,bigint]=[u0,v0],b:[bigint,bigint]=[u1,v1],corners:[bigint,bigint][]=[[lo,-h],[hi,-h],[hi,h],[lo,h]];const inside=(p:readonly [bigint,bigint])=>p[0]>=lo&&p[0]<=hi&&p[1]>=-h&&p[1]<=h;return inside(a)||inside(b)||corners.some((point,index)=>exactSegmentsWithinDistance(a,b,point,corners[(index+1)%4]!,r));};
 if(!period)return square(-h,length+h);
 const phase=((o%period)+period)%period;let prefix=0n;
 for(let i=0;i<count;i++){
  const d=entries[i%entries.length]!;
  if(!(i%2)){
   if(!length){if(cap!=='butt'&&((d>0n&&prefix<=phase&&phase<prefix+d)||(d===0n&&phase===prefix))&&(cap==='square'?square(-h,h):exactSegmentsWithinDistance([u0,v0],[u1,v1],[0n,0n],[0n,0n],r+h)))return true;}
   else if((d>0n||cap!=='butt')&&exactDashedStrokeSweep(u0,v0,u1,v1,length,cap==='round'?r+h:r,cap==='round'?0n:h,d,period-d,o-prefix,cap!=='butt',cap==='square'?h:0n))return true;
  }
  prefix+=d;
 }
 return false;
}
