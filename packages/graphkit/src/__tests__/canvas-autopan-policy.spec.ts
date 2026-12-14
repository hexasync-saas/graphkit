// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
afterEach(()=>{vi.restoreAllMocks();document.body.replaceChildren();});
function pointer(type:string,x:number,y:number,shiftKey=false){const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y,shiftKey});Object.defineProperty(event,'pointerId',{value:7});return event;}
function setup(controlled=false, onRequest?:()=>void, reject=false) {
 const frames=new Map<number,FrameRequestCallback>();let id=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{frames.set(++id,cb);return id;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(key=>{frames.delete(key)});
 const host=document.createElement('div');document.body.append(host);const proposals:{x:number;y:number;zoom:number}[]=[];
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:100,y:20},width:40,height:40,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]},{navigation:{controlled,request:next=>{proposals.push({...next});onRequest?.();return reject?'reject':controlled?'defer':'accept';}}});
 const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;Object.defineProperties(root,{clientWidth:{value:200},clientHeight:{value:100}});vi.spyOn(root,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:200,bottom:100,width:200,height:100,toJSON:()=>({})});canvas.setViewport({x:0,y:0,zoom:1});proposals.length=0;
 const tick=()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(cb=>cb(0));};return{canvas,host,root,node,tick,proposals};
}
it('updates node auto-pan while dragging without ending the gesture',()=>{
 const f=setup();expect(f.canvas.getAutoPanPolicy()).toMatchObject({node:{enabled:true,speed:8},selection:{enabled:true,speed:15},connection:{enabled:true,speed:8}});
 f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',190,40));
 f.canvas.setAutoPanPolicy({node:{enabled:false}});f.tick();expect(f.canvas.getViewport().x).toBe(0);
 f.canvas.setAutoPanPolicy({node:{enabled:true,speed:3}});f.tick();expect(f.canvas.getViewport().x).toBe(-3);
 f.root.dispatchEvent(pointer('pointerup',190,40));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBeGreaterThan(100);f.canvas.destroy();
});
it('updates selection auto-pan without interrupting selection',()=>{
 const f=setup();f.root.dispatchEvent(pointer('pointerdown',50,10,true));f.root.dispatchEvent(pointer('pointermove',190,50,true));
 f.canvas.setAutoPanPolicy({selection:{enabled:false}});f.tick();expect(f.canvas.getViewport().x).toBe(0);
 f.canvas.setAutoPanPolicy({selection:{enabled:true,speed:4}});f.tick();expect(f.canvas.getViewport().x).toBeLessThan(0);
 f.root.dispatchEvent(pointer('pointerup',190,50,true));f.canvas.destroy();
});
it('keeps policy atomic on invalid updates and returns detached snapshots',()=>{
 const f=setup();const snapshot=f.canvas.getAutoPanPolicy();snapshot.node.speed=900;
 expect(f.canvas.getAutoPanPolicy().node.speed).toBe(8);expect(()=>f.canvas.setAutoPanPolicy({node:{speed:2},selection:{speed:-1}})).toThrow(TypeError);expect(f.canvas.getAutoPanPolicy().node.speed).toBe(8);f.canvas.destroy();
});
it('does not resume a disabled controlled drag after a stale acknowledgement',()=>{
 const f=setup(true);f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',190,40));f.tick();expect(f.proposals).toHaveLength(1);
 f.canvas.setAutoPanPolicy({node:{enabled:false}});f.canvas.setViewport(f.proposals[0]!);f.tick();expect(f.proposals).toHaveLength(1);f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.destroy();
});
it('updates connection auto-pan during an active pointer connection',()=>{
 const f=setup();const handle=f.host.querySelector<HTMLElement>('[data-handle-id=out]')!;
 handle.dispatchEvent(pointer('pointerdown',110,40));f.root.dispatchEvent(pointer('pointermove',190,40));
 expect(f.canvas.getConnectionState()?.started).toBe(true);
 f.canvas.setAutoPanPolicy({connection:{enabled:false}});f.tick();expect(f.canvas.getViewport().x).toBe(0);
 f.canvas.setAutoPanPolicy({connection:{enabled:true,speed:5}});f.tick();expect(f.canvas.getViewport().x).toBe(-5);
 expect(f.canvas.getConnectionState()?.started).toBe(true);f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.destroy();
});
it('honors disabling policy reentrantly in the viewport request callback',()=>{
 let disable=()=>{};const f=setup(false,()=>disable());disable=()=>f.canvas.setAutoPanPolicy({node:{enabled:false}});
 f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',190,40));f.tick();const x=f.canvas.getViewport().x;f.tick();expect(f.canvas.getViewport().x).toBe(x);expect(f.canvas.getAutoPanPolicy().node.enabled).toBe(false);f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.destroy();
});
it('does not overwrite a policy changed reentrantly by an update getter',()=>{
 const f=setup();const update={get node(){f.canvas.setAutoPanPolicy({selection:{speed:7}});return {speed:2};}};
 expect(()=>f.canvas.setAutoPanPolicy(update)).toThrow(/changed/i);expect(f.canvas.getAutoPanPolicy()).toMatchObject({node:{speed:8},selection:{speed:7}});f.canvas.destroy();
});
it('updates the connection line when its viewport request disables auto-pan reentrantly',()=>{
 let disable=()=>{};const f=setup(false,()=>disable());disable=()=>f.canvas.setAutoPanPolicy({connection:{enabled:false}});
 let progress=0;f.canvas.on('connection',event=>{if(event.type==='connectionProgress')progress++;});
 const handle=f.host.querySelector<HTMLElement>('[data-handle-id=out]')!;handle.dispatchEvent(pointer('pointerdown',110,40));f.root.dispatchEvent(pointer('pointermove',190,40));const old=progress;f.tick();
 expect(f.canvas.getViewport().x).toBe(-8);expect(progress).toBeGreaterThan(old);
 f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.destroy();
});

