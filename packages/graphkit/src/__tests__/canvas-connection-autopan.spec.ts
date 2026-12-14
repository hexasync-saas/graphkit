// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';import {createWorkflowCanvas} from '../canvas.js';
afterEach(()=>{vi.restoreAllMocks();document.body.replaceChildren();});
function pointer(type:string,x:number,y:number){const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:7});return event;}
function setup(result:'accept'|'reject'|'defer'='accept',autoPan=true,speed=8,onRequest?:()=>void){
 const frames=new Map<number,FrameRequestCallback>();let id=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{frames.set(++id,cb);return id;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(key=>{frames.delete(key)});
 const host=document.createElement('div');document.body.append(host);const proposals:{x:number;y:number;zoom:number}[]=[];const proposalIds:string[]=[];const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:50,y:20},width:40,height:40,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]},{connection:{autoPan,autoPanSpeed:speed},navigation:{controlled:result==='defer',request:(next,context)=>{proposals.push({...next});proposalIds.push(context.proposalId);onRequest?.();return result;}}});
 const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,handle=host.querySelector<HTMLElement>('[data-handle-kind=source]')!;Object.defineProperties(root,{clientWidth:{value:200},clientHeight:{value:100}});vi.spyOn(root,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:200,bottom:100,width:200,height:100,toJSON:()=>({})});canvas.setViewport({x:0,y:0,zoom:1});proposals.length=0;proposalIds.length=0;let progress=0;canvas.on('connection',event=>{if(event.type==='connectionProgress')progress++;});
 const drag=()=>{handle.dispatchEvent(pointer('pointerdown',95,40));root.dispatchEvent(pointer('pointermove',190,40));};const tick=()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(cb=>cb(0));};return{canvas,root,drag,tick,proposals,proposalIds,progress:()=>progress};
}
it.each(['reject','defer'] as const)('stops repeated connection proposals and progress when host %ss',result=>{const f=setup(result);f.drag();const before=f.progress();f.tick();expect(f.proposals).toHaveLength(1);expect(f.canvas.getViewport().x).toBe(0);expect(f.progress()).toBe(before);f.tick();expect(f.proposals).toHaveLength(1);expect(f.progress()).toBe(before);f.canvas.destroy();});
it('resumes a deferred connection pan after the host applies its target',()=>{const f=setup('defer');f.drag();f.tick();expect(f.proposals).toHaveLength(1);f.canvas.setViewport(f.proposals[0]!);f.tick();expect(f.proposals).toHaveLength(2);f.root.dispatchEvent(pointer('pointercancel',190,40));f.tick();expect(f.proposals).toHaveLength(2);f.canvas.destroy();});
it('keeps disabled and custom speed options',()=>{const disabled=setup('accept',false);disabled.drag();disabled.tick();expect(disabled.canvas.getViewport().x).toBe(0);disabled.canvas.destroy();vi.restoreAllMocks();const custom=setup('accept',true,3);custom.drag();custom.tick();expect(custom.canvas.getViewport().x).toBe(-3);custom.canvas.destroy();});

it('ignores rejected and mismatched-ID acknowledgements, and stale acknowledgements after pointer movement',()=>{
 const rejected=setup('reject');rejected.drag();rejected.tick();rejected.canvas.setViewport(rejected.proposals[0]!);rejected.tick();expect(rejected.proposals).toHaveLength(1);rejected.canvas.destroy();vi.restoreAllMocks();
 const stale=setup('defer');stale.drag();stale.tick();stale.canvas.setViewport(stale.proposals[0]!,{proposalId:'wrong'});stale.tick();expect(stale.proposals).toHaveLength(1);stale.canvas.destroy();vi.restoreAllMocks();
 const moved=setup('defer');moved.drag();moved.tick();const old=moved.proposals[0]!,id=moved.proposalIds[0]!;moved.root.dispatchEvent(pointer('pointermove',100,40));moved.tick();moved.canvas.setViewport(old,{proposalId:id});moved.tick();expect(moved.proposals).toHaveLength(1);moved.canvas.destroy();
});
it('clears pending connection pan when a gesture is cancelled or the canvas is destroyed',()=>{
 const f=setup('defer');f.drag();f.tick();const target=f.proposals[0]!;f.root.dispatchEvent(pointer('pointercancel',190,40));f.canvas.setViewport(target);f.tick();expect(f.proposals).toHaveLength(1);f.canvas.destroy();
});
it('stops at a clamped viewport without emitting repeated connection progress',()=>{
 const f=setup();f.canvas.setViewportPolicy({translateExtent:{minX:0,minY:0,maxX:200,maxY:100}});f.drag();const before=f.progress();f.tick();f.tick();expect(f.proposals).toHaveLength(0);expect(f.progress()).toBe(before);f.canvas.destroy();
});
it('handles synchronous reentrant viewport acknowledgement without duplicating progress',()=>{
 const frames=new Map<number,FrameRequestCallback>();let id=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{frames.set(++id,cb);return id;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(key=>{frames.delete(key)});
 const host=document.createElement('div');document.body.append(host);let canvas:ReturnType<typeof createWorkflowCanvas>|undefined;let calls=0;
 canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:50,y:20},width:40,height:40,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]},{navigation:{controlled:true,request:(next,context)=>{calls++;canvas?.setViewport(next,{proposalId:context.proposalId});return 'accept';}}});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,handle=host.querySelector<HTMLElement>('[data-handle-kind=source]')!;Object.defineProperties(root,{clientWidth:{value:200},clientHeight:{value:100}});vi.spyOn(root,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:200,bottom:100,width:200,height:100,toJSON:()=>({})});canvas.setViewport({x:0,y:0,zoom:1});let progress=0;canvas.on('connection',event=>{if(event.type==='connectionProgress')progress++;});handle.dispatchEvent(pointer('pointerdown',95,40));root.dispatchEvent(pointer('pointermove',190,40));const before=progress;const pending=[...frames.values()];frames.clear();pending.forEach(cb=>cb(0));expect(calls).toBe(1);expect(canvas.getViewport().x).toBe(-8);expect(progress).toBe(before+1);canvas.destroy();expect(frames.size).toBe(0);
});
it('cleans up a pending gesture if its host progress listener fails during acknowledgement',()=>{
 const f=setup('defer');f.drag();f.tick();const off=f.canvas.on('connection',event=>{if(event.type==='connectionProgress')throw new Error('host progress failed');});expect(()=>f.canvas.setViewport(f.proposals[0]!)).toThrow('host progress failed');expect(f.canvas.getConnectionState()).toBeNull();off();f.tick();expect(f.proposals).toHaveLength(1);f.canvas.destroy();
});

it('does not replace a newer pointer position delivered reentrantly from the host request',()=>{
 let f:ReturnType<typeof setup>;f=setup('reject',true,8,()=>f.root.dispatchEvent(pointer('pointermove',100,40)));f.drag();f.tick();expect(f.canvas.getConnectionState()?.pointer).toEqual({x:100,y:40});f.tick();expect(f.proposals).toHaveLength(1);f.canvas.destroy();
});
