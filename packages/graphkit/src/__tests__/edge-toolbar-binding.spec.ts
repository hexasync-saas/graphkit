// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { bindWorkflowEdgeToolbar } from '../edge-toolbar-binding.js';
const canvases: ReturnType<typeof createWorkflowCanvas>[] = []; const hosts: HTMLElement[] = [];
afterEach(() => { for (const canvas of canvases.splice(0)) canvas.destroy(); for (const host of hosts.splice(0)) host.remove(); });
function mount(controlled = false) {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [ { id:'a', label:'A', position:{x:0,y:0} }, { id:'b', label:'B', position:{x:300,y:0} } ], edges:[{id:'e',source:'a',target:'b',selected:true,label:'Initial',zIndex:1.5}] }, { jumps:false, controlled: {edges:controlled} }); canvases.push(canvas);
  return { host, canvas };
}
function wrapper(host: HTMLElement) { return host.querySelector<HTMLElement>('[data-workflow-control-owner="e"][data-workflow-control-key="edge-toolbar"]')!; }
const renderer = (dispose: () => void) => (container: HTMLElement, edge: Readonly<{label?: string}>) => { const button=document.createElement('button'); button.textContent=edge.label ?? ''; container.append(button); return { update(next: Readonly<{label?:string}>) { button.textContent=next.label ?? ''; }, dispose }; };

it('tracks rerouting, committed edge changes, zoom, visibility, focus and removal', () => {
  const { host,canvas }=mount(); const dispose=vi.fn(); const binding=bindWorkflowEdgeToolbar(canvas,'e',renderer(dispose));
  let box=wrapper(host); expect(box.hidden).toBe(false); expect(parseFloat(box.style.left)).toBe(canvas.getEdgeRoute('e')!.label.x);
  const before=box.style.left; canvas.graphState.updateNode('b',{position:{x:600,y:100}}); box=wrapper(host);
  expect(box.style.left).not.toBe(before); expect(parseFloat(box.style.left)).toBe(canvas.getEdgeRoute('e')!.label.x);
  canvas.setViewport({x:0,y:0,zoom:2}); expect(box.querySelector('button')!.parentElement!.style.transform).toContain('scale(0.5)');
  canvas.graphState.updateEdge('e',{label:'Changed',selected:false}); expect(box.hidden).toBe(true); expect(box.textContent).toBe('Changed');
  binding.setOptions({visible:true}); expect(box.hidden).toBe(false); box.querySelector('button')!.focus();
  binding.setOptions({visible:false}); expect(document.activeElement).not.toBe(box.querySelector('button')); expect(box.hidden).toBe(true);
  canvas.graphState.removeEdge('e'); expect(host.contains(box)).toBe(false); expect(dispose).toHaveBeenCalledTimes(1); binding.destroy(); expect(dispose).toHaveBeenCalledTimes(1);
});

it('uses committed controlled state and isolates instances', () => {
  const first=mount(true); const second=mount(); const dispose1=vi.fn(); const dispose2=vi.fn();
  const binding1=bindWorkflowEdgeToolbar(first.canvas,'e',renderer(dispose1)); const binding2=bindWorkflowEdgeToolbar(second.canvas,'e',renderer(dispose2));
  first.canvas.graphState.updateEdge('e',{label:'Proposed',selected:false});
  expect(wrapper(first.host).textContent).toBe('Initial'); expect(wrapper(first.host).hidden).toBe(false);
  const snapshot=first.canvas.getSnapshot(); first.canvas.setGraph({...snapshot,edges:snapshot.edges.map(edge=>({...edge,label:'Accepted',selected:false}))});
  expect(wrapper(first.host).textContent).toBe('Accepted'); expect(wrapper(first.host).hidden).toBe(true);
  expect(wrapper(second.host).textContent).toBe('Initial'); expect(wrapper(second.host).hidden).toBe(false);
  binding1.destroy(); expect(dispose1).toHaveBeenCalledTimes(1); expect(dispose2).not.toHaveBeenCalled(); binding2.destroy();
});

it('settles reentrant host changes during mount and update without restoring stale geometry', () => {
  const {canvas,host}=mount(); const dispose=vi.fn(); let changed=false;
  const binding=bindWorkflowEdgeToolbar(canvas,'e',(container,edge)=>{
    container.textContent=edge.label ?? ''; canvas.graphState.updateEdge('e',{label:'Mounted'});
    return { update(next) { container.textContent=next.label ?? ''; if (!changed) { changed=true; canvas.graphState.updateNode('b',{position:{x:550,y:0}}); } }, dispose };
  });
  expect(wrapper(host).textContent).toBe('Mounted'); expect(parseFloat(wrapper(host).style.left)).toBe(canvas.getEdgeRoute('e')!.label.x);
  binding.destroy(); expect(dispose).toHaveBeenCalledTimes(1);
});

