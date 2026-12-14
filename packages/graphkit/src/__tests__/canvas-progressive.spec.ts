// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../canvas.js';
import { createWorkflowProgressiveGeometryHost } from '../progressive-geometry-host.js';

const hosts: HTMLElement[] = [];
afterEach(() => { hosts.splice(0).forEach(host => host.remove()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function fixture() {
  const frames: FrameRequestCallback[] = []; let now = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.push(callback); return frames.length; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  vi.spyOn(window.performance, 'now').mockImplementation(() => now += 10);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const nodes: WorkflowCanvasNode[] = ['a', 'b', 'c'].map((id, index) => ({ id, label: id, position: { x: index * 180, y: 0 }, width: 100, height: 40 }));
  const edges: WorkflowCanvasEdge[] = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }];
  let revision = 1;
  const geometry = createWorkflowProgressiveGeometryHost<WorkflowCanvasNode, WorkflowCanvasEdge>({ revision: () => revision,
    nodeRect: node => ({ id: node.id, x: node.position.x, y: node.position.y, w: node.width!, h: node.height!, shape: node.shape, parent: node.parentId }),
    edgeRoute: edge => ({ id: edge.id, source: edge.source, target: edge.target, sourcePort: edge.sourcePort, targetPort: edge.targetPort }),
  });
  const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false, progressive: { geometry, priorityIds: ['c'] } });
  return { host, canvas, nodes, edges, frames, changeRevision() { revision++; }, async prepare() { await Promise.resolve(); await Promise.resolve(); }, frame() { frames.shift()?.(now); }, drain() { while (frames.length) frames.shift()!(now); } };
}

it('mounts a priority node first and edges only after both endpoints, preserving DOM order', async () => {
  const f = fixture(); await f.prepare();
  for (let i = 0; i < 10 && !f.host.querySelector('[data-node-id]'); i++) f.frame();
  expect(f.host.querySelector('[data-node-id]')?.getAttribute('data-node-id')).toBe('c');
  expect(f.host.querySelector('[data-edge-id="bc"]')).toBeNull();
  f.drain(); await Promise.resolve(); await Promise.resolve();
  expect([...f.host.querySelectorAll('[data-node-id]')].map(node => node.getAttribute('data-node-id'))).toEqual(['a', 'b', 'c']);
  expect(f.host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toBeTruthy(); expect(f.host.querySelector('[data-edge-id="bc"]')?.getAttribute('d')).toBeTruthy(); f.canvas.destroy();
});

it('falls back synchronously for focus, export and graph replacement', async () => {
  const f = fixture(); expect(f.canvas.focusNode('c')).toBe(true); expect(f.host.querySelectorAll('[data-node-id]')).toHaveLength(3);
  const rasterize = vi.fn(async () => new Blob(['png'], { type: 'image/png' })); await f.canvas.exportPng({ rasterize }); expect(rasterize).toHaveBeenCalledOnce();
  f.canvas.setGraph({ nodes: [f.nodes[0]!], edges: [] }); f.drain(); await Promise.resolve();
  expect(f.host.querySelectorAll('[data-node-id]')).toHaveLength(1); expect(f.host.querySelector('[data-node-id="c"]')).toBeNull(); f.canvas.destroy();
});

it('falls back to full rendering when the host revision changes', async () => {
  const f = fixture(); await f.prepare(); f.changeRevision(); f.drain(); await Promise.resolve();
  expect(f.host.querySelectorAll('[data-node-id]')).toHaveLength(3); f.canvas.destroy();
});

it('restores full rendering and reports a failed host geometry capture', async () => {
  const f = fixture(); f.canvas.destroy(); f.host.replaceChildren();
  const canvas = createWorkflowCanvas(f.host, { nodes: f.nodes, edges: f.edges }, { progressive: { geometry: { capture() { throw new Error('host geometry failed'); }, isCurrent: () => true } } });
  const diagnostics: string[] = []; canvas.lifecycle.subscribe(event => { if (event.type === 'error') diagnostics.push(event.diagnostic.message); });
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  expect(f.host.querySelectorAll('[data-node-id]')).toHaveLength(3); expect(diagnostics).toContain('host geometry failed'); canvas.destroy();
});


it('reobserves dimensions after a mismatch so the full path can publish them', async () => {
  const observers: TestObserver[] = [];
  class TestObserver {
    targets = new Set<Element>();
    constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
    observe(target: Element) { this.targets.add(target); }
    unobserve(target: Element) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); }
    emit(target: Element) { if (this.targets.has(target)) this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver); }
  }
  vi.stubGlobal('ResizeObserver', TestObserver); const f = fixture();
  const proposals: unknown[] = []; f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  await f.prepare(); for (let index = 0; index < 10 && !f.host.querySelector('[data-node-id="c"]'); index++) f.frame();
  const node = f.host.querySelector<HTMLElement>('[data-node-id="c"]')!;
  Object.defineProperty(node, 'offsetWidth', { value: 110, configurable: true });
  for (const observer of observers) observer.emit(node);
  f.drain(); await Promise.resolve();
  for (const observer of observers) observer.emit(node);
  expect(proposals).toEqual(expect.arrayContaining([expect.objectContaining({ collection: 'nodes', changes: expect.arrayContaining([expect.objectContaining({ type: 'dimensions', id: 'c', dimensions: { width: 110, height: 40 } })]) })]));
  f.canvas.destroy();
});

it('reobserves viewport changes after fallback and tolerates disposal from the lifecycle event', async () => {
  const observers: TestObserver[] = [];
  class TestObserver {
    targets = new Set<Element>();
    constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
    observe(target: Element) { this.targets.add(target); }
    unobserve(target: Element) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); }
    emit(target: Element) { if (this.targets.has(target)) this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver); }
  }
  vi.stubGlobal('ResizeObserver', TestObserver); const f = fixture(); await f.prepare();
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  for (const observer of observers) observer.emit(root); f.drain(); await Promise.resolve();
  let ready = false;
  f.canvas.lifecycle.subscribe(event => { if (event.type === 'viewportReady') { ready = true; f.canvas.destroy(); } });
  for (const observer of observers) observer.emit(root);
  expect(ready).toBe(true); expect(observers.every(observer => observer.targets.size === 0)).toBe(true);
});
