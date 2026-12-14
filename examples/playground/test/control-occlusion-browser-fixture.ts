import { createWorkflowControlOcclusion } from '../../../packages/graphkit/src/control-occlusion.js';
const scene = document.querySelector<HTMLElement>('#scene')!;
const nodes = [
  {id:'g',x:0,y:0,width:100,height:60,zIndex:0},
  {id:'c',parentId:'g',x:0,y:0,width:100,height:60,zIndex:1},
  {id:'diamond',x:0,y:0,width:100,height:60,zIndex:2,hitShape:'diamond' as const},
  {id:'rect',x:20,y:10,width:50,height:40,zIndex:3},
];
const calls:string[]=[];
for (const node of nodes) { const element=document.createElement('div'); element.id=node.id; Object.assign(element.style,{position:'absolute',left:`${node.x}px`,top:`${node.y}px`,width:`${node.width}px`,height:`${node.height}px`,zIndex:String(node.zIndex),background:'#ddd',clipPath:node.id==='diamond'?'polygon(50% 0%,100% 50%,50% 100%,0% 50%)':''}); element.addEventListener('pointerdown',()=>calls.push(node.id));scene.append(element); }
const manager=createWorkflowControlOcclusion(scene);manager.setNodes(nodes);
const button=(id:string)=>{const value=document.createElement('button');value.id=id;Object.assign(value.style,{position:'absolute',inset:'0',width:'100%',height:'100%',margin:'0',padding:'0'});value.addEventListener('pointerdown',event=>{calls.push(id);value.setPointerCapture(event.pointerId);});return value;};
const child=button('child-resize'),group=button('group-toggle');
manager.mount('resize',child,{ownerId:'c',kind:'resize',bounds:{x:0,y:0,width:100,height:60},zIndex:90});
manager.mount('toggle',group,{ownerId:'g',kind:'group-toggle',bounds:{x:0,y:0,width:100,height:60},zIndex:100});
Object.assign(window,{occlusionTest:{manager,nodes,calls,group}});
