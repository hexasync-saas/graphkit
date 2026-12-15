import { describe, expect, it, vi } from 'vitest';
import type { WorkflowCanvasEdge, WorkflowCanvasNode } from '../canvas.js';
import type { GraphStateSnapshot } from '../graph-state.js';
import { createWorkflowLayeredLayout, createWorkflowTreeLayout } from '../layout-layered.js';
import { createGraphState } from '../graph-state.js';
import { createWorkflowLayoutController } from '../layout-controller.js';
import { createWorkflowHistory } from '../history.js';

type WorkflowCanvasGraph = GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
const node = (id: string, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: id, position: { x: 0, y: 0 }, width: 40, height: 30, ...extra });
const context = (direction: 'down' | 'right' = 'down') => ({ direction, signal: new AbortController().signal });
const positions = async (adapter: ReturnType<typeof createWorkflowTreeLayout>, graph: WorkflowCanvasGraph, direction: 'down' | 'right' = 'down') => new Map((await adapter(graph, context(direction))).map(entry => [entry.id, entry.position]));
it('places unconstrained nested children below each measured group header', async () => {
  const graph: WorkflowCanvasGraph = { nodes: [node('outer', { width: 100, height: 40, group: { expanded: true } }), node('inner', { parentId: 'outer', group: { expanded: true } }), node('child', { parentId: 'inner' })], edges: [] };
  const result = await createWorkflowLayeredLayout({ headerBottom: new Map([['outer', 50], ['inner', 30]]) })(graph, context());
  const entry = (id: string) => result.find(item => item.id === id)!;
  expect(entry('inner').position.y).toBeGreaterThanOrEqual(66);
  expect(entry('child').position.y).toBeGreaterThanOrEqual(46);
  expect(entry('inner').height).toBeGreaterThanOrEqual(entry('child').position.y + 30 + 16);
  expect(entry('outer').height).toBeGreaterThanOrEqual(entry('inner').position.y + entry('inner').height! + 16);
});
it('keeps children with nonzero origins below their measured group header', async () => {
  const graph: WorkflowCanvasGraph = { nodes: [node('group', { width: 100, height: 40, group: { expanded: true } }), node('child', { parentId: 'group', origin: [.5, .5], width: 40, height: 30 })], edges: [] };
  const result = await createWorkflowLayeredLayout({ headerBottom: new Map([['group', 50]]) })(graph, context());
  const child = result.find(item => item.id === 'child')!;
  const group = result.find(item => item.id === 'group')!;
  const top = child.position.y - 15;
  expect(top).toBeGreaterThanOrEqual(66);
  expect(group.height).toBeGreaterThanOrEqual(top + 30 + 16);
});
it.each([['down', 'together'], ['right', 'together'], ['down', 'cluster'], ['right', 'cluster']] as const)('keeps unpinned children below the group header and clear of pinned siblings (%s, %s)', async (direction, components) => {
  const graph: WorkflowCanvasGraph = { nodes: [node('group', { width: 160, height: 120, group: { expanded: true } }), node('fixed', { parentId: 'group', position: { x: 16, y: 120 }, width: 40, height: 30 }), node('free', { parentId: 'group', width: 40, height: 30 })], edges: [] };
  const result = await createWorkflowLayeredLayout({ pinned: new Set(['fixed']), headerBottom: new Map([['group', 50]]), components })(graph, context(direction));
  const fixed = result.find(item => item.id === 'fixed')!; const free = result.find(item => item.id === 'free')!;
  expect(fixed.position).toEqual({ x: 16, y: 120 });
  expect(free.position.y).toBeGreaterThanOrEqual(66);
  expect(free.position.x >= fixed.position.x + 40 || fixed.position.x >= free.position.x + 40 || free.position.y >= fixed.position.y + 30 || fixed.position.y >= free.position.y + 30).toBe(true);
  if (direction === 'down' && components === 'together') expect(free.position.x).toBeGreaterThanOrEqual(112);
});
it.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout]] as const)('%s retains pinned positions and header anchors captured before yielding', async (_name, create) => {
  const pinned = new Set(['fixed']); const anchor = { x: 100, y: 200 }; const headerAnchors = new Map([['anchored', anchor]]);
  const graph: WorkflowCanvasGraph = { nodes: [node('fixed', { position: { x: 10, y: 20 } }), node('anchored'), ...Array.from({ length: 254 }, (_, index) => node(`free-${index}`))], edges: [] };
  const pending = create({ pinned, headerAnchors, headerOffset: () => ({ x: 0, y: 0 }) })(graph, context());
  pinned.clear(); anchor.x = 999; headerAnchors.clear();
  const result = await pending;
  expect(result.find(item => item.id === 'fixed')!.position).toEqual({ x: 10, y: 20 });
  expect(result.find(item => item.id === 'anchored')!.position).toEqual({ x: 100, y: 200 });
});
function linearCrossAxisPositions(pinned: WorkflowCanvasNode[], free: WorkflowCanvasNode[], direction: 'down' | 'right', gap: number) {
  const occupied = pinned.map(item => ({ x: item.position.x, y: item.position.y, width: item.width!, height: item.height! }));
  const expected = new Map<string, { x: number; y: number }>(); let cross = 0;
  for (const item of free) {
    let candidate = direction === 'down' ? { x: cross, y: 0, width: item.width!, height: item.height! } : { x: 0, y: cross, width: item.width!, height: item.height! };
    for (;;) {
      const collisions = occupied.filter(box => candidate.x < box.x + box.width + gap && candidate.x + candidate.width + gap > box.x && candidate.y < box.y + box.height + gap && candidate.y + candidate.height + gap > box.y);
      if (!collisions.length) break;
      cross = Math.max(...collisions.map(box => (direction === 'down' ? box.x + box.width : box.y + box.height) + gap));
      candidate = direction === 'down' ? { ...candidate, x: cross } : { ...candidate, y: cross };
    }
    expected.set(item.id, { x: candidate.x, y: candidate.y }); occupied.push(candidate); cross += (direction === 'down' ? candidate.width : candidate.height) + gap;
  }
  return expected;
}

