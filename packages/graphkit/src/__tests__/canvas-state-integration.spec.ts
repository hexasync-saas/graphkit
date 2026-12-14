// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const graph = () => ({
  nodes: [{ id: 'a', label: 'First', position: { x: 10, y: 20 }, data: { fn: () => 'ok' } }, { id: 'b', label: 'Second', position: { x: 300, y: 20 } }],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
});
const hosts: HTMLElement[] = [];
function host() { const element = document.createElement('div'); document.body.append(element); hosts.push(element); return element; }
afterEach(() => { for (const element of hosts.splice(0)) element.remove(); });

describe('canvas and graph state integration', () => {
  it('shows the slow first-layout skeleton when mounted pending and resets its delay when pending stops', () => {
    vi.useFakeTimers(); const root = host();
    const canvas = createWorkflowCanvas(root, graph(), { viewerActions: { layoutPending: true }, jumps: false });
    try {
      expect(root.querySelector('[data-canvas-loading]')).toBeNull();
      vi.advanceTimersByTime(149); expect(root.querySelector('[data-canvas-loading]')).toBeNull();
      canvas.setViewerState({ layoutPending: false }); vi.advanceTimersByTime(200); expect(root.querySelector('[data-canvas-loading]')).toBeNull();
      canvas.setViewerState({ layoutPending: true }); vi.advanceTimersByTime(149); expect(root.querySelector('[data-canvas-loading]')).toBeNull();
      vi.advanceTimersByTime(1); expect(root.querySelector('[data-canvas-loading]')?.textContent).toContain('2');
      canvas.setViewerState({ layoutPending: false }); expect(root.querySelector('[data-canvas-loading]')).toBeNull();
    } finally { canvas.destroy(); vi.useRealTimers(); }
  });
  it('honors explicit completed status during initial pending', () => {
    vi.useFakeTimers(); const root = host();
    const canvas = createWorkflowCanvas(root, graph(), { viewerActions: { layoutPending: true }, status: { initial: { loading: false, layoutPending: false, firstLayoutComplete: true, layoutFailure: null }, onRetry() {}, onError() {} }, jumps: false });
    try { vi.advanceTimersByTime(200); expect(root.querySelector('[data-canvas-loading]')).toBeNull(); }
    finally { canvas.destroy(); vi.useRealTimers(); }
  });
  it.each([
    [false,false,false], [false,false,true], [false,true,false], [false,true,true],
    [true,false,false], [true,false,true], [true,true,false], [true,true,true],
  ])('keeps node, edge and viewport ownership independent (nodes=%s edges=%s viewport=%s)', async (nodesControlled, edgesControlled, viewportControlled) => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph(), {
      controlled: { nodes: nodesControlled, edges: edgesControlled },
      navigation: { controlled: viewportControlled, request: () => viewportControlled ? 'defer' : 'accept' }, jumps: false,
    });
    try {
      const pane = root.querySelector<HTMLElement>('.graphkit-canvas')!;
      Object.defineProperties(pane, { clientWidth: { configurable: true, value: 800 }, clientHeight: { configurable: true, value: 600 } });
      const proposals: string[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event.collection));
      canvas.graphState.proposeChanges({ nodes: [{type:'update',id:'a',patch:{label:'Updated'}}], edges:[{type:'update',id:'ab',patch:{label:'New edge'}}] });
      expect(canvas.graphState.getNode('a')?.label).toBe(nodesControlled ? 'First' : 'Updated');
      expect(canvas.graphState.getEdge('ab')?.label).toBe(edgesControlled ? undefined : 'New edge');
      expect(proposals).toEqual(['nodes', 'edges']);
      expect(await canvas.setViewportAsync({x:25,y:35,zoom:1})).toBe(viewportControlled ? 'proposed' : 'committed');
      expect(canvas.getViewport()).toEqual(viewportControlled ? {x:0,y:0,zoom:1} : {x:25,y:35,zoom:1});
      expect(canvas.graphState.getNode('a')?.label).toBe(nodesControlled ? 'First' : 'Updated');
      expect(canvas.graphState.getEdge('ab')?.label).toBe(edgesControlled ? undefined : 'New edge');
      const current = canvas.getSnapshot(); canvas.setGraph({nodes:current.nodes.map(node => node.id === 'a' ? {...node,label:'Updated'} : node),edges:current.edges.map(edge => edge.id === 'ab' ? {...edge,label:'New edge'} : edge)});
      expect(canvas.graphState.getNode('a')?.label).toBe('Updated'); expect(canvas.graphState.getEdge('ab')?.label).toBe('New edge');
      expect(canvas.getViewport()).toEqual(viewportControlled ? {x:0,y:0,zoom:1} : {x:25,y:35,zoom:1});
    } finally { canvas.destroy(); }
  });
  it('uses committed node selection for initial, host and user changes', () => {
    const root = host();
    const initial = graph();
    const canvas = createWorkflowCanvas(root, { ...initial, nodes: initial.nodes.map((node) => ({ ...node, selected: node.id === 'a' })) });
    const events: (string | null)[] = [];
    canvas.on('selectionChange', (id) => events.push(id));
    expect(canvas.getSnapshot().nodes[0]?.selected).toBe(true);
    expect(root.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('true');
    canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: false }, { type: 'select', id: 'b', selected: true }] });
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['b']);
    expect(root.querySelector('[data-node-id="b"]')?.getAttribute('aria-selected')).toBe('true');
    root.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    expect(canvas.getSnapshot().nodes.map((node) => node.selected)).toEqual([true, false]);
    expect(events).toEqual(['b', 'a']);
    canvas.destroy();
  });
  it('keeps controlled selection unchanged until the host syncs the proposal', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph(), { controlled: { nodes: true } });
    const proposals: unknown[] = []; const events: (string | null)[] = [];
    canvas.graphState.subscribeProposals((proposal) => proposals.push(proposal));
    canvas.on('selectionChange', (id) => events.push(id));
    root.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    expect(canvas.getSelectedNodes()).toEqual([]);
    expect(root.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('false');
    expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'select', id: 'a', selected: true }] }]);
    const snapshot = canvas.getSnapshot();
    canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map((node) => ({ ...node, selected: node.id === 'a' })) });
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['a']);
    expect(events).toEqual(['a']);
    canvas.destroy();
  });
  it.each([false, true])('isolates node selection listeners with controlled=%s', controlled => {
    class HostValue { value = 7; }
    const opaque = new HostValue(); const root = host(); const canvas = createWorkflowCanvas(root, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data: { nested: { value: 1 }, opaque } }], edges: [] }, { controlled: { nodes: controlled } });
    const received: number[] = []; let secondOpaque: unknown;
    canvas.on('selectionChangeNodes', values => { const data = values[0]!.data as { nested: { value: number } }; data.nested.value = 42; });
    canvas.on('selectionChangeNodes', values => { const data = values[0]!.data as { nested: { value: number }; opaque: HostValue }; received.push(data.nested.value); secondOpaque = data.opaque; });
    try {
      if (controlled) { const before = canvas.getSnapshot(); canvas.setGraph({ ...before, nodes: before.nodes.map(node => ({ ...node, selected: true })) }); }
      else canvas.graphState.updateNode('a', { selected: true });
      expect(received).toEqual([1]); expect(secondOpaque).toBe(opaque);
      expect((canvas.getSnapshot().nodes[0]!.data as { nested: { value: number } }).nested.value).toBe(1);
    } finally { canvas.destroy(); }
  });
  it.each([false, true])('delivers committed node selections after reentrant edge selection, controlled=%s', controlled => {
    const root = host(); const input = graph(); const canvas = createWorkflowCanvas(root, input, { controlled: { nodes: controlled, edges: controlled } });
    const events: string[] = []; let nested = false;
    canvas.on('selectionChangeEdges', edges => {
      events.push(`edges:${edges.map(edge => edge.id).join(',')}`);
      if (!nested && edges.some(edge => edge.id === 'ab')) {
        nested = true;
        const current = canvas.getSnapshot();
        canvas.setGraph({ ...current, nodes: current.nodes.map(node => ({ ...node, selected: node.id === 'b', ...(node.id === 'a' ? { data: { nested: { value: 99 } } } : {}) })) });
      }
    });
    canvas.on('selectionChange', id => events.push(`id:${id}`));
    canvas.on('selectionChangeNodes', nodes => events.push(`nodes:${nodes.map(node => node.id).join(',')}`));
    try {
      const current = canvas.getSnapshot();
      canvas.setGraph({ ...current, nodes: current.nodes.map(node => ({ ...node, selected: node.id === 'a' })), edges: current.edges.map(edge => ({ ...edge, selected: true })) });
      expect(events).toEqual(['edges:ab', 'id:a', 'nodes:a', 'id:b', 'nodes:b']);
      expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['b']);
    } finally { canvas.destroy(); }
  });
  it.each([false, true])('reads the latest selected nodes during an edge listener, controlled=%s', controlled => {
    const root = host(); const data = { nested: { value: 1 } }; const canvas = createWorkflowCanvas(root, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, data }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, data },
    ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { controlled: { nodes: controlled, edges: controlled } });
    let selected: ReturnType<typeof canvas.getSelectedNodes> = [];
    canvas.on('selectionChangeEdges', edges => {
      if (!edges.length) return;
      const latest = canvas.getSnapshot();
      canvas.setGraph({ ...latest, nodes: latest.nodes.map(node => ({ ...node, selected: node.id === 'b' })) });
      selected = canvas.getSelectedNodes();
    });
    try {
      const initial = canvas.getSnapshot();
      canvas.setGraph({ ...initial, nodes: initial.nodes.map(node => ({ ...node, selected: node.id === 'a' })), edges: initial.edges.map(edge => ({ ...edge, selected: true })) });
      expect(selected.map(node => [node.id, node.selected])).toEqual([['b', true]]);
      (selected[0]!.data as typeof data).nested.value = 42;
      expect((canvas.getSnapshot().nodes[1]!.data as typeof data).nested.value).toBe(1);
    } finally { canvas.destroy(); }
  });
  it('returns selected records in graph order with detached shared data', () => {
    const root = host(); const shared = { nested: { value: 1 } };
    const canvas = createWorkflowCanvas(root, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true, data: shared },
      { id: 'b', label: 'B', position: { x: 300, y: 0 }, selected: true, data: shared },
    ], edges: [] });
    try {
      const selected = canvas.getSelectedNodes(); expect(selected.map(node => node.id)).toEqual(['a', 'b']);
      expect(selected[0]!.data).toBe(selected[1]!.data);
      (selected[0]!.data as typeof shared).nested.value = 42;
      expect((canvas.getSnapshot().nodes[0]!.data as typeof shared).nested.value).toBe(1);
    } finally { canvas.destroy(); }
  });
  it.each([false, true])('searches committed nodes during reentrant notification, controlled=%s', controlled => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph(), { controlled: { nodes: controlled, edges: controlled } });
    let during: string[] = [];
    canvas.on('selectionChangeEdges', edges => {
      if (!edges.length) return;
      const current = canvas.getSnapshot();
      canvas.setGraph({ ...current, nodes: current.nodes.map(node => node.id === 'b' ? { ...node, label: 'Fresh title' } : node) });
      during = canvas.search('Fresh title').map(node => node.id);
    });
    try {
      const initial = canvas.getSnapshot();
      canvas.setGraph({ ...initial, nodes: initial.nodes.map(node => ({ ...node, selected: node.id === 'a' })), edges: initial.edges.map(edge => ({ ...edge, selected: true })) });
      expect(during).toEqual(['b']);
    } finally { canvas.destroy(); }
  });
  it('delivers reentrant selection commits in order', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph());
    const events: string[] = [];
    canvas.on('selectionChange', (id) => { events.push(`first:${id}`); if (id === 'a') canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: false }, { type: 'select', id: 'b', selected: true }] }); });
    canvas.on('selectionChange', (id) => events.push(`second:${id}`));
    root.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    expect(events).toEqual(['first:a', 'second:a', 'first:b', 'second:b']);
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['b']);
    canvas.destroy();
  });
  it('reconciles the canvas even if a selection listener throws on removal', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph());
    root.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    canvas.on('selectionChange', () => { throw new Error('listener failed'); });
    expect(() => canvas.graphState.removeNode('a')).toThrow('listener failed');
    expect(root.querySelector('[data-node-id="a"]')).toBeNull();
    expect(root.querySelector('[data-node-id="b"]')).not.toBeNull();
    canvas.destroy();
  });
  it('does not focus a node removed by a selection listener', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph());
    canvas.on('selectionChange', (id) => { if (id === 'a') canvas.graphState.removeNode('a'); });
    expect(canvas.focusNode('a')).toBe(false);
    expect(root.querySelector('[data-node-id="a"]')).toBeNull();
    canvas.destroy();
  });
  it('reports isolated viewport snapshots and stops reporting after unsubscribe', () => {
    const canvas = createWorkflowCanvas(host(), graph());
    const changes: number[] = [];
    const unsubscribe = canvas.on('viewportChange', (viewport) => { changes.push(viewport.x); viewport.x = 999; });
    canvas.setViewport({ x: 10, y: 20, zoom: 1 });
    expect(canvas.getViewport().x).toBe(10);
    unsubscribe(); canvas.setViewport({ x: 11, y: 20, zoom: 1 });
    expect(changes).toEqual([10]);
    canvas.destroy();
  });
  it('delivers nested viewport changes in order to every listener', () => {
    const canvas = createWorkflowCanvas(host(), graph());
    const events: string[] = [];
    canvas.on('viewportChange', (viewport) => { events.push(`a:${viewport.x}`); if (viewport.x === 1) canvas.setViewport({ x: 2, y: 0, zoom: 1 }); });
    canvas.on('viewportChange', (viewport) => events.push(`b:${viewport.x}`));
    canvas.setViewport({ x: 1, y: 0, zoom: 1 });
    expect(events).toEqual(['a:1', 'b:1', 'a:2', 'b:2']);
    canvas.destroy();
  });
  it('reports selection changes and clears them when the selected node is removed', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph());
    const selected: (string | null)[] = [];
    const unsubscribe = canvas.on('selectionChange', (id) => selected.push(id));
    root.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['a']);
    root.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    canvas.graphState.removeNode('a');
    expect(selected).toEqual(['a', null]);
    expect(canvas.getSelectedNodes()).toEqual([]);
    unsubscribe();
    root.querySelector<HTMLElement>('[data-node-id="b"]')!.click();
    expect(selected).toEqual(['a', null]);
    canvas.destroy();
  });
  it('returns mutable detached search results while preserving aliases and host objects', () => {
    class HostValue { value = 7; }
    const opaque = new HostValue(); const shared: { value: number; self?: unknown; map?: Map<string, number>; opaque: HostValue } = { value: 1, opaque };
    shared.self = shared; shared.map = new Map([['key', 1]]);
    const root = host(); const canvas = createWorkflowCanvas(root, { nodes: [
      { id: 'a', label: 'First', position: { x: 0, y: 0 }, cardLook: { title: 'Original' }, data: shared },
      { id: 'b', label: 'Second', position: { x: 300, y: 0 }, data: shared },
    ], edges: [] });
    try {
      const result = canvas.search(''); const data = result[0]!.data as typeof shared;
      expect(data).toBe(result[1]!.data); expect(data.self).toBe(data); expect(data.opaque).toBe(opaque);
      data.value = 2; data.map!.set('key', 9); result[0]!.cardLook!.title = 'Changed';
      expect(canvas.search('Changed')).toEqual([]);
      const next = canvas.search(''); const nextData = next[0]!.data as typeof shared;
      expect(nextData.value).toBe(1); expect(nextData.map!.get('key')).toBe(1); expect(next[0]!.cardLook!.title).toBe('Original');
      expect((canvas.getSnapshot().nodes[0]!.data as typeof shared).value).toBe(1);
      canvas.graphState.updateNode('a', { cardLook: { title: 'Updated' } });
      expect(canvas.search('Updated').map(node => node.id)).toEqual(['a']);
    } finally { canvas.destroy(); }
  });
  it('renders graph-state mutations and exposes them to search, trace and snapshot', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph());
    expect(canvas.getNodeBounds('a')).toEqual({ x: 10, y: 20, width: 240, height: 48 });
    expect(canvas.getNodeBounds('missing')).toBeUndefined();
    canvas.graphState.addNode({ id: 'c', label: 'Third', position: { x: 600, y: 20 } });
    canvas.graphState.addEdge({ id: 'bc', source: 'b', target: 'c' });
    expect(root.querySelector('[data-node-id="c"]')?.textContent).toContain('Third');
    expect(canvas.search('third').map((node) => node.id)).toEqual(['c']);
    expect(canvas.trace('b', { direction: 'out', depth: 1 })?.edges.has('bc')).toBe(true);
    expect(canvas.getSnapshot().nodes.map((node) => node.id)).toEqual(['a', 'b', 'c']);
    canvas.destroy();
  });

  it('commits drag once on pointer up, rolls back on cancel, and keeps metadata', () => {
    const root = host(); const canvas = createWorkflowCanvas(root, graph());
    const changes: number[] = [];
    const proposals: unknown[] = [];
    canvas.graphState.subscribeProposals((event) => proposals.push(event));
    canvas.on('change', (snapshot) => changes.push(snapshot.nodes[0]!.position.x));
    let node = root.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true, clientX: 10, clientY: 20 }));
    node = root.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 40, clientY: 40 }));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(10);
    node.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true }));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(10);
    expect(changes).toEqual([10]);
    expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'select', id: 'a', selected: true }] }]);
    changes.length = 0; proposals.length = 0;
    node = root.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true, clientX: 10, clientY: 20 }));
    node.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 40, clientY: 40 }));
    node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 40, clientY: 40 }));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(40);
    expect(changes).toEqual([40]);
    expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'position', id: 'a', position: { x: 40, y: 40 }, dragging: false }] }]);
    expect((canvas.getSnapshot().nodes[0]!.data as { fn: () => string }).fn()).toBe('ok');
    canvas.destroy();
  });

  it('does not publish controlled node updates until the host accepts the proposal', () => {
    const root = host(); const proposals: ReturnType<typeof graph>[] = [];
    const canvas = createWorkflowCanvas(root, graph(), { controlled: { nodes: true }, onChange: (next) => { proposals.push(next as ReturnType<typeof graph>); } });
    canvas.graphState.updateNode('a', { label: 'Changed' });
    expect(canvas.search('changed')).toEqual([]);
    expect(root.querySelector('[data-node-id="a"]')?.textContent).toContain('First');
    canvas.setGraph(proposals[0]!);
    expect(canvas.search('changed')).toHaveLength(1);
    canvas.destroy();
  });

  it('orders reentrant changes and isolates disposal', () => {
    const first = createWorkflowCanvas(host(), graph()); const second = createWorkflowCanvas(host(), graph());
    const events: string[] = [];
    first.on('change', (snapshot) => { const label = snapshot.nodes[0]!.label; events.push(`a:${label}`); if (label === 'one') first.graphState.updateNode('a', { label: 'two' }); });
    first.on('change', (snapshot) => events.push(`b:${snapshot.nodes[0]!.label}`));
    first.graphState.updateNode('a', { label: 'one' });
    expect(events).toEqual(['a:one', 'b:one', 'a:two', 'b:two']);
    first.destroy();
    expect(() => first.graphState.updateNode('a', { label: 'late' })).toThrow(/destroyed/i);
    expect(second.search('First')).toHaveLength(1);
    second.destroy();
  });
});

