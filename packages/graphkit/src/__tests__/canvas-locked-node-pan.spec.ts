// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
const pointer=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:50,button:0});Object.defineProperty(event,'pointerId',{value:7});return event;};
function setup(options:{controlled?:boolean;panOnDrag?:boolean;source?:boolean}={}) {
 const host=document.createElement('div');document.body.append(host);const proposals:number[]=[];
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'locked',label:'Locked',draggable:false,position:{x:0,y:0}},{id:'open',label:'Open',draggable:true,position:{x:300,y:0}}],edges:[]},{navigation:{vueFlowGestures:options.source??true,controlled:options.controlled,request:next=>{proposals.push(next.x);return options.controlled?'defer':'accept';}},gesture:{panOnDrag:options.panOnDrag??true},jumps:false});
 const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,locked=host.querySelector<HTMLElement>('[data-node-id="locked"]')!,open=host.querySelector<HTMLElement>('[data-node-id="open"]')!;canvas.setViewport({x:0,y:0,zoom:1});proposals.length=0;
 return {host,root,locked,open,canvas,proposals,dispose(){canvas.destroy();host.remove();}};
}
it('pans from locked content without selecting on down and keeps a stationary click',()=>{
 const f=setup();const clicks=vi.fn();f.canvas.on('nodeClick',clicks);
 try {f.locked.dispatchEvent(pointer('pointerdown',0));expect(f.canvas.graphState.getNode('locked')?.selected).not.toBe(true);f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(40);expect(f.canvas.graphState.getNode('locked')?.selected).not.toBe(true);
 f.canvas.setViewport({x:0,y:0,zoom:1});f.locked.dispatchEvent(pointer('pointerdown',0));f.locked.dispatchEvent(pointer('pointerup',0));f.locked.click();expect(clicks).toHaveBeenCalledOnce();expect(f.canvas.graphState.getNode('locked')?.selected).toBe(true);
 } finally {f.dispose();}
});
it('respects disabled pan, native controls, nopan, nested canvas, and host cancellation',()=>{
 const f=setup({panOnDrag:false});
 try {f.locked.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);
 f.canvas.setGesturePolicy({panOnDrag:true});const button=document.createElement('button');f.locked.append(button);button.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);
 const content=document.createElement('span');content.className='nopan';f.locked.append(content);content.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);
 const nested=document.createElement('div');nested.className='graphkit-canvas';f.locked.append(nested);nested.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);
 const cancel=(event:Event)=>event.preventDefault();f.locked.addEventListener('pointerdown',cancel,{once:true});f.locked.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);
 } finally {f.dispose();}
});
it('keeps locked-node panning as a controlled proposal and handles outside release',()=>{
 const f=setup({controlled:true});
 try {f.locked.dispatchEvent(pointer('pointerdown',0));window.dispatchEvent(pointer('pointermove',40));expect(f.proposals).toContain(40);expect(f.canvas.getViewport().x).toBe(0);window.dispatchEvent(pointer('pointerup',40));const n=f.proposals.length;window.dispatchEvent(pointer('pointermove',80));expect(f.proposals).toHaveLength(n);} finally {f.dispose();}
});
it('leaves legacy navigation and draggable node behavior unchanged',()=>{
 const f=setup({source:false});try {f.locked.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);} finally {f.dispose();}
});

it('honors source Ctrl filter and allows the pan activation key when panOnDrag is disabled',()=>{
 const f=setup({panOnDrag:false});
 const modified=(type:string,x:number,ctrlKey:boolean)=>{const event=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:50,button:0,ctrlKey});Object.defineProperty(event,'pointerId',{value:7});return event;};
 try {f.canvas.setGesturePolicy({panOnDrag:true});f.locked.dispatchEvent(modified('pointerdown',0,true));f.root.dispatchEvent(modified('pointermove',40,true));f.root.dispatchEvent(modified('pointerup',40,true));expect(f.canvas.getViewport().x).toBe(0);
 f.canvas.setGesturePolicy({panOnDrag:false});f.root.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:' ',code:'Space'}));f.locked.dispatchEvent(modified('pointerdown',0,false));f.root.dispatchEvent(modified('pointermove',40,false));f.root.dispatchEvent(modified('pointerup',40,false));expect(f.canvas.getViewport().x).toBe(40);
 } finally {f.dispose();}
});

