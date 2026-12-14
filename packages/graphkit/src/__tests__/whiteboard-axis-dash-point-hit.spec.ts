import { expect, it } from 'vitest';
import { whiteboardPointHitsAxisDashedStroke as hits } from '../whiteboard-axis-dash-point-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
it('finds nearest dash without traversing gaps and includes exact tangent contact',()=>{
 expect(hits(p(2,2),line,1,1,5,4,0)).toBe(true);
 expect(hits(p(7,2),line,1,1,5,4,0)).toBe(false);
 expect(hits(p(9,2),line,1,1,5,4,0)).toBe(true);
 expect(hits(p(7,1),line,2,1,5,4,0)).toBe(true);
 expect(hits(p(7,1),line,2-Number.EPSILON,1,5,4,0)).toBe(false);
});
it('handles positive and negative offsets, reversal and clipped zero-length dash',()=>{
 expect(hits(p(2,2),line,1,1,5,4,3)).toBe(true);
 expect(hits(p(1,2),line,1,1,5,4,-3)).toBe(false);
 const reverse={start:p(100,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(98,2),reverse,1,1,5,4,0)).toBe(true);
 const short={start:p(0,0),segments:[{type:'L' as const,to:p(2,0)}]};
 expect(hits(p(0,1),short,0,1,5,4,5)).toBe(false);
});
it('handles enormous coordinates and rejects invalid inputs',()=>{
 const huge={start:p(-Number.MAX_VALUE,0),segments:[{type:'L' as const,to:p(Number.MAX_VALUE,0)}]};
 expect(hits(p(0,0),huge,Number.MAX_VALUE,1,5,4,0)).toBe(true);
 expect(()=>hits(p(0,0),line,0,1,0,0,0)).toThrow(TypeError);
 expect(()=>hits(p(NaN,0),line,0,1,5,4,0)).toThrow(TypeError);
});
