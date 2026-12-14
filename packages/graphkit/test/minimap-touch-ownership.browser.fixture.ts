import {createWorkflowMinimap} from '../src/minimap.js';
const host=document.querySelector<HTMLElement>('#host')!,params=new URLSearchParams(location.search),source=params.has('source'),controlled=params.has('controlled');let calls=0,seen=0,prevented=false,trusted=false;
let state={nodes:[{id:'a',position:{x:0,y:0},width:100,height:50}],viewport:{x:0,y:0,zoom:1},pane:{width:400,height:300}};
host.addEventListener('pointerdown',event=>{seen++;prevented=event.defaultPrevented;trusted=event.isTrusted});const map=createWorkflowMinimap(host,state,{autoHide:false,pannable:true,interactionMode:source?'vue-flow':undefined,onViewportChange(viewport){calls++;if(!controlled){state={...state,viewport};map.update(state)}}});
Object.assign(window,{fixture:{read(){const root=host.querySelector<HTMLElement>('.graphkit-minimap')!,r=root.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,calls,seen,prevented,trusted}},destroy(){map.destroy()}}});
