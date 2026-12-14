import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard, type WorkflowWhiteboardOptions } from '../whiteboard.js';
import { bindWhiteboardErasePreview } from '../whiteboard-erase-preview.js';
import { whiteboardEraserHitsFilledEllipse } from '../whiteboard-ellipse-hit.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

const dot: WorkflowCanvasNode = { id: 'dot', label: 'Dot', type: 'whiteboard-freehand', position: { x: 0, y: 0 }, width: 20, height: 2, data: { whiteboard: { kind: 'freehand', points: [{ x: 0, y: 0 }], originalWidth: 1, originalHeight: 1 } } };
const bounds = () => ({ x: 0, y: 0, width: 20, height: 2 });
const hostEllipseHit: NonNullable<WorkflowWhiteboardOptions['annotationIntersectsStroke']> = (_node, from, to, radius) => Math.max(from.x, to.x) >= 8 && Math.min(from.y, to.y) <= 1.5 && radius === 0.5;
function fixture(callback: WorkflowWhiteboardOptions['annotationIntersectsStroke']) {
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [dot], edges: [] });
  const confirmErase = vi.fn(() => true); const extra = vi.fn(() => 9);
  const session = createWorkflowWhiteboard({ state, bounds, createId: () => 'new', request: () => 'accept', confirmErase, eraserRadius: () => 0.5, annotationStrokeRadius: extra, annotationIntersectsStroke: callback });
  session.setTool('erase'); return { state, session, confirmErase, extra };
}
describe('host annotation geometry', () => {
  it('uses the opt-in ellipse predicate consistently for preview and deletion', async () => {
    const hit: NonNullable<WorkflowWhiteboardOptions['annotationIntersectsStroke']> = (_node, from, to, radius, rect) => whiteboardEraserHitsFilledEllipse(from, to, { center: { x: rect.x, y: rect.y }, axisX: { x: rect.width, y: 0 }, axisY: { x: 0, y: rect.height } }, radius);
    const f = fixture(hit); const snapshots: string[][] = [];
    const preview = bindWhiteboardErasePreview({ state: f.state, session: f.session, radius: () => 0.5, targets: snapshot => [{ id: 'dot', kind: 'node', intersects: (from, to, radius) => hit(snapshot.nodes[0]!, from, to, radius, bounds()) }], onChange: value => snapshots.push([...value.nodes]) });
    f.session.begin({ x: -5, y: 2.5 }); f.session.move({ x: 5, y: 2.5 });
    expect(snapshots.at(-1)).toEqual(['dot']); expect(f.state.getSnapshot().nodes).toHaveLength(1);
    expect(await f.session.end()).toBe('committed'); expect(f.state.getSnapshot().nodes).toEqual([]);
    preview.destroy(); f.session.dispose(); f.state.destroy();
  });
  it('uses host geometry on the full stroke in preference to the built-in radius', async () => {
    const hit = vi.fn(hostEllipseHit); const f = fixture(hit);
    f.session.begin({ x: 7, y: 1.5 }); expect(await f.session.end({ x: 9, y: 1.5 })).toBe('committed');
    expect(f.state.getSnapshot().nodes).toEqual([]); expect(hit).toHaveBeenCalled(); expect(f.extra).not.toHaveBeenCalled();
    expect(hit.mock.calls.at(-1)?.slice(1, 4)).toEqual([{ x: 7, y: 1.5 }, { x: 9, y: 1.5 }, 0.5]);
    f.session.dispose(); f.state.destroy();
  });
  it('lets a host miss override an apparent built-in hit', async () => {
    const f = fixture(() => false); f.session.begin({ x: 0, y: 0 });
    expect(await f.session.end()).toBe('cancelled'); expect(f.state.getSnapshot().nodes).toHaveLength(1); expect(f.confirmErase).not.toHaveBeenCalled();
    f.session.dispose(); f.state.destroy();
  });
  it('isolates callback arguments, and shares one host predicate between preview and final', async () => {
    const hit = vi.fn(hostEllipseHit); const f = fixture(hit); const snapshots: string[][] = [];
    const preview = bindWhiteboardErasePreview({ state: f.state, session: f.session, radius: () => 0.5, targets: snapshot => [{ id: 'dot', kind: 'node', intersects: (from, to, radius) => hit(snapshot.nodes[0]!, from, to, radius, bounds()) }], onChange: value => snapshots.push([...value.nodes]) });
    f.session.begin({ x: 7, y: 1.5 }); f.session.move({ x: 9, y: 1.5 }); expect(snapshots.at(-1)).toEqual(['dot']);
    expect(f.state.getSnapshot().nodes).toHaveLength(1); expect(await f.session.end()).toBe('committed'); expect(snapshots.at(-1)).toEqual([]);
    preview.destroy(); f.session.dispose(); f.state.destroy();
  });
  it('ignores a stale hit and does not ask for confirmation after a callback changes the graph', async () => {
    const f = fixture(() => { f.state.updateNode('dot', { label: 'new' }); return true; });
    f.session.begin({ x: 0, y: 0 }); expect(await f.session.end()).toBe('cancelled'); expect(f.confirmErase).not.toHaveBeenCalled(); expect(f.state.getSnapshot().nodes[0]?.label).toBe('new');
    f.session.dispose(); f.state.destroy();
  });
  it.each([null, 'false', Promise.resolve(true)])('rejects non-boolean callback result %s without erasing', async invalid => {
    const f = fixture(() => invalid as unknown as boolean); f.session.begin({ x: 0, y: 0 });
    await expect(f.session.end()).rejects.toThrow(/boolean/); expect(f.state.getSnapshot().nodes).toHaveLength(1); expect(f.confirmErase).not.toHaveBeenCalled();
    f.session.dispose(); f.state.destroy();
  });
  it('cancels immediately when a host hit test cancels the active transaction', async () => {
    const f = fixture(() => { f.session.cancel(); return true; });
    f.session.begin({ x: 0, y: 0 }); expect(await f.session.end()).toBe('cancelled'); expect(f.confirmErase).not.toHaveBeenCalled(); expect(f.state.getSnapshot().nodes).toHaveLength(1);
    f.session.dispose(); f.state.destroy();
  });
  it('retains controlled ownership and confirms all incident edges for a custom hit', async () => {
    const edge: WorkflowCanvasEdge = { id: 'loop', source: 'dot', target: 'dot' };
    const state = createGraphState({ nodes: [dot], edges: [edge] }, { controlled: { nodes: true, edges: true } }); const proposals = vi.fn(); state.subscribeProposals(proposals); const confirm = vi.fn((_selection: unknown) => true);
    const session = createWorkflowWhiteboard({ state, bounds, createId: () => 'new', request: () => 'accept', confirmErase: () => true, annotationIntersectsStroke: () => true, graphErase: { confirm } });
    session.setTool('erase'); session.begin({ x: 50, y: 50 }); expect(await session.end()).toBe('proposed');
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ nodes: [dot], edges: [edge] }); expect(state.getSnapshot()).toMatchObject({ nodes: [dot], edges: [edge] }); expect(proposals).toHaveBeenCalled();
    session.dispose(); state.destroy();
  });
  it('does not apply the annotation override to an ordinary host node', async () => {
    const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [{ id: 'normal', label: 'Normal', position: { x: 0, y: 0 } }], edges: [] }); const hit = vi.fn(() => false);
    const session = createWorkflowWhiteboard({ state, bounds, createId: () => 'new', request: () => 'accept', confirmErase: () => true, canErase: () => true, annotationIntersectsStroke: hit });
    session.setTool('erase'); session.begin({ x: 0, y: 0 }); expect(await session.end()).toBe('committed'); expect(hit).not.toHaveBeenCalled();
    session.dispose(); state.destroy();
  });
  it('propagates a host hit-test failure without erasing', async () => {
    const failure = new Error('custom geometry failed'); const f = fixture(() => { throw failure; });
    f.session.begin({ x: 0, y: 0 }); await expect(f.session.end()).rejects.toBe(failure); expect(f.state.getSnapshot().nodes).toHaveLength(1); expect(f.confirmErase).not.toHaveBeenCalled();
    f.session.dispose(); f.state.destroy();
  });
  it('does not share node, bounds or point arguments with the committed graph and gesture', async () => {
    const f = fixture((node, from, to, _radius, rect) => { (node as WorkflowCanvasNode).label = 'changed'; (from as { x: number }).x = 999; (to as { x: number }).x = 999; (rect as { x: number }).x = 999; return false; });
    f.session.begin({ x: 0, y: 0 }); f.session.move({ x: 1, y: 0 }); expect(await f.session.end()).toBe('cancelled'); expect(f.state.getSnapshot().nodes[0]?.label).toBe('Dot');
    f.session.dispose(); f.state.destroy();
  });
});
