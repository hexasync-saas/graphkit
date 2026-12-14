// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const touch = (type: string, id: number, x: number) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x });
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' }, isPrimary: { value: id === 1 } });
  return event;
};

it.each([false, true])('handles the secondary touch with controlled=%s', controlled => {
  const host = document.createElement('div'); document.body.append(host); const proposals: { zoom: number }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { controlled, request: next => { proposals.push(next); return 'defer'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  root.dispatchEvent(touch('pointerdown', 1, 100)); root.dispatchEvent(touch('pointerdown', 2, 200)); root.dispatchEvent(touch('pointermove', 2, 250));
  expect(proposals.some(view => view.zoom > 1)).toBe(true);
  if (controlled) expect(canvas.getViewport().zoom).toBe(1);
  root.dispatchEvent(touch('pointerup', 2, 250)); root.dispatchEvent(touch('pointerup', 1, 100)); canvas.destroy(); host.remove();
});

it('cancels an active pinch when pinch is disabled at runtime', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const phases: string[] = []; canvas.on('viewport', event => phases.push(event.type));
  root.dispatchEvent(touch('pointerdown', 1, 100)); root.dispatchEvent(touch('pointerdown', 2, 200));
  canvas.setNavigationGestures({ zoomOnPinch: false }); const before = canvas.getViewport();
  root.dispatchEvent(touch('pointermove', 2, 250)); expect(canvas.getViewport()).toEqual(before); expect(phases).toContain('cancel');
  canvas.destroy(); host.remove();
});
