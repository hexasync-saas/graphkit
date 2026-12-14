import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;const result=document.querySelector<HTMLElement>('#result')!;
try {
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:60,y:90},width:100,height:60},{id:'b',label:'B',position:{x:410,y:90},width:100,height:60}],edges:[{id:'ab',source:'a',target:'b'}]},{jumps:false,gesture:{panOnDrag:[1]},navigation:{vueFlowGestures:true}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;canvas.setViewport({x:0,y:0,zoom:1});
  (window as unknown as { middlePan: unknown }).middlePan={ canvas, root, host, node:()=>host.querySelector<HTMLElement>('[data-node-id="a"]')!, edge:()=>host.querySelector<SVGPathElement>('[data-edge-hit="ab"]')!, cleanup:()=>{canvas.destroy();host.remove();} };
  requestAnimationFrame(()=>requestAnimationFrame(()=>{canvas.setViewport({x:0,y:0,zoom:1});result.textContent='ready';}));
} catch (error) {result.textContent=`error ${String(error)}`;}
