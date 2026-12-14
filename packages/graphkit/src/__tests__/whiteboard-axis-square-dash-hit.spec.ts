import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisSquareDashedStroke as hit } from '../whiteboard-axis-square-dash-hit.js';
const p=(x:number,y:number)=>({x,y}),line={start:p(0,0),segments:[{type:'L' as const,to:p(20,0)}]};
it('covers square caps, gaps, zero dashes and a full sweep',()=>{
 expect(hit(p(6,1),p(6,1),line,0,1,5,4,0)).toBe(true);
 expect(hit(p(6+Number.EPSILON*4,1),p(6+Number.EPSILON*4,1),line,0,1,5,4,0)).toBe(false);
 expect(hit(p(7,1),p(7,1),line,0,1,5,4,0)).toBe(false);
 expect(hit(p(7,1),p(16,1),line,0,1,5,4,0)).toBe(true);
 expect(hit(p(4.5,.5),p(4.5,.5),line,0,1,0,4,0)).toBe(true);
});
it('handles zero routes, zero paint, and all-zero pattern explicitly',()=>{
 const zero={start:p(0,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hit(p(.9,.9),p(.9,.9),zero,0,1,0,4,0)).toBe(true);
 expect(hit(p(.9,.9),p(.9,.9),zero,0,1,5,4,5)).toBe(false);
 expect(hit(p(0,0),p(0,0),line,2,0,5,4,0)).toBe(false);
 expect(()=>hit(p(0,0),p(0,0),line,0,1,0,0,0)).toThrow(TypeError);
});