it('shares canvas subscriptions, updates only affected edges, and detaches after the last binding', () => {
  const {canvas}=mount();
  canvas.graphState.addEdge({id:'other',source:'a',target:'b',selected:true,label:'Other'});
  const on=vi.spyOn(canvas,'on'); const routes=vi.spyOn(canvas,'onRoutesChange');
  const firstUpdate=vi.fn(); const otherUpdate=vi.fn();
  const make=(update:typeof firstUpdate)=>(container:HTMLElement)=>{container.append(document.createElement('button'));return {update,dispose(){}};};
  const first=bindWorkflowEdgeToolbar(canvas,'e',make(firstUpdate));
  const other=bindWorkflowEdgeToolbar(canvas,'other',make(otherUpdate));
  expect(routes).toHaveBeenCalledTimes(1);
  expect(on.mock.calls.filter(([type])=>String(type)==='change')).toHaveLength(1);
  expect(on.mock.calls.filter(([type])=>String(type)==='viewportChange')).toHaveLength(1);
  firstUpdate.mockClear(); otherUpdate.mockClear();
  canvas.graphState.updateEdge('e',{label:'Only e'});
  expect(firstUpdate).toHaveBeenCalled(); expect(otherUpdate).not.toHaveBeenCalled();
  firstUpdate.mockClear(); otherUpdate.mockClear(); canvas.setViewport({x:0,y:0,zoom:2});
  expect(firstUpdate).toHaveBeenCalled(); expect(otherUpdate).toHaveBeenCalled();
  first.destroy(); otherUpdate.mockClear(); canvas.graphState.updateEdge('other',{label:'Still bound'}); expect(otherUpdate).toHaveBeenCalled();
  other.destroy();
  const fresh=bindWorkflowEdgeToolbar(canvas,'e',make(firstUpdate));
  expect(routes).toHaveBeenCalledTimes(2); fresh.destroy();
});

it('handles same-edge bindings and reentrant removal without reviving disposed siblings', () => {
  const {canvas,host}=mount(); const firstDispose=vi.fn(); const secondDispose=vi.fn(); let remove=false;
  const first=bindWorkflowEdgeToolbar(canvas,'e',container=>{container.append(document.createElement('button')); return {update(){if(remove) canvas.graphState.removeEdge('e');},dispose:firstDispose};});
  const second=bindWorkflowEdgeToolbar(canvas,'e',renderer(secondDispose));
  expect(host.querySelectorAll('[data-workflow-control-owner="e"][data-workflow-control-key="edge-toolbar"]')).toHaveLength(2);
  remove=true; canvas.graphState.updateEdge('e',{label:'Remove'});
  expect(host.querySelectorAll('[data-workflow-control-owner="e"][data-workflow-control-key="edge-toolbar"]')).toHaveLength(0);
  expect(firstDispose).toHaveBeenCalledTimes(1); expect(secondDispose).toHaveBeenCalledTimes(1); first.destroy(); second.destroy();
});

it('follows stacking changes caused by endpoint and ancestor selection without route movement', () => {
  const host=document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas=createWorkflowCanvas(host,{nodes:[
    {id:'g',label:'Group',position:{x:0,y:0},width:400,height:250,group:{expanded:true}},
    {id:'a',label:'A',parentId:'g',position:{x:30,y:50}},
    {id:'b',label:'B',position:{x:500,y:50}},
  ],edges:[{id:'e',source:'a',target:'b',label:'E',selected:true}]},{jumps:false}); canvases.push(canvas);
  const update=vi.fn(); const binding=bindWorkflowEdgeToolbar(canvas,'e',container=>{container.append(document.createElement('button'));return {update,dispose(){}};});
  const overlayZ=()=>Number(wrapper(host).style.zIndex);
  const edgeZ=()=>Number(host.querySelector<SVGElement>('[data-workflow-edge-layer]')!.style.zIndex);
  const start=canvas.getEdgeStackingLevel('e')!; const route=canvas.getEdgeRoute('e')!.label;
  expect(overlayZ()).toBeGreaterThan(edgeZ());
  update.mockClear(); canvas.graphState.updateNode('g',{zIndex:2000});
  expect(canvas.getEdgeStackingLevel('e')).toBeGreaterThan(start); expect(canvas.getEdgeRoute('e')!.label).toEqual(route);
  expect(update).toHaveBeenCalled(); expect(overlayZ()).toBeGreaterThan(edgeZ());
  update.mockClear(); const previous=canvas.getEdgeStackingLevel('e')!; canvas.graphState.updateNode('b',{selected:true,zIndex:3000});
  expect(canvas.getEdgeStackingLevel('e')).toBeGreaterThan(previous); expect(update).toHaveBeenCalled(); expect(overlayZ()).toBeGreaterThan(edgeZ());
  binding.destroy();
});

