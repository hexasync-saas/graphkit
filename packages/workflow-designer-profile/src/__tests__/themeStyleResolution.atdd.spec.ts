import { describe, expect, it } from 'vitest';

import {
  DESIGNER_BUILT_IN_THEMES,
  compileDesignerProfile,
  resolveBuiltInDesignerTheme,
  resolveDesignerTheme,
  type DesignerThemeDeclarations,
} from '../index.js';

/**
 * REGRESSION — authored theme `styles` must survive resolution.
 *
 * `validateDesignerThemeDeclarations` validated the whole 21-region x 22-property style vocabulary, the
 * published JSON schema declares it at `/$defs/themeDeclaration/properties/styles`, and the canonical
 * `theme` example in `workflow-designer-docs` overrides NOTHING BUT `styles`. `resolveDesignerTheme`
 * merged only `tokens`, and `ResolvedDesignerTheme` had no styles member — so every authored style was
 * validated, frozen and dropped, with no diagnostic, and the canonical example was inert. `scene.theme`
 * is the only theme channel to any renderer, so nothing downstream could see them either.
 */
const declarations = (): DesignerThemeDeclarations => ({
  operations: {
    parentId: 'dark',
    styles: {
      node: { backgroundColor: '#0f172a', borderColor: '#334155', borderWidth: 2 },
      nodeTitle: { color: '#e2e8f0', fontWeight: 600 },
    },
  },
  brand: {
    parentId: 'operations',
    styles: {
      // Overrides ONE property of an ancestor region; the ancestor's others must survive.
      node: { borderWidth: 4 },
    },
  },
} as unknown as DesignerThemeDeclarations);

describe('resolved designer theme styles', () => {
  it('carries the authored style regions of the active theme', () => {
    const resolved = resolveDesignerTheme('operations', declarations());
    expect(resolved.styles).toEqual({
      node: { backgroundColor: '#0f172a', borderColor: '#334155', borderWidth: 2 },
      nodeTitle: { color: '#e2e8f0', fontWeight: 600 },
    });
    expect(Object.isFrozen(resolved.styles)).toBe(true);
    expect(Object.isFrozen(resolved.styles.node)).toBe(true);
  });

  it('merges inherited regions per property, nearest ancestor last', () => {
    const resolved = resolveDesignerTheme('brand', declarations());
    expect(resolved.styles.node).toEqual({
      backgroundColor: '#0f172a',
      borderColor: '#334155',
      borderWidth: 4,
    });
    expect(resolved.styles.nodeTitle).toEqual({ color: '#e2e8f0', fontWeight: 600 });
  });

  it('resolves the built-in bases to an empty style record, never undefined', () => {
    for (const themeId of ['light', 'dark'] as const) {
      expect(resolveBuiltInDesignerTheme(themeId).styles).toEqual({});
      expect(DESIGNER_BUILT_IN_THEMES[themeId].styles).toEqual({});
    }
  });

  it('delivers them through the compiled scene theme, the only renderer channel', () => {
    const compiled = compileDesignerProfile({
      schemaVersion: 1,
      metadata: { id: 'styled', name: 'Styled' },
      activeThemeId: 'operations',
      themes: declarations(),
      tokens: {},
      shapes: {
        default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
        unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
      },
      nodeRules: [],
      connectivityRules: [],
      canvas: {},
      sampleWorkflows: [],
    });
    const theme = resolveDesignerTheme(compiled.activeThemeId, compiled.themes);
    expect(theme.styles.node).toMatchObject({ backgroundColor: '#0f172a' });
  });
});
