// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import { validateDesignerThemeStyleContract } from '@beehexa/workflow-designer-core';
import { adapters, cssValue, mounted, type Style, type Styles } from './nodeContentRegions113.fixture.js';
import {
  actualOpacity, actualSelection, actualStrokeWidth, interactionElement, interactionRegions,
  interactionScene, routePath, targets, type InteractionRegion, type InteractionState,
} from './interactionOutline114.fixture.js';

const selectionPaint = { borderColor: '#ab2846', borderStyle: 'dashed', borderWidth: 6, opacity: 0.42 } as const;
const focusPaint = { borderColor: '#247bac', borderStyle: 'double', borderWidth: 9, opacity: 0.63 } as const;
const changedPaint = { borderColor: '#b65c23', borderStyle: 'solid', borderWidth: 4, opacity: 0.28 } as const;
const defaults = {
  selection: { borderColor: '#387456', borderStyle: 'solid', borderWidth: 2, opacity: 1 },
  focus: { borderColor: '#682496', borderStyle: 'dotted', borderWidth: 3, opacity: 1 },
} as const;
const ordinaryStyles: Styles = {
  node: { backgroundColor: '#c2b59d', opacity: 0.12 },
  connection: { opacity: 0.13, strokeWidth: 23 },
};
const withRegion = (region: InteractionRegion, paint: Style): Styles => ({ ...ordinaryStyles, [region]: paint });
const stateFor = (region: InteractionRegion): InteractionState => region === 'selection' ? 'selected' : 'focused';
type ExpectedOutline = { readonly borderColor: string; readonly borderStyle: string; readonly borderWidth: number; readonly opacity: number };
const outline = (element: HTMLElement | SVGPathElement) => ({
  color: element.style.outlineColor,
  style: element.style.outlineStyle,
  // CSS permits unitless zero; React and CSSOM can serialize that as 0 rather than 0px.
  width: cssValue('outline-width', element.style.outlineWidth === '0' ? '0px' : element.style.outlineWidth),
  opacity: actualOpacity(element),
});
const expectedOutline = (paint: ExpectedOutline) => ({
  color: cssValue('outline-color', paint.borderColor),
  style: cssValue('outline-style', paint.borderStyle),
  width: cssValue('outline-width', `${paint.borderWidth}px`),
  opacity: cssValue('opacity', String(paint.opacity)),
});
const partialCases = {
  selection: [
    { authored: { borderColor: '#91562a' }, expected: { borderColor: '#91562a', borderStyle: 'solid', borderWidth: 2, opacity: 1 } },
    { authored: { borderStyle: 'double' }, expected: { borderColor: '#387456', borderStyle: 'double', borderWidth: 2, opacity: 1 } },
    { authored: { borderWidth: 5 }, expected: { borderColor: '#387456', borderStyle: 'solid', borderWidth: 5, opacity: 1 } },
    { authored: { opacity: 0.37 }, expected: { borderColor: '#387456', borderStyle: 'solid', borderWidth: 2, opacity: 0.37 } },
  ],
  focus: [
    { authored: { borderColor: '#91562a' }, expected: { borderColor: '#91562a', borderStyle: 'dotted', borderWidth: 3, opacity: 1 } },
    { authored: { borderStyle: 'double' }, expected: { borderColor: '#682496', borderStyle: 'double', borderWidth: 3, opacity: 1 } },
    { authored: { borderWidth: 5 }, expected: { borderColor: '#682496', borderStyle: 'dotted', borderWidth: 5, opacity: 1 } },
    { authored: { opacity: 0.37 }, expected: { borderColor: '#682496', borderStyle: 'dotted', borderWidth: 3, opacity: 0.37 } },
  ],
} as const;
const unsupportedPaint = {
  backgroundColor: '#ff0066', fontFamily: 'Courier New', fontSize: 43, fontWeight: 800,
  shadowOffsetX: 11, shadowOffsetY: 12, shadowBlur: 13, shadowColor: '#7a1234',
} as const;

