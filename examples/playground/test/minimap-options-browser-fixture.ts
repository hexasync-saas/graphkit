import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
import { createWorkflowMinimap } from '../../../packages/graphkit/src/minimap.js';
const graph=()=>({nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:1000,y:700}}],edges:[{id:'e',source:'a',target:'b'}]});
const a=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!,graph(),{jumps:false,minimap:{autoHide:false}});
const b=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas2')!,graph(),{jumps:false,minimap:{autoHide:false}});
a.setViewport({x:0,y:0,zoom:1}); b.setViewport({x:0,y:0,zoom:1});
function controlled() { const host=document.createElement('div');host.id='controlled-minimap-test';host.style.cssText='position:relative;width:600px;height:300px';document.body.append(host);const proposals:unknown[]=[];const canvas=createWorkflowCanvas(host,graph(),{jumps:false,navigation:{controlled:true,request:viewport=>{proposals.push({...viewport});return 'defer'}},minimap:{autoHide:false,geometryMode:'vue-flow',interactionMode:'vue-flow',pannable:true,zoomable:true}});canvas.setViewport({x:0,y:0,zoom:1});return {canvas,proposals,dispose(){canvas.destroy();host.remove()}}; }
function zeroNodes() { const host=document.createElement('div');document.body.append(host);const state={nodes:[{id:'ready',position:{x:0,y:0},width:20,height:20},{id:'pending',position:{x:50,y:0},width:0,height:20}],viewport:{x:0,y:0,zoom:1},pane:{width:100,height:100}};const minimap=createWorkflowMinimap(host,state,{geometryMode:'vue-flow',autoHide:false,nodeColor:node=>node.id==='ready'?undefined:'red',onViewportChange:()=>{}});const hidden=!host.querySelector('[data-minimap-node="pending"]');const fallback=host.querySelector('[data-minimap-node="ready"] path')?.getAttribute('fill');minimap.update({...state,nodes:state.nodes.map(node=>node.id==='pending'?{...node,width:10}:node)});const ready=host.querySelector('[data-minimap-node="pending"] path')?.getAttribute('fill');minimap.destroy();host.remove();return {hidden,fallback,ready}; }
function nodeShape() {
  const host=document.createElement('div');document.body.append(host);
  const minimap=createWorkflowMinimap(host,{nodes:[{id:'node',position:{x:10,y:15},width:40,height:30,shape:'diamond',selected:true}],viewport:{x:0,y:0,zoom:1},pane:{width:100,height:100}},{autoHide:false,onViewportChange:()=>{}});
  try {
    const root=host.querySelector<HTMLElement>('.graphkit-minimap')!;root.focus();
    const node=()=>host.querySelector('[data-minimap-node="node"]')!;
    const legacy=node().firstElementChild!.localName;
    minimap.setOptions({nodeShapeMode:'vue-flow'});
    const rect=node().querySelector<SVGRectElement>('rect')!;
    const source={tag:rect.localName,x:rect.x.baseVal.value,y:rect.y.baseVal.value,width:rect.width.baseVal.value,height:rect.height.baseVal.value,rx:rect.rx.baseVal.value,ry:rect.ry.baseVal.value,center:rect.isPointInFill(new DOMPoint(30,30)),corner:rect.isPointInFill(new DOMPoint(10,15)),selected:node().classList.contains('graphkit-minimap-selected'),focused:document.activeElement===root};
    minimap.setOptions({nodeBorderRadius:3});const updated=node().querySelector<SVGRectElement>('rect')!.rx.baseVal.value;
    minimap.setOptions({nodeShapeMode:'legacy'});return {legacy,source,updated,restored:node().firstElementChild!.localName,focused:document.activeElement===root};
  } finally {minimap.destroy();host.remove();}
}
function captureGesture() {
  const host=document.createElement('div');host.style.cssText='position:fixed;left:20px;top:20px;z-index:99999';document.body.append(host);
  const proposals:unknown[]=[];const minimap=createWorkflowMinimap(host,{nodes:[{id:'a',position:{x:0,y:0},width:30,height:30}],viewport:{x:0,y:0,zoom:1},pane:{width:100,height:100}},{autoHide:false,interactionMode:'vue-flow',pannable:true,onViewportChange:value=>proposals.push(value)});
  const root=host.querySelector<HTMLElement>('.graphkit-minimap')!;const thief=document.createElement('div');host.append(thief);let pointerId=-1;root.addEventListener('pointerdown',event=>{pointerId=event.pointerId});
  const events:unknown[]=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,event=>{const p=event as PointerEvent;events.push({type,id:p.pointerId,pointerType:p.pointerType,x:p.clientX,button:p.button})});
  return {root,thief,proposals,events,transfer(){thief.setPointerCapture(pointerId)},dispose(){minimap.destroy();host.remove()}};
}
Object.assign(window,{minimapOptionsFixture:{a,b,controlled,zeroNodes,nodeShape,captureGesture}});
