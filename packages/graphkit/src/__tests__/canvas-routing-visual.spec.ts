// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowRotatedRouteVisual } from '../routing/rotated-clearance.js';
import { createWorkflowRotatedGeometry } from '../routing/rotated-geometry.js';

const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 60, height: 40 }, { id: 'o', label: 'Obstacle', position: { x: 120, y: -10 }, width: 100, height: 40 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 60, height: 40 }];

it('applies host-owned rotated visual geometry to obstacle clearance', () => {
  const host = document.createElement('div'); document.body.append(host);
  const visual = createWorkflowRotatedRouteVisual({ x: 120, y: -10, width: 100, height: 40 }, 45, 'diamond');
  const canvas = createWorkflowCanvas(host, { nodes, edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false, routing: { measureNodeGeometry: (node, geometry) => node.id === 'o' ? { outline: { x: 0, y: 0, width: geometry.width, height: geometry.height }, visual } : undefined } });
  try {
    const route = canvas.getEdgeRoute('e')!; if (route.clear) expect(visual.clearance.intersects(route.geometry)).toBe(false); expect(canvas.getConservativeRoutingNodes()).toEqual([]);
    const bounds = createWorkflowRotatedGeometry({ x: 120, y: -10, width: 100, height: 40 }, 45, 'diamond').bounds;
    expect(canvas.getNodeVisualBounds('o')).toEqual(bounds);
    expect(canvas.isNodeVisualIntersecting('o', { x: bounds.x + 0.1, y: bounds.y + bounds.height - 1.1, width: 1, height: 1 })).toBe(false);
    expect(canvas.isNodeVisualIntersecting('o', { x: 169, y: 9, width: 2, height: 2 })).toBe(true);
  }
  finally { canvas.destroy(); host.remove(); }
});

it('reports conservative ellipse precision asynchronously without blocking graph rendering', async () => {
  const host = document.createElement('div'); document.body.append(host); const advisory = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes, edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false, routing: { onPrecisionAdvisory: advisory, measureNodeGeometry: (node, geometry) => node.id === 'o' ? { outline: { x: 0, y: 0, width: geometry.width, height: geometry.height }, visual: createWorkflowRotatedRouteVisual(geometry, 45, 'ellipse') } : undefined } });
  try { expect(canvas.getConservativeRoutingNodes()).toEqual(['o']); expect(canvas.getEdgeRoute('e')).toBeDefined(); await Promise.resolve(); await Promise.resolve(); expect(advisory).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'o' })); }
  finally { canvas.destroy(); host.remove(); }
});

it('reports a reentrant visual predicate error without overwriting host state or reporting stale routes clear', () => {
  const host = document.createElement('div'); document.body.append(host); let canvas!: ReturnType<typeof createWorkflowCanvas>; let armed = false;
  const canvasOptions: Parameters<typeof createWorkflowCanvas>[2] = { jumps: false, routing: { measureNodeGeometry: (node, geometry) => {
    if (node.id !== 'o') return undefined; const original = createWorkflowRotatedRouteVisual(geometry, 45, 'rect');
    return { outline: { x: 0, y: 0, width: geometry.width, height: geometry.height }, visual: { ...original, clearance: { ...original.clearance, intersects: value => { if (armed) { armed = false; canvas.graphState.updateNode('b', { label: 'Host update' }); } return original.clearance.intersects(value); } } } };
  } } };
  canvas = createWorkflowCanvas(host, { nodes, edges: [{ id: 'e', source: 'a', target: 'b' }] }, canvasOptions);
  try { armed = true; expect(() => canvas.updateNodeInternals('o')).toThrow(/graph changed/i); expect(canvas.graphState.getNode('b')!.label).toBe('Host update'); expect(canvas.getEdgeRoute('e')?.clear).toBe(false); }
  finally { canvas.destroy(); host.remove(); }
});
