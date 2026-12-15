// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const layoutFlags = vi.hoisted(() => ({ fail: true }));
vi.mock('../layout-layered.js', () => ({ createWorkflowLayeredLayout: () => async (graph: { nodes: { id: string }[] }) => { if (layoutFlags.fail) throw new Error('layered failure'); return graph.nodes.map((node, index) => ({ id: node.id, position: { x: index * 150, y: 0 } })); } }));
import { createWorkflowCanvas } from '../canvas.js';
afterEach(() => { layoutFlags.fail = true; document.body.replaceChildren(); });

it('uses the canvas origin in grid fallback without persisting it', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcomes: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
    { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 40 },
    { id: 'c', label: 'C', position: { x: 0, y: 0 }, width: 100, height: 1000 },
  ], edges: [] }, { nodeOrigin: [0.5, 0.5], viewerActions: { onLayoutOutcome: value => outcomes.push(value) } });
  host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
  await vi.waitFor(() => expect(outcomes).toContain('committed'));
  const a = canvas.getNodeAbsoluteBounds('a')!; const c = canvas.getNodeAbsoluteBounds('c')!;
  expect(a.y + a.height).toBeLessThanOrEqual(c.y);
  expect(canvas.graphState.getNode('c')!.origin).toBeUndefined();
  canvas.destroy();
});

it('reports a failed default layout and applies the grid fallback', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] });
  const error = vi.fn(); const applied = vi.fn(); canvas.on('error', error); canvas.on('layoutApplied', applied);
  const button = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!; expect(button).toBeTruthy(); button.click();
  for (let i = 0; i < 40 && !applied.mock.calls.length; i++) await Promise.resolve();
  const nodes = canvas.getSnapshot().nodes; expect(error).toHaveBeenCalled(); expect(applied).toHaveBeenCalledWith({ first: true, fallback: true, anchor: null }); expect(host.querySelector('[data-canvas-layout-failure]')?.getAttribute('data-canvas-layout-failure')).toBe('fallback'); expect(nodes[0]?.position).not.toEqual(nodes[1]?.position); canvas.destroy();
});


it('does not announce a controlled layout proposal as committed', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcome = vi.fn(); const applied = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { controlled: { nodes: true }, viewerActions: { onLayoutOutcome: outcome } }); canvas.on('layoutApplied', applied);
  host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click(); for (let i = 0; i < 40 && !outcome.mock.calls.length; i++) await Promise.resolve();
  expect(outcome).toHaveBeenCalledWith('proposed'); expect(applied).not.toHaveBeenCalled(); expect(host.querySelector('[data-canvas-layout-failure]')?.getAttribute('data-canvas-layout-failure')).toBe('error'); canvas.destroy();
});


it('shows an empty state by default and respects a host-supplied status retry', () => {
  const empty = document.createElement('div'); document.body.append(empty); const emptyCanvas = createWorkflowCanvas(empty, { nodes: [], edges: [] }); expect(empty.querySelector('[data-canvas-empty]')).not.toBeNull(); emptyCanvas.destroy();
  const host = document.createElement('div'); document.body.append(host); const retry = vi.fn(); const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { status: { initial: { loading: false, layoutPending: false, firstLayoutComplete: true, layoutFailure: 'error' }, onRetry: retry, onError() {} } });
  host.querySelector<HTMLButtonElement>('[data-canvas-layout-failure] button')!.click(); expect(retry).toHaveBeenCalledOnce(); canvas.destroy();
});


it('retries default layout and clears the fallback banner only after layered commit', async () => {
  const host = document.createElement('div'); document.body.append(host); const applied = vi.fn(); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }); canvas.on('layoutApplied', applied);
  host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click(); for (let i = 0; i < 40 && applied.mock.calls.length < 1; i++) await Promise.resolve();
  expect(host.querySelector('[data-canvas-layout-failure]')?.getAttribute('data-canvas-layout-failure')).toBe('fallback'); layoutFlags.fail = false; host.querySelector<HTMLButtonElement>('[data-canvas-layout-failure] button')!.click();
  for (let i = 0; i < 40 && applied.mock.calls.length < 2; i++) await Promise.resolve(); expect(applied).toHaveBeenLastCalledWith({ first: false, fallback: false, anchor: null }); expect(host.querySelector('[data-canvas-layout-failure]')).toBeNull(); canvas.destroy();
});
