// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

it.each([false, true])('reports transient connection state and clears it without changing graph (controlled=%s)', controlled => {
 const host = document.createElement('div'); document.body.append(host);
 const seen = new Map<string, WorkflowCanvasRendererContext>();
 const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
 registry.register('handle', 'custom', (_host, context) => { const update = (value: WorkflowCanvasRendererContext) => { seen.set(value.id, value); }; update(context); return { update, dispose() {} }; });
 const canvas = createWorkflowCanvas(host, { nodes: [
  {id:'a',label:'A',position:{x:0,y:0},handles:[{id:'out',kind:'source',side:'right',type:'custom'}]},
  {id:'b',label:'B',position:{x:200,y:0},handles:[{id:'in',kind:'target',side:'left',type:'custom'}]},
 ], edges: [] }, {renderers: registry, controlled:{edges:controlled}, connection:{validate:()=>false}});
 const handle = (node:string) => host.querySelector<HTMLElement>(`[data-node-id="${node}"] [data-handle-kind]`)!;
 const a=JSON.stringify(['a','source','out']), b=JSON.stringify(['b','target','in']);
 try {
  handle('a').click();
  expect(seen.get(a)?.handleConnection).toMatchObject({connectingFrom:true, connectingTo:false});
  expect(handle('a').dataset.connectionFrom).toBe('true');
  handle('b').dispatchEvent(new MouseEvent('pointermove',{bubbles:true,clientX:200,clientY:0}));
  expect(seen.get(b)?.handleConnection).toMatchObject({connectingTo:true,valid:false});
  expect(handle('b').dataset.connectionValid).toBe('false');
  handle('b').click();
  expect(seen.get(a)?.handleConnection).toMatchObject({connectingFrom:false,connectingTo:false});
  expect(handle('b').hasAttribute('data-connection-valid')).toBe(false);
  expect(canvas.getSnapshot().edges).toHaveLength(0);
 } finally { canvas.destroy(); host.remove(); }
});

it('clears the remaining handles if a renderer removes the start handle reentrantly', () => {
 const host=document.createElement('div');document.body.append(host);let canvas!:ReturnType<typeof createWorkflowCanvas>;let removed=false;
 const registry=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(()=>{});
 registry.register('handle','custom',()=>({update(context){if(context.handleConnection?.connectingFrom&&!removed){removed=true;canvas.graphState.updateNode('a',{handles:[]});}},dispose(){}}));
 canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},handles:[{id:'out',kind:'source',side:'right',type:'custom'}]},{id:'b',label:'B',position:{x:200,y:0},handles:[{id:'in',kind:'target',side:'left',type:'custom'}]}],edges:[]},{renderers:registry});
 try {host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind]')!.click();expect(canvas.getConnectionState()).toBeNull();expect(host.querySelector('[data-connection-from]')).toBeNull();expect(host.querySelector('[data-connection-to]')).toBeNull();expect(host.querySelector('[data-node-id="b"] [data-handle-kind]')?.getAttribute('data-connection-indicator')).toBe('true');} finally {canvas.destroy();host.remove();}
});