describe.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout]] as const)('%s adapter', (_name, create) => {
  it('does not write measured frame dimensions unless layout changes them', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('g', { width: undefined, height: undefined, group: { expanded: true } }), node('a', { parentId: 'g' })], edges: [] };
    const size = (item: Readonly<WorkflowCanvasNode>) => item.id === 'g' ? { width: 500, height: 200 } : { width: 40, height: 30 };
    for (const frameGrowth of [undefined, { headers: new Map([['g', { width: 100, height: 30 }]]) }] as const) {
      const out = await create({ size, frameGrowth })(graph, context());
      expect(out.find(item => item.id === 'g')).not.toHaveProperty('width');
      expect(out.find(item => item.id === 'g')).not.toHaveProperty('height');
    }
    const authored = { ...graph, nodes: graph.nodes.map(item => item.id === 'g' ? { ...item, width: 200 } : item) };
    expect((await create({ size })(authored, context())).find(item => item.id === 'g')).not.toHaveProperty('width');
    const state = createGraphState(graph); const controller = createWorkflowLayoutController({ state, adapters: { selected: create({ size }) }, request: () => 'accept' });
    try { expect(await controller.run('selected')).toBe('committed'); expect(state.getNode('g')?.width).toBeUndefined(); expect(state.getNode('g')?.height).toBeUndefined(); }
    finally { controller.dispose(); state.destroy(); }
  });
  it('proposes genuine frame growth and preserves it through controlled history', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('g', { width: undefined, height: undefined, group: { expanded: true } }), node('a', { parentId: 'g', width: 300, height: 30 })], edges: [] };
    const size = (item: Readonly<WorkflowCanvasNode>) => item.id === 'g' ? { width: 100, height: 200 } : { width: 300, height: 30 };
    const state = createGraphState(graph, { controlled: { nodes: true } }); const history = createWorkflowHistory(state); let proposal: WorkflowCanvasGraph | undefined;
    const controller = createWorkflowLayoutController({ state, adapters: { selected: create({ size }) }, request(plan) { proposal = plan.after; return 'defer'; } });
    try {
      expect(await controller.run('selected')).toBe('proposed'); expect(state.getNode('g')?.width).toBeUndefined();
      expect(proposal!.nodes.find(item => item.id === 'g')?.width).toBeGreaterThan(100); expect(proposal!.nodes.find(item => item.id === 'g')?.height).toBeUndefined();
      history.begin(); state.sync(proposal!); expect(history.commit()).toBe(true); expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('g')?.width).toBeUndefined();
      expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('g')?.width).toBeGreaterThan(100);
    } finally { controller.dispose(); history.dispose(); state.destroy(); }
  });
  it.each([false,true])('fits frame to the header and child with pinned=%s, retaining grow-only default', async pinned => {
    const graph: WorkflowCanvasGraph = {nodes:[node('g',{position:{x:100,y:100},width:1000,height:800,group:{expanded:true}}),node('a',{parentId:'g',position:{x:20,y:80},width:40,height:40})],edges:[]};
    const headers=new Map([['g',{width:100,height:30}]]);const options={...(pinned?{pinned:new Set(['g','a'])}:{}),frameGrowth:{headers,mode:'fit-content' as const}};
    const fitted=await create(options)(graph,context());expect(fitted.find(item=>item.id==='g')).toMatchObject({width:132,height:pinned?136:114});
    const grown=await create({...options,frameGrowth:{headers}})(graph,context());expect(grown.find(item=>item.id==='g')).toMatchObject({width:1000,height:800});
  });
  it('fits nested pinned frames using resized child bounds and preserves child positions', async () => {
    const graph: WorkflowCanvasGraph = {nodes:[node('g',{position:{x:100,y:100},width:1000,height:800,group:{expanded:true}}),node('s',{parentId:'g',position:{x:20,y:80},width:800,height:700,group:{expanded:true}}),node('a',{parentId:'s',position:{x:20,y:80},width:40,height:40})],edges:[]};
    const out=await create({pinned:new Set(['g','s','a']),frameGrowth:{headers:new Map([['g',{width:100,height:30}],['s',{width:80,height:20}]]),mode:'fit-content'}})(graph,context());
    expect(out.find(item=>item.id==='s')).toMatchObject({position:{x:20,y:80},width:112,height:136});expect(out.find(item=>item.id==='g')).toMatchObject({position:{x:100,y:100},width:148,height:232});expect(out.find(item=>item.id==='a')?.position).toEqual({x:20,y:80});
  });
  it('leaves collapsed and hidden groups untouched in fit-content mode',async()=>{
    const graph: WorkflowCanvasGraph={nodes:[node('g',{width:1000,height:800,group:{expanded:false}}),node('a',{parentId:'g'}),node('h',{width:600,height:500,hidden:true,group:{expanded:true}}),node('b',{parentId:'h'})],edges:[]};
    const out=await create({frameGrowth:{headers:new Map(),mode:'fit-content'}})(graph,context());expect(out.find(item=>item.id==='g')).not.toHaveProperty('width');expect(out.some(item=>item.id==='a'||item.id==='b'||item.id==='h')).toBe(false);
  });
  it('retains lane clearance and the header anchor while shrinking a pinned frame',async()=>{
    const graph: WorkflowCanvasGraph={nodes:[node('F',{position:{x:300,y:200},width:1000,height:800,group:{expanded:true}}),node('a',{parentId:'F',width:120,height:60,position:{x:16,y:88}}),node('b',{parentId:'F',width:120,height:60,position:{x:16,y:288}}),node('c',{parentId:'F',width:80,height:60,position:{x:-80,y:188}})],edges:[{id:'ab',source:'a',target:'b',sourcePort:'left',targetPort:'left',layout:false}]};
    const anchor={x:800,y:216};const out=await create({pinned:new Set(['F','a','b','c']),headerAnchors:new Map([['F',anchor]]),headerOffset:(_node,size)=>({x:(size.width-120)/2,y:16}),frameGrowth:{headers:new Map([['F',{width:120,height:60}]]),mode:'fit-content'}})(graph,context());
    const frame=out.find(item=>item.id==='F')!;expect(frame).toMatchObject({width:288,height:364});expect(frame.position.x+(frame.width!-120)/2).toBe(anchor.x);expect(frame.position.y+16).toBe(anchor.y);
    expect(out.find(item=>item.id==='a')?.position).toEqual({x:152,y:88});
  });
  it('grows a pinned frame around a left port lane while retaining absolute children', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('F', { position: { x: 300, y: 200 }, width: 120, height: 60, group: { expanded: true } }), node('a', { parentId: 'F', width: 120, height: 60, position: { x: 16, y: 88 } }), node('b', { parentId: 'F', width: 120, height: 60, position: { x: 16, y: 288 } }), node('c', { parentId: 'F', width: 80, height: 60, position: { x: -80, y: 188 } })], edges: [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'left', targetPort: 'left', layout: false }] };
    const before = structuredClone(graph); const out = await create({ pinned: new Set(['F','a','b','c']), frameGrowth: { headers: new Map([['F', { width: 120, height: 60 }]]) } })(graph, context());
    expect(out.find(n => n.id === 'F')).toEqual({ id: 'F', position: { x: 164, y: 200 }, width: 288, height: 364 });
    expect(out.find(n => n.id === 'a')?.position).toEqual({ x: 152, y: 88 }); expect(out.find(n => n.id === 'c')?.position).toEqual({ x: 56, y: 188 }); expect(graph).toEqual(before);
  });
  it('grows nested pinned frames with node origins without moving the pinned child in graph coordinates', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('g', { position: { x: 200, y: 150 }, origin: [.5,.5], width: 100, height: 30, group: { expanded: true } }), node('a', { parentId: 'g', position: { x: 0, y: 0 }, origin: [.5,.5], width: 40, height: 40 })], edges: [] };
    const out = await create({ pinned: new Set(['g','a']), frameGrowth: { headers: new Map([['g', { width: 100, height: 30 }]]) } })(graph, context());
    expect(out.find(n => n.id === 'g')).toEqual({ id: 'g', position: { x: 180, y: 114 }, width: 132, height: 114 }); expect(out.find(n => n.id === 'a')?.position).toEqual({ x: 36, y: 78 });
  });
  it('F25 header frame growth applies the same extent rule to its child shift', async () => {
    const run = (extent?: WorkflowCanvasNode['extent']) => create({ pinned: new Set(['g','a']), frameGrowth: { headers: new Map([['g', { width: 100, height: 30 }]]) } })({ nodes: [node('g', { position: { x: 200, y: 150 }, width: 100, height: 30, group: { expanded: true } }), node('a', { parentId: 'g', position: { x: 0, y: 0 }, width: 40, height: 40, ...(extent ? { extent } : {}) })], edges: [] }, context());
    const free = await run();
    expect(free.find(n => n.id === 'a')?.position).not.toEqual({ x: 0, y: 0 });
    expect((await run([[0, 0], [300, 300]])).find(n => n.id === 'a')?.position).toEqual(free.find(n => n.id === 'a')?.position);
    expect((await run([[0, 0], [40, 40]])).find(n => n.id === 'a')?.position).toEqual({ x: 0, y: 0 });
  });
  it('F25 source frame growth shifts extent-bound children unless the shift leaves their extent', async () => {
    const run = (extent?: WorkflowCanvasNode['extent']) => create({ pinned: new Set(['g','a']) })({ nodes: [node('g', { position: { x: 200, y: 150 }, width: 100, height: 30, group: { expanded: true } }), node('a', { parentId: 'g', position: { x: 0, y: 0 }, width: 40, height: 40, ...(extent ? { extent } : {}) })], edges: [] }, context());
    const free = await run();
    expect(free.find(n => n.id === 'a')?.position).not.toEqual({ x: 0, y: 0 });
    expect(await run([[0, 0], [300, 300]])).toEqual(free);
    expect((await run([[0, 0], [40, 40]])).find(n => n.id === 'a')?.position).toEqual({ x: 0, y: 0 });
  });
  it.each([
    [[], { x: 254, y: 132 }],
    [['F'], { x: 278, y: 184 }],
    [['S'], { x: 284, y: 184 }],
    [['F', 'S'], { x: 278, y: 184 }],
  ] as const)('preserves source nested frame/header anchor precedence: %s', async (anchored, expected) => {
    const graph: WorkflowCanvasGraph = { nodes: [node('F', { position: { x: 300, y: 200 }, width: 100, height: 30, group: { expanded: true } }), node('S', { parentId: 'F', position: { x: 16, y: 58 }, width: 80, height: 20, group: { expanded: true } }), node('a', { parentId: 'S', position: { x: -30, y: -20 }, width: 40, height: 40 })], edges: [] };
    const headers = new Map([['F', { width: 100, height: 30 }], ['S', { width: 80, height: 20 }]]);
    const anchors = new Map(anchored.map(id => [id, id === 'F' ? { x: 300, y: 200 } : { x: 16, y: 58 }]));
    const out = await create({ pinned: new Set(['F','S','a']), headerAnchors: anchors, headerOffset: (n, s) => ({ x: (s.width - headers.get(n.id)!.width) / 2, y: 16 }), frameGrowth: { headers } })(graph, context());
    expect(out.find(n => n.id === 'F')).toEqual({ id: 'F', position: expected, width: 144, height: 178 });
    expect(out.find(n => n.id === 'S')).toEqual({ id: 'S', position: { x: 16, y: 58 }, width: 112, height: 104 }); expect(out.find(n => n.id === 'a')?.position).toEqual({ x: 16, y: 48 });
  });
  it('routes a nested original endpoint and pinned ports when reserving lane room', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('F', { position: { x: 300, y: 200 }, width: 120, height: 60, group: { expanded: true } }), node('S', { parentId: 'F', position: { x: 16, y: 88 }, width: 120, height: 60, group: { expanded: true } }), node('a', { parentId: 'S', position: { x: 16, y: 88 }, width: 120, height: 60 }), node('b', { parentId: 'F', position: { x: 32, y: 376 }, width: 120, height: 60 }), node('c', { parentId: 'F', position: { x: 166, y: 276 }, width: 80, height: 60 })], edges: [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'right', layout: false }, { id: 'self', source: 'b', target: 'b' }] };
    const out = await create({ pinned: new Set(['F','S','a','b','c']), frameGrowth: { headers: new Map([['F', { width: 120, height: 60 }], ['S', { width: 120, height: 60 }]]) } })(graph, context());
    expect(out.find(n => n.id === 'F')).toEqual({ id: 'F', position: { x: 300, y: 200 }, width: 302, height: 452 }); expect(out.find(n => n.id === 'S')).toEqual({ id: 'S', position: { x: 16, y: 88 }, width: 152, height: 164 });
  });
  it('centers unpinned children under a wider header', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('F', { width: 300, height: 30, group: { expanded: true } }), node('a', { parentId: 'F', width: 40, height: 40 })], edges: [] };
    const out = await create({ frameGrowth: { headers: new Map([['F', { width: 300, height: 30 }]]) } })(graph, context());
    expect(out.find(n => n.id === 'a')?.position).toEqual({ x: 146, y: 58 }); expect(out.find(n => n.id === 'F')).toMatchObject({ width: 332, height: 114 });
  });
  it('uses the header snapshot captured before asynchronous layout yields', async () => {
    const headers = new Map([['F', { width: 300, height: 30 }]]);
    const graph: WorkflowCanvasGraph = { nodes: [node('F', { width: 300, height: 30, group: { expanded: true } }), node('a', { parentId: 'F', width: 40, height: 40 }), ...Array.from({ length: 256 }, (_, index) => node(`other-${index}`))], edges: [] };
    const pending = create({ frameGrowth: { headers } })(graph, context()); headers.get('F')!.height = 300; headers.delete('F');
    const out = await pending; expect(out.find(n => n.id === 'a')?.position).toEqual({ x: 146, y: 58 });
  });
  it('supports plain parent nodes only when the host opts into that hierarchy policy', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('child', { parentId: 'plain' }), node('plain')], edges: [] };
    await expect(create()(graph, context())).rejects.toThrow(/non-group parent/);
    const result = await create({ parentPolicy: 'any-node' })(graph, context());
    expect(result.map(item => item.id)).toEqual(['child', 'plain']); expect(result.every(item => Number.isFinite(item.position.x) && Number.isFinite(item.position.y))).toBe(true);
  });
  it('lays out cycles, disconnected nodes and parallel handle edges deterministically in both directions', async () => {
    const graph: WorkflowCanvasGraph = { nodes: ['a', 'b', 'c', 'd'].map(id => node(id)), edges: [
      { id: 'ab1', source: 'a', target: 'b', sourceHandle: 'one', targetHandle: 'in1' },
      { id: 'ab2', source: 'a', target: 'b', sourceHandle: 'two', targetHandle: 'in2' },
      { id: 'bc', source: 'b', target: 'c' }, { id: 'ca', source: 'c', target: 'a' },
    ] };
    const before = structuredClone(graph); const adapter = create({ nodeGap: 10, layerGap: 20 });
    const down = await positions(adapter, graph); const right = await positions(adapter, graph, 'right');
    expect(await positions(adapter, graph)).toEqual(down); expect(graph).toEqual(before);
    expect(down.get('b')!.y).toBeGreaterThan(down.get('a')!.y); expect(right.get('b')!.x).toBeGreaterThan(right.get('a')!.x);
    expect(down.get('d')!.x).toBeGreaterThanOrEqual(down.get('a')!.x + 40);
  });
  it('keeps pinned nodes, avoids them and preserves nested parent-relative coordinates', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('group', { width: 500, height: 400, group: { expanded: true } }), node('pinned', { parentId: 'group', position: { x: 16, y: 16 } }), node('child', { parentId: 'group' }), node('root')], edges: [{ id: 'edge', source: 'child', target: 'root' }] };
    const result = await positions(create({ pinned: new Set(['pinned']), nodeGap: 10 }), graph);
    expect(result.get('pinned')).toEqual({ x: 16, y: 16 });
    expect(result.get('child')!.x).toBeGreaterThanOrEqual(66);
    expect(result.get('root')!.y).toBeGreaterThan(result.get('group')!.y);
  });
  it('avoids differently sized pinned obstacles in either direction', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('a', { width: 100, height: 90, position: { x: 0, y: 0 } }), node('b', { width: 70, height: 100, position: { x: 105, y: 105 } }), node('c', { width: 80, height: 80 })], edges: [] };
    for (const direction of ['down', 'right'] as const) {
      const result = await positions(create({ pinned: new Set(['a', 'b']), nodeGap: 5 }), graph, direction);
      const c = result.get('c')!;
      for (const id of ['a', 'b']) {
        const fixed = graph.nodes.find(item => item.id === id)!;
        expect(c.x + 80 + 5 <= fixed.position.x || fixed.position.x + fixed.width! + 5 <= c.x || c.y + 80 + 5 <= fixed.position.y || fixed.position.y + fixed.height! + 5 <= c.y).toBe(true);
      }
    }
  });
  it('matches a linear collision oracle for repeated starts, exact gap boundaries and both directions', async () => {
    const pinned = [node('p0', { position: { x: -0, y: 0 }, width: 20, height: 20 }), node('p1', { position: { x: 0, y: 0 }, width: 25, height: 25 }), node('p2', { position: { x: 70, y: 0 }, width: 0, height: 20 }), node('p3', { position: { x: 200, y: 200 }, width: 10, height: 10 })];
    const free = ['a', 'b', 'c', 'd'].map(id => node(id, { width: 40, height: 30 }));
    const graph: WorkflowCanvasGraph = { nodes: [...pinned, ...free], edges: [] };
    const gap = 5;
    for (const direction of ['down', 'right'] as const) {
      const expected = linearCrossAxisPositions(pinned, free, direction, gap);
      const result = await positions(create({ pinned: new Set(pinned.map(item => item.id)), nodeGap: gap }), graph, direction);
      for (const item of pinned) expect(result.get(item.id)).toEqual(item.position);
      for (const item of free) expect(result.get(item.id)).toEqual(expected.get(item.id));
    }
  });
  it('matches a bounded deterministic linear oracle across varied pinned boxes', async () => {
    let seed = 0x8291;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
    for (let sample = 0; sample < 5; sample++) {
      const pinned = Array.from({ length: 5 }, (_, index) => node(`p${index}`, { position: { x: Math.floor(random() * 120) - 40, y: Math.floor(random() * 120) - 40 }, width: Math.floor(random() * 50), height: Math.floor(random() * 50) }));
      const free = Array.from({ length: 4 }, (_, index) => node(`f${index}`, { width: 20 + Math.floor(random() * 30), height: 20 + Math.floor(random() * 30) }));
      for (const direction of ['down', 'right'] as const) {
        const expected = linearCrossAxisPositions(pinned, free, direction, 5);
        const result = await positions(create({ pinned: new Set(pinned.map(item => item.id)), nodeGap: 5 }), { nodes: [...pinned, ...free], edges: [] }, direction);
        for (const item of free) expect(result.get(item.id)).toEqual(expected.get(item.id));
      }
    }
  });
  it('retains a finite layout when a distant pinned interval overflows', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('fixed', { position: { x: 200, y: 200 } }), node('far', { position: { x: Number.MAX_VALUE, y: 0 }, width: Number.MAX_VALUE, height: 20 }), node('free')], edges: [] };
    const result = await positions(create({ pinned: new Set(['fixed', 'far']), nodeGap: 5 }), graph);
    expect(result.get('fixed')).toEqual({ x: 200, y: 200 });
    expect(result.get('far')).toEqual({ x: Number.MAX_VALUE, y: 0 });
    expect(result.get('free')).toEqual({ x: 0, y: 0 });
  });
  it('orders targets by neighbors and source handle positions', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('a'), node('b'), node('d'), node('c')], edges: [
      { id: 'ac', source: 'a', target: 'c' }, { id: 'ad', source: 'a', target: 'd' }, { id: 'bd', source: 'b', target: 'd' },
    ] };
    const result = await positions(create(), graph);
    expect(result.get('c')!.x).toBeLessThan(result.get('d')!.x);
    const ports: WorkflowCanvasGraph = { nodes: [node('a', { handles: [{ id: 'right', kind: 'source', side: 'bottom', position: { x: 35, y: 30 } }, { id: 'left', kind: 'source', side: 'bottom', position: { x: 5, y: 30 } }] }), node('right'), node('left')], edges: [
      { id: 'ar', source: 'a', sourceHandle: 'right', target: 'right' }, { id: 'al', source: 'a', sourceHandle: 'left', target: 'left' },
    ] };
    const portResult = await positions(create(), ports);
    expect(portResult.get('left')!.x).toBeLessThan(portResult.get('right')!.x);
  });
  it('aligns disconnected explicit stages in both directions and nested groups', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('group', { group: { expanded: true } }), node('a', { parentId: 'group' }), node('b', { parentId: 'group' }), node('root0'), node('root1')], edges: [] };
    const stage = (item: Readonly<WorkflowCanvasNode>) => item.id === 'a' || item.id === 'root0' ? 0 : item.id === 'b' || item.id === 'root1' ? 1 : undefined;
    for (const components of ['together', 'cluster'] as const) for (const direction of ['down', 'right'] as const) {
      const result = await positions(create({ stage, components }), graph, direction);
      const axis = direction === 'down' ? 'y' : 'x';
      expect(result.get('b')![axis]).toBeGreaterThan(result.get('a')![axis]);
      expect(result.get('root1')![axis]).toBeGreaterThan(result.get('root0')![axis]);
    }
  });
  it('packs clusters separately and treats excluded edges as cluster links but not placement constraints', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('a'), node('b'), node('c'), node('d')], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd' }] };
    const together = await positions(create({ components: 'together' }), graph);
    const cluster = await positions(create({ components: 'cluster' }), graph);
    expect(cluster.get('c')!.y).toBeGreaterThan(together.get('c')!.y);
    const hint: WorkflowCanvasGraph = { nodes: [node('a'), node('b')], edges: [{ id: 'hint', source: 'a', target: 'b' }] };
    const excluded = await positions(create({ components: 'cluster', edgeParticipates: () => false }), hint);
    expect(excluded.get('a')!.y).toBe(excluded.get('b')!.y);
    const disconnected = await positions(create({ components: 'cluster' }), { ...hint, edges: [] });
    expect(disconnected.get('b')!.y).toBeGreaterThan(excluded.get('b')!.y);
    const staged = await positions(create({ components: 'cluster', edgeParticipates: () => false, stage: item => item.id === 'a' ? 0 : undefined }), hint);
    expect(staged.get('b')!.y).toBeGreaterThan(staged.get('a')!.y);
    const fixed = await positions(create({ stage: item => item.id === 'a' ? 2 : 0 }), hint);
    expect(fixed.get('b')!.y).toBeLessThan(fixed.get('a')!.y);
    await expect(create({ stage: () => -1 })(hint, context())).rejects.toThrow(/stage/);
  });
  it('packs disconnected clusters across multiple shelves in both directions without moving pins', async () => {
    const graph: WorkflowCanvasGraph = { nodes: Array.from({ length: 7 }, (_, index) => node(String(index), index === 0 ? { position: { x: 0, y: 0 } } : {})), edges: [] };
    for (const direction of ['down', 'right'] as const) {
      const result = await positions(create({ components: 'cluster', pinned: new Set(['0']) }), graph, direction);
      expect(result.get('0')).toEqual({ x: 0, y: 0 });
      const placed = [...result.values()];
      expect(new Set(placed.map(point => point.x)).size).toBeGreaterThan(1);
      expect(new Set(placed.map(point => point.y)).size).toBeGreaterThan(1);
      for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!; const b = placed[j]!;
        expect(a.x + 40 <= b.x || b.x + 40 <= a.x || a.y + 30 <= b.y || b.y + 30 <= a.y).toBe(true);
      }
    }
  });
  it('keeps common stage columns when packing disconnected branching clusters', async () => {
    const graph: WorkflowCanvasGraph = { nodes: ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'].map(id => node(id)), edges: [
      { id: 'a01', source: 'a0', target: 'a1' }, { id: 'a02', source: 'a0', target: 'a2' },
      { id: 'b01', source: 'b0', target: 'b1' }, { id: 'b02', source: 'b0', target: 'b2' },
    ] };
    for (const direction of ['down', 'right'] as const) {
      const result = await positions(create({ components: 'cluster', stage: item => item.id.endsWith('0') ? 0 : 1 }), graph, direction);
      const along = direction === 'down' ? 'y' : 'x'; const across = direction === 'down' ? 'x' : 'y';
      expect(result.get('a0')![along]).toBe(result.get('b0')![along]);
      expect(result.get('a1')![along]).toBe(result.get('b1')![along]);
      expect(result.get('a0')![across]).not.toBe(result.get('b0')![across]);
    }
  });
  it('leaves collapsed descendants untouched, grows nested groups and preserves overlapping pinned nodes', async () => {
    const closed: WorkflowCanvasGraph = { nodes: [node('g', { group: { expanded: false } }), node('c', { parentId: 'g', position: { x: 12, y: 13 } })], edges: [] };
    expect((await positions(create(), closed)).has('c')).toBe(false);
    const graph: WorkflowCanvasGraph = { nodes: [node('g', { group: { expanded: true } }), node('nested', { parentId: 'g', group: { expanded: true } }), node('c', { parentId: 'nested' })], edges: [] };
    const laid = await create()(graph, context());
    expect(laid.find(entry => entry.id === 'nested')?.width).toBeGreaterThanOrEqual(72);
    expect(laid.find(entry => entry.id === 'g')?.width).toBeGreaterThanOrEqual(104);
    const conflict: WorkflowCanvasGraph = { nodes: [node('a'), node('b'), node('c')], edges: [] };
    const fixed = await positions(create({ pinned: new Set(['a', 'b']) }), conflict);
    expect(fixed.get('a')).toEqual({ x: 0, y: 0 }); expect(fixed.get('b')).toEqual({ x: 0, y: 0 });
    expect(fixed.get('c')!.x).toBeGreaterThanOrEqual(40);
  });
  it('rejects a cancelled invocation', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(create()({ nodes: [], edges: [] }, { direction: 'down', signal: controller.signal })).rejects.toThrow(/cancelled/i);
  });
  it('yields to the event loop and cancels an in-flight layout without mutating input', async () => {
    const graph: WorkflowCanvasGraph = { nodes: Array.from({ length: 1000 }, (_, index) => node(String(index))), edges: [] };
    const controller = new AbortController();
    const pending = create()(graph, { direction: 'down', signal: controller.signal });
    setTimeout(() => controller.abort(), 0);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(graph.nodes.every(item => item.position.x === 0 && item.position.y === 0)).toBe(true);
  });
});

