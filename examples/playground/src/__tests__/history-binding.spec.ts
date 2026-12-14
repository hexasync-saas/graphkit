import { describe, expect, it } from 'vitest';
import { copyWorkflowSelection, cutWorkflowSelection, pasteWorkflowSelection, createGraphState, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '@beehexa/graphkit';
import { bindWorkflowHistory } from '../../demo/history-binding.js';

function setup(controlled = false) {
  const graphState = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { controlled: { nodes: controlled } });
  const listeners = new Map<string, (event: any) => void>();
  const canvas = { graphState, on: (kind: string, listener: (event: any) => void) => { listeners.set(kind, listener); return () => { listeners.delete(kind); }; } } as unknown as WorkflowCanvas;
  const binding = bindWorkflowHistory(canvas);
  return { graphState, binding, emit: (kind: string, event: unknown) => listeners.get(kind)?.(event), listeners };
}

describe('canvas history binding', () => {
  it('commits one history entry per move, resize and edge gesture', () => {
    const { graphState, binding, emit } = setup();
    emit('move', { type: 'start' }); graphState.updateNode('a', { position: { x: 5, y: 0 } }); graphState.updateNode('a', { position: { x: 10, y: 0 } }); emit('move', { type: 'end' });
    emit('resize', { type: 'resizeStart' }); graphState.updateNode('a', { width: 100 }); emit('resize', { type: 'resizeEnd', outcome: 'committed' });
    emit('edgeGeometry', { type: 'start' }); graphState.addEdge({ id: 'self', source: 'a', target: 'a', controlPoints: [{ x: 1, y: 2 }] }); emit('edgeGeometry', { type: 'end', outcome: 'committed' });
    expect(binding.undo(() => 'accept')).toBe('committed'); expect(graphState.getSnapshot().edges).toHaveLength(0);
    expect(binding.undo(() => 'accept')).toBe('committed'); expect(graphState.getNode('a')?.width).toBeUndefined();
    expect(binding.undo(() => 'accept')).toBe('committed'); expect(graphState.getNode('a')?.position).toEqual({ x: 0, y: 0 });
    expect(binding.undo(() => 'accept')).toBe('empty');
  });
  it('handles controlled rejection and defer without claiming changes, then accepts a host transaction', () => {
    const { graphState, binding, emit } = setup(true);
    emit('move', { type: 'start' }); graphState.updateNode('a', { position: { x: 4, y: 0 } }); emit('move', { type: 'cancel' });
    expect(binding.undo(() => 'accept')).toBe('empty');
    binding.edit(() => graphState.sync({ ...graphState.getSnapshot(), nodes: [{ id: 'a', label: 'A', position: { x: 4, y: 0 } }] }));
    expect(binding.undo(() => 'reject')).toBe('cancelled'); expect(binding.undo(() => 'defer')).toBe('proposed');
    expect(graphState.getNode('a')?.position.x).toBe(4); expect(binding.undo(() => 'accept')).toBe('committed');
  });
  it('invalidates interrupted gesture and releases listeners on disposal', () => {
    const { graphState, binding, emit, listeners } = setup();
    binding.edit(() => graphState.updateNode('a', { label: 'Edited' })); emit('move', { type: 'start' });
    graphState.sync({ nodes: [{ id: 'a', label: 'External', position: { x: 0, y: 0 } }], edges: [] }); emit('move', { type: 'cancel' });
    expect(binding.undo(() => 'accept')).toBe('empty'); expect(graphState.getNode('a')?.label).toBe('External');
    binding.dispose(); expect(listeners.size).toBe(0);
  });
});


