// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasEdge } from '../canvas.js';
import { parseWorkflowMarkerReference } from '../edge-marker-export.js';
import { browserComputedStyle } from './computed-style-overrides.js';

afterEach(() => document.body.replaceChildren());
const ns = 'http://www.w3.org/2000/svg';

it('validates each requested marker, preserving missing and duplicate error precedence', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', markerStart: 'first', markerEnd: 'second' }] });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const makeDefs = (entries: readonly (readonly [string, string])[]) => {
    const defs = document.createElementNS(ns, 'defs');
    for (const [tag, id] of entries) { const element = document.createElementNS(ns, tag); element.id = id; defs.append(element); }
    return defs;
  };
  await canvas.exportPng({ rasterize, resolveMarkerDefinitions: () => makeDefs([['marker', 'second'], ['marker', 'first']]) });
  expect(rasterize).toHaveBeenCalledOnce(); rasterize.mockClear();
  await expect(canvas.exportPng({ rasterize, resolveMarkerDefinitions: () => makeDefs([['path', 'first'], ['marker', 'second']]) })).rejects.toThrow('Missing marker definition: "first"');
  await expect(canvas.exportPng({ rasterize, resolveMarkerDefinitions: () => makeDefs([['marker', 'second'], ['path', 'second']]) })).rejects.toThrow('Duplicate marker definition: "second"');
  await expect(canvas.exportPng({ rasterize, resolveMarkerDefinitions: () => makeDefs([]) })).rejects.toThrow('Missing marker definition: "first"');
  expect(rasterize).not.toHaveBeenCalled(); canvas.destroy();
});

it('preserves a host marker and local gradient in the PNG without changing its live definition', async () => {
  const defsSvg = document.createElementNS(ns, 'svg'); const defs = document.createElementNS(ns, 'defs'); defsSvg.append(defs); document.body.append(defsSvg);
  const gradient = document.createElementNS(ns, 'linearGradient'); gradient.id = 'paint-1';
  const stop = document.createElementNS(ns, 'stop'); stop.setAttribute('stop-color', 'rgb(255, 0, 0)'); gradient.append(stop); defs.append(gradient);
  const marker = document.createElementNS(ns, 'marker'); marker.id = 'host marker #1'; marker.setAttribute('viewBox', '0 0 10 10');
  const shape = document.createElementNS(ns, 'path'); shape.setAttribute('d', 'M0 0L10 5L0 10Z'); shape.setAttribute('fill', 'url(#paint-1)'); marker.append(shape); defs.append(marker);
  const original = defsSvg.outerHTML; const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: marker.id };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  const path = host.querySelector('[data-edge-id="e"]')!;
  expect(parseWorkflowMarkerReference(path.getAttribute('marker-end'))).toBe(marker.id);
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  // A browser computes the presentation attribute; jsdom ignores it.
  const computed = browserComputedStyle(new Map([[shape, { fill: 'url("#paint-1")' }]]));
  try { await canvas.exportPng({ rasterize }); } finally { computed.mockRestore(); }
  const svg = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
  expect(svg.getElementById(marker.id)?.querySelector('path')?.getAttribute('fill')).toMatch(/paint-1/);
  expect(svg.getElementById('paint-1')?.localName).toBe('linearGradient');
  expect(defsSvg.outerHTML).toBe(original); canvas.destroy();
});

it('does not recolor a host marker when edge selection changes', () => {
  const defsSvg = document.createElementNS(ns, 'svg'); const marker = document.createElementNS(ns, 'marker'); marker.id = 'host-marker';
  const path = document.createElementNS(ns, 'path'); path.setAttribute('fill', 'orange'); marker.append(path); defsSvg.append(marker); document.body.append(defsSvg);
  const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: marker.id };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  canvas.graphState.updateEdge('e', { selected: true }); expect(path.getAttribute('fill')).toBe('orange'); canvas.destroy();
});

it('fails before rasterizing when an explicit marker cannot be resolved', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: 'missing-marker' };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  await expect(canvas.exportPng({ rasterize })).rejects.toThrow(/marker/i); expect(rasterize).not.toHaveBeenCalled(); canvas.destroy();
});

