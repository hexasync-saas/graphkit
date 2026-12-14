// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';
import type { createWorkflowOverlayRenderer } from '../overlay-renderer.js';

type Context = { label: string };
type Renderer = ReturnType<typeof createWorkflowOverlayRenderer<Context>>;
/** Public contract under integration: a canvas creates and owns each adapter. */
const makeOverlay = (canvas: WorkflowCanvas): Renderer => (canvas as WorkflowCanvas & { createOverlayRenderer(): Renderer }).createOverlayRenderer();
const placement = { bounds: { x: 40, y: 50, width: 120, height: 30 }, zIndex: 5 };
const graph = { nodes: [{ id: 'a', label: 'Alpha', position: { x: 10, y: 10 } }], edges: [] };

it('mounts, updates and removes host content with focus fallback and no graph mutation', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph);
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const before = canvas.getSnapshot(); const viewport = canvas.getViewport();
  const overlay = makeOverlay(canvas); const dispose = vi.fn(); const hit = vi.fn();
  overlay.mount('a', 'toolbar', (container, initial) => {
    const button = document.createElement('button'); button.textContent = initial.label; button.addEventListener('click', hit); container.append(button);
    return { update(next) { button.textContent = next.label; }, dispose };
  }, { label: 'Edit' }, placement);
  const button = host.querySelector<HTMLButtonElement>('[data-workflow-control-key="toolbar"] button')!; expect(button.textContent).toBe('Edit');
  button.click(); expect(hit).toHaveBeenCalledOnce(); button.focus();
  expect(overlay.update('a', 'toolbar', { label: 'Updated' }, { ...placement, bounds: { ...placement.bounds, x: 80 } })).toBe(true);
  expect(button.textContent).toBe('Updated'); expect(document.activeElement).toBe(button);
  expect(overlay.remove('a', 'toolbar')).toBe(true); expect(dispose).toHaveBeenCalledOnce();
  expect(root.contains(document.activeElement)).toBe(true); expect(canvas.getSnapshot()).toEqual(before); expect(canvas.getViewport()).toEqual(viewport);
  canvas.destroy(); host.remove();
});

it('cleans up adapters on canvas destroy and keeps two canvases independent', () => {
  const first = document.createElement('div'), second = document.createElement('div'); document.body.append(first, second);
  const a = createWorkflowCanvas(first, graph), b = createWorkflowCanvas(second, graph); const firstOverlay = makeOverlay(a), extraOverlay = makeOverlay(a), secondOverlay = makeOverlay(b);
  const firstDispose = vi.fn(), extraDispose = vi.fn(), secondDispose = vi.fn();
  firstOverlay.mount('a', 'toolbar', container => { container.textContent = 'First'; return { update() {}, dispose: firstDispose }; }, { label: 'First' }, placement);
  extraOverlay.mount('a', 'toolbar', container => { container.textContent = 'Extra'; return { update() {}, dispose: extraDispose }; }, { label: 'Extra' }, placement);
  secondOverlay.mount('a', 'toolbar', container => { container.textContent = 'Second'; return { update() {}, dispose: secondDispose }; }, { label: 'Second' }, placement);
  a.destroy(); expect(firstDispose).toHaveBeenCalledOnce(); expect(extraDispose).toHaveBeenCalledOnce(); expect(secondDispose).not.toHaveBeenCalled();
  expect(second.textContent).toContain('Second'); expect(first.querySelector('[data-workflow-control-key="toolbar"]')).toBeNull();
  b.destroy(); expect(secondDispose).toHaveBeenCalledOnce(); first.remove(); second.remove();
});

it('disposes a removed overlay exactly once when focus fallback destroys the canvas', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph); const overlay = makeOverlay(canvas); const dispose = vi.fn();
  overlay.mount('a', 'toolbar', container => { const button = document.createElement('button'); container.append(button); return { update() {}, dispose }; }, { label: 'Edit' }, placement);
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  node.addEventListener('focus', () => canvas.destroy(), { once: true });
  host.querySelector<HTMLButtonElement>('[data-workflow-control-key="toolbar"] button')!.focus();
  expect(overlay.remove('a', 'toolbar')).toBe(true); expect(dispose).toHaveBeenCalledOnce();
  expect(host.querySelector('.graphkit-canvas')).toBeNull(); host.remove();
});

