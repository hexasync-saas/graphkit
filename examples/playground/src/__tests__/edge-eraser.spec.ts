import { expect, it } from 'vitest';
import { axisAlignedSweepMidpoint, canUseInteriorStroke, computedPathMatchesRoute, explicitMarkerBroadRadius, routeMayIntersectEraser } from '../../demo/edge-eraser.js';
const p=(x:number,y:number)=>({x,y});
it('rejects clear misses without omitting a quadratic control hull or a tangent',()=>{
 const route={start:p(0,1),segments:[{type:'Q' as const,control:p(1,-1),to:p(2,1)}]};
 expect(routeMayIntersectEraser(route,p(1,0),p(1,0),0)).toBe(true);
 expect(routeMayIntersectEraser(route,p(1,2),p(1,2),1)).toBe(true);
 expect(routeMayIntersectEraser(route,p(1,3),p(1,3),1)).toBe(false);
 const markerLine={start:p(0,110),segments:[{type:'L' as const,to:p(220,110)}]};
 expect(routeMayIntersectEraser(markerLine,p(100,70),p(100,70),0)).toBe(false);
 expect(routeMayIntersectEraser(markerLine,p(100,70),p(100,70),0,140)).toBe(true);
});
it('accepts only computed paths that match each routed command and coordinate',()=>{
 const route={start:p(0,0),segments:[{type:'L' as const,to:p(1,2)},{type:'Q' as const,control:p(2,3),to:p(4,5)}]};
 expect(computedPathMatchesRoute('path("M 0 0 L 1 2 Q 2 3 4 5")',route)).toBe(true);
 expect(computedPathMatchesRoute('path("M 0 0 L 1 2 Q 2 3 4 6")',route)).toBe(false);
 expect(computedPathMatchesRoute('path("M 0 0 L 1 2 Q 2 3 4 5 Z")',route)).toBe(false);
 expect(computedPathMatchesRoute('none',route)).toBe(false);
});
it('uses stroke expansion only for regular segments away from their caps',()=>{
 const line={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
 expect(canUseInteriorStroke(line,p(50,2),p(50,2),1,1)).toBe(true);
 expect(canUseInteriorStroke(line,p(101,0),p(101,0),1,1)).toBe(false);
 const cubic={start:p(0,0),segments:[{type:'C' as const,control1:p(20,10),control2:p(80,-10),to:p(100,0)}]};
 expect(canUseInteriorStroke(cubic,p(50,2),p(50,2),1,1)).toBe(true);
 const cusp={start:p(0,0),segments:[{type:'C' as const,control1:p(100,0),control2:p(-100,0),to:p(0,0)}]};
 expect(canUseInteriorStroke(cusp,p(50,2),p(50,2),1,1)).toBe(false);
});
it('retains uncertain, subnormal and overflowing bounds for exact worker verification',()=>{
 const min=Number.MIN_VALUE, max=Number.MAX_VALUE;
 expect(routeMayIntersectEraser({start:p(min,0),segments:[{type:'L',to:p(min,min)}]},p(0,0),p(0,0),min)).toBe(true);
 expect(routeMayIntersectEraser({start:p(0,0),segments:[{type:'L',to:p(0,1)}]},p(max,0),p(max,0),max)).toBe(true);
 expect(routeMayIntersectEraser({start:p(1,0),segments:[{type:'L',to:p(1,1)}]},p(NaN,0),p(0,0),0)).toBe(true);
 expect(routeMayIntersectEraser({start:p(Infinity,100),segments:[{type:'L',to:p(101,100)}]},p(0,0),p(0,0),0)).toBe(true);
 expect(routeMayIntersectEraser({start:p(100,100),segments:[{type:'Z',to:p(101,100)}]} as never,p(0,0),p(0,0),0)).toBe(true);
});
it('exposes the model/native rounding difference at large coordinates',()=>{
 const route={start:p(1000010000,0),segments:[{type:'L' as const,to:p(1000010000,30000)}]},brush=p(1000009920,12000);
 expect(computedPathMatchesRoute('path("M 1.00001e+9 0 L 1.00001e+9 30000")',route)).toBe(true);
 // This is a model-space miss; Chromium rounds the native path to x=1000009984.
 expect(routeMayIntersectEraser(route,brush,brush,8,64)).toBe(false);
});

it('keeps flexible marker candidates when size products overflow or underflow',()=>{
 const route={start:p(-1,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(routeMayIntersectEraser(route,p(-1e308,0),p(-1e308,0),0,explicitMarkerBroadRadius(1e308,1e308))).toBe(true);
 expect(routeMayIntersectEraser(route,p(Number.MIN_VALUE,0),p(Number.MIN_VALUE,0),0,explicitMarkerBroadRadius(Number.MIN_VALUE,.5))).toBe(true);
 expect(routeMayIntersectEraser(route,p(1000,0),p(1000,0),0,explicitMarkerBroadRadius(12.5,2))).toBe(false);
});

it('samples only a representable midpoint on an axis-aligned eraser sweep', () => {
 expect(axisAlignedSweepMidpoint(p(0,2),p(8,2))).toEqual(p(4,2));
 expect(axisAlignedSweepMidpoint(p(2,8),p(2,0))).toEqual(p(2,4));
 expect(axisAlignedSweepMidpoint(p(0,0),p(8,8))).toBeUndefined();
 expect(axisAlignedSweepMidpoint(p(0,0),p(Number.MAX_VALUE,0))).toBeUndefined();
});