it('keeps an already ordered two-layer graph stable in either direction', async () => {
  const graph: WorkflowCanvasGraph = { nodes: ['a', 'b', 'x', 'y'].map(id => node(id)), edges: [
    { id: 'ax', source: 'a', target: 'x' }, { id: 'by', source: 'b', target: 'y' },
  ] };
  const before = structuredClone(graph);
  expect(await positions(createWorkflowLayeredLayout(), graph, 'down')).toEqual(new Map([
    ['a', { x: 0, y: 0 }], ['b', { x: 96, y: 0 }], ['x', { x: 0, y: 86 }], ['y', { x: 96, y: 86 }],
  ]));
  expect(await positions(createWorkflowLayeredLayout(), graph, 'right')).toEqual(new Map([
    ['a', { x: 0, y: 0 }], ['b', { x: 0, y: 86 }], ['x', { x: 96, y: 0 }], ['y', { x: 96, y: 86 }],
  ]));
  expect(graph).toEqual(before);
});

it('refines adjacent-layer crossings by reordering a source layer without changing graph data', async () => {
  const graph: WorkflowCanvasGraph = {nodes:['a','b','c','x','y','z'].map(id=>node(id)),edges:[
    {id:'ax',source:'a',target:'x'},{id:'az',source:'a',target:'z'},
    {id:'by',source:'b',target:'y'},{id:'cx',source:'c',target:'x'},
  ]}; const before=structuredClone(graph);
  for(const direction of ['down','right'] as const){
    const result=await positions(createWorkflowLayeredLayout(),graph,direction);
    const axis=direction==='down'?'x':'y';
    expect(result.get('a')![axis]).toBeLessThan(result.get('c')![axis]);
    expect(result.get('c')![axis]).toBeLessThan(result.get('b')![axis]);
    expect(result.get('z')![axis]).toBeLessThan(result.get('x')![axis]);
    expect(result.get('x')![axis]).toBeLessThan(result.get('y')![axis]);
    expect(await positions(createWorkflowLayeredLayout(),graph,direction)).toEqual(result);
  }
  expect(graph).toEqual(before);
});

