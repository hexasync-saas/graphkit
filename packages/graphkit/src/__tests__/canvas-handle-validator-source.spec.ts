// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasHandle } from '../canvas.js';
import type { WorkflowConnection } from '../connection.js';

type SourceHandle = WorkflowCanvasHandle & { validate?: (connection: Readonly<WorkflowConnection>) => boolean; capacityAdvisory?: 'single' | number };
const canvases: WorkflowCanvas[] = [];
afterEach(() => { canvases.splice(0).forEach(canvas => canvas.destroy()); vi.restoreAllMocks(); document.body.replaceChildren(); });
function setup(sourceValidate?: SourceHandle['validate'], targetValidate?: SourceHandle['validate']) {
  const globalValidate = vi.fn(() => false);
  const source: SourceHandle = { id: 'out', kind: 'source', side: 'right', validate: sourceValidate };
  const target: SourceHandle = { id: 'in', kind: 'target', side: 'left', validate: targetValidate };
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [source] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [target] },
  ], edges: [] }, { jumps: false, connection: { validate: globalValidate, dragThreshold: 0 } });
  canvases.push(canvas);
  const handle = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"] [data-handle-kind]`)!;
  return { canvas, globalValidate, source: handle('a'), target: handle('b') };
}
function pointer(type: string, x: number): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 1 });
  Object.defineProperty(event, 'pointerId', { value: 7 }); return event;
}
it('reaches the existing global validator for pointer and click fixtures', () => {
  const f = setup();
  f.source.dispatchEvent(pointer('pointerdown', 0)); f.target.dispatchEvent(pointer('pointermove', 10)); f.target.dispatchEvent(pointer('pointerup', 10));
  expect(f.globalValidate).toHaveBeenCalled();
  const click = setup(); click.source.click(); click.target.click(); expect(click.globalValidate).toHaveBeenCalled();
});
it('uses the initiating handle validator for pointer connection before global fallback', () => {
  const from = vi.fn(() => true); const to = vi.fn(() => false);
  const f = setup(from, to);
  f.source.dispatchEvent(pointer('pointerdown', 0));
  f.target.dispatchEvent(pointer('pointermove', 10));
  f.target.dispatchEvent(pointer('pointerup', 10));
  expect(from).toHaveBeenCalled(); expect(to).not.toHaveBeenCalled(); expect(f.globalValidate).not.toHaveBeenCalled();
  expect(f.canvas.getSnapshot().edges).toHaveLength(1);
});
it('uses the ending handle validator for click connection, and global when absent', () => {
  const from = vi.fn(() => false); const to = vi.fn(() => true);
  const f = setup(from, to); f.source.click(); f.target.click();
  expect(to).toHaveBeenCalled(); expect(from).not.toHaveBeenCalled(); expect(f.globalValidate).not.toHaveBeenCalled();
  expect(f.canvas.getSnapshot().edges).toHaveLength(1);
  const fallback = setup(); fallback.source.click(); fallback.target.click();
  expect(fallback.globalValidate).toHaveBeenCalled(); expect(fallback.canvas.getSnapshot().edges).toHaveLength(0);
});

it.each([{ capacity: 'single' as const, limit: 1, initial: true }, { capacity: 0, limit: 0, initial: false }])('reports $capacity as advisory without blocking a controlled proposal', ({ capacity, limit, initial }) => {
  const host = document.createElement('div'); document.body.append(host);
  const target: SourceHandle = { id: 'in', kind: 'target', side: 'left', capacityAdvisory: capacity };
  const advisory = vi.fn();
  const connection = { onCapacityAdvisory: advisory } as NonNullable<Parameters<typeof createWorkflowCanvas>[2]>['connection'];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [target] },
  ], edges: initial ? [{ id: 'existing', source: 'a', target: 'b' }] : [] }, { jumps: false, controlled: { edges: true }, connection });
  canvases.push(canvas);
  const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
  host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind]')!.click();
  host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind]')!.click();
  expect(advisory).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'b', kind: 'target', handleId: 'in', limit, used: initial ? 1 : 0 }));
  expect(proposals).toHaveLength(1); expect(canvas.getSnapshot().edges).toHaveLength(initial ? 1 : 0);
});

