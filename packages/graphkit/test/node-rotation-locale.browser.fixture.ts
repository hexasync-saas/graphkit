import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
import { bindWorkflowNodeRotation } from '../src/node-rotation.js';
const host=document.querySelector<HTMLElement>('#host')!; const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'Before',position:{x:0,y:0},width:100,height:100,data:{angle:0}}],edges:[]},{jumps:false});
const angle=(node:Readonly<WorkflowCanvasNode>)=>(node.data as {angle:number}).angle;
const rotation=bindWorkflowNodeRotation(canvas,{nodeId:'a',element:()=>host.querySelector('[data-node-id=a]'),angle,withAngle:(node,value)=>({...node,data:{angle:value}}),request:()=> 'accept'});
Object.assign(window,{canvas,rotation});