it('uses a host-provided anchor independently of routing and restores route following when omitted', () => {
  const { canvas, host } = mount(); const anchor = { x: 23, y: 45 }; const binding = bindWorkflowEdgeToolbar(canvas, 'e', renderer(vi.fn()), { anchor }); const element = wrapper(host);
  expect(element.style.left).toBe('23px'); expect(element.style.top).toBe('45px'); anchor.x = 999;
  canvas.graphState.updateNode('b', { position: { x: 700, y: 250 } }); expect(element.style.left).toBe('23px'); expect(element.style.top).toBe('45px');
  canvas.setViewport({ x: 5, y: 10, zoom: 2 }); expect(element.style.left).toBe('23px'); expect(element.querySelector('button')!.parentElement!.style.transform).toContain('scale(0.5)');
  expect(() => binding.setOptions({ anchor: { x: NaN, y: 1 } })).toThrow(TypeError); expect(element.style.left).toBe('23px');
  binding.setOptions({}); expect(parseFloat(element.style.left)).toBe(canvas.getEdgeRoute('e')!.label.x); binding.destroy();
});

it('honors explicit source-style visibility at a supplied anchor when a hidden edge has no route', () => {
  const { canvas, host } = mount(true); const binding = bindWorkflowEdgeToolbar(canvas, 'e', renderer(vi.fn()), { anchor: { x: 70, y: 90 }, visible: true }); const element = wrapper(host);
  const snapshot = canvas.getSnapshot(); canvas.setGraph({ ...snapshot, edges: snapshot.edges.map(edge => ({ ...edge, hidden: true, selected: false })) });
  expect(element.hidden).toBe(false); expect(element.style.left).toBe('70px'); expect(element.style.top).toBe('90px');
  binding.setOptions({ anchor: { x: 70, y: 90 } }); expect(element.hidden).toBe(true);
  binding.setOptions({ visible: true }); expect(element.hidden).toBe(true); binding.destroy();
});

it('allows an explicitly visible anchored toolbar to survive missing, added and removed edges when opted in', () => {
  const { host, canvas } = mount(); const dispose = vi.fn(); const updates: (string | undefined)[] = [];
  const binding = bindWorkflowEdgeToolbar(canvas, 'later', (container, edge) => {
    const button = document.createElement('button'); button.textContent = edge?.label ?? 'Missing'; container.append(button);
    return { update(next) { updates.push(next?.label); button.textContent = next?.label ?? 'Missing'; }, dispose };
  }, { allowMissing: true, anchor: { x: 80, y: 110 }, visible: true });
  const element = host.querySelector<HTMLElement>('[data-workflow-control-owner="later"][data-workflow-control-key="edge-toolbar"]')!;
  expect(element.hidden).toBe(false); expect(element.textContent).toBe('Missing'); expect(element.style.left).toBe('80px');
  canvas.graphState.addEdge({ id: 'later', source: 'a', target: 'b', label: 'Present', selected: true }); expect(element.textContent).toBe('Present'); expect(element.hidden).toBe(false);
  canvas.graphState.removeEdge('later'); expect(element.textContent).toBe('Missing'); expect(element.hidden).toBe(false); expect(dispose).not.toHaveBeenCalled(); expect(updates).toContain(undefined);
  binding.setOptions({ visible: true }); expect(element.hidden).toBe(true); binding.setOptions({ anchor: { x: 80, y: 110 }, visible: true }); expect(element.hidden).toBe(false);
  element.querySelector('button')!.focus(); binding.setOptions({ anchor: { x: 80, y: 110 }, visible: false }); expect(element.hidden).toBe(true); expect(document.activeElement).not.toBe(element.querySelector('button'));
  binding.setOptions({ anchor: { x: 80, y: 110 }, visible: true }); expect(element.hidden).toBe(false);
  canvas.graphState.addEdge({ id: 'later', source: 'b', target: 'a', label: 'Reappeared', selected: false }); expect(element.textContent).toBe('Reappeared'); expect(element.hidden).toBe(false);
  binding.destroy(); binding.destroy(); expect(dispose).toHaveBeenCalledOnce(); expect(host.contains(element)).toBe(false);
});

