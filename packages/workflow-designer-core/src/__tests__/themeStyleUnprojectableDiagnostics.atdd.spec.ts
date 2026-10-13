import { describe, expect, it } from 'vitest';

import {
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  compile,
  compileDesignerProfile,
  designerDiagnosticCatalogEntry,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
  validateDesignerThemeStyleContract,
  type DesignerCompileInput,
  type DesignerCompileResult,
  type DesignerProfileJsonObject,
  type DesignerThemeStyleContractInput,
  type DesignerThemeStyleRegion,
} from '../index.js';

// Public library integration, not an HTTP provider. No renderer or compiler mocks.
const THEME_STYLE_NOT_PROJECTED = 'DESIGNER_THEME_STYLE_NOT_PROJECTED';

const profileFor = (styles?: DesignerProfileJsonObject): DesignerProfileJsonObject => ({
  schemaVersion: 1,
  metadata: { id: 'unprojectable-style-acceptance', name: 'Unprojectable style acceptance' },
  activeThemeId: 'authored',
  themes: {
    authored: {
      parentId: 'light',
      ...(styles === undefined ? {} : { styles }),
    },
  },
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const inputFor = (profile: unknown, target = 'second'): DesignerCompileInput => ({
  profile,
  workflow: {
    id: 'unprojectable-style-acceptance',
    name: 'Unprojectable style acceptance',
    steps: [
      { id: 'first', rootStep: true, next: target },
      { id: 'second' },
    ],
  },
  design: {
    schemaVersion: 1,
    workflowPath: ['unprojectable-style-acceptance'],
    nodes: {},
    edges: {},
  },
  registrations: [{
    hostId: 'unprojectable-style-acceptance',
    routeId: 'unprojectable-style-acceptance',
    protocolVersion: 1,
    adapter: { id: 'headless-acceptance', protocolVersion: 1, capabilities: [] },
  }],
});

const nonProjectingRegions = [
  'minimap', 'controls', 'diagnosticWarning', 'diagnosticConflict',
] as const satisfies readonly DesignerThemeStyleRegion[];

const unsupportedProperties = [
  { region: 'canvasGrid', property: 'backgroundColor', style: { color: '#123456', backgroundColor: '#abcdef' } },
  { region: 'selection', property: 'backgroundColor', style: { borderColor: '#123456', backgroundColor: '#abcdef' } },
  { region: 'focus', property: 'backgroundColor', style: { borderColor: '#123456', backgroundColor: '#abcdef' } },
  { region: 'connectionMarker', property: 'borderColor', style: { color: '#123456', borderColor: '#abcdef' } },
] as const;

const provenanceProfile = (): DesignerProfileJsonObject => ({
  ...profileFor(),
  themes: {
    ancestor: { parentId: 'light', styles: { selection: { backgroundColor: '#123456' } } },
    authored: { parentId: 'ancestor', styles: { selection: { backgroundColor: '#234567' } } },
    inactive: { parentId: 'dark', styles: { controls: { color: '#345678' } } },
  },
});

const provenanceWarnings = () => [
  expect.objectContaining({
    code: THEME_STYLE_NOT_PROJECTED,
    severity: 'warning',
    safeDetails: expect.objectContaining({ themeId: 'ancestor', region: 'selection', property: 'backgroundColor' }),
    sourcePath: ['$["themes"]["ancestor"]["styles"]["selection"]["backgroundColor"]'],
  }),
  expect.objectContaining({
    code: THEME_STYLE_NOT_PROJECTED,
    severity: 'warning',
    safeDetails: expect.objectContaining({ themeId: 'authored', region: 'selection', property: 'backgroundColor' }),
    sourcePath: ['$["themes"]["authored"]["styles"]["selection"]["backgroundColor"]'],
  }),
  expect.objectContaining({
    code: THEME_STYLE_NOT_PROJECTED,
    severity: 'warning',
    safeDetails: expect.objectContaining({ themeId: 'inactive', region: 'controls' }),
    sourcePath: ['$["themes"]["inactive"]["styles"]["controls"]'],
  }),
];

describe('Story 1.15: legal unprojectable theme authoring is diagnosed', () => {
  for (const region of nonProjectingRegions) {
    it(`[P0] warns for authored ${region} while YAML parsing, validation and compilation remain legal`, async () => {
      const source = profileFor({ [region]: { color: '#123456' } });
      const validated = compileDesignerProfile(source);
      const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(validated));
      expect(imported.ok, JSON.stringify(imported.diagnostics)).toBe(true);
      if (!imported.ok) throw new Error('Legal ignored styling must remain importable');

      const result: DesignerCompileResult = await compile(inputFor(imported.preview.profile));
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      expect(result.diagnostics).toContainEqual(expect.objectContaining({
        schemaVersion: 1,
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        phase: 'profile',
        safeDetails: expect.objectContaining({ region }),
      }));
    });
    // YAML validation exposes warnings independently of compilation.
    it(`[P0] exposes legal authored ${region} warnings in YAML import result and preview`, () => {
      const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(
        profileFor({ [region]: { color: '#123456' } }),
      ));
      const expected = expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        phase: 'profile',
        safeDetails: expect.objectContaining({ themeId: 'authored', region }),
        sourcePath: [`$["themes"]["authored"]["styles"]["${region}"]`],
      });

      expect(imported).toMatchObject({
        ok: true,
        diagnostics: expect.arrayContaining([expected]),
        preview: { diagnostics: expect.arrayContaining([expected]) },
      });
    });

    // An explicitly authored empty region is present, unlike an omitted region.
    it(`[P0] warns for an empty authored ${region} region during successful compilation`, async () => {
      const result: DesignerCompileResult = await compile(inputFor(profileFor({ [region]: {} })));

      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      expect(result.diagnostics).toContainEqual(expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        safeDetails: expect.objectContaining({ themeId: 'authored', region }),
      }));
    });

    // YAML import distinguishes empty authored region presence from omitted styles.
    it(`[P0] warns for an empty authored ${region} region in a successful YAML import`, () => {
      const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(profileFor({ [region]: {} })));
      const expected = expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        safeDetails: expect.objectContaining({ themeId: 'authored', region }),
      });

      expect(imported).toMatchObject({
        ok: true,
        diagnostics: expect.arrayContaining([expected]),
        preview: { diagnostics: expect.arrayContaining([expected]) },
      });
    });
  }

  for (const { region, property, style } of unsupportedProperties) {
    it(`[P0] warns for unsupported ${region}.${property} without rejecting legal admitted styling`, async () => {
      const validated = compileDesignerProfile(profileFor({ [region]: style }));
      const result: DesignerCompileResult = await compile(inputFor(validated));

      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      expect(result.diagnostics).toContainEqual(expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        phase: 'profile',
        safeDetails: expect.objectContaining({ region, property }),
      }));
    });
    // Profile validation diagnostics reach both successful YAML import channels.
    it(`[P0] exposes unsupported ${region}.${property} warnings without making YAML import fatal`, () => {
      const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(profileFor({ [region]: style })));
      const expected = expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        phase: 'profile',
        safeDetails: expect.objectContaining({ themeId: 'authored', region, property }),
        sourcePath: [`$["themes"]["authored"]["styles"]["${region}"]["${property}"]`],
      });

      expect(imported).toMatchObject({
        ok: true,
        diagnostics: expect.arrayContaining([expected]),
        preview: { diagnostics: expect.arrayContaining([expected]) },
      });
    });
  }

  it('[P1] identifies region and property warnings through one catalogue code rather than message matching', async () => {

    const result: DesignerCompileResult = await compile(inputFor(profileFor({
      controls: { color: '#123456' },
      selection: { backgroundColor: '#abcdef' },
    })));

    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(designerDiagnosticCatalogEntry(THEME_STYLE_NOT_PROJECTED)).toEqual({
      code: THEME_STYLE_NOT_PROJECTED,
      topicId: 'customization',
    });
    expect(result.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        safeDetails: expect.objectContaining({ region: 'controls' }),
      }),
      expect.objectContaining({
        code: THEME_STYLE_NOT_PROJECTED,
        severity: 'warning',
        safeDetails: expect.objectContaining({ region: 'selection', property: 'backgroundColor' }),
      }),
    ]));
  });

  // Warning provenance belongs to declarations, not only the flattened active theme.
  it('[P1] diagnoses overridden ancestor properties and inactive themes with distinct declaration identities', async () => {
    const result: DesignerCompileResult = await compile(inputFor(provenanceProfile()));

    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.diagnostics).toEqual(expect.arrayContaining(provenanceWarnings()));
    const ancestor = result.diagnostics.find(diagnostic =>
      diagnostic.code === THEME_STYLE_NOT_PROJECTED && diagnostic.safeDetails.themeId === 'ancestor');
    const authored = result.diagnostics.find(diagnostic =>
      diagnostic.code === THEME_STYLE_NOT_PROJECTED && diagnostic.safeDetails.themeId === 'authored');
    // IDs are producer-generated; distinct declarations must not collapse to the same suppression identity.
    expect(ancestor?.id).toEqual(expect.any(String));
    expect(authored?.id).toEqual(expect.any(String));
    expect(ancestor?.id).not.toBe(authored?.id);
  });

  // YAML validation sees declarations before active-chain resolution discards provenance.
  it('[P1] exposes ancestor, child and inactive declaration provenance in successful YAML validation', () => {
    const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(provenanceProfile()));

    expect(imported).toMatchObject({
      ok: true,
      diagnostics: expect.arrayContaining(provenanceWarnings()),
      preview: { diagnostics: expect.arrayContaining(provenanceWarnings()) },
    });
  });

  // Admitted paints must not acquire false warnings.
  it('[P1] does not warn for honored-only projecting styles including the four earned error paints', async () => {
    const result: DesignerCompileResult = await compile(inputFor(profileFor({
      canvasGrid: { color: '#123456', borderWidth: 2, opacity: 0.5 },
      selection: { borderColor: '#234567', borderStyle: 'dashed', borderWidth: 3, opacity: 0.7 },
      focus: { borderColor: '#345678', borderStyle: 'dotted', borderWidth: 4, opacity: 0.8 },
      connectionMarker: { color: '#456789', strokeColor: '#56789a', strokeWidth: 5, opacity: 0.9 },
      diagnosticError: { borderColor: '#6789ab', backgroundColor: '#789abc', color: '#89abcd', strokeWidth: 6 },
      node: { backgroundColor: '#9abcde' },
    })));

    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.diagnostics.filter(diagnostic => diagnostic.code === THEME_STYLE_NOT_PROJECTED)).toEqual([]);
  });

  // Unrelated earned diagnostics remain observable.
  it('[P1] does not warn when theme styles are omitted and retains the missing-target diagnostic', async () => {
    const profile = { ...profileFor(), activeThemeId: 'light', themes: {} };

    const result: DesignerCompileResult = await compile(inputFor(profile, 'absent-target'));

    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.diagnostics.filter(diagnostic => diagnostic.code === THEME_STYLE_NOT_PROJECTED)).toEqual([]);
    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTE_TARGET_MISSING',
      phase: 'workflow',
      sourcePath: ['next'],
    }));
  });
  // Honored-only styles remain quiet in YAML validation.
  it('[P1] does not produce false YAML warnings for admitted projecting properties', () => {
    const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(profileFor({
      canvasGrid: { color: '#123456', borderWidth: 2, opacity: 0.5 },
      selection: { borderColor: '#234567', borderStyle: 'dashed', borderWidth: 3, opacity: 0.7 },
      focus: { borderColor: '#345678', borderStyle: 'dotted', borderWidth: 4, opacity: 0.8 },
      connectionMarker: { color: '#456789', strokeColor: '#56789a', strokeWidth: 5, opacity: 0.9 },
      diagnosticError: { borderColor: '#6789ab', backgroundColor: '#789abc', color: '#89abcd', strokeWidth: 6 },
    })));

    expect(imported.ok, JSON.stringify(imported.diagnostics)).toBe(true);
    if (!imported.ok) throw new Error('Honored-only styling must remain importable');
    expect(imported.diagnostics.filter(diagnostic => diagnostic.code === THEME_STYLE_NOT_PROJECTED)).toEqual([]);
    expect(imported.preview.diagnostics.filter(diagnostic => diagnostic.code === THEME_STYLE_NOT_PROJECTED)).toEqual([]);
  });

  // Absent declarations are not authored empty regions.
  it('[P1] does not produce false YAML warnings when a custom theme omits styles', () => {
    const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(profileFor()));

    expect(imported.ok, JSON.stringify(imported.diagnostics)).toBe(true);
    if (!imported.ok) throw new Error('A theme omitting styles must remain importable');
    expect(imported.diagnostics.filter(diagnostic => diagnostic.code === THEME_STYLE_NOT_PROJECTED)).toEqual([]);
    expect(imported.preview.diagnostics.filter(diagnostic => diagnostic.code === THEME_STYLE_NOT_PROJECTED)).toEqual([]);
  });

  // Contract validation remains pure.
  it('[P1] keeps contract validation pure and distinguishes unhonored properties from legal non-projecting regions', () => {
    const input: DesignerThemeStyleContractInput = {
      styles: {
        minimap: { color: '#123456' },
        selection: { backgroundColor: '#abcdef', borderColor: '#234567' },
      },
    };
    const before = structuredClone(input);

    expect(validateDesignerThemeStyleContract(input)).toEqual({
      ok: false,
      issues: [{ code: 'REGION_PROPERTY_NOT_HONORED', region: 'selection', property: 'backgroundColor' }],
    });
    expect(input).toEqual(before);
    expect(validateDesignerThemeStyleContract({ styles: { minimap: { color: '#123456' } } })).toEqual({
      ok: true,
      issues: [],
    });
  });

  it('[P1] quotes each non-projecting region’s product-owned reason in its structured warning and message', async () => {
    const result = await compile(inputFor(profileFor(Object.fromEntries(
      nonProjectingRegions.map(region => [region, {}]),
    ))));
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    for (const region of nonProjectingRegions) {
      const row = DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.find(row => row.region === region)!;
      if (row.disposition !== 'non-projecting') throw new Error(`Missing non-projecting contract for ${region}`);
      const diagnostic = result.diagnostics.find(record =>
        record.code === THEME_STYLE_NOT_PROJECTED && record.safeDetails.region === region)!;
      expect(diagnostic.safeDetails.reason).toBe(row.reason);
      expect(diagnostic.safeMessage).toContain(row.reason);
      expect(diagnostic.safeMessage).toContain(region);
      expect(Object.isFrozen(diagnostic)).toBe(true);
      expect(Object.isFrozen(diagnostic.safeDetails)).toBe(true);
      expect(Object.isFrozen(diagnostic.sourcePath)).toBe(true);
    }
  });

  it('[P1] preserves declaration IDs and warning ordering across reordered themes/properties and changed ignored paints', async () => {
    const firstProfile = provenanceProfile();
    const secondProfile = {
      ...firstProfile,
      themes: {
        inactive: { parentId: 'dark', styles: { controls: { color: '#abcdef' } } },
        authored: { parentId: 'ancestor', styles: { selection: { backgroundColor: '#fedcba' } } },
        ancestor: { parentId: 'light', styles: { selection: { backgroundColor: '#012345' } } },
      },
    };
    const first = await compile(inputFor(firstProfile));
    const second = await compile(inputFor(secondProfile));
    expect(first.ok && second.ok).toBe(true);
    const warnings = (result: DesignerCompileResult) => result.diagnostics.filter(record =>
      record.code === THEME_STYLE_NOT_PROJECTED);
    expect(warnings(first)).toEqual(warnings(second));
    const imported = prepareDesignerProfileYamlImport(exportDesignerProfileYaml(secondProfile));
    expect(imported.ok, JSON.stringify(imported.diagnostics)).toBe(true);
    expect(imported.diagnostics).toEqual(warnings(first));
  });

  it('[P1] leaves authored declarations unchanged while retaining existing diagnostic precedence', async () => {
    const profile = provenanceProfile();
    const before = structuredClone(profile);
    const result = await compile(inputFor(profile, 'absent-target'));
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(profile).toEqual(before);
    const missingTargetIndex = result.diagnostics.findIndex(record => record.code === 'ROUTE_TARGET_MISSING');
    const warningIndex = result.diagnostics.findIndex(record => record.code === THEME_STYLE_NOT_PROJECTED);
    expect(missingTargetIndex).toBeGreaterThanOrEqual(0);
    expect(warningIndex).toBeGreaterThan(missingTargetIndex);
  });
});
