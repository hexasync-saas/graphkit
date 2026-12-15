// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowOverlayRenderer } from '../overlay-renderer.js';
import { createWorkflowEdgeToolbar } from '../edge-toolbar.js';

it('keeps host content positioned and screen sized as edge geometry, zoom and selection change', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const overlay = createWorkflowOverlayRenderer<{ value: string; placement: import('../edge-toolbar.js').WorkflowEdgeToolbarPlacement }>(scene);
  const toolbar = createWorkflowEdgeToolbar<string>(overlay); const dispose = vi.fn(); const update = vi.fn();
  toolbar.mount('edge', 'toolbar', (container, label) => { const button = document.createElement('button'); button.textContent = label; container.append(button); return { update, dispose }; }, 'Edit', { x: 100, y: 20, zoom: 2, selected: false, zIndex: 5 });
  const wrapper = scene.querySelector<HTMLElement>('[data-workflow-control-owner="edge"]')!;
  const content = wrapper.querySelector('button')!.parentElement!;
  expect(wrapper.hidden).toBe(true); expect(wrapper.style.left).toBe('100px'); expect(wrapper.style.zIndex).toBe('6');
  expect(content.style.transform).toBe('scale(0.5) translate(-50%, -50%)');
  expect(toolbar.update('edge', 'toolbar', 'Save', { x: 130, y: 45, zoom: .5, selected: true, alignX: 'right', alignY: 'top' })).toBe(true);
  expect(wrapper.hidden).toBe(false); expect(wrapper.style.left).toBe('130px'); expect(wrapper.style.top).toBe('45px');
  expect(content.style.transform).toBe('scale(2) translate(-100%, 0%)'); expect(update).toHaveBeenCalledWith('Save');
  toolbar.update('edge', 'toolbar', 'Save', { x: 130, y: 45, zoom: 1, selected: true, visible: false }); expect(wrapper.hidden).toBe(true);
  expect(toolbar.remove('edge', 'toolbar')).toBe(true); expect(dispose).toHaveBeenCalledTimes(1); overlay.destroy(); scene.remove();
});

it('uses overlay focus fallback and rejects invalid geometry before updating content', () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); document.body.append(scene, fallback);
  const overlay = createWorkflowOverlayRenderer<{ value: string; placement: import('../edge-toolbar.js').WorkflowEdgeToolbarPlacement }>(scene, { focusFallback: () => fallback });
  const toolbar = createWorkflowEdgeToolbar<string>(overlay); const update = vi.fn();
  toolbar.mount('edge', 'toolbar', container => { container.append(document.createElement('button')); return { update, dispose() {} }; }, '', { x: 1, y: 2, zoom: 1, selected: true });
  scene.querySelector('button')!.focus();
  expect(() => toolbar.update('edge', 'toolbar', '', { x: 1, y: 2, zoom: 0 })).toThrow(TypeError); expect(update).not.toHaveBeenCalled();
  toolbar.update('edge', 'toolbar', '', { x: 1, y: 2, zoom: 1, visible: false }); expect(document.activeElement).toBe(fallback);
  overlay.destroy(); scene.remove(); fallback.remove();
});

it('accepts the computed label anchor for a large straight edge', async () => {
  const { buildWorkflowEdgeGeometry } = await import('../edge-presentation.js');
  const { label } = buildWorkflowEdgeGeometry('straight', { source: { x: 0, y: 0 }, target: { x: 1e200, y: 0 }, sourceSide: 'right', targetSide: 'left' });
  const scene = document.createElement('div'); document.body.append(scene);
  const overlay = createWorkflowOverlayRenderer<{ value: string; placement: import('../edge-toolbar.js').WorkflowEdgeToolbarPlacement }>(scene);
  const toolbar = createWorkflowEdgeToolbar<string>(overlay);
  expect(() => toolbar.mount('edge', 'toolbar', () => ({ update() {}, dispose() {} }), '', { ...label, zoom: 1, selected: true })).not.toThrow();
  expect(scene.querySelector('[data-workflow-control-owner="edge"]')).not.toBeNull();
  overlay.destroy(); scene.remove();
});