// Endpoint-free API lane: the public pure issue API and its native mounted consumers.
// No HTTP provider, auth, eventual consistency or Pact interaction belongs to this story.
describe('Story 1.14 interaction outline actual-output acceptance', () => {
  for (const adapter of adapters) {
    for (const target of targets) {
      describe(`${adapter} actual ${target}`, () => {
        for (const state of ['selected', 'focused', 'selected-focused'] as const) {
          it(`[P0] ${state} consumes all four fields interaction-last`, async () => {
            const styles: Styles = { ...ordinaryStyles, selection: selectionPaint, focus: focusPaint };
            const baseline = await interactionScene(styles, target, 'ordinary');
            let surface = await mounted(adapter, baseline);
            const baselineElement = interactionElement(surface, adapter, baseline, target);
            expect(actualOpacity(baselineElement)).toBe(target === 'node' ? '0.09' : '0.08');
            const geometry = routePath(surface.host, adapter, baseline).getAttribute('d');
            const scene = await interactionScene(styles, target, state);
            surface = await surface.update(scene);
            const element = interactionElement(surface, adapter, scene, target);
            expect(outline(element)).toEqual(expectedOutline(state === 'selected' ? selectionPaint : focusPaint));
            expect(actualSelection(element, adapter, target)).toBe(state !== 'focused');
            expect(surface.node.style.backgroundColor).toBe(cssValue('background-color', '#e8dabc'));
            const path = routePath(surface.host, adapter, scene);
            expect(path.getAttribute('d')).toBe(geometry);
            if (target === 'route') expect(actualStrokeWidth(path)).toBe(state === 'selected' ? 8 : 9);
            const selected = await interactionScene(styles, target, 'selected');
            surface = await surface.update(selected);
            expect(outline(interactionElement(surface, adapter, selected, target))).toEqual(expectedOutline(selectionPaint));
            expect(actualSelection(interactionElement(surface, adapter, selected, target), adapter, target)).toBe(true);
            if (target === 'route') expect(actualStrokeWidth(routePath(surface.host, adapter, selected))).toBe(8);
            surface = await surface.update(baseline);
            const ordinary = interactionElement(surface, adapter, baseline, target);
            expect(['', 'none']).toContain(ordinary.style.outlineStyle);
            expect(actualSelection(ordinary, adapter, target)).toBe(false);
            expect(actualOpacity(ordinary)).toBe(target === 'node' ? '0.09' : '0.08');
            expect(routePath(surface.host, adapter, baseline).getAttribute('d')).toBe(geometry);
            expect(actualStrokeWidth(routePath(surface.host, adapter, baseline))).toBe(31);
            expect(surface.node.style.backgroundColor).toBe(cssValue('background-color', '#e8dabc'));
          });
        }

        for (const region of interactionRegions) {
          it(`[P1] ${region} falls back independently for each missing property`, async () => {
            const state: InteractionState = region === 'focus' ? 'selected-focused' : 'selected';
            const partialStyles = (paint: Style): Styles => ({
              ...withRegion(region, paint), ...(region === 'focus' ? { selection: selectionPaint } : {}),
            });
            const baseline = await interactionScene(partialStyles({}), target, state);
            let surface = await mounted(adapter, baseline);
            const geometry = routePath(surface.host, adapter, baseline).getAttribute('d');
            for (const { authored, expected } of partialCases[region]) {
              const scene = await interactionScene(partialStyles(authored), target, state);
              surface = await surface.update(scene);
              expect(outline(interactionElement(surface, adapter, scene, target))).toEqual(expectedOutline(expected));
              const path = routePath(surface.host, adapter, scene);
              expect(path.getAttribute('d')).toBe(geometry);
              if (target === 'route') expect(actualStrokeWidth(path)).toBe(region === 'selection' ? 8 : 9);
            }
          });

          it(`[P1] ${region} preserves zero, none style and transparent/none paint`, async () => {
            const state = stateFor(region);
            const authored = { borderColor: 'transparent', borderStyle: 'none', borderWidth: 0, opacity: 0 } as const;
            let scene = await interactionScene(withRegion(region, authored), target, state);
            let surface = await mounted(adapter, scene);
            expect(outline(interactionElement(surface, adapter, scene, target))).toEqual(expectedOutline(authored));
            if (target === 'route') expect(actualStrokeWidth(routePath(surface.host, adapter, scene))).toBe(region === 'selection' ? 8 : 9);
            // Portable paint `none` is admitted, but CSS outline-color does not accept it.
            // Actual outline color must therefore be transparent, never a stale token ring.
            scene = await interactionScene(withRegion(region, { ...authored, borderColor: 'none' }), target, state);
            surface = await surface.update(scene);
            expect(outline(interactionElement(surface, adapter, scene, target))).toEqual(expectedOutline(authored));
            if (target === 'route') expect(actualStrokeWidth(routePath(surface.host, adapter, scene))).toBe(region === 'selection' ? 8 : 9);
          });

          it(`[P0] ${region} authored→changed→empty→omitted clears stale paint on one mount`, async () => {
            const state = stateFor(region);
            const firstPaint = region === 'selection' ? selectionPaint : focusPaint;
            let scene = await interactionScene(withRegion(region, firstPaint), target, state);
            let surface = await mounted(adapter, scene);
            const host = surface.host;
            const geometry = routePath(host, adapter, scene).getAttribute('d');
            expect(outline(interactionElement(surface, adapter, scene, target))).toEqual(expectedOutline(firstPaint));
            for (const { styles, expected } of [
              { styles: withRegion(region, changedPaint), expected: changedPaint },
              { styles: withRegion(region, {}), expected: defaults[region] },
              { styles: ordinaryStyles, expected: defaults[region] },
            ]) {
              scene = await interactionScene(styles, target, state);
              surface = await surface.update(scene);
              expect(surface.host).toBe(host);
              const element = interactionElement(surface, adapter, scene, target);
              expect(outline(element)).toEqual(expectedOutline(expected));
              expect(actualSelection(element, adapter, target)).toBe(region === 'selection');
              expect(surface.node.style.backgroundColor).toBe(cssValue('background-color', '#e8dabc'));
              const path = routePath(host, adapter, scene);
              expect(path.getAttribute('d')).toBe(geometry);
              if (target === 'route') expect(actualStrokeWidth(path)).toBe(region === 'selection' ? 8 : 9);
            }
          });

          it(`[P1] ${region} rejected background/font/shadow never repaints actual surfaces`, async () => {
            const state = stateFor(region);
            let scene = await interactionScene(withRegion(region, {}), target, state);
            let surface = await mounted(adapter, scene);
            const original = interactionElement(surface, adapter, scene, target);
            const originalPaint = {
              background: original.style.backgroundColor, fontFamily: original.style.fontFamily,
              fontSize: original.style.fontSize, fontWeight: original.style.fontWeight, shadow: original.style.boxShadow,
              nodeBackground: surface.node.style.backgroundColor,
            };
            const styles = withRegion(region, { ...changedPaint, ...unsupportedPaint });
            const result = validateDesignerThemeStyleContract({ styles });
            expect(result.ok).toBe(false);
            expect(result.issues).toEqual(Object.keys(unsupportedPaint).map(property => ({
              code: 'REGION_PROPERTY_NOT_HONORED', region, property,
            })));
            scene = await interactionScene(styles, target, state);
            surface = await surface.update(scene);
            const element = interactionElement(surface, adapter, scene, target);
            expect(outline(element)).toEqual(expectedOutline(changedPaint));
            expect({
              background: element.style.backgroundColor, fontFamily: element.style.fontFamily,
              fontSize: element.style.fontSize, fontWeight: element.style.fontWeight, shadow: element.style.boxShadow,
              nodeBackground: surface.node.style.backgroundColor,
            }).toEqual(originalPaint);
            expect(surface.node.style.backgroundColor).toBe(cssValue('background-color', '#e8dabc'));
          });
        }

        it('[P1] empty and omitted interaction regions retain fallback state paint', async () => {
          for (const region of interactionRegions) {
            const state = stateFor(region);
            const omitted = await interactionScene(undefined, target, state);
            let surface = await mounted(adapter, omitted);
            expect(outline(interactionElement(surface, adapter, omitted, target))).toEqual(expectedOutline(defaults[region]));
            const empty = await interactionScene({ selection: {}, focus: {} }, target, state);
            surface = await surface.update(empty);
            const element = interactionElement(surface, adapter, empty, target);
            expect(outline(element)).toEqual(expectedOutline(defaults[region]));
            expect(actualSelection(element, adapter, target)).toBe(region === 'selection');
            if (target === 'route') expect(actualStrokeWidth(routePath(surface.host, adapter, empty))).toBe(region === 'selection' ? 8 : 9);
            await surface.dispose();
          }
        });
      });
    }
  }

  for (const region of interactionRegions) {
    it(`[P1] public issue API admits only four ${region} fields without mutation`, () => {
      const admitted = { [region]: { ...changedPaint, borderWidth: 0, opacity: 0, borderStyle: 'none', borderColor: 'none' } };
      const admittedBefore = structuredClone(admitted);
      expect(validateDesignerThemeStyleContract({ styles: admitted })).toEqual({ ok: true, issues: [] });
      expect(admitted).toEqual(admittedBefore);
      const rejected = { [region]: { ...admitted[region], ...unsupportedPaint } };
      const rejectedBefore = structuredClone(rejected);
      expect(validateDesignerThemeStyleContract({ styles: rejected })).toEqual({
        ok: false,
        issues: Object.keys(unsupportedPaint).map(property => ({ code: 'REGION_PROPERTY_NOT_HONORED', region, property })),
      });
      expect(rejected).toEqual(rejectedBefore);
      expect(validateDesignerThemeStyleContract({ styles: { [region]: {} } })).toEqual({ ok: true, issues: [] });
    });
  }
});
