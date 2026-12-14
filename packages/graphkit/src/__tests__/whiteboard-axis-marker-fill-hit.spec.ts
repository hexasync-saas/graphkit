import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisDefaultMarkerFill as hits } from '../whiteboard-axis-marker-fill-hit.js';
const p=(x:number,y:number)=>({x,y});
const line={start:p(0,110),segments:[{type:'L' as const,to:p(220,110)}]};
it('hits the exact default fill triangle, including swept intersections and tangency',()=>{
 expect(hits(p(100,70),p(100,70),line,0,20)).toBe(true);
 expect(hits(p(90,40),p(90,40),line,0,20)).toBe(false);
 expect(hits(p(150,50),p(150,90),line,0,20)).toBe(true);
 expect(hits(p(84,70),p(84,70),line,10,20)).toBe(true);
 expect(hits(p(83.99999999999999,70),p(83.99999999999999,70),line,10,20)).toBe(false);
});
it('handles vertical and reverse orientation, tiny/zero stroke, and invalid inputs',()=>{
 const down={start:p(110,0),segments:[{type:'L' as const,to:p(110,220)}]};
 expect(hits(p(150,100),p(150,100),down,0,20)).toBe(true);
 const left={start:p(440,110),segments:[{type:'L' as const,to:p(220,110)}]};
 expect(hits(p(340,150),p(340,150),left,0,20)).toBe(true);
 expect(hits(p(220,110),p(220,110),line,0,Number.MIN_VALUE)).toBe(true);
 expect(hits(p(220,110),p(220,110),line,0,0)).toBe(false);
 expect(()=>hits(p(0,0),p(0,0),{start:p(0,0),segments:[{type:'L',to:p(1,1)}]},0,1)).toThrow(TypeError);
 expect(()=>hits(p(0,0),p(0,0),line,-1,1)).toThrow(TypeError);
});
