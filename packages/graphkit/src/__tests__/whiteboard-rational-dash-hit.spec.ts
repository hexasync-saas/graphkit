import { expect, it } from 'vitest';
import { whiteboardEraserHitsRationalDashedStroke as hits } from '../whiteboard-rational-dash-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,0),segments:[{type:'L' as const,to:p(60,80)}]};
it('uses exact rotated coordinates for a 3-4-5 line including tangency, gap and sweep',()=>{
 expect(hits(p(-0.4,2.8),p(-0.4,2.8),line,1,1,5,4,0)).toBe(true);
 expect(hits(p(2.6,6.8),p(2.6,6.8),line,1,1,5,4,0)).toBe(false);
 expect(hits(p(2.6,6.8),p(5,10),line,1,1,5,4,0)).toBe(true);
});
it('declines irrational length without guessing and handles reversed lines',()=>{
 const irrational={start:p(0,0),segments:[{type:'L' as const,to:p(1,1)}]};
 expect(hits(p(0,0),p(0,0),irrational,1,1,5,4,0)).toBeUndefined();
 const reversed={start:p(60,80),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(58.2,77.6),p(58.2,77.6),reversed,1,1,5,4,0)).toBe(true);
});
it('does not paint a butt or round dash with zero stroke width',()=>{
 expect(hits(p(2,0),p(2,0),line,1,0,5,4,0)).toBe(false);
 expect(hits(p(2,0),p(2,0),line,1,0,5,4,0,true)).toBe(false);
});
it('detects a round-capped swept hit on a 3-4-5 line',()=>{
 expect(hits(p(3.56,6.08),p(8.96,13.28),line,.1,1,5,4,0,true)).toBe(true);
});
it('supports round dotted dashes on the rational diagonal',()=>{
 expect(hits(p(2.4,3.2),p(2.4,3.2),line,0,1,0,4,0,true)).toBe(true);
 expect(hits(p(1.2,1.6),p(1.2,1.6),line,0,1,0,4,0,true)).toBe(false);
});
it('supports square-capped dash on a rational diagonal',()=>{
 expect(hits(p(2.9,4.7),p(2.9,4.7),line,0,1,5,4,0,false,true)).toBe(true);
 expect(hits(p(3.56,6.08),p(8.96,13.28),line,.1,1,5,4,0,false,true)).toBe(true);
});
