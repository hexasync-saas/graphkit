// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => document.body.replaceChildren());

it.each([false, true])('uses the canvas origin for auto layout without writing it to graph data (controlled=%s)', async controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const outcomes: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
    { id: 'b', label: 'B', position: { x: 0, y: 0 }, width: 100, height: 400 },
    { id: 'c', label: 'C', position: { x: 0, y: 0 }, width: 100, height: 30, origin: [0, 0] },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] }, {
    nodeOrigin: [0.5, 0.5], controlled: { nodes: controlled }, viewerActions: { onLayoutOutcome: outcome => outcomes.push(outcome) },
  });
  if (controlled) canvas.graphState.subscribeProposals(event => {
    if (event.collection !== 'nodes') return;
    const snapshot = canvas.graphState.getSnapshot();
    for (const change of event.changes) if (change.type === 'update') Object.assign(snapshot.nodes.find(node => node.id === change.id)!, change.patch);
    canvas.graphState.sync(snapshot);
  });
  host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
  await vi.waitFor(() => expect(outcomes).toContain('committed'));
  const [a, b, c] = ['a', 'b', 'c'].map(id => canvas.getNodeAbsoluteBounds(id)!);
  expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y);
  expect(b!.y + b!.height).toBeLessThanOrEqual(c!.y);
  expect(canvas.graphState.getNode('a')!.origin).toBeUndefined();
  expect(canvas.graphState.getNode('b')!.origin).toBeUndefined();
  expect(canvas.graphState.getNode('c')!.origin).toEqual([0, 0]);
  canvas.destroy();
});
