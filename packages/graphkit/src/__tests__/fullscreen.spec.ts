import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';
import { createWorkflowFullscreen } from '../fullscreen.js';

function setup(mode?: 'open' | 'closed') {
  const dom = new JSDOM('<div id="outer"><div id="host"></div></div>'); const doc = dom.window.document; const holder = doc.querySelector<HTMLElement>('#outer')!; const host = doc.querySelector<HTMLElement>('#host')!;
  const tree = mode ? host.attachShadow({ mode }) : host; const root = doc.createElement('div'); tree.append(root); let current: Element | null = null; let width = 300; let height = 200;
  Object.defineProperties(doc, { fullscreenEnabled: { value: true, configurable: true }, fullscreenElement: { get: () => current, configurable: true }, exitFullscreen: { value: vi.fn(async () => {}), configurable: true } });
  Object.defineProperties(root, { clientWidth: { get: () => width }, clientHeight: { get: () => height }, requestFullscreen: { value: vi.fn(async () => {}), configurable: true } });
  let id = 0; const frames = new Map<number, FrameRequestCallback>(); dom.window.requestAnimationFrame = callback => { frames.set(++id, callback); return id; }; dom.window.cancelAnimationFrame = value => { frames.delete(value); };
  const flush = () => { const work = [...frames.values()]; frames.clear(); for (const callback of work) callback(0); };
  const change = (element: Element | null) => { current = element; doc.dispatchEvent(new dom.window.Event('fullscreenchange')); };
  const rawSize = (w: number, h: number) => { width = w; height = h; };
  const size = (w: number, h: number) => { rawSize(w, h); dom.window.dispatchEvent(new dom.window.Event('resize')); };
  return { dom, doc, root, host, holder, change, flush, size, rawSize, frames };
}

it('reports unsupported hosts and propagates request failures', async () => {
  const dom = new JSDOM('<div></div>'); const root = dom.window.document.querySelector('div')!; const adapter = createWorkflowFullscreen({ root, onChange() {}, refit() {}, onError() {} });
  expect(adapter.supported).toBe(false); await expect(adapter.request(true)).rejects.toThrow(/unavailable/i); adapter.destroy(); dom.window.close();
  const f = setup(); const failure = new Error('denied'); vi.mocked(f.root.requestFullscreen).mockRejectedValueOnce(failure); const supported = createWorkflowFullscreen({ root: f.root, onChange() {}, refit() {}, onError() {} });
  await expect(supported.request(true)).rejects.toBe(failure); supported.destroy(); f.dom.window.close();
});

it.each([undefined, 'open', 'closed'] as const)('tracks fullscreen holders and refits after stable layout for %s tree', mode => {
  const f = setup(mode); const onChange = vi.fn(); const refit = vi.fn(); const errors = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange, refit, onError: errors });
  try {
    f.change(f.holder); expect(onChange).toHaveBeenLastCalledWith(false); f.flush(); expect(refit).not.toHaveBeenCalled(); f.flush(); expect(refit).toHaveBeenCalledTimes(1);
    f.change(f.root); expect(onChange).toHaveBeenLastCalledWith(true); f.flush(); f.size(350, 200); f.flush(); expect(refit).toHaveBeenCalledTimes(1); f.flush(); expect(refit).toHaveBeenCalledTimes(2);
    f.change(null); expect(onChange).toHaveBeenLastCalledWith(false); f.flush(); f.flush(); expect(refit).toHaveBeenCalledTimes(3); expect(errors).not.toHaveBeenCalled();
  } finally { adapter.destroy(); f.dom.window.close(); }
});

