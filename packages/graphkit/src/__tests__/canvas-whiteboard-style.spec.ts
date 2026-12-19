// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

it('renders a whiteboard stroke without the default node card around it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('node', 'whiteboard-freehand', () => ({ update() {}, dispose() {} }));
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'stroke', type: 'whiteboard-freehand', label: 'Stroke', position: { x: 10, y: 20 }, width: 80, height: 60 }], edges: [] }, { renderers });
  const node = host.querySelector<HTMLElement>('[data-node-id="stroke"]')!;
  expect(node.style.backgroundColor).toBe('transparent'); expect(node.style.backgroundImage).toBe('none');
  expect(node.style.borderStyle).toBe('none');
  expect(node.style.padding).toBe('0px');
  canvas.destroy(); host.remove();
});
