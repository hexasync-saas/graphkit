import {createWorkflowCanvas} from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:100,y:100},width:120,height:60}],edges:[]});canvas.setViewport({x:0,y:0,zoom:1});const events:string[]=[];for(const type of ['paneMouseEnter','paneMouseLeave','paneMouseMove','nodeMouseEnter','nodeMouseMove'] as const)canvas.on(type,()=>events.push(type));canvas.on('nodeDragStart', () => events.push('nodeDragStart')); Object.assign(window,{events,canvas});
const nativeEvents: string[] = [];
const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
const node = root.querySelector<HTMLElement>('[data-node-id="a"]')!;
for (const type of ['pointerenter', 'pointermove', 'pointerleave']) root.addEventListener(type, () => nativeEvents.push(`pane:${type}`));
for (const type of ['mouseenter', 'mousemove', 'mouseleave']) node.addEventListener(type, () => nativeEvents.push(`node:${type}`));
Object.assign(window, { nativeEvents });
