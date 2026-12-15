// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
function pointer(target:Element,type:string,x:number,y:number){const event=new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:3});target.dispatchEvent(event);}
it.each([false,true])('can drag an unselected node without selecting it (source selection=%s)',source=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',position:{x:100,y:0},width:40,height:40}],edges:[]},{gesture:{selectNodesOnDrag:false},...(source?{sourceSelection:{}}:{})});canvas.setViewport({x:0,y:0,zoom:1});const b=host.querySelector<HTMLElement>('[data-node-id=b]')!;
  pointer(b,'pointerdown',110,10);expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['a']);pointer(b,'pointermove',130,10);pointer(b,'pointerup',130,10);
  expect(canvas.getSelectedNodes()).toEqual([]);expect(canvas.getSnapshot().nodes[1]!.position).toEqual({x:120,y:0});canvas.destroy();host.remove();
});
it('keeps normal click selection and changes select-on-drag at runtime',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:40,height:40}],edges:[]},{gesture:{selectNodesOnDrag:false}});canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
  pointer(node,'pointerdown',10,10);pointer(node,'pointerup',10,10);node.click();expect(canvas.getSelectedNodes().map(item=>item.id)).toEqual(['a']);
  canvas.setGraph({nodes:[{id:'a',label:'A',position:{x:0,y:0},width:40,height:40}],edges:[]});canvas.setGesturePolicy({selectNodesOnDrag:true});pointer(node,'pointerdown',10,10);pointer(node,'pointermove',30,10);expect(canvas.getSelectedNodes().map(item=>item.id)).toEqual(['a']);pointer(node,'pointerup',30,10);canvas.destroy();host.remove();
});
it('preserves a selected group when dragging a selected member with select-on-drag disabled',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',selected:true,position:{x:100,y:0},width:40,height:40}],edges:[]},{gesture:{selectNodesOnDrag:false}});canvas.setViewport({x:0,y:0,zoom:1});const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(a,'pointerdown',10,10);pointer(a,'pointermove',30,10);pointer(a,'pointerup',30,10);expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:20,y:0},{x:120,y:0}]);expect(canvas.getSelectedNodes()).toHaveLength(2);canvas.destroy();host.remove();
});
it('proposes selection clearing without altering a controlled graph',()=>{
  const host=document.createElement('div');document.body.append(host);const change=vi.fn();const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',position:{x:100,y:0},width:40,height:40}],edges:[]},{gesture:{selectNodesOnDrag:false},controlled:{nodes:true},onChange:change});canvas.setViewport({x:0,y:0,zoom:1});const b=host.querySelector<HTMLElement>('[data-node-id=b]')!;pointer(b,'pointerdown',110,10);pointer(b,'pointermove',130,10);expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['a']);expect(change).toHaveBeenCalled();const proposal=change.mock.calls.at(-1)![0];expect(proposal.nodes.find((node:{id:string})=>node.id==='b').selected).not.toBe(true);pointer(b,'pointercancel',130,10);canvas.destroy();host.remove();
});

it('rejects invalid runtime values without changing the previous policy',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:40,height:40}],edges:[]},{gesture:{selectNodesOnDrag:false}});canvas.setViewport({x:0,y:0,zoom:1});expect(()=>canvas.setGesturePolicy({selectNodesOnDrag:null as never})).toThrow(/gesture/i);const node=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(node,'pointerdown',10,10);pointer(node,'pointermove',30,10);expect(canvas.getSelectedNodes()).toEqual([]);pointer(node,'pointerup',30,10);canvas.destroy();host.remove();
});
it('retains reentrant host cancellation during selection clearing',()=>{
  const host=document.createElement('div');document.body.append(host);let canvas:ReturnType<typeof createWorkflowCanvas>;let cancelled=false;canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',position:{x:100,y:0},width:40,height:40}],edges:[]},{gesture:{selectNodesOnDrag:false},onChange:()=>{if(!cancelled){cancelled=true;canvas.setGesturePolicy({selectNodesOnDrag:true});}}});canvas.setViewport({x:0,y:0,zoom:1});const b=host.querySelector<HTMLElement>('[data-node-id=b]')!;pointer(b,'pointerdown',110,10);expect(()=>pointer(b,'pointermove',130,10)).not.toThrow();expect(canvas.getSnapshot().nodes[1]!.position).toEqual({x:100,y:0});canvas.destroy();host.remove();
});
