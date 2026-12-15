// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';import {createWorkflowCanvas} from '../canvas.js';
afterEach(()=>{vi.restoreAllMocks();document.body.replaceChildren();});
function pointer(type:string,x:number,y:number){const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:7});return event;}
function setup(zoom:number,units:'screen'|'flow',controlled=false){
 const rect=(x:number,y:number,width:number,height:number)=>({x,y,left:x,top:y,right:x+width,bottom:y+height,width,height,toJSON(){}});
 vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){const id=this.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;const kind=this.dataset.handleKind;if(kind)return rect((id==='a'?100:200)*zoom,10*zoom,10*zoom,10*zoom);return rect(0,0,800,600);});
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},handles:[{id:'out',kind:'source',side:'right'}]},{id:'b',label:'B',position:{x:200,y:0},handles:[{id:'in',kind:'target',side:'left'}]}],edges:[]},{jumps:false,navigation:{controlled},connection:{radius:20,radiusUnits:units}});canvas.setViewport({x:0,y:0,zoom});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,source=host.querySelector<HTMLElement>('[data-node-id=a] [data-handle-kind=source]')!;return{canvas,root,source};
}
it.each([0.5,1,2])('uses flow units for proximity at zoom %s',zoom=>{const f=setup(zoom,'flow',true);f.source.dispatchEvent(pointer('pointerdown',105*zoom,15*zoom));f.root.dispatchEvent(pointer('pointermove',220*zoom,15*zoom));expect(f.canvas.getConnectionState()?.target?.nodeId).toBe('b');f.root.dispatchEvent(pointer('pointermove',230*zoom,15*zoom));expect(f.canvas.getConnectionState()?.target).toBeNull();f.root.dispatchEvent(pointer('pointercancel',230*zoom,15*zoom));f.canvas.destroy();});
it('keeps screen-pixel radius for existing hosts',()=>{const f=setup(2,'screen');f.source.dispatchEvent(pointer('pointerdown',210,30));f.root.dispatchEvent(pointer('pointermove',440,30));expect(f.canvas.getConnectionState()?.target).toBeNull();f.root.dispatchEvent(pointer('pointercancel',440,30));f.canvas.destroy();});

it('rejects unrecognized radius units',()=>{const host=document.createElement('div');expect(()=>createWorkflowCanvas(host,{nodes:[],edges:[]},{connection:{radiusUnits:'invalid' as never}})).toThrow(/radius units/i);});
