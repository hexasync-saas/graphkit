import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
type Node={id:string};type Edge={id:string;source:string;target:string};
const graph=()=>({nodes:[{id:'a'},{id:'b'}],edges:[{id:'e',source:'a',target:'b'}]});
it('reports actual committed removals when host synchronizes the draft then vetoes',async()=>{
 let state!:ReturnType<typeof createGraphState<Node,Edge>>;state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync(draft);return false;}});const events:string[]=[];state.subscribeDeletion(event=>events.push(event.type));
 try{const result=await state.deleteElements({nodes:['a']});expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('e')).toBeUndefined();expect(result.status).toBe('committed');expect(result.nodes.map(n=>n.id)).toEqual(['a']);expect(result.edges.map(e=>e.id)).toEqual(['e']);expect(events).toEqual([]);}finally{state.destroy();}
});
it('reports partial actual removal when host synchronizes only nodes then vetoes',async()=>{
 let state!:ReturnType<typeof createGraphState<Node,Edge>>;state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync({nodes:draft.nodes,edges:graph().edges});return false;}});
 try{const result=await state.deleteElements({nodes:['a']});expect(result.status).toBe('partial');expect(result.nodes.map(n=>n.id)).toEqual(['a']);expect(result.edges).toEqual([]);expect(state.getEdge('e')).toBeDefined();}finally{state.destroy();}
});
it('propagates the original host exception while preserving changes host already synchronized',async()=>{
 const error=new Error('host failed');let state!:ReturnType<typeof createGraphState<Node,Edge>>;state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync(draft);throw error;}});const events:string[]=[];state.subscribeDeletion(event=>events.push(event.type));
 try{await expect(state.deleteElements({nodes:['a']})).rejects.toBe(error);expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('e')).toBeUndefined();expect(events).toEqual([]);}finally{state.destroy();}
});
it('emits no deletion events or state changes when host vetoes without sync',async()=>{
 const state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:()=>false});const events:string[]=[];state.subscribeDeletion(event=>events.push(event.type));
 try{const result=await state.deleteElements({nodes:['a']});expect(result.status).toBe('cancelled');expect(state.getSnapshot()).toEqual(graph());expect(events).toEqual([]);}finally{state.destroy();}
});
it('captures actual controlled acceptance timing relative to deletion notifications',async()=>{
 let state!:ReturnType<typeof createGraphState<Node,Edge>>;const order:string[]=[];state=createGraphState(graph(),{controlled:{nodes:true,edges:true},onChange:draft=>{order.push('host-sync');state.sync(draft);}});state.subscribeDeletion(event=>order.push(`${event.type}:${state.getNode('a')?'present':'absent'}`));
 try{await state.deleteElements({nodes:['a']});// onChange is also a veto hook, so synchronous host sync precedes proposed events.
 expect(order).toEqual(['host-sync','edges:absent','nodes:absent','delete:absent']);}finally{state.destroy();}
});
