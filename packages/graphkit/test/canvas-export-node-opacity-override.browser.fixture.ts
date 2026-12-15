import { createBrowserPngRasterizer, createWorkflowCanvas } from '../src/index.js';
const host=document.querySelector<HTMLElement>('#host')!;const css=document.createElement('style');css.textContent='[data-node-id="dim"]{opacity:.4}';document.head.append(css);
const canvas=createWorkflowCanvas(host,{nodes:[{id:'root',label:'Root',position:{x:40,y:40},width:100,height:60},{id:'dim',label:'Dim',position:{x:240,y:40},width:100,height:60}],edges:[]},{jumps:false});
void(async()=>{
 await new Promise(resolve=>setTimeout(resolve,400));const baseline=await canvas.exportPng();canvas.trace('root',{direction:'out',depth:'all'});
 const rasterize=createBrowserPngRasterizer(document);let seen=false;
 const restored=await canvas.exportPng({rasterize:async(svg,width,height,signal)=>{
   const parsed=new DOMParser().parseFromString(svg,'image/svg+xml');const node=parsed.querySelector<HTMLElement>('[data-node-id="dim"]');if(!node)throw Error('missing node');node.style.opacity='0.4';seen=true;
   return rasterize(new XMLSerializer().serializeToString(parsed),width,height,signal);
 }});
 const a=await createImageBitmap(baseline),b=await createImageBitmap(restored);const board=document.createElement('canvas');board.width=a.width;board.height=a.height;const context=board.getContext('2d')!;context.drawImage(a,0,0);const x=context.getImageData(0,0,a.width,a.height).data;context.clearRect(0,0,a.width,a.height);context.drawImage(b,0,0);const y=context.getImageData(0,0,b.width,b.height).data;let different=0;for(let i=0;i<x.length;i++)if(x[i]!==y[i])different++;a.close();b.close();canvas.destroy();css.remove();document.querySelector('#result')!.textContent=JSON.stringify({seen,different});
})().catch(error=>{document.querySelector('#result')!.textContent=JSON.stringify({error:String(error)})});