it('cancels pending and already-running fits without reporting stale failures', async () => {
  const f = setup(); let signal!: AbortSignal; let reject!: (error: Error) => void; const onError = vi.fn();
  const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit: next => { signal = next; return new Promise<void>((_resolve, fail) => { reject = fail; }); }, onError });
  f.change(f.root); f.flush(); adapter.cancelRefit(); f.flush(); expect(signal).toBeUndefined();
  f.change(null); f.flush(); f.flush(); expect(signal.aborted).toBe(false); adapter.cancelRefit(); expect(signal.aborted).toBe(true); reject(new Error('stale')); await Promise.resolve(); await Promise.resolve(); expect(onError).not.toHaveBeenCalled();
  adapter.destroy(); f.dom.window.close();
});

it('waits for a hidden canvas to become measurable and stops on destroy', () => {
  const f = setup(); const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  f.size(0, 0); f.change(f.root); f.flush(); expect(f.frames.size).toBe(0); f.size(300, 200); f.flush(); f.flush(); expect(refit).toHaveBeenCalledOnce();
  f.change(null); adapter.destroy(); f.flush(); expect(refit).toHaveBeenCalledOnce(); f.dom.window.close();
});

it('resolves a fullscreen element retargeted across a closed shadow boundary', () => {
  const f = setup('closed'); const shadow = f.root.getRootNode() as ShadowRoot; let inner: Element | null = null; Object.defineProperty(shadow, 'fullscreenElement', { configurable: true, get: () => inner });
  const onChange = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange, refit() {}, onError() {} });
  inner = f.root; f.change(f.host); expect(adapter.isTargetFullscreen()).toBe(true); expect(onChange).toHaveBeenLastCalledWith(true);
  inner = null; f.change(null); expect(adapter.isTargetFullscreen()).toBe(false); adapter.destroy(); f.dom.window.close();
});

it('does not schedule a fit when an onChange callback cancels or destroys the adapter', () => {
  const f = setup(); const refit = vi.fn(); let adapter: ReturnType<typeof createWorkflowFullscreen>;
  adapter = createWorkflowFullscreen({ root: f.root, onChange() { adapter.destroy(); }, refit, onError() {} }); f.change(f.root); f.flush(); f.flush(); expect(refit).not.toHaveBeenCalled(); f.dom.window.close();
});

it('aborts an in-flight fit and reschedules after the viewport resizes', async () => {
  const f = setup(); const signals: AbortSignal[] = []; const failures: ((reason: Error) => void)[] = []; const errors = vi.fn();
  const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit: signal => { signals.push(signal); return new Promise<void>((_resolve, reject) => failures.push(reject)); }, onError: errors });
  f.change(f.root); f.flush(); f.flush(); expect(signals).toHaveLength(1); f.size(350, 200); expect(signals[0]!.aborted).toBe(true); failures[0]!(new Error('stale')); await Promise.resolve(); await Promise.resolve(); expect(errors).not.toHaveBeenCalled();
  f.flush(); f.flush(); expect(signals).toHaveLength(2); adapter.destroy(); expect(signals[1]!.aborted).toBe(true); f.dom.window.close();
});

it('resumes a hidden fullscreen refit when an ancestor becomes visible without ResizeObserver or a window resize', async () => {
  const f = setup(); const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  try {
    f.size(0, 0); f.holder.style.display = 'none'; f.change(f.root); f.flush();
    // Change measured size without dispatching window resize.
    f.rawSize(300, 200);
    f.holder.style.display = 'block'; await Promise.resolve(); f.flush(); f.flush();
    expect(refit).toHaveBeenCalledOnce();
  } finally { adapter.destroy(); f.dom.window.close(); }
});

it.each(['open', 'closed'] as const)('tracks class visibility changes across a %s shadow root without ResizeObserver', async mode => {
  const f = setup(mode); const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  try {
    f.size(0, 0); f.host.className = 'hidden'; f.change(f.root); f.flush();
    f.rawSize(300, 200); f.host.className = 'visible'; await Promise.resolve(); f.flush(); f.flush();
    expect(refit).toHaveBeenCalledOnce();
  } finally { adapter.destroy(); f.dom.window.close(); }
});

