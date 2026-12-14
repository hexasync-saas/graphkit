import { expect, it } from 'vitest';
import { createWorkflowStraightEdgeOccluder } from '../control-external-occluder.js';

it('produces the exact polygon of a straight butt-capped SVG hit stroke', () => {
  expect(createWorkflowStraightEdgeOccluder('edge', 10, {x:0,y:5}, {x:20,y:5}, 16)?.polygon).toEqual([{x:0,y:13},{x:20,y:13},{x:20,y:-3},{x:0,y:-3}]);
  expect(createWorkflowStraightEdgeOccluder('edge', 0, {x:1,y:1}, {x:1,y:1}, 16)).toBeNull();
  expect(()=>createWorkflowStraightEdgeOccluder('edge',0,{x:0,y:0},{x:1,y:1},-1)).toThrow();
});

it('translates structured host Bézier and arc outlines without losing their geometry', async () => {
  const { serializeWorkflowControlHitPath } = await import('../control-external-occluder.js');
  const path = [{type:'M' as const,x:10,y:20},{type:'Q' as const,cx:20,cy:40,x:30,y:20},{type:'A' as const,rx:10,ry:5,rotation:0,largeArc:false,sweep:true,x:10,y:20},{type:'Z' as const}];
  expect(serializeWorkflowControlHitPath(path,{x:10,y:20})).toBe('M0,0 Q10,20 20,0 A10,5 0 0 1 0,0 Z');
  expect(()=>serializeWorkflowControlHitPath([{type:'M',x:0,y:0},{type:'L',x:1,y:1},{type:'L',x:2,y:2}],{x:0,y:0})).toThrow();
});