it('uses graph z levels for host overlays as graph and overlay levels change', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...graph.nodes[0]!, zIndex: 100 }], edges: [] }, { zIndexMode: 'manual' });
  const overlay = canvas.createOverlayRenderer();
  overlay.mount('a', 'toolbar', container => { container.textContent = 'Edit'; return { update() {}, dispose() {} }; }, null, { ...placement, zIndex: 5.5 });
  const node = host.querySelector<HTMLElement>('[data-node-id=a]')!; const wrapper = host.querySelector<HTMLElement>('[data-workflow-control-key=toolbar]')!;
  expect(Number(wrapper.style.zIndex)).toBeLessThan(Number(node.style.zIndex));
  overlay.update('a', 'toolbar', null, { ...placement, zIndex: 101.5 });
  expect(Number(wrapper.style.zIndex)).toBeGreaterThan(Number(node.style.zIndex));
  canvas.setGraph({ nodes: [{ ...graph.nodes[0]!, zIndex: 100 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, zIndex: 50 }], edges: [] });
  expect(Number(wrapper.style.zIndex)).toBeGreaterThan(Number(node.style.zIndex));
  canvas.setGraph({ nodes: [{ id: 'b', label: 'B', position: { x: 300, y: 0 }, zIndex: 50 }], edges: [] });
  expect(wrapper.isConnected).toBe(true); overlay.remove('a', 'toolbar'); expect(wrapper.isConnected).toBe(false);
  canvas.destroy(); host.remove();
});

it('allows opt-in blank-area pass-through without changing the default policy', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph);
  const standard = canvas.createOverlayRenderer(); const passThrough = canvas.createOverlayRenderer({ passThrough: true });
  const factory = (container: HTMLElement) => { const button = document.createElement('button'); button.style.pointerEvents = 'auto'; container.append(button); return { update() {}, dispose() {} }; };
  standard.mount('a', 'standard', factory, null, placement); passThrough.mount('a', 'passthrough', factory, null, placement);
  expect(host.querySelector<HTMLElement>('[data-workflow-control-key=standard] > div')!.style.pointerEvents).toBe('auto');
  expect(host.querySelector<HTMLElement>('[data-workflow-control-key=passthrough] > div')!.style.pointerEvents).toBe('none');
  expect(host.querySelector<HTMLButtonElement>('[data-workflow-control-key=passthrough] button')!.style.pointerEvents).toBe('auto');
  canvas.destroy(); host.remove();
});

it('rejects an invalid pass-through policy without attaching an overlay', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph);
  const count = host.querySelectorAll('[data-workflow-controls-overlay]').length;
  expect(() => canvas.createOverlayRenderer({ passThrough: 'yes' as unknown as boolean })).toThrow();
  expect(host.querySelectorAll('[data-workflow-controls-overlay]')).toHaveLength(count);
  canvas.destroy(); host.remove();
});

it('supports an edge-independent HTML label layer with host-owned updates and cleanup', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  const overlay = canvas.createOverlayRenderer<{ text: string }>({ passThrough: true }); const dispose = vi.fn(); const click = vi.fn();
  const place = { bounds: { x: 140, y: 70, width: 100, height: 30 }, zIndex: 2 };
  overlay.mount('independent', 'label', (container, context) => {
    const button = document.createElement('button'); button.textContent = context.text; button.style.pointerEvents = 'auto'; button.addEventListener('click', click); container.append(button);
    return { update(next) { button.textContent = next.text; }, dispose };
  }, { text: 'First' }, place);
  const wrapper = host.querySelector<HTMLElement>('[data-workflow-control-owner="independent"]')!; const button = wrapper.querySelector('button')!;
  expect(wrapper.style.left).toBe('140px'); expect(wrapper.style.top).toBe('70px'); expect(button.parentElement!.style.pointerEvents).toBe('none'); button.click(); expect(click).toHaveBeenCalledOnce();
  canvas.setViewport({ x: 20, y: 30, zoom: 2 }); expect(host.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform).toBe('translate(20px, 30px) scale(2)'); expect(button.style.transform).toBe('');
  canvas.graphState.removeEdge('e'); expect(wrapper.isConnected).toBe(true); expect(dispose).not.toHaveBeenCalled();
  canvas.setGraph({ nodes: [], edges: [] }); expect(wrapper.isConnected).toBe(true); expect(dispose).not.toHaveBeenCalled();
  expect(overlay.update('independent', 'label', { text: 'Updated' }, { ...place, bounds: { ...place.bounds, x: 200 } })).toBe(true); expect(button.textContent).toBe('Updated'); expect(wrapper.style.left).toBe('200px');
  button.focus(); expect(overlay.remove('independent', 'label')).toBe(true); expect(document.activeElement).not.toBe(button); expect(dispose).toHaveBeenCalledOnce(); canvas.destroy(); expect(dispose).toHaveBeenCalledOnce(); host.remove();
});
