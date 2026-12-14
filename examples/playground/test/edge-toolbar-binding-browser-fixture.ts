import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
import { bindWorkflowEdgeToolbar } from '../../../packages/graphkit/src/edge-toolbar-binding.js';
const host=document.querySelector<HTMLElement>('#canvas')!;
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:40,y:80}},{id:'b',label:'B',position:{x:360,y:80}}],edges:[{id:'e',source:'a',target:'b',label:'Initial',selected:true}]},{jumps:false});
canvas.setViewport({x:0,y:0,zoom:1}); const disposed:string[]=[];
const binding=bindWorkflowEdgeToolbar(canvas,'e',(container,edge)=>{ const button=document.createElement('button'); button.textContent=edge.label ?? ''; container.append(button); return { update(next){ button.textContent=next.label ?? ''; },dispose(){ disposed.push('disposed'); } }; });
Object.assign(window,{edgeToolbarBindingFixture:{canvas,binding,disposed}});
