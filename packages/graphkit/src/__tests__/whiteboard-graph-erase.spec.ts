import { describe, expect, it, vi } from 'vitest';
import { createGraphState, type GraphDeletion } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import { createWorkflowHistory } from '../history.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

const nodes: WorkflowCanvasNode[] = [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 10, height: 10 },
  { id: 'b', label: 'B', position: { x: 100, y: 0 }, width: 10, height: 10 },
];
const edges: WorkflowCanvasEdge[] = [{ id: 'ab', source: 'a', target: 'b' }];
const bounds = (node: Readonly<WorkflowCanvasNode>) => ({ ...node.position, width: node.width!, height: node.height! });
const path = () => [{ x: 10, y: 5 }, { x: 100, y: 5 }];

describe('whiteboard graph eraser', () => {
  it('erases an edge crossed between pointer samples without deleting its nodes', async () => {
    const state = createGraphState({ nodes, edges }); const confirm = vi.fn((_selection: GraphDeletion<WorkflowCanvasNode, WorkflowCanvasEdge>) => true);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds, graphErase: { edgePath: path, confirm } });
    session.setTool('erase'); session.begin({ x: 50, y: -10 });
    expect(await session.end({ x: 50, y: 20 })).toBe('committed');
    expect(state.getSnapshot()).toMatchObject({ nodes, edges: [] });
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ nodes: [], edges });
  });
  it('confirms connected edges and removes them with the hit node as one undoable transaction', async () => {
    const state = createGraphState({ nodes, edges }); const history = createWorkflowHistory(state); const confirm = vi.fn((_selection: GraphDeletion<WorkflowCanvasNode, WorkflowCanvasEdge>) => true);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm }, transact: op => { history.begin(); const outcome = op(); history.commit(); return outcome; } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 });
    expect(await session.end()).toBe('committed');
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ nodes: [nodes[0]], edges });
    expect(state.getSnapshot()).toMatchObject({ nodes: [nodes[1]], edges: [] });
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });
  it('preserves protected edges and emits controlled deletion proposals without applying them', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes, edges: [{ ...edges[0]!, deletable: false }] }, { controlled: { nodes: true, edges: true } });
    const proposals = vi.fn(); state.subscribeProposals(proposals);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm: () => true } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 });
    expect(await session.end()).toBe('proposed'); expect(state.getSnapshot().nodes).toHaveLength(2); expect(state.getSnapshot().edges).toHaveLength(1); expect(proposals).toHaveBeenCalled();
  });
  it('honors a deletion veto and a deferred host proposal', async () => {
    for (const mode of ['veto', 'defer'] as const) {
      const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes, edges }, { onBeforeDelete: () => mode !== 'veto' });
      const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => mode === 'defer' ? 'defer' : 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm: () => true } });
      session.setTool('erase'); session.begin({ x: 1, y: 1 });
      expect(await session.end()).toBe(mode === 'veto' ? 'cancelled' : 'proposed');
      expect(state.getSnapshot()).toMatchObject({ nodes, edges });
    }
  });
  it('cancels while confirmation is pending and never commits after it resolves', async () => {
    const state = createGraphState({ nodes, edges }); let resolve!: (value: boolean) => void;
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm: () => new Promise<boolean>(r => { resolve = r; }) } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 }); const pending = session.end();
    await Promise.resolve(); await Promise.resolve(); session.cancel();
    expect(await pending).toBe('cancelled'); resolve(true); await Promise.resolve();
    expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });
  it('does not commit a stale selection after confirmation changes graph state', async () => {
    const state = createGraphState({ nodes, edges });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm: () => { state.updateNode('b', { label: 'changed' }); return true; } } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 });
    expect(await session.end()).toBe('cancelled'); expect(state.getSnapshot().edges).toHaveLength(1);
  });

  it('isolates confirmation and request payload mutations from the deletion transaction', async () => {
    const state = createGraphState({ nodes, edges });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: plan => { plan.after.nodes[0]!.label = 'mutated'; return 'accept'; }, confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm: selection => { selection.nodes.length = 0; selection.edges.length = 0; return true; } } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 });
    expect(await session.end()).toBe('committed');
    expect(state.getSnapshot()).toMatchObject({ nodes: [nodes[1]], edges: [] });
  });

  it.each([{ nodes: true, edges: false }, { nodes: false, edges: true }])('reports partial commits and records history with mixed control %o', async controlled => {
    const state = createGraphState({ nodes, edges }, { controlled }); const history = createWorkflowHistory(state);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm: () => true }, transact: op => { history.begin(); const result = op(); if (result === 'committed' || result === 'partial') history.commit(); else history.cancel(); return result; } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 });
    expect(await session.end()).toBe('partial');
    expect(state.getSnapshot().nodes).toHaveLength(controlled.nodes ? 2 : 1);
    expect(state.getSnapshot().edges).toHaveLength(controlled.edges ? 1 : 0);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });
  it('accepts a host-provided custom edge stroke hit test', async () => {
    const state = createGraphState({ nodes, edges }); const hit = vi.fn(() => true);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds, graphErase: { edgeIntersectsStroke: hit, confirm: () => true } });
    session.setTool('erase'); session.begin({ x: 50, y: -1 });
    expect(await session.end({ x: 50, y: 1 })).toBe('committed'); expect(hit).toHaveBeenCalled(); expect(state.getSnapshot().edges).toHaveLength(0);
  });

  it.each(['bounds', 'canErase', 'edgePath', 'edgeIntersectsStroke'] as const)('does not run deletion policy after %s changes the graph', async callback => {
    const beforeDelete = vi.fn(() => true); const confirm = vi.fn(() => true);
    const state = createGraphState({ nodes, edges }, { onBeforeDelete: beforeDelete });
    const update = () => state.updateNode('b', { label: 'changed' });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true,
      bounds: node => { if (callback === 'bounds') update(); return bounds(node); },
      canErase: () => { if (callback === 'canErase') update(); return true; },
      graphErase: { edgePath: () => { if (callback === 'edgePath') update(); return path(); },
        ...(callback === 'edgeIntersectsStroke' ? { edgeIntersectsStroke: () => { update(); return true; } } : {}), confirm } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 });
    expect(await session.end()).toBe('cancelled'); expect(beforeDelete).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled();
  });
  it('cancels if confirmation changes and restores the graph to the same values', async () => {
    const state = createGraphState({ nodes, edges }); const confirm = () => { const before = state.getSnapshot(); state.updateNode('b', { label: 'changed' }); state.sync(before); return true; };
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, canErase: () => true, bounds, graphErase: { edgePath: path, confirm } });
    session.setTool('erase'); session.begin({ x: 1, y: 1 }); expect(await session.end()).toBe('cancelled');
  });
  it.each(['hit', 'confirm'] as const)('rejects nonboolean %s callbacks without deletion', async which => {
    const state = createGraphState({ nodes, edges });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds,
      graphErase: { edgeIntersectsStroke: () => (which === 'hit' ? 'false' : true) as unknown as boolean, confirm: () => (which === 'confirm' ? 'false' : true) as unknown as boolean } });
    session.setTool('erase'); session.begin({ x: 50, y: 5 }); await expect(session.end()).rejects.toThrow(TypeError); expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });

  it.each([-1, NaN, Infinity])('rejects invalid radius %s before invoking host geometry', async radius => {
    const state = createGraphState({ nodes, edges }); const hit = vi.fn(() => true); const readBounds = vi.fn(bounds);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds: readBounds, eraserRadius: () => radius, graphErase: { edgeIntersectsStroke: hit, confirm: () => true } });
    session.setTool('erase'); session.begin({ x: 50, y: 5 }); await expect(session.end()).rejects.toThrow(TypeError); expect(hit).not.toHaveBeenCalled(); expect(readBounds).not.toHaveBeenCalled(); expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });
  it('stops callbacks immediately if a host cancels while hit testing', async () => {
    const policy = vi.fn(() => true); const state = createGraphState({ nodes, edges }, { onBeforeDelete: policy }); const hit = vi.fn(() => true);
    let session: ReturnType<typeof createWorkflowWhiteboard>;
    session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds: node => { session.cancel(); return bounds(node); }, graphErase: { edgeIntersectsStroke: hit, confirm: () => true } });
    session.setTool('erase'); session.begin({ x: 50, y: 5 }); expect(await session.end()).toBe('cancelled'); expect(hit).not.toHaveBeenCalled(); expect(policy).not.toHaveBeenCalled();
  });
  it('rejects nonboolean asynchronous confirmation', async () => {
    const state = createGraphState({ nodes, edges });
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds, graphErase: { edgeIntersectsStroke: () => true, confirm: async () => 'false' as unknown as boolean } });
    session.setTool('erase'); session.begin({ x: 50, y: 5 }); await expect(session.end()).rejects.toThrow(TypeError); expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });

  it('rejects an asynchronous edge hit predicate before any graph deletion', async () => {
    const state = createGraphState({ nodes, edges }); const policy = vi.fn(() => true);
    const session = createWorkflowWhiteboard({ state, createId: () => 'x', request: () => 'accept', confirmErase: () => true, bounds, graphErase: { edgeIntersectsStroke: (() => Promise.resolve(true)) as unknown as () => boolean, confirm: policy } });
    session.setTool('erase'); session.begin({ x: 50, y: 5 }); await expect(session.end()).rejects.toThrow(TypeError); expect(policy).not.toHaveBeenCalled(); expect(state.getSnapshot()).toMatchObject({ nodes, edges });
  });

});

