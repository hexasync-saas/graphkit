import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const host = document.querySelector<HTMLElement>('#host')!; let canvas: ReturnType<typeof createWorkflowCanvas>; let shadow: ShadowRoot;
const setup = (mode: 'open' | 'closed', nested = false, body = false) => {
  canvas?.destroy(); host.replaceChildren(); const shell=document.createElement('div'); host.append(shell); const outer=shell.attachShadow({mode}); if (nested) { const inner=document.createElement('div'); outer.append(inner); shadow=inner.attachShadow({mode}); } else shadow=outer; const frame=document.createElement('div'); Object.assign(frame.style,{width:'800px',height:'500px'}); shadow.append(frame);
  const renderers=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(()=>{}); renderers.register('handle','large',container=>{Object.assign((container as HTMLElement).style,{width:'80px',height:'40px',background:'red'}); return { update(){},dispose(){} };});
  canvas=createWorkflowCanvas(frame,{nodes:[{id:'a',label:'A',position:{x:50,y:100},width:100,height:60,handles:[{id:'out',kind:'source',side:'right'}]},{id:'b',label:'B',connectOnBody:body,position:{x:350,y:100},width:100,height:60,handles:[{id:'in',kind:'target',side:'left',type:'large'}]}],edges:[]},{jumps:false,renderers,connection:{radius:5,autoPan:false}});
  canvas.setViewport({x:0,y:0,zoom:1});
};
const bodyPoint=()=>{const r=shadow.querySelector<HTMLElement>('[data-node-id=b]')!.getBoundingClientRect();return {x:r.left+r.width*.8,y:r.top+r.height/2};};
const disableHitTest=()=>Object.defineProperty(shadow,'elementFromPoint',{value:undefined,configurable:true});
const points=(center = false)=>{const source=shadow.querySelector<HTMLElement>('[data-node-id=a] [data-handle-kind=source]')!.getBoundingClientRect();const target=shadow.querySelector<HTMLElement>('[data-node-id=b] [data-handle-kind=target]')!.getBoundingClientRect();return {source:{x:source.x+source.width/2,y:source.y+source.height/2},target:{x:target.left+(center?target.width/2:3),y:target.top+target.height/2},targetWidth:target.width,hit:shadow.elementFromPoint?.(target.left+3,target.top+target.height/2)?.outerHTML.slice(0,120)};};
Object.assign(window,{fixture:{setup,points,bodyPoint,disableHitTest,read:()=>({target:canvas.getConnectionState()?.target?.nodeId??null,edges:canvas.graphState.getSnapshot().edges.length}),destroy:()=>canvas.destroy()}});document.querySelector<HTMLElement>('#result')!.textContent='ready';
