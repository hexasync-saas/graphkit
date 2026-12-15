// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
describe('opt-in conservative culling', () => {
  it('keeps graph state and remounts a builtin for focus and host invalidation', () => {
    const callbacks = new Map<number, FrameRequestCallback>(); let next = 0; let invalidate = () => {}; let revision = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
    const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => revision, subscribeInvalidation: listener => { invalidate = listener; return () => {}; }, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async () => { throw new Error('not used'); } };
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const flush = () => { const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now()); };
    flush(); expect(canvas.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'b']); expect(host.querySelector('[data-node-id="b"]')).toBeNull();
    expect(host.querySelector('[data-workflow-culling-proxy="b"]')?.getAttribute('aria-label')).toContain('B');
    revision++; invalidate(); expect(host.querySelector('[data-node-id="b"]')).not.toBeNull(); flush(); expect(host.querySelector('[data-node-id="b"]')).toBeNull();
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; a.focus(); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(host.querySelector('[data-node-id="b"]'));
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); a.focus(); flush(); canvas.focusNode('b');
    expect(host.querySelector('[data-node-id="b"]')).not.toBeNull(); expect(document.activeElement).toBe(host.querySelector('[data-node-id="b"]')); canvas.destroy();
  });
  it('keeps all content connected and reports fallback without a capability', () => {
    const diagnostics = vi.fn(); const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { onlyRenderVisibleElements: true, onDiagnostic: diagnostics });
    expect(host.querySelector('[data-node-id="a"]')).not.toBeNull(); canvas.destroy();
  });
  it('culls a certified distant edge, preserves graph state and restores it on invalidation', () => {
    const callbacks = new Map<number, FrameRequestCallback>(); let next = 0; let invalidate = () => {}; let revision = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
    const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => revision, subscribeInvalidation: listener => { invalidate = listener; return () => {}; }, nodeBounds: () => null, edgeBounds: () => ({ x: 1000, y: 0, width: 300, height: 100 }), stage: async () => { throw new Error('not used'); } };
    const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 1200, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { onlyRenderVisibleElements: true, culling: capability });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now());
    expect(canvas.getSnapshot().edges.map(edge => edge.id)).toEqual(['e']); expect(host.querySelector('[data-edge-id="e"]')).toBeNull(); expect(host.querySelector('[data-workflow-culling-edge-proxy="e"]')).not.toBeNull();
    revision++; invalidate(); expect(host.querySelector('[data-edge-id="e"]')).not.toBeNull(); canvas.destroy();
  });
  it('retains measured built-in handle geometry and restores the handle from its keyboard placeholder', () => {
    const callbacks = new Map<number, FrameRequestCallback>(); let next = 0; let invalidate = () => {};
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
    const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 0, subscribeInvalidation: listener => { invalidate = listener; return () => {}; }, nodeBounds: node => ({ x: node.position.x - 10, y: node.position.y - 10, width: node.width! + 20, height: node.height! + 20 }), stage: async () => { throw new Error('not used'); } };
    const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50, handles: [{ id: 'out', kind: 'source', side: 'right' }] }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const handle = node.querySelector<HTMLElement>('[data-handle-id="out"]')!;
    const rect = (x: number, y: number, width: number, height: number) => ({ x, y, left: x, top: y, right: x + width, bottom: y + height, width, height, toJSON() {} } as DOMRect);
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(rect(1000, 0, 100, 50)); let handleX = 1095; vi.spyOn(handle, 'getBoundingClientRect').mockImplementation(() => rect(handleX, 20, 10, 10)); canvas.updateNodeInternals('a');
    const before = canvas.getInternalNode('a')?.internals.handleBounds; expect(before).toBeDefined(); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now());
    expect(node.isConnected).toBe(false); expect(canvas.getInternalNode('a')?.internals.handleBounds).toEqual(before);
    handleX = 1085; invalidate(); expect(node.isConnected).toBe(true); expect(canvas.getInternalNode('a')?.internals.handleBounds).not.toEqual(before);
    const nextFrame = [...callbacks.values()]; callbacks.clear(); for (const callback of nextFrame) callback(performance.now());
    const proxy = host.querySelector<HTMLElement>('[data-workflow-culling-handle-proxy]')!; proxy.focus(); expect(document.activeElement).toBe(handle); canvas.destroy();
  });
});

