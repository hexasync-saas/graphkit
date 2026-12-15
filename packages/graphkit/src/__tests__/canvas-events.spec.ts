import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvasEvents, type WorkflowCanvasPointerEvent } from '../canvas-events.js';

it('reports node, parallel edge and pane input with detached payloads and isolates instances', () => {
  const dom = new JSDOM('<div id="one"><div data-workflow-scene><div data-node-id="n"><span id="child"></span><input></div><svg><path data-edge-hit="e1"></path><g data-renderer-edge="e2"><path id="custom"></path></g></svg></div><div class="overlay"><button>Control</button></div></div><div id="two"><div data-workflow-scene></div></div>');
  const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#one')!; const second = doc.querySelector<HTMLElement>('#two')!;
  const node = { id: 'n', data: { label: 'original' } }; const edges = [{ id: 'e1', source: 'n', target: 'n' }, { id: 'e2', source: 'n', target: 'n' }];
  const create = (host: HTMLElement) => createWorkflowCanvasEvents({ root: host, getNode: id => id === node.id ? node : undefined, getEdge: id => edges.find(edge => edge.id === id) });
  const first = create(root); const other = create(second); const events: WorkflowCanvasPointerEvent<typeof node, typeof edges[number]>[] = [];
  const off = first.subscribe(event => events.push(event)); const elsewhere: string[] = []; other.subscribe(event => elsewhere.push(event.type));
  const fire = (target: Element, type: string, init: MouseEventInit = {}) => { const event = new dom.window.MouseEvent(type, { bubbles: true, ...init }); target.dispatchEvent(event); return event; };
  const child = doc.querySelector('#child')!; const nodeElement = child.parentElement!; const path = doc.querySelector('[data-edge-hit]')!; const custom = doc.querySelector('#custom')!; const scene = root.querySelector('[data-workflow-scene]')!;
  try {
    const native = fire(child, 'click'); fire(child, 'pointerover', { relatedTarget: null }); fire(nodeElement, 'pointerover', { relatedTarget: child }); fire(child, 'pointermove'); fire(child, 'pointerout', { relatedTarget: scene });
    fire(path, 'dblclick'); fire(custom, 'contextmenu'); fire(scene, 'click'); fire(root.querySelector('.overlay button')!, 'click'); fire(scene, 'wheel');
    child.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }));
    root.querySelector('input')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
    expect(events.map(event => event.type)).toEqual(['nodeClick', 'paneMouseEnter', 'nodeMouseEnter', 'paneMouseMove', 'nodeMouseMove', 'nodeMouseLeave', 'edgeDoubleClick', 'edgeContextMenu', 'paneClick', 'paneScroll', 'nodeContextMenu']);
    expect(events[0]!.nativeEvent).toBe(native); expect(events[0]!.instance).toBe(first.instance); expect(other.instance).not.toBe(first.instance);
    expect(events[0]!.target).toMatchObject({ kind: 'node', node: { id: 'n', data: { label: 'original' } } });
    expect(events[7]!.target).toMatchObject({ kind: 'edge', edge: { id: 'e2' } });
    expect(Object.isFrozen(events[0]!.target.kind === 'node' && events[0]!.target.node.data)).toBe(true);
    node.data.label = 'changed'; expect(events[0]!.target).toMatchObject({ node: { data: { label: 'original' } } });
    expect(elsewhere).toEqual([]); fire(second.querySelector('[data-workflow-scene]')!, 'click'); expect(elsewhere).toEqual(['paneClick']);
    off(); fire(child, 'click'); expect(events).toHaveLength(11);
    first.destroy(); first.destroy(); fire(child, 'click'); expect(events).toHaveLength(11);
    expect(() => first.subscribe(() => {})).toThrow(/disposed/);
  } finally { first.destroy(); other.destroy(); dom.window.close(); }
});

