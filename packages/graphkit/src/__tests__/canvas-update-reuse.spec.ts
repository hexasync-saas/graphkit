// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import * as values from '../graph-value.js';
import { createGraphState, createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasEdge, type WorkflowCanvasGraph, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../index.js';

vi.mock('../graph-value.js', async original => {
  const real = await original<typeof values>(); let copied = 0;
  return { ...real, copyValue: (value: unknown, seen: WeakMap<object, object>, onCopy?: (source: object, target: object) => void) => real.copyValue(value, seen, (source, target) => { copied++; onCopy?.(source, target); }), copiedObjects: () => { const count = copied; copied = 0; return count; } };
});
const copiedObjects = (values as unknown as { copiedObjects(): number }).copiedObjects;
afterEach(() => { document.body.replaceChildren(); });

const graph = (count: number): { nodes: WorkflowCanvasNode[]; edges: WorkflowCanvasEdge[] } => ({
  nodes: Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `Node ${i}`, position: { x: i * 300, y: 0 }, cardLook: { title: `Card ${i}` }, data: { list: [1, 2] } })),
  edges: Array.from({ length: count - 1 }, (_, i) => ({ id: `e${i}`, source: `n${i}`, target: `n${i + 1}` })),
});
const draw = (options: Parameters<typeof createWorkflowCanvas>[2] = {}, shown: WorkflowCanvasGraph = graph(4)) => { const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, shown, options); return { canvas, title: (id: string) => host.querySelector(`[data-node-id="${id}"] [data-card-field="title"]`)! }; };

it('copies only the changed record, not the graph, for one change', () => {
  const work = [20, 80].map(count => { const state = createGraphState(graph(count)); copiedObjects(); state.updateNode('n1', { label: 'Renamed' }); return copiedObjects(); });
  expect(work[1]).toBe(work[0]);
});

it('gives every host its own copy while it keeps unchanged records', () => {
  const state = createGraphState(graph(3), { onChange: draft => { (draft.nodes[0] as { label?: string }).label = 'Written by onChange'; } }); const seen: { nodes: readonly { id: string; data?: unknown }[] }[] = [];
  state.subscribe(snapshot => snapshot, (next, previous) => { seen.push(previous, next); });
  state.subscribeChanges(event => { (event.before.nodes[0] as { label?: string }).label = (event.after.nodes[0] as { label?: string }).label = 'Written by a listener'; });
  state.updateNode('n1', { label: 'Renamed' });
  expect(state.getSnapshot().nodes.map(node => (node as { label?: string }).label)).toEqual(['Node 0', 'Renamed', 'Node 2']);
  const [before, after] = seen; expect(after!.nodes[0]).toBe(before!.nodes[0]); expect(after!.nodes[1]).not.toBe(before!.nodes[1]);
  // Versions of one record share none of their parts.
  expect(after!.nodes[1]!.data).not.toBe(before!.nodes[1]!.data);
});

it('keeps the content of a card until something it shows changes', () => {
  const { canvas, title } = draw(); const [first, second] = [title('n1'), title('n2')];
  canvas.graphState.updateNode('n1', { cardLook: { title: 'Changed' } });
  expect(title('n1')).not.toBe(first); expect(title('n1').textContent).toBe('Changed'); expect(title('n2')).toBe(second);
  canvas.graphState.updateNode('n2', { height: 90 }); expect(title('n2')).not.toBe(second); canvas.destroy();
});

it('still tells a host icon renderer about every update', () => {
  const update = vi.fn(); const shown = graph(3); for (const node of shown.nodes) node.cardLook = { title: 'Card', icon: 'i' };
  const { canvas } = draw({ cardIconRenderer: () => ({ update, dispose() {} }) }, shown); update.mockClear();
  canvas.graphState.updateNode('n1', { label: 'Renamed' });
  expect(new Set(update.mock.calls.map(([context]) => context.node.id))).toEqual(new Set(['n0', 'n1', 'n2'])); canvas.destroy();
});

it('reads a node size with the container of its content in place', () => {
  const sizes: number[] = []; const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(error => { throw error; });
  renderers.register('node', 'host', (_container, context) => { sizes.push(context.geometry.width); return { update() {}, dispose() {} }; });
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.querySelector('[data-renderer-node]') ? 120 : 100; });
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  const { canvas } = draw({ renderers }, { nodes: [{ id: 'a', label: 'A', type: 'host', position: { x: 0, y: 0 } }], edges: [] });
  expect(sizes).toEqual([120]); canvas.destroy(); width.mockRestore(); height.mockRestore();
});
