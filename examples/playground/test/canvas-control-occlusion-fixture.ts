import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const host=document.querySelector<HTMLElement>('#canvas')!;
const canvas=createWorkflowCanvas(host,{nodes:[
  {id:'group',label:'Group',position:{x:60,y:50},width:200,height:150,group:{expanded:true},zIndex:0},
  {id:'child',label:'Child',parentId:'group',position:{x:60,y:60},width:80,height:60,selected:true,resizable:true,zIndex:0},
  {id:'other',label:'Other',position:{x:500,y:300},width:80,height:60,zIndex:100},
],edges:[]},{zIndexMode:'manual',jumps:false});
canvas.setViewport({x:0,y:0,zoom:1});Object.assign(window,{canvasOcclusion:canvas});
