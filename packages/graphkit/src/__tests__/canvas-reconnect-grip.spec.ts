// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode, type WorkflowCanvasOptions } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
const node = (id: string, x: number, y: number, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: id, position: { x, y }, width: 200, height: 80, ...extra });
const edge = (extra: Partial<WorkflowCanvasEdge> = {}): WorkflowCanvasEdge => ({ id: 'e', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left', ...extra });
const mount = (nodes: WorkflowCanvasNode[], edges: WorkflowCanvasEdge[], options: Partial<WorkflowCanvasOptions> = {}) => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false, ...options });
  const grip = (endpoint: 'source' | 'target', id = 'e') => { const circle = host.querySelector(`[data-reconnect-edge="${id}"][data-reconnect-endpoint="${endpoint}"]`)!; return { x: Number(circle.getAttribute('cx')), y: Number(circle.getAttribute('cy')) }; };
  return { canvas, grip };
};
const inside = (point: { x: number; y: number }, box: WorkflowCanvasNode, dx = 0, dy = 0) => point.x > box.position.x + dx && point.x < box.position.x + dx + box.width! && point.y > box.position.y + dy && point.y < box.position.y + dy + box.height!;

it('keeps both default grips of a loop-back edge out from under its nodes', () => {
  const nodes = [node('a', 400, 0), node('b', 0, 0)]; const { canvas, grip } = mount(nodes, [edge()]); const route = canvas.getEdgeRoute('e')!;
  for (const endpoint of ['source', 'target'] as const) { for (const item of nodes) expect(inside(grip(endpoint), item)).toBe(false); }
  expect(grip('source')).toEqual({ x: route.source.x + 20, y: route.source.y }); expect(grip('target')).toEqual({ x: route.target.x - 20, y: route.target.y });
  canvas.destroy();
});
it('keeps grips clear for nodes inside a group', () => {
  const nodes = [node('g', 100, 50, { group: { expanded: true }, width: 900, height: 300 }), node('a', 500, 100, { parentId: 'g' }), node('b', 50, 100, { parentId: 'g' })];
  const { canvas, grip } = mount(nodes, [edge()]);
  for (const endpoint of ['source', 'target'] as const) for (const item of nodes.slice(1)) expect(inside(grip(endpoint), item, 100, 50)).toBe(false);
  canvas.destroy();
});
it('leaves an edge between a group and its child on its route: the edge paints above the frame', () => {
  const nodes = [node('a', 0, 0, { group: { expanded: true }, width: 900, height: 300 }), node('b', 500, 100, { parentId: 'a' })];
  const { canvas, grip } = mount(nodes, [edge({ sourcePort: 'left', targetPort: 'left' })]); const route = canvas.getEdgeRoute('e')!;
  const target = grip('target'); expect(Math.hypot(target.x - route.target.x, target.y - route.target.y)).toBeGreaterThanOrEqual(20);
  expect(inside(target, nodes[0]!)).toBe(true); expect(target).not.toEqual({ x: route.target.x - 20, y: route.target.y });
  canvas.destroy();
});
it('keeps the source-style anchors of a loop-back edge one radius outside the port', () => {
  const { canvas, grip } = mount([node('a', 400, 0), node('b', 0, 0)], [edge()], { reconnectAnchorMode: 'vue-flow', reconnectRadius: 10 }); const route = canvas.getEdgeRoute('e')!;
  expect(grip('source')).toEqual({ x: route.source.x + 10, y: route.source.y }); expect(grip('target')).toEqual({ x: route.target.x - 10, y: route.target.y });
  canvas.destroy();
});
