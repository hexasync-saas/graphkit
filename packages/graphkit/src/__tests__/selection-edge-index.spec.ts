import { expect,it } from 'vitest';
import { createWorkflowSelectionEdgeIndex } from '../selection-edge-index.js';

it('tracks parallel edges, loops, dangling endpoints and incremental selection',()=>{
  const index=createWorkflowSelectionEdgeIndex([{id:'a',source:'x',target:'y'},{id:'b',source:'x',target:'y'},{id:'loop',source:'x',target:'x'},{id:'dangling',source:'y',target:'missing'}]);const select=(...ids:string[])=>index.select(new Set(ids),()=>true);
  expect([...select('x')].sort()).toEqual(['a','b','loop']);expect([...select('x','y')].sort()).toEqual(['a','b','dangling','loop']);expect([...select('y')].sort()).toEqual(['a','b','dangling']);
  index.upsert({id:'a',source:'z',target:'z'});index.remove('b');expect([...select('y')]).toEqual(['dangling']);expect([...select('z','y')].sort()).toEqual(['a','dangling']);
});
it('honors current selectable policy after updates',()=>{
  const index=createWorkflowSelectionEdgeIndex<{id:string;source:string;target:string;selectable?:boolean}>([{id:'e',source:'a',target:'b',selectable:false}]);const chosen=new Set(['a']);expect([...index.select(chosen,edge=>edge.selectable!==false)]).toEqual([]);index.upsert({id:'e',source:'a',target:'b',selectable:true});expect([...index.select(chosen,edge=>edge.selectable!==false)]).toEqual(['e']);
});
it('only examines incident edges rather than unrelated components',()=>{
  const index=createWorkflowSelectionEdgeIndex([{id:'hit',source:'a',target:'b'},{id:'other',source:'c',target:'d'},{id:'loop',source:'e',target:'e'}]);const examined:string[]=[];const result=index.select(new Set(['a']),edge=>{examined.push(edge.id);return true});expect([...result]).toEqual(['hit']);expect(examined).toEqual(['hit']);
});
it('rechecks only edges adjacent to changed nodes until policy changes',()=>{
  const index=createWorkflowSelectionEdgeIndex([{id:'one',source:'a',target:'b'},{id:'two',source:'c',target:'d'}]);const calls:string[]=[];const predicate=(edge:{id:string})=>{calls.push(edge.id);return true};index.select(new Set(['a']),predicate,'one');calls.length=0;expect([...index.select(new Set(['a','c']),predicate,'one')].sort()).toEqual(['one','two']);expect(calls).toEqual(['two']);calls.length=0;index.select(new Set(['a','c']),predicate,'changed');expect(calls.sort()).toEqual(['one','two']);
});

it('rechecks updated edge data with an unchanged predicate without scanning unrelated edges', () => {
  type Edge = { id: string; source: string; target: string; data: { allowed: boolean } };
  const index = createWorkflowSelectionEdgeIndex<Edge>([
    { id:'a', source:'n', target:'x', data:{allowed:true} },
    { id:'b', source:'n', target:'y', data:{allowed:true} },
    { id:'unrelated', source:'z', target:'q', data:{allowed:true} },
  ]);
  const calls: string[] = []; const predicate = (edge:Edge) => { calls.push(edge.id); return edge.data.allowed; };
  const selected = new Set(['n']);
  expect([...index.select(selected, predicate)].sort()).toEqual(['a','b']); calls.length = 0;
  index.upsert({ id:'a', source:'n', target:'x', data:{allowed:false} });
  expect([...index.select(selected, predicate)]).toEqual(['b']); expect(calls).toEqual(['a']);
  calls.length = 0;
  index.upsert({ id:'unrelated', source:'z', target:'q', data:{allowed:false} });
  expect([...index.select(selected, predicate)]).toEqual(['b']); expect(calls).toEqual([]);
});

it('retains an update made inside a predicate for the next selection', () => {
  type Edge = {id:string; source:string; target:string; data:{allowed:boolean}};
  const index = createWorkflowSelectionEdgeIndex<Edge>([{id:'a', source:'n', target:'x', data:{allowed:true}}]);
  let update = true;
  const predicate = (edge:Edge) => { if(update) {update=false; index.upsert({...edge, data:{allowed:false}});} return edge.data.allowed; };
  expect([...index.select(new Set(['n']),predicate)]).toEqual(['a']);
  expect([...index.select(new Set(['n']),predicate)]).toEqual([]);
});

it('rebuilds its selection after a predicate throws and discards removed dirty edges', () => {
  type Edge = {id:string; source:string; target:string; data:{allowed:boolean}};
  const index = createWorkflowSelectionEdgeIndex<Edge>([{id:'a',source:'n',target:'x',data:{allowed:true}},{id:'b',source:'n',target:'y',data:{allowed:true}}]);
  let fail = true; const predicate=(edge:Edge)=>{if(fail && edge.id==='b')throw Error('predicate failed');return edge.data.allowed;};
  expect(()=>index.select(new Set(['n']),predicate)).toThrow('predicate failed');
  fail = false; expect([...index.select(new Set(['n']),predicate)].sort()).toEqual(['a','b']);
  index.upsert({id:'a',source:'n',target:'x',data:{allowed:false}});index.remove('a');
  expect([...index.select(new Set(['n']),predicate)]).toEqual(['b']);
});

it('rebuilds after a host selection set throws while a dirty update is pending', () => {
  type Edge = {id:string; source:string; target:string; data:{allowed:boolean}};
  const index = createWorkflowSelectionEdgeIndex<Edge>([{id:'a',source:'n',target:'x',data:{allowed:true}}]);
  const predicate=(edge:Edge)=>edge.data.allowed; const chosen = new Set(['n']);
  expect([...index.select(chosen,predicate)]).toEqual(['a']);
  index.upsert({id:'a',source:'n',target:'x',data:{allowed:false}});
  const bad = new Set(['n']); bad.has = () => { throw Error('selection failed'); };
  expect(()=>index.select(bad,predicate)).toThrow('selection failed');
  expect([...index.select(chosen,predicate)]).toEqual([]);
});
