// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

function pointer(target: Element, type: string, x: number, ctrlKey = false) {
  const event = new MouseEvent(type, { bubbles: true, composed: true, button: 0, clientX: x, ctrlKey });
  Object.defineProperty(event, 'pointerId', { value: 7 }); target.dispatchEvent(event);
}
function setup(controlled = false) {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  registry.register('node', 'custom', container => { container.innerHTML = '<div class="grab"><span class="child">grab</span><span class="nodrag">no drag</span><button>button</button></div><div class="body">body</div>'; return { update() {}, dispose() {} }; });
  const changes = vi.fn();
  const nodes = [{ id:'a',label:'A',type:'custom',selected:true,dragHandle:'.grab',position:{x:0,y:0} }, { id:'b',label:'B',selected:true,position:{x:100,y:0} }] as WorkflowCanvasNode[];
  const canvas = createWorkflowCanvas(host, {nodes,edges:[]}, {renderers:registry,controlled:{nodes:controlled},onChange:changes}); canvas.setViewport({x:0,y:0,zoom:1});
  const wrapper = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const drag = (target:Element, cancel=false, ctrl=false) => {pointer(target,'pointerdown',0,ctrl);pointer(target,'pointermove',20,ctrl);pointer(target,cancel?'pointercancel':'pointerup',20,ctrl);};
  return {host,canvas,wrapper,drag,changes,cleanup:()=>{canvas.destroy();host.remove();}};
}
it('limits dragging to a matched descendant while preserving no-drag and interactive controls', () => {
  const f=setup(); try { for(const selector of ['.body','.nodrag','button']) f.drag(f.wrapper.querySelector(selector)!); expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(0); f.drag(f.wrapper.querySelector('.child')!); expect(f.canvas.getSnapshot().nodes.map(n=>n.position.x)).toEqual([20,120]); } finally {f.cleanup();}
});
it('observes runtime selector changes and cancellation', () => {
  const f=setup(); try {f.drag(f.wrapper.querySelector('.child')!,true);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(0); const graph=f.canvas.getSnapshot(); f.canvas.setGraph({...graph,nodes:graph.nodes.map(n=>n.id==='a'?{...n,dragHandle:'.body'}:n)});f.drag(f.wrapper.querySelector('.child')!);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(0);f.drag(f.wrapper.querySelector('.body')!);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(20);} finally {f.cleanup();}
});
it('proposes selected-group movement without mutating controlled nodes', () => {
  const f=setup(true); try {f.drag(f.wrapper.querySelector('.child')!,false,true);expect(f.canvas.getSnapshot().nodes.map(n=>n.position.x)).toEqual([0,100]);expect(f.changes.mock.calls.at(-1)![0].nodes.map((n:WorkflowCanvasNode)=>n.position.x)).toEqual([20,120]);} finally {f.cleanup();}
});
it('matches a handle inside an open shadow root', () => {
  const f=setup(); try {const custom=document.createElement('div');f.wrapper.append(custom);const shadow=custom.attachShadow({mode:'open'});const handle=document.createElement('span');handle.className='grab';shadow.append(handle);f.drag(handle);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(20);} finally {f.cleanup();}
});
it('allows clicking outside the drag handle to select the node', () => {
  const f=setup(); try {const graph=f.canvas.getSnapshot();f.canvas.setGraph({...graph,nodes:graph.nodes.map(n=>({...n,selected:false}))});const body=f.wrapper.querySelector('.body')!;pointer(body,'pointerdown',0);pointer(body,'pointerup',0);body.dispatchEvent(new MouseEvent('click',{bubbles:true}));expect(f.canvas.getSelectedNodes().map(n=>n.id)).toEqual(['a']);} finally {f.cleanup();}
});
it('reports an invalid selector through the native event error and does not move nodes', () => {
  const f=setup();const errors:unknown[]=[];const listener=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',listener);try {const graph=f.canvas.getSnapshot();f.canvas.setGraph({...graph,nodes:graph.nodes.map(n=>n.id==='a'?{...n,dragHandle:'['}:n)});f.drag(f.wrapper.querySelector('.child')!);expect(errors).toHaveLength(1);expect(errors[0]).toBeInstanceOf(DOMException);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(0);}finally{window.removeEventListener('error',listener);f.cleanup();}
});
it('matches the closed-shadow host without accessing its internals', () => {
  const f=setup();try {const custom=document.createElement('div');custom.className='grab';f.wrapper.append(custom);const handle=document.createElement('span');custom.attachShadow({mode:'closed'}).append(handle);f.drag(handle);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(20);}finally{f.cleanup();}
});
it('treats an empty selector as unrestricted', () => {
  const f=setup();try {const graph=f.canvas.getSnapshot();f.canvas.setGraph({...graph,nodes:graph.nodes.map(n=>n.id==='a'?{...n,dragHandle:''}:n)});f.drag(f.wrapper.querySelector('.body')!);expect(f.canvas.getSnapshot().nodes[0].position.x).toBe(20);}finally{f.cleanup();}
});
