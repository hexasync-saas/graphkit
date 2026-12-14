import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowSourceSelectionPolicy, planWorkflowSourceSelection } from '../source-selection.js';

const graph=()=>({nodes:[{id:'a',selected:true},{id:'b'},{id:'c',selected:false}],edges:[{id:'e',source:'a',target:'b',selected:true}]});
it('plans both source notifications in collection order, including empty changes',()=>{
  expect(planWorkflowSourceSelection(graph(),'nodes',['b'],false)).toEqual([{collection:'nodes',changes:[{id:'a',type:'select',selected:false},{id:'b',type:'select',selected:true}]},{collection:'edges',changes:[{id:'e',type:'select',selected:false}]}]);
  expect(planWorkflowSourceSelection({nodes:[],edges:[]},'edges',[],false)).toEqual([{collection:'edges',changes:[]},{collection:'nodes',changes:[]}]);
  expect(planWorkflowSourceSelection(graph(),'nodes',['a','missing','a'],true)).toEqual([{collection:'nodes',changes:[{id:'a',type:'select',selected:true},{id:'a',type:'select',selected:true},{id:'missing',type:'select',selected:true}]}]);
});
it('forwards source notifications while controlled graph remains host-owned',()=>{
  const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const events:unknown[]=[];const policy=createWorkflowSourceSelectionPolicy(state,{managed:{nodes:true,edges:true},onNodesChange:changes=>events.push(['nodes',changes]),onEdgesChange:changes=>events.push(['edges',changes])});
  expect(policy.selectEdges(['e'])).toBe('apply-requested');expect(events).toEqual([['edges',[]],['nodes',[{id:'a',type:'select',selected:false}]]]);expect(state.getNode('a')?.selected).toBe(true);expect(state.getEdge('e')?.selected).toBe(true);state.destroy();
});
it('sends the second notification but does not apply it after reentrant host changes',()=>{
  const state=createGraphState(graph());const events:string[]=[];const policy=createWorkflowSourceSelectionPolicy(state,{managed:{nodes:true,edges:true},onNodesChange:()=>{events.push('nodes');state.updateEdge('e',{selected:false});},onEdgesChange:()=>events.push('edges')});
  expect(policy.selectNodes(['b'])).toBe('superseded');expect(events).toEqual(['nodes','edges']);expect(state.getNode('b')?.selected).toBeUndefined();expect(state.getEdge('e')?.selected).toBe(false);state.destroy();
});
it('rejects nested selection and remains usable after listener failure',()=>{
  const state=createGraphState(graph());let nested=true;const policy=createWorkflowSourceSelectionPolicy(state,{onNodesChange:()=>{if(nested){nested=false;policy.selectEdges(['e']);}}});
  expect(()=>policy.selectNodes(['a'])).toThrow('already in progress');expect(policy.selectNodes(['a'])).toBe('dispatched');state.destroy();expect(()=>policy.selectNodes(['a'])).toThrow();
});
it('uses captured selection indexes in graph order without cloning the graph for unmanaged box updates',()=>{
  const state=createGraphState(graph());const snapshot=vi.spyOn(state,'getSnapshot');const events:unknown[]=[];const policy=createWorkflowSourceSelectionPolicy(state,{onNodesChange:changes=>events.push(['nodes',changes]),onEdgesChange:changes=>events.push(['edges',changes])});
  expect(policy.replaceBox(['c','b','missing'],['e'],true,true)).toBe('dispatched');expect(snapshot).not.toHaveBeenCalled();expect(events).toEqual([['nodes',[{id:'a',type:'select',selected:false},{id:'b',type:'select',selected:true},{id:'c',type:'select',selected:true}]],['edges',[]]]);
  state.sync({nodes:[{id:'c'},{id:'a',selected:true},{id:'b'}],edges:graph().edges});events.length=0;policy.replaceBox(['b','c'],[],true,true);expect(events).toEqual([['nodes',[{id:'c',type:'select',selected:true},{id:'a',type:'select',selected:false},{id:'b',type:'select',selected:true}]],['edges',[{id:'e',type:'select',selected:false}]]]);state.destroy();
});
it('uses the captured state for notifications if reading requested IDs reentrantly syncs the graph',()=>{
  const state=createGraphState(graph());const events:unknown[]=[];const policy=createWorkflowSourceSelectionPolicy(state,{managed:{nodes:true},onNodesChange:changes=>events.push(changes)});const ids=['b'];let changed=false;Object.defineProperty(ids,0,{enumerable:true,get(){if(!changed){changed=true;state.sync({nodes:[{id:'a'},{id:'b',selected:true},{id:'c'}],edges:graph().edges});}return 'b';}});
  expect(policy.replaceBox(ids,[],true,false)).toBe('superseded');expect(events).toEqual([[{id:'a',type:'select',selected:false},{id:'b',type:'select',selected:true}]]);expect(state.getNode('b')?.selected).toBe(true);state.destroy();
});
it.each([false,true])('keeps indexed and snapshot paths equivalent when the host reenters, fallback=%s',fallback=>{
  const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const events:unknown[]=[];const adapter=fallback?{...state,captureRevision:undefined}:state;
  const policy=createWorkflowSourceSelectionPolicy(adapter,{managed:{nodes:true,edges:true},onNodesChange:changes=>{events.push(['nodes',changes]);state.sync({nodes:graph().nodes,edges:[{...graph().edges[0]!,selected:false}]});},onEdgesChange:changes=>events.push(['edges',changes])});
  expect(policy.replaceBox(['b'],[],true,true)).toBe('superseded');expect(events).toEqual([['nodes',[{id:'a',type:'select',selected:false},{id:'b',type:'select',selected:true}]],['edges',[{id:'e',type:'select',selected:false}]]]);expect(state.getEdge('e')?.selected).toBe(false);expect(state.getNode('b')?.selected).toBeUndefined();state.destroy();
});
it('keeps captured selection history detached across graph sync and invalidates it on disposal',()=>{
  const state=createGraphState(graph());const token=state.captureRevision!();state.sync({nodes:[{id:'b'},{id:'a',selected:true},{id:'c'}],edges:graph().edges});expect(token.isCurrent()).toBe(false);expect(token.isCollectionUnchanged('nodes')).toBe(false);expect(token.isCollectionUnchanged('edges')).toBe(true);expect(token.getSelectionChanges!('nodes',['b'])).toEqual([{id:'a',type:'select',selected:false},{id:'b',type:'select',selected:true}]);state.destroy();expect(()=>token.isCurrent()).toThrow();expect(()=>token.getSelectionChanges!('nodes',[])).toThrow();
});
it('matches source equality for selected false, undefined and non-boolean host records',()=>{
  const state=createGraphState({nodes:[{id:'zero',selected:0 as unknown as boolean},{id:'nil',selected:null as unknown as boolean},{id:'off',selected:false},{id:'missing'}],edges:[]});const events:unknown[]=[];const policy=createWorkflowSourceSelectionPolicy(state,{onNodesChange:changes=>events.push(changes)});
  expect(policy.replaceBox([],[],true,false)).toBe('dispatched');expect(events).toEqual([[{id:'zero',type:'select',selected:false},{id:'nil',type:'select',selected:false}]]);state.destroy();
});
