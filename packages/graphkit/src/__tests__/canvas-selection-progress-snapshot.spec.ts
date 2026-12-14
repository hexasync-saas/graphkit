// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {createWorkflowCanvas} from '../canvas.js';
const pointer=(target:Element,type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:7});target.dispatchEvent(event);};
it('skips unobserved safe progress copies and resumes independent snapshots for late subscribers',()=>{
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0},data:{value:1}},{id:'b',label:'B',selected:true,position:{x:150,y:0},data:{value:2}}],edges:[]});const spy=vi.spyOn(canvas.graphState,'getSnapshot');
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(node,'pointerdown',0);pointer(root,'pointermove',20);spy.mockClear();pointer(root,'pointermove',30);expect(spy).not.toHaveBeenCalled();const values:number[]=[];canvas.on('selectionGesture',event=>{if(event.phase==='progress')(event.selection.nodes[0]!.data as {value:number}).value=99;});canvas.on('selectionGesture',event=>{if(event.phase==='progress')values.push((event.selection.nodes[0]!.data as {value:number}).value);});pointer(root,'pointermove',40);expect(values).toEqual([1]);expect(spy).toHaveBeenCalled();pointer(root,'pointercancel',40);}
 finally {spy.mockRestore();canvas.destroy();host.remove();}
});
it('retains full snapshot reads when unselected host data is opaque',()=>{
 class Host{}let reads=0;const opaque=new Proxy(new Host(),{getPrototypeOf(target){reads++;return Reflect.getPrototypeOf(target);}});const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0}},{id:'b',label:'B',selected:true,position:{x:150,y:0}},{id:'c',label:'C',position:{x:300,y:0},data:opaque}],edges:[]});const spy=vi.spyOn(canvas.graphState,'getSnapshot');
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(node,'pointerdown',0);pointer(root,'pointermove',20);spy.mockClear();reads=0;pointer(root,'pointermove',30);expect(spy).toHaveBeenCalled();expect(reads).toBeGreaterThan(0);pointer(root,'pointercancel',30);}
 finally {spy.mockRestore();canvas.destroy();host.remove();}
});

it('delivers a nested progress to a subscriber added before the current event drains',()=>{
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0}},{id:'b',label:'B',selected:true,position:{x:150,y:0}}],edges:[]});let stop=()=>{};const phases:string[]=[];
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;stop=canvas.on('selectionGesture',event=>{if(event.phase!=='progress')return;stop();pointer(root,'pointermove',40);canvas.on('selectionGesture',nested=>phases.push(nested.phase));});pointer(node,'pointerdown',0);pointer(root,'pointermove',20);expect(phases).toEqual(['progress']);pointer(root,'pointercancel',40);}
 finally {canvas.destroy();host.remove();}
});
