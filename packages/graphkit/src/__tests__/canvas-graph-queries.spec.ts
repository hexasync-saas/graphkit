// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('queries the committed full graph including hidden nodes, loops, parallel edges and handles', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},data:{nested:{value:1}}},{id:'b',label:'B',position:{x:200,y:0},hidden:true}],edges:[
    {id:'ab',source:'a',target:'b',sourceHandle:'out',targetHandle:'in',data:{value:1}},
    {id:'ab2',source:'a',target:'b',sourceHandle:'other'},
    {id:'aa',source:'a',target:'a',sourceHandle:'out',targetHandle:'in'},
    {id:'dangling',source:'a',target:'missing'},
  ]});
  expect(canvas.getConnectedEdges([{id:'b'}]).map(edge=>edge.id)).toEqual(['ab','ab2']);
  expect(canvas.getConnectedEdges([{id:'missing'}]).map(edge=>edge.id)).toEqual(['dangling']);
  expect(canvas.getIncomers({id:'a'}).map(node=>node.id)).toEqual(['a']);
  expect(canvas.getOutgoers({id:'a'}).map(node=>node.id)).toEqual(['a','b']);
  expect(canvas.getIncomers({id:'missing'}).map(node=>node.id)).toEqual(['a']);
  expect(canvas.getOutgoers({id:'absent'})).toEqual([]);
  expect(canvas.getNodeConnections({nodeId:'a',type:'source',handleId:'out'}).map(connection=>connection.edgeId)).toEqual(['ab','aa']);
  expect(canvas.getNodeConnections({nodeId:'a'}).map(connection=>connection.edgeId)).toEqual(['ab','ab2','aa','dangling']);
  const neighbors=canvas.getOutgoers({id:'a'}); expect(Object.isFrozen(neighbors)).toBe(true); expect(Object.isFrozen(neighbors[0])).toBe(true);
  expect(Object.isFrozen((neighbors[0]!.data as {nested:object}).nested)).toBe(true);
  expect(canvas.graphState.getNode('a')?.data).toEqual({nested:{value:1}});
  canvas.graphState.updateEdge('ab',{sourceHandle:'new'}); expect(canvas.getNodeConnections({nodeId:'a',type:'source',handleId:'out'}).map(connection=>connection.edgeId)).toEqual(['aa']);
  canvas.destroy(); expect(()=>canvas.getNodeConnections({nodeId:'a'})).toThrow(/destroyed/); host.remove();
});

it('reads committed state when controlled changes are merely proposed', () => {
  const host=document.createElement('div');document.body.append(host); const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:200,y:0}}],edges:[]},{controlled:{edges:true}});
  canvas.graphState.addEdge({id:'ab',source:'a',target:'b'});expect(canvas.getOutgoers({id:'a'})).toEqual([]);
  canvas.setGraph({nodes:canvas.getSnapshot().nodes,edges:[{id:'ab',source:'a',target:'b'}]});expect(canvas.getOutgoers({id:'a'}).map(node=>node.id)).toEqual(['b']);canvas.destroy();host.remove();
});
