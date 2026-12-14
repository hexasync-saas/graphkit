// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import * as routing from '../routing/route-edges.js';
import { createWorkflowBuiltinRouteResolver } from '../edge-presentation.js';
import { createCustomRouteResolver } from '../routing/index.js';
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index.js';

it('remeasures host geometry and notifies routes even when the core route is reused', () => {
  const spy = vi.spyOn(routing, 'routeEdgesFromSnapshot');
  const host = document.createElement('div'); document.body.append(host);
  let width = 80; const measure = vi.fn((node: { id: string }) => node.id === 'a' ? { outline: { x: 0, y: 0, width, height: 50 } } : undefined);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false, controlled: { nodes: true }, routing: { measureNodeGeometry: measure } });
  try {
    const before = canvas.getSnapshot(); const original = canvas.getEdgeRoute('e')!;
    const listener = vi.fn(); canvas.onRoutesChange(listener); spy.mockClear(); measure.mockClear();
    canvas.updateNodeInternals('a');
    expect(measure).toHaveBeenCalled(); expect(listener).toHaveBeenCalled(); expect(spy).not.toHaveBeenCalled();
    expect(canvas.getEdgeRoute('e')).toEqual(original);
    width = 60; canvas.updateNodeInternals('a');
    expect(spy).toHaveBeenCalled(); expect(canvas.getEdgeRoute('e')!.path).not.toBe(original.path);
    expect(canvas.getSnapshot()).toEqual(before);
  } finally { canvas.destroy(); host.remove(); spy.mockRestore(); }
});

it('does not publish an older route cache after a route listener changes the graph reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false });
  try {
    let changed = false;
    const off = canvas.onRoutesChange(() => { if (!changed) { changed = true; canvas.graphState.updateNode('b', { position: { x: 500, y: 50 } }); } });
    canvas.graphState.updateNode('b', { position: { x: 400, y: 0 } }); off();
    const expected = routing.routeEdges([{ id: 'a', x: 0, y: 0, w: 100, h: 50 }, { id: 'b', x: 500, y: 50, w: 100, h: 50 }], [{ id: 'e', source: 'a', target: 'b' }]).get('e');
    expect(canvas.getEdgeRoute('e')).toEqual(expected);
    canvas.updateNodeInternals('a'); expect(canvas.getEdgeRoute('e')).toEqual(expected);
  } finally { canvas.destroy(); host.remove(); }
});


it('recomputes builtin and edited routes from the core route after a cache hit', () => {
  const spy = vi.spyOn(routing, 'routeEdgesFromSnapshot'); const host = document.createElement('div'); document.body.append(host);
  const rects = [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }, { id: 'b', x: 400, y: 130, w: 100, h: 60 }];
  const base = routing.routeEdges(rects, [{ id: 'e', source: 'a', target: 'b' }]).get('e')!;
  const canvas = createWorkflowCanvas(host, { nodes: rects.map(rect => ({ id: rect.id, label: rect.id, position: { x: rect.x, y: rect.y }, width: rect.w, height: rect.h })), edges: [{ id: 'e', source: 'a', target: 'b', type: 'straight', label: 'first' }] }, { jumps: false });
  try {
    const observed = vi.fn(); canvas.onRoutesChange(observed); spy.mockClear();
    canvas.graphState.updateEdge('e', { type: 'step', label: 'second' });
    const step = createWorkflowBuiltinRouteResolver(rects)('step', base, 'a', 'b');
    expect(canvas.getEdgeRoute('e')).toEqual(step); expect(spy).not.toHaveBeenCalled(); expect(observed).toHaveBeenCalled();
    expect(host.querySelector('[data-edge-label="e"]')?.textContent).toBe('second');
    const label = host.querySelector('[data-edge-label="e"]')!;
    expect(Number(label.getAttribute('x'))).toBeCloseTo(step.label.x); expect(Number(label.getAttribute('y'))).toBeCloseTo(step.label.y);
    const points = [{ x: 200, y: 200 }]; canvas.graphState.updateEdge('e', { controlPoints: points });
    const edited = createCustomRouteResolver(rects)(step, points, 'a', 'b');
    expect(canvas.getEdgeRoute('e')).toEqual(edited); expect(spy).not.toHaveBeenCalled();
    canvas.graphState.updateEdge('e', { type: 'straight', controlPoints: [] });
    const straight = createWorkflowBuiltinRouteResolver(rects)('straight', base, 'a', 'b');
    expect(canvas.getEdgeRoute('e')).toEqual(straight); expect(spy).not.toHaveBeenCalled();
    expect(host.querySelector('[data-edge-id="e"]')?.getAttribute('d')).toBe(straight.path);
  } finally { canvas.destroy(); host.remove(); spy.mockRestore(); }
});

