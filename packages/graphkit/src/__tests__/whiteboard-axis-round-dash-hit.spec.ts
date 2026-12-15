import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisRoundDashedStroke as hits } from '../whiteboard-axis-round-dash-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
it('detects a swept hit between two gap endpoints and exact cap contact',()=>{
 expect(hits(p(7,.8),p(7,.8),line,.1,1,5,4,0)).toBe(false);
 expect(hits(p(16,.8),p(16,.8),line,.1,1,5,4,0)).toBe(false);
 expect(hits(p(7,.8),p(16,.8),line,.1,1,5,4,0)).toBe(true);
 expect(hits(p(6,0),p(6,0),line,0,1,5,4,0)).toBe(true);
 expect(hits(p(6+Number.EPSILON*4,0),p(6+Number.EPSILON*4,0),line,0,1,5,4,0)).toBe(false);
});
it('handles reverse direction, no painted width and extreme values',()=>{
 const reverse={start:p(100,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(98,1),p(98,1),reverse,0,1,5,4,0)).toBe(true);
 expect(hits(p(98,1),p(98,1),reverse,1,0,5,4,0)).toBe(false);
 const big=Number.MAX_VALUE,g={start:p(-big,0),segments:[{type:'L' as const,to:p(big,0)}]};
 expect(hits(p(0,0),p(0,0),g,big,big,5,4,0)).toBe(true);
});

it('handles the zero-length route according to its dash phase',()=>{
 const zero={start:p(10,10),segments:[{type:'L' as const,to:p(10,10)}]};
 expect(hits(p(11,10),p(11,10),zero,0,2,5,4,0)).toBe(true);
 expect(hits(p(11,10),p(11,10),zero,0,2,5,4,5)).toBe(false);
 expect(hits(p(11,10),p(11,10),zero,0,2,5,4,6)).toBe(false);
 expect(hits(p(11,10),p(11,10),zero,0,2,5,4,-9)).toBe(true);
});
it('hits zero-length round dashes as dots without drawing a dot at the end',()=>{
 expect(hits(p(4,0),p(4,0),line,0,1,0,4,0)).toBe(true);
 expect(hits(p(2,0),p(2,0),line,0,1,0,4,0)).toBe(false);
 expect(hits(p(2,0),p(6,0),line,0,1,0,4,0)).toBe(true);
 const short={start:p(0,0),segments:[{type:'L' as const,to:p(20,0)}]};
 expect(hits(p(20,0),p(20,0),short,0,1,0,4,0)).toBe(false);
 expect(hits(p(3,0),p(3,0),short,0,1,0,4,1)).toBe(true);
 const zero={start:p(0,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(0,0),p(0,0),zero,0,1,0,4,0)).toBe(true);
 expect(hits(p(0,0),p(0,0),zero,0,1,0,4,1)).toBe(false);
 expect(()=>hits(p(0,0),p(0,0),zero,0,1,0,0,0)).toThrow(TypeError);
});
