import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { cutWorkflowSelection } from '../clipboard.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

function graph() { return {nodes:[{id:'a',label:'A',position:{x:0,y:0},data:{n:1}},{id:'b',label:'B',position:{x:1,y:0},data:{n:2}}] as WorkflowCanvasNode[],edges:[] as WorkflowCanvasEdge[]}; }
const cut = (state: ReturnType<typeof createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>>) => cutWorkflowSelection(state,{writeText:async()=>{}},{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'});
it('keeps untouched source identities when accepting a cut without host sync',async()=>{
  const state=createGraphState(graph(),{dataIdentity:'source',controlled:{nodes:true,edges:true}});const before=state.getDataIdentity!('nodes','b');const identity=vi.fn();state.subscribeDataIdentities!(identity);
  expect(await cut(state)).toBe('committed');expect(state.getDataIdentity!('nodes','b')).toEqual(before);expect(identity).toHaveBeenCalledOnce();expect(identity).toHaveBeenCalledWith({nodes:['a'],edges:[]});state.destroy();
});
it('accepts the host full graph sync while retaining new equal-valued source identities',async()=>{
  let state:ReturnType<typeof createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>>;let writes=0;
  state=createGraphState(graph(),{dataIdentity:'source',controlled:{nodes:true,edges:true},onChange:draft=>{writes++;state.sync({...draft,nodes:draft.nodes.map(node=>({...node,data:{...(node.data as object)}}))});}});
  const before=state.getDataIdentity!('nodes','b')!;const changes=vi.fn(),identity=vi.fn();state.subscribeChanges(changes);state.subscribeDataIdentities!(identity);
  expect(await cut(state)).toBe('committed');const after=state.getDataIdentity!('nodes','b')!;expect(after.data).not.toBe(before.data);expect(after.record).not.toBe(before.record);expect(writes).toBe(1);expect(changes).toHaveBeenCalledOnce();expect(identity).toHaveBeenCalledOnce();expect(identity).toHaveBeenCalledWith({nodes:['a','b'],edges:[]});state.destroy();
});
it('rejects a host sync of the old graph with fresh identities without overwriting it',async()=>{
  const initial=graph();let state:ReturnType<typeof createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>>;
  state=createGraphState(initial,{dataIdentity:'source',controlled:{nodes:true,edges:true},onChange:()=>{state.sync({nodes:initial.nodes.map(node=>({...node,data:{...(node.data as object)}})),edges:[]});}});
  const before=state.getDataIdentity!('nodes','b')!;await expect(cut(state)).rejects.toThrow(/host changes were not rolled back/);
  expect(state.getNode('a')).toBeDefined();expect(state.getDataIdentity!('nodes','b')!.data).not.toBe(before.data);state.destroy();
});
it('retains a later equal-valued source sync from a proposal listener and publishes once',async()=>{
  let state:ReturnType<typeof createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>>;state=createGraphState(graph(),{dataIdentity:'source',controlled:{nodes:true,edges:true},onChange:draft=>state.sync(draft)});
  const before=state.getDataIdentity!('nodes','b')!;const changes=vi.fn(),identity=vi.fn();let called=false;state.subscribeChanges(changes);state.subscribeDataIdentities!(identity);
  state.subscribeProposals(()=>{if(called)return;called=true;const current=state.getSnapshot();state.sync({...current,nodes:current.nodes.map(node=>({...node,data:{...(node.data as object)}}))});});
  expect(await cut(state)).toBe('committed');expect(state.getDataIdentity!('nodes','b')!.data).not.toBe(before.data);expect(changes).toHaveBeenCalledOnce();expect(identity).toHaveBeenCalledOnce();expect(identity).toHaveBeenCalledWith({nodes:['a','b'],edges:[]});state.destroy();
});
