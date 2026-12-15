import * as React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createApp, h, onBeforeUnmount, onMounted, shallowRef, watchEffect } from 'vue';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
// Static imports evaluate first; the patches below act at call time (prototype methods and window globals read at use),
// so resources created by the canvas and the frameworks after this point are counted.
// F17 (story 6-3): Vue and React custom node/edge/edge-label/handle renderers mount and unmount repeatedly;
// every framework effect, global listener, observer and timer they or the canvas create must be released.
// Instrumentation is installed before the canvas or a framework loads; it counts live resources, it does not change behavior.
type Key = { target: EventTarget; type: string; listener: unknown; capture: boolean };
const listeners = new Set<Key>(); const globals = () => new Set<EventTarget>([window, document, document.documentElement, document.body, ...(document.fonts ? [document.fonts] : [])]);
const find = (target: EventTarget, type: string, listener: unknown, capture: boolean) => { for (const k of listeners) if (k.target === target && k.type === type && k.listener === listener && k.capture === capture) return k; };
const nativeAdd = EventTarget.prototype.addEventListener, nativeRemove = EventTarget.prototype.removeEventListener;
EventTarget.prototype.addEventListener = function (type: string, listener: unknown, options?: boolean | AddEventListenerOptions) {
  nativeAdd.call(this, type, listener as EventListener, options);
  if (!listener || !globals().has(this)) return;
  const capture = typeof options === 'boolean' ? options : !!options?.capture; const signal = typeof options === 'object' ? options?.signal : undefined; const once = typeof options === 'object' && !!options?.once;
  if (signal?.aborted || find(this, type, listener, capture)) return;
  const key = { target: this, type, listener, capture }; listeners.add(key);
  signal?.addEventListener('abort', () => listeners.delete(key));
  if (once) nativeAdd.call(this, type, () => listeners.delete(key), { once: true, capture });
};
EventTarget.prototype.removeEventListener = function (type: string, listener: unknown, options?: boolean | EventListenerOptions) {
  nativeRemove.call(this, type, listener as EventListener, options);
  const k = find(this, type, listener, typeof options === 'boolean' ? options : !!options?.capture); if (k) listeners.delete(k);
};
const observed = new Map<object, { kind: string; targets: Set<unknown> }>();
for (const kind of ['ResizeObserver', 'MutationObserver', 'IntersectionObserver'] as const) {
  const Native = (window as unknown as Record<string, new (...args: unknown[]) => { observe(t: unknown, o?: unknown): void; unobserve?(t: unknown): void; disconnect(): void }>)[kind]; if (!Native) continue;
  const Patched = class extends Native {
    constructor(...args: unknown[]) { super(...args); observed.set(this, { kind, targets: new Set() }); }
    observe(target: unknown, options?: unknown) { super.observe(target, options); observed.get(this)!.targets.add(target); }
    unobserve(target: unknown) { super.unobserve?.(target); observed.get(this)!.targets.delete(target); }
    disconnect() { super.disconnect(); observed.get(this)!.targets.clear(); }
  };
  Object.defineProperty(window, kind, { configurable: true, writable: true, value: Patched });
}
const intervals = new Set<number>(); const nativeSetInterval = window.setInterval.bind(window), nativeClearInterval = window.clearInterval.bind(window);
window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => { const id = nativeSetInterval(handler, timeout, ...args); intervals.add(id); return id; }) as typeof window.setInterval;
window.clearInterval = ((id?: number) => { if (id !== undefined) intervals.delete(id); nativeClearInterval(id); }) as typeof window.clearInterval;
const live = () => {
  const observers: Record<string, number> = {}; for (const { kind, targets } of observed.values()) if (targets.size) observers[kind] = (observers[kind] ?? 0) + 1;
  const byType: Record<string, number> = {}; for (const k of listeners) { const name = `${k.target === window ? 'window' : k.target === document ? 'document' : k.target === document.fonts ? 'fonts' : (k.target as Element).nodeName}:${k.type}`; byType[name] = (byType[name] ?? 0) + 1; }
  return { listeners: listeners.size, byType, observers, intervals: intervals.size };
};

