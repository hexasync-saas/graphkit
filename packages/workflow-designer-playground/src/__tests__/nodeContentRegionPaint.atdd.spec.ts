// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import {
  adapters, mounted, sceneFor, slot, regions, styleBytes, cssValue,
} from './nodeContentRegions113.fixture.js';

describe('Story 1.13 — independent content paints on real full renderers', () => {
  for (const adapter of adapters) {
    for (const [region, name] of regions) {
      it(`${adapter}: ${region} independently paints actual ${name} without touching sibling slots`, async () => {
        const surface = await mounted(adapter, await sceneFor());
        const before = Object.fromEntries(regions.map(([, name]) => [name, styleBytes(slot(surface.node, name))]));
        const beforeFooter = styleBytes(slot(surface.node, 'footer'));
        const previousPaint = getComputedStyle(slot(surface.node, name)).backgroundColor;
        const changed = await surface.update(await sceneFor({ [region]: { backgroundColor: '#bada55' } }));
        const target = slot(changed.node, name);
        expect(target.textContent).toBe(`regions.card/${name}/First`);
        expect(target.style.backgroundColor).toBe(cssValue('background-color', '#bada55'));
        expect(getComputedStyle(target).backgroundColor).toBe(cssValue('background-color', '#bada55'));
        expect(getComputedStyle(target).backgroundColor).not.toBe(previousPaint);
        for (const [, other] of regions.filter(([, candidate]) => candidate !== name)) {
          expect(styleBytes(slot(changed.node, other))).toEqual(before[other]);
        }
        expect(styleBytes(slot(changed.node, 'footer'))).toEqual(beforeFooter);
        expect(slot(changed.node, 'footer').textContent).toBe('regions.card/footer/First');
      });
    }
  }
});