it.each([false, true])('keeps an extreme disjoint host edge path for controlled=%s', async controlled => {
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes, edges }, { controlled: { nodes: controlled, edges: controlled } });
  const proposals = vi.fn(); state.subscribeProposals(proposals);
  const confirm = vi.fn(() => true);
  const edgePath = vi.fn(() => [{ x: 1e-300, y: 0 }, { x: 1e-300, y: -1e-300 }]);
  const session = createWorkflowWhiteboard({ state, bounds: () => null, createId: () => '', request: () => 'accept', confirmErase: () => true, eraserRadius: () => 0, graphErase: { edgePath, confirm } });
  session.setTool('erase'); session.begin({ x: 0, y: 0 }); session.move({ x: 1e300, y: 1 });
  expect(await session.end()).toBe('cancelled');
  expect(edgePath).toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled(); expect(proposals).not.toHaveBeenCalled();
  expect(state.getSnapshot().edges).toEqual(edges);
  session.dispose(); state.destroy();
});

it('proposes an actual extreme edge hit in controlled mode and honors the host hit override', async () => {
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes, edges }, { controlled: { nodes: true, edges: true } });
  const proposals = vi.fn(); state.subscribeProposals(proposals);
  const confirm = vi.fn(() => true);
  const edgePath = vi.fn(() => [{ x: 0, y: -1e-300 }, { x: 0, y: 1e-300 }]);
  const session = createWorkflowWhiteboard({ state, bounds: () => null, createId: () => '', request: () => 'accept', confirmErase: () => true, eraserRadius: () => 0, graphErase: { edgePath, confirm } });
  session.setTool('erase'); session.begin({ x: 0, y: 0 }); session.move({ x: 1e300, y: 1 });
  expect(await session.end()).toBe('proposed'); expect(confirm).toHaveBeenCalled(); expect(proposals).toHaveBeenCalled(); expect(state.getSnapshot().edges).toEqual(edges);
  session.dispose();
  const override = vi.fn(() => false); edgePath.mockClear(); confirm.mockClear(); proposals.mockClear();
  const overridden = createWorkflowWhiteboard({ state, bounds: () => null, createId: () => '', request: () => 'accept', confirmErase: () => true, eraserRadius: () => 0, graphErase: { edgePath, edgeIntersectsStroke: override, confirm } });
  overridden.setTool('erase'); overridden.begin({ x: 0, y: 0 }); overridden.move({ x: 1e300, y: 1 });
  expect(await overridden.end()).toBe('cancelled'); expect(override).toHaveBeenCalled(); expect(edgePath).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled(); expect(proposals).not.toHaveBeenCalled();
  overridden.dispose(); state.destroy();
});

it('proposes controlled deletion at the visible edge of a subunit rectangle', async () => {
  const rectangle: WorkflowCanvasNode = { id: 'small', label: 'Small', type: 'whiteboard-rectangle', position: { x: 0, y: 0 }, width: .5, height: .25, data: { whiteboard: { kind: 'rectangle' } } };
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [rectangle], edges: [] }, { controlled: { nodes: true } });
  const proposals = vi.fn(); state.subscribeProposals(proposals); const confirm = vi.fn(() => true);
  const session = createWorkflowWhiteboard({ state, bounds, createId: () => '', request: () => 'accept', confirmErase: () => true, eraserRadius: () => 0, graphErase: { confirm } });
  session.setTool('erase'); session.begin({ x: .49, y: .125 });
  expect(await session.end()).toBe('proposed'); expect(confirm).toHaveBeenCalled(); expect(proposals).toHaveBeenCalled(); expect(state.getSnapshot().nodes).toEqual([rectangle]);
  session.dispose(); state.destroy();
});
