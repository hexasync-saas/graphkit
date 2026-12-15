import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers, gcd } from './whiteboard-exact-arithmetic.js';

// (a + b√D) / c, c > 0. All arithmetic is exact for finite binary64 inputs.
type Q = readonly [bigint,bigint,bigint];
type P = readonly [Q,Q];
function sqrtFloor(n: bigint): bigint {
  if (n<2n) return n;
  let x=1n<<BigInt(Math.ceil(n.toString(2).length/2));
  for (;;) {const y=(x+n/x)>>1n;if(y>=x)return x;x=y;}
}

/** Ideal two-value butt dash on one line. Execute in a cancellable worker. */
export function whiteboardEraserHitsIrrationalDashedStroke(from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,geometry:Readonly<RouteGeometry>,radius:number,strokeRadius:number,dashLength:number,gapLength:number,dashOffset:number,roundCap=false,squareCap=false):boolean {
  const segment=geometry.segments[0];
  if (geometry.segments.length!==1 || !segment || segment.type!=='L') throw new TypeError('Dashed stroke requires one line.');
  const values=[from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,dashLength,gapLength,dashOffset];
  if (!values.every(Number.isFinite)||radius<0||strokeRadius<0||dashLength<0||gapLength<0||dashLength+gapLength===0) throw new TypeError('Invalid dashed stroke geometry.');
  const [fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,o]=dyadicIntegers(values) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
  return exactIrrationalDashedStroke([fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,o],roundCap,false,squareCap);
}

