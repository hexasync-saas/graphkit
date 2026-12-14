import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowExternalState } from '../external-state.js';

it('distinguishes local edits and accepted local sync from remote updates', () => {
  const state=createGraphState({nodes:[{id:'a',value:0}],edges:[]}); const send=vi.fn(); const bridge=createWorkflowExternalState(state,{onLocalChange:send});
  bridge.applyRemote({nodes:[{id:'a',value:1}],edges:[]}); expect(send).not.toHaveBeenCalled();
  state.updateNode('a',{value:2}); state.sync({nodes:[{id:'a',value:3}],edges:[]});
  expect(send.mock.calls.map(call=>call[0].after.nodes[0].value)).toEqual([2,3]); bridge.dispose(); state.updateNode('a',{value:4}); expect(send).toHaveBeenCalledTimes(2); state.destroy();
});

it('does not echo remote updates queued by a reentrant local listener', () => {
  const state=createGraphState({nodes:[{id:'a',value:0}],edges:[]}); const send=vi.fn(); const bridge=createWorkflowExternalState(state,{onLocalChange:send});
  state.subscribeChanges(event=>{if(event.after.nodes[0]!.value===1) bridge.applyRemote({nodes:[{id:'a',value:2}],edges:[]});});
  state.updateNode('a',{value:1}); expect(send).toHaveBeenCalledTimes(1); expect(state.getNode('a')?.value).toBe(2); bridge.dispose(); state.destroy();
});

it('reports mixed remote and local sources instead of dropping a coalesced local edit', () => {
  type Node={id:string;value:number}; type Edge={id:string;source:string;target:string};
  let bridge:ReturnType<typeof createWorkflowExternalState<Node,Edge>>;
  const state=createGraphState<Node,Edge>({nodes:[{id:'a',value:0}],edges:[]},{controlled:{nodes:true,edges:false},onChange:draft=>{bridge.applyRemote({nodes:draft.nodes,edges:[]});}});
  const send=vi.fn(); bridge=createWorkflowExternalState(state,{onLocalChange:send});
  state.batch(draft=>{draft.nodes[0]!.value=2;draft.edges.push({id:'e',source:'a',target:'a'});});
  expect(send).toHaveBeenCalledOnce(); expect(send.mock.calls[0]![1]).toEqual({includesRemote:true}); expect(state.getSnapshot().edges).toHaveLength(1); bridge.dispose(); state.destroy();
});

it('keeps independent transport ownership through disconnect and reconnect', () => {
  const state = createGraphState({nodes:[{id:'a',value:0}],edges:[]});
  const sendA = vi.fn(); const sendB = vi.fn(); const a = createWorkflowExternalState(state,{onLocalChange:sendA});
  let b = createWorkflowExternalState(state,{onLocalChange:sendB});
  try {
    a.applyRemote({nodes:[{id:'a',value:1}],edges:[]});
    expect(sendA).not.toHaveBeenCalled(); expect(sendB).toHaveBeenCalledOnce();
    b.dispose(); state.updateNode('a',{value:2}); expect(sendA).toHaveBeenCalledOnce(); expect(sendB).toHaveBeenCalledOnce();
    b = createWorkflowExternalState(state,{onLocalChange:sendB});
    b.applyRemote({nodes:[{id:'a',value:3}],edges:[]});
    expect(sendA).toHaveBeenCalledTimes(2); expect(sendB).toHaveBeenCalledOnce();
    state.updateNode('a',{value:4}); expect(sendA).toHaveBeenCalledTimes(3); expect(sendB).toHaveBeenCalledTimes(2);
  } finally { a.dispose(); b.dispose(); state.destroy(); }
});

it('propagates transport callback errors without rolling back the committed graph and continues after recovery', () => {
  const state = createGraphState({nodes:[{id:'a',value:0}],edges:[]}); const error = new Error('transport unavailable');
  const send = vi.fn().mockImplementationOnce(() => { throw error; }); const bridge = createWorkflowExternalState(state,{onLocalChange:send});
  try {
    expect(() => state.updateNode('a',{value:1})).toThrow(error); expect(state.getNode('a')?.value).toBe(1);
    state.updateNode('a',{value:2}); expect(send).toHaveBeenCalledTimes(2); expect(state.getNode('a')?.value).toBe(2);
  } finally { bridge.dispose(); state.destroy(); }
});