it('routes overlay control click and context menu to its owning node exactly once', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-control-owner="n"><button>Resize</button></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!;
  const events = createWorkflowCanvasEvents({ root, getNode: id => id === 'n' ? { id } : undefined, getEdge: () => undefined });
  const seen: string[] = []; events.subscribe(event => seen.push(event.type));
  const button = root.querySelector('button')!;
  button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  button.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true }));
  expect(seen).toEqual(['nodeClick', 'nodeContextMenu']);
  events.destroy(); dom.window.close();
});

it('does not open a node inspector when its group disclosure is clicked or keyboard activated', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-control-owner="n"><button data-group-toggle="n"><span>Toggle</span></button><button id="resize">Resize</button></div><div data-node-id="n">Node</div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!;
  const events = createWorkflowCanvasEvents({ root, getNode: id => id === 'n' ? { id } : undefined, getEdge: () => undefined });
  const inspector = vi.fn(); events.subscribe(event => { if (event.type === 'nodeClick') inspector(event.target); });
  const toggle = root.querySelector('[data-group-toggle]')!;
  try {
    toggle.querySelector('span')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
    toggle.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, composed: true, detail: 0 }));
    toggle.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(inspector).not.toHaveBeenCalled();
    root.querySelector('#resize')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    root.querySelector('[data-node-id]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    expect(inspector).toHaveBeenCalledTimes(2);
    const shadow = toggle.querySelector('span')!.attachShadow({ mode: 'open' }); const child = dom.window.document.createElement('span'); shadow.append(child);
    child.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, composed: true }));
    expect(inspector).toHaveBeenCalledTimes(2);
  } finally { events.destroy(); dom.window.close(); }
});

it('keeps interactive custom node content from opening the node inspector', () => {
  const dom = new JSDOM('<div id="root"><div data-node-id="n"><span id="custom"></span><button><span>Action</span></button><input><a href="#">Link</a><span id="plain">Label</span></div><div data-workflow-control-owner="n"><button id="resize">Resize</button></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!;
  const events = createWorkflowCanvasEvents({ root, getNode: id => id === 'n' ? { id } : undefined, getEdge: () => undefined });
  const seen: string[] = []; events.subscribe(event => seen.push(event.type));
  const fire = (element: Element, type = 'click', detail = 1) => element.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, composed: true, cancelable: true, detail }));
  try {
    fire(root.querySelector('button span')!); fire(root.querySelector('input')!, 'click', 0);
    fire(root.querySelector('a')!, 'dblclick');
    const shadow = root.querySelector('#custom')!.attachShadow({ mode: 'open' });
    const shadowButton = dom.window.document.createElement('button'); shadow.append(shadowButton); fire(shadowButton);
    expect(seen).toEqual([]);
    fire(root.querySelector('#plain')!); fire(root.querySelector('#resize')!);
    expect(seen).toEqual(['nodeClick', 'nodeClick']);
  } finally { events.destroy(); dom.window.close(); }
});

