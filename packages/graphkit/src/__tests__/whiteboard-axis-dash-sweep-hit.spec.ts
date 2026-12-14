import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisDashedStroke as hits } from '../whiteboard-axis-dash-sweep-hit.js';
import { whiteboardPointHitsAxisDashedStroke as pointHits } from '../whiteboard-axis-dash-point-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
it('handles point, long sweep, gap, tangency and adjacent values',()=>{
 expect(hits(p(2,2),p(2,2),line,1,1,5,4,0)).toBe(true);
 expect(hits(p(7,2),p(7,3),line,1,1,5,4,0)).toBe(false);
 expect(hits(p(7,0),p(7,3),line,1,1,5,4,0)).toBe(false);
 expect(hits(p(7,0),p(7,3),line,2,1,5,4,0)).toBe(true);
 expect(hits(p(0,2),p(100,2),line,1,1,5,4,0)).toBe(true);
 expect(hits(p(6,2),p(8,2),line,1,1,5,4,0)).toBe(false);
 expect(hits(p(6,2),p(8,2),line,2,1,5,4,0)).toBe(true);
 expect(hits(p(7,1),p(7,1),line,2-Number.EPSILON,1,5,4,0)).toBe(false);
});
it('handles reversal, vertical segments, offset and zero-length path-boundary dash',()=>{
 const reverse={start:p(100,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(98,2),p(98,3),reverse,1,1,5,4,0)).toBe(true);
 const vertical={start:p(0,100),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(2,98),p(3,98),vertical,1,1,5,4,0)).toBe(true);
 expect(hits(p(2,2),p(2,2),line,1,1,5,4,3)).toBe(true);
 const short={start:p(0,0),segments:[{type:'L' as const,to:p(2,0)}]};
 expect(hits(p(0,1),p(0,1),short,0,1,5,4,5)).toBe(false);
});
it('matches point-mode, preserves subnormals and avoids overflow at extremes',()=>{
 for(const point of [p(2,2),p(7,2),p(-5,0),p(101,0)]) expect(hits(point,point,line,1,1,5,4,-3)).toBe(pointHits(point,line,1,1,5,4,-3));
 const small=Number.MIN_VALUE, tiny={start:p(0,0),segments:[{type:'L' as const,to:p(10*small,0)}]};
 expect(hits(p(2*small,2*small),p(2*small,2*small),tiny,small,small,5*small,4*small,0)).toBe(true);
 const big=Number.MAX_VALUE, huge={start:p(-big,0),segments:[{type:'L' as const,to:p(big,0)}]};
 expect(hits(p(0,0),p(big,0),huge,big,1,5,4,0)).toBe(true);
 expect(()=>hits(p(0,0),p(1,0),line,0,1,0,0,0)).toThrow(TypeError);
});
