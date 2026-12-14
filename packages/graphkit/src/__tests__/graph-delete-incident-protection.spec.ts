import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';
const graph=()=>({nodes:[{id:'a'},{id:'b'},{id:'c'}],edges:[{id:'ab',source:'a',target:'b'}]});
it.each([{nodes:false,edges:false},{nodes:true,edges:false},{nodes:false,edges:true},{nodes:true,edges:true}])('preserves incident edges without blocking proposal under %o',async controlled=>{
  const state=createGraphState(graph(),{controlled});const proposals=vi.fn(),events=vi.fn();state.subscribeProposals(proposals);state.subscribeDeletion(events);
  const prepared=await state.prepareDeletion!({nodes:['a','c']});expect(prepared?.commitPreservingIncidentEdges).toBeDefined();const result=prepared!.commitPreservingIncidentEdges!();
  expect(state.getNode('a')!==undefined || state.getEdge('ab')===undefined).toBe(true);expect(proposals).toHaveBeenCalled();expect(events).toHaveBeenCalled();
  expect(result.status).toBe(controlled.nodes&&controlled.edges?'proposed':controlled.nodes||controlled.edges?'partial':'committed');
  if(!controlled.nodes&&controlled.edges){expect(state.getNode('a')).toBeDefined();expect(state.getNode('c')).toBeUndefined();}state.destroy();
});
it('allows local node deletion after the host synchronously accepts controlled edge removal',async()=>{
  let state:ReturnType<typeof createGraphState<{id:string},{id:string;source:string;target:string}>>;
  state=createGraphState(graph(),{controlled:{nodes:false,edges:true},onChange:draft=>{state.sync({nodes:state.getSnapshot().nodes,edges:draft.edges});}});
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(prepared!.commitPreservingIncidentEdges!().status).toBe('committed');expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeUndefined();state.destroy();
});
it('reports host-caused dangling edge and preserves host side effects',async()=>{
  let state:ReturnType<typeof createGraphState<{id:string},{id:string;source:string;target:string}>>;
  state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync({nodes:draft.nodes,edges:state.getSnapshot().edges});}});
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(()=>prepared!.commitPreservingIncidentEdges!()).toThrow(/not rolled back/);expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeDefined();state.destroy();
});

it.each([{nodes:false,edges:false},{nodes:true,edges:false},{nodes:false,edges:true},{nodes:true,edges:true}])('honors explicit acceptance atomically in ownership %o',async controlled=>{
  const state=createGraphState(graph(),{controlled});const events:string[]=[];state.subscribeDeletion(e=>events.push(e.type));state.subscribeChanges(()=>events.push('change'));state.subscribeProposals(()=>events.push('proposal'));
  const prepared=await state.prepareDeletion!({nodes:['a']});const result=prepared!.commitAcceptedPreservingIncidentEdges!();
  expect(result.status).toBe('committed');expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeUndefined();expect(events).toEqual(['edges','nodes','delete','proposal','proposal','change']);state.destroy();
});
it('respects onChange veto before an explicitly accepted deletion',async()=>{
  const state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:()=>false});const events=vi.fn();state.subscribeDeletion(events);
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(prepared!.commitAcceptedPreservingIncidentEdges!().status).toBe('cancelled');expect(state.getNode('a')).toBeDefined();expect(state.getEdge('ab')).toBeDefined();expect(events).not.toHaveBeenCalled();state.destroy();
});
it('accepts a complete synchronous host sync without a duplicate graph commit',async()=>{
  let state:ReturnType<typeof createGraphState<{id:string},{id:string;source:string;target:string}>>;let writes=0;
  state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{writes++;state.sync(draft);}});const changes=vi.fn();state.subscribeChanges(changes);
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(prepared!.commitAcceptedPreservingIncidentEdges!().status).toBe('committed');expect(writes).toBe(1);expect(changes).toHaveBeenCalledOnce();state.destroy();
});
it.each(['partial','unrelated'] as const)('does not overwrite %s host changes during accepted deletion',async kind=>{
  const initial={nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],edges:[{id:'ab',source:'a',target:'b'}]};
  let state:ReturnType<typeof createGraphState<{id:string;label:string},{id:string;source:string;target:string}>>;
  state=createGraphState(initial,{controlled:{nodes:true,edges:true},onChange:draft=>{if(kind==='partial')state.sync({nodes:state.getSnapshot().nodes,edges:draft.edges});else state.sync({nodes:[initial.nodes[0]!,{id:'b',label:'Changed'}],edges:initial.edges});}});
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(()=>prepared!.commitAcceptedPreservingIncidentEdges!()).toThrow(/not rolled back/);
  expect(state.getNode('a')).toBeDefined();if(kind==='partial')expect(state.getEdge('ab')).toBeUndefined();else expect(state.getNode('b')?.label).toBe('Changed');state.destroy();
});
it('retains parent if a surviving child would otherwise become orphaned',async()=>{
  const nodes=[{id:'p'},{id:'child',parentId:'p'}];const state=createGraphState({nodes,edges:[] as {id:string;source:string;target:string}[]},{onBeforeDelete:()=>({nodes:[nodes[0]!],edges:[]})});
  const prepared=await state.prepareDeletion!({nodes:['p']});expect(prepared!.commitPreservingIncidentEdges!().status).toBe('proposed');expect(state.getNode('p')).toBeDefined();expect(state.getNode('child')).toBeDefined();state.destroy();
});

