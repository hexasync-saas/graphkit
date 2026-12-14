import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const mode = new URLSearchParams(location.search).get('mode') ?? 'mouse';
if (mode === 'transform') host.style.transform = 'translateX(5px)';
const canvas = createWorkflowCanvas(host, { nodes: [
  { id:'a', label:'A', position:{x:100,y:100}, width:200, height:120, selected:true, resizable:true, style:{overflow:'hidden'} },
  { id:'b', label:'B', position:{x:420,y:100}, width:200, height:120, selected:true, resizable:true, style:{overflow:'hidden'} },
], edges:[] }, { jumps:false, navigation:{vueFlowGestures:true}, ...(mode === 'nopan' ? {gesture:{panOnDrag:false}} : {}) });
const events: string[] = []; let hostClicks=0; let hostDowns=0;
canvas.on('viewport', e => { events.push(`viewport:${e.type}`); if(mode==='reentry' && e.type==='cancel') canvas.setViewport({x:500,y:30,zoom:1}); if(mode==='line-moved' && e.type==='cancel') host.querySelector<HTMLElement>('[data-node-id=b] [data-resize-line=e]')!.style.width='1px'; });
canvas.on('resize', e => { events.push(`resize:${e.type}:${e.outcome ?? ''}`); if(mode==='resize-start-viewport' && e.type==='resizeStart') canvas.setViewport({x:50,y:30,zoom:1}); });
host.addEventListener('pointerdown',()=>{hostDowns++});host.addEventListener('click',()=>{hostClicks++});
if(mode==='prevent') host.querySelector('[data-workflow-scene]')!.addEventListener('pointerdown',event=>event.preventDefault());
Object.assign(window,{fixture:{
  async setup(zoom:number) {canvas.setViewport(zoom===2 ? {x:-600,y:-100,zoom} : {x:30,y:30,zoom});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},
  point(offset=5) {const r=host.querySelector<HTMLElement>('[data-node-id=b]')!.getBoundingClientRect();return {x:r.right+offset,y:r.top+r.height*.75};},
  suppressNextClick(){host.querySelector('.graphkit-canvas')!.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation()},{capture:true,once:true});},
  async setTarget(value:string){host.querySelector<HTMLElement>('.graphkit-canvas')!.style.setProperty('--bh-size-target-minimum',value);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},
  read(){return {bounds:canvas.getNodeBounds('b'),viewport:canvas.getViewport(),events:[...events],hostClicks,hostDowns};},
  addHostAction(x:number,y:number){const el=document.createElement('button');el.id='host-action';el.style.cssText=`position:fixed;left:${x-10}px;top:${y-10}px;width:20px;height:20px;z-index:99999`;el.addEventListener('click',()=>{hostClicks++});document.body.append(el);},
  destroy(){canvas.destroy()},
}});
document.querySelector('#result')!.textContent='ready';
