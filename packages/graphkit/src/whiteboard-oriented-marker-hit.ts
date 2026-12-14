import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';

// Exact algebraic numbers a + b√5 + c√D + d√(5D).
type Q = readonly [bigint,bigint,bigint,bigint];
type Point = readonly [Q,Q];

/** Ideal default end-marker fill or clipped outline, using SVG terminal direction. */
function markerHit(from: Readonly<WhiteboardPoint>,to: Readonly<WhiteboardPoint>,geometry: Readonly<RouteGeometry>,radius: number,edgeStrokeWidth: number,outline: boolean, explicit?: boolean, markerSize = 7, markerUnits: 'strokeWidth' | 'userSpaceOnUse' = 'strokeWidth', direction?: 0 | 90 | 180 | 270): boolean {
  if (!from || !to || !geometry || !geometry.start || !Array.isArray(geometry.segments) || ![from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,radius,edgeStrokeWidth].every(Number.isFinite) || radius<0 || edgeStrokeWidth<0) throw new TypeError('Invalid oriented default marker geometry.');
  const valid = (point: Readonly<WhiteboardPoint>) => point && Number.isFinite(point.x) && Number.isFinite(point.y);
  for (const segment of geometry.segments) if (!segment || !valid(segment.to) || (segment.type !== 'L' && segment.type !== 'Q' && segment.type !== 'C') || (segment.type === 'Q' && !valid(segment.control)) || (segment.type === 'C' && (!valid(segment.control1) || !valid(segment.control2)))) throw new TypeError('Invalid oriented default marker segment.');
  const endpoint = geometry.segments[geometry.segments.length-1]?.to ?? geometry.start;
  let previous: WhiteboardPoint | undefined;
  for (let i=geometry.segments.length-1;i>=0 && !previous;i--) {
    const segment=geometry.segments[i]!, start=i===0?geometry.start:geometry.segments[i-1]!.to;
    const candidates=segment.type==='C'?[segment.control2,segment.control1,start]:segment.type==='Q'?[segment.control,start]:[start];
    previous=candidates.find(point => point.x!==segment.to.x || point.y!==segment.to.y);
  }
  const anchor = previous ?? endpoint;
  if (explicit !== undefined && ((direction !== undefined && ![0,90,180,270].includes(direction)) || !Number.isFinite(markerSize) || markerSize < 0 || (markerUnits !== 'strokeWidth' && markerUnits !== 'userSpaceOnUse'))) throw new TypeError('Invalid explicit marker geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,width,marker,unit]=dyadicIntegers([from.x,from.y,to.x,to.y,anchor.x,anchor.y,endpoint.x,endpoint.y,radius,edgeStrokeWidth,...(explicit === undefined ? [] : [markerSize,1])]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  if (explicit === undefined ? width === 0n : marker === 0n || (markerUnits === 'strokeWidth' && width === 0n)) return false;
  const dx=direction === undefined ? (previous?bx-ax:1n) : direction === 0 ? 1n : direction === 180 ? -1n : 0n;
  const dy=direction === undefined ? (previous?by-ay:0n) : direction === 90 ? 1n : direction === 270 ? -1n : 0n;
  const radical=dx*dx+dy*dy;
  // Q4 = a + b√5 + c√D + d√(5D), with nonnegative integer D.
  const add=(a:Q,b:Q):Q=>[a[0]+b[0],a[1]+b[1],a[2]+b[2],a[3]+b[3]];
  const sub=(a:Q,b:Q):Q=>[a[0]-b[0],a[1]-b[1],a[2]-b[2],a[3]-b[3]];
  const mul=(a:Q,b:Q):Q=>{const d=radical;return [a[0]*b[0]+5n*a[1]*b[1]+d*(a[2]*b[2]+5n*a[3]*b[3]),a[0]*b[1]+a[1]*b[0]+d*(a[2]*b[3]+a[3]*b[2]),a[0]*b[2]+a[2]*b[0]+5n*(a[1]*b[3]+a[3]*b[1]),a[0]*b[3]+a[3]*b[0]+a[1]*b[2]+a[2]*b[1]];};
  const pointSub=(a:Point,b:Point):Point=>[sub(a[0],b[0]),sub(a[1],b[1])];
  const dot=(a:Point,b:Point):Q=>add(mul(a[0],b[0]),mul(a[1],b[1]));
  const cross=(a:Point,b:Point):Q=>sub(mul(a[0],b[1]),mul(a[1],b[0]));
  function sign5(a:bigint,b:bigint): -1|0|1 {if(!b)return a>0n?1:a<0n?-1:0;if(!a)return b>0n?1:-1;if((a>0n)===(b>0n))return a>0n?1:-1;const diff=a*a-5n*b*b;return diff>0n?(a>0n?1:-1):(a>0n?-1:1);}
  function sign(v:Q): -1|0|1 {const [a,b,c,d]=v;const u=sign5(a,b),w=sign5(c,d);if(!u)return w;if(!w)return u;if(u===w)return u;const a2=a*a+5n*b*b-radical*(c*c+5n*d*d),b2=2n*a*b-2n*radical*c*d;const cmp=sign5(a2,b2);return cmp===0?0:cmp>0?u:w;}
  function pointNear(point: Point,a: Point,b: Point,r: Q): boolean {
    const direction=pointSub(b,a),offset=pointSub(point,a),length=dot(direction,direction),projection=dot(offset,direction),rr=mul(r,r);
    if (sign(length)===0 || sign(projection)<=0) return sign(sub(dot(offset,offset),rr))<=0;
    if (sign(sub(projection,length))>=0) { const end=pointSub(point,b);return sign(sub(dot(end,end),rr))<=0; }
    const area=cross(direction,offset);return sign(sub(mul(area,area),mul(rr,length)))<=0;
  }
  function intersects(a: Point,b: Point,c: Point,d: Point): boolean {
    const u=pointSub(b,a),v=pointSub(d,c),w=pointSub(c,a),den=cross(u,v),direction=sign(den);
    if (!direction) return sign(cross(w,u))===0 && (pointNear(a,c,d,[0n,0n,0n,0n])||pointNear(b,c,d,[0n,0n,0n,0n])||pointNear(c,a,b,[0n,0n,0n,0n])||pointNear(d,a,b,[0n,0n,0n,0n]));
    const t=cross(w,v),s=cross(w,u);
    return direction>0 ? sign(t)>=0&&sign(sub(t,den))<=0&&sign(s)>=0&&sign(sub(s,den))<=0 : sign(t)<=0&&sign(sub(t,den))>=0&&sign(s)<=0&&sign(sub(s,den))>=0;
  }
  function nearSegments(a: Point,b: Point,c: Point,d: Point,r: Q): boolean {
    return intersects(a,b,c,d)||pointNear(a,c,d,r)||pointNear(b,c,d,r)||pointNear(c,a,b,r)||pointNear(d,a,b,r);
  }

  const qp=(x:Q,y:Q):Point=>[x,y];
  if (explicit !== undefined) {
    // SVG viewBox -10 -10 20 20, uniform size, ref=(0,0), round stroke width 1.
    const factor = marker*(markerUnits === 'strokeWidth' ? width : unit);
    const vertex = (x: bigint,y: bigint): Point => qp(
      [2n*factor*(dx*x-dy*y),0n,40n*unit*bx,0n],
      [2n*factor*(dy*x+dx*y),0n,40n*unit*by,0n],
    );
    const polygon = [vertex(-5n,-4n),vertex(0n,0n),vertex(-5n,4n)];
    const a=qp([0n,0n,40n*unit*fx,0n],[0n,0n,40n*unit*fy,0n]),b=qp([0n,0n,40n*unit*tx,0n],[0n,0n,40n*unit*ty,0n]);
    const strokeRadius: Q = [0n,0n,40n*unit*r+factor,0n];
    const inside = (p: Point) => polygon.every((vertex,i)=>sign(cross(pointSub(polygon[(i+1)%polygon.length]!,vertex),pointSub(p,vertex)))>=0);
    return (explicit && (inside(a)||inside(b))) || nearSegments(a,b,polygon[0]!,polygon[1]!,strokeRadius) || nearSegments(a,b,polygon[1]!,polygon[2]!,strokeRadius) || (explicit && nearSegments(a,b,polygon[2]!,polygon[0]!,strokeRadius));
  }
  // vertices in marker coordinates times 4, ref=(36,20). Each component
  // is α+β√5; world×40√D = 40*endpoint*√D + 7*w*rotate(v−ref).
  const v=(x:readonly [bigint,bigint],y:readonly [bigint,bigint]):Point=>qp(
    [7n*width*(dx*(x[0]-36n)-dy*(y[0]-20n)),7n*width*(dx*x[1]-dy*y[1]),40n*bx,0n],
    [7n*width*(dy*(x[0]-36n)+dx*(y[0]-20n)),7n*width*(dy*x[1]+dx*y[1]),40n*by,0n],
  );
  const polygon:Point[]=outline ? [v([0n,0n],[0n,0n]),v([0n,2n],[0n,0n]),v([40n,0n],[20n,-1n]),v([40n,0n],[20n,1n]),v([0n,2n],[40n,0n]),v([0n,0n],[40n,0n])] : [v([0n,0n],[0n,0n]),v([40n,0n],[20n,0n]),v([0n,0n],[40n,0n])];
  const a=qp([0n,0n,40n*fx,0n],[0n,0n,40n*fy,0n]),b=qp([0n,0n,40n*tx,0n],[0n,0n,40n*ty,0n]),scaledRadius:Q=[0n,0n,40n*r,0n];
  const inside=(p:Point)=>polygon.every((vertex,i)=>sign(cross(pointSub(polygon[(i+1)%polygon.length]!,vertex),pointSub(p,vertex)))>=0);
  return inside(a)||inside(b)||polygon.some((point,index)=>nearSegments(a,b,point,polygon[(index+1)%polygon.length]!,scaledRadius));
}

/** Ideal default marker geometry retained for existing worker callers. */
export function whiteboardEraserHitsOrientedDefaultMarker(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, geometry: Readonly<RouteGeometry>, radius: number, edgeStrokeWidth: number, outline: boolean): boolean {
  return markerHit(from, to, geometry, radius, edgeStrokeWidth, outline);
}

/** The explicit arrow's round stroke and, for a closed arrow, its fill. */
export function whiteboardEraserHitsOrientedExplicitMarker(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, geometry: Readonly<RouteGeometry>, radius: number, edgeStrokeWidth: number, closed: boolean, markerSize = 7, markerUnits: 'strokeWidth' | 'userSpaceOnUse' = 'strokeWidth', direction?: 0 | 90 | 180 | 270): boolean {
  return markerHit(from, to, geometry, radius, edgeStrokeWidth, false, closed, markerSize, markerUnits, direction);
}
