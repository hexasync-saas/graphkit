import { createWorkflowCanvas } from '../src/index.js';
const host=document.querySelector<HTMLElement>('#host')!;
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'Alpha',position:{x:40,y:40},width:150,height:60,style:{boxShadow:'10px 0 0 red'}},{id:'b',label:'Beta',position:{x:300,y:40},width:150,height:60,style:{boxShadow:'5px 0 0 blue'}}],edges:[]},{jumps:false});
Object.assign(window,{previewCanvas:canvas});
canvas.setFindOpen(true);const input=host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;input.value='Alpha';input.dispatchEvent(new Event('input',{bubbles:true}));
document.querySelector('#result')!.textContent='ready';
