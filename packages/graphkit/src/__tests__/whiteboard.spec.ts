import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import { createWorkflowHistory } from '../history.js';
import { serializeWorkflowGraph, deserializeWorkflowGraph } from '../graph-serialization.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

function setup(decision: 'accept' | 'reject' | 'defer' = 'accept') {
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 10, height: 10 },
    { id: 'hidden', label: 'Hidden', position: { x: 0, y: 0 }, width: 10, height: 10, selected: true, hidden: true },
  ], edges: [] });
  const session = createWorkflowWhiteboard({ state, createId: () => 'shape', request: () => decision, confirmErase: () => true, bounds: n => n.hidden ? null : { ...n.position, width: n.width ?? 0, height: n.height ?? 0 } });
  return { state, session };
}
async function gesture(session: ReturnType<typeof createWorkflowWhiteboard>, tool: 'rectangle' | 'lasso' | 'erase' | 'freehand', points: { x: number; y: number }[]) {
  session.setTool(tool); session.begin(points[0]!); for (const p of points.slice(1)) session.move(p); return session.end();
}
describe('whiteboard graph adapter', () => {
  it('persists localized annotation labels through undo, redo and serialization', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] }); const history = createWorkflowHistory(state);
    const session = createWorkflowWhiteboard({ state, createId: () => 'shape', annotationLabel: kind => kind === 'rectangle' ? 'Hình chữ nhật' : 'Nét vẽ', request: () => 'accept', confirmErase: () => true, bounds: () => null, transact: operation => { history.begin(); try { const result = operation(); history.commit(); return result; } catch (error) { history.cancel(); throw error; } } });
    try {
      expect(await gesture(session, 'rectangle', [{ x: 0, y: 0 }, { x: 10, y: 10 }])).toBe('committed');
      expect(state.getNode('shape')?.label).toBe('Hình chữ nhật');
      expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('shape')).toBeUndefined();
      expect(history.redo(() => 'accept')).toBe('committed');
      const document = serializeWorkflowGraph(state.getSnapshot(), { x: 0, y: 0, zoom: 1 });
      expect(deserializeWorkflowGraph<WorkflowCanvasNode, WorkflowCanvasEdge>(document).graph.nodes[0]?.label).toBe('Hình chữ nhật');
    } finally { session.dispose(); history.dispose(); state.destroy(); }
  });
  it('rejects an invalid host annotation label without modifying the graph', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] });
    const session = createWorkflowWhiteboard({ state, createId: () => 'shape', annotationLabel: () => ' ', request: () => 'accept', confirmErase: () => true, bounds: () => null });
    try { await expect(gesture(session, 'freehand', [{ x: 0, y: 0 }])).rejects.toThrow(/label/i); expect(state.getSnapshot().nodes).toHaveLength(0); }
    finally { session.dispose(); state.destroy(); }
  });
  it('rejects a transaction that reports a commit without executing it', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] });
    const session = createWorkflowWhiteboard({ state, createId: () => 'shape', request: () => 'accept', confirmErase: () => true, bounds: () => null, transact: () => 'committed' });
    try { await expect(gesture(session, 'rectangle', [{ x: 0, y: 0 }, { x: 10, y: 10 }])).rejects.toThrow(/transaction/i); expect(state.getSnapshot().nodes).toHaveLength(0); }
    finally { session.dispose(); state.destroy(); }
  });
  it('reports a repeated operation even if the host swallows the second error', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] });
    const session = createWorkflowWhiteboard({ state, createId: () => 'shape', request: () => 'accept', confirmErase: () => true, bounds: () => null, transact: operation => { const result = operation(); try { operation(); } catch { /* host error */ } return result; } });
    try { await expect(gesture(session, 'rectangle', [{ x: 0, y: 0 }, { x: 10, y: 10 }])).rejects.toThrow(/transaction/i); expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['shape']); }
    finally { session.dispose(); state.destroy(); }
  });
  it('retains the actual request failure when a host transaction suppresses it', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] }); const failure = new Error('host decision failed');
    const session = createWorkflowWhiteboard({ state, createId: () => 'shape', request: () => { throw failure; }, confirmErase: () => true, bounds: () => null, transact: operation => { try { return operation(); } catch { return 'committed'; } } });
    try { await expect(gesture(session, 'rectangle', [{ x: 0, y: 0 }, { x: 10, y: 10 }])).rejects.toBe(failure); expect(state.getSnapshot().nodes).toHaveLength(0); }
    finally { session.dispose(); state.destroy(); }
  });
  it('does not claim the planned commit when a subscriber replaces the graph reentrantly', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] });
    const stop = state.subscribeChanges(() => { if (state.getNode('shape')) state.sync({ nodes: [{ id: 'external', label: 'External', position: { x: 0, y: 0 } }], edges: [] }); });
    const session = createWorkflowWhiteboard({ state, createId: () => 'shape', request: () => 'accept', confirmErase: () => true, bounds: () => null });
    try { await expect(gesture(session, 'rectangle', [{ x: 0, y: 0 }, { x: 10, y: 10 }])).rejects.toThrow(/graph changed/i); expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['external']); }
    finally { stop(); session.dispose(); state.destroy(); }
  });
  it('creates a serializable annotation and honors host decisions', async () => {
    for (const decision of ['accept', 'reject', 'defer'] as const) {
      const { state, session } = setup(decision);
      expect(await gesture(session, 'rectangle', [{ x: 20, y: 10 }, { x: -5, y: -3 }])).toBe(decision === 'accept' ? 'committed' : decision === 'reject' ? 'cancelled' : 'proposed');
      const node = state.getSnapshot().nodes.find(n => n.id === 'shape');
      if (decision === 'accept') expect(node).toMatchObject({ type: 'whiteboard-rectangle', position: { x: -5, y: -3 }, width: 25, height: 13, data: { whiteboard: { kind: 'rectangle', points: [] } } });
      else expect(node).toBeUndefined();
      session.dispose(); state.destroy();
    }
  });
  it('anchors drawn annotations at their top-left so a centred node origin cannot shift them', async () => {
    const { state, session } = setup();
    expect(await gesture(session, 'rectangle', [{ x: 100, y: 100 }, { x: 200, y: 200 }])).toBe('committed');
    const node = state.getNode('shape')!;
    const [ox, oy] = node.origin ?? [0.5, 0.5];
    expect({ x: node.position.x - ox * node.width!, y: node.position.y - oy * node.height!, width: node.width, height: node.height }).toEqual({ x: 100, y: 100, width: 100, height: 100 });
    session.dispose(); state.destroy();
  });
  it('keeps a single-point annotation hit-testable without moving its point', async () => {
    const { state, session } = setup();
    expect(await gesture(session, 'freehand', [{ x: 12, y: 15 }])).toBe('committed');
    expect(state.getSnapshot().nodes.find(n => n.id === 'shape')).toMatchObject({ position: { x: 12, y: 15 }, width: 1, height: 1, data: { whiteboard: { points: [{ x: 0, y: 0 }], originalWidth: 1, originalHeight: 1 } } });
    session.dispose(); state.destroy();
  });
  it('selects only visible lasso hits and clears hidden selection without deleting data', async () => {
    const { state, session } = setup();
    expect(await gesture(session, 'lasso', [{ x: -1, y: -1 }, { x: 11, y: -1 }, { x: 11, y: 11 }, { x: -1, y: 11 }])).toBe('committed');
    expect(state.getSnapshot().nodes.map(n => n.selected)).toEqual([true, false]); session.dispose(); state.destroy();
  });
  it('does not ask the host to measure hidden nodes', async () => {
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[{id:'hidden',label:'hidden',position:{x:0,y:0},hidden:true}],edges:[]});
    const session=createWorkflowWhiteboard({state,createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,bounds:node=>{if(node.hidden) throw new Error('hidden has no bounds');return null}});
    expect(await gesture(session,'lasso',[{x:0,y:0},{x:10,y:0},{x:10,y:10}])).toBe('cancelled'); session.dispose(); state.destroy();
  });
  it('clears previously selected edges when replacing a lasso selection', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({nodes:[{id:'a',label:'A',position:{x:0,y:0},width:10,height:10},{id:'b',label:'B',position:{x:50,y:0},width:10,height:10}],edges:[{id:'edge',source:'a',target:'b',selected:true}]});
    const session = createWorkflowWhiteboard({state,createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,bounds:n=>({...n.position,width:n.width!,height:n.height!})});
    expect(await gesture(session,'lasso',[{x:-1,y:-1},{x:11,y:-1},{x:11,y:11},{x:-1,y:11}])).toBe('committed');
    expect(state.getSnapshot().edges[0]?.selected).toBe(false); expect(state.getSnapshot().nodes.map(n=>!!n.selected)).toEqual([true,false]); session.dispose(); state.destroy();
  });
  it('preserves previous selections when the lasso is additive', async () => {
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[{id:'a',label:'A',position:{x:0,y:0},width:10,height:10},{id:'b',label:'B',position:{x:50,y:0},width:10,height:10,selected:true,hidden:true}],edges:[{id:'e',source:'a',target:'b',selected:true}]});
    const session=createWorkflowWhiteboard({state,createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,bounds:n=>n.hidden?null:{...n.position,width:n.width!,height:n.height!}});
    session.setTool('lasso'); session.begin({x:-1,y:-1},{additive:true}); session.move({x:11,y:-1}); session.move({x:11,y:11}); session.move({x:-1,y:11});
    expect(await session.end()).toBe('committed'); expect(state.getSnapshot().nodes.map(n=>!!n.selected)).toEqual([true,true]); expect(state.getEdge('e')?.selected).toBe(true); session.dispose(); state.destroy();
  });
  it('does not commit when the host cancels during the decision callback', async () => {
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[],edges:[]});
    const session=createWorkflowWhiteboard({state,createId:()=> 'x',request:()=>{session.cancel();return 'accept'},confirmErase:()=>true,bounds:()=>null});
    expect(await gesture(session,'rectangle',[{x:0,y:0},{x:10,y:10}])).toBe('cancelled'); expect(state.getSnapshot().nodes).toEqual([]); session.dispose(); state.destroy();
  });
  it('aborts a pending confirmation and does not erase a later graph', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 10, height: 10 }], edges: [] });
    let resolve!: (value: boolean) => void;
    const session = createWorkflowWhiteboard({ state, createId: () => 'new', request: () => 'accept', confirmErase: () => new Promise<boolean>(r => { resolve = r; }), canErase: () => true, bounds: n => ({ ...n.position, width: n.width!, height: n.height! }) });
    session.setTool('erase'); session.begin({ x: 2, y: 2 }); const pending = session.end(); session.cancel(); resolve(true);
    expect(await pending).toBe('cancelled'); expect(state.getSnapshot().nodes).toHaveLength(1);
    session.setTool('erase'); session.begin({ x: 2, y: 2 }); const stale = session.end(); state.sync({ nodes: [{ id: 'b', label: 'B', position: { x: 20, y: 20 } }], edges: [] }); resolve(true);
    expect(await stale).toBe('cancelled'); expect(state.getSnapshot().nodes[0]?.id).toBe('b'); session.dispose(); state.destroy();
  });
  it('keeps workflow nodes by default and erases resized freehand along the scaled stroke', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [
      { id: 'normal', label: 'Normal', position: { x: 0, y: 0 }, width: 5, height: 5 },
      { id: 'ink', label: 'Ink', type: 'whiteboard-freehand', position: { x: 20, y: 0 }, width: 20, height: 20, data: { whiteboard: { kind: 'freehand', originalWidth: 10, originalHeight: 10, points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] } } },
    ], edges: [] });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds: n => ({ ...n.position, width: n.width!, height: n.height! }) });
    expect(await gesture(session, 'erase', [{ x: 2, y: 2 }])).toBe('cancelled');
    expect(await gesture(session, 'erase', [{ x: 30, y: 10 }])).toBe('committed');
    expect(state.getSnapshot().nodes.map(n => n.id)).toEqual(['normal']); session.dispose(); state.destroy();
  });
  it('cancels a gesture if the graph changed between start and end', async () => {
    const { state, session } = setup(); session.setTool('rectangle'); session.begin({ x: 1, y: 1 });
    state.sync({ nodes: [{ id: 'replacement', label: 'Replacement', position: { x: 0, y: 0 } }], edges: [] });
    expect(await session.end({ x: 2, y: 2 })).toBe('cancelled'); expect(state.getSnapshot().nodes[0]?.id).toBe('replacement');
    session.dispose(); state.destroy();
  });
  it('keeps eligible connected nodes and parents while erasing an independent hit', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [
      { id: 'connected', label: 'Connected', position: { x: 0, y: 0 }, width: 10, height: 10 },
      { id: 'parent', label: 'Parent', position: { x: 20, y: 0 }, width: 10, height: 10 },
      { id: 'independent', label: 'Independent', position: { x: 40, y: 0 }, width: 10, height: 10 },
      { id: 'target', label: 'Target', position: { x: 100, y: 0 }, width: 10, height: 10 },
      { id: 'child', label: 'Child', parentId: 'parent', position: { x: 100, y: 100 }, width: 10, height: 10 },
    ], edges: [{ id: 'e', source: 'connected', target: 'target' }] });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds: n => ({ ...n.position, width: n.width!, height: n.height! }) });
    expect(await gesture(session, 'erase', [{ x: 1, y: 1 }, { x: 41, y: 1 }])).toBe('committed');
    expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['connected', 'parent', 'target', 'child']);
    expect(state.getSnapshot().edges).toEqual([{ id: 'e', source: 'connected', target: 'target' }]);
    session.dispose(); state.destroy();
  });
});
it('reports a synchronous drawing commit even if cancellation is requested immediately afterwards', async () => {
  const { state, session } = setup(); session.setTool('rectangle'); session.begin({ x: 20, y: 20 }); const result = session.end({ x: 40, y: 40 }); session.cancel(); expect(await result).toBe('committed'); expect(state.getSnapshot().nodes.some(node => node.id === 'shape')).toBe(true); session.dispose(); state.destroy();
});
it('cancels a pending eraser confirmation without waiting for a host that ignores its signal', async () => {
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [{ id: 'shape', label: 'Shape', type: 'whiteboard-rectangle', position: { x: 0, y: 0 }, width: 10, height: 10 }], edges: [] });
  const session = createWorkflowWhiteboard({ state, createId: () => 'new', request: () => 'accept', confirmErase: () => new Promise(() => {}), bounds: node => ({ ...node.position, width: node.width!, height: node.height! }) });
  session.setTool('erase'); session.begin({ x: 5, y: 5 }); const result = session.end(); session.cancel(); expect(await result).toBe('cancelled'); expect(state.getNode('shape')).toBeDefined(); session.dispose(); state.destroy();
});
it('does not select a node that spans a hole in a full lasso, while retaining a fully covered node',async()=>{
 const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[{id:'inside',label:'Inside',position:{x:1,y:1},width:1,height:1},{id:'hole',label:'Hole',position:{x:2,y:2},width:6,height:6}],edges:[]});const session=createWorkflowWhiteboard({state,createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,lassoMode:'full',bounds:n=>({...n.position,width:n.width!,height:n.height!})});
 const points=[[0,0],[10,0],[10,10],[0,10],[0,0],[3,3],[3,7],[7,7],[7,3],[3,3],[0,0]].map(([x,y])=>({x:x!,y:y!}));
 try{expect(await gesture(session,'lasso',points)).toBe('committed');expect(state.getNode('inside')?.selected).toBe(true);expect(state.getNode('hole')?.selected).not.toBe(true);}finally{session.dispose();state.destroy();}
});
