// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvas } from '../canvas.js';
import type { WorkflowLifecycleHookEvent } from '../lifecycle-events.js';

const observers: TestObserver[] = [];
class TestObserver {
  constructor(private callback: ResizeObserverCallback) { observers.push(this); }
  observe() {} unobserve() {} disconnect() {}
  notify() { this.callback([], this as unknown as ResizeObserver); }
}
type HookCanvas = { on(type: 'init' | 'nodesInitialized' | 'updateNodeInternals' | 'error', listener: (event: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>) => void): () => void };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); observers.length = 0; });
function setup(withObserver = true) {
  vi.stubGlobal('ResizeObserver', withObserver ? TestObserver : undefined);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data: { values: new Map([['x', 1]]) } }, { id: 'hidden', label: 'Hidden', hidden: true, position: { x: 500, y: 0 } }], edges: [] }, { jumps: false });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; let width = 0; let height = 0;
  Object.defineProperties(root, { clientWidth: { get: () => width }, clientHeight: { get: () => height } });
  const hooks = canvas as unknown as HookCanvas;
  return { canvas, hooks, setPane: (w: number, h: number) => { width = w; height = h; }, notify: () => observers.forEach(observer => observer.notify()) };
}
it('publishes init after viewport DOM is ready again following a hidden pane', async () => {
  const f = setup(); const events: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>[] = []; f.hooks.on('init', event => events.push(event));
  f.setPane(400, 300); f.notify(); await Promise.resolve();
  expect(events).toHaveLength(1); expect(events[0]).toMatchObject({ type: 'init', instance: f.canvas });
  f.setPane(0, 0); f.notify(); await Promise.resolve(); expect(f.canvas.lifecycle.getSnapshot().viewportReady).toBe(true);
  f.setPane(400, 300); f.notify(); await Promise.resolve(); expect(events).toHaveLength(2);
  f.canvas.destroy();
});
it('publishes committed node snapshots and forwards updates for unknown IDs and errors', async () => {
  const f = setup(); const seen: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>[] = [];
  f.hooks.on('nodesInitialized', event => { if (event.type === 'nodesInitialized') (event.nodes[0]!.data as { values: Map<string, number> }).values.set('x', 7); });
  f.hooks.on('nodesInitialized', event => seen.push(event));
  f.hooks.on('updateNodeInternals', event => seen.push(event)); f.hooks.on('error', event => seen.push(event));
  f.setPane(400, 300); f.notify(); await Promise.resolve();
  const init = seen.find(event => event.type === 'nodesInitialized'); expect(init?.type).toBe('nodesInitialized');
  if (init?.type === 'nodesInitialized') { expect(init.nodes.map(node => node.id)).toEqual(['a', 'hidden']); expect((init.nodes[0]!.data as { values: Map<string, number> }).values.get('x')).toBe(1); }
  expect(() => f.canvas.updateNodeInternals(['missing', 'a', 'missing'])).not.toThrow();
  expect(seen.find(event => event.type === 'updateNodeInternals')).toMatchObject({ ids: ['missing', 'a', 'missing'] });
  f.canvas.lifecycle.reportError({ code: 'TEST', message: 'Failed', stage: 'test' }); expect(seen.find(event => event.type === 'error')).toMatchObject({ diagnostic: { code: 'TEST' } });
  f.canvas.destroy();
});
it('refreshes a pending fit after explicit measurement without ResizeObserver', async () => {
  const f = setup(false); const fit = f.canvas.fitViewAsync({ nodes: [{ id: 'a' }], padding: 0, timeoutMs: 200 }); await Promise.resolve();
  f.setPane(400, 300); f.canvas.updateNodeInternals('a');
  expect(await fit).toBe('committed'); expect(f.canvas.getViewport()).toEqual({ x: 100, y: 90, zoom: 2 }); f.canvas.destroy();
});
