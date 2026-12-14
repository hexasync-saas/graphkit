// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
function mount(controlled = false, request?: () => 'accept' | 'reject' | 'defer') {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { controlled, request } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  return { host, root, canvas };
}
function raf() {
  let now = 0; let id = 0; const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++id, callback); return id; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(handle => { frames.delete(handle); });
  return { tick(time: number) { now = time; const calls = [...frames.values()]; frames.clear(); calls.forEach(callback => callback(time)); }, count: () => frames.size };
}

it('renders each animation frame before viewport observers and avoids duplicate change notifications', async () => {
  const timer = raf(); const { root, canvas } = mount(); const seen: number[] = []; let legacy = 0;
  canvas.on('viewport', event => { if (event.type === 'change') { expect(canvas.getViewport()).toEqual(event.viewport); expect(root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform).toContain(`scale(${event.viewport.zoom})`); seen.push(event.viewport.x); } });
  canvas.on('viewportChange', () => legacy++);
  const result = canvas.animateViewport({ x: 100, y: 0, zoom: 1 }, { duration: 100, interpolate: 'linear', ease: t => t });
  timer.tick(50); expect(canvas.getViewport().x).toBe(50); timer.tick(100); expect(await result).toBe('committed');
  expect(seen).toEqual([50,100]); expect(legacy).toBe(2); canvas.destroy();
});

it.each([false, true])('settles an animation replaced by a viewport start listener (controlled=%s)', async controlled => {
  const timer = raf(); let canvas: ReturnType<typeof mount>['canvas'];
  ({ canvas } = mount(controlled, () => { canvas.setViewport({ x: 20, y: 0, zoom: 1 }); return 'accept'; }));
  let replacement: Promise<string> | undefined; let replaced = false;
  canvas.on('viewport', event => {
    if (event.type === 'start' && !replaced) {
      replaced = true; replacement = canvas.animateViewport({ x: 20, y: 0, zoom: 1 }, { duration: 100 });
    }
  });
  const first = canvas.animateViewport({ x: 10, y: 0, zoom: 1 }, { duration: 100 }); timer.tick(100);
  const result = await Promise.race([Promise.all([first, replacement!]), new Promise<string>(resolve => setTimeout(() => resolve('timeout'), 100))]);
  expect(result).toEqual(['cancelled', 'committed']); expect(canvas.getViewport().x).toBe(20); expect(timer.count()).toBe(0); canvas.destroy();
});

it('uses OS and Beehexa reduced motion unless explicitly overridden', async () => {
  const timer = raf(); vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
  const { host, canvas } = mount(); expect(await canvas.animateViewport({ x: 10, y: 0, zoom: 1 }, { duration: 100 })).toBe('committed');
  const animated = canvas.animateViewport({ x: 20, y: 0, zoom: 1 }, { duration: 100, reducedMotion: false }); timer.tick(100); expect(await animated).toBe('committed');
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false })); host.classList.add('bh-motion-reduced');
  expect(await canvas.animateViewport({ x: 30, y: 0, zoom: 1 }, { duration: 100 })).toBe('committed'); expect(timer.count()).toBe(0); canvas.destroy(); vi.unstubAllGlobals();
});

it('does not claim success on deferred or rejected controlled transitions', async () => {
  const { canvas } = mount(true, () => 'defer'); expect(await canvas.animateViewport({ x: 20, y: 0, zoom: 1 })).toBe('proposed'); expect(canvas.getViewport().x).toBe(0); canvas.destroy();
  const other = mount(false, () => 'reject'); expect(await other.canvas.animateViewport({ x: 20, y: 0, zoom: 1 })).toBe('cancelled'); other.canvas.destroy();
});

it.each(['sync', 'policy', 'gesture', 'replacement', 'destroy'] as const)('cancels animation on %s and ignores stale frames', async mode => {
  const timer = raf(); const { root, canvas } = mount();
  const pending = canvas.animateViewport({ x: 100, y: 0, zoom: 1 }, { duration: 100 }); timer.tick(25);
  if (mode === 'sync') canvas.setViewport({ x: 30, y: 0, zoom: 1 });
  if (mode === 'policy') canvas.setViewportPolicy({ maxZoom: .5 });
  if (mode === 'gesture') { const event = new MouseEvent('pointerdown', { bubbles: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 1 }); root.dispatchEvent(event); }
  let replacement: Promise<string> | undefined;
  if (mode === 'replacement') replacement = canvas.animateViewport({ x: 40, y: 0, zoom: 1 });
  if (mode === 'destroy') canvas.destroy();
  expect(await pending).toBe('cancelled'); if (replacement) expect(await replacement).toBe('committed');
  const before = canvas.getViewport(); timer.tick(100); expect(canvas.getViewport()).toEqual(before); canvas.destroy();
});

it.each([0, 100])('renders a transition started inside a pane gesture start (duration=%s)', async duration => {
  const timer = raf(); const { root, canvas } = mount(); let replacement: Promise<string> | undefined;
  canvas.on('viewport', event => {
    if (event.type === 'start' && !replacement) replacement = canvas.animateViewport({ x: 50, y: 20, zoom: 1 }, { duration });
  });
  const event = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
  Object.defineProperty(event, 'pointerId', { value: 7 }); root.dispatchEvent(event);
  if (duration) timer.tick(duration);
  expect(await replacement).toBe('committed');
  expect(canvas.getViewport()).toEqual({ x: 50, y: 20, zoom: 1 });
  expect(root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform).toContain('translate(50px, 20px)');
  canvas.destroy();
});

it.each(['accept', 'reject', 'defer'] as const)('preserves controlled %s during a reentrant pane transition', async decision => {
  const { root, canvas } = mount(true, () => {
    if (decision === 'accept') canvas.setViewport({ x: 50, y: 20, zoom: 1 });
    return decision;
  });
  let replacement: Promise<string> | undefined;
  canvas.on('viewport', event => {
    if (event.type === 'start' && !replacement) replacement = canvas.animateViewport({ x: 50, y: 20, zoom: 1 });
  });
  const event = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
  Object.defineProperty(event, 'pointerId', { value: 7 }); root.dispatchEvent(event);
  expect(await replacement).toBe(decision === 'accept' ? 'committed' : decision === 'defer' ? 'proposed' : 'cancelled');
  expect(canvas.getViewport()).toEqual(decision === 'accept' ? { x: 50, y: 20, zoom: 1 } : { x: 0, y: 0, zoom: 1 });
  canvas.destroy();
});