describe('clipboard and history', () => {
  it('undoes and redoes cut and paste as separate atomic edits', async () => {
    const { graphState, binding } = setup(true); let text = '';
    const clipboard = { async writeText(value: string) { text = value; }, async readText() { return text; } };
    await copyWorkflowSelection(graphState, clipboard, { nodeIds: ['a'] });
    expect(await binding.editAsync(request => cutWorkflowSelection(graphState, clipboard, { nodeIds: ['a'], confirmDelete: () => true, request }), () => 'accept')).toBe('committed');
    expect(graphState.getNode('a')).toBeUndefined(); expect(binding.undo(() => 'accept')).toBe('committed'); expect(graphState.getNode('a')).toBeDefined();
    expect(await binding.editAsync(request => pasteWorkflowSelection(graphState, clipboard, { request }), () => 'accept')).toBe('committed');
    expect(graphState.getSnapshot().nodes).toHaveLength(2); binding.undo(() => 'accept'); expect(graphState.getSnapshot().nodes).toHaveLength(1);
    binding.redo(() => 'accept'); expect(graphState.getSnapshot().nodes).toHaveLength(2);
  });
  it('does not record denied, deferred, unconfirmed or failed clipboard operations', async () => {
    const { graphState, binding } = setup(); let text = '';
    const clipboard = { async writeText(value: string) { text = value; }, async readText() { return text; } };
    await copyWorkflowSelection(graphState, clipboard, { nodeIds: ['a'] });
    expect(await binding.editAsync(request => cutWorkflowSelection(graphState, clipboard, { nodeIds: ['a'], confirmDelete: () => false, request }), () => 'accept')).toBe('cancelled');
    expect(await binding.editAsync(request => pasteWorkflowSelection(graphState, clipboard, { request }), () => 'reject')).toBe('cancelled');
    expect(await binding.editAsync(request => pasteWorkflowSelection(graphState, clipboard, { request }), () => 'defer')).toBe('proposed');
    await expect(binding.editAsync(request => cutWorkflowSelection(graphState, { writeText: async () => { throw new Error('clipboard failed'); } }, { nodeIds: ['a'], confirmDelete: () => true, request }), () => 'accept')).rejects.toThrow('clipboard failed');
    expect(graphState.getSnapshot().nodes).toHaveLength(1); expect(binding.history.getStatus().canUndo).toBe(false);
  });
  it('rejects paste when host sync arrives before clipboard read resolves', async () => {
    const { graphState, binding } = setup(); let text = '';
    await copyWorkflowSelection(graphState, { writeText: async value => { text = value; } }, { nodeIds: ['a'] });
    let resolve!: (value: string) => void; const read = new Promise<string>(done => { resolve = done; });
    const pending = binding.editAsync(request => pasteWorkflowSelection(graphState, { readText: () => read }, { request }), () => 'accept');
    graphState.sync({ nodes: [{ id: 'a', label: 'External', position: { x: 0, y: 0 } }], edges: [] }); resolve(text);
    await expect(pending).rejects.toThrow('Graph changed while clipboard operation was pending');
    expect(graphState.getSnapshot().nodes).toHaveLength(1); expect(graphState.getNode('a')?.label).toBe('External'); expect(binding.history.getStatus().canUndo).toBe(false);
  });
  it('rejects cut when host sync arrives while clipboard write is pending', async () => {
    const { graphState, binding } = setup(); let resolve!: () => void; const write = new Promise<void>(done => { resolve = done; });
    const pending = binding.editAsync(request => cutWorkflowSelection(graphState, { writeText: () => write }, { nodeIds: ['a'], confirmDelete: () => true, request }), () => 'accept');
    graphState.sync({ nodes: [{ id: 'a', label: 'External', position: { x: 0, y: 0 } }], edges: [] }); resolve();
    await expect(pending).rejects.toThrow(/Graph changed/); expect(graphState.getNode('a')?.label).toBe('External'); expect(binding.history.getStatus().canUndo).toBe(false);
  });
  it('keeps external updates made by a reentrant host decision', async () => {
    const { graphState, binding } = setup(); let text = '';
    await copyWorkflowSelection(graphState, { writeText: async value => { text = value; } }, { nodeIds: ['a'] });
    await expect(binding.editAsync(request => pasteWorkflowSelection(graphState, { readText: async () => text }, { request }), () => { graphState.updateNode('a', { label: 'External' }); return 'accept'; })).rejects.toThrow('Graph changed during clipboard decision');
    expect(graphState.getSnapshot().nodes).toHaveLength(1); expect(graphState.getNode('a')?.label).toBe('External');
  });
});

