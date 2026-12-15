// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('updates the direct chip count without dropping jump links or mutating controlled graph', () => {
  const host = document.createElement('div'); document.body.append(host);
  const options = { jumpThreshold: 100, jumpMaxChips: 0, controlled: { nodes: true } };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }, { id: 'b', label: 'B', position: { x: 1000, y: 0 } }], edges: Array.from({ length: 4 }, (_, i) => ({ id: `e${i}`, source: 'a', target: 'b' })) }, options);
  try {
    const before = canvas.getSnapshot(); const view = canvas.getViewport();
    const group = host.querySelector<HTMLElement>('[data-jump="e1"]')!.closest<HTMLElement>('.graphkit-jump-controls')!;
    const overflow = group.querySelector<HTMLButtonElement>('[data-jump-overflow]')!; expect(overflow.textContent).toBe('+3');
    overflow.focus(); overflow.click(); const entry = group.querySelector<HTMLButtonElement>('[data-jump="e3"]')!; entry.focus();
    entry.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(document.activeElement).toBe(overflow);
    canvas.setJumpMaxChips(Infinity);
    expect(group.querySelector('[data-jump-overflow]')).toBeNull(); expect(group.querySelectorAll('[data-jump]')).toHaveLength(3);
    expect(canvas.getSnapshot()).toEqual(before); expect(canvas.getViewport()).toEqual(view);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the minimap hidden for unmeasured offscreen nodes when measurement holding is enabled', () => {
  let measured = false;
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId && measured ? 100 : 0; });
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId && measured ? 50 : 0; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { routing: { requireMeasured: true } });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { configurable: true, value: 200 }, clientHeight: { configurable: true, value: 100 } });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); expect(host.querySelector<HTMLElement>('.graphkit-minimap')!.hidden).toBe(true);
    measured = true; canvas.updateNodeInternals('a'); expect(host.querySelector<HTMLElement>('.graphkit-minimap')!.hidden).toBe(false);
  } finally { canvas.destroy(); host.remove(); width.mockRestore(); height.mockRestore(); }
});
