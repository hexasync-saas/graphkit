import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactDashedStrokeSweep } from './whiteboard-axis-dash-sweep-hit.js';
import { exactSegmentsWithinDistance } from './whiteboard-axis-butt-hit.js';
import { exactIrrationalDashedStroke } from './whiteboard-irrational-dash-hit.js';
import { whiteboardEraserHitsAxisPatternStroke } from './whiteboard-axis-multipattern-hit.js';

function integerSqrt(n:bigint):bigint {if(n<2n)return n;let x=1n<<BigInt(Math.ceil(n.toString(2).length/2));for(;;){const y=(x+n/x)>>1n;if(y>=x)return x;x=y;}}
/** Exact ideal stroke for one line with an arbitrary SVG dash list. */
export function whiteboardEraserHitsDiagonalPatternStroke(from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,geometry:Readonly<RouteGeometry>,radius:number,strokeRadius:number,pattern:readonly number[],offset:number,cap:'butt'|'round'|'square'):boolean {
 const segment=geometry.segments[0];
 if(geometry.segments.length!==1||!segment||segment.type!=='L')throw new TypeError('Pattern stroke requires one line.');
 if(!Array.isArray(pattern)||!pattern.length||(cap!=='butt'&&cap!=='round'&&cap!=='square'))throw new TypeError('Invalid pattern stroke.');
 const values=[from.x,from.y,to.x,to.y,geometry.start.x,geometry.start.y,segment.to.x,segment.to.y,radius,strokeRadius,offset,...pattern];
 if(!values.every(Number.isFinite)||radius<0||strokeRadius<0||pattern.some(x=>x<0))throw new TypeError('Invalid pattern stroke.');
 if(geometry.start.x===segment.to.x||geometry.start.y===segment.to.y)return whiteboardEraserHitsAxisPatternStroke(from,to,geometry,radius,strokeRadius,pattern,offset,cap);
 const ints=dyadicIntegers(values),[fx,fy,tx,ty,ax,ay,bx,by,r,h,o]=ints as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
 if(!h)return false;
 const entries=ints.slice(11),count=entries.length*(entries.length%2?2:1);let period=0n;
 for(let i=0;i<count;i++)period+=entries[i%entries.length]!;
 const dx=bx-ax,dy=by-ay,D=dx*dx+dy*dy,norm=integerSqrt(D),rational=norm*norm===D;
 if(!period && cap==='round')return exactSegmentsWithinDistance([fx,fy],[tx,ty],[ax,ay],[bx,by],r+h);
 // For a solid butt stroke, an artificial dash longer than the route clips
 // to the whole line; Manhattan length is an exact upper bound.
 if(!period)period=(dx<0n?-dx:dx)+(dy<0n?-dy:dy)+1n;
 const transform=(x:bigint,y:bigint):[bigint,bigint]=>{const px=x-ax,py=y-ay;return [px*dx+py*dy,py*dx-px*dy];};
 const [u0,v0]=transform(fx,fy),[u1,v1]=transform(tx,ty);
 const one=(d:bigint,g:bigint,phase:bigint)=>rational
  ? exactDashedStrokeSweep(u0,v0,u1,v1,D,(cap==='round'?r+h:r)*norm,(cap==='round'?0n:h)*norm,d*norm,g*norm,phase*norm,cap!=='butt',cap==='square'?h*norm:0n)
  : exactIrrationalDashedStroke([fx,fy,tx,ty,ax,ay,bx,by,r,h,d,g,phase],cap==='round',true,cap==='square');
 if(entries.every(value=>value===0n))return one(period,period,0n);
 let prefix=0n;
 for(let i=0;i<count;i++){const d=entries[i%entries.length]!;if(!(i%2)&&(d>0n||cap!=='butt')&&one(d,period-d,o-prefix))return true;prefix+=d;}
 return false;
}