it('leaves pinned positions and explicit stages authoritative during crossing refinement', async () => {
  const graph:WorkflowCanvasGraph={nodes:['a','b','c','x','y','z'].map(id=>node(id, id==='b'?{position:{x:220,y:0}}:{})),edges:[
    {id:'ax',source:'a',target:'x'}, {id:'az',source:'a',target:'z'}, {id:'by',source:'b',target:'y'}, {id:'cx',source:'c',target:'x'},
  ]};
  const stage=(item:Readonly<WorkflowCanvasNode>)=>['a','b','c'].includes(item.id)?0:1;
  const result=await positions(createWorkflowLayeredLayout({stage,pinned:new Set(['b'])}),graph);
  expect(result.get('b')).toEqual({x:220,y:0});
  for(const id of ['x','y','z'])expect(result.get(id)!.y).toBeGreaterThan(result.get('a')!.y);
});

it('refines disconnected clusters independently without dropping parallel edges', async () => {
  const nodes=['a','b','c','x','y','z'].flatMap(id=>[node(`1${id}`),node(`2${id}`)]);
  const edges=['1','2'].flatMap(prefix=>[
    {id:`${prefix}ax`,source:`${prefix}a`,target:`${prefix}x`},{id:`${prefix}ax2`,source:`${prefix}a`,target:`${prefix}x`},
    {id:`${prefix}az`,source:`${prefix}a`,target:`${prefix}z`},{id:`${prefix}by`,source:`${prefix}b`,target:`${prefix}y`},{id:`${prefix}cx`,source:`${prefix}c`,target:`${prefix}x`},
    {id:`${prefix}hint`,source:`${prefix}a`,target:`${prefix}b`},
  ]);
  // The excluded hint joins each cluster without constraining its layers.
  const graph:WorkflowCanvasGraph={nodes,edges};const result=await positions(createWorkflowLayeredLayout({components:'cluster',edgeParticipates:edge=>!edge.id.endsWith('hint')}),graph);
  for(const prefix of ['1','2']){
    expect(result.get(`${prefix}a`)!.x).toBeLessThan(result.get(`${prefix}c`)!.x);
    expect(result.get(`${prefix}c`)!.x).toBeLessThan(result.get(`${prefix}b`)!.x);
  }
  expect(graph.edges).toHaveLength(12);
});

