// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.documentElement.style.removeProperty('--bh-breakpoint-lg'); document.documentElement.style.removeProperty('--bh-breakpoint-xl'); document.body.replaceChildren(); });
const tokens = () => { document.documentElement.style.setProperty('--bh-breakpoint-lg', '1024px'); document.documentElement.style.setProperty('--bh-breakpoint-xl', '1440px'); };
const graph = () => ({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] });
const form = () => ({ update() {}, destroy() {} });

it('exposes measured desktop panel inset without changing the canvas graph', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1200); const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph(), { panel: { mount: form } });
  const wrapper = host.querySelector<HTMLElement>('[data-workflow-panel-split]')!; const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px'); vi.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue({ width: 900 } as DOMRect); vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ width: 600 } as DOMRect);
  const inset = vi.fn(); canvas.on('panelInset', inset); expect(canvas.openPanel('a')).toBe(true); expect(inset).toHaveBeenLastCalledWith(300); expect(canvas.getPanelInset()).toBe(300); expect(canvas.getSnapshot().nodes[0]?.id).toBe('a');
  canvas.openPanel(null); expect(inset).toHaveBeenLastCalledWith(0); canvas.destroy(); expect(host.querySelector('[data-workflow-panel-split]')).toBeNull();
});

it('keeps a controlled mobile drawer open until its host accepts cancel', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const host = document.createElement('div'); document.body.append(host); const change = vi.fn(); const canvas = createWorkflowCanvas(host, graph(), { panel: { controlled: true, onNodeChange: change, mount: form } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px');
  const dialog = host.querySelector<HTMLDialogElement>('[data-workflow-panel-surface]')!; Object.defineProperty(dialog, 'showModal', { value: () => dialog.setAttribute('open', '') }); Object.defineProperty(dialog, 'close', { value: () => dialog.removeAttribute('open') });
  expect(canvas.syncPanel('a')).toBe(true); expect(dialog.open).toBe(true); const cancel = new Event('cancel', { cancelable: true }); dialog.dispatchEvent(cancel); expect(cancel.defaultPrevented).toBe(true); expect(change).toHaveBeenCalledWith(null); expect(dialog.open).toBe(true);
  canvas.syncPanel(null); expect(dialog.open).toBe(false); canvas.destroy();
});
