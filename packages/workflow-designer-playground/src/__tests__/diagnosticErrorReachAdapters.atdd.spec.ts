// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import type { WorkflowRendererScene } from '@beehexa/workflow-designer-core';
import { adapters, mounted, cssValue, type Style } from './nodeContentRegions113.fixture.js';
import { diagnosticScene, markerParts, svgValue } from './diagnosticError114.fixture.js';

const authored = { borderColor: '#123456', backgroundColor: '#234567', color: '#345678', strokeWidth: 7 };
const changes = { borderColor: '#456789', backgroundColor: '#56789a', color: '#6789ab', strokeWidth: 3 };
const fields = ['borderColor', 'backgroundColor', 'color', 'strokeWidth'] as const;
const nonProjecting = {
  diagnosticWarning: { borderColor: '#aabbcc', backgroundColor: '#bbccdd', color: '#ccddee', strokeWidth: 19 },
  diagnosticConflict: { borderColor: '#112233', backgroundColor: '#223344', color: '#334455', strokeWidth: 23 },
};

const paint = (host: HTMLElement, scene: WorkflowRendererScene) => {
  const { line, circle, text } = markerParts(host, scene);
  const declaredWidth = line.style.getPropertyValue('stroke-width') || line.getAttribute('stroke-width');
  return {
    lineStroke: cssValue('stroke', svgValue(line, 'stroke')),
    circleStroke: cssValue('stroke', svgValue(circle, 'stroke')),
    circleFill: cssValue('fill', svgValue(circle, 'fill')),
    labelFill: cssValue('fill', svgValue(text, 'fill')),
    declaredWidth: declaredWidth ? Number.parseFloat(declaredWidth) : null,
  };
};
const expectedPaint = (scene: WorkflowRendererScene, style: Style = {}) => ({
  lineStroke: cssValue('stroke', String(style.borderColor ?? scene.theme.tokens['diagnostic.error.border'])),
  circleStroke: cssValue('stroke', String(style.borderColor ?? scene.theme.tokens['diagnostic.error.border'])),
  circleFill: cssValue('fill', String(style.backgroundColor ?? scene.theme.tokens['diagnostic.error.background'])),
  labelFill: cssValue('fill', String(style.color ?? scene.theme.tokens['diagnostic.error.text'])),
  // Omission removes authored width; native smoke separately establishes SVG's initial width.
  declaredWidth: style.strokeWidth ?? null,
});
const circleWidth = (host: HTMLElement, scene: WorkflowRendererScene) =>
  svgValue(markerParts(host, scene).circle, 'stroke-width');

