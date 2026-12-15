import { createWorkflowZoomMenu } from '../src/zoom-menu.js';
Object.defineProperty(HTMLElement.prototype,'showPopover',{value:undefined,configurable:true});Object.defineProperty(HTMLElement.prototype,'hidePopover',{value:undefined,configurable:true});
const results: unknown[]=[];
for(const [index,scale,scroll] of [[0,1,0],[1,1,20],[2,2,0]] as const){
  const surface=document.createElement('div');Object.assign(surface.style,{position:'absolute',left:`${index*450}px`,top:'0',width:'400px',height:'240px',border:'20px solid black',overflow:'auto',transform:`scale(${scale})`,transformOrigin:'0 0'});
  const content=document.createElement('div');Object.assign(content.style,{width:'800px',height:'400px'});
  const host=document.createElement('div');Object.assign(host.style,{position:'absolute',left:'80px',top:'80px'});content.append(host);surface.append(content);document.body.append(surface);surface.scrollLeft=scroll;
  const menu=createWorkflowZoomMenu(host,{zoom:1,minZoom:.5,maxZoom:2,fallbackSurface:surface,onZoomTo(){},onFit(){},onError(error){throw error}});menu.setOpen(true);
  const trigger=host.querySelector('button')!.getBoundingClientRect();const options=surface.querySelector<HTMLElement>('[data-workflow-zoom-options]')!.getBoundingClientRect();const box=surface.getBoundingClientRect();
  results.push({scale,scroll,delta:options.left-trigger.left,inside:options.left>=box.left+surface.clientLeft*scale&&options.right<=box.left+(surface.clientLeft+surface.clientWidth)*scale});menu.destroy();surface.remove();
}
document.querySelector('#result')!.textContent=JSON.stringify(results);
