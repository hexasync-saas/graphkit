import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/index.js';
const host=document.querySelector<HTMLElement>('#host')!;
const css=document.createElement('style'); css.textContent='[data-node-id="css"] { opacity: .4 } [data-node-id="important"], [data-node-id="inline-important"] { opacity: .8 !important }'; document.head.append(css);
const culled=document.documentElement.dataset.mode==='culled'; const offset=culled?1200:40;
const culling: WorkflowCanvasCullingCapability={canCapture:()=>true,revision:()=>1,subscribeInvalidation:()=>()=>{},nodeBounds:node=>({x:node.position.x,y:node.position.y,width:node.width!,height:node.height!}),async stage({root,detached,signal}){
 signal.throwIfAborted(); const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:-10000px;width:800px;height:600px';document.body.append(frame);const child=frame.contentDocument!;
 for(const style of document.head.querySelectorAll('style'))child.head.append(child.importNode(style,true));
 const copy=child.importNode(root,true) as HTMLElement;child.body.append(copy);const scene=copy.querySelector<HTMLElement>('[data-workflow-scene]')!;
 for(const item of detached)scene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(child.importNode(item.element,true));
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return {scene,dispose(){frame.remove()}};
}};
const canvas=createWorkflowCanvas(host,{nodes:[{id:'css',label:'CSS',position:{x:offset,y:40},width:100,height:60},{id:'inline',label:'Inline',position:{x:offset+200,y:40},width:100,height:60,style:{opacity:0.6}},{id:'important',label:'Important',position:{x:offset+400,y:40},width:100,height:60,style:{opacity:0.6}},{id:'inline-important',label:'Inline important',position:{x:offset+600,y:40},width:100,height:60,style:{opacity:'0.6 !important'}}],edges:[]},{jumps:false,...(culled?{onlyRenderVisibleElements:true,culling}:{})});
void(async()=>{if(culled)canvas.setViewport({x:0,y:0,zoom:1});await new Promise(resolve=>setTimeout(resolve,400));const proxies=host.querySelectorAll('[data-workflow-culling-proxy]').length;
 const capture=async()=>{let out:Record<string,string>={};await canvas.exportPng({rasterize:async svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml');out=Object.fromEntries([...doc.querySelectorAll<HTMLElement>('[data-node-id]')].map(n=>[n.dataset.nodeId!,n.style.opacity]));return new Blob(['x'],{type:'image/png'})}});return out};
 const normal=await capture();canvas.trace('css',{direction:'out',depth:'all'});const live=[...host.querySelectorAll<HTMLElement>('[data-node-id]')].map(n=>[n.dataset.nodeId,getComputedStyle(n).opacity]);const traced=await capture();canvas.clearTrace();const restored=getComputedStyle(host.querySelector('[data-node-id=inline]')!).opacity;canvas.destroy();css.remove();document.querySelector('#result')!.textContent=JSON.stringify({proxies,normal,live,traced,restored});
})().catch(error=>{document.querySelector('#result')!.textContent=JSON.stringify({error:String(error)})});
