// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

describe('canvas groups', () => {
  it('renders, exports and reparents ordinary subflow nodes under the opt-in parent policy', async () => {
    const host = document.createElement('div'); document.body.append(host);
    const graph = { nodes: [
      { id: 'child', label: 'Child', parentId: 'plain', position: { x: 20, y: 10 }, width: 20, height: 10 },
      { id: 'plain', label: 'Plain', position: { x: 100, y: 50 }, width: 100, height: 80 },
      { id: 'free', label: 'Free', position: { x: 220, y: 80 }, width: 20, height: 10 },
    ], edges: [{ id: 'link', source: 'plain', target: 'child' }] };
    const canvas = createWorkflowCanvas(host, graph, { parentPolicy: 'any-node' });
    expect(canvas.getNodeBounds('child')).toMatchObject({ x: 120, y: 60 }); expect(host.querySelector('[data-node-id="child"]')).not.toBeNull();
    const before = canvas.getNodeBounds('free'); expect(canvas.changeParent('free', 'plain')).toBe('committed');
    expect(canvas.getNodeBounds('free')).toEqual(before); expect(canvas.getNodeGeometryPolicy().parentPolicy).toBe('any-node');
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'plain')).not.toHaveProperty('group');
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls[0]![0]).toContain('Child'); expect(rasterize.mock.calls[0]![0]).toContain('Plain');
    canvas.destroy(); host.remove();
  });
  it('moves an ordinary-parent child with keyboard and pointer inside its parent extent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'plain', label: 'Parent', position: { x: 100, y: 50 }, width: 100, height: 80 },
      { id: 'child', label: 'Child', parentId: 'plain', position: { x: 70, y: 30 }, width: 20, height: 10, extent: 'parent', selected: true },
    ], edges: [] }, { parentPolicy: 'any-node' });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const child = host.querySelector<HTMLElement>('[data-node-id="child"]')!;
    child.focus(); child.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[1]?.position.x).toBe(80);
    const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; };
    child.dispatchEvent(pointer('pointerdown', 180)); child.dispatchEvent(pointer('pointermove', 300)); child.dispatchEvent(pointer('pointerup', 300));
    expect(canvas.getSnapshot().nodes[1]?.position.x).toBe(80); canvas.destroy(); host.remove();
  });
  it('requests expansion without mutation, ignores stale layouts and preserves the group screen anchor', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 50, group: { expanded: false } }], edges: [] });
    canvas.setViewport({ x: 10, y: 20, zoom: 2 });
    const events: number[] = []; canvas.on('groupToggle', (event) => events.push(event.requestId));
    const first = canvas.requestGroupToggle('g')!; const second = canvas.requestGroupToggle('g')!;
    expect(events).toEqual([first, second]); expect(canvas.getSnapshot().nodes[0]?.group?.expanded).toBe(false);
    const snapshot = canvas.getSnapshot(); const moved = { ...snapshot, nodes: snapshot.nodes.map((n) => ({ ...n, group: { expanded: true }, position: { x: 200, y: 80 } })) };
    expect(canvas.applyGroupLayout(first, moved)).toBe(false);
    expect(canvas.applyGroupLayout(second, moved)).toBe(true);
    expect(canvas.getSnapshot().nodes[0]?.group?.expanded).toBe(true);
    expect(canvas.getViewport()).toEqual({ x: -190, y: -40, zoom: 2 });
    canvas.destroy(); host.remove();
  });
  it('positions nested origins, hides collapsed descendants and keeps their data and edges', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 50, y: 30 }, width: 20, height: 10, origin: [0.5, 0.5] },
    ], edges: [{ id: 'edge', source: 'g', target: 'c' }] });
    expect(canvas.getNodeBounds('c')).toMatchObject({ x: 140, y: 75 });
    expect(host.querySelector<HTMLElement>('[data-node-id="c"]')?.style.left).toBe('140px');
    const snapshot = canvas.getSnapshot(); canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map((node) => node.id === 'g' ? { ...node, group: { expanded: false } } : node) });
    expect(host.querySelector('[data-node-id="c"]')).toBeNull(); expect(host.querySelector('[data-edge-id="edge"]')).toBeNull();
    expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(canvas.getSnapshot().edges).toHaveLength(1);
    canvas.destroy(); host.remove();
  });
  it('reports invalid parents and retains edges when the group is removed', () => {
    const host = document.createElement('div'); document.body.append(host); const diagnostics: string[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'bad', label: 'Bad', position: { x: 5, y: 5 }, parentId: 'missing' },
      { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    ], edges: [{ id: 'dangling', source: 'missing', target: 'a' }] }, { onDiagnostic: (d) => diagnostics.push(d.code) });
    expect(diagnostics).toContain('HIERARCHY_MISSING_PARENT'); expect(diagnostics).toContain('EDGE_SOURCE_MISSING');
    expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(canvas.getSnapshot().edges).toHaveLength(1);
    canvas.destroy(); host.remove();
  });

  it('clamps child drag and keyboard movement to its parent extent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 70, y: 30 }, width: 20, height: 10, extent: 'parent', selected: true },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    child.focus(); child.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[1]?.position.x).toBe(80);
    const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    child.dispatchEvent(event('pointerdown', 180)); child.dispatchEvent(event('pointermove', 300)); child.dispatchEvent(event('pointerup', 300));
    expect(canvas.getSnapshot().nodes[1]?.position.x).toBe(80);
    canvas.destroy(); host.remove();
  });

  it('resizes a nested child through a pointer and retains its parent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 400, height: 200, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 50, y: 30 }, width: 200, height: 60, selected: true, resizable: true },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const handle = host.querySelector<HTMLElement>('[data-workflow-control-owner="c"] [data-resize-handle="e"]')!;
    const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    handle.dispatchEvent(event('pointerdown', 350)); root.dispatchEvent(event('pointermove', 390)); root.dispatchEvent(event('pointerup', 390));
    expect(canvas.getSnapshot().nodes[1]).toMatchObject({ width: 240, parentId: 'g', position: { x: 50, y: 30 } });
    canvas.destroy(); host.remove();
  });

  it('expands the parent atomically when a child moves left and preserves its sibling screen position', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 10, y: 20 }, width: 20, height: 10, expandParent: true, selected: true },
      { id: 's', label: 'Sibling', parentId: 'g', position: { x: 60, y: 20 }, width: 20, height: 10 },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    child.focus(); child.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }));
    expect(canvas.getNodeBounds('c')?.x).toBe(90); expect(canvas.getNodeBounds('s')?.x).toBe(160);
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 90, y: 50 }, width: 110 });
    canvas.destroy(); host.remove();
  });
  it('clamps a child resize at its parent edge', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 70, y: 20 }, width: 20, height: 10, extent: 'parent', selected: true, resizable: true },
    ], edges: [] });
    const handle = host.querySelector<HTMLElement>('[data-workflow-control-owner="c"] [data-resize-handle="e"]')!;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[1]?.width).toBe(30);
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[1]?.width).toBe(30); canvas.destroy(); host.remove();
  });

  it('rejects a layout when the graph changed after the request', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Original', position: { x: 0, y: 0 }, group: { expanded: false } }], edges: [] });
    const old = canvas.getSnapshot(); const request = canvas.requestGroupToggle('g')!;
    canvas.graphState.updateNode('g', { label: 'Changed' });
    expect(canvas.applyGroupLayout(request, { ...old, nodes: old.nodes.map((node) => ({ ...node, group: { expanded: true } })) })).toBe(false);
    expect(canvas.getSnapshot().nodes[0]?.label).toBe('Changed'); canvas.destroy(); host.remove();
  });
  it('moves descendant DOM during group drag before pointer up', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true }, selected: true },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 10, y: 20 }, width: 20, height: 10 },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const group = host.querySelector<HTMLElement>('[data-node-id="g"]')!; const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    group.dispatchEvent(event('pointerdown', 100)); group.dispatchEvent(event('pointermove', 130));
    expect(child.style.left).toBe('140px'); group.dispatchEvent(event('pointercancel', 130)); canvas.destroy(); host.remove();
  });
  it('uses measured custom width for an origin without an explicit width', () => {
    const host = document.createElement('div'); document.body.append(host);
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId === 'n' ? 100 : 0; });
    try {
      const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 100, y: 0 }, origin: [0.5, 0] }], edges: [] });
      expect(canvas.getNodeBounds('n')?.x).toBe(50); expect(host.querySelector<HTMLElement>('[data-node-id="n"]')?.style.left).toBe('50px');
      canvas.destroy();
    } finally { spy.mockRestore(); host.remove(); }
  });

  it('preserves the current viewport anchor if the user pans and zooms while layout is pending', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 100, y: 50 }, group: { expanded: false } }], edges: [] });
    const request = canvas.requestGroupToggle('g')!; const old = canvas.getSnapshot();
    canvas.setViewport({ x: 25, y: 40, zoom: 2 });
    expect(canvas.applyGroupLayout(request, { ...old, nodes: old.nodes.map((n) => ({ ...n, position: { x: 120, y: 60 }, group: { expanded: true } })) })).toBe(true);
    expect(canvas.getViewport()).toEqual({ x: -15, y: 20, zoom: 2 }); canvas.destroy(); host.remove();
  });

  it('does not report committed when controlled host accepts only part of parent expansion', () => {
    const host = document.createElement('div'); document.body.append(host);
    let canvas!: ReturnType<typeof createWorkflowCanvas>; const events: string[] = [];
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 70, y: 20 }, width: 25, height: 20, expandParent: true, selected: true, resizable: true },
    ], edges: [] }, { controlled: { nodes: true }, onChange(next) {
      const current = canvas.getSnapshot(); canvas.setGraph({ ...current, nodes: current.nodes.map((node) => node.id === 'c' ? next.nodes.find((n) => n.id === 'c')! : node) });
    } });
    canvas.on('resize', (event) => { if (event.type === 'resizeEnd') events.push(event.outcome ?? ''); });
    host.querySelector<HTMLElement>('[data-workflow-control-owner="c"] [data-resize-handle="e"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100); expect(events).not.toContain('committed');
    canvas.destroy(); host.remove();
  });
  it('keeps children in place when a group is resized from its west edge', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true }, selected: true, resizable: true },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 20, y: 20 }, width: 20, height: 10 },
    ], edges: [] });
    host.querySelector<HTMLElement>('[data-workflow-control-owner="g"] [data-resize-handle="w"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }));
    expect(canvas.getNodeBounds('g')?.x).toBe(90); expect(canvas.getNodeBounds('c')?.x).toBe(120);
    canvas.destroy(); host.remove();
  });

  it('does not move a selected child hidden by a collapsed group', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: false } },
      { id: 'hidden', label: 'Child', parentId: 'g', position: { x: 10, y: 20 }, selected: true },
      { id: 'a', label: 'Visible', position: { x: 400, y: 50 }, selected: true },
    ], edges: [] });
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.focus();
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes.find((node) => node.id === 'hidden')?.position).toEqual({ x: 10, y: 20 });
    expect(canvas.getSnapshot().nodes.find((node) => node.id === 'a')?.position.x).toBe(420); canvas.destroy(); host.remove();
  });

  it.each(['drag', 'resize', 'connection'] as const)('cancels active %s when ancestor collapses', (gesture) => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 200, height: 120, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 10, y: 20 }, width: 50, height: 40, selected: true, resizable: true, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    const outcomes: string[] = []; canvas.on('move', (event) => outcomes.push(event.type)); canvas.on('resize', (event) => outcomes.push(event.outcome ?? '')); canvas.on('connection', (event) => outcomes.push(event.outcome ?? ''));
    const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    if (gesture === 'drag') { child.dispatchEvent(event('pointerdown', 10)); child.dispatchEvent(event('pointermove', 30)); }
    if (gesture === 'resize') { host.querySelector<HTMLElement>('[data-workflow-control-owner="c"] [data-resize-handle="e"]')!.dispatchEvent(event('pointerdown', 10)); root.dispatchEvent(event('pointermove', 30)); }
    if (gesture === 'connection') child.querySelector<HTMLElement>('[data-handle-kind="source"]')!.click();
    const before = canvas.getSnapshot(); canvas.setGraph({ ...before, nodes: before.nodes.map((node) => node.id === 'g' ? { ...node, group: { expanded: false } } : node) });
    expect(outcomes).toContain(gesture === 'drag' ? 'cancel' : 'cancelled'); expect(host.querySelector('[data-node-id="c"]')).toBeNull();
    root.dispatchEvent(event('pointerup', 30)); expect(canvas.getSnapshot().nodes[1]?.position).toEqual({ x: 10, y: 20 });
    canvas.destroy(); host.remove();
  });

  it('recalculates nested origin geometry when observed content width changes', () => {
    const host = document.createElement('div'); document.body.append(host); let width = 100;
    const observers: { callback: ResizeObserverCallback; observed: Set<Element> }[] = [];
    const oldObserver = window.ResizeObserver;
    class Observer { entry: typeof observers[number]; constructor(callback: ResizeObserverCallback) { this.entry = { callback, observed: new Set() }; observers.push(this.entry); } observe(target: Element) { this.entry.observed.add(target); } unobserve(target: Element) { this.entry.observed.delete(target); } disconnect() { this.entry.observed.clear(); } }
    window.ResizeObserver = Observer as unknown as typeof ResizeObserver;
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId === 'g' ? width : this.dataset.nodeId === 'c' ? 20 : 0; });
    try {
      const canvas = createWorkflowCanvas(host, { nodes: [
        { id: 'g', label: 'Group', position: { x: 100, y: 50 }, origin: [0.5, 0], height: 100, group: { expanded: true } },
        { id: 'c', label: 'Child', parentId: 'g', position: { x: 10, y: 20 }, width: 20, height: 10 },
      ], edges: [] });
      const group = host.querySelector<HTMLElement>('[data-node-id="g"]')!; const observer = observers.find(item => item.observed.has(group)); expect(observer).toBeDefined();
      expect(canvas.getNodeBounds('c')?.x).toBe(60); width = 140; observer!.callback([], {} as ResizeObserver);
      expect(canvas.getNodeBounds('c')?.x).toBe(40); expect(host.querySelector<HTMLElement>('[data-node-id="c"]')?.style.left).toBe('40px'); canvas.destroy();
    } finally { spy.mockRestore(); window.ResizeObserver = oldObserver; host.remove(); }
  });

  it('keeps children stationary during the preview of resizing a group west edge', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true }, selected: true, resizable: true },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 20, y: 20 }, width: 20, height: 10 },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const handle = host.querySelector<HTMLElement>('[data-workflow-control-owner="g"] [data-resize-handle="w"]')!;
    const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    handle.dispatchEvent(event('pointerdown', 100)); root.dispatchEvent(event('pointermove', 90));
    expect(host.querySelector<HTMLElement>('[data-node-id="c"]')?.style.left).toBe('120px'); root.dispatchEvent(event('pointercancel', 90)); canvas.destroy(); host.remove();
  });

  it('previews and commits a group resize constrained by its child', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 100, height: 100, group: { expanded: true }, selected: true, resizable: true },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 60, y: 50 }, width: 20, height: 20, extent: 'parent' },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const group = host.querySelector<HTMLElement>('[data-node-id="g"]')!; const handle = host.querySelector<HTMLElement>('[data-workflow-control-owner="g"] [data-resize-handle="se"]')!;
    const event = (type: string, x: number, y: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    handle.dispatchEvent(event('pointerdown', 100, 100)); root.dispatchEvent(event('pointermove', 20, 20));
    expect(group.style.width).toBe('80px'); expect(group.style.height).toBe('70px');
    root.dispatchEvent(event('pointerup', 20, 20)); expect(canvas.getSnapshot().nodes[0]).toMatchObject({ width: 80, height: 70 }); canvas.destroy(); host.remove();
  });

  it.each([false, true])('previews child resize within parent, expandParent=%s, and rolls back', (expandParent) => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 70, y: 10 }, width: 20, height: 20, extent: 'parent', expandParent, selected: true, resizable: true },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const group = host.querySelector<HTMLElement>('[data-node-id="g"]')!; const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
    host.querySelector<HTMLElement>('[data-workflow-control-owner="c"] [data-resize-handle="e"]')!.dispatchEvent(event('pointerdown', 90)); root.dispatchEvent(event('pointermove', 130));
    expect(child.style.width).toBe(expandParent ? '60px' : '30px'); expect(group.style.width).toBe(expandParent ? '130px' : '100px');
    root.dispatchEvent(event('pointercancel', 130)); expect(group.style.width).toBe('100px'); expect(child.style.width).toBe('20px');
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100); canvas.destroy(); host.remove();
  });

  it.each(['keyboard', 'pointer'] as const)('does not report successful %s move when host only accepts child expansion', (mode) => {
    const host = document.createElement('div'); document.body.append(host); let canvas!: ReturnType<typeof createWorkflowCanvas>; const outcomes: string[] = [];
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'c', label: 'Child', parentId: 'g', position: { x: 70, y: 10 }, width: 20, height: 20, expandParent: true, selected: true },
    ], edges: [] }, { controlled: { nodes: true }, onChange(next) {
      const current = canvas.getSnapshot(); canvas.setGraph({ ...current, nodes: current.nodes.map((node) => node.id === 'c' ? next.nodes.find((item) => item.id === 'c')! : node) });
    } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    canvas.on('move', (event) => outcomes.push(event.type)); const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    if (mode === 'keyboard') { child.focus(); child.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true })); }
    else { const event = (type: string, x: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; }; child.dispatchEvent(event('pointerdown', 70)); child.dispatchEvent(event('pointermove', 90)); child.dispatchEvent(event('pointerup', 90)); }
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100); expect(canvas.getSnapshot().nodes[1]?.position.x).toBe(90);
    expect(outcomes.at(-1)).toBe('cancel'); expect(outcomes).not.toContain('end'); canvas.destroy(); host.remove();
  });

});