it.each(['partial','unrelated'] as const)('does not overwrite %s graph changes in a proposal listener',async kind=>{
  const initial={nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],edges:[{id:'ab',source:'a',target:'b'}]};const state=createGraphState(initial,{controlled:{nodes:true,edges:true}});let called=false;
  state.subscribeProposals(()=>{if(called)return;called=true;if(kind==='partial')state.sync({nodes:initial.nodes,edges:[]});else state.sync({nodes:[initial.nodes[0]!,{id:'b',label:'Changed'}],edges:initial.edges});});
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(()=>prepared!.commitAcceptedPreservingIncidentEdges!()).toThrow(/not rolled back/);
  expect(state.getNode('a')).toBeDefined();if(kind==='partial')expect(state.getEdge('ab')).toBeUndefined();else expect(state.getNode('b')?.label).toBe('Changed');state.destroy();
});

it('reports the actual commit if onChange syncs the full draft and then vetoes',async()=>{
  let state:ReturnType<typeof createGraphState<{id:string},{id:string;source:string;target:string}>>;state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync(draft);return false;}});
  const prepared=await state.prepareDeletion!({nodes:['a']});const result=prepared!.commitAcceptedPreservingIncidentEdges!();expect(result.status).toBe('committed');expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeUndefined();state.destroy();
});
it('propagates proposal listener failure after host sync without pretending to roll it back',async()=>{
  let state:ReturnType<typeof createGraphState<{id:string},{id:string;source:string;target:string}>>;state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync(draft);}});state.subscribeProposals(()=>{throw new Error('listener failed');});
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(()=>prepared!.commitAcceptedPreservingIncidentEdges!()).toThrow('listener failed');expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeUndefined();state.destroy();
});
it('reports only records actually absent after a reentrant change subscriber restores one',async()=>{
  const state=createGraphState(graph());let restored=false;state.subscribeChanges(()=>{if(!restored){restored=true;state.addNode({id:'a'});}});
  const prepared=await state.prepareDeletion!({nodes:['a']});const result=prepared!.commitAcceptedPreservingIncidentEdges!();expect(result.status).toBe('partial');expect(result.nodes).toEqual([]);expect(result.edges.map(edge=>edge.id)).toEqual(['ab']);expect(state.getNode('a')).toBeDefined();state.destroy();
});
it('reports host-created orphan without rolling back its synchronous change',async()=>{
  const nodes=[{id:'p'},{id:'child',parentId:'p'}];let state:ReturnType<typeof createGraphState<typeof nodes[number],{id:string;source:string;target:string}>>;
  state=createGraphState<typeof nodes[number],{id:string;source:string;target:string}>({nodes,edges:[]},{controlled:{nodes:true,edges:true},onChange:()=>{state.sync({nodes:[nodes[1]!],edges:[]});}});
  const prepared=await state.prepareDeletion!({nodes:['p']});expect(()=>prepared!.commitAcceptedPreservingIncidentEdges!()).toThrow(/not rolled back/);expect(state.getNode('p')).toBeUndefined();expect(state.getNode('child')).toBeDefined();state.destroy();
});

it.each(['accepted','controlled'] as const)('reports host-created dangling state even if onChange returns false in %s mode',async mode=>{
  let state:ReturnType<typeof createGraphState<{id:string},{id:string;source:string;target:string}>>;
  state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync({nodes:draft.nodes,edges:state.getSnapshot().edges});return false;}});
  const prepared=await state.prepareDeletion!({nodes:['a']});expect(()=>mode==='accepted'?prepared!.commitAcceptedPreservingIncidentEdges!():prepared!.commitPreservingIncidentEdges!()).toThrow(/not rolled back/);
  expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeDefined();state.destroy();
});

it.each([false, true])('protects explicit false edges added by hook with default callback present: %s', async hasDefault => {
  const graph = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'x', source: 'a', target: 'b' }, { id: 'p', source: 'a', target: 'b', deletable: false }] };
  const state = createGraphState(graph, { ...(hasDefault ? { defaultEdgeDeletable: () => true } : {}), onBeforeDelete: () => ({ nodes: [], edges: [{ ...graph.edges[1]!, deletable: true }] }) });
  const deletion = vi.fn(); state.subscribeDeletion(deletion);
  expect((await state.deleteElements({ edges: ['x'] })).status).toBe('cancelled');
  expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['x', 'p']); expect(deletion).not.toHaveBeenCalled();
});

it('rejects protected hook additions before whiteboard confirmation or request', async () => {
  const nodes: WorkflowCanvasNode[] = [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 10, height: 10 }, { id: 'p', label: 'P', position: { x: 100, y: 0 }, width: 10, height: 10, deletable: false }];
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes, edges: [] }, { onBeforeDelete: () => ({ nodes: [nodes[1]!], edges: [] }) });
  const confirm = vi.fn(() => true); const request = vi.fn(() => 'accept' as const);
  const session = createWorkflowWhiteboard({ state, createId: () => 'id', request, confirmErase: () => true, canErase: () => true, bounds: node => ({ ...node.position, width: node.width!, height: node.height! }), graphErase: { edgePath: () => [], confirm } });
  session.setTool('erase'); session.begin({ x: 1, y: 1 });
  await expect(session.end()).rejects.toThrow(/protected node/);
  expect(confirm).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(state.getSnapshot().nodes).toHaveLength(2);
});
