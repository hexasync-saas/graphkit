import { createWorkflowCanvas } from '../src/index.js';
const host=document.querySelector<HTMLElement>('#host')!;const nodes=Array.from({length:30},(_,i)=>({id:`n${i}`,label:`Node ${i}`,position:{x:0,y:i*100}}));const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{jumps:false});canvas.setFindOpen(true);document.body.style.height='2000px';document.querySelector('#result')!.textContent='ready';
Object.assign(window, { findScrollCanvas: canvas });
