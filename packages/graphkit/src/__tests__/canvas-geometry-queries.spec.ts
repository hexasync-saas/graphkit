// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('queries bounds and intersections using current measured nested geometry and skips stale ids', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'G',position:{x:100,y:100},width:200,height:200,group:{expanded:true}},{id:'a',label:'A',parentId:'g',position:{x:20,y:30},width:40,height:30},{id:'b',label:'B',position:{x:140,y:140},width:40,height:40}],edges:[]});
  const queries=canvas as unknown as { getNodesBounds(ids:string[]):unknown; getIntersectingNodes(id:string):{userNode:{id:string}}[]; isNodeIntersecting(id:{id:string},area:{x:number;y:number;width:number;height:number}):boolean; updateNodeInternals(ids:string[]):void };
  expect(queries.getNodesBounds(['a','missing'])).toEqual({x:120,y:130,width:40,height:30});expect(queries.getIntersectingNodes('a').map(n=>n.userNode.id)).toContain('b');
  expect(queries.isNodeIntersecting({id:'missing'},{x:0,y:0,width:10,height:10})).toBe(false);expect(queries.getIntersectingNodes('missing')).toEqual([]);
  queries.updateNodeInternals(['a','b']);canvas.destroy();host.remove();
});

it('supports opt-in Vue Flow overlap semantics for canvas geometry queries', () => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:1,height:1}],edges:[]});
  try {
    const area={x:.5,y:0,width:1,height:1};
    expect(canvas.isNodeIntersecting('a',area,false)).toBe(false);
    expect(canvas.isNodeIntersecting('a',area,false,'vue-flow')).toBe(true);
    expect(canvas.getIntersectingNodes(area,false,'vue-flow').map(node=>node.id)).toEqual(['a']);
    expect(canvas.getNodesInside(area).map(node=>node.id)).toEqual([]);
    expect(canvas.getNodesInside(area,{mode:'vue-flow'}).map(node=>node.id)).toEqual(['a']);
  } finally {canvas.destroy();host.remove();}
});
