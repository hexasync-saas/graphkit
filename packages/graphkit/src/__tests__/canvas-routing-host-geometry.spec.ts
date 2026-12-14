// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';
import { routeEdges } from '../routing/index.js';
import type { WorkflowRoutingMeasurement } from '../routing-geometry.js';
import * as routing from '../routing/route-edges.js';
import * as jumps from '../jump-links.js';

it('uses internal snapshot routing only with fresh plain geometry, including jump passes', () => {
  const routeSpy = vi.spyOn(routing, 'routeEdgesFromSnapshot');
  const jumpSpy = vi.spyOn(jumps, 'classifyJumpsFromSnapshot');
  const outline = { x: 0, y: 0, width: 80, height: 50 };
  const envelope = { x: 0, y: 0, width: 100, height: 50 };
  const measurement = new Proxy({ outline, envelope }, {});
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { routing: { measureNodeGeometry: node => node.id === 'a' ? measurement : undefined } });
  try {
    expect(routeSpy).toHaveBeenCalled(); expect(jumpSpy).toHaveBeenCalled();
    for (const [rects] of routeSpy.mock.calls) for (const rect of rects) {
      expect(Object.getPrototypeOf(rect)).toBe(Object.prototype);
      expect(Object.values(Object.getOwnPropertyDescriptors(rect)).every(descriptor => 'value' in descriptor)).toBe(true);
      if (rect.envelope) {
        expect(Object.getPrototypeOf(rect.envelope)).toBe(Object.prototype);
        expect(rect.envelope).not.toBe(envelope);
        expect(Object.values(Object.getOwnPropertyDescriptors(rect.envelope)).every(descriptor => 'value' in descriptor)).toBe(true);
      }
    }
    for (const [, rects] of jumpSpy.mock.calls) for (const rect of rects) expect(Object.getPrototypeOf(rect)).toBe(Object.prototype);
  } finally { canvas.destroy(); host.remove(); routeSpy.mockRestore(); jumpSpy.mockRestore(); }
});

it('retains a previously resolved handle route while its node is temporarily unmeasured', () => {
  let ready = true; let handleReady = true;
  const box = (x: number, width: number, height: number) => ({ x, y: 0, left: x, right: x + width, top: 0, bottom: height, width, height, toJSON() {} } as DOMRect);
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const node = this.closest<HTMLElement>('[data-node-id]'); const x = node?.dataset.nodeId === 'b' ? 300 : 0;
    if (this.dataset.handleKind) return box(x + (this.dataset.handleKind === 'source' ? 100 : 0), handleReady ? 10 : 0, handleReady ? 10 : 0);
    return box(x, node ? 100 : 800, 50);
  });
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId ? (ready ? 100 : 0) : 0; });
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId ? (ready ? 50 : 0) : 0; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [{ id: 'e', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' }] }, { jumps: false, routing: { requireMeasured: true } });
  try {
    const before = canvas.getEdgeRoute('e')!.path; const path = host.querySelector<SVGPathElement>('[data-edge-id="e"]')!;
    expect(path.getAttribute('d')).toBe(before);
    ready = false; handleReady = false; canvas.updateNodeInternals('a');
    expect(canvas.getEdgeRoute('e')!.path).toBe(before);
    expect(path.getAttribute('d')).toBe(before); expect(path.style.display).not.toBe('none');
    canvas.graphState.updateNode('a', { handles: [] }); expect(canvas.getEdgeRoute('e')).toBeUndefined();
    canvas.graphState.updateNode('a', { handles: [{ id: 'out', kind: 'source', side: 'right' }] });
    ready = true; canvas.updateNodeInternals('a');
    expect(canvas.getEdgeRoute('e')).toBeUndefined();
    handleReady = true; canvas.updateNodeInternals('a'); expect(canvas.getEdgeRoute('e')).toBeDefined();
  } finally { canvas.destroy(); host.remove(); bounds.mockRestore(); width.mockRestore(); height.mockRestore(); }
});

