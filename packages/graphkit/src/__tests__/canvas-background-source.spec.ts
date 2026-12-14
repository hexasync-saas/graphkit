// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowCanvasBackground, mergeWorkflowCanvasComposition, resolveWorkflowCanvasComposition, type WorkflowCanvasBackgroundOptions } from '../canvas-composition.js';

it.each(['dots', 'lines', 'cross'] as const)('keeps independent axes and source anchoring for %s under pan and zoom', pattern => {
  const layer = createWorkflowCanvasBackground(document, { pattern, spacing: [30, 50], size: 6, offset: { x: 4, y: -3 }, anchor: 'vue-flow' } as unknown as WorkflowCanvasBackgroundOptions);
  try {
    const tile = layer.element.querySelector('pattern')!;
    expect(tile.getAttribute('width')).toBe('30'); expect(tile.getAttribute('height')).toBe('50');
    layer.update({ x: -45, y: 23, zoom: 2 });
    const point = pattern === 'cross' ? [-7, 0] : [-19, -22];
    expect(tile.getAttribute('patternTransform')).toBe(`translate(-45 23) scale(2) translate(${point[0]} ${point[1]})`);
    if (pattern === 'dots') { expect(tile.querySelector('circle')?.getAttribute('cx')).toBe('3'); expect(tile.querySelector('circle')?.getAttribute('cy')).toBe('3'); }
    if (pattern !== 'dots') expect(tile.querySelector('path')?.getAttribute('stroke-width')).toBe('0.5');
  } finally { layer.destroy(); }
});

it('snapshots two-axis spacing and rejects invalid partial updates atomically', () => {
  const spacing: [number, number] = [12, 28];
  const base = resolveWorkflowCanvasComposition({ background: { spacing } } as unknown as Parameters<typeof resolveWorkflowCanvasComposition>[0]); spacing[0] = 99;
  expect(base.background.spacing).toEqual([12, 28]);
  const update = mergeWorkflowCanvasComposition(base, { background: { offset: { x: 5 } } }); expect(update.background.spacing).toEqual([12, 28]);
  const layer = createWorkflowCanvasBackground(document, { pattern: 'dots', spacing: [12, 28] } as unknown as WorkflowCanvasBackgroundOptions); const before = layer.element.outerHTML;
  try { expect(() => layer.setOptions({ spacing: [12, 0] } as unknown as WorkflowCanvasBackgroundOptions)).toThrow(); expect(layer.element.outerHTML).toBe(before); } finally { layer.destroy(); }
});

it('applies and retains per-axis background settings through canvas runtime updates', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const spacing: [number, number] = [30, 50];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { composition: { background: { pattern: 'dots', spacing, size: 6, anchor: 'vue-flow', offset: { x: 4, y: -3 } } } });
  try {
    canvas.setViewport({ x: -45, y: 23, zoom: 2 }); spacing[0] = 99;
    canvas.setComposition({ background: { color: 'red' } });
    const pattern = host.querySelector('pattern')!;
    expect(pattern.getAttribute('width')).toBe('30'); expect(pattern.getAttribute('height')).toBe('50');
    expect(pattern.getAttribute('patternTransform')).toBe('translate(-45 23) scale(2) translate(-19 -22)');
    const before = pattern.outerHTML;
    expect(() => canvas.setComposition({ background: { spacing: [2, -1] } })).toThrow(TypeError); expect(pattern.outerHTML).toBe(before);
    canvas.setBackground({ pattern: 'lines', spacing: [8, 14], anchor: 'vue-flow', lineWidth: 4 });
    expect(pattern.getAttribute('width')).toBe('8'); expect(pattern.getAttribute('height')).toBe('14'); expect(pattern.querySelector('path')?.getAttribute('stroke-width')).toBe('2');
  } finally { canvas.destroy(); host.remove(); }
});

it('validates the whole gap tuple and permits an explicitly invisible source line', () => {
  for (const spacing of [[10], [10, 20, 30], [10, Infinity], [NaN, 20]]) {
    expect(() => resolveWorkflowCanvasComposition({ background: { spacing } } as unknown as Parameters<typeof resolveWorkflowCanvasComposition>[0])).toThrow(TypeError);
  }
  expect(() => resolveWorkflowCanvasComposition({ background: { anchor: 'unknown' } } as unknown as Parameters<typeof resolveWorkflowCanvasComposition>[0])).toThrow(TypeError);
  expect(() => resolveWorkflowCanvasComposition({ background: { lineWidth: -1 } })).toThrow(TypeError);
  const layer = createWorkflowCanvasBackground(document, { pattern: 'lines', anchor: 'vue-flow', lineWidth: 0 });
  try { layer.update({ x: 0, y: 0, zoom: 2 }); expect(layer.element.querySelector('path')?.getAttribute('stroke-width')).toBe('0'); }
  finally { layer.destroy(); }
});

it('uses source size defaults across pattern updates and honors explicit sizes', () => {
  const current = resolveWorkflowCanvasComposition({ background: { pattern: 'dots', anchor: 'vue-flow' } });
  expect(current.background.size).toBe(1);
  const cross = mergeWorkflowCanvasComposition(current, { background: { pattern: 'cross' } }); expect(cross.background.size).toBe(6);
  const explicit = mergeWorkflowCanvasComposition(cross, { background: { size: 3 } });
  expect(mergeWorkflowCanvasComposition(explicit, { background: { pattern: 'dots' } }).background.size).toBe(3);
  expect(resolveWorkflowCanvasComposition({ background: { anchor: 'vue-flow', pattern: 'cross', size: 0 } }).background.size).toBe(6);
  expect(() => resolveWorkflowCanvasComposition({ background: { pattern: 'cross', size: 0 } })).toThrow();
});

it('uses source zero-gap screen-pixel fallback and rect offsets across zoom and runtime changes', () => {
  const layer = createWorkflowCanvasBackground(document, { pattern: 'lines', anchor: 'vue-flow', spacing: [0, 20], x: 13, y: -9 });
  try {
    const rect = layer.element.querySelector('rect')!; const pattern = layer.element.querySelector('pattern')!;
    expect(rect.getAttribute('x')).toBe('13'); expect(rect.getAttribute('y')).toBe('-9');
    expect(pattern.getAttribute('width')).toBe('1'); expect(pattern.getAttribute('height')).toBe('20');
    layer.update({ x: 0, y: 0, zoom: 2 });
    expect(pattern.getAttribute('width')).toBe('0.5'); expect(pattern.getAttribute('height')).toBe('20');
    layer.setOptions({ pattern: 'dots', anchor: 'vue-flow', spacing: [30, 0], x: -4, y: 5 });
    expect(pattern.getAttribute('height')).toBe('0.5'); expect(rect.getAttribute('x')).toBe('-4'); expect(rect.getAttribute('y')).toBe('5');
  } finally { layer.destroy(); }
});
