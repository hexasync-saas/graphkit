import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;
host.style.setProperty('--graphkit-group-bg','#ff0000');host.style.setProperty('--graphkit-group-border','#00ff00');
const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'Group',position:{x:0,y:0},width:300,height:200,group:{expanded:true}},{id:'child',label:'Child',parentId:'g',position:{x:50,y:50},width:80,height:40},{id:'other',label:'Other',position:{x:400,y:0},width:80,height:40,shape:'subroutine'}],edges:[]},{minimap:{autoHide:false}});
Object.assign(window,{sample:()=>Object.fromEntries(['g','child','other'].map(id=>{const group=host.querySelector(`[data-minimap-node="${id}"]`)!; const path=group.querySelector('path,rect')!; const css=getComputedStyle(path); return [id,{fill:css.fill,stroke:css.stroke,classes:group.getAttribute('class')}]}))});
Object.assign(window,{canvas, host});
document.querySelector('#result')!.textContent='ready';
