import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const graph={nodes:[{id:'a',label:'A',position:{x:20,y:20}}],edges:[]};
const pan=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!,graph,{navigation:{wheel:'pan'},gesture:{zoomActivationKey:'Alt'}});
const none=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas2')!,graph,{navigation:{wheel:'none'},gesture:{zoomActivationKey:'Alt'}});
pan.setViewport({x:0,y:0,zoom:1}); none.setViewport({x:0,y:0,zoom:1});
const keys: {key:string; prevented:boolean}[]=[];
document.addEventListener('keydown',event=>{ if (event.ctrlKey && event.key.toLowerCase()==='f') setTimeout(()=>keys.push({key:event.key,prevented:event.defaultPrevented}),0); },true);
Object.assign(window,{zoomActivationFixture:{pan,none,keys}});
