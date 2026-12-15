// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('applies a finite minimap zoom without overflowing when no zoom clamp is needed', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { minimap: { autoHide: false } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 1.6e308 }, clientHeight: { value: 100 } });
  try {
    canvas.setViewport({ x: -8e307, y: 0, zoom: 1 });
    host.querySelector<HTMLElement>('.graphkit-minimap')!.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    expect(canvas.getViewport().zoom).toBe(1.2); expect(canvas.getViewport().x / 1e308).toBeCloseTo(-1.12);
  } finally { canvas.destroy(); host.remove(); }
});
