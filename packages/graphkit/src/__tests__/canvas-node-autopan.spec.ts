// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';import {createWorkflowCanvas} from '../canvas.js';
afterEach(()=>{vi.restoreAllMocks();document.body.replaceChildren();});
function pointer(type:string,x:number,y:number){const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:7});return event;}
function setup(settings:{enabled?:boolean;speed?:number}={},result:'accept'|'reject'|'defer'='accept'){
 const frames=new Map<number,FrameRequestCallback>();let frame=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frames.set(++frame,callback);return frame;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{frames.delete(id)});
 const host=document.createElement('div');document.body.append(host);const proposals:{x:number;y:number;zoom:number}[]=[];const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:100,y:20},width:40,height:40}],edges:[]},{nodeAutoPan:settings,navigation:{controlled:result==='defer',request:next=>{proposals.push({...next});return result;}}});
 const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;Object.defineProperties(root,{clientWidth:{value:200},clientHeight:{value:100}});vi.spyOn(root,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:200,bottom:100,width:200,height:100,toJSON:()=>({})});canvas.setViewport({x:0,y:0,zoom:1});proposals.length=0;
 const tick=()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(0));};const drag=()=>{node.dispatchEvent(pointer('pointerdown',110,40));node.dispatchEvent(pointer('pointermove',190,40));};return{canvas,root,node,proposals,tick,drag};
}
it.each(['accept','defer'] as const)('pauses auto-pan for a second touch and resumes after it leaves (%s)', result => {
 const f=setup({},result);const touch=(target:EventTarget,type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:40});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});target.dispatchEvent(event);};
 try {touch(f.node,'pointerdown',7,110);touch(f.node,'pointermove',7,190);f.tick();const before=f.canvas.getViewport().x;const count=f.proposals.length;
   touch(document,'pointerdown',8,120);f.tick();expect(f.canvas.getViewport().x).toBe(before);expect(f.proposals).toHaveLength(count);
   touch(document,'pointerup',8,120);f.tick();expect(f.proposals).toHaveLength(count+1);
   touch(f.root,'pointercancel',7,190);const stopped=f.proposals.length;f.tick();expect(f.proposals).toHaveLength(stopped);
 } finally {f.canvas.destroy();}
});
it('allows disabling node auto-pan and choosing speed',()=>{
 const disabled=setup({enabled:false});disabled.drag();disabled.tick();expect(disabled.canvas.getViewport().x).toBe(0);disabled.canvas.destroy();vi.restoreAllMocks();
 const custom=setup({speed:3});custom.drag();custom.tick();expect(custom.canvas.getViewport().x).toBe(-3);custom.canvas.destroy();
});
it.each(['reject','defer'] as const)('does not move the preview or repeat proposals when host %ss',result=>{
 const f=setup({},result);f.drag();const before=f.node.style.left;f.tick();expect(f.canvas.getViewport().x).toBe(0);expect(f.node.style.left).toBe(before);expect(f.proposals).toHaveLength(1);f.tick();expect(f.proposals).toHaveLength(1);f.canvas.destroy();
});
it('resumes a deferred drag auto-pan only after host sync',()=>{
 const f=setup({},'defer');f.drag();f.tick();const before=f.node.style.left;expect(f.proposals).toHaveLength(1);f.canvas.setViewport(f.proposals[0]!);expect(f.node.style.left).not.toBe(before);f.tick();expect(f.proposals).toHaveLength(2);f.root.dispatchEvent(pointer('pointercancel',190,40));f.tick();expect(f.proposals).toHaveLength(2);f.canvas.destroy();
});
it('does not resume a rejected proposal or an acknowledgement with a different identity',()=>{
 const rejected=setup({},'reject');rejected.drag();rejected.tick();expect(rejected.proposals).toHaveLength(1);rejected.canvas.setViewport(rejected.proposals[0]!);rejected.tick();expect(rejected.proposals).toHaveLength(1);rejected.canvas.destroy();vi.restoreAllMocks();
 const stale=setup({},'defer');stale.drag();stale.tick();stale.canvas.setViewport(stale.proposals[0]!,{proposalId:'other'});stale.tick();expect(stale.proposals).toHaveLength(1);stale.canvas.destroy();
});
it('rejects invalid auto-pan options',()=>{
 const host=document.createElement('div');const graph={nodes:[],edges:[]};expect(()=>createWorkflowCanvas(host,graph,{nodeAutoPan:{speed:-1}})).toThrow(/auto-pan/i);expect(()=>createWorkflowCanvas(host,graph,{nodeAutoPan:{enabled:'no' as never}})).toThrow(/auto-pan/i);
});
it('applies a synchronously acknowledged viewport once without duplicating drag movement',()=>{
 const frames=new Map<number,FrameRequestCallback>();let id=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{frames.set(++id,cb);return id;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(key=>{frames.delete(key)});
 const host=document.createElement('div');document.body.append(host);let canvas:ReturnType<typeof createWorkflowCanvas>|undefined;let calls=0;
 canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:100,y:20},width:40,height:40}],edges:[]},{navigation:{controlled:true,request:(next,context)=>{calls++;canvas?.setViewport(next,{proposalId:context.proposalId});return 'accept';}}});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;Object.defineProperties(root,{clientWidth:{value:200},clientHeight:{value:100}});vi.spyOn(root,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:200,bottom:100,width:200,height:100,toJSON:()=>({})});canvas.setViewport({x:0,y:0,zoom:1});node.dispatchEvent(pointer('pointerdown',110,40));node.dispatchEvent(pointer('pointermove',190,40));const before=parseFloat(node.style.left);const pending=[...frames.values()];frames.clear();pending.forEach(cb=>cb(0));expect(calls).toBe(1);expect(canvas.getViewport().x).toBe(-8);expect(parseFloat(node.style.left)).toBe(before+8);canvas.destroy();expect(frames.size).toBe(0);
});