it('routes a collapsed group through its host-measured outline and avoids the whole envelope', () => {
  const host = document.createElement('div'); document.body.append(host);
  const geometry = (node: Readonly<WorkflowCanvasNode>): WorkflowRoutingMeasurement | undefined => node.id === 'g' ? { outline: { x: 0, y: 0, width: 280, height: 84 } } : undefined;
  const options: NonNullable<Parameters<typeof createWorkflowCanvas>[2]> = { jumps: false, routing: { measureNodeGeometry: geometry } };
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 310, height: 84, group: { expanded: false } },
    { id: 't', label: 'Target', position: { x: 400, y: 0 }, width: 100, height: 100 },
  ], edges: [{ id: 'gt', source: 'g', target: 't' }] }, options);
  try {
    const expected = routeEdges([{ id: 'g', x: 0, y: 0, w: 280, h: 84, envelope: { x: 0, y: 0, w: 310, h: 84 } }, { id: 't', x: 400, y: 0, w: 100, h: 100 }], [{ id: 'gt', source: 'g', target: 't' }]).get('gt')!;
    expect(canvas.getEdgeRoute('gt')!.path).toBe(expected.path);
  } finally { canvas.destroy(); host.remove(); }
});

it('remeasures host geometry after layout and preserves controlled graph ownership', () => {
  let cardWidth = 280;
  const measure = (node: Readonly<WorkflowCanvasNode>): WorkflowRoutingMeasurement | undefined => node.id === 'g' ? { outline: { x: 0, y: 0, width: cardWidth, height: 84 } } : undefined;
  const options: NonNullable<Parameters<typeof createWorkflowCanvas>[2]> = { jumps: false, controlled: { nodes: true }, routing: { measureNodeGeometry: measure } };
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 310, height: 84, group: { expanded: false } },
    { id: 't', label: 'Target', position: { x: 400, y: 0 }, width: 100, height: 100 },
  ], edges: [{ id: 'gt', source: 'g', target: 't' }] }, options);
  try {
    const graph = canvas.getSnapshot(); const before = canvas.getEdgeRoute('gt')!.path;
    canvas.setViewerState({ layoutPending: true }); cardWidth = 250; canvas.updateNodeInternals('g');
    expect(canvas.getEdgeRoute('gt')!.path).toBe(before);
    canvas.setViewerState({ layoutPending: false });
    expect(canvas.getEdgeRoute('gt')!.path).not.toBe(before); expect(canvas.getSnapshot()).toEqual(graph);
  } finally { canvas.destroy(); host.remove(); }
});

it('reports preview geometry during drag and resize while controlled graph remains unchanged', () => {
  const callbacks: FrameRequestCallback[] = []; const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { callbacks.push(cb); return callbacks.length; });
  const seen: { x: number; y: number; width: number; height: number }[] = [];
  const measure = (node: Readonly<WorkflowCanvasNode>, geometry: Readonly<{ x: number; y: number; width: number; height: number }>): WorkflowRoutingMeasurement | undefined => {
    if (node.id !== 'g') return undefined; seen.push({ ...geometry });
    return { outline: { x: 0, y: 0, width: Math.max(1, geometry.width - 30), height: geometry.height } };
  };
  const options: NonNullable<Parameters<typeof createWorkflowCanvas>[2]> = { jumps: false, controlled: { nodes: true }, routing: { measureNodeGeometry: measure } };
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 310, height: 84, group: { expanded: false }, selected: true, resizable: true },
    { id: 't', label: 'Target', position: { x: 500, y: 0 }, width: 100, height: 100 },
  ], edges: [{ id: 'gt', source: 'g', target: 't' }] }, options);
  const event = (type: string, x: number) => { const value = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(value, 'pointerId', { value: 4 }); return value; };
  try {
    const initial = canvas.getSnapshot(); canvas.setViewport({ x: 0, y: 0, zoom: 1 }); seen.length = 0;
    const node = host.querySelector<HTMLElement>('[data-node-id="g"]')!;
    node.dispatchEvent(event('pointerdown', 0)); node.dispatchEvent(event('pointermove', 40)); callbacks.splice(0).forEach(cb => cb(0));
    expect(seen.some(item => item.x === 40)).toBe(true); node.dispatchEvent(event('pointercancel', 40));
    seen.length = 0;
    const resize = host.querySelector<HTMLElement>('[data-workflow-control-owner="g"] [data-resize-handle="e"]')!;
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    resize.dispatchEvent(event('pointerdown', 310)); root.dispatchEvent(event('pointermove', 350));
    expect(seen.some(item => item.width === 350)).toBe(true); root.dispatchEvent(event('pointercancel', 350));
    expect(canvas.getSnapshot()).toEqual(initial);
  } finally { canvas.destroy(); host.remove(); raf.mockRestore(); }
});

