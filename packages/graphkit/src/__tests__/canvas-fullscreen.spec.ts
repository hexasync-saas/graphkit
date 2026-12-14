// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen'); Reflect.deleteProperty(document, 'exitFullscreen'); Reflect.deleteProperty(document, 'fullscreenEnabled'); Reflect.deleteProperty(document, 'fullscreenElement'); });
const graph = () => ({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] });
it('uses the browser fullscreen state and cancels the scheduled refit on user input', async () => {
  let current: Element | null = null; const frames = new Map<number, FrameRequestCallback>(); let sequence = 0;
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true }); Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current });
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; }); vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: vi.fn(async () => { current = null; document.dispatchEvent(new Event('fullscreenchange')); }) });
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: vi.fn(async function (this: HTMLElement) { current = this; document.dispatchEvent(new Event('fullscreenchange')); }) });
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph()); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
  const existingFrames = new Set(frames.keys()); const action = host.querySelector<HTMLButtonElement>('[aria-label="Fullscreen"]')!; action.click(); await Promise.resolve(); await Promise.resolve(); expect(action.getAttribute('aria-pressed')).toBe('true'); expect(action.getAttribute('aria-label')).toBe('Exit fullscreen');
  const scheduled = [...frames.keys()].filter(id => !existingFrames.has(id)); expect(scheduled.length).toBeGreaterThan(0); root.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); expect(scheduled.every(id => !frames.has(id))).toBe(true); canvas.destroy(); Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen'); Reflect.deleteProperty(document, 'exitFullscreen'); Reflect.deleteProperty(document, 'fullscreenEnabled'); Reflect.deleteProperty(document, 'fullscreenElement');
});
it('keeps the host fullscreen override and host-owned state', async () => {
  const fullscreen = vi.fn(); const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph(), { viewerActions: { fullscreen, fullscreenActive: true } });
  const action = host.querySelector<HTMLButtonElement>('[aria-label="Exit fullscreen"]')!; action.click(); await Promise.resolve(); expect(fullscreen).toHaveBeenCalledWith(false); canvas.setViewerState({ fullscreenActive: false }); expect(action.getAttribute('aria-label')).toBe('Fullscreen'); canvas.destroy();
});
it('requests a fit through the controlled viewport without forcing a commit', async () => {
  let current: Element | null = null; const frames = new Map<number, FrameRequestCallback>(); let sequence = 0;
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true }); Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: vi.fn(async () => {}) }); Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: vi.fn(async function (this: HTMLElement) { current = this; document.dispatchEvent(new Event('fullscreenchange')); }) });
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; }); vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; }); vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const request = vi.fn(() => 'defer' as const); const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph(), { navigation: { controlled: true, request } }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
  const before = canvas.getViewport(); host.querySelector<HTMLButtonElement>('[aria-label="Fullscreen"]')!.click();
  for (let step = 0; step < 4; step++) { const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(performance.now()); await Promise.resolve(); }
  expect(request).toHaveBeenCalled(); expect(canvas.getViewport()).toEqual(before); canvas.destroy();
});
it('requests the explicitly supplied fullscreen target containing the canvas', async () => {
  let current: Element | null = null; Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true }); Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current }); Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: vi.fn(async () => {}) });
  const host = document.createElement('div'); document.body.append(host); const request = vi.fn(async () => { current = host; document.dispatchEvent(new Event('fullscreenchange')); }); Object.defineProperty(host, 'requestFullscreen', { value: request });
  const canvas = createWorkflowCanvas(host, graph(), { viewerActions: { fullscreenTarget: host } }); host.querySelector<HTMLButtonElement>('[aria-label="Fullscreen"]')!.click(); await Promise.resolve(); expect(request).toHaveBeenCalledOnce(); expect(host.querySelector('[aria-label="Exit fullscreen"]')).not.toBeNull(); canvas.destroy();
});
