import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactPointCross, exactPointSub, exactSegmentsWithinDistance, type ExactPoint } from './whiteboard-axis-butt-hit.js';

/** Fill of the built-in end marker with axis-aligned, nonzero L-segment tangent.
 * Fixed SVG inputs: viewBox 0 0 10 10, ref 9 5, size 7, strokeWidth units,
 * auto orientation, filled triangle M0 0 L10 5 L0 10 Z. The marker outline,
 * custom paint, other marker shapes, and clipping beyond its own viewport are
 * the caller's responsibility. Inputs are finite doubles interpreted exactly.
 */
export function whiteboardEraserHitsAxisDefaultMarkerFill(from: Readonly<WhiteboardPoint>,to: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius: number,edgeStrokeWidth: number): boolean {
  const segment=geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L' || (geometry.start.x!==segment.to.x && geometry.start.y!==segment.to.y) || (geometry.start.x===segment.to.x && geometry.start.y===segment.to.y)) throw new TypeError('Axis default marker requires one nonzero axis-aligned line.');
  if (![from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,edgeStrokeWidth].every(Number.isFinite) || radius<0 || edgeStrokeWidth<0) throw new TypeError('Invalid axis default marker geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,width]=dyadicIntegers([from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,edgeStrokeWidth]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  if (width===0n) return false;
  const dx=bx>ax?1n:bx<ax?-1n:0n,dy=by>ay?1n:by<ay?-1n:0n;
  const vertex = (x: bigint,y: bigint): ExactPoint => [10n*bx+7n*width*(dx*x-dy*y),10n*by+7n*width*(dy*x+dx*y)];
  const polygon: ExactPoint[]=[vertex(-9n,-5n),vertex(1n,0n),vertex(-9n,5n)];
  const a: ExactPoint=[10n*fx,10n*fy], b: ExactPoint=[10n*tx,10n*ty]; const scaledRadius=10n*r;
  const inside = (p: ExactPoint) => {
    let positive=false,negative=false;
    for (let i=0;i<3;i++) { const value=exactPointCross(exactPointSub(polygon[(i+1)%3]!,polygon[i]!),exactPointSub(p,polygon[i]!)); positive ||= value>0n;negative ||= value<0n; }
    return !(positive && negative);
  };
  return inside(a)||inside(b)||polygon.some((point,index)=>exactSegmentsWithinDistance(a,b,point,polygon[(index+1)%3]!,scaledRadius));
}