it('lets the host supply a self-contained marker snapshot when automatic copying cannot support its definition', async () => {
  const hostSvg = document.createElementNS(ns, 'svg'); const marker = document.createElementNS(ns, 'marker'); marker.id = 'custom-marker';
  const text = document.createElementNS(ns, 'text'); text.textContent = 'X'; marker.append(text); hostSvg.append(marker); document.body.append(hostSvg);
  const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: marker.id };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  const resolveMarkerDefinitions = vi.fn(async (_ids: readonly string[]) => { const defs = document.createElementNS(ns, 'defs'); const copy = document.createElementNS(ns, 'marker'); copy.id = marker.id; const shape = document.createElementNS(ns, 'path'); shape.setAttribute('fill', 'orange'); copy.append(shape); defs.append(copy); return defs; });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  await canvas.exportPng({ rasterize, resolveMarkerDefinitions } as Parameters<typeof canvas.exportPng>[0]);
  expect(resolveMarkerDefinitions).toHaveBeenCalledOnce(); expect(rasterize).toHaveBeenCalledOnce(); expect(marker.querySelector('text')?.textContent).toBe('X'); canvas.destroy();
});

it('rejects incomplete or external host snapshots before calling the rasterizer', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: 'host-marker' };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  for (const fill of ['url(#missing)', 'url(https://example.test/image.svg#paint)']) {
    const defs = document.createElementNS(ns, 'defs'); const marker = document.createElementNS(ns, 'marker'); marker.id = 'host-marker';
    const shape = document.createElementNS(ns, 'path'); shape.setAttribute('fill', fill); marker.append(shape); defs.append(marker);
    await expect(canvas.exportPng({ rasterize, resolveMarkerDefinitions: () => defs })).rejects.toThrow();
  }
  expect(rasterize).not.toHaveBeenCalled(); canvas.destroy();
});

it('renders descriptor units, angle and nullable color without mutating the input', () => {
  const host = document.createElement('div'); document.body.append(host);
  const marker = { type: 'arrowclosed' as const, orient: '45deg', markerUnits: 'userSpaceOnUse' as const, color: null };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', markerEnd: marker }] });
  const reference = host.querySelector('[data-edge-id="e"]')!.getAttribute('marker-end')!; const id = reference.match(/^url\(#(.+)\)$/)![1]!;
  const rendered = document.getElementById(id)!; expect(rendered.getAttribute('markerUnits')).toBe('userSpaceOnUse'); expect(rendered.getAttribute('orient')).toBe('45deg'); expect(marker.color).toBeNull(); canvas.destroy();
});

it('preserves explicit marker default orientation and dimensions in the exported scene', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', markerStart: { type: 'arrowclosed' }, markerEnd: { type: 'arrow' } }] });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  await canvas.exportPng({ rasterize });
  const svg = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
  for (const end of ['start', 'end']) {
    const path = svg.querySelector('[data-edge-id="e"]')!;
    const id = parseWorkflowMarkerReference(path.getAttribute(`marker-${end}`))!;
    const marker = svg.getElementById(id)!;
    expect(marker.getAttribute('orient')).toBe('auto-start-reverse');
    expect(marker.getAttribute('markerWidth')).toBe('12.5');
    expect(marker.getAttribute('markerHeight')).toBe('12.5');
  }
  canvas.destroy();
});

it('aborts a pending host marker resolver without invoking the rasterizer', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: 'marker' };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  const controller = new AbortController(); const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const exporting = canvas.exportPng({ signal: controller.signal, rasterize, resolveMarkerDefinitions: () => new Promise(() => {}) });
  controller.abort(new Error('cancelled')); await expect(exporting).rejects.toThrow('cancelled'); expect(rasterize).not.toHaveBeenCalled(); canvas.destroy();
});

it('rejects an outdated marker snapshot if the graph changes during host resolution', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge: WorkflowCanvasEdge = { id: 'e', source: 'a', target: 'b', markerEnd: 'marker' };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  let resolve!: (defs: SVGDefsElement) => void; const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const exporting = canvas.exportPng({ rasterize, resolveMarkerDefinitions: () => new Promise<SVGDefsElement>(done => { resolve = done; }) });
  canvas.graphState.updateEdge('e', { label: 'changed' }); const defs = document.createElementNS(ns, 'defs'); const marker = document.createElementNS(ns, 'marker'); marker.id = 'marker'; defs.append(marker); resolve(defs);
  await expect(exporting).rejects.toThrow(/changed/); expect(rasterize).not.toHaveBeenCalled(); canvas.destroy();
});
