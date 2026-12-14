// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../index';
it('routes a zero width node using its actual width', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 0, height: 40 }, { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 40 }], edges: [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }] });
  const path = host.querySelector('[data-edge-id="ab"]')?.getAttribute('d');
  expect(path).toMatch(/^M\s*0(?:\s|,)/);
  canvas.destroy(); host.remove();
});