it('honors global draggable policy with explicit node override and clears outside listeners on destroy',()=>{
 const f=setup();const cleanup=vi.spyOn(window,'removeEventListener');
 try {f.canvas.interaction.setFlags({nodesDraggable:false});f.open.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',40));f.root.dispatchEvent(pointer('pointerup',40));expect(f.canvas.getViewport().x).toBe(0);
 f.locked.dispatchEvent(pointer('pointerdown',0));f.canvas.destroy();expect(cleanup.mock.calls.some(([type])=>type==='pointermove')).toBe(true);
 } finally {cleanup.mockRestore();f.dispose();}
});

it('leaves the viewport unchanged until movement exceeds the pane drag threshold',()=>{
 const f=setup();f.canvas.setGesturePolicy({paneDragThreshold:10});
 try {f.locked.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',4));expect(f.canvas.getViewport().x).toBe(0);f.root.dispatchEvent(pointer('pointermove',10));expect(f.canvas.getViewport().x).toBe(0);f.root.dispatchEvent(pointer('pointermove',11));expect(f.canvas.getViewport().x).toBe(11);f.root.dispatchEvent(pointer('pointerup',11));} finally {f.dispose();}
});

it('handles closed-shadow moves once and flushes an outside release in order',async()=>{
 const shell=document.createElement('div');document.body.append(shell);const shadow=shell.attachShadow({mode:'closed'});const host=document.createElement('div'),sibling=document.createElement('div');shadow.append(host,sibling);
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',draggable:false,position:{x:0,y:0}}],edges:[]},{navigation:{vueFlowGestures:true},jumps:false});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;canvas.setViewport({x:0,y:0,zoom:1});const changes:number[]=[];canvas.on('viewport',event=>{if(event.type==='change')changes.push(event.viewport.x);});
 const ptr=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,composed:true,cancelable:true,clientX:x,button:0});Object.defineProperty(event,'pointerId',{value:7});return event;};
 try {node.dispatchEvent(ptr('pointerdown',0));node.dispatchEvent(ptr('pointermove',40));node.dispatchEvent(ptr('pointerup',40));await Promise.resolve();expect(changes).toEqual([40]);
 canvas.setViewport({x:0,y:0,zoom:1});changes.length=0;node.dispatchEvent(ptr('pointerdown',0));sibling.dispatchEvent(ptr('pointermove',40));sibling.dispatchEvent(ptr('pointerup',40));await Promise.resolve();expect(changes).toEqual([40]);
 } finally {canvas.destroy();shell.remove();}
});

it('keeps pointerup ordering and processes movement once through an open root nested in a closed root',async()=>{
 const shell=document.createElement('div');document.body.append(shell);const outer=shell.attachShadow({mode:'closed'}),innerHost=document.createElement('div');outer.append(innerHost);const inner=innerHost.attachShadow({mode:'open'}),host=document.createElement('div');inner.append(host);
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',draggable:false,position:{x:0,y:0}}],edges:[]},{navigation:{vueFlowGestures:true},jumps:false});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;canvas.setViewport({x:0,y:0,zoom:1});const events:string[]=[];canvas.on('viewport',event=>{if(event.type==='change')events.push(`change:${event.viewport.x}`);if(event.type==='end')events.push('end');});node.addEventListener('pointerup',()=>events.push('target-up'));
 const ptr=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,composed:true,cancelable:true,clientX:x,button:0});Object.defineProperty(event,'pointerId',{value:7});return event;};
 try {node.dispatchEvent(ptr('pointerdown',0));node.dispatchEvent(ptr('pointermove',40));node.dispatchEvent(ptr('pointerup',40));await Promise.resolve();expect(events).toEqual(['change:40','target-up','end']);}finally{canvas.destroy();shell.remove();}
});

it('starts viewport events only once the source threshold is crossed',()=>{
 const f=setup();f.canvas.setGesturePolicy({paneDragThreshold:10});const events:string[]=[];f.canvas.on('viewport',event=>events.push(event.type));
 try {f.locked.dispatchEvent(pointer('pointerdown',0));f.root.dispatchEvent(pointer('pointermove',10));expect(events).toEqual([]);f.root.dispatchEvent(pointer('pointermove',11));expect(events[0]).toBe('start');f.root.dispatchEvent(pointer('pointerup',11));expect(events.at(-1)).toBe('end');}finally{f.dispose();}
});