describe('selected edges in history', () => {
  it('cuts only the selected edge and restores it with undo and redo', async () => {
    const { graphState, binding } = setup(true);
    graphState.sync({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 30, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b', selected: true }] });
    let text = ''; const clipboard = { async writeText(value: string) { text = value; }, async readText() { return text; } };
    expect(await binding.editAsync(request => cutWorkflowSelection(graphState, clipboard, { nodeIds: [], edgeIds: ['ab'], confirmDelete: () => true, request }), () => 'accept')).toBe('committed');
    expect(graphState.getSnapshot().nodes).toHaveLength(2); expect(graphState.getEdge('ab')).toBeUndefined();
    expect(binding.undo(() => 'accept')).toBe('committed'); expect(graphState.getEdge('ab')).toMatchObject({ source: 'a', target: 'b' });
    expect(binding.redo(() => 'accept')).toBe('committed'); expect(graphState.getEdge('ab')).toBeUndefined();
    expect(await binding.editAsync(request => pasteWorkflowSelection(graphState, clipboard, { request }), () => 'accept')).toBe('committed');
    expect(graphState.getEdge('ab-copy')).toMatchObject({ source: 'a', target: 'b' });
    binding.undo(() => 'accept'); expect(graphState.getEdge('ab-copy')).toBeUndefined(); binding.redo(() => 'accept'); expect(graphState.getEdge('ab-copy')).toBeDefined();
  });
  it('cuts and restores a mixed node and independently selected edge atomically', async () => {
    const { graphState, binding } = setup();
    graphState.sync({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 30, y: 0 } }, { id: 'c', label: 'C', position: { x: 60, y: 0 } }], edges: [{ id: 'bc', source: 'b', target: 'c' }] });
    let text = ''; const clipboard = { async writeText(value: string) { text = value; }, async readText() { return text; } };
    expect(await binding.editAsync(request => cutWorkflowSelection(graphState, clipboard, { nodeIds: ['a'], edgeIds: ['bc'], confirmDelete: () => true, request }), () => 'accept')).toBe('committed');
    expect(graphState.getNode('a')).toBeUndefined(); expect(graphState.getEdge('bc')).toBeUndefined(); binding.undo(() => 'accept');
    expect(graphState.getNode('a')).toBeDefined(); expect(graphState.getEdge('bc')).toBeDefined(); binding.redo(() => 'accept');
    expect(graphState.getNode('a')).toBeUndefined(); expect(graphState.getEdge('bc')).toBeUndefined();
    expect(await binding.editAsync(request => pasteWorkflowSelection(graphState, clipboard, { request }), () => 'accept')).toBe('committed');
    expect(graphState.getNode('a-copy')).toBeDefined(); expect(graphState.getEdge('bc-copy')).toMatchObject({ source: 'b', target: 'c' });
  });
});

