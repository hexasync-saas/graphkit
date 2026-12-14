import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';

const floorDiv = (a: bigint,b: bigint) => { const q=a/b,r=a%b;return r<0n?q-1n:q; };
const ceilDiv = (a: bigint,b: bigint) => -floorDiv(-a,b);
const min = (a: bigint,b: bigint) => a<b?a:b;
const max = (a: bigint,b: bigint) => a>b?a:b;

/** Exact point brush versus a single axis-aligned, butt-capped two-value dashed stroke. */
export function whiteboardPointHitsAxisDashedStroke(point: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius: number,strokeRadius: number,dashLength: number,gapLength: number,dashOffset: number): boolean {
  const segment=geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L' || (geometry.start.x!==segment.to.x && geometry.start.y!==segment.to.y)) throw new TypeError('Dashed stroke requires one axis-aligned line.');
  if (![point.x,point.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset].every(Number.isFinite) || radius<0 || strokeRadius<0 || dashLength<0 || gapLength<0 || dashLength+gapLength===0) throw new TypeError('Invalid dashed stroke geometry.');
  const [px,py,ax,ay,bx,by,r,h,d,g,o]=dyadicIntegers([point.x,point.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  const horizontal=ay===by, delta=horizontal?bx-ax:by-ay, length=delta<0n?-delta:delta;
  if (length===0n || h===0n || d===0n) return false;
  const along=horizontal?px-ax:py-ay, center=delta<0n?-along:along;
  const normal=horizontal?py-ay:px-ax, distance=normal<0n?-normal:normal;
  const dy=max(0n,distance-h),period=d+g,phase=-o;
  const first=floorDiv(-phase-d,period)+1n,last=ceilDiv(length-phase,period)-1n;
  if (first>last) return false;
  const clamp=(value:bigint)=>min(last,max(first,value));const nearest=floorDiv(center-phase,period);
  for (const k of [clamp(nearest),clamp(nearest+1n)]) {
    const lo=max(0n,phase+k*period),hi=min(length,phase+k*period+d);
    const dx=max(0n,max(lo-center,center-hi));
    if (dx*dx+dy*dy<=r*r) return true;
  }
  return false;
}
