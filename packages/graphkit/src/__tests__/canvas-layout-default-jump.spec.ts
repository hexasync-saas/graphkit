// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('uses the inherited layout policy for jump classification even when the edge explicitly has an undefined layout', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 50 }],
    edges: [{ id: 'ab', source: 'a', target: 'b', layout: undefined }],
  }, { defaultEdgeOptions: { layout: false }, jumpThreshold: 100 });
  try {
    expect(host.querySelector('[data-jump="ab"]')).not.toBeNull();
    canvas.setDefaultEdgeOptions({ layout: true });
    expect(host.querySelector('[data-jump="ab"]')).toBeNull();
    canvas.setDefaultEdgeOptions({ layout: false });
    expect(host.querySelector('[data-jump="ab"]')).not.toBeNull();
    expect(canvas.getSnapshot().edges[0].layout).toBeUndefined();
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('uses staged layers and custom jump hints in the default layout (controlled=%s)', async controlled => {
  const host = document.createElement('div'); document.body.append(host);
  let finish!: (value: string) => void;
  const done = new Promise<string>(resolve => { finish = resolve; });
  const hint = vi.fn((_nodes: readonly import('../canvas.js').WorkflowCanvasNode[], edges: readonly import('../canvas.js').WorkflowCanvasEdge[]) => new Set(edges.map(edge => edge.id)));
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 50, layer: 0 },
      { id: 'b', label: 'B', position: { x: 10, y: 10 }, width: 100, height: 50, layer: 2 },
      { id: 'c', label: 'C', position: { x: 10, y: 10 }, width: 100, height: 50, layer: 1 },
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cb', source: 'c', target: 'b' }],
  }, { hint, controlled: { nodes: controlled }, viewerActions: { onLayoutOutcome: finish } });
  const off = canvas.graphState.subscribeProposals(event => {
    if (!controlled || event.collection !== 'nodes') return;
    const graph = canvas.graphState.getSnapshot();
    for (const change of event.changes) if (change.type === 'update') Object.assign(graph.nodes.find(node => node.id === change.id)!, change.patch);
    canvas.graphState.sync(graph);
  });
  try {
    host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
    expect(await done).toBe('committed');
    const { nodes } = canvas.getSnapshot();
    expect(nodes.find(node => node.id === 'a')!.position.y).toBeLessThan(nodes.find(node => node.id === 'c')!.position.y);
    expect(nodes.find(node => node.id === 'c')!.position.y).toBeLessThan(nodes.find(node => node.id === 'b')!.position.y);
    expect(hint).toHaveBeenCalledTimes(1);
  } finally { off(); canvas.destroy(); host.remove(); }
});

it('cancels a pending layout if the hint callback changes jump policy', async () => {
  const host = document.createElement('div'); document.body.append(host);
  let finish!: (value: string) => void; const done = new Promise<string>(resolve => { finish = resolve; });
  let canvas: ReturnType<typeof createWorkflowCanvas>;
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 23, y: 32 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 300, y: 100 }, width: 100, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, {
    hint: () => { canvas.setJumpsEnabled(false); return new Set(); },
    viewerActions: { onLayoutOutcome: finish },
  });
  try {
    const before = canvas.getSnapshot();
    host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click();
    expect(await done).toBe('cancelled');
    expect(canvas.getSnapshot()).toEqual(before);
  } finally { canvas.destroy(); host.remove(); }
});
