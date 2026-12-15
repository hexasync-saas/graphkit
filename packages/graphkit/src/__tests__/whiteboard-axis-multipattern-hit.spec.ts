import { expect, it } from 'vitest';
import { whiteboardEraserHitsAxisPatternStroke as hits } from '../whiteboard-axis-multipattern-hit.js';
const p=(x:number,y:number)=>({x,y}),line={start:p(0,0),segments:[{type:'L' as const,to:p(20,0)}]};
it('handles odd patterns, phase, zero dots and swept hits',()=>{
 expect(hits(p(4,0),p(4,0),line,0,1,[5,3,2],0,'butt')).toBe(true);
 expect(hits(p(6,0),p(6,0),line,0,1,[5,3,2],0,'butt')).toBe(false);
 expect(hits(p(9,0),p(9,0),line,0,1,[5,3,2],0,'butt')).toBe(true);
 expect(hits(p(2,0),p(6,0),line,0,1,[0,4,0,4],0,'round')).toBe(true);
 expect(hits(p(2,0),p(2,0),line,0,1,[0,4,0,4],0,'round')).toBe(false);
 expect(hits(p(3,0),p(3,0),line,0,1,[0,4,0,4],1,'round')).toBe(true);
});
it('resolves all-zero pattern to solid, handles zero routes and stroke width',()=>{
 const zero={start:p(0,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(10,1),p(10,1),line,0,1,[0,0],0,'butt')).toBe(true);
 expect(hits(p(0,.5),p(0,.5),zero,0,1,[0,0],0,'round')).toBe(true);
 expect(hits(p(0,.5),p(0,.5),zero,0,1,[0,0],0,'butt')).toBe(false);
 expect(hits(p(0,.5),p(0,.5),zero,0,1,[5,0,0,4],5,'round')).toBe(true);
 expect(hits(p(0,.5),p(0,.5),zero,0,1,[0,0,5,4],5,'round')).toBe(false);
 expect(hits(p(4,0),p(4,0),line,1,0,[5,4],0,'round')).toBe(false);
});
it('preserves subnormal values and period sums beyond finite Number range',()=>{
 const tiny=Number.MIN_VALUE,big=Number.MAX_VALUE;
 const small={start:p(0,0),segments:[{type:'L' as const,to:p(10*tiny,0)}]};
 expect(hits(p(4*tiny,0),p(4*tiny,0),small,0,tiny,[0,4*tiny,0,4*tiny],0,'round')).toBe(true);
 expect(hits(p(0,0),p(0,0),line,big,1,[big,big,1],0,'round')).toBe(true);
 expect(()=>hits(p(0,0),p(0,0),line,0,1,[],0,'round')).toThrow(TypeError);
 expect(()=>hits(p(0,0),p(0,0),line,0,1,[1,-1],0,'round')).toThrow(TypeError);
});
it('supports host-attested square caps for multi-pattern dashes',()=>{
 expect(hits(p(6,1),p(6,1),line,0,1,[5,3,2],0,'square')).toBe(true);
 expect(hits(p(12.5,1),p(12.5,1),line,0,1,[5,3,2],0,'square')).toBe(false);
 expect(hits(p(4.5,.5),p(4.5,.5),line,0,1,[0,4,0,4],0,'square')).toBe(true);
 const zero={start:p(0,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(hits(p(.9,.9),p(.9,.9),zero,0,1,[0,4],0,'square')).toBe(true);
 expect(hits(p(.9,.9),p(.9,.9),zero,0,1,[0,0],0,'square')).toBe(true);
});