for (const adapter of adapters) describe(`${adapter}: Story 1.14 real diagnostic output (ATDD)`, () => {
  for (const field of fields) {
    it(`[P0] independently changes diagnosticError.${field} on actual SVG children`, async () => {
      const initial = await diagnosticScene({ diagnosticError: authored });
      const view = await mounted(adapter, initial.scene, 'all', initial);
      expect(paint(view.host, initial.scene)).toEqual(expectedPaint(initial.scene, authored));
      const originalCircleWidth = circleWidth(view.host, initial.scene);
      const changedStyle = { ...authored, [field]: changes[field] };
      const changed = await diagnosticScene({ diagnosticError: changedStyle });
      await view.update(changed.scene);
      expect(paint(view.host, changed.scene)).toEqual(expectedPaint(changed.scene, changedStyle));
      expect(circleWidth(view.host, changed.scene)).toBe(originalCircleWidth);
    });
    it(`[P1] partial diagnosticError.${field} preserves every other token/native fallback`, async () => {
      const style = { [field]: authored[field] };
      const input = await diagnosticScene({ diagnosticError: style });
      const view = await mounted(adapter, input.scene, 'all', input);
      expect(paint(view.host, input.scene)).toEqual(expectedPaint(input.scene, style));
    });
  }

  for (const control of ['omitted', 'empty'] as const) it(`[P1] ${control} diagnosticError preserves current default paints`, async () => {
    const input = await diagnosticScene(control === 'omitted' ? undefined : { diagnosticError: {} });
    const view = await mounted(adapter, input.scene, 'all', input);
    expect(paint(view.host, input.scene)).toEqual(expectedPaint(input.scene));
  });

  for (const special of ['zero-width', 'transparent', 'none'] as const) it(`[P1] respects ${special} rather than replacing authored SVG values`, async () => {
    const style = special === 'zero-width' ? { ...authored, strokeWidth: 0 }
      : { borderColor: special, backgroundColor: special, color: special, strokeWidth: 4 };
    const input = await diagnosticScene({ diagnosticError: style });
    const view = await mounted(adapter, input.scene, 'all', input);
    expect(paint(view.host, input.scene)).toEqual(expectedPaint(input.scene, style));
    const originalCircleWidth = circleWidth(view.host, input.scene);
    const removed = await diagnosticScene({ diagnosticError: {} });
    await view.update(removed.scene);
    expect(paint(view.host, removed.scene)).toEqual(expectedPaint(removed.scene));
    expect(circleWidth(view.host, removed.scene)).toBe(originalCircleWidth);
  });

  it('[P0] clears stale diagnostic paints through authored→changed→empty→omitted on the same mount', async () => {
    const input = await diagnosticScene({ diagnosticError: authored });
    const view = await mounted(adapter, input.scene, 'all', input);
    const host = view.host;
    expect(paint(host, input.scene)).toEqual(expectedPaint(input.scene, authored));
    const semantics = (scene: WorkflowRendererScene) => {
      const { root, line, circle, text } = markerParts(host, scene);
      return {
        marker: ['role', 'aria-label', 'data-route-id', 'data-target-identity',
          'data-hexasync-diagnostic-marker', 'data-source-port-id', 'data-diagnostic-id']
          .map(name => root.getAttribute(name)),
        connector: ['x1', 'y1', 'x2', 'y2', 'stroke-dasharray'].map(name => line.getAttribute(name)),
        terminus: ['cx', 'cy', 'r'].map(name => circle.getAttribute(name)),
        label: ['x', 'y', 'dominant-baseline'].map(name => text.getAttribute(name)),
        accessibleName: text.textContent,
        circleWidth: circleWidth(host, scene),
      };
    };
    const originalSemantics = semantics(input.scene);
    const changed = await diagnosticScene({ diagnosticError: changes });
    await view.update(changed.scene);
    expect(paint(host, changed.scene)).toEqual(expectedPaint(changed.scene, changes));
    expect(semantics(changed.scene)).toEqual(originalSemantics);
    const empty = await diagnosticScene({ diagnosticError: {} });
    await view.update(empty.scene);
    expect(paint(host, empty.scene)).toEqual(expectedPaint(empty.scene));
    expect(semantics(empty.scene)).toEqual(originalSemantics);
    const omitted = await diagnosticScene();
    await view.update(omitted.scene);
    expect(paint(host, omitted.scene)).toEqual(expectedPaint(omitted.scene));
    expect(semantics(omitted.scene)).toEqual(originalSemantics);
  });

  it('[P1] warning/conflict authored values do not repaint or invent a marker', async () => {
    const input = await diagnosticScene();
    const view = await mounted(adapter, input.scene, 'all', input);
    expect(paint(view.host, input.scene)).toEqual(expectedPaint(input.scene));
    const changed = await diagnosticScene(nonProjecting);
    await view.update(changed.scene);
    expect(paint(view.host, changed.scene)).toEqual(expectedPaint(changed.scene));
    expect(Array.from(view.host.querySelectorAll('[data-hexasync-diagnostic-marker]'))
      .map(element => element.getAttribute('data-hexasync-diagnostic-marker'))).toEqual(['missing-target']);
  });

  it('[P1] genuine geometric crossing retains route paint and has no diagnostic/conflict decoration', async () => {
    const input = await diagnosticScene(undefined, true);
    const view = await mounted(adapter, input.scene, 'all', input);
    const crossing = input.scene.routes.flatMap(route => route.crossings)[0]!;
    const owner = input.scene.routes.find(route => route.id === crossing.treatment.edgeId)!;
    const crossingSelector = adapter === 'vanilla' ? 'path[data-hexasync-crossing][data-crossing-edge-id]'
      : 'path[data-crossing-treatment][data-crossing-edge-id]';
    const readCrossing = () => Array.from(view.host.querySelectorAll<SVGPathElement>(crossingSelector))
      .find(element => element.getAttribute('data-crossing-edge-id') === owner.id)!;
    const edgeSelector = adapter === 'react' ? '.react-flow__edge[data-id]' : '.vue-flow__edge[data-id]';
    const edge = Array.from(view.host.querySelectorAll(edgeSelector)).find(element => element.getAttribute('data-id') === owner.id);
    const route = adapter === 'vanilla'
      ? Array.from(view.host.querySelectorAll<SVGPathElement>('path[data-hexasync-route-id]'))
        .find(element => element.getAttribute('data-hexasync-route-id') === owner.id)
      : edge?.querySelector<SVGPathElement>(adapter === 'react' ? '.react-flow__edge-path' : '.vue-flow__edge-path');
    expect(route).toBeDefined();
    const actual = readCrossing();
    expect(actual).toBeDefined();
    expect(crossing.treatment.mode).toBe('bridge');
    expect(cssValue('stroke', svgValue(actual, 'stroke'))).toBe(cssValue('stroke', svgValue(route!, 'stroke')));
    const baseline = { d: actual.getAttribute('d'), stroke: svgValue(actual, 'stroke'), width: svgValue(actual, 'stroke-width') };
    const changed = await diagnosticScene(nonProjecting, true);
    await view.update(changed.scene);
    const retained = readCrossing();
    expect({ d: retained.getAttribute('d'), stroke: svgValue(retained, 'stroke'), width: svgValue(retained, 'stroke-width') }).toEqual(baseline);
    expect(retained.hasAttribute('data-diagnostic-id')).toBe(false);
    expect(retained.hasAttribute('data-hexasync-diagnostic-marker')).toBe(false);
    expect(view.host.querySelectorAll('[data-hexasync-diagnostic-marker]')).toHaveLength(1);
    expect(view.host.querySelector('[data-hexasync-diagnostic-marker="warning"], [data-hexasync-diagnostic-marker="conflict"]')).toBeNull();
    expect(paint(view.host, changed.scene)).toEqual(expectedPaint(changed.scene));
  });
});
