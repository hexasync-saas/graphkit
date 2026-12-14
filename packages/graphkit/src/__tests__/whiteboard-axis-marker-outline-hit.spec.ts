import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisDefaultMarkerOutline as hits } from '../whiteboard-axis-marker-outline-hit.js';
import { whiteboardEraserHitsAxisDefaultMarkerFill as fillHits } from '../whiteboard-axis-marker-fill-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,110),segments:[{type:'L' as const,to:p(220,110)}]};
it('detects marker outline outside fill and respects viewport clipping',()=>{
 expect(fillHits(p(164,68),p(164,68),line,0,20)).toBe(false);
 expect(hits(p(164,68),p(164,68),line,0,20)).toBe(true);
 expect(hits(p(164,66),p(164,66),line,0,20)).toBe(false);
 expect(hits(p(93,110),p(93,110),line,0,20)).toBe(false);
 expect(hits(p(100,70),p(100,70),line,0,20)).toBe(true);
});
it('includes exact tangency, excludes adjacent values and handles orientations',()=>{
 expect(hits(p(84,70),p(84,70),line,10,20)).toBe(true);
 expect(hits(p(83.99999999999999,70),p(83.99999999999999,70),line,10,20)).toBe(false);
 expect(hits(p(234,110),p(234,110),line,0,20)).toBe(true);
 expect(hits(p(234.00000000000003,110),p(234.00000000000003,110),line,0,20)).toBe(false);
 const down={start:p(110,0),segments:[{type:'L' as const,to:p(110,220)}]};
 expect(hits(p(152,164),p(152,164),down,0,20)).toBe(true);
 expect(hits(p(154,164),p(154,164),down,0,20)).toBe(false);
});
it('handles degenerate width, subnormal width and invalid data',()=>{
 expect(hits(p(220,110),p(220,110),line,0,Number.MIN_VALUE)).toBe(true);
 expect(hits(p(220,110),p(220,110),line,0,0)).toBe(false);
 expect(()=>hits(p(0,0),p(0,0),line,-1,20)).toThrow(TypeError);
 expect(()=>hits(p(0,0),p(0,0),{start:p(0,0),segments:[{type:'L',to:p(1,1)}]},0,1)).toThrow(TypeError);
});
