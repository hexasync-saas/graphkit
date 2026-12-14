// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function event(type: string, id: number, x = 0): MouseEvent {
  const result = new MouseEvent(type, { bubbles: true, button: 0, clientX: x });
  Object.defineProperty(result, 'pointerId', { value: id }); return result;
}
function setup() {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { traceOnSelect: true, jumps: false });
  canvas.trace('a', { direction: 'both', depth: 1 });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const pane = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  return { host, canvas, node, pane };
}
for (const moved of [false, true]) it(`suppresses the same node gesture but accepts the next pane gesture with pending timers, moved=${moved}`, () => {
  const { host, canvas, node, pane } = setup(); vi.useFakeTimers();
  try {
    node.dispatchEvent(event('pointerdown', 1)); if (moved) node.dispatchEvent(event('pointermove', 1, 20)); node.dispatchEvent(event('pointerup', 1, moved ? 20 : 0));
    pane.dispatchEvent(event('click', 1)); expect(node.dataset.traced).toBe('true');
    pane.dispatchEvent(event('pointerdown', 1)); pane.dispatchEvent(event('pointerup', 1)); pane.dispatchEvent(event('click', 1));
    expect(node.dataset.traced).toBeUndefined();
  } finally { vi.useRealTimers(); canvas.destroy(); host.remove(); }
});
it('does not suppress a fresh pane gesture after node pointer cancellation', () => {
  const { host, canvas, node, pane } = setup(); vi.useFakeTimers();
  try {
    node.dispatchEvent(event('pointerdown', 1)); node.dispatchEvent(event('pointercancel', 1));
    pane.dispatchEvent(event('pointerdown', 1)); pane.dispatchEvent(event('pointerup', 1)); pane.dispatchEvent(event('click', 1));
    expect(node.dataset.traced).toBeUndefined();
  } finally { vi.useRealTimers(); canvas.destroy(); host.remove(); }
});
it('distinguishes a second pointer pane gesture from the prior node pointer', () => {
  const { host, canvas, node, pane } = setup(); vi.useFakeTimers();
  try {
    node.dispatchEvent(event('pointerdown', 1)); node.dispatchEvent(event('pointerup', 1));
    pane.dispatchEvent(event('pointerdown', 2)); pane.dispatchEvent(event('pointerup', 2)); pane.dispatchEvent(event('click', 2));
    expect(node.dataset.traced).toBeUndefined();
  } finally { vi.useRealTimers(); canvas.destroy(); host.remove(); }
});
it('does not suppress a keyboard-origin pane click while a node gesture timer is pending', () => {
  const { host, canvas, node, pane } = setup(); vi.useFakeTimers();
  try {
    node.dispatchEvent(event('pointerdown', 1)); node.dispatchEvent(event('pointerup', 1));
    pane.dispatchEvent(event('click', -1)); expect(node.dataset.traced).toBeUndefined();
  } finally { vi.useRealTimers(); canvas.destroy(); host.remove(); }
});
it('retains the first pointer suppression while another pointer completes a pane gesture', () => {
  const { host, canvas, node, pane } = setup(); vi.useFakeTimers();
  try {
    node.dispatchEvent(event('pointerdown', 1)); node.dispatchEvent(event('pointerup', 1));
    pane.dispatchEvent(event('pointerdown', 2)); pane.dispatchEvent(event('pointerup', 2)); pane.dispatchEvent(event('click', 2));
    expect(node.dataset.traced).toBeUndefined(); canvas.trace('a', { direction: 'both', depth: 1 });
    pane.dispatchEvent(event('click', 1)); expect(node.dataset.traced).toBe('true');
  } finally { vi.useRealTimers(); canvas.destroy(); host.remove(); }
});
