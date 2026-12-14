// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; };
it.each([false, true])('reports only the directly dragged renderer and clears on commit/cancel (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host); const values = new Map<string, boolean | undefined>();
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('node', 'custom', (_container, context) => { const set = (next: WorkflowCanvasRendererContext) => { values.set(next.id, (next as WorkflowCanvasRendererContext & { dragging?: boolean }).dragging); }; set(context); return { update: set, dispose() {} }; });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', selected: true, position: { x: 0, y: 0 } }, { id: 'b', label: 'B', type: 'custom', selected: true, position: { x: 100, y: 0 } }], edges: [] }, { jumps: false, renderers, controlled: { nodes: controlled } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const node = host.querySelector<HTMLElement>('[data-node-id=a]')!;
    expect(values.get('a')).toBe(false); expect(values.get('b')).toBe(false);
    for (const end of ['pointerup', 'pointercancel']) {
      node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 20));
      expect(values.get('a')).toBe(true); expect(values.get('b')).toBe(false); expect((canvas.getSnapshot().nodes.find(node => node.id === 'a') as { dragging?: boolean }).dragging).not.toBe(true);
      node.dispatchEvent(pointer(end, 20)); expect(values.get('a')).toBe(false); expect(values.get('b')).toBe(false);
    }
    expect((canvas.getSnapshot().nodes.find(node => node.id === 'a') as { dragging?: boolean }).dragging).not.toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps start/stop ordering and clears renderer dragging when its update cancels reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host); const states: boolean[] = [], events: string[] = []; let canvas: ReturnType<typeof createWorkflowCanvas> | undefined;
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('node', 'custom', (_container, context) => { const update = (next: WorkflowCanvasRendererContext) => { states.push(next.dragging === true); if (next.dragging && canvas) canvas.interaction.setFlags({ nodesDraggable: false }); }; update(context); return { update, dispose() {} }; });
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', selected: true, position: { x: 0, y: 0 } }], edges: [] }, { jumps: false, renderers });
  try { canvas.on('nodeDragStart', () => events.push('start')); canvas.on('nodeDragStop', () => events.push('stop')); const node = host.querySelector<HTMLElement>('[data-node-id=a]')!; node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 20)); expect(events).toEqual(['start', 'stop']); expect(states).toContain(true); expect(states.at(-1)).toBe(false); }
  finally { canvas.destroy(); host.remove(); }
});

it.each([false,true])('does not mark a directly dragged node while dragging the selection overlay (controlled=%s)', controlled => {
 const host=document.createElement('div');document.body.append(host);const seen=new Map<string,boolean>();const renderers=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(()=>{});renderers.register('node','custom',(_el,ctx)=>{const update=(next:WorkflowCanvasRendererContext)=>seen.set(next.id,!!next.dragging);update(ctx);return{update,dispose(){}}});
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',type:'custom',position:{x:10,y:10},width:40,height:40},{id:'b',label:'B',type:'custom',position:{x:100,y:10},width:40,height:40}],edges:[]},{renderers,controlled:{nodes:controlled}});
 const event=(type:string,x:number,y:number,shiftKey=false)=>{const e=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y,shiftKey});Object.defineProperty(e,'pointerId',{value:7});return e;};
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;root.dispatchEvent(event('pointerdown',0,0,true));root.dispatchEvent(event('pointermove',150,60));root.dispatchEvent(event('pointerup',150,60));if(controlled){const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:true}))});}const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;const starts:string[]=[];canvas.on('nodeDragStart',e=>starts.push(e.node.id));overlay.dispatchEvent(event('pointerdown',70,20));root.dispatchEvent(event('pointermove',90,40));expect(starts).toEqual(['a']);expect(seen.get('a')).toBe(false);expect(seen.get('b')).toBe(false);root.dispatchEvent(event('pointercancel',90,40));}
 finally {canvas.destroy();host.remove();}
});
