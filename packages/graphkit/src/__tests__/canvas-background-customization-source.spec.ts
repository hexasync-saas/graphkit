// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowCanvasBackground, type WorkflowCanvasBackgroundOptions } from '../canvas-composition.js';

const options = (value: object) => value as WorkflowCanvasBackgroundOptions;

it('applies independent fill color and pattern class without collisions between same-named backgrounds', () => {
  const first = createWorkflowCanvasBackground(document, options({ pattern: 'dots', id: 'grid', patternClassName: 'host-dot', bgColor: 'rgb(255, 255, 255)', color: 'red' }));
  const second = createWorkflowCanvasBackground(document, options({ pattern: 'lines', id: 'grid', patternClassName: 'host-line', bgColor: 'black' }));
  try {
    const firstId = first.element.querySelector('pattern')!.id; const secondId = second.element.querySelector('pattern')!.id;
    expect(firstId).toContain('grid'); expect(firstId).not.toBe(secondId);
    expect(first.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${firstId})`);
    expect(second.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${secondId})`);
    expect(first.element.style.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(first.element.querySelector('circle')!.classList.contains('host-dot')).toBe(true); expect(first.element.querySelector('circle')!.getAttribute('fill')).toBe('red');
    expect(second.element.querySelector('path')!.classList.contains('host-line')).toBe(true);
  } finally { first.destroy(); second.destroy(); }
});

it('updates identity, class and background color atomically without affecting viewport anchoring', () => {
  const layer = createWorkflowCanvasBackground(document, options({ pattern: 'dots', id: 'old', patternClassName: 'a', bgColor: 'white' }));
  try {
    layer.update({ x: -10, y: 22, zoom: 2 });
    layer.setOptions(options({ pattern: 'cross', id: 'new', patternClassName: 'b', bgColor: 'black' }));
    const tile = layer.element.querySelector('pattern')!; expect(tile.id).toContain('new'); expect(layer.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${tile.id})`);
    expect(tile.querySelector('path')!.classList.contains('b')).toBe(true); expect(layer.element.style.backgroundColor).toBe('black');
    expect(tile.getAttribute('patternTransform')).toBe('translate(-10 22) scale(2) translate(0 0)');
    const previous = layer.element.outerHTML;
    expect(() => layer.setOptions(options({ pattern: 'dots', id: 23 }))).toThrow(TypeError); expect(layer.element.outerHTML).toBe(previous);
  } finally { layer.destroy(); }
});


it('encodes special host identifiers without cross-canvas SVG fragment collisions', () => {
  const first = createWorkflowCanvasBackground(document, options({ pattern: 'dots', id: 'đơn hàng / #1' }));
  const second = createWorkflowCanvasBackground(document, options({ pattern: 'dots', id: 'đơn hàng / #1' }));
  try {
    const a = first.element.querySelector('pattern')!.id; const b = second.element.querySelector('pattern')!.id;
    expect(a).not.toBe(b); expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(first.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${a})`);
    expect(second.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${b})`);
  } finally { first.destroy(); second.destroy(); }
});

it('avoids a pattern id already owned by the surrounding document', () => {
  const layer = createWorkflowCanvasBackground(document, options({ pattern: 'dots', id: 'old' })); document.body.append(layer.element);
  const oldId = layer.element.querySelector('pattern')!.id; const blocker = document.createElement('div'); blocker.id = `${oldId.slice(0, -4)}-next`; document.body.append(blocker);
  try {
    layer.setOptions(options({ pattern: 'dots', id: 'next' }));
    const id = layer.element.querySelector('pattern')!.id; expect(id).not.toBe(blocker.id); expect(document.getElementById(id)).toBe(layer.element.querySelector('pattern'));
    expect(layer.element.querySelector('rect')!.getAttribute('fill')).toBe(`url(#${id})`);
  } finally { layer.destroy(); blocker.remove(); }
});

it('updates custom background options through canvas composition while preserving unrelated state', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 0, y: 0 } }], edges: [] }, { composition: { background: { pattern: 'dots', id: 'demo', patternClassName: 'one', bgColor: 'white' } } });
  try {
    canvas.setViewport({ x: 25, y: -13, zoom: 2 }); const viewport = canvas.getViewport(); const graph = canvas.getSnapshot();
    canvas.setComposition({ background: { patternClassName: 'two', bgColor: 'black' } });
    const svg = host.querySelector<SVGSVGElement>('[data-workflow-background]')!;
    expect(svg.style.backgroundColor).toBe('black'); expect(svg.querySelector('circle')!.classList.contains('two')).toBe(true);
    expect(svg.querySelector('pattern')!.id).toContain('demo'); expect(canvas.getViewport()).toEqual(viewport); expect(canvas.getSnapshot()).toEqual(graph);
    const before = svg.outerHTML; expect(() => canvas.setComposition({ background: { bgColor: 3 } as never })).toThrow(TypeError); expect(svg.outerHTML).toBe(before);
  } finally { canvas.destroy(); host.remove(); }
});
