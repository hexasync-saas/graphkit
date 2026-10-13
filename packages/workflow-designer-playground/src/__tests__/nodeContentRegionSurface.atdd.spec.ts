// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import {
  adapters, mounted, sceneFor, slot, fullStyle, regions, styleBytes, cssValue,
} from './nodeContentRegions113.fixture.js';

describe('Story 1.13 — eighteen DOM CSS properties and composed shadows', () => {
  for (const adapter of adapters) {
    for (const [region, name] of regions) {
      it(`${adapter}: ${region} consumes all eighteen direct properties plus composed boxShadow`, async () => {
        const rendered = await mounted(adapter, await sceneFor({ [region]: fullStyle }));
        const target = slot(rendered.node, name);
        expect(target.textContent).toBe(`regions.card/${name}/First`);
        expect(target.style.backgroundColor).toBe(cssValue('background-color', '#123456'));
        expect(target.style.borderColor).toBe(cssValue('border-color', '#345678'));
        expect(target.style.borderStyle).toBe(cssValue('border-style', 'dashed'));
        expect(target.style.borderWidth).toBe(cssValue('border-width', '3px'));
        expect(target.style.color).toBe(cssValue('color', '#654321'));
        expect(target.style.fontFamily).toBe(cssValue('font-family', 'Georgia'));
        expect(target.style.fontSize).toBe(cssValue('font-size', '19px'));
        expect(target.style.fontStyle).toBe(cssValue('font-style', 'italic'));
        expect(target.style.fontWeight).toBe(cssValue('font-weight', '650'));
        expect(target.style.lineHeight).toBe(cssValue('line-height', '1.75'));
        expect(target.style.opacity).toBe(cssValue('opacity', '0.65'));
        expect(target.style.stroke).toBe(cssValue('stroke', '#abcdef'));
        expect(target.style.strokeDasharray).toBe(cssValue('stroke-dasharray', '4 2'));
        expect(target.style.strokeLinecap).toBe(cssValue('stroke-linecap', 'round'));
        expect(target.style.strokeLinejoin).toBe(cssValue('stroke-linejoin', 'bevel'));
        expect(target.style.strokeWidth).toBe(cssValue('stroke-width', '2'));
        expect(target.style.textDecoration).toBe(cssValue('text-decoration', 'underline'));
        expect(target.style.textTransform).toBe(cssValue('text-transform', 'uppercase'));
        expect(target.style.boxShadow).toBe(cssValue('box-shadow', '2px -3px 5px #102030'));
        expect(getComputedStyle(target).color).toBe(cssValue('color', '#654321'));
        expect(getComputedStyle(target).backgroundColor).toBe(cssValue('background-color', '#123456'));
      });
    }
  }
  for (const [region, name] of regions) {
    it(`${region}: actual ${name} has same-target full CSS parity across all adapters`, async () => {
      const scene = await sceneFor({ [region]: fullStyle });
      const vanilla = slot((await mounted('vanilla', scene)).node, name);
      const react = slot((await mounted('react', scene)).node, name);
      const vue = slot((await mounted('vue', scene)).node, name);
      expect(vanilla.style.backgroundColor).toBe(cssValue('background-color', '#123456'));
      expect(vanilla.style.borderColor).toBe(cssValue('border-color', '#345678'));
      expect(vanilla.style.borderStyle).toBe(cssValue('border-style', 'dashed'));
      expect(vanilla.style.borderWidth).toBe(cssValue('border-width', '3px'));
      expect(vanilla.style.color).toBe(cssValue('color', '#654321'));
      expect(vanilla.style.fontFamily).toBe(cssValue('font-family', 'Georgia'));
      expect(vanilla.style.fontSize).toBe(cssValue('font-size', '19px'));
      expect(vanilla.style.fontStyle).toBe(cssValue('font-style', 'italic'));
      expect(vanilla.style.fontWeight).toBe(cssValue('font-weight', '650'));
      expect(vanilla.style.lineHeight).toBe(cssValue('line-height', '1.75'));
      expect(vanilla.style.opacity).toBe(cssValue('opacity', '0.65'));
      expect(vanilla.style.stroke).toBe(cssValue('stroke', '#abcdef'));
      expect(vanilla.style.strokeDasharray).toBe(cssValue('stroke-dasharray', '4 2'));
      expect(vanilla.style.strokeLinecap).toBe(cssValue('stroke-linecap', 'round'));
      expect(vanilla.style.strokeLinejoin).toBe(cssValue('stroke-linejoin', 'bevel'));
      expect(vanilla.style.strokeWidth).toBe(cssValue('stroke-width', '2'));
      expect(vanilla.style.textDecoration).toBe(cssValue('text-decoration', 'underline'));
      expect(vanilla.style.textTransform).toBe(cssValue('text-transform', 'uppercase'));
      expect(vanilla.style.boxShadow).toBe(cssValue('box-shadow', '2px -3px 5px #102030'));
      expect(styleBytes(react)).toEqual(styleBytes(vanilla));
      expect(styleBytes(vue)).toEqual(styleBytes(vanilla));
      expect(getComputedStyle(react).color).toBe(getComputedStyle(vanilla).color);
      expect(getComputedStyle(vue).color).toBe(getComputedStyle(vanilla).color);
      expect(getComputedStyle(react).backgroundColor).toBe(getComputedStyle(vanilla).backgroundColor);
      expect(getComputedStyle(vue).backgroundColor).toBe(getComputedStyle(vanilla).backgroundColor);
    });
  }
  for (const adapter of adapters) {
    for (const [region, name] of regions) {
      it(`${adapter}: ${region} admits a composed shadow with zero x and y offsets`, async () => {
        const rendered = await mounted(adapter, await sceneFor({ [region]: {
          shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 5, shadowColor: '#102030',
        } }));
        const target = slot(rendered.node, name);
        expect(target.textContent).toBe(`regions.card/${name}/First`);
        expect(target.style.boxShadow).toBe(cssValue('box-shadow', '0px 0px 5px #102030'));
      });
    }
  }
  for (const example of [
    {
      name: 'fractional pixel lengths and blur with negative fractional x and positive y',
      style: {
        borderWidth: 0.75, fontSize: 12.5, strokeWidth: 0.625,
        shadowOffsetX: -1.25, shadowOffsetY: 2.5, shadowBlur: 3.75, shadowColor: '#102030',
      },
      css: {
        borderWidth: '0.75px', fontSize: '12.5px', strokeWidth: '0.625',
        boxShadow: '-1.25px 2.5px 3.75px #102030',
      },
    },
    {
      name: 'small finite lengths and composed offsets serialized with negative exponents',
      style: {
        borderWidth: 1e-7, fontSize: 2e-7, strokeWidth: 3e-7,
        shadowOffsetX: -4e-7, shadowOffsetY: 5e-7, shadowBlur: 6e-7, shadowColor: '#102030',
      },
      css: {
        borderWidth: '1e-7px', fontSize: '2e-7px', strokeWidth: '3e-7',
        boxShadow: '-4e-7px 5e-7px 6e-7px #102030',
      },
    },
    {
      name: 'large finite lengths and composed offsets serialized with positive exponents',
      style: {
        borderWidth: 1e21, fontSize: 2e21, strokeWidth: 3e21,
        shadowOffsetX: -4e21, shadowOffsetY: 5e21, shadowBlur: 6e21, shadowColor: '#102030',
      },
      css: {
        borderWidth: '1e+21px', fontSize: '2e+21px', strokeWidth: '3e+21',
        boxShadow: '-4e+21px 5e+21px 6e+21px #102030',
      },
    },
    {
      name: 'zero border and stroke width boundaries with signed fractional offsets and zero blur',
      style: {
        borderWidth: 0, fontSize: 0.5, strokeWidth: 0,
        shadowOffsetX: -0.5, shadowOffsetY: -0.25, shadowBlur: 0, shadowColor: '#102030',
      },
      css: {
        borderWidth: '0px', fontSize: '0.5px', strokeWidth: '0',
        boxShadow: '-0.5px -0.25px 0px #102030',
      },
    },
  ] as const) {
    it(`nodeTitle: all actual adapter containers admit ${example.name}`, async () => {
      // These literals are independent of the projector and writer. A parser that rejects
      // either exponent form must fail here, rather than making empty output look like parity.
      const reference = {
        borderWidth: cssValue('border-width', example.css.borderWidth),
        fontSize: cssValue('font-size', example.css.fontSize),
        strokeWidth: cssValue('stroke-width', example.css.strokeWidth),
        boxShadow: cssValue('box-shadow', example.css.boxShadow),
      };
      expect(reference.borderWidth).not.toBe('');
      expect(reference.fontSize).not.toBe('');
      expect(reference.strokeWidth).not.toBe('');
      expect(reference.boxShadow).not.toBe('');

      const scene = await sceneFor({ nodeTitle: example.style });
      const targets: HTMLElement[] = [];
      for (const adapter of adapters) {
        const target = slot((await mounted(adapter, scene)).node, 'title');
        expect(target.textContent).toBe('regions.card/title/First');
        expect(target.style.borderWidth).toBe(reference.borderWidth);
        expect(target.style.fontSize).toBe(reference.fontSize);
        expect(target.style.strokeWidth).toBe(reference.strokeWidth);
        expect(target.style.boxShadow).toBe(reference.boxShadow);
        targets.push(target);
      }
      const vanilla = targets[0]!;
      const resolvedVanilla = getComputedStyle(vanilla);
      for (const target of targets.slice(1)) {
        expect(styleBytes(target)).toEqual(styleBytes(vanilla));
        const resolved = getComputedStyle(target);
        expect(resolved.borderWidth).toBe(resolvedVanilla.borderWidth);
        expect(resolved.fontSize).toBe(resolvedVanilla.fontSize);
        expect(resolved.strokeWidth).toBe(resolvedVanilla.strokeWidth);
        expect(resolved.boxShadow).toBe(resolvedVanilla.boxShadow);
      }
    });
  }
});
