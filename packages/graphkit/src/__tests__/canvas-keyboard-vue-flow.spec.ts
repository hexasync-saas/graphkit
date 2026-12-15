// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasOptions } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
function mount(options: WorkflowCanvasOptions = {}) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 10, y: 20 }, selected: true },
    { id: 'b', label: 'B', position: { x: 100, y: 100 }, selected: true },
    { id: 'c', label: 'C', position: { x: 200, y: 100 } },
  ], edges: [] }, { ...options, accessibility: { keyboardMode: 'vue-flow', ...options.accessibility } });
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const key = (target: HTMLElement, key: string, shiftKey = false) => { target.focus(); target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })); };
  const positions = () => canvas.graphState.getSnapshot().nodes.map(n => n.position);
  return { canvas, root, node, key, positions };
}
it('moves every selected draggable node five units with an arrow', () => {
  const f = mount(); f.key(f.node('a'), 'ArrowRight');
  expect(f.positions()).toEqual([{ x: 15, y: 20 }, { x: 105, y: 100 }, { x: 200, y: 100 }]); f.canvas.destroy();
});
it('uses and applies each snap-grid axis and four grid steps with Shift', () => {
  const f = mount({ snapToGrid: true, snapGrid: [12, 7] }); f.key(f.node('a'), 'ArrowRight');
  expect(f.positions()).toEqual([{ x: 24, y: 21 }, { x: 108, y: 98 }, { x: 200, y: 100 }]);
  f.key(f.node('a'), 'ArrowDown', true);
  expect(f.positions()).toEqual([{ x: 24, y: 49 }, { x: 108, y: 126 }, { x: 200, y: 100 }]); f.canvas.destroy();
});
it('does not move a selection when focus is on the pane or an unselected node', () => {
  const f = mount(); f.key(f.root, 'ArrowRight', true); f.key(f.node('c'), 'ArrowRight', true);
  expect(f.positions()).toEqual([{ x: 10, y: 20 }, { x: 100, y: 100 }, { x: 200, y: 100 }]); f.canvas.destroy();
});
it('keeps controlled positions unchanged while proposing all selected nodes once', () => {
  const proposals: Array<Array<{ x: number; y: number }>> = [];
  const f = mount({ controlled: { nodes: true }, onChange: graph => { proposals.push(graph.nodes.map(n => ({ ...n.position }))); } });
  f.key(f.node('a'), 'ArrowRight');
  expect(f.positions()).toEqual([{ x: 10, y: 20 }, { x: 100, y: 100 }, { x: 200, y: 100 }]);
  expect(proposals).toEqual([[{ x: 15, y: 20 }, { x: 105, y: 100 }, { x: 200, y: 100 }]]); f.canvas.destroy();
});
it('moves a selected parent and child once without double-moving the child', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', group: { expanded: true }, selected: true, position: { x: 10, y: 10 }, width: 300, height: 200 },
    { id: 'child', label: 'Child', parentId: 'g', selected: true, position: { x: 40, y: 40 }, width: 20, height: 20 },
  ], edges: [] }, { accessibility: { keyboardMode: 'vue-flow' } });
  const node = host.querySelector<HTMLElement>('[data-node-id="g"]')!; node.focus();
  node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(canvas.graphState.getSnapshot().nodes.map(n => n.position)).toEqual([{ x: 15, y: 10 }, { x: 40, y: 40 }]); canvas.destroy();
});
it('moves a selected hidden node along with visible selected nodes in Vue Flow mode', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', selected: true, position: { x: 10, y: 20 } },
    { id: 'hidden', label: 'Hidden', selected: true, hidden: true, position: { x: 100, y: 100 } },
  ], edges: [] }, { accessibility: { keyboardMode: 'vue-flow' } });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus();
  node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(canvas.graphState.getSnapshot().nodes.map(n => n.position)).toEqual([{ x: 15, y: 20 }, { x: 105, y: 100 }]); canvas.destroy();
});
it('does not move descendants hidden by a collapsed group', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', selected: true, position: { x: 10, y: 20 } },
    { id: 'g', label: 'Group', group: { expanded: false }, position: { x: 100, y: 0 }, width: 300, height: 200 },
    { id: 'child', label: 'Child', parentId: 'g', selected: true, position: { x: 40, y: 40 }, width: 20, height: 20 },
  ], edges: [] }, { accessibility: { keyboardMode: 'vue-flow' } });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus();
  node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(canvas.graphState.getSnapshot().nodes.map(n => n.position)).toEqual([{ x: 15, y: 20 }, { x: 100, y: 0 }, { x: 40, y: 40 }]); canvas.destroy();
});
it('includes hidden nodes in a controlled proposal and respects their coordinate extent', () => {
  const host = document.createElement('div'); document.body.append(host); const proposals: number[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', selected: true, position: { x: 10, y: 10 }, width: 20, height: 20 },
    { id: 'hidden', label: 'Hidden', selected: true, hidden: true, position: { x: 88, y: 10 }, width: 20, height: 20, extent: [[0, 0], [110, 110]] },
  ], edges: [] }, { controlled: { nodes: true }, accessibility: { keyboardMode: 'vue-flow' }, onChange: graph => { proposals.push(graph.nodes.find(n => n.id === 'hidden')!.position.x); } });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus();
  node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(proposals).toEqual([90]); expect(canvas.graphState.getNode('hidden')!.position.x).toBe(88); canvas.destroy();
});
