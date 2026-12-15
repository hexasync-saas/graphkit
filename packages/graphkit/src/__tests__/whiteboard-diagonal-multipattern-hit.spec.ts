import { expect, it } from 'vitest';
import { whiteboardEraserHitsDiagonalPatternStroke as hit } from '../whiteboard-diagonal-multipattern-hit.js';
const p=(x:number,y:number)=>({x,y});
const rational={start:p(0,0),segments:[{type:'L' as const,to:p(60,80)}]},irrational={start:p(0,0),segments:[{type:'L' as const,to:p(10,10)}]};
it('handles odd patterns, dots and gaps on both kinds of diagonal',()=>{
 expect(hit(p(2.4,3.2),p(2.4,3.2),rational,0,1,[5,3,2],0,'butt')).toBe(true);
 expect(hit(p(3.6,4.8),p(3.6,4.8),rational,0,1,[5,3,2],0,'butt')).toBe(false);
 expect(hit(p(0,0),p(0,0),irrational,0,1,[0,4,0,4],0,'round')).toBe(true);
 expect(hit(p(-1,0),p(-1,0),irrational,0,1,[0,4],0,'round')).toBe(true);
 expect(hit(p(-1-Number.EPSILON,0),p(-1-Number.EPSILON,0),irrational,0,1,[0,4],0,'round')).toBe(false);
});
it('handles solid pattern, zero route, width zero and large periods',()=>{
 expect(hit(p(3,3),p(3,3),irrational,0,1,[0,0],0,'butt')).toBe(true);
 expect(hit(p(-.5,0),p(-.5,0),irrational,0,1,[0,0],0,'round')).toBe(true);
 expect(hit(p(-.5,0),p(-.5,0),irrational,0,1,[0,0],0,'butt')).toBe(false);
 const zero={start:p(0,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hit(p(0,.5),p(0,.5),zero,0,1,[5,0,0,4],5,'round')).toBe(true);
 expect(hit(p(0,0),p(0,0),irrational,1,0,[5,4],0,'round')).toBe(false);
 expect(hit(p(0,0),p(0,0),irrational,Number.MAX_VALUE,1,[Number.MAX_VALUE,Number.MAX_VALUE,1],0,'round')).toBe(true);
});
it('supports square-capped multi-pattern on rational and irrational lines',()=>{
 expect(hit(p(2.9,4.7),p(2.9,4.7),rational,0,1,[5,3,2],0,'square')).toBe(true);
 expect(hit(p(0,0),p(0,0),irrational,0,1,[0,4,0,4],0,'square')).toBe(true);
 expect(hit(p(0,0),p(0,0),irrational,0,1,[0,0],0,'square')).toBe(true);
});
