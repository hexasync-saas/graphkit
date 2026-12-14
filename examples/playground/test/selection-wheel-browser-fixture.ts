import {createWorkflowCanvas} from '../../../packages/graphkit/src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:200,y:200},width:100,height:100}],edges:[]},{navigation:{vueFlowGestures:true}});
canvas.setGesturePolicy({selectionOnDrag:true,panOnDrag:false,selectionThresholdMode:'vue-flow'});canvas.setViewport({x:0,y:0,zoom:1});
Object.assign(window,{fixture:{read(){return {viewport:canvas.getViewport(),box:!!host.querySelector('[style*="dashed"]')}},reset(){canvas.setViewport({x:0,y:0,zoom:1})},destroy(){canvas.destroy()}}});document.querySelector('#result')!.textContent='ready';