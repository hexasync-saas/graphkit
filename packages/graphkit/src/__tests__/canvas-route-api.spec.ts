// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('exposes detached current edge geometry and notifies after route changes', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:300,y:0},width:100,height:50}],edges:[{id:'ab',source:'a',target:'b'}]});
  const before=canvas.getEdgeRoute('ab')!;const seen:string[]=[];const stop=canvas.onRoutesChange(routes=>{seen.push(routes.get('ab')!.path);routes.clear();});
  canvas.graphState.updateNode('b',{position:{x:600,y:50}});expect(seen.length).toBeGreaterThan(0);expect(canvas.getEdgeRoute('ab')!.path).not.toBe(before.path);expect(canvas.getEdgeRoute('missing')).toBeUndefined();
  stop();const count=seen.length;canvas.graphState.updateNode('b',{position:{x:650,y:50}});expect(seen).toHaveLength(count);canvas.destroy();host.remove();
});
