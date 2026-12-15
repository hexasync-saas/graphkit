// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
it('updates mounted accessible names and trace descriptions while preserving host labels and focus', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id:'a', label:'A', position:{x:0,y:0}, width:40, height:40, resizable:true, selected:true }, { id:'b', label:'B', position:{x:180,y:0}, width:40, height:40, ariaLabel:'Host' }, {id:'c',label:'C',position:{x:400,y:0},width:40,height:40,handles:[{id:null,kind:'source',side:'right'}]}], edges:[{ id:'e', source:'a', target:'b', editable:true, controlPoints:[{x:80,y:20}] }] });
  canvas.setViewport({x:0,y:0,zoom:1});
  try {
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    const control = host.querySelector<SVGElement>('[data-edge-control="e"]')!; const resize = host.querySelector<HTMLElement>('[data-resize-handle]')!;
    expect(host.querySelector('[role="listbox"]')?.getAttribute('aria-multiselectable')).toBe('true');
    canvas.trace('a', {direction:'out',depth:1}); control.focus();
    canvas.setTexts({ accessibility: { handle: (kind, id) => `Cổng ${kind} ${id ?? 'chính'}`, edgeName: edge => `Cạnh ${edge.id}`, nodeRelations: (label, incoming, outgoing) => `${label}: ${incoming.join('|')} → ${outgoing.join('|')}`, moveControlPoint: (index, id) => `Điểm ${index} ${id}`, reconnect: (endpoint, id) => `Nối ${endpoint} ${id}`, resize: (label, direction) => `Đổi ${label} ${direction}`, traceIncluded:'Trong', traceOutside:'Ngoài' } });
    expect(a.getAttribute('aria-label')).toBe('A:  → B'); expect(b.getAttribute('aria-label')).toBe('Host');
    expect(host.querySelector('[data-handle-kind]')?.getAttribute('aria-label')).toBe('Cổng source chính'); expect(host.querySelector('[data-edge-hit="e"]')?.getAttribute('aria-label')).toBe('Cạnh e'); expect(control.getAttribute('aria-label')).toBe('Điểm 1 e'); expect(resize.getAttribute('aria-label')).toMatch(/^Đổi A /); expect(a.getAttribute('aria-description')).toBe('Trong'); expect(document.activeElement).toBe(control);
    canvas.setTexts({}); expect(a.getAttribute('aria-label')).toContain('Incoming: none'); expect(control.getAttribute('aria-label')).toBe('Move control point 1 of edge e');
  } finally { canvas.destroy(); host.remove(); }
});
it('preserves explicit edge names ahead of localized defaults and supports controlled multi-selection', () => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = { nodes: [{id:'a',label:'A',position:{x:0,y:0},selectable:true,selected:true},{id:'b',label:'B',position:{x:200,y:0},selectable:true,selected:true}], edges:[{id:'e',source:'a',target:'b',ariaLabel:'Explicit'}] };
  const canvas = createWorkflowCanvas(host, graph, { elementsSelectable:false, controlled:{nodes:true}, edgePresentation:{name:()=>'Host presentation'} });
  try { canvas.setTexts({accessibility:{edgeName:()=> 'Localized'}}); expect(host.querySelector('[data-edge-hit="e"]')?.getAttribute('aria-label')).toBe('Explicit'); expect(host.querySelector('[role=listbox]')?.getAttribute('aria-multiselectable')).toBe('true'); expect(host.querySelectorAll('[role=option][aria-selected=true]')).toHaveLength(2); canvas.setGraph({...graph,edges:[{id:'e',source:'a',target:'b'}]}); expect(host.querySelector('[data-edge-hit="e"]')?.getAttribute('aria-label')).toBe('Host presentation'); } finally { canvas.destroy(); host.remove(); }
});
it('protects graph state and nested locale updates from formatter callbacks', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes:[{id:'a',label:'A',position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',position:{x:180,y:0},width:40,height:40}],edges:[{id:'e',source:'a',target:'b',data:{value:'original'}}] });
  try {
    canvas.setTexts({accessibility:{nodeRelations: (_label, _incoming, outgoing) => { (outgoing as string[]).push('corrupt'); canvas.setTexts({accessibility:{nodeRelations:name=>`New ${name}`}}); return 'Stale'; }}});
    expect(host.querySelector('[data-node-id=a]')?.getAttribute('aria-label')).toBe('New A');
    let calls=0; canvas.setTexts({accessibility:{edgeName: edge => { calls++; Reflect.set(edge.data as object, 'value', 'corrupt'); return 'Localized edge'; }}});
    expect(canvas.graphState.getSnapshot().edges[0]?.data).toEqual({value:'original'}); expect(calls).toBe(1);
    expect(host.querySelector('[data-edge-hit=e]')?.getAttribute('aria-label')).toBe('Localized edge');
  } finally {canvas.destroy();host.remove();}
});
it('does not overwrite a graph update triggered while formatting a node during graph rendering', () => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = (label:string) => ({nodes:[{id:'a',label,position:{x:0,y:0}}],edges:[]});
  const canvas = createWorkflowCanvas(host, graph('Initial')); let triggered = false;
  try {
    canvas.setTexts({accessibility:{nodeRelations: name => { if(name === 'Intermediate' && !triggered) { triggered = true; canvas.setGraph(graph('Final')); } return `Name ${name}`; }}});
    canvas.setGraph(graph('Intermediate'));
    expect(canvas.graphState.getSnapshot().nodes[0]?.label).toBe('Final'); expect(host.querySelector('[data-node-id=a]')?.getAttribute('aria-label')).toBe('Name Final');
  } finally {canvas.destroy();host.remove();}
});

it('describes resize keyboard operation and updates the localized axis without changing the existing name', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Order', position: { x: 0, y: 0 }, width: 100, height: 50, resizable: true, selected: true, resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] }, { controlled: { nodes: true } });
  const button = host.querySelector<HTMLButtonElement>('[data-resize-handle=nw]')!;
  expect(button.getAttribute('aria-label')).toBe('Resize Order nw'); expect(button.getAttribute('aria-description')).toMatch(/arrow/i); expect(button.getAttribute('aria-description')).toMatch(/width/i);
  canvas.setTexts({ accessibility: { resize: (label, direction) => `Tên ${label} ${direction}`, resizeDescription: (_label, direction, axis) => `Phím ${direction} ${axis ?? 'both'}` } });
  expect(button.getAttribute('aria-label')).toBe('Tên Order nw'); expect(button.getAttribute('aria-description')).toBe('Phím nw horizontal');
  const snapshot = canvas.graphState.getSnapshot(); snapshot.nodes[0]!.resizeAxes = { handles: { nw: 'vertical' } }; canvas.graphState.sync(snapshot);
  expect(button.getAttribute('aria-description')).toBe('Phím nw vertical');
  const proposals: unknown[] = []; const off = canvas.graphState.subscribeProposals(event => proposals.push(event)); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  expect(proposals.length).toBeGreaterThan(0); expect(canvas.getSnapshot().nodes[0]!.height).toBe(50); off(); canvas.destroy(); host.remove();
});