it('keeps the same node placement when a parallel edge is added to a staged cyclic graph', async () => {
  const graph: WorkflowCanvasGraph = { nodes: ['a', 'b', 'c', 'x', 'y', 'z'].map(id => node(id)), edges: [
    { id: 'ax', source: 'a', target: 'x' }, { id: 'az', source: 'a', target: 'z' },
    { id: 'by', source: 'b', target: 'y' }, { id: 'cx', source: 'c', target: 'x' },
    { id: 'xa', source: 'x', target: 'a' },
  ] };
  const stage = (item: Readonly<WorkflowCanvasNode>) => ['a', 'b', 'c'].includes(item.id) ? 0 : 1;
  for (const direction of ['down', 'right'] as const) {
    const layout = createWorkflowLayeredLayout({ stage }); const original = await positions(layout, graph, direction);
    const duplicated = { ...graph, edges: [...graph.edges, { id: 'ax2', source: 'a', target: 'x' }] };
    expect(await positions(layout, duplicated, direction)).toEqual(original);
    const axis = direction === 'down' ? 'y' : 'x';
    expect(original.get('a')![axis]).toBeLessThan(original.get('x')![axis]);
  }
});

it('treats repeated parallel edges as one layered placement constraint', async () => {
  const graph: WorkflowCanvasGraph = { nodes: ['a', 'b', 'c', 'x', 'y'].map(id => node(id)), edges: [
    { id: 'ax', source: 'a', target: 'x' }, { id: 'cx', source: 'c', target: 'x' }, { id: 'by', source: 'b', target: 'y' },
  ] };
  const duplicated = { ...graph, edges: [...graph.edges, { id: 'cx2', source: 'c', target: 'x' }] };
  const stage = (item: Readonly<WorkflowCanvasNode>) => ['a', 'b', 'c'].includes(item.id) ? 0 : 1;
  for (const direction of ['down', 'right'] as const) expect(await positions(createWorkflowLayeredLayout({ stage }), duplicated, direction)).toEqual(await positions(createWorkflowLayeredLayout({ stage }), graph, direction));
});

