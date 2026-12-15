import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';

export type ExactPoint = readonly [bigint,bigint];
type Point = ExactPoint;
export const exactPointSub = (a: Point,b: Point): Point => [a[0]-b[0],a[1]-b[1]];
const dot = (a: Point,b: Point) => a[0]*b[0]+a[1]*b[1];
export const exactPointCross = (a: Point,b: Point) => a[0]*b[1]-a[1]*b[0];
const min = (a: bigint,b: bigint) => a<b?a:b;
const max = (a: bigint,b: bigint) => a>b?a:b;
function pointNearSegment(point: Point, a: Point, b: Point, r: bigint): boolean {
  const direction=exactPointSub(b,a), offset=exactPointSub(point,a), length=dot(direction,direction), projection=dot(offset,direction), rr=r*r;
  if (length===0n || projection<=0n) return dot(offset,offset)<=rr;
  if (projection>=length) { const end=exactPointSub(point,b); return dot(end,end)<=rr; }
  const area=exactPointCross(direction,offset); return area*area<=rr*length;
}
function segmentsIntersect(a: Point,b: Point,c: Point,d: Point): boolean {
  const u=exactPointSub(b,a),v=exactPointSub(d,c),w=exactPointSub(c,a),den=exactPointCross(u,v);
  if (den===0n) return exactPointCross(w,u)===0n && (pointNearSegment(a,c,d,0n)||pointNearSegment(b,c,d,0n)||pointNearSegment(c,a,b,0n)||pointNearSegment(d,a,b,0n));
  const t=exactPointCross(w,v),q=exactPointCross(w,u);
  return den>0n ? t>=0n && t<=den && q>=0n && q<=den : t<=0n && t>=den && q<=0n && q>=den;
}
export function exactSegmentsWithinDistance(a: Point,b: Point,c: Point,d: Point,r: bigint): boolean {
  return segmentsIntersect(a,b,c,d) || pointNearSegment(a,c,d,r) || pointNearSegment(b,c,d,r) || pointNearSegment(c,a,b,r) || pointNearSegment(d,a,b,r);
}
/** Exact eraser capsule against a single axis-aligned, butt-capped solid stroke rectangle. */
export function whiteboardEraserHitsAxisButtStroke(from: Readonly<WhiteboardPoint>,to: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius: number,strokeRadius: number): boolean {
  const segment = geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L' || (geometry.start.x!==segment.to.x && geometry.start.y!==segment.to.y)) throw new TypeError('Axis butt stroke requires one axis-aligned line.');
  if (![from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius].every(Number.isFinite) || radius<0 || strokeRadius<0) throw new TypeError('Invalid axis butt stroke geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,s] = dyadicIntegers([from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  // A zero-length butt-capped path paints nothing.
  if ((ax===bx && ay===by) || s===0n) return false;
  const x0=min(ax,bx)-(ax===bx?s:0n), x1=max(ax,bx)+(ax===bx?s:0n);
  const y0=min(ay,by)-(ay===by?s:0n), y1=max(ay,by)+(ay===by?s:0n);
  const a: Point=[fx,fy],b: Point=[tx,ty];
  const inside = (p: Point) => p[0]>=x0 && p[0]<=x1 && p[1]>=y0 && p[1]<=y1;
  if (inside(a)||inside(b)) return true;
  const corners: Point[]=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  return corners.some((point,index)=>exactSegmentsWithinDistance(a,b,point,corners[(index+1)%4]!,r));
}