it('reports invalid host geometry and safely falls back to the full node', () => {
  const errors: string[] = []; const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 310, height: 84, group: { expanded: false } },
    { id: 't', label: 'Target', position: { x: 400, y: 0 }, width: 100, height: 100 },
  ], edges: [{ id: 'gt', source: 'g', target: 't' }] }, {
    jumps: false, onDiagnostic: item => errors.push(item.code),
    routing: { measureNodeGeometry: node => node.id === 'g' ? { outline: { x: 0, y: 0, width: Infinity, height: 84 } } : undefined },
  });
  try { expect(errors).toContain('ROUTING_GEOMETRY_FAILED'); expect(canvas.getEdgeRoute('gt')?.source.x).toBe(310); }
  finally { canvas.destroy(); host.remove(); }
});

it('does not overwrite a reentrant graph update from the host measurement callback', () => {
  const host = document.createElement('div'); document.body.append(host); let mutate = false;
  let canvas!: ReturnType<typeof createWorkflowCanvas>;
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 310, height: 84, group: { expanded: false } },
    { id: 't', label: 'Target', position: { x: 400, y: 0 }, width: 100, height: 100 },
  ], edges: [{ id: 'gt', source: 'g', target: 't' }] }, { jumps: false, routing: { measureNodeGeometry(node) {
    if (node.id === 'g' && mutate) { mutate = false; canvas.graphState.updateNode('t', { position: { x: 600, y: 0 } }); }
    return node.id === 'g' ? { outline: { x: 0, y: 0, width: 280, height: 84 } } : undefined;
  } } });
  try { mutate = true; canvas.updateNodeInternals('g'); expect(canvas.getSnapshot().nodes.find(node => node.id === 't')!.position.x).toBe(600); expect(canvas.getEdgeRoute('gt')!.target.x).toBe(600); }
  finally { canvas.destroy(); host.remove(); }
});

it('allows a host measurement callback to request one reentrant remeasurement', () => {
  const host = document.createElement('div'); document.body.append(host); let request = false; let calls = 0;
  let canvas!: ReturnType<typeof createWorkflowCanvas>;
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 310, height: 84, group: { expanded: false } },
    { id: 't', label: 'Target', position: { x: 400, y: 0 }, width: 100, height: 100 },
  ], edges: [{ id: 'gt', source: 'g', target: 't' }] }, { jumps: false, routing: { measureNodeGeometry(node) {
    if (node.id !== 'g') return undefined; calls++;
    if (request) { request = false; canvas.updateNodeInternals('g'); }
    return { outline: { x: 0, y: 0, width: 280, height: 84 } };
  } } });
  try { calls = 0; request = true; canvas.updateNodeInternals('g'); expect(calls).toBe(1); expect(canvas.getEdgeRoute('gt')!.source.x).toBe(140); }
  finally { canvas.destroy(); host.remove(); }
});
