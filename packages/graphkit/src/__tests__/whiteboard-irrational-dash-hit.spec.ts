import { expect, it } from 'vitest';
import { whiteboardEraserHitsIrrationalDashedStroke as hits } from '../whiteboard-irrational-dash-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,0),segments:[{type:'L' as const,to:p(10,10)}]};
it('hits actual painted dash and sweeps, while respecting gaps',()=>{
 expect(hits(p(1,-1),p(1,-1),line,1,1,5,4,0)).toBe(true);
 expect(hits(p(10,-10),p(10,-10),line,1,1,5,4,0)).toBe(false);
 expect(hits(p(-10,10),p(10,-10),line,0,1,5,4,0)).toBe(true);
 expect(hits(p(8,3),p(8,3),line,0,1,5,4,0)).toBe(false);
});
it('distinguishes exact tangency from adjacent subnormal coordinates',()=>{
 const tiny=Number.MIN_VALUE;
 expect(hits(p(0,0),p(0,0),line,0,1,5,4,0)).toBe(true);
 expect(hits(p(-tiny,-tiny),p(-tiny,-tiny),line,0,1,5,4,0)).toBe(false);
 expect(hits(p(tiny,tiny),p(tiny,tiny),line,0,1,5,4,0)).toBe(true);
});
it('handles maximum finite coordinates and zero-width paint without overflow',()=>{
 const big=Number.MAX_VALUE;
 const huge={start:p(0,0),segments:[{type:'L' as const,to:p(big,big)}]};
 expect(hits(p(0,0),p(0,0),huge,0,1,5,4,0)).toBe(true);
 expect(hits(p(0,0),p(0,0),huge,0,0,5,4,0)).toBe(false);
 expect(()=>hits(p(0,0),p(0,0),line,0,1,0,0,0)).toThrow(TypeError);
});
it('supports round caps on an irrational-length diagonal with exact contact',()=>{
 expect(hits(p(3,4),p(8,9),line,.1,1,5,4,0,true)).toBe(true);
 expect(hits(p(-1,0),p(-1,0),line,0,1,5,4,0,true)).toBe(true);
 expect(hits(p(-1-Number.EPSILON,0),p(-1-Number.EPSILON,0),line,0,1,5,4,0,true)).toBe(false);
});
it('supports zero-length round dashes on an irrational diagonal',()=>{
 expect(hits(p(0,0),p(0,0),line,0,1,0,4,0,true)).toBe(true);
 expect(hits(p(7,8),p(7,8),line,0,1,0,4,0,true)).toBe(false);
});
it('supports square caps on an irrational diagonal',()=>{
 expect(hits(p(3,4),p(8,9),line,.1,1,5,4,0,false,true)).toBe(true);
 expect(hits(p(0,0),p(0,0),line,0,1,0,4,0,false,true)).toBe(true);
});