describe('target handle crossing order', () => {
  const target = () => node('target', { width: 100, handles: [
    { id: 'left', kind: 'target', side: 'top', position: { x: 10, y: 0 } },
    { id: 'right', kind: 'target', side: 'top', position: { x: 90, y: 0 } },
  ] });
  const graph = (a: string, b: string): WorkflowCanvasGraph => ({ nodes: [node('A'), node('B'), target()], edges: [
    { id: 'at', source: 'A', target: 'target', targetHandle: a }, { id: 'bt', source: 'B', target: 'target', targetHandle: b },
  ] });
  it('avoids a crossing between two target handles and is deterministic with repeated edges', async () => {
    const fixture = graph('right', 'left'); fixture.edges.push({ ...fixture.edges[0]!, id: 'parallel' });
    const adapter = createWorkflowLayeredLayout(); const result = await positions(adapter, fixture);
    expect(result.get('B')!.x).toBeLessThan(result.get('A')!.x); expect(await positions(adapter, fixture)).toEqual(result);
    const natural = await positions(adapter, graph('left', 'right')); expect(natural.get('A')!.x).toBeLessThan(natural.get('B')!.x);
  });
  it('keeps baseline order when a target handle has no measured coordinate and respects pinned positions', async () => {
    const incomplete = graph('right', 'missing'); const adapter = createWorkflowLayeredLayout();
    const result = await positions(adapter, incomplete); expect(result.get('A')!.x).toBeLessThan(result.get('B')!.x);
    const pinned = graph('right', 'left'); pinned.nodes[0]!.position = { x: 20, y: 30 };
    const fixed = await positions(createWorkflowLayeredLayout({ pinned: new Set(['A']) }), pinned); expect(fixed.get('A')).toEqual({ x: 20, y: 30 });
  });
});

