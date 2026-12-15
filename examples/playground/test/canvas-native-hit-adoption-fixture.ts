import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
import { createWorkflowNativeEdgeHitLayer } from '../../../packages/graphkit/test/prototypes/native-edge-hit-layer.js';
const host=document.querySelector<HTMLElement>('#canvas')!;
const canvas=createWorkflowCanvas(host,{nodes:[
 {id:'a',label:'A',position:{x:40,y:70},width:100,height:70,handles:[{id:'out',kind:'source',side:'right'}]},
 {id:'b',label:'B',position:{x:360,y:70},width:100,height:70,handles:[{id:'in',kind:'target',side:'left'}]},
],edges:[{id:'ab',source:'a',target:'b',sourceHandle:'out',targetHandle:'in',reconnectable:true}]},{jumps:false});
canvas.setViewport({x:0,y:0,zoom:1});
const scene=host.querySelector<HTMLElement>('[data-workflow-scene]')!,hit=scene.querySelector<SVGPathElement>('[data-edge-hit=ab]')!;
const manager=createWorkflowNativeEdgeHitLayer(scene);const oldStyle=document.createElement('style');oldStyle.textContent='svg[data-workflow-edge-layer] path[data-edge-hit] { stroke-width: 25px; }';
function style(){const s=getComputedStyle(hit),m=hit.getScreenCTM();return {width:s.strokeWidth,cap:s.strokeLinecap,join:s.strokeLinejoin,dash:s.strokeDasharray,transform:s.transform,matrix:m?[m.a,m.b,m.c,m.d,m.e,m.f]:null};}
function point(){const el=scene.querySelector<SVGCircleElement>('[data-reconnect-edge=ab][data-reconnect-endpoint=source]')!;const r=el.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const target=document.elementFromPoint(x,y);return {x,y,reconnect:target?.getAttribute('data-reconnect-edge'),edge:target?.getAttribute('data-edge-hit')};}
function adopt(){manager.mount(hit,{id:'ab',geometry:canvas.getEdgeRoute('ab')!.geometry,strokeWidth:16,zIndex:0,raisedZIndex:2147483647,fallbackZIndex:1});}
Object.assign(window,{canvasAdoption:{canvas,scene,hit,manager,oldStyle,style,point,adopt}});
