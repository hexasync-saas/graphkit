import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowHistory } from '../history.js';
import { createWorkflowWhiteboard, type WorkflowWhiteboardOptions } from '../whiteboard.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

function setup(controlled = { nodes: false, edges: false }, extra: Partial<WorkflowWhiteboardOptions> = {}) {
  const nodes: WorkflowCanvasNode[] = [{id:'a',label:'A',position:{x:1,y:1},width:2,height:2}];
  const edges: WorkflowCanvasEdge[] = [{id:'loop',source:'a',target:'a',selected:true}];
  const state = createGraphState({nodes,edges}, {controlled});
  const session = createWorkflowWhiteboard({state, bounds: () => ({x:1,y:1,width:2,height:2}), createId: () => 'new', request: () => 'accept', confirmErase: () => true, ...extra});
  return {state,session};
}
function lasso(session: ReturnType<typeof setup>['session']) { session.setTool('lasso'); session.begin({x:0,y:0}); session.move({x:8,y:0}); session.move({x:8,y:8}); session.move({x:0,y:8}); return session.end(); }
describe('whiteboard host apply', () => {
  it.each([{nodes:false,edges:false},{nodes:true,edges:false},{nodes:false,edges:true},{nodes:true,edges:true}])('lets host propose under ownership %o', async controlled => {
    let received: unknown; const apply = vi.fn(plan => { received = plan; return 'proposed' as const; });
    const {state,session} = setup(controlled,{apply}); const before=state.getSnapshot();
    expect(await lasso(session)).toBe('proposed'); expect(state.getSnapshot()).toEqual(before); expect(apply).toHaveBeenCalledOnce();
    expect(received).toMatchObject({before,after:{nodes:[{id:'a',selected:true}],edges:[{id:'loop',selected:false}]}}); session.dispose();state.destroy();
  });
  it.each(['reject','defer'] as const)('does not call host apply when request returns %s', async decision => {
    const apply = vi.fn(() => 'proposed' as const); const {state,session} = setup(undefined,{request:()=>decision,apply});
    expect(await lasso(session)).toBe(decision==='reject'?'cancelled':'proposed'); expect(apply).not.toHaveBeenCalled();session.dispose();state.destroy();
  });
  it('keeps legacy explicit accept behavior even for controlled state when no apply is supplied', async () => {
    const {state,session}=setup({nodes:true,edges:true}); expect(await lasso(session)).toBe('committed'); expect(state.getNode('a')?.selected).toBe(true);session.dispose();state.destroy();
  });
  it('rejects false success and detaches host plans', async () => {
    const {state,session}=setup(undefined,{apply: plan => { plan.after.nodes[0]!.label='mutated'; return 'committed'; }});
    await expect(lasso(session)).rejects.toThrow(/without applying/); expect(state.getNode('a')?.label).toBe('A');session.dispose();state.destroy();
  });
  it('preserves partial local commits in history', async () => {
    const nodes: WorkflowCanvasNode[] = [{id:'a',label:'A',position:{x:1,y:1}},{id:'b',label:'B',position:{x:1,y:1}}];
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]},{controlled:{nodes:false,edges:true}}); const history=createWorkflowHistory(state);
    const session=createWorkflowWhiteboard({state,bounds:()=>({x:1,y:1,width:2,height:2}),canErase:()=>true,createId:()=> 'new',confirmErase:()=>true,request:()=> 'accept',apply: () => { state.removeNode('a'); return 'partial'; },transact: op => {history.begin(); const result=op(); if(result==='partial'||result==='committed') history.commit();else history.cancel();return result;}});
    session.setTool('erase'); session.begin({x:1,y:1}); expect(await session.end()).toBe('partial'); expect(state.getNode('a')).toBeUndefined(); expect(state.getNode('b')).toBeDefined();
    expect(history.undo(()=> 'accept')).toBe('committed');expect(state.getNode('a')).toBeDefined();session.dispose();history.dispose();state.destroy();
  });
  it('keeps prepared graph erase events and does not call apply', async () => {
    const apply=vi.fn(()=> 'proposed' as const), beforeDelete=vi.fn(()=>true);
    const nodes: WorkflowCanvasNode[]=[{id:'a',label:'A',position:{x:1,y:1}}]; const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]},{onBeforeDelete:beforeDelete});
    const session=createWorkflowWhiteboard({state,bounds:()=>({x:1,y:1,width:1,height:1}),createId:()=> 'x',confirmErase:()=>true,canErase:()=>true,request:()=> 'accept',apply,graphErase:{confirm:()=>true}});
    session.setTool('erase');session.begin({x:1,y:1});expect(await session.end()).toBe('committed');expect(beforeDelete).toHaveBeenCalledOnce();expect(apply).not.toHaveBeenCalled();session.dispose();state.destroy();
  });
});

