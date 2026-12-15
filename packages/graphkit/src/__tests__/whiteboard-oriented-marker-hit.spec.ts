import { expect, it } from 'vitest';
import { whiteboardEraserHitsOrientedDefaultMarker as hits } from '../whiteboard-oriented-marker-hit.js';
import { whiteboardEraserHitsAxisDefaultMarkerOutline as axisOutline } from '../whiteboard-axis-marker-outline-hit.js';
const p=(x:number,y:number)=>({x,y});
it('agrees with axis geometry at exact contacts, misses and viewport bounds',()=>{
 const line={start:p(0,110),segments:[{type:'L' as const,to:p(220,110)}]};
 for(const [x,y,r] of [[164,68,0],[164,66,0],[84,70,10],[83.99999999999999,70,10],[234,110,0],[234.00000000000003,110,0]]) expect(hits(p(x!,y!),p(x!,y!),line,r!,20,true)).toBe(axisOutline(p(x!,y!),p(x!,y!),line,r!,20));
});
it('distinguishes fill and outline on a 3-4-5 diagonal and handles irrational orientation',()=>{
 const line={start:p(0,0),segments:[{type:'L' as const,to:p(3,4)}]};
 expect(hits(p(3,-171),p(3,-171),line,0,50,false)).toBe(false);
 expect(hits(p(3,-171),p(3,-171),line,0,50,true)).toBe(true);
 expect(hits(p(5.8,-173.1),p(5.8,-173.1),line,0,50,true)).toBe(false);
 const diagonal={start:p(0,0),segments:[{type:'L' as const,to:p(1,1)}]};
 expect(hits(p(1,1),p(1,1),diagonal,0,20,true)).toBe(true);
 expect(hits(p(100,100),p(100,100),diagonal,0,20,true)).toBe(false);
 const dependent={start:p(0,0),segments:[{type:'L' as const,to:p(1,2)}]};
 expect(hits(p(1,2),p(1,2),dependent,0,20,true)).toBe(true);
 expect(hits(p(100,100),p(100,100),dependent,0,20,true)).toBe(false);
});
it('matches known Chromium raster interior/exterior points and validates inputs',()=>{
 const line={start:p(120,200),segments:[{type:'L' as const,to:p(180,280)}]};
 expect(hits(p(177.5,211.5),p(177.5,211.5),line,0,20,true)).toBe(true);
 expect(hits(p(191.5,201.5),p(191.5,201.5),line,0,20,true)).toBe(false);
 expect(hits(p(180,280),p(180,280),line,0,0,true)).toBe(false);
 expect(()=>hits(p(0,0),p(0,0),line,-1,20,true)).toThrow(TypeError);
 expect(hits(p(0,0),p(0,0),{start:p(0,0),segments:[{type:'L',to:p(0,0)}]},0,20,true)).toBe(true);
});
it('uses terminal Q/C direction, skips zero segments and handles higher-order endpoint derivatives',()=>{
 const end=p(220,110), probe=p(164,68), axis={start:p(0,110),segments:[{type:'L' as const,to:end}]};
 const reference=hits(probe,probe,axis,0,20,true);
 const cases=[
  {start:p(0,110),segments:[{type:'Q' as const,control:p(100,110),to:end}]},
  {start:p(0,110),segments:[{type:'Q' as const,control:end,to:end}]},
  {start:p(0,110),segments:[{type:'C' as const,control1:p(100,110),control2:end,to:end}]},
  {start:p(0,110),segments:[{type:'C' as const,control1:end,control2:end,to:end}]},
  {start:p(0,110),segments:[{type:'L' as const,to:end},{type:'Q' as const,control:end,to:end}]},
 ];
 for(const geometry of cases) expect(hits(probe,probe,geometry,0,20,true)).toBe(reference);
 const zero={start:p(220,110),segments:[{type:'C' as const,control1:end,control2:end,to:end}]};
 expect(hits(probe,probe,zero,0,20,true)).toBe(reference);
 expect(hits(probe,probe,{start:end,segments:[]},0,20,true)).toBe(reference);
});

