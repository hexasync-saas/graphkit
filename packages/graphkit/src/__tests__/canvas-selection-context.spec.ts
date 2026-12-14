// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowSelectionContextMenuEvent } from '../canvas.js';

function setup(controlled = false) {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:10,y:10},width:40,height:40,selected:true,data:{date:new Date(1000)}},{id:'b',label:'B',position:{x:100,y:10},width:40,height:40,selected:true},{id:'c',label:'C',position:{x:220,y:10},width:40,height:40}],edges:[]},controlled?{controlled:{nodes:true}}:{});
  canvas.setViewport({x:0,y:0,zoom:1}); return {host,canvas,root:host.querySelector<HTMLElement>('.graphkit-canvas')!,node:(id:string)=>host.querySelector<HTMLElement>(`[data-node-id=${id}]`)!};
}

it('emits committed selection on selected-node and selection-bounds context inputs with detached per-listener data', () => {
  const {host,canvas,root,node}=setup();const received:WorkflowSelectionContextMenuEvent[]=[];
  canvas.on('selectionContextMenu',event=>{ const data=event.nodes[0]!.data as {date:Date};data.date.setTime(9000); });
  const off=canvas.on('selectionContextMenu',event=>received.push(event));
  const click=new MouseEvent('contextmenu',{bubbles:true,clientX:20,clientY:20});node('a').dispatchEvent(click);
  expect(received[0]?.nativeEvent).toBe(click);expect(received[0]?.nodes.map(item=>item.id)).toEqual(['a','b']);expect((received[0]!.nodes[0]!.data as {date:Date}).date.getTime()).toBe(1000);expect(Object.isFrozen(received[0]!.nodes)).toBe(true);
  root.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:70,clientY:20})); expect(received).toHaveLength(2);
  root.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:300,clientY:20})); node('c').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true})); expect(received).toHaveLength(2);
  const key=new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true});node('a').dispatchEvent(key);expect(received.at(-1)?.nativeEvent).toBe(key);
  const menu=new KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true});node('b').dispatchEvent(menu);expect(received.at(-1)?.nativeEvent).toBe(menu);
  expect(received.every(event=>event.instance===received[0]!.instance)).toBe(true);off();node('a').dispatchEvent(click);expect(received).toHaveLength(4); canvas.destroy();host.remove();
});

it('uses committed selection instead of a controlled selection proposal', () => {
  const {host,canvas,node}=setup(true);const events:WorkflowSelectionContextMenuEvent[]=[];canvas.on('selectionContextMenu',event=>events.push(event));
  canvas.graphState.addSelectedNodes(['c']);node('c').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));expect(events).toEqual([]);
  node('a').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));expect(events[0]?.nodes.map(item=>item.id)).toEqual(['a','b']);
  const snapshot=canvas.getSnapshot();canvas.setGraph({...snapshot,nodes:snapshot.nodes.map(item=>({...item,selected:item.id==='c'}))});
  node('c').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));expect(events.at(-1)?.nodes.map(item=>item.id)).toEqual(['c']);canvas.destroy();host.remove();
});
