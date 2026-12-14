// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowOverlayRenderer } from '../overlay-renderer.js';
import { createWorkflowNodeToolbar, type WorkflowNodeToolbarContext, type WorkflowNodeToolbarPlacement } from '../node-toolbar.js';

it('anchors to source-style node bounds and keeps offset and content screen-sized at every zoom', () => {
  const scene = document.createElement('div'); document.body.append(scene); const overlay = createWorkflowOverlayRenderer<WorkflowNodeToolbarContext<string>>(scene); const toolbar = createWorkflowNodeToolbar(overlay); const update = vi.fn(), dispose = vi.fn();
  const initial: WorkflowNodeToolbarPlacement = { nodes: [{ id: 'a', bounds: { x: 100, y: 50, width: 80, height: 40 }, selected: true, zIndex: 5 }], selectedCount: 1, zoom: 2 };
  toolbar.mount('a', 'toolbar', container => { container.append(document.createElement('button')); return { update, dispose }; }, 'first', initial);
  const wrapper = scene.querySelector<HTMLElement>('[data-workflow-control-owner="a"]')!; const content = wrapper.querySelector('button')!.parentElement!;
  expect(wrapper.hidden).toBe(false); expect(wrapper.style.left).toBe('140px'); expect(wrapper.style.top).toBe('45px'); expect(wrapper.style.zIndex).toBe('6'); expect(content.style.transform).toBe('scale(0.5) translate(-50%, -100%)');
  toolbar.update('a', 'toolbar', 'next', { ...initial, nodes: [...initial.nodes, { id: 'b', bounds: { x: 200, y: 100, width: 20, height: 20 } }], position: 'right', align: 'end', zoom: .5, visible: true });
  expect(wrapper.hidden).toBe(false); expect(wrapper.style.left).toBe('240px'); expect(wrapper.style.top).toBe('120px'); expect(content.style.transform).toBe('scale(2) translate(0%, -100%)'); expect(update).toHaveBeenCalledWith('next');
  toolbar.update('a', 'toolbar', 'next', { ...initial, selectedCount: 2 }); expect(wrapper.hidden).toBe(true);
  toolbar.update('a', 'toolbar', 'next', { ...initial, position: 'bottom', align: 'start' }); expect(wrapper.style.left).toBe('100px'); expect(wrapper.style.top).toBe('95px'); expect(content.style.transform).toBe('scale(0.5) translate(0%, 0%)');
  toolbar.update('a', 'toolbar', 'next', { ...initial, position: 'left', align: 'center' }); expect(wrapper.style.left).toBe('95px'); expect(wrapper.style.top).toBe('70px');
  expect(toolbar.remove('a', 'toolbar')).toBe(true); expect(dispose).toHaveBeenCalledOnce(); overlay.destroy(); scene.remove();
});

it('handles missing nodes, explicit visibility, invalid geometry and focused controls', () => {
  const scene = document.createElement('div'), fallback = document.createElement('button'); document.body.append(scene, fallback); const overlay = createWorkflowOverlayRenderer<WorkflowNodeToolbarContext<string>>(scene, { focusFallback: () => fallback }); const toolbar = createWorkflowNodeToolbar(overlay); const update = vi.fn();
  const p: WorkflowNodeToolbarPlacement = { nodes: [{ id: 'a', bounds: { x: 1, y: 2, width: 20, height: 30 }, selected: true }], selectedCount: 1, zoom: 1 };
  toolbar.mount('a', 'toolbar', container => { container.append(document.createElement('button')); return { update, dispose() {} }; }, '', p); const wrapper = scene.querySelector<HTMLElement>('[data-workflow-control-owner="a"]')!; scene.querySelector('button')!.focus();
  expect(() => toolbar.update('a', 'toolbar', '', { ...p, zoom: 0 })).toThrow(TypeError); expect(update).not.toHaveBeenCalled();
  toolbar.update('a', 'toolbar', '', { ...p, nodes: [], visible: true }); expect(wrapper.hidden).toBe(true); expect(document.activeElement).toBe(fallback);
  toolbar.update('a', 'toolbar', '', { ...p, nodes: [{ ...p.nodes[0]!, selected: false }], visible: true }); expect(wrapper.hidden).toBe(false);
  overlay.destroy(); scene.remove(); fallback.remove();
});