it('hits the explicit open and closed markers along the complete swept brush', async () => {
 const { whiteboardEraserHitsOrientedExplicitMarker: explicit } = await import('../whiteboard-oriented-marker-hit.js');
 const line={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
 const point=(x:number,y:number,closed:boolean,radius=0)=>explicit(p(x,y),p(x,y),line,radius,2,closed);
 expect(point(98,0,true)).toBe(true); expect(point(98,0,false)).toBe(false);
 expect(point(98.25,-1.6,false)).toBe(true); expect(point(95,0,true)).toBe(false);
 expect(point(95,0,true,1.2)).toBe(true);
 expect(explicit(p(98,-4),p(98,4),line,0,2,false)).toBe(true);
 const diagonal={start:p(0,0),segments:[{type:'L' as const,to:p(100,100)}]};
 expect(explicit(p(98.6,98.6),p(98.6,98.6),diagonal,0,2,true)).toBe(true);
 expect(explicit(p(98.6,98.6),p(98.6,98.6),diagonal,0,2,false)).toBe(false);
 for (const geometry of [
  {start:p(0,0),segments:[{type:'Q' as const,control:p(50,0),to:p(100,0)}]},
  {start:p(0,0),segments:[{type:'C' as const,control1:p(30,0),control2:p(70,0),to:p(100,0)}]},
 ]) expect(explicit(p(98,0),p(98,0),geometry,0,2,true)).toBe(true);
});

it('handles explicit marker dimensions, units, tiny values and overflow without rounding the paint radius', async () => {
 const { whiteboardEraserHitsOrientedExplicitMarker: explicit } = await import('../whiteboard-oriented-marker-hit.js');
 const line={start:p(-1,0),segments:[{type:'L' as const,to:p(0,0)}]};
 expect(explicit(p(0,0),p(0,0),line,0,.5,false,Number.MIN_VALUE,'strokeWidth')).toBe(true);
 expect(explicit(p(Number.MIN_VALUE,0),p(Number.MIN_VALUE,0),line,0,.5,false,Number.MIN_VALUE,'strokeWidth')).toBe(false);
 expect(explicit(p(0,0),p(0,0),line,0,0,false,7,'strokeWidth')).toBe(false);
 expect(explicit(p(0,0),p(0,0),line,0,0,false,7,'userSpaceOnUse')).toBe(true);
 expect(explicit(p(0,0),p(0,0),line,0,1,false,0,'strokeWidth')).toBe(false);
 expect(explicit(p(-1e308,0),p(-1e308,0),line,0,1e308,true,1e308,'strokeWidth')).toBe(true);
 const horizontal={start:p(0,0),segments:[{type:'L' as const,to:p(100,0)}]};
 expect(explicit(p(96,-3),p(96,3),horizontal,0,2,false,12.5,'strokeWidth')).toBe(true);
});

it('uses a certified cardinal orientation instead of the route tangent', async () => {
 const { whiteboardEraserHitsOrientedExplicitMarker: explicit } = await import('../whiteboard-oriented-marker-hit.js');
 const vertical={start:p(100,0),segments:[{type:'L' as const,to:p(100,100)}]};
 for (const [direction,x,y] of [[0,98,100.7],[90,99.3,98],[180,102,99.3],[270,100.7,102]] as const) {
  expect(explicit(p(x,y),p(x,y),vertical,0,2,true,7,'strokeWidth',direction)).toBe(true);
 }
 expect(explicit(p(98,100.7),p(98,100.7),vertical,0,2,true,7,'strokeWidth',90)).toBe(false);
 const huge={start:p(Number.MAX_VALUE,0),segments:[{type:'L' as const,to:p(Number.MAX_VALUE,0)}]};
 expect(explicit(p(Number.MAX_VALUE,0),p(Number.MAX_VALUE,0),huge,0,2,true,7,'strokeWidth',180)).toBe(true);
});