it('exposes current absolute node geometry without leaking mutable graph data', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'G',position:{x:100,y:50},group:{expanded:true}},{id:'c',label:'C',parentId:'g',position:{x:20,y:30},data:{name:'original'}}],edges:[]});
  const node=canvas.getInternalNode('c')!;expect(node.internals.positionAbsolute).toEqual({x:120,y:80});
  (node.userNode.data as {name:string}).name='changed';expect((canvas.getSnapshot().nodes[1]!.data as {name:string}).name).toBe('original');
  expect(canvas.getInternalNode('missing')).toBeUndefined();canvas.destroy();host.remove();
});

it('serializes graph and viewport and verifies a host-owned flow reset', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]});canvas.setViewport({x:20,y:30,zoom:1.5});
  expect(canvas.toObject()).toMatchObject({nodes:[{id:'a'}],viewport:{x:20,y:30,zoom:1.5}});
  expect(canvas.resetFlow(plan=>{canvas.setGraph(plan.after);canvas.setViewport(plan.after.viewport);return 'committed';})).toBe('committed');expect(canvas.toObject()).toEqual({nodes:[],edges:[],viewport:{x:0,y:0,zoom:1}});canvas.destroy();host.remove();
});

it('plans reset with the viewport normalized to current zoom and translate extents', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{navigation:{maxZoom:0.5,translateExtent:{minX:0,minY:0,maxX:1000,maxY:1000}}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  const outcome=canvas.resetFlow(plan=>{canvas.setGraph(plan.after);canvas.setViewport(plan.after.viewport);return 'committed';});expect(outcome).toBe('committed');expect(canvas.getViewport()).toEqual({x:150,y:50,zoom:0.5});canvas.destroy();host.remove();
});

it('changes a node parent using canvas geometry without moving the node on screen', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'G',position:{x:100,y:80},width:300,height:200,group:{expanded:true}},{id:'a',label:'A',position:{x:500,y:100},width:80,height:40,origin:[0.5,0.5]}],edges:[]});
  const before=canvas.getNodeBounds('a');expect(canvas.changeParent('a','g')).toBe('committed');expect(canvas.getNodeBounds('a')).toEqual(before);expect(canvas.getSnapshot().nodes[1]?.parentId).toBe('g');
  expect(canvas.changeParent('a')).toBe('committed');expect(canvas.getNodeBounds('a')).toEqual(before);canvas.destroy();host.remove();
});

it('proposes measured reparenting without claiming a controlled commit', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'G',position:{x:100,y:80},width:300,height:200,group:{expanded:true}},{id:'a',label:'A',position:{x:500,y:100},width:80,height:40,origin:[0.5,0.5]}],edges:[]},{controlled:{nodes:true}});
  const before=canvas.getNodeBounds('a');expect(canvas.changeParent('a','g')).toBe('proposed');expect(canvas.getSnapshot().nodes[1]?.parentId).toBeUndefined();expect(canvas.getNodeBounds('a')).toEqual(before);canvas.destroy();host.remove();
});
