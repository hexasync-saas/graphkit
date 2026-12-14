import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import { explicitMarkerPaint } from '../demo/whiteboard-explicit-marker.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [
 { id:'a', label:'A', position:{x:0,y:0} }, { id:'b', label:'B', position:{x:300,y:0} },
], edges: [{id:'e',source:'a',target:'b',markerEnd:{type:'arrowclosed',width:7,height:7}}] }, {jumps:false});
void (async () => {
 await new Promise(resolve => setTimeout(resolve, 400));
 const read = () => { const path = host.querySelector<SVGPathElement>('[data-edge-id=e]')!; return explicitMarkerPaint(path,getComputedStyle(path)) ?? null; };
 const closed=read();
 const firstPath=host.querySelector<SVGPathElement>('[data-edge-id=e]')!;
 const firstId=firstPath.getAttribute('marker-end')!.match(/#(.+)\)/)![1]!;
 const firstMarker=document.getElementById(firstId)!;
 const orientations = ['0','90','180','270','360','450','-270','720','-450','0.25turn','100grad','89.9999999','90.000001','1.5707963267948966rad','90000000000000090'].map(value=>{firstMarker.setAttribute('orient',value);return read()?.direction ?? null;});
 firstMarker.setAttribute('orient','auto');

 canvas.graphState.updateEdge('e',{markerEnd:{type:'arrow',width:7,height:7}}); const open=read();
 const path=host.querySelector<SVGPathElement>('[data-edge-id=e]')!;const markerId=path.getAttribute('marker-end')!.match(/#(.+)\)/)![1]!;
 const shape=document.getElementById(markerId)!.firstElementChild as SVGPathElement;shape.style.strokeDasharray='1 1';const modified=read();shape.style.strokeDasharray='';
 canvas.graphState.updateEdge('e',{markerEnd:{type:'arrowclosed',width:12.5,height:5,markerUnits:'userSpaceOnUse'}});const differentSize=read();const p=host.querySelector<SVGPathElement>('[data-edge-id=e]')!;const id=p.getAttribute('marker-end')!.match(/#(.+)\)/)![1]!;document.getElementById(id)!.setAttribute('preserveAspectRatio','none');const badAspect=read();
 canvas.graphState.updateEdge('e',{markerEnd:null});const removed=read();
 canvas.destroy();document.querySelector('#result')!.textContent=JSON.stringify({closed,orientations,open,modified,differentSize,badAspect,removed});
})().catch(error=>{document.querySelector('#result')!.textContent=JSON.stringify({error:String(error)});});
