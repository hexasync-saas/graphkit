import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';

it('keeps host source attribution through reentrant queued commits', () => {
  const state=createGraphState({nodes:[{id:'a',value:0}],edges:[]}); const remote=Symbol('remote'); const received:{source:unknown; value:number}[]=[]; let requested=false;
  state.subscribeChanges(()=>{ if(!requested) {requested=true;state.sync({nodes:[{id:'a',value:2}],edges:[]},{source:remote});} });
  state.subscribeChanges(event=>received.push({source:event.sources, value:event.after.nodes[0]!.value}));
  state.updateNode('a',{value:1});
  expect(received).toEqual([{source:[undefined],value:1},{source:[remote],value:2}]); state.destroy();
});

it('retains both origins when a controlled host sync and local mutation coalesce', () => {
  const remote=Symbol('remote'); let state:ReturnType<typeof createGraphState<{id:string;value:number},{id:string;source:string;target:string}>>;
  state=createGraphState<{id:string;value:number},{id:string;source:string;target:string}>({nodes:[{id:'a',value:0}],edges:[]},{controlled:{nodes:true,edges:false},onChange: draft=>{state.sync({nodes:draft.nodes,edges:[]},{source:remote});}});
  const events: unknown[]=[]; state.subscribeChanges(event=>events.push(event.sources));
  state.batch(draft=>{draft.nodes[0]!.value=2;draft.edges.push({id:'e',source:'a',target:'a'});});
  expect(events).toEqual([[remote,undefined]]); expect(state.getSnapshot().edges).toHaveLength(1); state.destroy();
});
