// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

it.each([false, true])('leaves cancelled custom handle pointer and click events to the host (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let button!: HTMLButtonElement;
  registry.register('handle', 'custom', container => {
    button = document.createElement('button'); button.textContent = 'Details'; container.append(button);
    return { update() {}, dispose() {} };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right', type: 'custom' }] }], edges: [] }, { renderers: registry, controlled: { edges: controlled } });
  const pointerBubbled = vi.fn(); const clickBubbled = vi.fn();
  host.addEventListener('pointerdown', pointerBubbled); host.addEventListener('click', clickBubbled);
  const cancel = (event: Event) => event.preventDefault();
  button.addEventListener('pointerdown', cancel); button.addEventListener('click', cancel);
  try {
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    Object.defineProperty(down, 'pointerId', { value: 1 }); button.dispatchEvent(down);
    expect(canvas.getConnectionState()).toBeNull(); expect(pointerBubbled).toHaveBeenCalledTimes(1);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()).toBeNull(); expect(clickBubbled).toHaveBeenCalledTimes(1);
    button.removeEventListener('click', cancel);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()?.input).toBe('click'); expect(clickBubbled).toHaveBeenCalledTimes(1);
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('leaves cancelled reconnect pointer and click events to the host (controlled=%s)', controlled => {
  const rect = (x: number, width: number) => ({ x, y: 0, left: x, right: x + width, top: 0, bottom: 20, width, height: 20, toJSON() {} });
  const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const node = this.closest<HTMLElement>('[data-node-id]'); const x = node?.dataset.nodeId === 'b' ? 400 : 0;
    return rect(x + (this.dataset.handleKind === 'source' ? 100 : 0), node ? 100 : 800);
  });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 400, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [{ id: 'ab', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' }] }, { controlled: { edges: controlled }, jumps: false });
  const endpoint = host.querySelector<SVGElement>('[data-reconnect-edge="ab"][data-reconnect-endpoint="target"]')!;
  const pointerBubbled = vi.fn(); const clickBubbled = vi.fn();
  host.addEventListener('pointerdown', pointerBubbled); host.addEventListener('click', clickBubbled);
  const cancel = (event: Event) => event.preventDefault();
  host.addEventListener('pointerdown', cancel, true); host.addEventListener('click', cancel, true);
  try {
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    Object.defineProperty(down, 'pointerId', { value: 1 }); endpoint.dispatchEvent(down);
    expect(canvas.getConnectionState()).toBeNull(); expect(pointerBubbled).toHaveBeenCalledTimes(1);
    endpoint.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()).toBeNull(); expect(clickBubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('click', cancel, true);
    endpoint.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()?.input).toBe('click'); expect(clickBubbled).toHaveBeenCalledTimes(1);
  } finally { canvas.destroy(); host.remove(); geometry.mockRestore(); }
});
