import { createWorkflowCanvas, type WorkflowConnectionLineContext } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';

const host = document.querySelector<HTMLElement>('#canvas')!;
const errors: string[] = []; const events: {type:string; outcome?:string}[] = [];
window.addEventListener('error', event => { errors.push(event.message); event.preventDefault(); });
let canvas: ReturnType<typeof createWorkflowCanvas>; let mounts = 0; let updates = 0; let disposals = 0;
function reset(mode: 'update' | 'failure' | 'replacement' | 'path-update' | 'path-cancel' | 'path-moving') {
  canvas?.destroy(); errors.length = 0; events.length = 0; mounts = 0; updates = 0; disposals = 0;
  canvas = createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:30,y:80},handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]}, {jumps:false,connection: mode.startsWith('path-') ? {line(context: Readonly<WorkflowConnectionLineContext>) {
    if (++updates === 2 && mode !== 'path-moving') {
      if (mode === 'path-cancel') canvas.graphState.updateNode('a',{handles:[]});
      else host.querySelector('.graphkit-canvas')!.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:300,clientY:100,pointerId:7}));
    }
    return mode === 'path-moving' ? `M${context.from.x} ${context.from.y} L${context.to.x} ${context.to.y}` : `M0 0 L${context.to.x} 0`;
  }} : {lineRenderer(container) {
    const id = ++mounts; const path = document.createElementNS('http://www.w3.org/2000/svg','path'); path.dataset.line = String(id); container.append(path);
    return {update(context) {
      if (id === 1 && ++updates === 1) host.querySelector('.graphkit-canvas')!.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:300,clientY:100,pointerId:7}));
      else if (id === 1 && mode !== 'update') {
        if (mode === 'replacement') {
          canvas.graphState.updateNode('a',{handles:[]});
          canvas.graphState.updateNode('a',{handles:[{id:'out',kind:'source',side:'right'}]});
          host.querySelector<HTMLElement>('[data-handle-kind=source]')!.click();
          host.querySelector('.graphkit-canvas')!.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:350,clientY:100,pointerId:7}));
        }
        throw new Error('deferred renderer failure');
      }
      path.dataset.x = String(context.to.x);
    },dispose() {disposals++;path.remove();}};
  }}});
  canvas.on('connection', event => events.push({type:event.type,...(event.outcome ? {outcome:event.outcome}:{})}));
}
reset('update');
Object.assign(window,{lineReentrant:{reset,events,errors,get canvas(){return canvas},get disposals(){return disposals}}});
