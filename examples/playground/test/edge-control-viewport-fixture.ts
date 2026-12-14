import '@beehexa/design-tokens/css';
import {createWorkflowCanvas} from '../../../packages/graphkit/src/index.js';
const host=document.querySelector<HTMLElement>('#canvas')!;const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',position:{x:240,y:0},width:40,height:40}],edges:[{id:'ab',source:'a',target:'b',editable:true,controlPoints:[{x:140,y:100}]}]},{jumps:false});canvas.setViewport({x:0,y:0,zoom:1});Object.assign(window,{edgeControlViewport:canvas});
