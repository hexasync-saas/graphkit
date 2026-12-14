import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { applyWorkflowCanvasPlacement, createWorkflowCanvasBackground, mergeWorkflowCanvasComposition, resolveWorkflowCanvasComposition, workflowCanvasPlacementStyle } from '../canvas-composition.js';

describe('canvas composition', () => {
  it('merges runtime changes deeply without changing unspecified fields or either input', () => {
    const initial = resolveWorkflowCanvasComposition({ controls: { visible: false, placement: { horizontal: 'left', x: 25 } }, labels: { canvas: 'Sơ đồ', back: 'Quay lại' }, background: { pattern: 'dots', spacing: 30, offset: { x: 8, y: 9 }, color: 'red' } });
    const original = structuredClone(initial); const update = { controls: { placement: { y: 42 } }, labels: { back: 'Trở về' }, background: { size: 4, offset: { x: -2 } } }; const before = structuredClone(update);
    const next = mergeWorkflowCanvasComposition(initial, update);
    expect(next.controls).toEqual({ visible: false, placement: { horizontal: 'left', vertical: 'bottom', x: 25, y: 42 } });
    expect(next.labels.canvas).toBe('Sơ đồ'); expect(next.labels.back).toBe('Trở về'); expect(next.background).toMatchObject({ pattern: 'dots', spacing: 30, size: 4, color: 'red', offset: { x: -2, y: 9 } });
    expect(initial).toEqual(original); expect(update).toEqual(before); expect(next.minimap).not.toBe(initial.minimap); expect(next.background.offset).not.toBe(initial.background.offset);
  });
  it('rejects invalid partial changes atomically and treats undefined as unchanged', () => {
    const current = resolveWorkflowCanvasComposition({ labels: { back: 'Quay lại' }, background: { spacing: 40, offset: { x: 5, y: 6 } } }); const before = structuredClone(current);
    expect(() => mergeWorkflowCanvasComposition(current, { controls: { visible: false }, background: { spacing: 0 } })).toThrow(TypeError);
    expect(current).toEqual(before);
    expect(() => mergeWorkflowCanvasComposition(current, { labels: { back: '' } })).toThrow(TypeError);
    expect(() => mergeWorkflowCanvasComposition(current, { background: { offset: { x: NaN } } })).toThrow(TypeError);
    expect(() => mergeWorkflowCanvasComposition(current, { controls: null } as never)).toThrow(TypeError);
    expect(mergeWorkflowCanvasComposition(current, { labels: { back: undefined }, background: { spacing: undefined, offset: { x: undefined } } })).toEqual(before);
  });
  it('preserves existing positions, controls and background when omitted', () => {
    const config = resolveWorkflowCanvasComposition();
    expect(config.controls).toEqual({ visible: true, placement: { horizontal: 'right', vertical: 'bottom', x: 8, y: 8 } });
    expect(config.minimap.placement).toEqual({ horizontal: 'right', vertical: 'bottom', x: 8, y: 44 });
    expect(config.legend.placement).toEqual({ horizontal: 'left', vertical: 'bottom', x: 8, y: 8 });
    expect(config.background.pattern).toBe('none'); expect(config.labels.fitView).toBe('Fit view');
    expect([config.find.visible, config.trace.visible, config.help.visible, config.status.visible, config.panel.visible]).toEqual([true, true, true, true, true]);
  });
  it('independently merges optional view visibility without altering existing parts', () => {
    const initial = resolveWorkflowCanvasComposition({ find: { visible: false }, trace: { visible: false }, controls: { visible: false } });
    const before = structuredClone(initial); const update = { find: { visible: true }, help: { visible: false }, status: { visible: false } };
    const next = mergeWorkflowCanvasComposition(initial, update);
    expect(next.find.visible).toBe(true); expect(next.trace.visible).toBe(false); expect(next.help.visible).toBe(false); expect(next.status.visible).toBe(false);
    expect(next.controls.visible).toBe(false); expect(initial).toEqual(before); expect(update.find.visible).toBe(true);
    expect(next.trace).not.toBe(initial.trace);
    expect(mergeWorkflowCanvasComposition(next, { find: { visible: undefined } })).toEqual(next);
    expect(() => mergeWorkflowCanvasComposition(next, { trace: { visible: null } } as never)).toThrow(TypeError);
    expect(() => mergeWorkflowCanvasComposition(next, { help: { visible: 'false' } } as never)).toThrow(TypeError);
    expect(() => resolveWorkflowCanvasComposition({ status: null } as never)).toThrow(TypeError);
    expect(() => resolveWorkflowCanvasComposition({ find: { visible: null } } as never)).toThrow(TypeError);
    expect(next.trace.visible).toBe(false);
  });
  it('validates and independently merges detail panel visibility', () => {
    const initial = resolveWorkflowCanvasComposition({ panel: { visible: false }, help: { visible: false } });
    const before = structuredClone(initial);
    const updated = mergeWorkflowCanvasComposition(initial, { panel: { visible: true } });
    expect(updated.panel.visible).toBe(true); expect(updated.help.visible).toBe(false);
    expect(initial).toEqual(before); expect(updated.panel).not.toBe(initial.panel);
    expect(mergeWorkflowCanvasComposition(updated, { panel: { visible: undefined } })).toEqual(updated);
    expect(() => resolveWorkflowCanvasComposition({ panel: null } as never)).toThrow(TypeError);
    expect(() => resolveWorkflowCanvasComposition({ panel: { visible: 'false' } } as never)).toThrow(TypeError);
    expect(() => mergeWorkflowCanvasComposition(updated, { panel: { visible: null } } as never)).toThrow(TypeError);
    expect(updated.panel.visible).toBe(true);
  });
  it('resolves independent visibility, placement and localized text without mutating input', () => {
    const options = { controls: { visible: false, placement: { horizontal: 'left' as const, vertical: 'top' as const, x: 12 } }, labels: { fitView: 'Vừa màn hình' } };
    const config = resolveWorkflowCanvasComposition(options);
    expect(config.controls).toEqual({ visible: false, placement: { horizontal: 'left', vertical: 'top', x: 12, y: 8 } });
    expect(workflowCanvasPlacementStyle(config.controls.placement)).toEqual({ position: 'absolute', left: '12px', right: '', top: '8px', bottom: '' });
    expect(config.labels.fitView).toBe('Vừa màn hình'); expect(config.labels.zoomIn).toBe('Zoom in'); expect(options.controls.placement).not.toHaveProperty('y');
  });
  it.each([
    ['center', 'top', '50%', '8px', '-50% 0'],
    ['center', 'bottom', '50%', '', '-50% 0'],
    ['left', 'center', '8px', '50%', '0 -50%'],
    ['right', 'center', '', '50%', '0 -50%'],
  ] as const)('centers a canvas part at %s/%s while retaining the other edge', (horizontal, vertical, left, top, translate) => {
    const placement = resolveWorkflowCanvasComposition({ controls: { placement: { horizontal, vertical } } }).controls.placement;
    const style = workflowCanvasPlacementStyle(placement);
    expect(style.left).toBe(left); expect(style.top).toBe(top); expect(style.translate).toBe(translate);
    expect(style.right).toBe(horizontal === 'right' ? '8px' : ''); expect(style.bottom).toBe(vertical === 'bottom' ? '8px' : '');
  });
  it('applies a corner after a centered position without leaving the previous translation', () => {
    const dom = new JSDOM('<div></div>'); const element = dom.window.document.querySelector('div')!;
    applyWorkflowCanvasPlacement(element, { horizontal: 'center', vertical: 'top', x: 8, y: 8 }); expect(element.style.translate).toBe('-50% 0');
    applyWorkflowCanvasPlacement(element, { horizontal: 'right', vertical: 'bottom', x: 8, y: 8 }); expect(element.style.translate).toBe(''); expect(element.style.right).toBe('8px');
    dom.window.close();
  });
  it.each([{ background: { spacing: 0 } }, { background: { opacity: 2 } }, { background: { size: NaN } }, { labels: { back: '' } }, { legend: { placement: { x: -1 } } }])('rejects invalid configuration %#', options => {
    expect(() => resolveWorkflowCanvasComposition(options)).toThrow(TypeError);
  });
  it.each(['dots', 'lines', 'cross'] as const)('builds %s in an independent SVG following viewport pan and zoom', pattern => {
    const dom = new JSDOM('<div id="host"></div>'); const doc = dom.window.document; const host = doc.querySelector('#host')!;
    const layer = createWorkflowCanvasBackground(doc, { pattern, spacing: 40, size: 4, offset: { x: 2, y: -3 }, opacity: 0.4 });
    const second = createWorkflowCanvasBackground(doc, { pattern }); host.append(layer.element, second.element);
    expect(layer.element.style.pointerEvents).toBe('none'); expect(layer.element.querySelector('pattern')!.id).not.toBe(second.element.querySelector('pattern')!.id);
    layer.update({ x: 20, y: 30, zoom: 2 });
    expect(layer.element.querySelector('pattern')!.getAttribute('patternTransform')).toBe('translate(20 30) scale(2) translate(2 -3)');
    expect(layer.element.querySelector(pattern === 'dots' ? 'circle' : 'path')).not.toBeNull();
    expect(() => layer.update({ x: 0, y: 0, zoom: 0 })).toThrow(TypeError);
    layer.destroy(); layer.destroy(); expect(host.contains(layer.element)).toBe(false); expect(() => layer.update({ x: 0, y: 0, zoom: 1 })).toThrow(/disposed/);
    second.destroy(); dom.window.close();
  });
  it('keeps the default background transparent and does not draw a pattern', () => {
    const dom = new JSDOM(); const layer = createWorkflowCanvasBackground(dom.window.document);
    expect(layer.element.querySelector('rect')).toBeNull(); layer.destroy(); dom.window.close();
  });
  it('updates a background independently while retaining viewport and rejecting invalid changes atomically', () => {
    const dom = new JSDOM(); const layer = createWorkflowCanvasBackground(dom.window.document, { pattern: 'dots', spacing: 30 });
    layer.update({ x: 50, y: -20, zoom: 2 });
    const id = layer.element.querySelector('pattern')!.id;
    layer.setOptions({ pattern: 'cross', spacing: 12, size: 6, offset: { x: 4, y: 5 }, color: 'var(--bh-diagram-edge)', opacity: .5 });
    const pattern = layer.element.querySelector('pattern')!;
    expect(pattern.id).toBe(id); expect(pattern.getAttribute('width')).toBe('12'); expect(pattern.getAttribute('opacity')).toBe('0.5');
    expect(pattern.getAttribute('patternTransform')).toBe('translate(50 -20) scale(2) translate(4 5)');
    expect(pattern.querySelector('circle')).toBeNull(); expect(pattern.querySelector('path')?.getAttribute('stroke')).toBe('var(--bh-diagram-edge)');
    const before = layer.element.outerHTML;
    expect(() => layer.setOptions({ pattern: 'lines', spacing: 0 })).toThrow(TypeError); expect(layer.element.outerHTML).toBe(before);
    layer.setOptions({ pattern: 'none' }); expect(layer.element.querySelector('rect')).toBeNull();
    layer.setOptions({ pattern: 'lines' }); expect(layer.element.querySelector('rect')).not.toBeNull();
    expect(pattern.getAttribute('patternTransform')).toBe('translate(50 -20) scale(2) translate(0 0)');
    layer.destroy(); expect(() => layer.setOptions({ pattern: 'dots' })).toThrow(/disposed/); dom.window.close();
  });
});
