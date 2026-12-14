import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisButtStroke as hits } from '../whiteboard-axis-butt-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
it('detects solid stroke contact including tangency and rejects the next float outside',()=>{
 expect(hits(p(50,1.5),p(50,1.5),line,0.5,1)).toBe(true);
 expect(hits(p(50,1.5000000000000002),p(50,1.5000000000000002),line,0.5,1)).toBe(false);
 expect(hits(p(-5,2),p(105,2),line,1,1)).toBe(true);
 expect(hits(p(-5,2),p(105,2),line,1-Number.EPSILON/2,1)).toBe(false);
});
it('keeps butt caps flat, handles reversed and vertical lines, and zero length',()=>{
 expect(hits(p(-1,0),p(-1,0),line,0.5,1)).toBe(false);
 expect(hits(p(-1,0),p(-1,0),line,1,1)).toBe(true);
 const vertical={start:p(0,100),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(1.5,50),p(1.5,50),vertical,0.5,1)).toBe(true);
 const dot={start:p(0,0),segments:[{type:'L' as const,to:p(0,0)}]};expect(hits(p(0,0),p(0,0),dot,1,1)).toBe(false);
});
it('validates geometry and retains extreme dyadic values without overflow',()=>{
 expect(hits(p(Number.MAX_VALUE,0),p(Number.MAX_VALUE,0),line,Number.MAX_VALUE,1)).toBe(true);
 expect(()=>hits(p(0,0),p(0,0),{start:p(0,0),segments:[{type:'L',to:p(1,1)}]},0,1)).toThrow(TypeError);
 expect(()=>hits(p(0,0),p(0,0),line,0,-1)).toThrow(TypeError);
});