describe('editor actions and history', () => {
  it('undoes and redoes reparent, group collapse, alignment, connection and external insertion', async () => {
    const { applyPathEdit, createWorkflowGroup, reparentWorkflowNodes } = await import('@beehexa/graphkit');
    const { graphState, binding } = setup();
    graphState.sync({ nodes: [
      { id: 'a', label: 'A', position: { x: 20, y: 20 }, width: 40, height: 40 },
      { id: 'b', label: 'B', position: { x: 100, y: 30 }, width: 40, height: 40 },
    ], edges: [] });
    const apply = (after: ReturnType<typeof graphState.getSnapshot>) => binding.edit(() => applyPathEdit(graphState, { before: graphState.getSnapshot(), after }, () => 'accept'));
    let graph = graphState.getSnapshot();
    apply({ ...graph, nodes: createWorkflowGroup(graph.nodes, { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 200, height: 100, group: { expanded: true } }, ['a']) });
    graph = graphState.getSnapshot(); apply({ ...graph, nodes: reparentWorkflowNodes(graph.nodes, ['b'], 'g') });
    graph = graphState.getSnapshot(); apply({ ...graph, nodes: graph.nodes.map(node => node.id === 'g' ? { ...node, group: { expanded: false } } : node) });
    graph = graphState.getSnapshot(); apply({ ...graph, nodes: graph.nodes.map(node => node.id === 'b' ? { ...node, position: { ...node.position, x: 20 } } : node) });
    graph = graphState.getSnapshot(); apply({ ...graph, edges: [...graph.edges, { id: 'ab', source: 'a', target: 'b' }] });
    graph = graphState.getSnapshot(); apply({ ...graph, nodes: [...graph.nodes, { id: 'external', label: 'External', position: { x: 250, y: 100 } }] });
    for (let i = 0; i < 6; i++) expect(binding.undo(() => 'accept')).toBe('committed');
    expect(graphState.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'b']); expect(graphState.getSnapshot().edges).toEqual([]);
    for (let i = 0; i < 6; i++) expect(binding.redo(() => 'accept')).toBe('committed');
    expect(graphState.getNode('b')?.parentId).toBe('g'); expect(graphState.getNode('g')?.group?.expanded).toBe(false);
    expect(graphState.getNode('external')).toBeDefined(); expect(graphState.getEdge('ab')).toBeDefined();
  });
  it('records delete only after confirmation and accepted atomic host decision', async () => {
    const { applyPathEdit, createGraphState } = await import('@beehexa/graphkit');
    const { graphState, binding } = setup(true);
    const remove = (confirm: boolean, decision: 'accept' | 'reject' | 'defer') => binding.editAsync(async request => {
      const before = graphState.getSnapshot(); const temporary = createGraphState(before, { onBeforeDelete: () => confirm });
      try { if ((await temporary.deleteElements({ nodes: ['a'] })).status !== 'committed') return 'cancelled'; return applyPathEdit(graphState, { before, after: temporary.getSnapshot() }, request); }
      finally { temporary.destroy(); }
    }, () => decision);
    expect(await remove(false, 'accept')).toBe('cancelled'); expect(await remove(true, 'reject')).toBe('cancelled'); expect(await remove(true, 'defer')).toBe('proposed');
    expect(graphState.getNode('a')).toBeDefined(); expect(binding.history.getStatus().canUndo).toBe(false);
    expect(await remove(true, 'accept')).toBe('committed'); expect(graphState.getNode('a')).toBeUndefined();
    expect(binding.undo(() => 'accept')).toBe('committed'); expect(graphState.getNode('a')).toBeDefined();
  });
});

it.each([{nodes:false,edges:true},{nodes:true,edges:false}])('records safe partial cut history with mixed ownership %o',async controlled=>{
  const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:10,y:0}},{id:'c',label:'C',position:{x:20,y:0}}];
  const edges:WorkflowCanvasEdge[]=[{id:'ab',source:'a',target:'b'}];const graphState=createGraphState({nodes,edges},{controlled});
  const canvas={graphState,on:()=>()=>{}} as unknown as WorkflowCanvas;const binding=bindWorkflowHistory(canvas);
  const outcome=await binding.editAsync(request=>cutWorkflowSelection(graphState,{writeText:async()=>{}},{nodeIds:['a','c'],commitMode:'controlled',confirmDelete:()=>true,request}),()=> 'accept');
  expect(outcome).toBe('partial');expect(graphState.getNode('a')!==undefined||graphState.getEdge('ab')===undefined).toBe(true);
  expect(binding.undo(()=> 'accept')).toBe('committed');expect(graphState.getSnapshot()).toEqual({nodes,edges});binding.dispose();graphState.destroy();
});

it('records a data edit once and preserves history for an unchanged edit', () => {
  const { graphState, binding } = setup();
  try {
    binding.edit(() => graphState.updateNode('a', { data: { message: 'New message' } }));
    binding.edit(() => graphState.updateNode('a', { data: { message: 'New message' } }));
    expect(binding.undo(() => 'accept')).toBe('committed');
    expect(graphState.getNode('a')?.data).toBeUndefined();
    expect(binding.undo(() => 'accept')).toBe('empty');
    expect(binding.redo(() => 'accept')).toBe('committed');
    expect(graphState.getNode('a')?.data).toEqual({ message: 'New message' });
  } finally { binding.dispose(); graphState.destroy(); }
});