it('tracks a new ancestor after the fullscreen root is reparented', async () => {
  const f = setup(); const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  try {
    f.size(0, 0); f.change(f.root); f.flush();
    const next = f.doc.createElement('div'); next.style.display = 'none'; f.doc.body.append(next); next.append(f.root); await Promise.resolve();
    f.rawSize(300, 200); next.style.display = 'block'; await Promise.resolve(); f.flush(); f.flush();
    expect(refit).toHaveBeenCalledOnce();
  } finally { adapter.destroy(); f.dom.window.close(); }
});

it('does not refit after cancellation or destruction when fallback observers report changes', async () => {
  const f = setup(); const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  f.size(0, 0); f.change(f.root); f.flush(); adapter.cancelRefit(); f.rawSize(300, 200); f.holder.className = 'visible'; await Promise.resolve(); f.flush(); expect(refit).not.toHaveBeenCalled();
  adapter.destroy(); f.holder.className = 'later'; await Promise.resolve(); f.flush(); expect(refit).not.toHaveBeenCalled(); f.dom.window.close();
});

it('retains the window resize fallback if no observation API exists', () => {
  const f = setup(); Object.defineProperty(f.dom.window, 'MutationObserver', { value: undefined }); Object.defineProperty(f.dom.window, 'IntersectionObserver', { value: undefined });
  const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  try { f.size(0, 0); f.change(f.root); f.flush(); f.size(300, 200); f.flush(); f.flush(); expect(refit).toHaveBeenCalledOnce(); }
  finally { adapter.destroy(); f.dom.window.close(); }
});

it('uses IntersectionObserver when mutation observation is unavailable and disconnects on destroy', () => {
  const f = setup(); Object.defineProperty(f.dom.window, 'MutationObserver', { value: undefined });
  let callback: () => void = () => {}; const disconnect = vi.fn(); const observe = vi.fn();
  class Observer { constructor(next: () => void) { callback = next; } observe = observe; disconnect = disconnect; }
  Object.defineProperty(f.dom.window, 'IntersectionObserver', { value: Observer });
  const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  f.size(0, 0); f.change(f.root); f.flush(); f.rawSize(300, 200); callback(); f.flush(); f.flush();
  expect(observe.mock.calls[0]?.[0] === f.root).toBe(true); expect(refit).toHaveBeenCalledOnce(); adapter.destroy(); expect(disconnect).toHaveBeenCalledOnce(); callback(); f.flush(); expect(refit).toHaveBeenCalledOnce(); f.dom.window.close();
});

it('finds the new ancestor when a detached fullscreen root is inserted later', async () => {
  const f = setup(); const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  try {
    f.size(0, 0); f.change(f.root); f.flush(); f.root.remove(); await Promise.resolve();
    const next = f.doc.createElement('div'); next.style.display = 'none'; f.doc.body.append(next); next.append(f.root); await Promise.resolve();
    f.rawSize(300, 200); next.style.display = 'block'; await Promise.resolve(); f.flush(); f.flush(); expect(refit).toHaveBeenCalledOnce();
  } finally { adapter.destroy(); f.dom.window.close(); }
});

it('allows the host to notify an otherwise unobservable layout change', () => {
  const f = setup(); Object.defineProperty(f.dom.window, 'MutationObserver', { value: undefined }); Object.defineProperty(f.dom.window, 'IntersectionObserver', { value: undefined });
  const refit = vi.fn(); const adapter = createWorkflowFullscreen({ root: f.root, onChange() {}, refit, onError() {} });
  f.size(0, 0); f.change(f.root); f.flush(); f.rawSize(300, 200); adapter.notifyLayoutChange(); f.flush(); f.flush(); expect(refit).toHaveBeenCalledOnce();
  adapter.cancelRefit(); adapter.notifyLayoutChange(); f.flush(); expect(refit).toHaveBeenCalledOnce(); adapter.destroy(); expect(() => adapter.notifyLayoutChange()).toThrow(/destroyed/i); f.dom.window.close();
});
