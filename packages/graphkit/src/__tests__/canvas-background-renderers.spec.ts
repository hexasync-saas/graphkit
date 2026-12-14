// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvasBackground } from '../canvas-composition.js';
import { createWorkflowCanvas } from '../canvas.js';

type Context = { patternId: string; viewport: { x: number; y: number; zoom: number } };
type Renderers = { pattern?: (element: SVGElement, context: Context) => { update(context: Context): void; dispose(): void }; patternContainer?: (element: SVGElement, context: Context) => { update(context: Context): void; dispose(): void }; overlay?: (element: SVGElement, context: Context) => { update(context: Context): void; dispose(): void } };
type Layer = ReturnType<typeof createWorkflowCanvasBackground> & { setRenderers(renderers: Renderers): void };
const make = (renderers: Renderers): Layer => (createWorkflowCanvasBackground as unknown as (doc: Document, options: object, renderers: Renderers) => Layer)(document, { pattern: 'dots', id: 'slot' }, renderers);
const renderer = (name: string, updates: Context[], dispose: () => void) => (container: SVGElement, context: Context) => { const text = document.createElementNS('http://www.w3.org/2000/svg', 'text'); text.textContent = name; container.append(text); updates.push(context); return { update(next: Context) { updates.push(next); }, dispose }; };

it('mounts pattern and overlay once, updates viewport, and disposes once', () => {
  const updates: Context[] = []; const dispose = vi.fn(); const layer = make({ pattern: renderer('pattern', updates, dispose), overlay: renderer('overlay', updates, dispose) });
  try {
    expect(layer.element.querySelector('pattern')!.textContent).toContain('pattern'); expect(layer.element.lastElementChild?.textContent).toBe('overlay');
    expect(updates[0]!.patternId).toBe(layer.element.querySelector('pattern')!.id); layer.update({ x: 3, y: -4, zoom: 2 });
    expect(updates.slice(-2).every(value => value.viewport.x === 3 && value.viewport.zoom === 2)).toBe(true);
    layer.setOptions({ pattern: 'lines', id: 'new' }); expect(layer.element.querySelector('pattern')!.textContent).toContain('pattern');
  } finally { layer.destroy(); layer.destroy(); }
  expect(dispose).toHaveBeenCalledTimes(2);
});

