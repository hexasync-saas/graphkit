import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';

// Exact elements a + b√5. All operations below preserve this integer ring.
type Q = readonly [bigint,bigint];
type Point = readonly [Q,Q];
const add = (a: Q,b: Q): Q => [a[0]+b[0],a[1]+b[1]];
const sub = (a: Q,b: Q): Q => [a[0]-b[0],a[1]-b[1]];
const mul = (a: Q,b: Q): Q => [a[0]*b[0]+5n*a[1]*b[1],a[0]*b[1]+a[1]*b[0]];
const pointSub = (a: Point,b: Point): Point => [sub(a[0],b[0]),sub(a[1],b[1])];
const dot = (a: Point,b: Point): Q => add(mul(a[0],b[0]),mul(a[1],b[1]));
const cross = (a: Point,b: Point): Q => sub(mul(a[0],b[1]),mul(a[1],b[0]));
function sign(value: Q): -1 | 0 | 1 {
  const [a,b]=value;
  if (b===0n) return a>0n?1:a<0n?-1:0;
  if (a===0n) return b>0n?1:-1;
  if ((a>0n)===(b>0n)) return a>0n?1:-1;
  const difference=a*a-5n*b*b;
  return (difference>0n ? (a>0n?1:-1) : (a>0n?-1:1));
}
function pointNear(point: Point,a: Point,b: Point,r: Q): boolean {
  const direction=pointSub(b,a),offset=pointSub(point,a),length=dot(direction,direction),projection=dot(offset,direction),rr=mul(r,r);
  if (sign(length)===0 || sign(projection)<=0) return sign(sub(dot(offset,offset),rr))<=0;
  if (sign(sub(projection,length))>=0) { const end=pointSub(point,b);return sign(sub(dot(end,end),rr))<=0; }
  const area=cross(direction,offset);return sign(sub(mul(area,area),mul(rr,length)))<=0;
}
function intersects(a: Point,b: Point,c: Point,d: Point): boolean {
  const u=pointSub(b,a),v=pointSub(d,c),w=pointSub(c,a),den=cross(u,v),direction=sign(den);
  if (!direction) return sign(cross(w,u))===0 && (pointNear(a,c,d,[0n,0n])||pointNear(b,c,d,[0n,0n])||pointNear(c,a,b,[0n,0n])||pointNear(d,a,b,[0n,0n]));
  const t=cross(w,v),s=cross(w,u);
  return direction>0 ? sign(t)>=0&&sign(sub(t,den))<=0&&sign(s)>=0&&sign(sub(s,den))<=0 : sign(t)<=0&&sign(sub(t,den))>=0&&sign(s)<=0&&sign(sub(s,den))>=0;
}
function nearSegments(a: Point,b: Point,c: Point,d: Point,r: Q): boolean {
  return intersects(a,b,c,d)||pointNear(a,c,d,r)||pointNear(b,c,d,r)||pointNear(c,a,b,r)||pointNear(d,a,b,r);
}
/** Exact fill + 1-unit miter outline of the axis-aligned default end marker,
 * clipped to its 10×10 viewBox. See worker contract for required SVG style. */
export function whiteboardEraserHitsAxisDefaultMarkerOutline(from: Readonly<WhiteboardPoint>,to: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius: number,edgeStrokeWidth: number): boolean {
  const segment=geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L' || (geometry.start.x!==segment.to.x && geometry.start.y!==segment.to.y) || (geometry.start.x===segment.to.x && geometry.start.y===segment.to.y)) throw new TypeError('Axis default marker requires one nonzero axis-aligned line.');
  if (![from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,edgeStrokeWidth].every(Number.isFinite) || radius<0 || edgeStrokeWidth<0) throw new TypeError('Invalid axis default marker geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,width]=dyadicIntegers([from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,edgeStrokeWidth]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  if (width===0n) return false;
  const dx=bx>ax?1n:bx<ax?-1n:0n,dy=by>ay?1n:by<ay?-1n:0n,den=7n*width;
  const local = (x: bigint,y: bigint): Point => {
    const ux=x-bx,uy=y-by;
    return [[36n*den+40n*(dx*ux+dy*uy),0n],[20n*den+40n*(-dy*ux+dx*uy),0n]];
  };
  // After multiplying marker-local coordinates by 4*den, the √5/4
  // miter offsets and viewport clipping have these six exact vertices.
  const polygon: Point[]=[[[0n,0n],[0n,0n]],[[0n,2n*den],[0n,0n]],[[40n*den,0n],[20n*den,-den]],[[40n*den,0n],[20n*den,den]],[[0n,2n*den],[40n*den,0n]],[[0n,0n],[40n*den,0n]]];
  const a=local(fx,fy),b=local(tx,ty),scaledRadius: Q=[40n*r,0n];
  const inside = (p: Point) => polygon.every((v,i)=>sign(cross(pointSub(polygon[(i+1)%polygon.length]!,v),pointSub(p,v)))>=0);
  return inside(a)||inside(b)||polygon.some((point,index)=>nearSegments(a,b,point,polygon[(index+1)%polygon.length]!,scaledRadius));
}