it('updates custom edge and label renderer state and geometry on a core cache hit', () => {
  const spy = vi.spyOn(routing, 'routeEdgesFromSnapshot');
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  const edgeUpdates: WorkflowCanvasRendererContext[] = []; const labelUpdates: WorkflowCanvasRendererContext[] = [];
  for (const [kind, type, updates] of [['edge', 'custom', edgeUpdates], ['edge-label', 'badge', labelUpdates]] as const) registry.register(kind, type, (_host, context) => {
    updates.push(context); return { update(next) { updates.push(next); }, dispose() {} };
  });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60 }, { id: 'b', label: 'B', position: { x: 400, y: 130 }, width: 100, height: 60 }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'custom', label: 'first' }] }, { jumps: false, renderers: registry });
  try {
    const routes = vi.fn(); canvas.onRoutesChange(routes); spy.mockClear();
    const prior = canvas.getEdgeRoute('e')!;
    canvas.graphState.updateEdge('e', { label: 'second', controlPoints: [{ x: 200, y: 200 }] });
    expect(spy).not.toHaveBeenCalled(); expect(routes).toHaveBeenCalled(); expect(edgeUpdates.at(-1)!.state).toMatchObject({ label: 'second' });
    expect(edgeUpdates.at(-1)!.geometry.path).toBe(canvas.getEdgeRoute('e')!.path);
    expect(canvas.getEdgeRoute('e')!.path).not.toBe(prior.path);
    canvas.graphState.updateEdge('e', { type: 'straight', labelType: 'badge', label: 'third' });
    expect(spy).not.toHaveBeenCalled(); expect(labelUpdates.at(-1)!.state).toMatchObject({ label: 'third' });
    expect(labelUpdates.at(-1)!.geometry.path).toBe(canvas.getEdgeRoute('e')!.path);
    canvas.graphState.updateEdge('e', { controlPoints: [], label: 'fourth' });
    expect(labelUpdates.at(-1)!.state).toMatchObject({ label: 'fourth' });
    expect(labelUpdates.at(-1)!.geometry.path).toBe(canvas.getEdgeRoute('e')!.path); expect(spy).not.toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); spy.mockRestore(); }
});

it.each([false,true])('remeasures host geometry during drag and invalidates retained routes for changed nonmoving nodes (controlled=%s)', controlled => {
 const frames:FrameRequestCallback[]=[];const raf=vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{frames.push(cb);return frames.length;});const route=vi.spyOn(routing,'routeEdgesFromSnapshot');const host=document.createElement('div');document.body.append(host);let measuredWidth=100;
 const measure=vi.fn((node:{id:string})=>node.id==='b'?{outline:{x:0,y:0,width:measuredWidth,height:50}}:undefined);
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:300,y:0},width:100,height:50},{id:'c',label:'C',position:{x:0,y:200},width:100,height:50},{id:'d',label:'D',position:{x:300,y:200},width:100,height:50}],edges:[{id:'ab',source:'a',target:'b'},{id:'cd',source:'c',target:'d'}]},{jumps:false,controlled:{nodes:controlled},routing:{measureNodeGeometry:measure}});
 const pointer=(target:Element,type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:7});target.dispatchEvent(event);};
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,a=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(a,'pointerdown',0);pointer(root,'pointermove',20);frames.splice(0).forEach(cb=>cb(0));route.mockClear();measure.mockClear();measuredWidth=60;pointer(root,'pointermove',30);frames.splice(0).forEach(cb=>cb(0));expect(measure).toHaveBeenCalled();expect(route.mock.calls.some(([,edges])=>edges.some(edge=>edge.id==='cd'))).toBe(true);pointer(root,'pointercancel',30);}
 finally {canvas.destroy();host.remove();raf.mockRestore();route.mockRestore();}
});

it.each([false,true])('uses the latest committed route baseline on a subsequent drag (controlled=%s)', controlled => {
 const frames:FrameRequestCallback[]=[];const raf=vi.spyOn(window,'requestAnimationFrame').mockImplementation(cb=>{frames.push(cb);return frames.length;});const host=document.createElement('div');document.body.append(host);
 const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:300,y:0},width:100,height:50},{id:'c',label:'C',position:{x:0,y:200},width:100,height:50},{id:'d',label:'D',position:{x:300,y:200},width:100,height:50}],edges:[{id:'ab',source:'a',target:'b'},{id:'cd',source:'c',target:'d'}]},{jumps:false,controlled:{nodes:controlled}});
 const pointer=(target:Element,type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:7});target.dispatchEvent(event);};
 try {canvas.setViewport({x:0,y:0,zoom:1});const old=canvas.getEdgeRoute('cd');const snapshot=canvas.getSnapshot();canvas.setGraph({...snapshot,nodes:snapshot.nodes.map(node=>node.id==='d'?{...node,position:{x:500,y:250}}:node)});const baseline=canvas.getEdgeRoute('cd');expect(baseline).not.toEqual(old);const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,a=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(a,'pointerdown',0);pointer(root,'pointermove',20);frames.splice(0).forEach(cb=>cb(0));expect(canvas.getEdgeRoute('cd')).toEqual(baseline);pointer(root,'pointercancel',20);}
 finally {canvas.destroy();host.remove();raf.mockRestore();}
});