// Framework effects: each mounted component adds a window listener, a ResizeObserver, an interval and a reactive effect.
const effects = { vue: { mounts: 0, cleanups: 0, watchers: 0 }, react: { mounts: 0, cleanups: 0 }, renderer: { mounted: 0, disposed: 0 } };
const install = (fw: 'vue' | 'react', container: Element) => {
  const onResize = () => {}; window.addEventListener('resize', onResize); document.addEventListener('keydown', onResize, true);
  const ro = new ResizeObserver(() => {}); ro.observe(container); const iv = window.setInterval(() => {}, 60_000); effects[fw].mounts++;
  return () => { window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onResize, true); ro.disconnect(); window.clearInterval(iv); effects[fw].cleanups++; };
};
const label = (ctx: WorkflowCanvasRendererContext) => String((ctx as { node?: { id?: string }; edge?: { id?: string } }).node?.id ?? (ctx as { edge?: { id?: string } }).edge?.id ?? 'h');
const svgKind = (kind: string) => kind === 'edge' || kind === 'edge-label';
const vueFactory = (kind: string) => (container: Element, ctx: WorkflowCanvasRendererContext) => {
  effects.renderer.mounted++; const state = shallowRef(ctx);
  const app = createApp({ setup() { let stop = () => {}; onMounted(() => { stop = install('vue', container); }); onBeforeUnmount(() => stop());
    const watcher = watchEffect(() => { void state.value; }); effects.vue.watchers++; onBeforeUnmount(() => { watcher(); effects.vue.watchers--; });
    return () => h(svgKind(kind) ? 'text' : 'span', { 'data-fw': 'vue' }, label(state.value)); } });
  app.mount(container);
  return { update(next: WorkflowCanvasRendererContext) { state.value = next; }, dispose() { app.unmount(); effects.renderer.disposed++; } };
};
function ReactView({ ctx, kind, container }: { ctx: WorkflowCanvasRendererContext; kind: string; container: Element }) {
  React.useEffect(() => install('react', container), [container]);
  return React.createElement(svgKind(kind) ? 'text' : 'span', { 'data-fw': 'react' }, label(ctx));
}
const reactFactory = (kind: string) => (container: Element, ctx: WorkflowCanvasRendererContext) => {
  effects.renderer.mounted++; const root = createRoot(container);
  const render = (value: WorkflowCanvasRendererContext) => flushSync(() => root.render(React.createElement(ReactView, { ctx: value, kind, container })));
  render(ctx);
  return { update: render, dispose() { root.unmount(); effects.renderer.disposed++; } };
};
const params = new URLSearchParams(location.search); const controlled = params.has('controlled');
const host = document.querySelector<HTMLElement>('#host')!;
const errors: string[] = []; window.addEventListener('error', event => errors.push(event.message));
const rendererErrors: unknown[] = [];
const graph = (fw: string, count: number) => ({
  nodes: Array.from({ length: count }, (_, i) => ({ id: `n${i}`, type: `${fw}-node`, position: { x: 20 + (i % 4) * 180, y: 20 + Math.floor(i / 4) * 120 }, width: 120, height: 60, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const, type: `${fw}-handle` }, { id: 'in', kind: 'target' as const, side: 'left' as const }] })),
  edges: Array.from({ length: Math.max(0, count - 1) }, (_, i) => ({ id: `e${i}`, source: `n${i}`, sourceHandle: 'out', target: `n${i + 1}`, targetHandle: 'in', ...(i % 2 ? { type: `${fw}-edge` } : { label: `L${i}`, labelType: `${fw}-label` }) })),
});
let canvas: WorkflowCanvas | undefined;
Object.assign(window, { fixture: {
  live: () => ({ ...live(), effects: JSON.parse(JSON.stringify(effects)), mountedFw: host.querySelectorAll('[data-fw]').length, errors: [...errors], rendererErrors: rendererErrors.length }),
  create(fw: 'vue' | 'react', count: number) {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => rendererErrors.push(failure));
    const factory = fw === 'vue' ? vueFactory : reactFactory;
    registry.register('node', `${fw}-node`, factory('node')); registry.register('edge', `${fw}-edge`, factory('edge')); registry.register('edge-label', `${fw}-label`, factory('edge-label')); registry.register('handle', `${fw}-handle`, factory('handle'));
    canvas = createWorkflowCanvas(host, graph(fw, count), { renderers: registry, jumps: false, controlled: { nodes: controlled, edges: controlled } });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  },
  // Managed: setGraph; controlled: the host owns the graph and applies it with setGraph as well (no proposal is involved in replacement).
  setCount(fw: string, count: number) { canvas!.setGraph(graph(fw, count)); },
  swapType(fw: string, other: string) { const g = graph(fw, 4); canvas!.setGraph({ nodes: g.nodes.map(n => ({ ...n, type: `${other}-node` })), edges: g.edges }); },
  destroy() { canvas?.destroy(); canvas = undefined; },
  frames: () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))),
} });
document.querySelector('#result')!.textContent = 'ready';