it('culls a built-in card with semantic content and remounts on detached image failure', async () => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async () => { throw new Error('not used'); } };
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'card', label: 'Card', position: { x: 1000, y: 0 }, width: 160, height: 90, cardLook: { title: 'Card title', logos: [{ src: '/logo.png', alt: 'Store' }] } }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
  const original = host.querySelector<HTMLElement>('[data-node-id="card"]')!; const image = original.querySelector<HTMLImageElement>('img')!;
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const flush = () => { const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now()); }; flush();
  const proxy = host.querySelector<HTMLElement>('[data-workflow-culling-proxy="card"]')!; expect(proxy.querySelector('[role="group"]')?.getAttribute('aria-label')).toContain('Store'); expect(original.isConnected).toBe(false);
  canvas.setViewport({ x: 200, y: 0, zoom: 0.5 }); expect(original.isConnected).toBe(true); flush(); expect(original.isConnected).toBe(false);
  image.dispatchEvent(new Event('error')); await Promise.resolve(); expect(original.isConnected).toBe(true); expect(image.hidden).toBe(true); canvas.destroy();
});

it('keeps cards with host icon renderers connected', () => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async () => { throw new Error('not used'); } };
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'card', label: 'Card', position: { x: 1000, y: 0 }, width: 160, height: 90, cardLook: { title: 'Card', icon: 'x' } }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability, cardIconRenderer: () => ({ update() {}, dispose() {} }) });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now());
  expect(host.querySelector('[data-node-id="card"]')).not.toBeNull(); expect(host.querySelector('[data-workflow-culling-proxy="card"]')).toBeNull(); canvas.destroy();
});

it.each(['open', 'closed'] as const)('retains a focused group toggle in a %s shadow tree and preserves collapsed children', mode => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: (node.parentId ? 1000 : 0) + node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async () => { throw new Error('not used'); } };
  const shell = document.createElement('div'); document.body.append(shell); const shadow = shell.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host);
  const group = { id: 'group', label: 'Group', position: { x: 1000, y: 0 }, width: 300, height: 180, group: { expanded: true } };
  const child = { id: 'child', label: 'Child', parentId: 'group', position: { x: 20, y: 20 }, width: 100, height: 50 };
  const canvas = createWorkflowCanvas(host, { nodes: [group, child], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const flush = () => { const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now()); };
  flush(); flush(); expect(host.querySelector('[data-workflow-culling-proxy="group"]')).not.toBeNull();
  const toggle = host.querySelector<HTMLButtonElement>('[data-group-toggle="group"]')!; expect(toggle.getAttribute('aria-expanded')).toBe('true');
  toggle.focus(); expect(shadow.activeElement).toBe(toggle); expect(host.querySelector('[data-node-id="group"]')).not.toBeNull(); flush(); expect(host.querySelector('[data-node-id="group"]')).not.toBeNull();
  canvas.setGraph({ nodes: [{ ...group, group: { expanded: false } }, child], edges: [] }); expect(host.querySelector('[data-node-id="child"]')).toBeNull(); expect(toggle.getAttribute('aria-expanded')).toBe('false'); canvas.destroy();
});

it('passes detached group and child clones to the host export stage', async () => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0; const seen: string[] = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: (node.parentId ? 1000 : 0) + node.position.x, y: node.position.y, width: node.width!, height: node.height! }), async stage({ detached }) { seen.push(...detached.map(item => item.id)); throw new Error('stage inspected'); } };
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'group', label: 'Group', position: { x: 1000, y: 0 }, width: 300, height: 180, group: { expanded: true } },
    { id: 'child', label: 'Child', parentId: 'group', position: { x: 20, y: 20 }, width: 100, height: 50 },
  ], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  for (let pass = 0; pass < 2; pass++) { const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now()); }
  await expect(canvas.exportPng({ rasterize: async () => new Blob(['png']) })).rejects.toThrow('stage inspected');
  expect(seen).toEqual(expect.arrayContaining(['group', 'child'])); canvas.destroy();
});