it('does not call host apply after a request cancels the active gesture', async () => {
  const apply=vi.fn(()=> 'proposed' as const); let session!: ReturnType<typeof setup>['session'];
  const result=setup(undefined,{request:()=>{ session.cancel(); return 'accept'; },apply}); session=result.session;
  expect(await lasso(session)).toBe('cancelled');expect(apply).not.toHaveBeenCalled();session.dispose();result.state.destroy();
});

it.each([{nodes:false,edges:false},{nodes:true,edges:false},{nodes:false,edges:true},{nodes:true,edges:true}])('uses actual graph proposals for mixed ownership %o', async controlled => {
  let state!: ReturnType<typeof setup>['state'];
  const result=setup(controlled,{apply: () => {
    state.proposeChanges({nodes:[{type:'select',id:'a',selected:true}],edges:[{type:'select',id:'loop',selected:false}]});
    return controlled.nodes && controlled.edges ? 'proposed' : controlled.nodes || controlled.edges ? 'partial' : 'committed';
  }}); state=result.state; const proposals=vi.fn();state.subscribeProposals(proposals);
  const expected=controlled.nodes&&controlled.edges?'proposed':controlled.nodes||controlled.edges?'partial':'committed';
  expect(await lasso(result.session)).toBe(expected);expect(state.getNode('a')?.selected).toBe(controlled.nodes?undefined:true);expect(state.getEdge('loop')?.selected).toBe(controlled.edges?true:false);
  if(controlled.nodes||controlled.edges) expect(proposals).toHaveBeenCalled(); result.session.dispose();state.destroy();
});

it('rejects partial when only an unrelated field changes and does not pretend to undo host side effects', async () => {
  let state!: ReturnType<typeof setup>['state'];const result=setup(undefined,{apply:()=>{state.updateNode('a',{label:'Unrelated'});return 'partial';}});state=result.state;
  await expect(lasso(result.session)).rejects.toThrow(/outside its planned changes/);expect(state.getNode('a')?.label).toBe('Unrelated');result.session.dispose();state.destroy();
});

it('rejects extra record edits alongside an otherwise planned partial result', async () => {
  let state!: ReturnType<typeof setup>['state'];const result=setup(undefined,{apply:()=>{state.updateNode('a',{selected:true,label:'Unrelated'});return 'partial';}});state=result.state;
  await expect(lasso(result.session)).rejects.toThrow(/outside its planned changes/);expect(state.getNode('a')?.label).toBe('Unrelated');result.session.dispose();state.destroy();
});

it('accepts planned partial selection when nodes share metadata', async () => {
  const shared={note:'same'};const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',position:{x:1,y:1},data:shared},{id:'b',label:'B',position:{x:2,y:2},data:shared}];
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});const session=createWorkflowWhiteboard({state,bounds:()=>({x:1,y:1,width:2,height:2}),createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,apply:()=>{state.updateNode('a',{selected:true});return 'partial';}});
  expect(await lasso(session)).toBe('partial');expect(state.getNode('a')?.selected).toBe(true);session.dispose();state.destroy();
});

it('rejects unplanned changes to shared metadata identity during partial apply', async () => {
  const shared={note:'same'};const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',position:{x:1,y:1},data:shared},{id:'b',label:'B',position:{x:2,y:2},data:shared}];
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});const session=createWorkflowWhiteboard({state,bounds:()=>({x:1,y:1,width:2,height:2}),createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,apply:()=>{const graph=state.getSnapshot();graph.nodes[0]!.selected=true;graph.nodes[1]!.data={note:'same'};state.sync(graph);return 'partial';}});
  await expect(lasso(session)).rejects.toThrow(/outside its planned changes/);session.dispose();state.destroy();
});

it('rejects unplanned record reorder during partial apply', async () => {
  const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',position:{x:1,y:1}},{id:'b',label:'B',position:{x:2,y:2}}];
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});const session=createWorkflowWhiteboard({state,bounds:()=>({x:1,y:1,width:2,height:2}),createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,apply:()=>{const graph=state.getSnapshot();graph.nodes[0]!.selected=true;graph.nodes.reverse();state.sync(graph);return 'partial';}});
  await expect(lasso(session)).rejects.toThrow(/outside its planned changes/);session.dispose();state.destroy();
});

it('rejects reentrant graph mutation while validating a host partial snapshot', async () => {
  let armed=false;let state!: ReturnType<typeof setup>['state'];class HostMetadata {}
  const host=new Proxy(new HostMetadata(),{getPrototypeOf(target){if(armed){armed=false;state.updateNode('a',{label:'Reentered'});}return Reflect.getPrototypeOf(target);}});
  const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',position:{x:1,y:1},data:{host}},{id:'b',label:'B',position:{x:2,y:2}}];
  state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});
  const session=createWorkflowWhiteboard({state,bounds:()=>({x:1,y:1,width:2,height:2}),createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,apply:()=>{state.updateNode('a',{selected:true});armed=true;return 'partial';}});
  await expect(lasso(session)).rejects.toThrow(/Graph changed|outside its planned changes/);expect(state.getNode('a')?.label).toBe('Reentered');session.dispose();state.destroy();
});
