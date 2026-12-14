// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index';

const graph = { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', type: 'custom', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'ab', source: 'a', target: 'b', type: 'edge' }] };
const rect = (left: number, top: number, width: number, height: number) => ({ x: left, y: top, left, top, right: left + width, bottom: top + height, width, height, toJSON: () => ({}) });

describe('canvas custom renderers', () => {
  it('keeps renderer geometry independent from the measurement baseline', async () => {
    const observers: { callback: ResizeObserverCallback; observed: Set<Element> }[] = [];
    class Observer { entry: typeof observers[number]; constructor(callback: ResizeObserverCallback) { this.entry={callback,observed:new Set()}; observers.push(this.entry); } observe(target: Element) { this.entry.observed.add(target); } unobserve(target: Element) { this.entry.observed.delete(target); } disconnect() { this.entry.observed.clear(); } }
    vi.stubGlobal('ResizeObserver', Observer);
    const updates: number[]=[]; let changed = true; const registry=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    registry.register('node','custom',(_host,context)=>{ changed=Reflect.set(context.geometry,'width',180); return { update(next) { updates.push(next.geometry.width); }, dispose() {} }; });
    const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[graph.nodes[0]!],edges:[]},{renderers:registry});
    try {const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;Object.defineProperty(node,'offsetWidth',{configurable:true,value:180});Object.defineProperty(node,'offsetHeight',{configurable:true,value:50});const observer=observers.find(item=>item.observed.has(node))!;observer.callback([],{} as ResizeObserver);await Promise.resolve();await Promise.resolve();expect(changed).toBe(false);expect(updates).toContain(180);expect(canvas.graphState.getNode('a')?.width).toBe(100);} finally {canvas.destroy();host.remove();vi.unstubAllGlobals();}
  });
  it('defers select commands from factories until mount and subscription are ready', async () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    let calls = 0;
    registry.register('node', 'custom', (_host, ctx) => { calls++; if (ctx.id === 'a') ctx.commands.selectNode('a'); return { update() {}, dispose() {} }; });
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { renderers: registry });
    await Promise.resolve();
    expect(calls).toBe(2);
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['a']);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('true');
    canvas.destroy(); host.remove();
  });

  it('defers a factory selection when a renderer is registered after mount', async () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { renderers: registry });
    let calls = 0;
    registry.register('node', 'custom', (_host, ctx) => { calls++; if (ctx.id === 'b') ctx.commands.selectNode('b'); return { update() {}, dispose() {} }; });
    await Promise.resolve();
    expect(calls).toBe(2);
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['b']);
    expect(host.querySelector('[data-node-id="b"]')?.getAttribute('aria-selected')).toBe('true');
    canvas.destroy(); host.remove();
  });

  it('reports deferred renderer command failures with the owning node context', async () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    const diagnostics = vi.fn();
    let commands!: WorkflowCanvasRendererContext['commands'];
    registry.register('node', 'custom', (_host, ctx) => { if (ctx.id === 'a') commands = ctx.commands; return { update() {}, dispose() {} }; });
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [graph.nodes[0]!], edges: [] }, { renderers: registry, onDiagnostic: diagnostics, onChange: () => { throw new Error('selection failed'); } });
    commands.selectNode('a');
    await Promise.resolve();
    expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({ code: 'RENDERER_COMMAND_FAILED', stage: 'renderer-command', elementId: 'a', message: expect.stringContaining('selectNode') }));
    expect(canvas.getSelectedNodes()).toEqual([]);
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    Object.defineProperty(node, 'offsetWidth', { configurable: true, value: 100 });
    Object.defineProperty(node, 'offsetHeight', { configurable: true, value: 50 });
    canvas.lifecycle.subscribe((event) => { if (event.type === 'nodesMeasured') throw new Error('measurement listener failed'); });
    commands.requestMeasurement();
    await Promise.resolve();
    expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({ code: 'RENDERER_COMMAND_FAILED', stage: 'renderer-command', elementId: 'a', message: expect.stringContaining('requestMeasurement') }));
    canvas.destroy(); host.remove();
  });

  it('reconciles all removed custom nodes even when one dispose throws', () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    const disposed: string[] = [];
    registry.register('node', 'custom', (_host, ctx) => ({ update() {}, dispose() { disposed.push(ctx.id); if (ctx.id === 'a') throw new Error('dispose failed'); } }));
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { renderers: registry });
    expect(() => canvas.setGraph({ nodes: [], edges: [] })).toThrow('dispose failed');
    expect(disposed).toEqual(['a', 'b']);
    expect(host.querySelectorAll('[data-node-id]')).toHaveLength(0);
    expect(canvas.getSnapshot().nodes).toHaveLength(0);
    canvas.destroy(); host.remove();
  });

  it('restores the previous registration and focus when replacement disposal fails', () => {
    const failures: unknown[] = []; const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>((error) => failures.push(error));
    let failOnce = true;
    registry.register('node', 'custom', (host, ctx) => { host.innerHTML = '<button>Old</button>'; return { update() {}, dispose() { if (ctx.id === 'a' && failOnce) { failOnce = false; throw new Error('dispose failed'); } } }; });
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { renderers: registry });
    host.querySelector<HTMLButtonElement>('[data-node-id="a"] button')!.focus();
    expect(() => registry.register('node', 'custom', (target) => { target.textContent = 'New'; return { update() {}, dispose() {} }; })).toThrow('dispose failed');
    expect([...host.querySelectorAll('[data-renderer-node]')].map((element) => element.textContent)).toEqual(['Old', 'Old']);
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('a');
    expect(failures).toHaveLength(1);
    canvas.destroy(); host.remove();
  });

  it('does not select or drag when interactive custom content is used', () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    registry.register('node', 'custom', (host) => { host.innerHTML = '<span role="button" tabindex="0">Press</span><div contenteditable>Write</div><span role="slider" tabindex="0">0</span>'; return { update() {}, dispose() {} }; });
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { renderers: registry });
    for (const element of host.querySelectorAll('[data-node-id="a"] [role="button"], [data-node-id="a"] [contenteditable], [data-node-id="a"] [role="slider"]')) {
      element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(canvas.getSelectedNodes()).toEqual([]);
    }
    canvas.destroy(); host.remove();
  });

  it('mounts, measures, reroutes and disposes identified custom handles', () => {
    const updates: WorkflowCanvasRendererContext[] = []; const disposes = vi.fn();
    const diagnostics = vi.fn();
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    registry.register('handle', 'port', (host) => { host.textContent = '●'; return { update: (ctx) => updates.push(ctx), dispose: disposes }; });
    const host = document.createElement('div'); document.body.append(host);
    const withHandles = { nodes: [{ ...graph.nodes[0]!, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const, type: 'port' }] }, { ...graph.nodes[1]!, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const, type: 'port' }] }], edges: [{ ...graph.edges[0]!, sourceHandle: 'out', targetHandle: 'in' }] };
    const canvas = createWorkflowCanvas(host, withHandles, { renderers: registry, jumps: false, onDiagnostic: diagnostics });
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    const source = a.querySelector<HTMLElement>('[data-handle-id="out"]')!; const target = b.querySelector<HTMLElement>('[data-handle-id="in"]')!;
    expect(host.querySelector('[data-edge-id="ab"]')?.hasAttribute('d')).toBe(false);
    expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({ code: 'HANDLE_NOT_RESOLVED', elementId: 'ab' }));
    vi.spyOn(a, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 100, 50));
    vi.spyOn(b, 'getBoundingClientRect').mockReturnValue(rect(300, 0, 100, 50));
    const sourceRect = vi.spyOn(source, 'getBoundingClientRect').mockReturnValue(rect(95, 20, 10, 10));
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(rect(295, 20, 10, 10));
    canvas.updateNodeInternals('a');
    const path = host.querySelector('[data-edge-id="ab"]')!;
    expect(path.getAttribute('d')).toMatch(/^M105[ ,]25/);
    expect(updates.some((ctx) => ctx.id.includes('out') && ctx.geometry.x === 95)).toBe(true);
    sourceRect.mockReturnValue(rect(95, 30, 10, 10));
    canvas.updateNodeInternals('a');
    expect(path.getAttribute('d')).toMatch(/^M105[ ,]35/);
    canvas.setGraph({ ...withHandles, nodes: [{ ...withHandles.nodes[0]!, handles: [] }, withHandles.nodes[1]!] });
    expect(path.hasAttribute('d')).toBe(false);
    expect(disposes).toHaveBeenCalledTimes(1);
    canvas.destroy();
    expect(disposes).toHaveBeenCalledTimes(2);
    host.remove();
  });

  it('waits for the first declared default handle instead of using a different measured handle or the node border', () => {
    const host = document.createElement('div'); document.body.append(host);
    const diagnostics = vi.fn();
    const canvas = createWorkflowCanvas(host, {
      nodes: [
        { ...graph.nodes[0]!, handles: [{ id: null, kind: 'source', side: 'right' }, { id: 'other', kind: 'source', side: 'right' }] },
        graph.nodes[1]!,
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }],
    }, { jumps: false, onDiagnostic: diagnostics });
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const first = node.querySelector<HTMLElement>('[data-handle-kind="source"][data-handle-id=""]')!;
    const other = node.querySelector<HTMLElement>('[data-handle-id="other"]')!;
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 100, 50));
    vi.spyOn(other, 'getBoundingClientRect').mockReturnValue(rect(95, 30, 10, 10));
    const firstRect = vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 0, 0));
    canvas.updateNodeInternals('a');
    const path = host.querySelector('[data-edge-id="ab"]')!;
    expect(path.hasAttribute('d')).toBe(false);
    expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({ code: 'HANDLE_NOT_RESOLVED', elementId: 'ab' }));
    firstRect.mockReturnValue(rect(95, 10, 10, 10));
    canvas.updateNodeInternals('a');
    expect(path.getAttribute('d')).toMatch(/^M105[ ,]15/);
    canvas.destroy(); host.remove();
  });

  it('replaces and unregisters handle renderers on a mounted canvas without losing focus or leaking instances', () => {
    const diagnostics = vi.fn();
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(diagnostics);
    const disposedOld: string[] = [];
    const disposedNew: string[] = [];
    const oldFactory = vi.fn((target: Element, ctx: WorkflowCanvasRendererContext) => {
      const button = document.createElement('button'); button.textContent = 'Old handle'; target.append(button);
      return { update() {}, dispose() { disposedOld.push(ctx.id); } };
    });
    const newFactory = vi.fn((target: Element, ctx: WorkflowCanvasRendererContext) => {
      const button = document.createElement('button'); button.textContent = 'New handle'; target.append(button);
      return { update() {}, dispose() { disposedNew.push(ctx.id); } };
    });
    const unregisterOld = registry.register('handle', 'port', oldFactory);
    const host = document.createElement('div'); document.body.append(host);
    const nodes = [
      { ...graph.nodes[0]!, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const, type: 'port' }] },
      { ...graph.nodes[1]!, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const, type: 'port' }] },
    ];
    const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { renderers: registry });
    const nodeA = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    nodeA.querySelector<HTMLButtonElement>('[data-handle-id="out"] button')!.focus();
    const unregisterNew = registry.register('handle', 'port', newFactory);
    expect(oldFactory).toHaveBeenCalledTimes(2);
    expect(newFactory).toHaveBeenCalledTimes(2);
    expect(disposedOld).toHaveLength(2);
    expect(new Set(disposedOld).size).toBe(2);
    expect(document.activeElement).toBe(nodeA);
    expect([...host.querySelectorAll('[data-handle-kind] button')].map((button) => button.textContent)).toEqual(['New handle', 'New handle']);
    unregisterOld();
    expect(disposedNew).toHaveLength(0);
    nodeA.querySelector<HTMLButtonElement>('[data-handle-id="out"] button')!.focus();
    unregisterNew();
    expect(disposedNew).toHaveLength(2);
    expect(new Set(disposedNew).size).toBe(2);
    expect(document.activeElement).toBe(nodeA);
    expect(host.querySelectorAll('[data-handle-kind]')).toHaveLength(2);
    expect(host.querySelectorAll('[data-handle-kind] button')).toHaveLength(0);
    canvas.destroy();
    expect(disposedOld).toHaveLength(2);
    expect(disposedNew).toHaveLength(2);
    expect(diagnostics).not.toHaveBeenCalled();
    host.remove();
  });

  it('updates renderer geometry after resize and does not loop on measurement requests', async () => {
    const observers: { callback: ResizeObserverCallback; observed: Set<Element> }[] = [];
    class Observer { entry: typeof observers[number]; constructor(callback: ResizeObserverCallback) { this.entry = { callback, observed: new Set() }; observers.push(this.entry); } observe(target: Element) { this.entry.observed.add(target); } unobserve(target: Element) { this.entry.observed.delete(target); } disconnect() { this.entry.observed.clear(); } }
    vi.stubGlobal('ResizeObserver', Observer);
    try {
      const geometries: number[] = []; const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
      registry.register('node', 'custom', () => ({ update(next) { geometries.push(next.geometry.width); next.commands.requestMeasurement(); }, dispose() {} }));
      const host = document.createElement('div'); document.body.append(host);
      const canvas = createWorkflowCanvas(host, { nodes: [graph.nodes[0]!], edges: [] }, { renderers: registry });
      const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
      Object.defineProperty(node, 'offsetWidth', { configurable: true, value: 180 });
      Object.defineProperty(node, 'offsetHeight', { configurable: true, value: 60 });
      const observer = observers.find(item => item.observed.has(node)); expect(observer).toBeDefined();
      observer!.callback([], {} as ResizeObserver);
      await Promise.resolve(); await Promise.resolve();
      expect(geometries).toEqual([180]);
      canvas.destroy(); host.remove();
    } finally { vi.unstubAllGlobals(); }
  });

  it('exposes and traces custom SVG edge content, and measures its bounds for fit and export', async () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    registry.register('edge', 'edge', (host) => { const shape = document.createElementNS('http://www.w3.org/2000/svg', 'text'); shape.textContent = 'Interactive connection'; shape.setAttribute('role', 'button'); host.append(shape); return { update() {}, dispose() {} }; });
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [...graph.nodes, { id: 'c', label: 'C', type: 'custom', position: { x: 600, y: 0 }, width: 100, height: 50 }], edges: [...graph.edges, { id: 'bc', source: 'b', target: 'c', type: 'edge' }] }, { renderers: registry, jumps: false });
    const svg = host.querySelector('svg[aria-label="Workflow connections"]')!;
    expect(svg.hasAttribute('aria-hidden')).toBe(false);
    const group = host.querySelector<SVGGElement>('[data-renderer-edge="bc"]')!;
    canvas.trace('a', { direction: 'out', depth: 1 });
    expect(group.dataset.traced).toBe('false'); expect(group.style.opacity).toBe('0.2');
    canvas.clearTrace(); expect(group.style.opacity).toBe(''); expect(group.dataset.traced).toBeUndefined();
    const rasterize = vi.fn(async (_svg: string, _w: number, _h: number) => new Blob(['png'], { type: 'image/png' }));
    await canvas.exportPng({ rasterize }); const originalWidth = rasterize.mock.calls[0]![1];
    vi.spyOn(group.firstElementChild!, 'getBoundingClientRect').mockReturnValue(rect(2000, 0, 100, 40));
    await canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls[1]![1]).toBeGreaterThan(originalWidth + 1000);
    canvas.destroy(); host.remove();
  });
});

it.each(['open', 'closed'] as const)('restores edge focus when replacing a renderer in a %s shadow root', mode => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  const dispose = vi.fn();
  const renderer = (host: Element) => {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shape.setAttribute('tabindex', '0'); host.append(shape);
    return { update() {}, dispose };
  };
  registry.register('edge', 'edge', renderer);
  const shell = document.createElement('div'); document.body.append(shell);
  const shadow = shell.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host);
  const canvas = createWorkflowCanvas(host, graph, { renderers: registry, jumps: false });
  try {
    const shape = host.querySelector<SVGElement>('[data-renderer-edge="ab"] path')!; shape.focus();
    expect(shadow.activeElement).toBe(shape);
    registry.register('edge', 'edge', renderer);
    expect(shadow.activeElement).toBe(host.querySelector('[data-edge-hit="ab"]'));
    expect(dispose).toHaveBeenCalledTimes(1);
  } finally { canvas.destroy(); shell.remove(); }
});
