// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it.each([false, true])('honors runtime edge layout defaults in relayout and keeps the edge drawn, controlled=%s', async controlled => {
  const host = document.createElement('div'); document.body.append(host); const outcome = vi.fn(); const changes = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { controlled: { nodes: controlled }, defaultEdgeOptions: { layout: false }, onChange: changes, viewerActions: { onLayoutOutcome: outcome } });
  try {
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toBeTruthy();
    host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click(); await vi.waitFor(() => expect(outcome).toHaveBeenCalledTimes(1));
    expect(outcome).toHaveBeenLastCalledWith(controlled ? 'proposed' : 'committed');
    const graph = controlled ? changes.mock.calls.at(-1)![0] : canvas.getSnapshot();
    expect(graph.nodes.find((n: { id: string }) => n.id === 'a').position.y).toBe(graph.nodes.find((n: { id: string }) => n.id === 'b').position.y);
    expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('layout'); expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toBeTruthy();
    canvas.setDefaultEdgeOptions({ layout: true });
    host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click(); await vi.waitFor(() => expect(outcome).toHaveBeenCalledTimes(2));
    const next = controlled ? changes.mock.calls.at(-1)![0] : canvas.getSnapshot();
    expect(next.nodes.find((n: { id: string }) => n.id === 'b').position.y).toBeGreaterThan(next.nodes.find((n: { id: string }) => n.id === 'a').position.y);
    expect(() => canvas.setDefaultEdgeOptions({ layout: 'no' } as never)).toThrow(/layout/);
  } finally { canvas.destroy(); host.remove(); }
});

it('cancels an in-flight default relayout if its inherited layout policy changes', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcome = vi.fn();
  const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 0, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
  const canvas = createWorkflowCanvas(host, graph, { defaultEdgeOptions: { layout: false }, viewerActions: { onLayoutOutcome: outcome } });
  try {
    host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
    canvas.setDefaultEdgeOptions({ layout: true }); await vi.waitFor(() => expect(outcome).toHaveBeenCalled());
    expect(outcome).toHaveBeenLastCalledWith('cancelled'); expect(canvas.getSnapshot()).toEqual(graph);
  } finally { canvas.destroy(); host.remove(); }
});