it('keeps target port crossing order for rightward layout inside an expanded group', async () => {
  const group = node('group', { width: 450, height: 350, group: { expanded: true } });
  const fixture: WorkflowCanvasGraph = { nodes: [group, node('A', { parentId: 'group' }), node('B', { parentId: 'group' }), node('target', { parentId: 'group', height: 100, handles: [
    { id: 'top', kind: 'target', side: 'left', position: { x: 0, y: 10 } },
    { id: 'bottom', kind: 'target', side: 'left', position: { x: 0, y: 90 } },
  ] })], edges: [{ id: 'a', source: 'A', target: 'target', targetHandle: 'bottom' }, { id: 'b', source: 'B', target: 'target', targetHandle: 'top' }] };
  const adapter = createWorkflowLayeredLayout(); const result = await positions(adapter, fixture, 'right');
  expect(result.get('B')!.y).toBeLessThan(result.get('A')!.y); expect(await positions(adapter, fixture, 'right')).toEqual(result);
});

it('retains source handle ordering while refining fully measured target ports', async () => {
  const fixture: WorkflowCanvasGraph = { nodes: [node('source', { width: 100, handles: [
    { id: 'left', kind: 'source', side: 'bottom', position: { x: 10, y: 30 } },
    { id: 'right', kind: 'source', side: 'bottom', position: { x: 90, y: 30 } },
  ] }), node('B', { handles: [{ id: 'in', kind: 'target', side: 'top', position: { x: 20, y: 0 } }] }), node('C', { handles: [{ id: 'in', kind: 'target', side: 'top', position: { x: 20, y: 0 } }] })], edges: [
    { id: 'b', source: 'source', sourceHandle: 'right', target: 'B', targetHandle: 'in' },
    { id: 'c', source: 'source', sourceHandle: 'left', target: 'C', targetHandle: 'in' },
  ] };
  const result = await positions(createWorkflowLayeredLayout(), fixture); expect(result.get('C')!.x).toBeLessThan(result.get('B')!.x);
});

describe.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout]] as const)('%s overlay edges', (_name, create) => {
  it('does not use layout:false edges to infer staged ranks or crossing order', async () => {
    const graph: WorkflowCanvasGraph = { nodes: [node('a'), node('b'), node('c'), node('d')], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd' }] };
    const overlay: WorkflowCanvasEdge = { id: 'overlay', source: 'b', target: 'c', layout: false };
    const adapter = create({ components: 'together', pinned: new Set(['a']), stage: item => item.id === 'a' ? 0 : undefined });
    const without = await adapter(graph, context());
    expect(await adapter({ ...graph, edges: [...graph.edges, overlay] }, context())).toEqual(without);
    expect(await adapter({ ...graph, edges: [...graph.edges, { ...overlay, layout: true }] }, context())).not.toEqual(without);
  });
  it('uses overlay edges to connect components without treating them as placement constraints', async () => {
    const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => node(id));
    const edges: WorkflowCanvasEdge[] = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ac', source: 'a', target: 'c' }, { id: 'de', source: 'd', target: 'e' }, { id: 'df', source: 'd', target: 'f' }, { id: 'overlay', source: 'b', target: 'd', layout: false }];
    const adapter = create({ components: 'cluster', stage: item => ['a', 'd'].includes(item.id) ? 0 : 1 });
    const reference = create({ components: 'cluster', stage: item => ['a', 'd'].includes(item.id) ? 0 : 1, edgeParticipates: edge => edge.id !== 'overlay' });
    expect(await adapter({ nodes, edges }, context())).toEqual(await reference({ nodes, edges: edges.map(edge => ({ ...edge, layout: undefined })) }, context()));
    expect(await adapter({ nodes, edges }, context())).not.toEqual(await adapter({ nodes, edges: edges.slice(0, 4) }, context()));
  });
});

describe.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout]] as const)('%s hidden layout', (_name, create) => {
  it.each(['together', 'cluster'] as const)('excludes hidden nodes, descendants and their edges in %s mode', async components => {
    const visible = [node('a'), node('b')];
    const hiddenGroup = node('h', { hidden: true, group: { expanded: true } });
    const child = node('child', { parentId: 'h' });
    const adapter = create({ components });
    const before = await adapter({ nodes: visible, edges: [] }, context());
    const nodes = [child, visible[0]!, hiddenGroup, visible[1]!];
    const result = await adapter({ nodes, edges: [{ id: 'hidden-edge', source: 'child', target: 'b' }] }, context());
    expect(result).toEqual(before); expect(result.some(item => item.id === 'h' || item.id === 'child')).toBe(false);
  });
  it.each(['together', 'cluster'] as const)('does not let an edge from a collapsed descendant affect visible nodes in %s mode', async components => {
    const nodes = [node('g', { group: { expanded: false } }), node('child', { parentId: 'g' }), node('b')];
    const adapter = create({ components });
    const before = await adapter({ nodes, edges: [] }, context());
    expect(await adapter({ nodes, edges: [{ id: 'hidden-edge', source: 'child', target: 'b' }] }, context())).toEqual(before);
  });
});


describe.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout]] as const)('%s overlay participation callback', (_name, create) => {
  it('calls the host for overlay edges without letting it place nodes', async () => {
    const callback = vi.fn(() => true); const nodes = [node('a'), node('b')]; const edge: WorkflowCanvasEdge = { id: 'overlay', source: 'a', target: 'b', layout: false };
    const adapter = create({ edgeParticipates: callback });
    const absent = await adapter({ nodes, edges: [] }, context());
    expect(await adapter({ nodes, edges: [edge] }, context())).toEqual(absent);
    expect(callback).toHaveBeenCalledTimes(1); expect(callback).toHaveBeenCalledWith(edge);
  });
  it('propagates host callback failures for overlay edges', async () => {
    const error = new Error('host participation failure'); const callback = vi.fn(() => { throw error; });
    await expect(create({ edgeParticipates: callback })({ nodes: [node('a'), node('b')], edges: [{ id: 'overlay', source: 'a', target: 'b', layout: false }] }, context())).rejects.toBe(error);
    expect(callback).toHaveBeenCalledTimes(1);
  });
});