it('isolates mutable graph collections and cyclic aliases for every pointer listener', () => {
  const dom = new JSDOM('<div id="root"><div data-node-id="n"></div><svg><path data-edge-id="e"></path></svg></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!;
  const callback = () => 5; class Host { value = 7; } const host = new Host();
  const data: { date: Date; map: Map<string, unknown>; set: Set<unknown>; self?: unknown; callback: () => number; host: Host } = { date: new Date(1000), map: new Map(), set: new Set(), callback, host };
  data.self = data; data.map.set('self', data); data.set.add(data);
  const node = { id: 'n', data }; const edge = { id: 'e', source: 'n', target: 'n', data };
  const events = createWorkflowCanvasEvents({ root, getNode: () => node, getEdge: () => edge });
  const seen: string[] = []; let native: MouseEvent;
  events.subscribe(event => {
    if (event.target.kind === 'pane' || event.target.kind === 'miniMap') return;
    const value = event.target.kind === 'edge' ? event.target.edge.data : event.target.node.data;
    value.date.setTime(9000); value.map.clear(); value.set.clear();
  });
  events.subscribe(event => {
    if (event.target.kind === 'pane' || event.target.kind === 'miniMap') return;
    const value = event.target.kind === 'edge' ? event.target.edge.data : event.target.node.data;
    expect(event.nativeEvent).toBe(native); expect(event.instance).toBe(events.instance);
    expect(value.date.getTime()).toBe(1000); expect(value.self).toBe(value); expect(value.map.get('self')).toBe(value); expect(value.set.has(value)).toBe(true);
    expect(value.callback).toBe(callback); expect(value.host).toBe(host); seen.push(event.type);
  });
  native = new dom.window.MouseEvent('click', { bubbles: true }); root.querySelector('[data-node-id]')!.dispatchEvent(native);
  native = new dom.window.MouseEvent('click', { bubbles: true }); root.querySelector('[data-edge-id]')!.dispatchEvent(native);
  expect(seen).toEqual(['nodeClick', 'edgeClick']); expect(data.date.getTime()).toBe(1000); expect(data.map.get('self')).toBe(data); expect(data.set.has(data)).toBe(true);
  events.destroy(); dom.window.close();
});

it.each(['open', 'closed'] as const)('keeps keyboard context menu native for input in %s shadow', mode => {
  const dom = new JSDOM('<div id="root"><div data-node-id="n"></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!;
  const host = dom.window.document.createElement('div'); if (mode === 'closed') host.dataset.workflowNoKeys = '';
  root.querySelector('[data-node-id]')!.append(host); const shadow = host.attachShadow({mode}); const input = dom.window.document.createElement('input'); shadow.append(input);
  const events = createWorkflowCanvasEvents({root, getNode: id => ({id}), getEdge: () => undefined}); const seen: string[] = []; events.subscribe(event => seen.push(event.type));
  input.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key:'ContextMenu', bubbles:true, composed:true})); expect(seen).toEqual([]);
  events.destroy(); dom.window.close();
});

it('respects contenteditable=false and dispatches node keyboard context events', () => {
  const dom = new JSDOM('<div id="root"><div data-node-id="n" contenteditable="true"><span contenteditable="false"></span></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!; const events = createWorkflowCanvasEvents({root, getNode: id => ({id}), getEdge: () => undefined});
  const seen: string[] = []; events.subscribe(event => seen.push(event.type));
  root.querySelector('span')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key:'F10', shiftKey:true, bubbles:true, composed:true}));
  expect(seen).toEqual(['nodeContextMenu']); events.destroy(); dom.window.close();
});

it('keeps pane boundaries around nodes and edges while excluding overlay controls and respecting selection', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-scene><div data-node-id="a"><span id="child"></span></div><svg><path data-edge-hit="e"></path></svg><div data-workflow-controls-overlay><div data-workflow-control-owner="a"><button>Control</button></div></div></div><button id="dock">Dock</button></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!, scene = root.querySelector('[data-workflow-scene]')!, node = root.querySelector('[data-node-id]')!, child = root.querySelector('#child')!, edge = root.querySelector('[data-edge-hit]')!, control = root.querySelector('[data-workflow-control-owner] button')!, dock = root.querySelector('#dock')!;
  let selecting = false; const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: id => ({ id, source: 'a', target: 'a' }), isSelecting: () => selecting }); const seen: string[] = [];
  events.subscribe(event => seen.push(event.type));
  const fire = (target: Element, type: string, relatedTarget: EventTarget | null = null) => target.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, relatedTarget }));
  try {
    fire(scene, 'pointerover'); fire(scene, 'pointerout', node); fire(node, 'pointerover', scene); fire(child, 'pointermove'); fire(node, 'pointerout', edge); fire(edge, 'pointerover', node); fire(edge, 'pointermove');
    expect(seen).toEqual(['paneMouseEnter', 'nodeMouseEnter', 'paneMouseMove', 'nodeMouseMove', 'nodeMouseLeave', 'edgeMouseEnter', 'paneMouseMove', 'edgeMouseMove']);
    seen.length = 0; fire(edge, 'pointerout', control); fire(control, 'pointerover', edge); fire(control, 'pointermove');
    expect(seen).toEqual(['paneMouseLeave', 'edgeMouseLeave', 'nodeMouseEnter', 'nodeMouseMove']);
    seen.length = 0; selecting = true; fire(scene, 'pointerover', dock); fire(node, 'pointerover', scene); fire(node, 'pointermove'); fire(node, 'pointerout', dock);
    expect(seen).toEqual(['nodeMouseEnter', 'nodeMouseMove', 'paneMouseLeave', 'nodeMouseLeave']);
  } finally { events.destroy(); dom.window.close(); }
});

