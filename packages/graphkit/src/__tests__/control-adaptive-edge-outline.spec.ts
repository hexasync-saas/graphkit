import { expect, it } from 'vitest';
import { approximateWorkflowEdgeStroke } from '../../test/prototypes/control-adaptive-edge-outline.js';
import type { RouteGeometry } from '../routing/index.js';

const quadratic: RouteGeometry = {start:{x:10,y:30},segments:[{type:'Q',control:{x:50,y:-30},to:{x:90,y:30}}]};
const options = {id:'edge',zIndex:4,geometry:quadratic,strokeWidth:16,screenScale:1,toleranceScreen:.5};
it('refines the normal-cone bound to the requested screen tolerance as zoom increases', () => {
  const a=approximateWorkflowEdgeStroke(options),b=approximateWorkflowEdgeStroke({...options,screenScale:4});
  expect(a.status).toBe('approximate');expect(b.status).toBe('approximate');
  if(a.status==='approximate' && b.status==='approximate') { expect(a.maxDeviationScreen).toBeLessThanOrEqual(.5);expect(b.maxDeviationScreen).toBeLessThanOrEqual(.5);expect(b.occluders.length).toBeGreaterThan(a.occluders.length);expect(new Set(b.occluders.map(o=>o.id)).size).toBe(b.occluders.length); }
});
it('handles a regular cubic loop and explicitly rejects singular, unsupported and numerically ambiguous input', () => {
  const loop:RouteGeometry={start:{x:0,y:0},segments:[{type:'C',control1:{x:100,y:-100},control2:{x:-100,y:-100},to:{x:0,y:0}}]};
  expect(approximateWorkflowEdgeStroke({...options,geometry:loop}).status).toBe('approximate');
  const singular:RouteGeometry={start:{x:0,y:0},segments:[{type:'Q',control:{x:0,y:0},to:{x:20,y:0}}]};
  expect(approximateWorkflowEdgeStroke({...options,geometry:singular}).status).toBe('unresolved');
  expect(approximateWorkflowEdgeStroke({...options,linecap:'round'}).status).toBe('unresolved');
  expect(approximateWorkflowEdgeStroke({...options,geometry:{start:{x:0,y:0},segments:[{type:'L',to:{x:1,y:0}},{type:'L',to:{x:1,y:1}}]}}).status).toBe('unresolved');
  expect(approximateWorkflowEdgeStroke({...options,geometry:{start:{x:1e16,y:0},segments:[{type:'L',to:{x:1e16+10,y:1}}]}}).status).toBe('unresolved');
});
