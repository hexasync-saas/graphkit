import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector('#host') as HTMLElement;
const canvas = createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:50,y:140}},{id:'b',label:'B',position:{x:400,y:140}}],edges:[{id:'e',source:'a',target:'b',type:'straight',markerStart:{type:'arrowclosed',color:'red'},markerEnd:{type:'arrowclosed',color:'red'}}]}, {jumps:false});
const path=host.querySelector<SVGPathElement>('[data-edge-id="e"]')!;
const point=(n:number)=>{const p=path.getPointAtLength(n);const t=p.matrixTransform(path.getScreenCTM()!);return {x:t.x,y:t.y}};
const markers=['start','end'].map(e=>{const id=path.getAttribute(`marker-${e}`)!.slice(5,-1);const m=document.getElementById(id)!;return {orient:m.getAttribute('orient'),width:m.getAttribute('markerWidth')}});
(document.querySelector('#result') as HTMLElement).textContent=JSON.stringify({markers,start:point(0),end:point(path.getTotalLength())});
(window as any).cleanupFixture=()=>canvas.destroy();