it('continues element event delivery when a pane listener throws and stops after destroy', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-scene><div data-node-id="a"></div></div></div>'); const root = dom.window.document.querySelector<HTMLElement>('#root')!; const node = root.querySelector('[data-node-id]')!;
  const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined }); const seen: string[] = [];
  events.subscribe(event => { seen.push(event.type); if (event.type === 'paneMouseMove') throw new Error('pane failure'); });
  const errors: string[] = []; dom.window.addEventListener('error', event => { errors.push(event.message); event.preventDefault(); });
  node.dispatchEvent(new dom.window.MouseEvent('pointermove', { bubbles: true })); expect(seen).toEqual(['paneMouseMove', 'nodeMouseMove']); expect(errors).toEqual(['pane failure']);
  events.destroy(); seen.length = 0; node.dispatchEvent(new dom.window.MouseEvent('pointermove', { bubbles: true })); expect(seen).toEqual([]); dom.window.close();
});

it('stops element events when a pane listener destroys the dispatcher reentrantly', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-scene><div data-node-id="a"></div></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!, node = root.querySelector('[data-node-id]')!;
  const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined }); const seen: string[] = [];
  events.subscribe(event => { seen.push(event.type); if (event.type === 'paneMouseMove') events.destroy(); });
  node.dispatchEvent(new dom.window.MouseEvent('pointermove', { bubbles: true })); expect(seen).toEqual(['paneMouseMove']); dom.window.close();
});

it('keeps a node shadow subtree inside the pane and excludes shadow-hosted controls', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-scene><div data-node-id="a"><div id="node-host"></div></div><div data-workflow-controls-overlay><div data-workflow-control-owner="a"><div id="control-host"></div></div></div></div></div>');
  const doc = dom.window.document, root = doc.querySelector<HTMLElement>('#root')!, host = root.querySelector('#node-host')!, control = root.querySelector('#control-host')!;
  const nodeInner = doc.createElement('span'); host.attachShadow({ mode: 'open' }).append(nodeInner); const controlInner = doc.createElement('button'); control.attachShadow({ mode: 'closed' }).append(controlInner);
  const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined }); const seen: string[] = []; events.subscribe(event => seen.push(event.type));
  nodeInner.dispatchEvent(new dom.window.MouseEvent('pointermove', { bubbles: true, composed: true })); expect(seen).toEqual(['paneMouseMove', 'nodeMouseMove']);
  seen.length = 0; controlInner.dispatchEvent(new dom.window.MouseEvent('pointermove', { bubbles: true, composed: true })); expect(seen).toEqual(['nodeMouseMove']);
  events.destroy(); dom.window.close();
});

it('suppresses node hover notifications only while that node is dragging and keeps pane movement', () => {
  const dom = new JSDOM('<div id="root"><div data-workflow-scene><div data-node-id="a"></div><div data-node-id="b"></div></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!, a = root.querySelector('[data-node-id="a"]')!, b = root.querySelector('[data-node-id="b"]')!;
  let dragging = true;
  const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined, isNodeDragging: id => dragging && id === 'a' } as Parameters<typeof createWorkflowCanvasEvents>[0] & { isNodeDragging(id: string): boolean });
  const seen: string[] = []; events.subscribe(event => seen.push(event.type));
  const fire = (target: Element, type: string) => target.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true }));
  try {
    fire(a, 'pointermove'); expect(seen).toEqual(['paneMouseMove']);
    seen.length = 0; fire(b, 'pointermove'); expect(seen).toEqual(['paneMouseMove', 'nodeMouseMove']);
    dragging = false; seen.length = 0; fire(a, 'pointermove'); expect(seen).toEqual(['paneMouseMove', 'nodeMouseMove']);
  } finally { events.destroy(); dom.window.close(); }
});
