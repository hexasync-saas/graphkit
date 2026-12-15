// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'ab', source: 'a', target: 'b', type: 'custom' }] };
it('maintains custom interaction geometry through updates, clear and renderer disposal without changing the route', () => {
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let set!: NonNullable<WorkflowCanvasRendererContext['commands']['setEdgeInteractionPath']>;
  const unregister = renderers.register('edge', 'custom', (_container, context) => { set = context.commands.setEdgeInteractionPath!; set('M20 20 L20 160'); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { renderers });
  const hit = host.querySelector<SVGPathElement>('[data-edge-hit=ab]')!; const route = canvas.getEdgeRoute('ab')!.path;
  expect(hit.getAttribute('d')).toBe('M20 20 L20 160'); expect(canvas.getEdgeRoute('ab')!.path).toBe(route);
  canvas.setGraph({ ...graph, edges: [{ ...graph.edges[0]!, label: 'updated' }] }); expect(hit.getAttribute('d')).toBe('M20 20 L20 160');
  expect(set(null)).toBe(true); expect(hit.getAttribute('d')).toBe(route); expect(set('M30 30 L40 40')).toBe(true);
  unregister(); expect(hit.getAttribute('d')).toBe(route); expect(set('M1 1 L2 2')).toBe(false); canvas.destroy(); host.remove();
});
it('keeps the latest interaction path across a reentrant graph update from the renderer', () => {
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let canvas: WorkflowCanvas | undefined; let reentered = false;
  renderers.register('edge', 'custom', (_container, context) => { context.commands.setEdgeInteractionPath!('M1 1 L2 2'); return { update(next) { const state = next.state as { label?: string }; next.commands.setEdgeInteractionPath!(state.label === 'inner' ? 'M50 50 L60 60' : 'M10 10 L20 20'); if (state.label === 'outer' && !reentered) { reentered = true; canvas!.graphState.updateEdge('ab', { label: 'inner' }); } }, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host); canvas = createWorkflowCanvas(host, graph, { renderers });
  canvas.setGraph({ ...graph, edges: [{ ...graph.edges[0]!, label: 'outer' }] });
  expect(canvas.graphState.getEdge('ab')?.label).toBe('inner'); expect(host.querySelector('[data-edge-hit=ab]')?.getAttribute('d')).toBe('M50 50 L60 60'); canvas.destroy(); host.remove();
});
it('rolls back a path published by a renderer that fails while mounting', () => {
  const failures = vi.fn(); const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failures);
  renderers.register('edge', 'custom', (_container, context) => { context.commands.setEdgeInteractionPath!('M5 5 L6 6'); throw new Error('mount failed'); });
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { renderers });
  expect(failures).toHaveBeenCalled(); expect(host.querySelector('[data-edge-hit=ab]')?.getAttribute('d')).toBe(canvas.getEdgeRoute('ab')!.path); canvas.destroy(); host.remove();
});