/** Internal exact-input variant used when a dash period exceeds binary64. */
export function exactIrrationalDashedStroke(values:readonly [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint],roundCap=false,knownIrrational=false,squareCap=false):boolean {
  const [fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,o]=values;
  const dx=bx-ax,dy=by-ay,D=dx*dx+dy*dy;
  if (!D || !h || (!d && !roundCap && !squareCap)) return false;
  if (!knownIrrational && sqrtFloor(D)**2n===D) throw new TypeError('Irrational line length required.');
  const q=(a:bigint,b=0n,c=1n):Q=>{if(c<0n){a=-a;b=-b;c=-c;}if(!c)throw new RangeError('Division by zero');const z=gcd(gcd(a,b),c);return [a/z,b/z,c/z];};
  const add=(x:Q,y:Q):Q=>q(x[0]*y[2]+y[0]*x[2],x[1]*y[2]+y[1]*x[2],x[2]*y[2]);
  const neg=(x:Q):Q=>[-x[0],-x[1],x[2]];
  const sub=(x:Q,y:Q):Q=>add(x,neg(y));
  const mul=(x:Q,y:Q):Q=>q(x[0]*y[0]+D*x[1]*y[1],x[0]*y[1]+x[1]*y[0],x[2]*y[2]);
  const div=(x:Q,y:Q):Q=>q((x[0]*y[0]-D*x[1]*y[1])*y[2],(x[1]*y[0]-x[0]*y[1])*y[2],x[2]*(y[0]*y[0]-D*y[1]*y[1]));
  const sign=(x:Q):number=>{const [a,b]=x;if(!b)return a>0n?1:a<0n?-1:0;if(!a)return b>0n?1:-1;if((a>0n)===(b>0n))return a>0n?1:-1;const cmp=a*a-D*b*b;return cmp===0n?0:((cmp>0n)===(a>0n)?1:-1);};
  const min=(x:Q,y:Q)=>sign(sub(x,y))<=0?x:y,max=(x:Q,y:Q)=>sign(sub(x,y))>=0?x:y;
  const floorDiv=(a:bigint,b:bigint)=>{const n=a/b;return a%b<0n?n-1n:n;};
  const floor=(x:Q)=>{const [a,b,c]=x,t=sqrtFloor(b*b*D),z=b<0n?-t-(t*t===b*b*D?0n:1n):t;return floorDiv(a+z,c);};
  const zero=q(0n),one=q(1n),R=q(roundCap?r+h:r),H=q(roundCap?0n:h),dash=q(d),gap=q(g),offset=q(o),length=q(0n,1n);
  const point=(x:bigint,y:bigint):P=>{const px=x-ax,py=y-ay;return [q(0n,px*dx+py*dy,D),q(0n,py*dx-px*dy,D)];};
  const A=point(fx,fy),B=point(tx,ty),du=sub(B[0],A[0]),dv=sub(B[1],A[1]);
  let t0:Q,t1:Q;
  if (!sign(dv)) {t0=zero;t1=one;}
  else if(sign(sub(min(A[1],B[1]),H))>0) t0=t1=sign(sub(A[1],B[1]))<0?zero:one;
  else if(sign(add(max(A[1],B[1]),H))<0) t0=t1=sign(sub(A[1],B[1]))>0?zero:one;
  else {const a=div(sub(neg(H),A[1]),dv),b=div(sub(H,A[1]),dv);t0=max(zero,min(a,b));t1=min(one,max(a,b));}
  const x=max(zero,min(length,min(add(A[0],mul(t0,du)),add(A[0],mul(t1,du))))),period=add(dash,gap),phase=neg(offset);
  const first=(roundCap || squareCap) && !d ? -floor(neg(div(neg(phase),period))) : floor(div(sub(neg(phase),dash),period))+1n,last=-floor(neg(div(sub(length,phase),period)))-1n;
  if(first>last)return false;
  const nearest=floor(div(sub(x,phase),period));
  const clamp=(v:bigint)=>v<first?first:v>last?last:v;
  const ps=(a:P,b:P):P=>[sub(a[0],b[0]),sub(a[1],b[1])],dot=(a:P,b:P)=>add(mul(a[0],b[0]),mul(a[1],b[1])),cross=(a:P,b:P)=>sub(mul(a[0],b[1]),mul(a[1],b[0]));
  const near=(p:P,a:P,b:P):boolean=>{const v=ps(b,a),w=ps(p,a),len=dot(v,v),proj=dot(w,v),rr=mul(R,R);if(sign(len)===0||sign(proj)<=0)return sign(sub(dot(w,w),rr))<=0;if(sign(sub(proj,len))>=0){const e=ps(p,b);return sign(sub(dot(e,e),rr))<=0;}const area=cross(v,w);return sign(sub(mul(area,area),mul(rr,len)))<=0;};
  const intersects=(a:P,b:P,c:P,d:P):boolean=>{const u=ps(b,a),v=ps(d,c),w=ps(c,a),den=cross(u,v),s=sign(den);if(!s){if(sign(cross(w,u)))return false;const on=(p:P,a:P,b:P)=>{const v=ps(b,a),w=ps(p,a),projection=dot(w,v);const len=dot(v,v);if(!sign(len))return !sign(dot(w,w));return !sign(cross(v,w))&&sign(projection)>=0&&sign(sub(projection,len))<=0;};return on(a,c,d)||on(b,c,d)||on(c,a,b)||on(d,a,b);}const t=cross(w,v),v2=cross(w,u);return s>0?sign(t)>=0&&sign(sub(t,den))<=0&&sign(v2)>=0&&sign(sub(v2,den))<=0:sign(t)<=0&&sign(sub(t,den))>=0&&sign(v2)<=0&&sign(sub(v2,den))>=0;};
  const nearSegments=(a:P,b:P,c:P,d:P)=>intersects(a,b,c,d)||near(a,c,d)||near(b,c,d)||near(c,a,b)||near(d,a,b);
  for(const k of [clamp(nearest),clamp(nearest+1n)]){const lo=sub(max(zero,add(phase,mul(q(k),period))),squareCap?H:zero),hi=add(min(length,add(add(phase,mul(q(k),period)),dash)),squareCap?H:zero);const inside=(p:P)=>sign(sub(p[0],lo))>=0&&sign(sub(p[0],hi))<=0&&sign(add(p[1],H))>=0&&sign(sub(p[1],H))<=0;if(inside(A)||inside(B))return true;const corners:P[]=[[lo,neg(H)],[hi,neg(H)],[hi,H],[lo,H]];if(corners.some((p,i)=>nearSegments(A,B,p,corners[(i+1)%4]!)))return true;}
  return false;
}
