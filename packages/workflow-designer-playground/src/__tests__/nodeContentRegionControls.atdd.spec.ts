// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import {
  adapters, mounted, sceneFor, slot, allStyles, regions, styleBytes, profileFor, cssValue,
} from './nodeContentRegions113.fixture.js';
import { compileDesignerProfile } from '@beehexa/workflow-designer-core';

describe('Story 1.13 — expected-passing content and profile controls', () => {
  for (const adapter of adapters) {
    it(`${adapter}: existing footer and established slot order survive authored six-region styles`, async () => {
      const rendered = await mounted(adapter, await sceneFor(allStyles));
      expect(Array.from(rendered.node.querySelectorAll('[data-atdd-content]'))
        .map(element => element.getAttribute('data-atdd-content'))).toEqual([
        'leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer',
      ]);
      expect(slot(rendered.node, 'footer').textContent).toBe('regions.card/footer/First');
      expect(slot(rendered.node, 'footer').style.backgroundColor).toBe('');
      expect(slot(rendered.node, 'footer').style.boxShadow).toBe('');
      expect(rendered.node.querySelector('[data-atdd-content="title"]')?.textContent).toBe('regions.card/title/First');
      expect(rendered.diagnostics).toEqual([]);
    });
    it(`${adapter}: title-only registration paints title without painting absent content slots`, async () => {
      const baseline = await mounted(adapter, await sceneFor(), 'title-only');
      const rendered = await mounted(adapter, await sceneFor(allStyles), 'title-only');
      const title = slot(rendered.node, 'title');
      expect(title.textContent).toBe('regions.card/title/First');
      expect(title.style.color).toBe(cssValue('color', '#654321'));
      expect(title.style.backgroundColor).toBe(cssValue('background-color', '#123456'));
      expect(title.style.borderWidth).toBe('3px');
      expect(title.style.boxShadow).toBe('2px -3px 5px #102030');
      expect(Array.from(rendered.node.querySelectorAll('[data-hexasync-content-slot]'))
        .map(element => element.getAttribute('data-hexasync-content-slot'))).toEqual(
        Array.from(baseline.node.querySelectorAll('[data-hexasync-content-slot]'))
          .map(element => element.getAttribute('data-hexasync-content-slot')),
      );
      for (const name of ['leading-icon', 'trailing-icon', 'eyebrow', 'body', 'badges', 'footer']) {
        const target = rendered.node.querySelector<HTMLElement>(`[data-hexasync-content-slot="${name}"]`);
        const before = baseline.node.querySelector<HTMLElement>(`[data-hexasync-content-slot="${name}"]`);
        if (before === null) {
          expect(target).toBeNull();
        } else {
          expect(target).not.toBeNull();
          expect(target!.textContent).toBe('');
          expect(styleBytes(target!)).toEqual(styleBytes(before));
          expect(target!.style.borderWidth).toBe('');
          expect(target!.style.backgroundColor).toBe('');
          expect(target!.style.boxShadow).toBe('');
          expect(getComputedStyle(target!).backgroundColor).toBe(getComputedStyle(before).backgroundColor);
        }
      }
      expect(rendered.diagnostics).toEqual([]);
    });
    it(`${adapter}: missing versus explicitly empty regions preserve content and default styles`, async () => {
      const absent = await mounted(adapter, await sceneFor());
      const emptyStyles = Object.fromEntries(regions.map(([region]) => [region, {}]));
      const empty = await mounted(adapter, await sceneFor(emptyStyles));
      for (const [, name] of regions) {
        expect(slot(empty.node, name).textContent).toBe(`regions.card/${name}/First`);
        expect(styleBytes(slot(empty.node, name))).toEqual(styleBytes(slot(absent.node, name)));
        expect(getComputedStyle(slot(empty.node, name)).color).toBe(getComputedStyle(slot(absent.node, name)).color);
        expect(getComputedStyle(slot(empty.node, name)).backgroundColor).toBe(getComputedStyle(slot(absent.node, name)).backgroundColor);
      }
      expect(slot(empty.node, 'footer').textContent).toBe('regions.card/footer/First');
      expect(empty.diagnostics).toEqual([]);
    });
    it(`${adapter}: full-content takes precedence and suppresses every individual slot including footer`, async () => {
      const baseline = await mounted(adapter, await sceneFor(), 'full');
      const baselineContent = baseline.node.querySelector<HTMLElement>('[data-atdd-content="full-content"]')!;
      const rendered = await mounted(adapter, await sceneFor(allStyles), 'full');
      expect(Array.from(rendered.node.querySelectorAll('[data-atdd-content]'))
        .map(element => element.getAttribute('data-atdd-content'))).toEqual(['full-content']);
      const full = rendered.node.querySelector<HTMLElement>('[data-atdd-content="full-content"]')!;
      expect(full.textContent).toBe('regions.card/full-content/First');
      expect(styleBytes(full)).toEqual(styleBytes(baselineContent));
      expect(getComputedStyle(full).color).toBe(getComputedStyle(baselineContent).color);
      expect(rendered.renderCalls.filter(call => call.endsWith('/first') && !call.startsWith('regions.card/full-content/'))).toEqual([]);
      expect(rendered.node.querySelector('[data-hexasync-content-slot="title"]')).toBeNull();
      expect(rendered.node.querySelector('[data-atdd-content="footer"]')).toBeNull();
      expect(rendered.diagnostics).toEqual([]);
    });
    for (const [precedence, key] of [
      ['inline', 'inline.card'], ['rule', 'rule.card'], ['shape', 'shape.card'], ['global', 'global.card'],
    ] as const) {
      it(`${adapter}: actual rendered content honors ${precedence} content-key precedence under authored styles`, async () => {
        const rendered = await mounted(adapter, await sceneFor(allStyles, { precedence }));
        expect(slot(rendered.node, 'title').textContent).toBe(`${key}/title/First`);
        expect(slot(rendered.node, 'body').textContent).toBe(`${key}/body/First`);
        expect(slot(rendered.node, 'badges').textContent).toBe(`${key}/badges/First`);
        expect(slot(rendered.node, 'footer').textContent).toBe(`${key}/footer/First`);
        expect(rendered.diagnostics).toEqual([]);
      });
    }
    it(`${adapter}: existing registration receives mount update unmount with committed title delivery`, async () => {
      const firstScene = await sceneFor(allStyles);
      const rendered = await mounted(adapter, firstScene);
      expect(slot(rendered.node, 'title').textContent).toBe('regions.card/title/First');
      const nextScene = await sceneFor({ nodeTitle: { color: '#bada55' } });
      const updated = await rendered.update(nextScene);
      expect(slot(updated.node, 'title').textContent).toBe('regions.card/title/First');
      await updated.dispose();
      const titleSignals = rendered.signals.filter(signal => signal.slot === 'title' && signal.context.sourceStep.id === 'first');
      expect(titleSignals.map(signal => signal.phase)).toEqual(['mount', 'update', 'unmount']);
      expect(titleSignals.map(signal => signal.key)).toEqual(['regions.card', 'regions.card', 'regions.card']);
      expect(titleSignals[0]!.context).toBe(firstScene.nodes.find(node => node.id === 'first')!.content.delivery!.context);
      expect(titleSignals[1]!.context).toBe(nextScene.nodes.find(node => node.id === 'first')!.content.delivery!.context);
      expect(titleSignals[2]!.context).toBe(nextScene.nodes.find(node => node.id === 'first')!.content.delivery!.context);
      expect(rendered.host.isConnected).toBe(false);
      expect(rendered.diagnostics).toEqual([]);
    });
  }
  for (const [region] of regions) {
    it(`public profile validation rejects unsafe or nonprimitive values for ${region}`, async () => {
      const invalidCases: ReadonlyArray<readonly [string, unknown]> = [
        ['color', { paint: '#123456' }], ['color', true],
        ['color', 'url(https://unsafe.invalid/paint.svg)'], ['color', 'var(--unsafe)'],
        ['fontFamily', '@import unsafe'], ['opacity', 1.2], ['fontSize', 0],
        ['strokeDashArray', '4 2; color:red'],
      ];
      for (const [property, value] of invalidCases) {
        let failure: unknown;
        try { compileDesignerProfile(profileFor({ [region]: { [property]: value } })); }
        catch (error) { failure = error; }
        expect(failure).toMatchObject({
          code: 'DESIGNER_PROFILE_INVALID_INPUT',
          path: `$["themes"]["regions-test"]["styles"]["${region}"]["${property}"]`,
        });
      }
    });
  }
  for (const invented of ['nodeFooter', 'nodeBadges'] as const) {
    it(`public profile rejects invented ${invented} instead of admitting another region`, async () => {
      let failure: unknown;
      try { compileDesignerProfile(profileFor({ [invented]: { color: '#123456' } })); }
      catch (error) { failure = error; }
      expect(failure).toMatchObject({
        code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
        path: `$["themes"]["regions-test"]["styles"]["${invented}"]`,
      });
    });
  }
});