it('offers fit-content to a controlled host, which can defer and record acceptance for undo/redo',async()=>{
 const graph: WorkflowCanvasGraph={nodes:[node('g',{width:1000,height:800,group:{expanded:true}}),node('a',{parentId:'g',width:40,height:40})],edges:[]};const state=createGraphState(graph,{controlled:{nodes:true}});const history=createWorkflowHistory(state);let proposal:WorkflowCanvasGraph|undefined;
 const controller=createWorkflowLayoutController({state,adapters:{fit:createWorkflowLayeredLayout({frameGrowth:{headers:new Map([['g',{width:100,height:30}]]),mode:'fit-content'}})},request(plan){proposal=plan.after;return 'defer';}});
 try {expect(await controller.run('fit')).toBe('proposed');expect(state.getNode('g')!.width).toBe(1000);expect(proposal!.nodes.find(item=>item.id==='g')!.width).toBe(132);history.begin();state.sync(proposal!);expect(history.commit()).toBe(true);expect(history.undo(()=> 'accept')).toBe('committed');expect(state.getNode('g')!.width).toBe(1000);expect(history.redo(()=> 'accept')).toBe('committed');expect(state.getNode('g')!.width).toBe(132);} finally {controller.dispose();history.dispose();state.destroy();}
});
it('rejects an invalid frame growth mode',()=>{expect(()=>createWorkflowLayeredLayout({frameGrowth:{headers:new Map(),mode:'other' as never}})).toThrow(/frame growth mode/i);});

it('preserves frame-growth edge getter order and resulting layout', async () => {
  const reads: string[] = [];
  const edge = { id: 'e', get source() { reads.push('source'); return 'a'; }, get target() { reads.push('target'); return 'b'; }, sourcePort: 'left' as const, targetPort: 'left' as const };
  const graph: WorkflowCanvasGraph = { nodes: [node('g', { group: { expanded: true } }), node('a', { parentId: 'g' }), node('b', { parentId: 'g' })], edges: [edge] };
  const result = await createWorkflowLayeredLayout({ frameGrowth: { headers: new Map([['g', { width: 100, height: 30 }]]) } })(graph, context());
  expect(reads).toEqual(Array.from({ length: 8 }, () => ['source', 'target']).flat());
  expect(result).toEqual([{ id: 'g', position: { x: 0, y: 0 }, width: 132, height: 190 }, { id: 'a', position: { x: 46, y: 58 } }, { id: 'b', position: { x: 46, y: 144 } }]);
});

it('places an inferred stage between large consecutive explicit stages', async () => {
  const base = 2 ** 53;
  const graph: WorkflowCanvasGraph = { nodes: [node('a'), node('b'), node('c')], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
  const stage = (item: Readonly<WorkflowCanvasNode>) => item.id === 'a' ? base : item.id === 'c' ? base + 2 : undefined;
  const result = await positions(createWorkflowLayeredLayout({ stage }), graph);
  expect(result.get('a')!.y).toBeLessThan(result.get('b')!.y);
  expect(result.get('b')!.y).toBeLessThan(result.get('c')!.y);
});

it('keeps pinned children fixed while fitting movable siblings below the header within extents', async () => {
  const extent = [[0, 0], [150, 200]] as const;
  const graph: WorkflowCanvasGraph = { nodes: [
    node('group', { width: 320, height: 240, group: { expanded: true } }),
    node('fixed', { parentId: 'group', position: { x: 16, y: 70 }, width: 100, height: 50, extent }),
    node('free', { parentId: 'group', position: { x: 30, y: 130 }, width: 100, height: 50, extent }),
  ], edges: [] };
  const result = await createWorkflowLayeredLayout({ pinned: new Set(['fixed']), headerBottom: new Map([['group', 50]]) })(graph, context());
  const fixed = result.find(item => item.id === 'fixed')!; const free = result.find(item => item.id === 'free')!;
  expect(fixed.position).toEqual({ x: 16, y: 70 });
  expect(free.position.x).toBeGreaterThanOrEqual(0); expect(free.position.x + 100).toBeLessThanOrEqual(150);
  expect(free.position.y).toBeGreaterThanOrEqual(50); expect(free.position.y + 50).toBeLessThanOrEqual(200);
  expect(free.position.y >= fixed.position.y + 50 || fixed.position.y >= free.position.y + 50 || free.position.x >= fixed.position.x + 100 || fixed.position.x >= free.position.x + 100).toBe(true);
});

it.each([['down', 'together'], ['right', 'cluster']] as const)('retains pinned positions and nonzero origins inside constrained groups (%s, %s)', async (direction, components) => {
  const extent = [[0, 0], [150, 200]] as const;
  const graph: WorkflowCanvasGraph = { nodes: [
    node('group', { width: 320, height: 240, group: { expanded: true } }),
    node('fixed', { parentId: 'group', position: { x: 66, y: 95 }, origin: [.5, .5], width: 100, height: 50, extent }),
    node('free', { parentId: 'group', origin: [.5, .5], width: 100, height: 50, extent }),
  ], edges: [] };
  const result = await createWorkflowLayeredLayout({ pinned: new Set(['fixed']), headerBottom: new Map([['group', 50]]), components })(graph, context(direction));
  const fixed = result.find(item => item.id === 'fixed')!; const free = result.find(item => item.id === 'free')!;
  expect(fixed.position).toEqual({ x: 66, y: 95 });
  const x = free.position.x - 50, y = free.position.y - 25;
  expect(x).toBeGreaterThanOrEqual(0); expect(x + 100).toBeLessThanOrEqual(150);
  expect(y).toBeGreaterThanOrEqual(66); expect(y + 50).toBeLessThanOrEqual(200);
  expect(y >= 120 || y + 50 <= 70 || x >= 116 || x + 100 <= 16).toBe(true);
});

it('preserves a pinned child and retains the existing placement if its constraints are impossible', async () => {
  const extent = [[0, 0], [150, 200]] as const;
  const graph: WorkflowCanvasGraph = { nodes: [
    node('group', { width: 320, height: 240, group: { expanded: true } }),
    node('fixed', { parentId: 'group', position: { x: 16, y: 10 }, width: 100, height: 50, extent }),
    node('free', { parentId: 'group', width: 100, height: 50, extent }),
  ], edges: [] };
  const options = { pinned: new Set(['fixed']) };
  const baseline = await createWorkflowLayeredLayout(options)(graph, context());
  const constrained = await createWorkflowLayeredLayout({ ...options, headerBottom: new Map([['group', 50]]) })(graph, context());
  expect(constrained.find(item => item.id === 'fixed')!.position).toEqual({ x: 16, y: 10 });
  expect(constrained).toEqual(baseline);
});
