// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index.js';
const ptr=(type:string,x:number)=>{const e=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20,composed:true});Object.defineProperty(e,'pointerId',{value:7});return e;};
function make(mode:'legacy'|'vue-flow',controlled=false){
 const registry=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(()=>{});registry.register('node','custom',container=>{const wrap=document.createElement('div');wrap.className='grab';wrap.innerHTML='<button type="button">Button</button><input value="test"><button class="nodrag">No drag</button>';container.append(wrap);return {update(){},dispose(){wrap.remove()}};});
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',type:'custom',label:'A',position:{x:0,y:0},width:100,height:50,dragHandle:'.grab'}],edges:[]},{renderers:registry,gesture:{interactiveDragHandle:mode},controlled:{nodes:controlled}});
 const node=host.querySelector<HTMLElement>('[data-node-id=a]')!,root=host.querySelector<HTMLElement>('.graphkit-canvas')!;return {host,canvas,node,root,button:node.querySelector('button')!,input:node.querySelector('input')!,nodrag:node.querySelector<HTMLButtonElement>('.nodrag')!};
}
describe('interactive drag handles',()=>{
 it('keeps the default interactive control behavior',()=>{const f=make('legacy');f.button.dispatchEvent(ptr('pointerdown',10));f.root.dispatchEvent(ptr('pointermove',50));f.root.dispatchEvent(ptr('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(0);f.canvas.destroy();f.host.remove();});
 it.each(['button','input'] as const)('allows explicit %s handle drag with delayed capture',target=>{const f=make('vue-flow');const capture=vi.fn();f.node.setPointerCapture=capture;f[target].dispatchEvent(ptr('pointerdown',10));expect(capture).not.toHaveBeenCalled();f.root.dispatchEvent(ptr('pointermove',50));expect(capture).toHaveBeenCalledWith(7);f.root.dispatchEvent(ptr('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(40);f.canvas.destroy();f.host.remove();});
 it('keeps no-drag opt out and controlled ownership',()=>{const f=make('vue-flow',true);const proposals:unknown[]=[];f.canvas.graphState.subscribeProposals(p=>proposals.push(p));f.nodrag.dispatchEvent(ptr('pointerdown',10));f.root.dispatchEvent(ptr('pointermove',50));f.root.dispatchEvent(ptr('pointerup',50));expect(proposals).toHaveLength(0);f.button.dispatchEvent(ptr('pointerdown',10));f.root.dispatchEvent(ptr('pointermove',50));f.root.dispatchEvent(ptr('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(0);expect(proposals.length).toBeGreaterThan(0);f.canvas.destroy();f.host.remove();});
 it('tracks a pending pointer outside the root and cleans up an outside release',()=>{const f=make('vue-flow');const capture=vi.fn();f.node.setPointerCapture=capture;
  f.button.dispatchEvent(ptr('pointerdown',10));window.dispatchEvent(ptr('pointermove',11));window.dispatchEvent(ptr('pointerup',11));expect(capture).not.toHaveBeenCalled();
  f.button.dispatchEvent(ptr('pointerdown',10));window.dispatchEvent(ptr('pointermove',50));expect(capture).toHaveBeenCalledWith(7);f.root.dispatchEvent(ptr('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(40);f.canvas.destroy();f.host.remove();
 });
 it('cancels safely if a drag-start listener changes the gesture policy',()=>{const f=make('vue-flow');f.canvas.on('nodeDragStart',()=>f.canvas.setGesturePolicy({interactiveDragHandle:'legacy'}));
  f.button.dispatchEvent(ptr('pointerdown',10));f.root.dispatchEvent(ptr('pointermove',50));f.root.dispatchEvent(ptr('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(0);f.canvas.destroy();f.host.remove();
 });

 it('ignores a child implicit-capture loss when transferring touch capture to the node',()=>{const f=make('vue-flow');f.node.setPointerCapture=vi.fn();
  f.button.dispatchEvent(ptr('pointerdown',10));f.root.dispatchEvent(ptr('pointermove',30));f.button.dispatchEvent(ptr('lostpointercapture',30));f.root.dispatchEvent(ptr('pointermove',50));f.root.dispatchEvent(ptr('pointerup',50));
  expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(40);f.canvas.destroy();f.host.remove();
 });

 it('does not start a parent gesture from a nested canvas handle',()=>{const f=make('vue-flow');const nested=document.createElement('div');nested.className='graphkit-canvas';const button=document.createElement('button');nested.append(button);f.node.querySelector('.grab')!.append(nested);
  button.dispatchEvent(ptr('pointerdown',10));f.root.dispatchEvent(ptr('pointermove',50));f.root.dispatchEvent(ptr('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(0);f.canvas.destroy();f.host.remove();
 });

});

it('starts a zero-threshold interactive handle without taking capture until movement',()=>{
 const f=make('vue-flow');f.canvas.setGesturePolicy({nodeDragThreshold:0});const capture=vi.fn();f.node.setPointerCapture=capture;const events:string[]=[];const clicked=vi.fn();f.button.addEventListener('click',clicked);f.canvas.on('nodeDragStart',()=>events.push('start'));f.canvas.on('nodeDragStop',()=>events.push('stop'));
 try {f.button.dispatchEvent(ptr('pointerdown',10));expect(events).toEqual(['start']);expect(capture).not.toHaveBeenCalled();f.root.dispatchEvent(ptr('pointerup',10));f.button.click();expect(events).toEqual(['start','stop']);expect(clicked).toHaveBeenCalledOnce();f.nodrag.dispatchEvent(ptr('pointerdown',10));expect(events).toEqual(['start','stop']);} finally {f.canvas.destroy();f.host.remove();}
});