it('does not commit a stale connection if the handle validator removes its target', () => {
  let canvas: WorkflowCanvas;
  const f = setup(undefined, () => {
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.filter(node => node.id !== 'b') });
    return true;
  });
  canvas = f.canvas; f.source.click(); f.target.click();
  expect(canvas.getSnapshot().nodes.map(node => node.id)).toEqual(['a']);
  expect(canvas.getSnapshot().edges).toHaveLength(0);
});

it('does not propose a stale connection if an advisory callback removes its target', () => {
  const host = document.createElement('div'); document.body.append(host);
  const target: SourceHandle = { id: 'in', kind: 'target', side: 'left', capacityAdvisory: 0 };
  let canvas: WorkflowCanvas;
  const advisory = vi.fn(() => { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.filter(node => node.id !== 'b') }); });
  const connection = { onCapacityAdvisory: advisory } as NonNullable<Parameters<typeof createWorkflowCanvas>[2]>['connection'];
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [target] },
  ], edges: [] }, { jumps: false, controlled: { edges: true }, connection });
  canvases.push(canvas);
  const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
  host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind]')!.click(); host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind]')!.click();
  expect(advisory).toHaveBeenCalledTimes(1);
  expect(canvas.getSnapshot().nodes.map(node => node.id)).toEqual(['a']); expect(proposals).toEqual([]);
});

it('reports advisory callback failure but still proposes the controlled connection', () => {
  const host = document.createElement('div'); document.body.append(host);
  const target: SourceHandle = { id: 'in', kind: 'target', side: 'left', capacityAdvisory: 0 };
  const diagnostics = vi.fn();
  const connection = { onCapacityAdvisory: () => { throw new Error('private host detail'); } } as NonNullable<Parameters<typeof createWorkflowCanvas>[2]>['connection'];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [target] },
  ], edges: [] }, { jumps: false, controlled: { edges: true }, connection, onDiagnostic: diagnostics });
  canvases.push(canvas); const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
  host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind]')!.click(); host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind]')!.click();
  expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({ code: 'HANDLE_CAPACITY_ADVISORY_FAILED', stage: 'connection' }));
  expect(proposals).toHaveLength(1);
});

it('still proposes the connection before propagating a failing diagnostic sink', () => {
  const host = document.createElement('div'); document.body.append(host);
  const target: SourceHandle = { id: 'in', kind: 'target', side: 'left', capacityAdvisory: 0 };
  const connection = { onCapacityAdvisory: () => { throw new Error('advisory failed'); } } as NonNullable<Parameters<typeof createWorkflowCanvas>[2]>['connection'];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [target] },
  ], edges: [] }, { jumps: false, controlled: { edges: true }, connection, onDiagnostic: () => { throw new Error('sink failed'); } });
  canvases.push(canvas); const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
  const caught: string[] = [];
  const onError = (event: ErrorEvent) => { caught.push(event.message); event.preventDefault(); };
  window.addEventListener('error', onError);
  try {
    host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind]')!.click(); host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind]')!.click();
  } finally { window.removeEventListener('error', onError); }
  expect(proposals).toHaveLength(1); expect(caught).toContain('sink failed');
});
it('attributes unqualified edges to the current first handle without blocking proposals', () => {
  const host = document.createElement('div'); document.body.append(host); const advisory = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] }, { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [{ id: 'first', kind: 'target', side: 'left' }, { id: 'second', kind: 'target', side: 'left', capacityAdvisory: 1 }] }], edges: [{ id: 'old', source: 'a', target: 'b' }] }, { jumps: false, controlled: { edges: true }, connection: { onCapacityAdvisory: advisory } }); canvases.push(canvas);
  const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => { if (event.collection === 'edges') proposals.push(event); });
  const connect = () => { host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!.click(); host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-id="second"]')!.click(); };
  connect(); expect(advisory).not.toHaveBeenCalled(); expect(proposals).toHaveLength(1);
  const node = canvas.graphState.getNode('b')!; canvas.graphState.updateNode('b', { handles: [...node.handles!].reverse() }); connect(); expect(advisory).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'b', handleId: 'second', used: 1 })); expect(proposals).toHaveLength(2); expect(canvas.getSnapshot().edges).toHaveLength(1);
});
