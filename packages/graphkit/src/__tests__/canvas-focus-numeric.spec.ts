// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('focuses a visible node when the centered viewport is finite despite intermediate overflow', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 1.6e308, y: 0 }, width: 0, height: 40 }], edges: [] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 1.6e308 }, clientHeight: { value: 600 } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1.2 });
    expect(canvas.focusNode('n')).toBe(true);
    expect(canvas.getViewport().x / 1e308).toBeCloseTo(-1.12);
    expect(document.activeElement).toBe(host.querySelector('[data-node-id="n"]'));
  } finally { canvas.destroy(); host.remove(); }
});
