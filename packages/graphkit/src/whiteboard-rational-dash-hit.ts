import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactDashedStrokeSweep } from './whiteboard-axis-dash-sweep-hit.js';

function integerSqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x=1n << BigInt(Math.ceil(n.toString(2).length/2));
  for (;;) { const next=(x+n/x)>>1n; if (next>=x) return x; x=next; }
}

/** Exact ideal butt-dash geometry for a line with dyadic length; undefined if its length is irrational. */
export function whiteboardEraserHitsRationalDashedStroke(from: Readonly<WhiteboardPoint>,to: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius:number,strokeRadius:number,dashLength:number,gapLength:number,dashOffset:number,roundCap=false,squareCap=false): boolean | undefined {
  const segment=geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L') throw new TypeError('Dashed stroke requires one line.');
  const values=[from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset];
  if (!values.every(Number.isFinite) || radius<0 || strokeRadius<0 || dashLength<0 || gapLength<0 || dashLength+gapLength===0) throw new TypeError('Invalid dashed stroke geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,o]=dyadicIntegers(values) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  const dx=bx-ax,dy=by-ay,squared=dx*dx+dy*dy,norm=integerSqrt(squared);
  if (norm*norm!==squared) return undefined;
  if (norm===0n || h===0n) return false;
  const transform=(x:bigint,y:bigint): [bigint,bigint] => { const px=x-ax,py=y-ay;return [px*dx+py*dy,py*dx-px*dy]; };
  const [u0,v0]=transform(fx,fy),[u1,v1]=transform(tx,ty);
  return exactDashedStrokeSweep(u0,v0,u1,v1,squared,(roundCap?r+h:r)*norm,(roundCap?0n:h)*norm,d*norm,g*norm,o*norm,roundCap||squareCap,squareCap?h*norm:0n);
}
