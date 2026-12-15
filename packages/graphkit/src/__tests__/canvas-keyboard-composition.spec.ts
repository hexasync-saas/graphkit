// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
afterEach(() => document.body.replaceChildren());
function setup() {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  return { canvas, host, a: host.querySelector<HTMLElement>('[data-node-id="a"]')!, edge: host.querySelector<SVGElement>('[data-edge-hit="e"]')! };
}
function key(target: Element, key: string, options: { composing?: boolean; prevented?: boolean } = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing: options.composing });
  if (options.prevented) event.preventDefault(); target.dispatchEvent(event); return event;
}
it.each([{ composing: true }, { prevented: true }])('does not change node focus or selection while composition or host handling owns input (%o)', flags => {
  const f = setup(); f.a.focus(); key(f.a, 'End', flags); expect(document.activeElement).toBe(f.a);
  key(f.a, ' ', flags); expect(f.canvas.getSelectedNodes()).toEqual([]); f.canvas.destroy();
});
it.each([{ composing: true }, { prevented: true }])('does not select an edge while composition or host handling owns input (%o)', flags => {
  const f = setup(); f.edge.focus(); key(f.edge, ' ', flags); expect(f.canvas.getSelectedEdges()).toEqual([]); f.canvas.destroy();
});
