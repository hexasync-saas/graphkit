import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;
const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{vueFlowGestures:true,panOnScroll:false,zoomOnScroll:true},gesture:{panActivationKey:'Space'},jumps:false});
canvas.setViewport({x:0,y:0,zoom:1});
Object.assign(window,{fixture:{focus(){host.querySelector<HTMLElement>('.graphkit-canvas')!.focus();},read(){return canvas.getViewport();},destroy(){canvas.destroy();}}});
document.querySelector<HTMLElement>('#result')!.textContent='ready';