it('waits for visibility or an edge when missing, and still disposes legacy bindings on removal', () => {
  const { host, canvas } = mount(); const dispose = vi.fn(); let mounts = 0;
  const binding = bindWorkflowEdgeToolbar(canvas, 'later', (container, edge) => { mounts++; container.textContent = edge?.label ?? 'Missing'; return { update(next) { container.textContent = next?.label ?? 'Missing'; }, dispose }; }, { allowMissing: true });
  expect(mounts).toBe(0); binding.setOptions({ visible: true }); expect(mounts).toBe(0); binding.setOptions({ visible: true, anchor: { x: 2, y: 3 } }); expect(mounts).toBe(1);
  canvas.graphState.addEdge({ id: 'later', source: 'a', target: 'b', label: 'Added', selected: false }); const element = host.querySelector<HTMLElement>('[data-workflow-control-owner="later"]')!; expect(element.textContent).toBe('Added');
  binding.setOptions({ anchor: { x: 2, y: 3 } }); expect(element.hidden).toBe(true); canvas.graphState.updateEdge('later', { selected: true }); expect(element.hidden).toBe(false);
  canvas.destroy(); binding.destroy(); expect(dispose).toHaveBeenCalledOnce();
  const other = mount(); const legacyDispose = vi.fn(); const legacy = bindWorkflowEdgeToolbar(other.canvas, 'e', renderer(legacyDispose), { visible: true, anchor: { x: 2, y: 3 } }); other.canvas.graphState.removeEdge('e'); expect(legacyDispose).toHaveBeenCalledOnce(); legacy.destroy();
});

it('follows host commits rather than controlled proposals for an initially missing edge', () => {
  const { host, canvas } = mount(true); const binding = bindWorkflowEdgeToolbar(canvas, 'later', (container, edge) => { container.textContent = edge?.label ?? 'Missing'; return { update(next) { container.textContent = next?.label ?? 'Missing'; }, dispose() {} }; }, { allowMissing: true, visible: true, anchor: { x: 10, y: 20 } });
  const element = host.querySelector<HTMLElement>('[data-workflow-control-owner="later"]')!;
  canvas.graphState.addEdge({ id: 'later', source: 'a', target: 'b', label: 'Proposed' }); expect(element.textContent).toBe('Missing');
  let graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, edges: [...graph.edges, { id: 'later', source: 'a', target: 'b', label: 'Accepted' }] }); expect(element.textContent).toBe('Accepted');
  canvas.graphState.removeEdge('later'); expect(element.textContent).toBe('Accepted'); graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, edges: graph.edges.filter(edge => edge.id !== 'later') }); expect(element.textContent).toBe('Missing'); expect(element.hidden).toBe(false); binding.destroy();
});

// The opt-in renderer must handle an absent edge; existing renderers stay non-nullable.
function checkMissingRendererTypes(canvas: ReturnType<typeof createWorkflowCanvas>) {
  const nonnullable = (_container: HTMLElement, edge: Readonly<import('../canvas.js').WorkflowCanvasEdge>) => ({ update(_next: typeof edge) {}, dispose() {} });
  // @ts-expect-error An allowMissing renderer cannot require a present edge.
  bindWorkflowEdgeToolbar(canvas, 'e', nonnullable, { allowMissing: true, anchor: { x: 0, y: 0 }, visible: true });
}
void checkMissingRendererTypes;

it('updates other edge toolbars when one renderer fails during a shared viewport notification', () => {
  const { canvas, host } = mount();
  let fail = false;
  const broken = bindWorkflowEdgeToolbar(canvas, 'e', () => ({ update() { if (fail) throw new Error('renderer failed'); }, dispose() {} }));
  const healthy = bindWorkflowEdgeToolbar(canvas, 'e', renderer(vi.fn()));
  const elements = host.querySelectorAll<HTMLElement>('[data-workflow-control-owner="e"][data-workflow-control-key="edge-toolbar"]');
  fail = true;
  expect(() => canvas.setViewport({ x: 0, y: 0, zoom: 2 })).toThrow('renderer failed');
  expect(elements[1]!.querySelector('button')!.parentElement!.style.transform).toContain('scale(0.5)');
  fail = false;
  broken.destroy(); healthy.destroy();
});

it('updates sibling edge toolbars after a renderer fails on an edge change', () => {
  const { canvas, host } = mount();
  let fail = false;
  const broken = bindWorkflowEdgeToolbar(canvas, 'e', () => ({ update() { if (fail) throw new Error('renderer failed'); }, dispose() {} }));
  const healthy = bindWorkflowEdgeToolbar(canvas, 'e', renderer(vi.fn()));
  fail = true;
  expect(() => canvas.graphState.updateEdge('e', { label: 'Changed' })).toThrow('renderer failed');
  const elements = host.querySelectorAll<HTMLElement>('[data-workflow-control-owner="e"][data-workflow-control-key="edge-toolbar"]');
  expect(elements[1]!.textContent).toBe('Changed');
  fail = false;
  broken.destroy(); healthy.destroy();
});
