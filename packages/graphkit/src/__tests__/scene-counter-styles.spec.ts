// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { snapshotMarkerCounterStyles } from '../scene-counter-styles.js';

describe('snapshotMarkerCounterStyles', () => {
  it('preserves a fixed-symbol rule for a requested marker style', () => {
    const scene = document.createElement('div'); document.body.append(scene);
    const text = '@counter-style lower-roman { system: fixed 1; symbols: "X" "Y"; }';
    const sheets = vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ cssRules: [{ type: 11, name: 'lower-roman', cssText: text }] }] as unknown as StyleSheetList);
    try { expect(snapshotMarkerCounterStyles(scene, new Set(['lower-roman'])).get('lower-roman')).toBe(text); }
    finally { sheets.mockRestore(); scene.remove(); }
  });

  it('preserves self-contained cyclic, numeric, alphabetic and symbolic systems', () => {
    const scene = document.createElement('div'); document.body.append(scene);
    const sheets = vi.spyOn(document, 'styleSheets', 'get');
    try {
      for (const system of ['cyclic', 'numeric', 'alphabetic', 'symbolic']) {
        const text = `@counter-style custom { system: ${system}; symbols: "X" "Y"; }`;
        sheets.mockReturnValue([{ cssRules: [{ type: 11, name: 'custom', cssText: text }] }] as unknown as StyleSheetList);
        expect(snapshotMarkerCounterStyles(scene, new Set(['custom'])).get('custom')).toBe(text);
      }
    } finally { sheets.mockRestore(); scene.remove(); }
  });

  it('preserves literal descriptors and rejects unresolved dependencies or escaped values', () => {
    const scene = document.createElement('div'); document.body.append(scene);
    const sheets = vi.spyOn(document, 'styleSheets', 'get');
    const names = new Set(['custom']);
    const useRule = (body: string) => {
      const text = `@counter-style custom { ${body} }`;
      sheets.mockReturnValue([{ cssRules: [{ type: 11, name: 'custom', cssText: text }] }] as unknown as StyleSheetList);
      return text;
    };
    try {
      const valid = useRule('system: numeric; symbols: "0" "1"; negative: "-"; prefix: "["; suffix: "]"; pad: 4 "0"; range: 1 20; fallback: decimal;');
      expect(snapshotMarkerCounterStyles(scene, names).get('custom')).toBe(valid);
      for (const descriptor of ['fallback: other;', 'prefix: url("image");', 'prefix: "\\41";', 'prefix: "a;b";', 'system: extends other;']) {
        useRule(`system: numeric; symbols: "0" "1"; ${descriptor}`);
        expect(() => snapshotMarkerCounterStyles(scene, names)).toThrow(/counter style/i);
      }
    } finally { sheets.mockRestore(); scene.remove(); }
  });

  it('preserves matching media/supports rules and ignores inactive ones', () => {
    const scene = document.createElement('div'); document.body.append(scene);
    const fixed = { type: 11, name: 'custom', cssText: '@counter-style custom { system: fixed; symbols: "X"; }' };
    const group = (type: number, conditionText: string, cssRules: unknown[]) => ({ type, conditionText, cssRules, cssText: type === 4 ? '@media all {}' : '@supports (display:grid) {}' });
    const sheets = vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ cssRules: [group(4, 'screen', [group(12, '(display: grid)', [fixed])])] }] as unknown as StyleSheetList);
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    vi.stubGlobal('CSS', { supports: () => true });
    try {
      expect(snapshotMarkerCounterStyles(scene, new Set(['custom'])).get('custom')).toBe(fixed.cssText);
      vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
      expect(snapshotMarkerCounterStyles(scene, new Set(['custom'])).size).toBe(0);
      vi.stubGlobal('matchMedia', undefined);
      expect(() => snapshotMarkerCounterStyles(scene, new Set(['custom']))).toThrow(/counter style/i);
    } finally { sheets.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('captures readable imported rules and rejects unloaded or layered imports', () => {
    const scene = document.createElement('div'); document.body.append(scene);
    const fixed = { type: 11, name: 'custom', cssText: '@counter-style custom { system: fixed; symbols: "X"; }' };
    const imported = { type: 3, cssText: '@import url("styles.css");', media: { mediaText: '' }, layerName: null, supportsText: null, styleSheet: { cssRules: [fixed] } };
    const sheets = vi.spyOn(document, 'styleSheets', 'get');
    const setup = (rule: unknown) => sheets.mockReturnValue([{ cssRules: [rule] }] as unknown as StyleSheetList);
    try {
      setup(imported);
      expect(snapshotMarkerCounterStyles(scene, new Set(['custom'])).get('custom')).toBe(fixed.cssText);
      setup({ ...imported, styleSheet: null });
      expect(() => snapshotMarkerCounterStyles(scene, new Set(['custom']))).toThrow(/imported/i);
      setup({ ...imported, layerName: 'theme' });
      expect(() => snapshotMarkerCounterStyles(scene, new Set(['custom']))).toThrow(/counter style/i);
      setup({ ...imported, supportsText: '(display: grid)' });
      // Without CSS.supports the import condition cannot be evaluated.
      vi.stubGlobal('CSS', undefined);
      expect(() => snapshotMarkerCounterStyles(scene, new Set(['custom']))).toThrow(/counter style/i);
      vi.stubGlobal('CSS', { supports: () => true });
      expect(snapshotMarkerCounterStyles(scene, new Set(['custom'])).get('custom')).toBe(fixed.cssText);
      vi.stubGlobal('CSS', { supports: () => false });
      expect(snapshotMarkerCounterStyles(scene, new Set(['custom'])).size).toBe(0);
    } finally { sheets.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('rejects duplicate, nested, resource-backed and inaccessible relevant styles', () => {
    const scene = document.createElement('div'); document.body.append(scene);
    const fixed = { type: 11, name: 'custom', cssText: '@counter-style custom { system: fixed; symbols: "X"; }' };
    const sheets = vi.spyOn(document, 'styleSheets', 'get');
    try {
      const names = new Set(['custom']);
      sheets.mockReturnValue([{ cssRules: [fixed, fixed] }] as unknown as StyleSheetList);
      expect(() => snapshotMarkerCounterStyles(scene, names)).toThrow(/counter style/i);
      sheets.mockReturnValue([{ cssRules: [{ cssText: '@media screen {}', cssRules: [fixed] }] }] as unknown as StyleSheetList);
      expect(() => snapshotMarkerCounterStyles(scene, names)).toThrow(/counter style/i);
      sheets.mockReturnValue([{ cssRules: [{ ...fixed, cssText: '@counter-style custom { system: fixed; symbols: url("x"); }' }] }] as unknown as StyleSheetList);
      expect(() => snapshotMarkerCounterStyles(scene, names)).toThrow(/counter style/i);
      sheets.mockReturnValue([{ get cssRules() { throw new Error('denied'); } }] as unknown as StyleSheetList);
      expect(() => snapshotMarkerCounterStyles(scene, names)).toThrow(/inspect list marker stylesheet/i);
      expect(snapshotMarkerCounterStyles(scene, new Set())).toEqual(new Map());
    } finally { sheets.mockRestore(); scene.remove(); }
  });
});
