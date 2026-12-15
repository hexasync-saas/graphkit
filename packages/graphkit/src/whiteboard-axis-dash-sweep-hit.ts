import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactSegmentsWithinDistance, type ExactPoint } from './whiteboard-axis-butt-hit.js';

const floorDiv = (a: bigint,b: bigint) => { const q=a/b,r=a%b;return r<0n?q-1n:q; };
const ceilDiv = (a: bigint,b: bigint) => -floorDiv(-a,b);
const min = (a: bigint,b: bigint) => a<b?a:b;
const max = (a: bigint,b: bigint) => a>b?a:b;

/** Exact capsule against one axis-aligned two-value butt-capped dashed stroke. */
export function whiteboardEraserHitsAxisDashedStroke(from: Readonly<WhiteboardPoint>,to: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius: number,strokeRadius: number,dashLength: number,gapLength: number,dashOffset: number): boolean {
  const segment=geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L' || (geometry.start.x!==segment.to.x && geometry.start.y!==segment.to.y)) throw new TypeError('Dashed stroke requires one axis-aligned line.');
  if (![from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset].every(Number.isFinite) || radius<0 || strokeRadius<0 || dashLength<0 || gapLength<0 || dashLength+gapLength===0) throw new TypeError('Invalid dashed stroke geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,o]=dyadicIntegers([from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  const horizontal=ay===by,delta=horizontal?bx-ax:by-ay,length=delta<0n?-delta:delta;
  if (length===0n || h===0n || d===0n) return false;
  const forward=(value:bigint)=>delta<0n?-value:value;
  const u0=forward(horizontal?fx-ax:fy-ay),u1=forward(horizontal?tx-ax:ty-ay);
  const v0=horizontal?fy-ay:fx-ax,v1=horizontal?ty-ay:tx-ax;
  return exactDashedStrokeSweep(u0,v0,u1,v1,length,r,h,d,g,o);
}

/** All values use the same positive integer scale. */
export function exactDashedStrokeSweep(u0:bigint,v0:bigint,u1:bigint,v1:bigint,length:bigint,r:bigint,h:bigint,d:bigint,g:bigint,o:bigint,includeDots=false,capExtend=0n): boolean {
  if (length===0n || (d===0n && !includeDots)) return false;
  const du=u1-u0,dv=v1-v0;
  // The distance from the eraser segment to a vertical section of the stroke
  // band is convex in the section's coordinate. Its minimum is attained at
  // the projection of the segment's closest point(s) to the band.
  let numerator: bigint,denominator=1n;
  if (dv===0n) numerator=min(u0,u1);
  else if (min(v0,v1)>h) numerator=v0<v1?u0:u1;
  else if (max(v0,v1)<-h) numerator=v0>v1?u0:u1;
  else {
    denominator=dv<0n?-dv:dv;
    let t0=dv>0n?-h-v0:v0-h, t1=dv>0n?h-v0:v0+h;
    t0=max(0n,t0);t1=min(denominator,t1);
    numerator=u0*denominator+du*(du>=0n?t0:t1);
  }
  numerator=max(0n,min(length*denominator,numerator));
  const period=d+g,phase=-o,first=d===0n?ceilDiv(-phase,period):floorDiv(-phase-d,period)+1n,last=ceilDiv(length-phase,period)-1n;
  if (first>last) return false;
  const clamp=(value:bigint)=>min(last,max(first,value));const nearest=floorDiv(numerator-phase*denominator,period*denominator);
  const a: ExactPoint=[u0,v0],b: ExactPoint=[u1,v1];
  for (const k of [clamp(nearest),clamp(nearest+1n)]) {
    const lo=max(0n,phase+k*period)-capExtend,hi=min(length,phase+k*period+d)+capExtend;
    const inside=(p:ExactPoint)=>p[0]>=lo&&p[0]<=hi&&p[1]>=-h&&p[1]<=h;
    if (inside(a)||inside(b)) return true;
    const corners: ExactPoint[]=[[lo,-h],[hi,-h],[hi,h],[lo,h]];
    if (corners.some((point,index)=>exactSegmentsWithinDistance(a,b,point,corners[(index+1)%4]!,r))) return true;
  }
  return false;
}
