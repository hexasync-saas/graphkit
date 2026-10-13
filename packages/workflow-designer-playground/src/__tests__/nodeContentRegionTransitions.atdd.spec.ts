// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import {
  adapters, mounted, sceneFor, slot, fallback, fullStyle, allStyles, regions, styleBytes, cssValue,
  computedPaint, inheritedTypography,
} from './nodeContentRegions113.fixture.js';

const effectiveOpacity = (title: HTMLElement, host: HTMLElement): number => {
  let result = 1;
  for (let element: HTMLElement | null = title; element && element !== host; element = element.parentElement) {
    const opacity = getComputedStyle(element).opacity;
    result *= opacity === '' ? 1 : Number(opacity);
  }
  return result;
};

describe('Story 1.13 — actual fallback paint and live clearing', () => {
  for (const adapter of adapters) {
    for (const mode of ['title-missing', 'missing', 'title-fails', 'no-delivery'] as const) {
      it(`${adapter}: nodeTitle reaches ${mode} real title fallback`, async () => {
        const authoredScene = await sceneFor({ nodeTitle: {
          ...fullStyle,
          color: '#654321', backgroundColor: '#123456', fontSize: 19, fontWeight: 650,
          shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 5, shadowColor: '#102030',
        } }, mode === 'no-delivery' ? { noDelivery: true } : {});
        const rendered = await mounted(adapter, authoredScene, mode === 'no-delivery' ? 'all' : mode);
        const title = fallback(rendered.node);
        expect(title.textContent).toBe('First');
        expect(getComputedStyle(title).color).toBe(cssValue('color', '#654321'));
        expect(inheritedTypography(title, 'fontSize')).toBe('19px');
        expect(inheritedTypography(title, 'fontWeight')).toBe('650');
        const paintTarget = title.closest<HTMLElement>('[data-hexasync-content-slot="title"]') ?? title;
        expect(paintTarget.style.backgroundColor).toBe(cssValue('background-color', '#123456'));
        expect(paintTarget.style.boxShadow).toBe(cssValue('box-shadow', '0px 0px 5px #102030'));
        expect(paintTarget.style.borderColor).toBe(cssValue('border-color', '#345678'));
        expect(paintTarget.style.borderStyle).toBe(cssValue('border-style', 'dashed'));
        expect(paintTarget.style.borderWidth).toBe(cssValue('border-width', '3px'));
        expect(paintTarget.style.color).toBe(cssValue('color', '#654321'));
        expect(paintTarget.style.fontFamily).toBe(cssValue('font-family', 'Georgia'));
        expect(paintTarget.style.fontSize).toBe(cssValue('font-size', '19px'));
        expect(paintTarget.style.fontStyle).toBe(cssValue('font-style', 'italic'));
        expect(paintTarget.style.fontWeight).toBe(cssValue('font-weight', '650'));
        expect(paintTarget.style.lineHeight).toBe(cssValue('line-height', '1.75'));
        expect(paintTarget.style.opacity).toBe(cssValue('opacity', '0.65'));
        expect(paintTarget.style.stroke).toBe(cssValue('stroke', '#abcdef'));
        expect(paintTarget.style.strokeDasharray).toBe(cssValue('stroke-dasharray', '4 2'));
        expect(paintTarget.style.strokeLinecap).toBe(cssValue('stroke-linecap', 'round'));
        expect(paintTarget.style.strokeLinejoin).toBe(cssValue('stroke-linejoin', 'bevel'));
        expect(paintTarget.style.strokeWidth).toBe(cssValue('stroke-width', '2'));
        expect(paintTarget.style.textDecoration).toBe(cssValue('text-decoration', 'underline'));
        expect(paintTarget.style.textTransform).toBe(cssValue('text-transform', 'uppercase'));
        // Opacity is composited, not inherited: nested fallback styling must not apply it twice.
        let effectiveOpacity = 1;
        for (let element: HTMLElement | null = title; element && element !== rendered.host; element = element.parentElement) {
          const opacity = getComputedStyle(element).opacity;
          effectiveOpacity *= opacity === '' ? 1 : Number(opacity);
        }
        expect(effectiveOpacity).toBeCloseTo(0.65);
        if (mode === 'title-fails') {
          const titleFailures = () => rendered.diagnostics.filter(diagnostic =>
            diagnostic.sourceStepIdentity === 'first'
            && diagnostic.code === 'DESIGNER_CONTENT_RENDER_FAILED');
          expect(titleFailures()).toHaveLength(1);
          expect(titleFailures()[0]).toMatchObject({
            severity: 'warning', phase: 'compatibility',
            workflowPath: ['node-regions-113'], sourceStepIdentity: 'first',
            safeDetails: { contentKey: 'regions.card', slot: 'title', reason: 'render-failed' },
          });
          const initialFailure = titleFailures()[0]!;
          await rendered.update(authoredScene);
          expect(titleFailures()).toEqual([initialFailure]);
          // A different selected content key creates a new context and failure identity.
          // Deduplication does not suppress that distinct consumer-visible failure.
          const changed = await rendered.update(await sceneFor({ nodeTitle: fullStyle }, { precedence: 'shape' }));
          expect(fallback(changed.node).textContent).toBe('First');
          expect(titleFailures()).toHaveLength(2);
          expect(titleFailures()[1]).toMatchObject({
            sourceStepIdentity: 'first',
            safeDetails: { contentKey: 'shape.card', slot: 'title', reason: 'render-failed' },
          });
          expect(titleFailures()[1]?.id).not.toBe(initialFailure.id);
        }
      });
    }
  }
  for (const adapter of adapters) {
    for (const [region, name] of regions) {
      for (const state of ['empty', 'missing'] as const) {
        it(`${adapter}: ${region} live authored to ${state} clears every supported CSS property`, async () => {
          const nextStyles = state === 'empty' ? { [region]: {} } : undefined;
          const baseline = await mounted(adapter, await sceneFor(nextStyles));
          const expected = styleBytes(slot(baseline.node, name));
          const expectedColor = getComputedStyle(slot(baseline.node, name)).color;
          const rendered = await mounted(adapter, await sceneFor({ [region]: fullStyle }));
          const host = rendered.host;
          expect(slot(rendered.node, name).style.backgroundColor).toBe(cssValue('background-color', '#123456'));
          expect(slot(rendered.node, name).style.boxShadow).toBe(cssValue('box-shadow', '2px -3px 5px #102030'));
          const cleared = await rendered.update(await sceneFor(nextStyles));
          expect(cleared.host).toBe(host);
          expect(styleBytes(slot(cleared.node, name))).toEqual(expected);
          expect(getComputedStyle(slot(cleared.node, name)).color).toBe(expectedColor);
          expect(slot(cleared.node, name).textContent).toBe(`regions.card/${name}/First`);
          expect(slot(cleared.node, 'footer').textContent).toBe('regions.card/footer/First');
        });
      }
    }
  }
  for (const adapter of adapters) {
    it(`${adapter}: valid portable none clears HTML paints and shadow while preserving SVG none on all six slots`, async () => {
      const rendered = await mounted(adapter, await sceneFor(allStyles));
      for (const [, name] of regions) {
        const target = slot(rendered.node, name);
        expect(target.style.color).toBe(cssValue('color', '#654321'));
        expect(target.style.backgroundColor).toBe(cssValue('background-color', '#123456'));
        expect(target.style.borderColor).toBe(cssValue('border-color', '#345678'));
        expect(target.style.boxShadow).toBe(cssValue('box-shadow', '2px -3px 5px #102030'));
      }
      const noneStyles = Object.fromEntries(regions.map(([region]) => [region, {
        color: 'none', backgroundColor: 'none', borderColor: 'none',
        shadowColor: 'none', shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 5,
        strokeColor: 'none',
      }]));
      const cleared = await rendered.update(await sceneFor(noneStyles));
      for (const [, name] of regions) {
        const target = slot(cleared.node, name);
        expect(target.style.color).toBe(cssValue('color', 'transparent'));
        expect(target.style.backgroundColor).toBe(cssValue('background-color', 'transparent'));
        expect(target.style.borderColor).toBe(cssValue('border-color', 'transparent'));
        expect(target.style.boxShadow).toBe('none');
        expect(target.style.stroke).toBe('none');
        expect(getComputedStyle(target).color).toBe(computedPaint('color', 'transparent'));
        expect(getComputedStyle(target).backgroundColor).toBe(computedPaint('backgroundColor', 'transparent'));
        expect(target.textContent).toBe(`regions.card/${name}/First`);
      }
      expect(slot(cleared.node, 'footer').textContent).toBe('regions.card/footer/First');
    });
  }
  for (const adapter of adapters) {
    it(`${adapter}: authored node wrapper paints transition to portable none on the renderer node itself`, async () => {
      const rendered = await mounted(adapter, await sceneFor({ node: fullStyle }));
      const host = rendered.host;
      expect(rendered.node.style.color).toBe(cssValue('color', '#654321'));
      expect(rendered.node.style.backgroundColor).toBe(cssValue('background-color', '#123456'));
      expect(rendered.node.style.borderColor).toBe(cssValue('border-color', '#345678'));
      expect(rendered.node.style.boxShadow).toBe(cssValue('box-shadow', '2px -3px 5px #102030'));
      const cleared = await rendered.update(await sceneFor({ node: {
        color: 'none', backgroundColor: 'none', borderColor: 'none',
        shadowColor: 'none', shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 5,
      } }));
      expect(cleared.host).toBe(host);
      expect(cleared.node.style.color).toBe(cssValue('color', 'transparent'));
      expect(cleared.node.style.backgroundColor).toBe(cssValue('background-color', 'transparent'));
      expect(cleared.node.style.borderColor).toBe(cssValue('border-color', 'transparent'));
      expect(cleared.node.style.boxShadow).toBe('none');
      expect(getComputedStyle(cleared.node).color).toBe(computedPaint('color', 'transparent'));
      expect(getComputedStyle(cleared.node).backgroundColor).toBe(computedPaint('backgroundColor', 'transparent'));
      expect(getComputedStyle(cleared.node).borderTopColor).toBe(computedPaint('color', 'transparent'));
      expect(getComputedStyle(cleared.node).boxShadow).toBe('none');
    });

    for (const mode of ['missing', 'title-missing', 'title-fails', 'no-delivery'] as const) {
      for (const state of ['empty', 'missing'] as const) {
        it(`${adapter}: ${mode} nodeTitle fallback live authored to ${state} matches an unauthored mount`, async () => {
          const options = mode === 'no-delivery' ? { noDelivery: true } : {};
          const contentMode = mode === 'no-delivery' ? 'all' : mode;
          const nextStyles = state === 'empty' ? { nodeTitle: {} } : undefined;
          const baseline = await mounted(adapter, await sceneFor(nextStyles, options), contentMode);
          const baselineTitle = fallback(baseline.node);
          const baselinePaint = baselineTitle.closest<HTMLElement>('[data-hexasync-content-slot="title"]') ?? baselineTitle;
          const rendered = await mounted(adapter, await sceneFor({ nodeTitle: fullStyle }, options), contentMode);
          const authoredTitle = fallback(rendered.node);
          const authoredPaint = authoredTitle.closest<HTMLElement>('[data-hexasync-content-slot="title"]') ?? authoredTitle;
          expect(authoredPaint.style.opacity).toBe('0.65');
          expect(authoredPaint.style.boxShadow).toBe(cssValue('box-shadow', '2px -3px 5px #102030'));
          expect(effectiveOpacity(authoredTitle, rendered.host)).toBeCloseTo(0.65);
          const host = rendered.host;
          const cleared = await rendered.update(await sceneFor(nextStyles, options));
          const title = fallback(cleared.node);
          const paintTarget = title.closest<HTMLElement>('[data-hexasync-content-slot="title"]') ?? title;
          expect(cleared.host).toBe(host);
          expect(title.textContent).toBe('First');
          expect(styleBytes(paintTarget)).toEqual(styleBytes(baselinePaint));
          expect(styleBytes(title)).toEqual(styleBytes(baselineTitle));
          expect(getComputedStyle(title).color).toBe(getComputedStyle(baselineTitle).color);
          expect(inheritedTypography(title, 'fontSize')).toBe(inheritedTypography(baselineTitle, 'fontSize'));
          expect(inheritedTypography(title, 'fontWeight')).toBe(inheritedTypography(baselineTitle, 'fontWeight'));
          for (const property of ['fontFamily', 'fontStyle', 'lineHeight', 'textDecoration', 'textTransform'] as const) {
            expect(getComputedStyle(title)[property]).toBe(getComputedStyle(baselineTitle)[property]);
            expect(getComputedStyle(paintTarget)[property]).toBe(getComputedStyle(baselinePaint)[property]);
          }
          expect(paintTarget.style.boxShadow).toBe(baselinePaint.style.boxShadow);
          expect(getComputedStyle(paintTarget).boxShadow).toBe(getComputedStyle(baselinePaint).boxShadow);
          expect(getComputedStyle(title).boxShadow).toBe(getComputedStyle(baselineTitle).boxShadow);
          expect(effectiveOpacity(title, cleared.host)).toBe(1);
        });
      }
    }

    for (const [region, name] of regions) {
      it(`${adapter}: ${region} full style to retained color clears obsolete declarations`, async () => {
        const colorOnly = { [region]: { color: '#654321' } };
        const baseline = await mounted(adapter, await sceneFor(colorOnly));
        const expected = styleBytes(slot(baseline.node, name));
        const rendered = await mounted(adapter, await sceneFor({ [region]: fullStyle }));
        const host = rendered.host;
        expect(styleBytes(slot(rendered.node, name))).toMatchObject({
          fontFamily: cssValue('font-family', 'Georgia'), borderWidth: '3px',
          stroke: cssValue('stroke', '#abcdef'), opacity: '0.65',
          boxShadow: cssValue('box-shadow', '2px -3px 5px #102030'),
        });
        const updated = await rendered.update(await sceneFor(colorOnly));
        const target = slot(updated.node, name);
        expect(updated.host).toBe(host);
        expect(styleBytes(target)).toEqual(expected);
        expect(target.style.color).toBe(cssValue('color', '#654321'));
        expect(getComputedStyle(target).color).toBe(computedPaint('color', '#654321'));
        expect(target.textContent).toBe(`regions.card/${name}/First`);
      });
    }
  }
});
