// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const graph = () => ({ nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
  { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 50 },
], edges: [] });

it('reports an initial-position read failure before applying grid fallback', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const error = vi.fn(); const applied = vi.fn(); const order: string[] = [];
  const canvas = createWorkflowCanvas(host, graph(), { initialPositions: () => Promise.reject(new Error('saved positions unavailable')) });
  canvas.on('error', event => { order.push('error'); error(event); });
  canvas.on('layoutApplied', event => { order.push('applied'); applied(event); });
  host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
  await vi.waitFor(() => expect(applied).toHaveBeenCalled());
  expect(error).toHaveBeenCalled(); expect(order).toEqual(['error', 'applied']);
  expect(applied).toHaveBeenCalledWith({ first: true, fallback: true, anchor: null });
  expect(canvas.graphState.getNode('a')!.position).not.toEqual(canvas.graphState.getNode('b')!.position);
  canvas.destroy(); host.remove();
});

it('does not apply an initial-position read overtaken by a newer graph', async () => {
  const host = document.createElement('div'); document.body.append(host);
  let resolve!: (value: ReadonlyMap<string, { x: number; y: number }>) => void;
  const pending = new Promise<ReadonlyMap<string, { x: number; y: number }>>(done => { resolve = done; });
  const applied = vi.fn(); const outcome = vi.fn();
  const canvas = createWorkflowCanvas(host, graph(), { initialPositions: pending, viewerActions: { onLayoutOutcome: outcome } });
  canvas.on('layoutApplied', applied);
  host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
  await Promise.resolve(); canvas.graphState.updateNode('a', { label: 'Host change' });
  resolve(new Map([['a', { x: 500, y: 500 }]]));
  await vi.waitFor(() => expect(outcome).toHaveBeenCalledWith('cancelled'));
  expect(applied).not.toHaveBeenCalled(); expect(canvas.graphState.getNode('a')!.label).toBe('Host change');
  expect(canvas.graphState.getNode('a')!.position).toEqual({ x: 0, y: 0 });
  canvas.destroy(); host.remove();
});

it('ignores hidden group anchors until the group becomes visible', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcome = vi.fn(); const error = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'hidden', label: 'Hidden', position: { x: 0, y: 0 }, width: 100, height: 50, hidden: true, group: { expanded: false } },
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
  ], edges: [] }, { initialPositions: new Map([['hidden', { x: 100, y: 100 }]]), viewerActions: { onLayoutOutcome: outcome } });
  canvas.on('error', error); host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
  await vi.waitFor(() => expect(outcome).toHaveBeenCalledWith('committed'));
  expect(error).not.toHaveBeenCalled(); expect(canvas.graphState.getNode('hidden')!.position).toEqual({ x: 0, y: 0 });
  canvas.destroy(); host.remove();
});

it('re-reads host positions on each explicit layout and retains a pinned node', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcome = vi.fn();
  let saved = { x: 120, y: 80 }; const initialPositions = vi.fn(() => new Map([['a', saved]]));
  const canvas = createWorkflowCanvas(host, graph(), { initialPositions, viewerActions: { onLayoutOutcome: outcome } });
  const button = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!;
  button.click(); await vi.waitFor(() => expect(outcome).toHaveBeenCalledTimes(1));
  expect(canvas.graphState.getNode('a')!.position).toEqual(saved);
  saved = { x: 220, y: 180 }; canvas.graphState.updateNode('a', { position: { x: 5, y: 5 } });
  button.click(); await vi.waitFor(() => expect(outcome).toHaveBeenCalledTimes(2));
  expect(canvas.graphState.getNode('a')!.position).toEqual(saved); expect(initialPositions).toHaveBeenCalledTimes(2);
  canvas.destroy(); host.remove();
});

it('does not report a held-position proposal as committed when the controlled host defers it', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcome = vi.fn(); const applied = vi.fn();
  const canvas = createWorkflowCanvas(host, graph(), { initialPositions: new Map([['a', { x: 120, y: 80 }]]), controlled: { nodes: true }, viewerActions: { onLayoutOutcome: outcome } });
  canvas.on('layoutApplied', applied); host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
  await vi.waitFor(() => expect(outcome).toHaveBeenCalledWith('proposed'));
  expect(applied).not.toHaveBeenCalled(); expect(canvas.graphState.getNode('a')!.position).toEqual({ x: 0, y: 0 });
  canvas.destroy(); host.remove();
});