it.each(['defer','reject'] as const)('does not revive a %s connection proposal after disabling auto-pan', result => {
 const f=setup(result==='defer',undefined,result==='reject');const handle=f.host.querySelector<HTMLElement>('[data-handle-id=out]')!;
 handle.dispatchEvent(pointer('pointerdown',110,40));f.root.dispatchEvent(pointer('pointermove',190,40));f.tick();expect(f.proposals).toHaveLength(1);
 f.canvas.setAutoPanPolicy({connection:{enabled:false}});f.canvas.setViewport(f.proposals[0]!);f.tick();expect(f.proposals).toHaveLength(1);expect(f.canvas.getConnectionState()?.started).toBe(true);
 f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.destroy();
});
it('uses opt-in proximity velocity for a node while preserving its legacy default',()=>{
 const f=setup();f.canvas.setAutoPanPolicy({node:{acceleration:'vue-flow',speed:15}});
 f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',161,40));f.tick();expect(f.canvas.getViewport().x).toBe(-.375);
 f.canvas.setAutoPanPolicy({node:{acceleration:'legacy'}});f.tick();expect(f.canvas.getViewport().x).toBe(-.375);
 f.node.dispatchEvent(pointer('pointermove',190,40));f.tick();expect(f.canvas.getViewport().x).toBe(-15.375);f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.destroy();
});
it('uses opt-in proximity velocity for connection auto-pan',()=>{
 const f=setup();f.canvas.setAutoPanPolicy({connection:{acceleration:'vue-flow',speed:15}});
 const handle=f.host.querySelector<HTMLElement>('[data-handle-id=out]')!;handle.dispatchEvent(pointer('pointerdown',110,40));f.root.dispatchEvent(pointer('pointermove',161,40));f.tick();expect(f.canvas.getViewport().x).toBe(-.375);f.root.dispatchEvent(pointer('pointercancel',161,40));f.canvas.destroy();
});
it.each([.5,1,2])('keeps dragged content under the pointer at zoom %s', zoom=>{
 const f=setup();f.canvas.setViewport({x:0,y:0,zoom});f.canvas.setAutoPanPolicy({node:{acceleration:'vue-flow',speed:15}});
 f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',161,40));const before=parseFloat(f.node.style.left);f.tick();
 expect(f.canvas.getViewport().x).toBe(-.375);expect(parseFloat(f.node.style.left)-before).toBeCloseTo(.375/zoom);f.root.dispatchEvent(pointer('pointercancel',161,40));f.canvas.destroy();
});
it('waits for a controlled host to acknowledge source velocity before moving the preview',()=>{
 const f=setup(true);f.canvas.setAutoPanPolicy({node:{acceleration:'vue-flow',speed:15}});f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',161,40));const before=f.node.style.left;f.tick();
 expect(f.proposals).toHaveLength(1);expect(f.proposals[0]!.x).toBe(-.375);expect(f.node.style.left).toBe(before);f.canvas.setViewport(f.proposals[0]!);expect(f.node.style.left).not.toBe(before);f.root.dispatchEvent(pointer('pointercancel',161,40));f.canvas.destroy();
});
it('validates acceleration mode atomically',()=>{
 const f=setup();expect(()=>f.canvas.setAutoPanPolicy({node:{speed:3,acceleration:'wrong' as never}})).toThrow(TypeError);expect(f.canvas.getAutoPanPolicy().node).toMatchObject({speed:8,acceleration:'legacy'});f.canvas.destroy();
});
it('switches velocity mode reentrantly without scheduling an obsolete frame',()=>{
 let change=()=>{};const f=setup(false,()=>change());f.canvas.setAutoPanPolicy({node:{acceleration:'vue-flow',speed:15}});change=()=>f.canvas.setAutoPanPolicy({node:{acceleration:'legacy'}});
 f.node.dispatchEvent(pointer('pointerdown',110,40));f.node.dispatchEvent(pointer('pointermove',161,40));f.tick();expect(f.canvas.getViewport().x).toBe(-.375);f.tick();expect(f.canvas.getViewport().x).toBe(-.375);f.root.dispatchEvent(pointer('pointercancel',161,40));f.canvas.destroy();
});
it('allows source acceleration at mount and rejects invalid initial modes',()=>{
 const host=document.createElement('div');document.body.append(host);const graph={nodes:[],edges:[]};
 const canvas=createWorkflowCanvas(host,graph,{nodeAutoPan:{acceleration:'vue-flow'},connection:{autoPanAcceleration:'vue-flow'}});
 expect(canvas.getAutoPanPolicy()).toMatchObject({node:{acceleration:'vue-flow',speed:8},connection:{acceleration:'vue-flow',speed:8}});canvas.destroy();
 expect(()=>createWorkflowCanvas(host,graph,{nodeAutoPan:{acceleration:'wrong' as never}})).toThrow(TypeError);
 expect(()=>createWorkflowCanvas(host,graph,{connection:{autoPanAcceleration:'wrong' as never}})).toThrow(TypeError);host.remove();
});
