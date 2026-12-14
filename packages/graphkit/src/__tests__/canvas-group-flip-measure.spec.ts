// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
afterEach(() => document.body.replaceChildren());
function setup() {
  const host = document.createElement('div'); document.body.append(host);
  const nodes: WorkflowCanvasNode[] = [
    { id: 'g', label: 'Group', position: { x: 30, y: 40 }, width: 100, height: 60, group: { expanded: false } },
    { id: 'child', label: 'Child', position: { x: 10, y: 10 }, parentId: 'g', width: 40, height: 20 },
    { id: 'outside', label: 'Outside', position: { x: 500, y: 50 } },
    { id: 'hidden', label: 'Hidden', position: { x: 300, y: 0 }, hidden: true },
  ];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] });
  const next = { nodes: nodes.map(node => node.id === 'g' ? { ...node, group: { expanded: true } } : node), edges: [] };
  return { host, canvas, next };
}
it('captures visible positions, uses host measurement and detects graph changes or disposal', () => {
  const { canvas, next } = setup(); const measureHeader = vi.fn((_node: Readonly<WorkflowCanvasNode>, size: Readonly<{width: number; height: number}>) => ({ x: size.width / 10, y: 4 }));
  const lease = canvas.prepareGroupFlipLayout(next, ['g'], { measureHeader });
  expect([...lease.plan.pinned]).toEqual(['outside']); expect(lease.plan.headerAnchors.get('g')).toEqual({ x: 40, y: 44 });
  expect(lease.headerOffset(next.nodes[0]!, { width: 200, height: 80 })).toEqual({ x: 20, y: 4 }); expect(lease.isCurrent()).toBe(true);
  canvas.setGraph({ ...next, nodes: next.nodes.map(node => node.id === 'outside' ? { ...node, label: 'Changed' } : node) });
  expect(lease.isCurrent()).toBe(false); expect(() => lease.headerOffset(next.nodes[0]!, { width: 200, height: 80 })).toThrow(/stale/);
  lease.dispose(); canvas.destroy();
});
it('reports unmeasurable built-in headers without a host fallback and rejects bad host results', () => {
  const { canvas, next } = setup(); expect(() => canvas.prepareGroupFlipLayout(next, ['g'])).toThrow(/measur/i);
  expect(() => canvas.prepareGroupFlipLayout(next, ['g'], { measureHeader: () => ({ x: NaN, y: 0 }) })).toThrow(/Invalid host/);
  expect(() => canvas.prepareGroupFlipLayout(next, ['g'], { measureHeader: () => { canvas.destroy(); return { x: 0, y: 0 }; } })).toThrow(/stale/);
});
it('observes external measurement invalidation without mutating graph on rejection', () => {
  const { canvas, next } = setup(); let valid = true; const before = canvas.getSnapshot();
  const lease = canvas.prepareGroupFlipLayout(next, ['g'], { measureHeader: () => ({ x: 0, y: 0 }), isCurrent: () => valid });
  valid = false; expect(lease.isCurrent()).toBe(false); expect(canvas.getSnapshot()).toEqual(before); lease.dispose(); canvas.destroy();
});

it('uses the host measurement for an actual custom group renderer and preserves its lifecycle', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); const dispose = vi.fn();
  registry.register('node', 'custom-group', container => { container.textContent = 'Custom header'; return { update() {}, dispose }; });
  const nodes: WorkflowCanvasNode[] = [{ id: 'g', type: 'custom-group', label: 'Group', position: { x: 30, y: 40 }, width: 100, height: 60, group: { expanded: false } }];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { renderers: registry });
  const next = { nodes: [{ ...nodes[0]!, group: { expanded: true } }], edges: [] };
  expect(() => canvas.prepareGroupFlipLayout(next, ['g'])).toThrow(/host measurement/i);
  const lease = canvas.prepareGroupFlipLayout(next, ['g'], { measureHeader: (_node, size) => ({ x: size.width / 10, y: 2 }) });
  expect(lease.plan.headerAnchors.get('g')).toEqual({ x: 40, y: 42 });
  expect(lease.headerOffset(next.nodes[0]!, { width: 200, height: 80 })).toEqual({ x: 20, y: 2 });
  lease.dispose(); expect(dispose).not.toHaveBeenCalled(); canvas.destroy(); expect(dispose).toHaveBeenCalledOnce();
});
