// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '../canvas.js';
import { createGraphState } from '../graph-state.js';
import { createWorkflowLayoutController, type WorkflowLayoutAdapter } from '../layout-controller.js';
import { createWorkflowLayeredLayout, createWorkflowTreeLayout } from '../layout-layered.js';
import { createForceLayoutAdapter } from '../layout-force.js';

function mount() {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 220, y: 140 }, width: 100, height: 80, group: { expanded: false } },
    { id: 'a', label: 'A', parentId: 'g', position: { x: 10, y: 10 }, width: 50, height: 30 },
    { id: 'b', label: 'B', parentId: 'g', position: { x: 10, y: 55 }, width: 50, height: 30 },
    { id: 'other', label: 'Other', position: { x: 500, y: 300 }, width: 80, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bo', source: 'b', target: 'other' }] }, { jumps: false });
  canvas.setViewport({ x: 35, y: 45, zoom: 1.5 });
  const anchor = () => { const bounds = canvas.getNodeBounds('g')!; return canvas.flowToScreenPosition({ x: bounds.x, y: bounds.y }); };
  return { host, canvas, anchor };
}

async function layoutToggle(canvas: ReturnType<typeof createWorkflowCanvas>, adapter: WorkflowLayoutAdapter, direction: 'down' | 'right') {
  let toggle: { id: string; expanded: boolean; requestId: number } | undefined;
  const off = canvas.on('groupToggle', event => { toggle = event; });
  canvas.requestGroupToggle('g'); off();
  if (!toggle) throw new Error('Group toggle request was not emitted.');
  const event = toggle;
  const before = canvas.graphState.getSnapshot();
  const temporary = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ ...before, nodes: before.nodes.map(node => node.id === event.id && node.group ? { ...node, group: { ...node.group, expanded: event.expanded } } : node) });
  const controller = createWorkflowLayoutController({ state: temporary, adapters: { selected: adapter }, request: () => 'accept' });
  try {
    expect(await controller.run('selected', { direction })).toBe('committed');
    return canvas.applyGroupLayout(event.requestId, temporary.getSnapshot());
  } finally { controller.dispose(); temporary.destroy(); }
}

describe.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout], ['force', createForceLayoutAdapter]] as const)('%s layout with canvas group toggle', (_name, create) => {
  it('preserves the group screen anchor across expansion and collapse', async () => {
    const { host, canvas, anchor } = mount();
    try {
      const start = anchor();
      expect(await layoutToggle(canvas, create(), 'down')).toBe(true);
      expect(canvas.getSnapshot().nodes.find(node => node.id === 'g')?.group?.expanded).toBe(true);
      expect(anchor()).toEqual(start);
      expect(host.querySelector('[data-node-id="a"]')).not.toBeNull();
      const expanded = anchor();
      expect(await layoutToggle(canvas, create(), 'right')).toBe(true);
      expect(canvas.getSnapshot().nodes.find(node => node.id === 'g')?.group?.expanded).toBe(false);
      expect(anchor()).toEqual(expanded);
      expect(host.querySelector('[data-node-id="a"]')).toBeNull();
    } finally { canvas.destroy(); host.remove(); }
  });
});

it('does not apply a layout computed before an intervening graph update', async () => {
  const { host, canvas, anchor } = mount();
  const before = canvas.getSnapshot(); const request = canvas.requestGroupToggle('g')!;
  const temporary = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ edges: [...before.edges], nodes: before.nodes.map(node => node.id === 'g' ? { ...node, group: { expanded: true } } : node) });
  let finish!: (positions: { id: string; position: { x: number; y: number } }[]) => void;
  const controller = createWorkflowLayoutController({ state: temporary, adapters: { slow: () => new Promise(resolve => { finish = resolve; }) }, request: () => 'accept' });
  try {
    const pending = controller.run('slow'); canvas.graphState.updateNode('other', { label: 'Updated remotely' });
    const currentAnchor = anchor(); finish([{ id: 'g', position: { x: 0, y: 0 } }]);
    expect(await pending).toBe('committed');
    expect(canvas.applyGroupLayout(request, temporary.getSnapshot())).toBe(false);
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'other')?.label).toBe('Updated remotely');
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'g')?.group?.expanded).toBe(false);
    expect(anchor()).toEqual(currentAnchor);
  } finally { controller.dispose(); temporary.destroy(); canvas.destroy(); host.remove(); }
});


it('emits the group anchor only after the requested layout is applied', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 10, y: 20 }, width: 120, height: 80, group: { expanded: false } }], edges: [] });
  const applied = vi.fn(); const off = canvas.on('layoutApplied', applied); const request = canvas.requestGroupToggle('g')!; const graph = canvas.getSnapshot();
  expect(canvas.applyGroupLayout(request, { ...graph, nodes: graph.nodes.map(node => ({ ...node, position: { x: 60, y: 70 }, group: { expanded: true } })) })).toBe(true);
  expect(applied).toHaveBeenCalledWith({ first: true, fallback: false, anchor: 'g' }); off(); canvas.destroy(); host.remove();
});