it('replaces the pattern container and leaves old renderers active after a failed replacement', () => {
  const dispose = vi.fn(); const updates: Context[] = []; const layer = make({ pattern: renderer('old', updates, dispose) });
  try {
    const before = layer.element.outerHTML;
    expect(() => layer.setRenderers({ pattern: () => { throw new Error('mount failed'); } })).toThrow('mount failed');
    expect(layer.element.outerHTML).toBe(before); expect(dispose).not.toHaveBeenCalled();
    layer.setRenderers({ patternContainer: (container, context) => { const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern'); pattern.id = context.patternId; container.append(pattern); return { update(next) { pattern.id = next.patternId; }, dispose() {} }; }, pattern: () => { throw new Error('ignored when pattern container is supplied'); } });
    expect(dispose).toHaveBeenCalledOnce(); expect(layer.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${layer.element.querySelector('pattern')!.id})`);
  } finally { layer.destroy(); }
});

it('cleans up staged renderers if a later mount fails and preserves the old rendering', () => {
  const oldDispose = vi.fn(); const stagedDispose = vi.fn(); const layer = make({ pattern: renderer('old', [], oldDispose) });
  try {
    const before = layer.element.outerHTML;
    expect(() => layer.setRenderers({ pattern: renderer('new', [], stagedDispose), overlay: () => { throw new Error('overlay failed'); } })).toThrow('overlay failed');
    expect(layer.element.outerHTML).toBe(before); expect(stagedDispose).toHaveBeenCalledOnce(); expect(oldDispose).not.toHaveBeenCalled();
  } finally { layer.destroy(); }
  expect(oldDispose).toHaveBeenCalledOnce();
});

it('keeps callbacks outside the graph, supports controlled updates, and excludes background slots from PNG', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const dispose = vi.fn(); const updates: Context[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { controlled: { nodes: true }, composition: { background: { pattern: 'dots' } }, backgroundRenderers: { overlay: renderer('Background custom SVG', updates, dispose) } });
  try {
    const before = canvas.getSnapshot(); canvas.graphState.updateNode('a', { label: 'Rejected' }); expect(canvas.getSnapshot()).toEqual(before);
    canvas.setViewport({ x: 10, y: 20, zoom: 2 }); expect(updates.at(-1)?.viewport.zoom).toBe(2);
    canvas.setComposition({ background: { color: 'red' } }); expect(updates.at(-1)?.viewport.x).toBe(10);
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls[0]![0]).not.toContain('Background custom SVG'); expect(canvas.getSnapshot()).toEqual(before);
    canvas.setBackgroundRenderers({}); expect(dispose).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
  expect(dispose).toHaveBeenCalledOnce();
});

it('rolls back settings if a renderer rejects an update', () => {
  const layer = make({ overlay: (container, context) => { const text = document.createElementNS('http://www.w3.org/2000/svg', 'text'); text.textContent = context.patternId; container.append(text); return { update(next) { if (next.patternId.endsWith('-bad')) throw new Error('bad id'); text.textContent = next.patternId; }, dispose() {} }; } });
  try {
    const before = layer.element.outerHTML; expect(() => layer.setOptions({ pattern: 'lines', id: 'bad' })).toThrow('bad id'); expect(layer.element.outerHTML).toBe(before);
  } finally { layer.destroy(); }
});

it('disposes once when an update destroys the background reentrantly', () => {
  let layer!: Layer; const first = vi.fn(); const second = vi.fn(); let active = false;
  layer = make({ pattern: () => ({ update() { if (active) layer.destroy(); }, dispose: first }), overlay: () => ({ update() { if (active) throw new Error('must not update'); }, dispose: second }) });
  active = true; expect(() => layer.update({ x: 2, y: 3, zoom: 1 })).toThrow('disposed during renderer update');
  expect(first).toHaveBeenCalledOnce(); expect(second).toHaveBeenCalledOnce(); layer.destroy();
});


it('disposes an invalid staged renderer and surfaces cleanup failures', () => {
  const layer = make({}); const dispose = vi.fn();
  try { expect(() => layer.setRenderers({ pattern: (() => ({ dispose })) as never })).toThrow('must provide update and dispose'); expect(dispose).toHaveBeenCalledOnce(); } finally { layer.destroy(); }
});

it('does not overwrite a newer renderer replacement from a reentrant factory', () => {
  const staleDispose = vi.fn(); const currentDispose = vi.fn(); const layer = make({});
  try {
    layer.setRenderers({ pattern: () => { layer.setRenderers({ overlay: renderer('newer', [], currentDispose) }); return { update() {}, dispose: staleDispose }; } });
    expect(staleDispose).toHaveBeenCalledOnce(); expect(layer.element.lastElementChild?.textContent).toBe('newer'); expect(currentDispose).not.toHaveBeenCalled();
  } finally { layer.destroy(); }
  expect(currentDispose).toHaveBeenCalledOnce();
});

it('isolates renderer context snapshots from later updates and the background configuration', () => {
  const seen: Array<{ viewport: { x: number }; background: { offset: { x: number }; spacing: number | readonly [number, number] } }> = [];
  const layer = createWorkflowCanvasBackground(document, { pattern: 'dots', spacing: [10, 20], offset: { x: 4 } }, { overlay: (_container, context) => {
    seen.push(context); return { update(next) { seen.push(next); }, dispose() {} };
  } });
  try {
    (seen[0]!.viewport as { x: number }).x = 999; (seen[0]!.background.offset as { x: number }).x = 999; (seen[0]!.background.spacing as unknown as number[])[0] = 999;
    layer.update({ x: 2, y: 3, zoom: 1 }); expect(seen[1]!.viewport.x).toBe(2); expect(seen[1]!.background.offset.x).toBe(4); expect(seen[1]!.background.spacing).toEqual([10, 20]);
  } finally { layer.destroy(); }
});

it('surfaces disposal errors while still cleaning the other slots and DOM', () => {
  const second = vi.fn(); const layer = make({ pattern: () => ({ update() {}, dispose() { throw new Error('dispose failed'); } }), overlay: () => ({ update() {}, dispose: second }) }); document.body.append(layer.element);
  expect(() => layer.destroy()).toThrow('dispose failed'); expect(second).toHaveBeenCalledOnce(); expect(layer.element.isConnected).toBe(false); expect(() => layer.destroy()).not.toThrow();
});

it.each(['background', 'composition'] as const)('keeps a reentrant background update during %s when a later composition update runs', async operation => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } }); let nested = false;
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (!nested && context.background.pattern === 'lines') { nested = true; canvas.setBackground({ pattern: 'cross', spacing: 36 }); } }, dispose() {} }) });
    if (operation === 'background') canvas.setBackground({ pattern: 'lines', spacing: 24 });
    else canvas.setComposition({ background: { pattern: 'lines', spacing: 24 }, controls: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('cross');
    if (operation === 'composition') expect(host.querySelector('[aria-label="Zoom in"]')).toBeNull();
    canvas.setComposition({ controls: { visible: false } });
    const background = host.querySelector('[data-workflow-background]')!;
    expect(background.getAttribute('data-workflow-background')).toBe('cross'); expect(background.querySelector('pattern')?.getAttribute('width')).toBe('36');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the newer background if an outer renderer update throws after reentry', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } }); const failure = new Error('outer update failed'); let nested = false;
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (!nested && context.background.pattern === 'lines') { nested = true; canvas.setBackground({ pattern: 'cross' }); throw failure; } }, dispose() {} }) });
    expect(() => canvas.setBackground({ pattern: 'lines' })).toThrow(failure);
    canvas.setComposition({ controls: { visible: false } }); expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('cross');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps a background update made by a control blur during composition', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } });
  try {
    const button = host.querySelector<HTMLElement>('[aria-label="Zoom in"]')!; button.focus();
    button.addEventListener('blur', () => canvas.setBackground({ pattern: 'cross' }), { once: true });
    canvas.setComposition({ controls: { visible: false }, background: { pattern: 'lines' } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('cross');
    expect(host.querySelector('[aria-label="Zoom in"]')).toBeNull();
    canvas.setComposition({ legend: { visible: false } }); expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('cross');
  } finally { canvas.destroy(); host.remove(); }
});

it('merges a nested composition update with outer fields and honors newer conflicts', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } }); let nested = false;
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (!nested && context.background.pattern === 'lines') { nested = true; canvas.setComposition({ background: { pattern: 'cross' }, controls: { visible: true }, legend: { visible: false } }); } }, dispose() {} }) });
    canvas.setComposition({ background: { pattern: 'lines' }, controls: { visible: false }, minimap: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('cross');
    expect(host.querySelector('[aria-label="Zoom in"]')).not.toBeNull(); expect(host.querySelector('.graphkit-minimap')).toBeNull(); expect(host.querySelector<HTMLButtonElement>('[aria-label="Legend"]')?.hidden).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it('restores composition when background rendering fails without a replacement', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } });
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (context.background.pattern === 'lines') throw new Error('background failed'); }, dispose() {} }) });
    expect(() => canvas.setComposition({ background: { pattern: 'lines' }, controls: { visible: false } })).toThrow('background failed');
    canvas.setComposition({ legend: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('dots'); expect(host.querySelector('[aria-label="Zoom in"]')).not.toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('applies independent composition fields when a background renderer reenters and then throws', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } }); let nested = false;
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (!nested && context.background.pattern === 'lines') { nested = true; canvas.setBackground({ pattern: 'cross' }); throw new Error('outer failed'); } }, dispose() {} }) });
    expect(() => canvas.setComposition({ background: { pattern: 'lines' }, controls: { visible: false } })).toThrow('outer failed');
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('cross'); expect(host.querySelector('[aria-label="Zoom in"]')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the requested background when its renderer updates independent composition fields', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } }); let nested = false;
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (!nested && context.background.pattern === 'lines') { nested = true; canvas.setComposition({ controls: { visible: false } }); } }, dispose() {} }) });
    canvas.setBackground({ pattern: 'lines', spacing: 24 });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('lines'); expect(host.querySelector('[aria-label="Zoom in"]')).toBeNull();
    canvas.setComposition({ legend: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('lines'); expect(host.querySelector('pattern')?.getAttribute('width')).toBe('24');
  } finally { canvas.destroy(); host.remove(); }
});

it('restores a failed background update when no nested update committed', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots', spacing: 33 } } });
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (context.background.pattern === 'lines') throw new Error('background failed'); }, dispose() {} }) });
    expect(() => canvas.setBackground({ pattern: 'lines' })).toThrow('background failed');
    canvas.setComposition({ controls: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('dots'); expect(host.querySelector('pattern')?.getAttribute('width')).toBe('33');
  } finally { canvas.destroy(); host.remove(); }
});

it('rolls back the outer background when its nested composition update also fails', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots', spacing: 33 } } }); let calls = 0;
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (context.background.pattern === 'lines') { calls++; if (calls === 1) canvas.setComposition({ controls: { visible: false } }); else if (calls === 2) throw new Error('inner failed'); } }, dispose() {} }) });
    expect(() => canvas.setBackground({ pattern: 'lines' })).toThrow('inner failed');
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('dots'); expect(host.querySelector('[aria-label="Zoom in"]')).not.toBeNull();
    canvas.setComposition({ legend: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('dots'); expect(host.querySelector('pattern')?.getAttribute('width')).toBe('33');
  } finally { canvas.destroy(); host.remove(); }
});

it('applies the outer composition after a blur callback catches a failed nested update', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { background: { pattern: 'dots' } } });
  try {
    canvas.setBackgroundRenderers({ overlay: () => ({ update(context) { if (context.background.pattern === 'cross') throw new Error('nested failed'); }, dispose() {} }) });
    const button = host.querySelector<HTMLElement>('[aria-label="Zoom in"]')!; button.focus();
    button.addEventListener('blur', () => { try { canvas.setBackground({ pattern: 'cross' }); } catch {} }, { once: true });
    canvas.setComposition({ background: { pattern: 'lines' }, controls: { visible: false } });
    expect(host.querySelector('[data-workflow-background]')?.getAttribute('data-workflow-background')).toBe('lines'); expect(host.querySelector('[aria-label="Zoom in"]')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});
