// @vitest-environment jsdom
import { expect,it,vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
import type { observeWorkflowConnection } from '../connection-observer.js';
function pointer(type:string,x:number){const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:10});Object.defineProperty(event,'pointerId',{value:7});return event;}
it('attaches midway, observes viewport and scroll, proposed outcome and canvas isolation',()=>{
  const host=document.createElement('div');const host2=document.createElement('div');document.body.append(host,host2);
  const graph={nodes:[{id:'a',label:'A',position:{x:0,y:0},handles:[{id:'out',kind:'source' as const,side:'right' as const}]},{id:'b',label:'B',position:{x:200,y:0},handles:[{id:'in',kind:'target' as const,side:'left' as const}]}],edges:[]};
  const canvas=createWorkflowCanvas(host,graph,{connection:{onCommit:()=> 'proposed'}});const other=createWorkflowCanvas(host2,graph);
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;let left=0;vi.spyOn(root,'getBoundingClientRect').mockImplementation(()=>({left,top:0,width:800,height:400,right:left+800,bottom:400,x:left,y:0,toJSON(){}} as DOMRect));
  const handle=host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!;
  handle.dispatchEvent(pointer('pointerdown',10));root.dispatchEvent(pointer('pointermove',50));
  expect(canvas.getConnectionState()?.started).toBe(true);const observer=canvas.createConnectionObserver();const otherObserver=other.createConnectionObserver();expect(observer.get()).toMatchObject({inProgress:true,to:{x:50,y:10}});expect(otherObserver.get().inProgress).toBe(false);
  canvas.setViewport({x:10,y:0,zoom:2});expect(observer.get().to).toEqual({x:20,y:5});left=20;document.dispatchEvent(new Event('scroll'));expect(observer.get().to).toEqual({x:10,y:5});
  const updates:unknown[]=[];observer.subscribe(event=>updates.push(event));root.dispatchEvent(pointer('pointercancel',50));expect(updates.at(-1)).toMatchObject({state:{inProgress:false},outcome:'cancelled'});
  handle.click();host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind="target"]')!.click();expect(updates.at(-1)).toMatchObject({state:{inProgress:false},outcome:'proposed'});expect(canvas.getSnapshot().edges).toHaveLength(0);
  observer.destroy();otherObserver.destroy();canvas.destroy();other.destroy();host.remove();host2.remove();vi.restoreAllMocks();
});
it('lets a renderer subscribe before canvas returns and cleans its observer on replacement',()=>{
  const host=document.createElement('div');document.body.append(host);const registry=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(()=>{});let observer:ReturnType<typeof observeWorkflowConnection>|undefined;const dispose=vi.fn();
  registry.register('node','custom',(_container,context)=>{observer=context.commands.createConnectionObserver!();return {update(){},dispose};});
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',type:'custom',position:{x:0,y:0}}],edges:[]},{renderers:registry});expect(observer).toBeDefined();expect(observer!.get().inProgress).toBe(false);
  canvas.graphState.updateNode('a',{type:undefined});expect(dispose).toHaveBeenCalledTimes(1);expect(()=>observer!.refresh()).toThrow(/destroyed/);canvas.destroy();host.remove();
});
