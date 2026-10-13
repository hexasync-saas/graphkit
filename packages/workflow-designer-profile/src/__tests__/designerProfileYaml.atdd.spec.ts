import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type Diagnostic = Readonly<{
  schemaVersion: number;
  id: string;
  code: string;
  severity: string;
  phase: string;
  safeMessage: string;
  sourcePath?: readonly string[];
  safeDetails?: Readonly<Record<string, unknown>>;
}>;
type ImportPreview = Readonly<{
  sourceSchemaVersion: number;
  targetSchemaVersion: 1;
  profile: Row;
  diagnostics: readonly Diagnostic[];
}>;
type ImportResult = Readonly<{
  ok: boolean;
  preview?: ImportPreview;
  diagnostics: readonly Diagnostic[];
}>;
type YamlApi = Readonly<{
  exportDesignerProfileYaml?: (profile: Row) => Uint8Array;
  prepareDesignerProfileYamlImport?: (source: Uint8Array) => ImportResult;
  activateDesignerProfileImport?: (current: Row, preview: ImportPreview) => Row;
  DESIGNER_PROFILE_LIMITS?: Readonly<{
    maxYamlBytes: number;
    maxDepth: number;
    maxItems: number;
    maxStringLength: number;
    maxDiagnostics: number;
  }>;
}>;

const api = publicApi as unknown as YamlApi;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const forbiddenPortableFields = [
  'callback',
  'callbacks',
  'component',
  'components',
  'css',
  'function',
  'functions',
  'hostClass',
  'hostClasses',
  'hostCode',
  'hostCodes',
  'html',
  'markup',
  'module',
  'modules',
  'rawCss',
  'rawHtml',
  'rawMarkup',
  'script',
  'scripts',
  'stylesheet',
  'stylesheets',
] as const;

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'portable', name: 'Portable profile' },
  activeThemeId: 'light',
  themes: {
    night: { parentId: 'dark', styles: { node: { backgroundColor: '#111111', color: '#ffffff' } } },
    base: { parentId: 'light', styles: { node: { backgroundColor: '#ffffff', color: '#111111' } } },
  },
  tokens: { spacing: { medium: 12, small: 8 } },
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: { gridSize: 16 },
  sampleWorkflows: [],
});

const requireApi = () => {
  expect(api.exportDesignerProfileYaml).toBeTypeOf('function');
  expect(api.prepareDesignerProfileYamlImport).toBeTypeOf('function');
  expect(api.activateDesignerProfileImport).toBeTypeOf('function');
  expect(api.DESIGNER_PROFILE_LIMITS).toBeDefined();
  return {
    exportYaml: api.exportDesignerProfileYaml!,
    prepareImport: api.prepareDesignerProfileYamlImport!,
    activateImport: api.activateDesignerProfileImport!,
    limits: api.DESIGNER_PROFILE_LIMITS!,
  };
};

const legacyYaml = encoder.encode(`schemaVersion: 0\nid: portable\nname: Portable profile\nactiveThemeId: light\nthemes: {}\ntokens: {}\nshapes: {}\nnodeRules: []\nconnectivityRules: []\ncanvas: {}\nsampleWorkflows: []\n`);

const failureCodes = (result: ImportResult): readonly string[] =>
  result.diagnostics.map(diagnostic => diagnostic.code);

const nestedRecord = (depth: number): Record<string, unknown> => {
  const root: Record<string, unknown> = {};
  let cursor = root;
  for (let index = 1; index < depth; index += 1) {
    const child: Record<string, unknown> = {};
    cursor.next = child;
    cursor = child;
  }
  return root;
};

const minimalProfile = (canvas: Row): Row => ({
  schemaVersion: 1,
  metadata: { id: 'limits', name: 'Limits profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas,
  sampleWorkflows: [],
});

describe('Story 1.2 — canonical Designer Profile YAML', () => {
  it('[P0] exports byte-identical canonical UTF-8 YAML with stable ordering and no aliases', () => {
    const { exportYaml } = requireApi();
    const first = exportYaml(profile());
    const second = exportYaml({
      sampleWorkflows: [],
      canvas: { gridSize: 16 },
      connectivityRules: [],
      nodeRules: [],
      shapes: {},
      tokens: { spacing: { small: 8, medium: 12 } },
      themes: {
        base: { parentId: 'light', styles: { node: { color: '#111111', backgroundColor: '#ffffff' } } },
        night: { parentId: 'dark', styles: { node: { color: '#ffffff', backgroundColor: '#111111' } } },
      },
      activeThemeId: 'light',
      metadata: { name: 'Portable profile', id: 'portable' },
      schemaVersion: 1,
    });

    expect(first).toBeInstanceOf(Uint8Array);
    expect([...first]).toEqual([...second]);
    const text = decoder.decode(first);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).not.toMatch(/[&*][A-Za-z0-9_-]+/);
    expect(text.indexOf('schemaVersion:')).toBeLessThan(text.indexOf('themes:'));
    expect(text.indexOf('base:')).toBeLessThan(text.indexOf('night:'));
  });

  it('round-trips canonical inert global and shape content keys in stable profile order', () => {
    const { exportYaml, prepareImport } = requireApi();
    const portable = {
      ...profile(),
      fallbackContentKey: 'global-card',
      shapes: {
        card: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 260, height: 76 },
          contentKey: 'shape-card',
        },
      },
    };

    const bytes = exportYaml(portable);
    const text = decoder.decode(bytes);
    const imported = prepareImport(bytes);

    expect(imported.ok).toBe(true);
    expect(imported.preview?.profile).toEqual(portable);
    expect(text.indexOf('activeThemeId:')).toBeLessThan(text.indexOf('fallbackContentKey:'));
    expect(text.indexOf('fallbackContentKey:')).toBeLessThan(text.indexOf('themes:'));
    expect(text).toContain('contentKey: shape-card');
  });

  it('round-trips the portable simple-rule grammar without serializing compiler provenance', () => {
    const { exportYaml, prepareImport } = requireApi();
    const portable = {
      ...profile(),
      shapes: {
        default: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 260, height: 76 },
        },
        unknown: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 260, height: 76 },
        },
        action: {
          geometry: 'hexagon',
          sizing: { mode: 'fixed', width: 260, height: 76 },
        },
      },
      nodeRules: [{
        id: 'task',
        enabled: true,
        priority: 20,
        matcher: { type: { regex: '^TASK$' } },
        result: {
          shapeId: 'action',
          contentKey: 'task-card',
          styleKey: 'task-style',
          connectivityKey: 'task-flow',
          semanticRole: 'action',
        },
        description: 'Task classification',
      }],
    };

    const encoded = exportYaml(portable);
    const text = decoder.decode(encoded);
    const imported = prepareImport(encoded);

    expect(imported.ok).toBe(true);
    expect(imported.preview?.profile).toEqual(portable);
    expect(text).not.toContain('declarationIndex');
    expect(text).not.toContain('exactMatcher');
    expect(text).not.toContain('invalidMatchers');
  });
  it('round-trips hostile matcher keys without prototype mutation', () => {
    const { exportYaml, prepareImport } = requireApi();
    const matcher = Object.create(null) as Record<string, unknown>;
    matcher.type = 'TASK';
    Object.defineProperty(matcher, '__proto__', {
      enumerable: true,
      configurable: true,
      writable: true,
      value: 'hostile-but-inert',
    });
    const portable = {
      ...profile(),
      shapes: {
        default: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 260, height: 76 },
        },
        unknown: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 260, height: 76 },
        },
      },
      nodeRules: [{
        id: 'hostile-key',
        enabled: true,
        priority: 0,
        matcher,
        result: { shapeId: 'default' },
      }],
    };

    const imported = prepareImport(exportYaml(portable));
    expect(imported.ok).toBe(true);
    const importedNodeRules = imported.preview?.profile.nodeRules;
    if (!Array.isArray(importedNodeRules)) throw new Error('Expected imported node rules');
    const importedRule = importedNodeRules[0];
    if (importedRule === null || typeof importedRule !== 'object' || Array.isArray(importedRule)) {
      throw new Error('Expected imported node rule record');
    }
    const matcherDescriptor = Object.getOwnPropertyDescriptor(importedRule, 'matcher');
    if (
      matcherDescriptor === undefined
      || !('value' in matcherDescriptor)
      || matcherDescriptor.value === null
      || typeof matcherDescriptor.value !== 'object'
      || Array.isArray(matcherDescriptor.value)
    ) {
      throw new Error('Expected imported matcher record');
    }
    const importedMatcher = matcherDescriptor.value;
    expect(Object.getPrototypeOf(importedMatcher)).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(importedMatcher, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(importedMatcher, '__proto__')?.value)
      .toBe('hostile-but-inert');
  });


  it('round-trips active custom chains and rejects invalid inheritance during import', () => {
    const { exportYaml, prepareImport } = requireApi();
    const custom = {
      ...profile(),
      activeThemeId: 'brand',
      themes: {
        midnight: {
          parentId: 'dark',
          tokens: { 'canvas.background': '#10172a' },
        },
        brand: {
          parentId: 'midnight',
          tokens: { 'node.radius': 18 },
        },
      },
    };

    const roundTrip = prepareImport(exportYaml(custom));
    expect(roundTrip.ok).toBe(true);
    expect(roundTrip.preview?.profile).toEqual(custom);

    for (const [themes, code, path, involvedThemeIds, inheritancePath] of [
      [
        { brand: { parentId: 'missing-base' } },
        'DESIGNER_PROFILE_THEME_PARENT_MISSING',
        '$["themes"]["brand"]["parentId"]',
        ['brand', 'missing-base'],
        ['brand', 'missing-base'],
      ],
      [
        { brand: { parentId: ['light', 'dark'] } },
        'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE',
        '$["themes"]["brand"]["parentId"]',
        ['brand', 'light', 'dark'],
        ['brand', 'light', 'dark'],
      ],
      [
        { alpha: { parentId: 'beta' }, beta: { parentId: 'alpha' } },
        'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
        '$["themes"]["beta"]["parentId"]',
        ['alpha', 'beta'],
        ['alpha', 'beta', 'alpha'],
      ],
    ] as const) {
      const source = encoder.encode(JSON.stringify({
        ...profile(),
        themes,
      }));
      const first = prepareImport(source);
      const second = prepareImport(source);
      for (const rejected of [first, second]) {
        expect(rejected.ok).toBe(false);
        expect(rejected.preview).toBeUndefined();
        expect(rejected.diagnostics).toEqual([
          expect.objectContaining({
            code,
            sourcePath: [path],
            safeDetails: {
              involvedThemeIds,
              inheritancePath,
            },
          }),
        ]);
        expect(Object.isFrozen(rejected.diagnostics[0]?.safeDetails)).toBe(true);
        expect(Object.isFrozen(
          rejected.diagnostics[0]?.safeDetails?.involvedThemeIds,
        )).toBe(true);
        expect(Object.isFrozen(
          rejected.diagnostics[0]?.safeDetails?.inheritancePath,
        )).toBe(true);
      }
      expect(second.diagnostics).toEqual(first.diagnostics);
    }
  });

  it('round-trips canonical shape catalogs and rejects invalid geometry and bounds on both YAML boundaries', () => {
    const { exportYaml, prepareImport } = requireApi();
    const shapes = {
      resizable: {
        geometry: 'rectangle',
        sizing: {
          mode: 'resizable',
          initialWidth: 240,
          initialHeight: 96,
          minWidth: 180,
          minHeight: 72,
          maxWidth: 320,
          maxHeight: 144,
        },
      },
      circle: {
        geometry: 'circle',
        sizing: {
          mode: 'resizable',
          initialWidth: 100,
          initialHeight: 100,
          minWidth: 80,
          minHeight: 80,
          maxWidth: 160,
          maxHeight: 160,
        },
      },
      fixed: {
        geometry: 'diamond',
        sizing: { mode: 'fixed', width: 200, height: 100 },
      },
    };
    const shapedProfile = { ...profile(), shapes };

    const roundTrip = prepareImport(exportYaml(shapedProfile));

    expect(roundTrip.ok).toBe(true);
    expect(roundTrip.preview?.profile).toEqual(shapedProfile);
    expect(Object.keys(roundTrip.preview?.profile.shapes as Row)).toEqual(['circle', 'fixed', 'resizable']);

    for (const [shapesInput, code, path] of [
      [{
        default: {
          geometry: 'star',
          sizing: { mode: 'fixed', width: 200, height: 100 },
        },
      }, 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED', '$["shapes"]["default"]["geometry"]'],
      [{
        default: {
          geometry: 'rectangle',
          sizing: {
            mode: 'resizable',
            initialWidth: 240,
            initialHeight: 96,
            minWidth: 400,
            maxWidth: 320,
          },
        },
      }, 'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY', '$["shapes"]["default"]["sizing"]'],
      [{
        default: {
          geometry: 'rectangle',
          sizing: {
            mode: 'resizable',
            initialWidth: 240,
            initialHeight: 96,
            minHeight: 200,
            maxHeight: 144,
          },
        },
      }, 'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY', '$["shapes"]["default"]["sizing"]'],
      [{
        default: {
          geometry: 'circle',
          sizing: {
            mode: 'resizable',
            initialWidth: 100,
            initialHeight: 100,
            minWidth: 80,
          },
        },
      }, 'DESIGNER_PROFILE_INVALID_INPUT', '$["shapes"]["default"]["sizing"]'],
      [{
        default: {
          geometry: 'rectangle',
          sizing: {
            mode: 'resizable',
            initialWidth: 80,
            initialHeight: 100,
            minWidth: 100,
          },
        },
      }, 'DESIGNER_PROFILE_INVALID_INPUT', '$["shapes"]["default"]["sizing"]'],
      [{
        default: {
          geometry: 'rectangle',
          sizing: {
            mode: 'resizable',
            initialWidth: 100,
            initialHeight: 200,
            maxHeight: 144,
          },
        },
      }, 'DESIGNER_PROFILE_INVALID_INPUT', '$["shapes"]["default"]["sizing"]'],
      [{
        default: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 1_000_001, height: 100 },
        },
      }, 'DESIGNER_PROFILE_INVALID_INPUT', '$["shapes"]["default"]["sizing"]["width"]'],
    ] as const) {
      const invalid = { ...profile(), shapes: shapesInput };
      expect(() => exportYaml(invalid)).toThrow(expect.objectContaining({ code, path }));
      const imported = prepareImport(encoder.encode(JSON.stringify(invalid)));
      expect(imported.ok).toBe(false);
      expect(imported.diagnostics).toEqual([
        expect.objectContaining({ code, sourcePath: [path] }),
      ]);
    }
  });

  it('truncates astral inheritance diagnostics without emitting lone UTF-16 surrogates', () => {
    const { prepareImport } = requireApi();
    const themeId = `${'a'.repeat(4_082)}\u{1f600}x`;
    const missingParentId = `${'b'.repeat(4_095)}\u{1fa90}x`;
    const source = encoder.encode(JSON.stringify({
      ...profile(),
      themes: {
        [themeId]: { parentId: missingParentId },
      },
    }));

    const result = prepareImport(source);
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toHaveLength(1);
    const diagnostic = result.diagnostics[0]!;
    expect(diagnostic).toMatchObject({
      schemaVersion: 1,
      id: 'designer:profile:designer_profile_theme_parent_missing:0000',
      code: 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
      severity: 'error',
      phase: 'profile',
      safeMessage: 'Custom theme parent does not identify a declared custom or built-in theme.',
    });
    expect(diagnostic.sourcePath?.[0]).toHaveLength(4_095);
    const details = diagnostic.safeDetails as {
      readonly involvedThemeIds: readonly string[];
      readonly inheritancePath: readonly string[];
    };
    expect(details.involvedThemeIds).toEqual([themeId, 'b'.repeat(4_095)]);
    expect(details.inheritancePath).toEqual([themeId, 'b'.repeat(4_095)]);

    const hasLoneSurrogate = (value: string): boolean => {
      for (let index = 0; index < value.length; index += 1) {
        const unit = value.charCodeAt(index);
        if (unit >= 0xd800 && unit <= 0xdbff) {
          const next = value.charCodeAt(index + 1);
          if (next < 0xdc00 || next > 0xdfff) return true;
          index += 1;
        } else if (unit >= 0xdc00 && unit <= 0xdfff) {
          return true;
        }
      }
      return false;
    };
    const diagnosticStrings = [
      ...(diagnostic.sourcePath ?? []),
      ...details.involvedThemeIds,
      ...details.inheritancePath,
    ];
    expect(diagnosticStrings.some(hasLoneSurrogate)).toBe(false);
    expect(Object.isFrozen(diagnostic.safeDetails)).toBe(true);
    expect(Object.isFrozen(details.involvedThemeIds)).toBe(true);
    expect(Object.isFrozen(details.inheritancePath)).toBe(true);
  });

  it('[P0] refuses every executable and raw-content field on export and import', () => {
    const { exportYaml, prepareImport } = requireApi();

    for (const key of forbiddenPortableFields) {
      const unsafeProfile = {
        ...profile(),
        shapes: { safeShape: { [key]: 'unsafe' } },
      };
      expect(() => exportYaml(unsafeProfile)).toThrow(expect.objectContaining({
        code: 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN',
      }));
      expect(failureCodes(prepareImport(encoder.encode(JSON.stringify(unsafeProfile)))))
        .toContain('DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');
    }
  });

  it('[P0] migrates and validates an older profile into a frozen preview before atomic activation', () => {
    const { prepareImport, activateImport } = requireApi();
    const active = profile();
    const before = JSON.stringify(active);

    const result = prepareImport(legacyYaml);

    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.preview).toMatchObject({
      sourceSchemaVersion: 0,
      targetSchemaVersion: 1,
      profile: {
        schemaVersion: 1,
        metadata: { id: 'portable', name: 'Portable profile' },
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.preview)).toBe(true);
    expect(Object.isFrozen(result.preview?.profile)).toBe(true);
    expect(JSON.stringify(active)).toBe(before);

    const activated = activateImport(active, result.preview!);
    expect(activated).toBe(result.preview?.profile);
    expect(active).not.toBe(activated);
    expect(JSON.stringify(active)).toBe(before);
  });

  it('reports native v1 source and target provenance without migration', () => {
    const { exportYaml, prepareImport } = requireApi();
    const result = prepareImport(exportYaml(profile()));

    expect(result.ok).toBe(true);
    expect(result.preview).toMatchObject({
      sourceSchemaVersion: 1,
      targetSchemaVersion: 1,
    });
  });

  it('[P0] keeps the active profile unchanged for malformed, oversized, deep, and unsupported YAML', () => {
    const { prepareImport, limits } = requireApi();
    const active = profile();
    const before = JSON.stringify(active);
    let deep = 'leaf';
    for (let depth = 0; depth <= limits.maxDepth; depth += 1) deep = `level${depth}:\n${deep.split('\n').map(line => `  ${line}`).join('\n')}`;
    const cases = [
      encoder.encode('schemaVersion: 1\nmetadata: [unterminated'),
      new Uint8Array(limits.maxYamlBytes + 1).fill(32),
      encoder.encode(`schemaVersion: 1\n${deep}\n`),
      encoder.encode('schemaVersion: 999\n'),
    ];

    for (const source of cases) {
      const first = prepareImport(source);
      const second = prepareImport(source);
      expect(first.ok).toBe(false);
      expect(first.preview).toBeUndefined();
      expect(first.diagnostics.length).toBeGreaterThan(0);
      expect(first.diagnostics.length).toBeLessThanOrEqual(limits.maxDiagnostics);
      expect(first.diagnostics).toEqual(second.diagnostics);
      expect(Object.isFrozen(first.diagnostics)).toBe(true);
      expect(Object.isFrozen(first)).toBe(true);
      expect(first.diagnostics.every(diagnostic => Object.isFrozen(diagnostic))).toBe(true);
      expect(JSON.stringify(active)).toBe(before);
    }

    expect(failureCodes(prepareImport(cases[0]!))).toContain('DESIGNER_PROFILE_YAML_MALFORMED');
    expect(failureCodes(prepareImport(cases[1]!))).toContain('DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED');
    expect(failureCodes(prepareImport(cases[2]!))).toContain('DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED');
    expect(failureCodes(prepareImport(cases[3]!))).toContain('DESIGNER_PROFILE_VERSION_UNSUPPORTED');
  });

  it('accepts a UTF-8 BOM without retaining it and rejects malformed UTF-8', () => {
    const { exportYaml, prepareImport } = requireApi();
    const canonical = exportYaml(profile());
    const withBom = new Uint8Array(canonical.byteLength + 3);
    withBom.set([0xef, 0xbb, 0xbf]);
    withBom.set(canonical, 3);
    const before = [...withBom];

    const imported = prepareImport(withBom);

    expect(imported.ok).toBe(true);
    expect([...withBom]).toEqual(before);
    expect(imported.preview?.profile).toEqual(profile());
    expect(failureCodes(prepareImport(new Uint8Array([0xff]))))
      .toContain('DESIGNER_PROFILE_YAML_MALFORMED');
  });

  it('rejects every alias, anchor, custom tag, and non-portable field with stable diagnostics', () => {
    const { prepareImport } = requireApi();
    const unsafe = encoder.encode(`schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: &shared {}
tokens: *shared
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
  first: !host one
  second: !host two
  rawHtml: "<p>unsafe</p>"
sampleWorkflows: []
`);

    const first = prepareImport(unsafe);
    const second = prepareImport(unsafe);

    expect(first.ok).toBe(false);
    expect(first.diagnostics).toEqual(second.diagnostics);
    expect(failureCodes(first)).toContain('DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN');
    expect(failureCodes(first)).toContain('DESIGNER_PROFILE_YAML_TAG_FORBIDDEN');
    expect(failureCodes(first)).toContain('DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');
    expect(first.diagnostics.length).toBeGreaterThanOrEqual(5);
  });

  it('accepts exact YAML, depth, and decoded-item limits and rejects each plus-one value', () => {
    const { exportYaml, prepareImport, limits } = requireApi();
    const canonical = exportYaml(profile());
    const paddingLength = limits.maxYamlBytes - canonical.byteLength - 2;
    const exactBytes = encoder.encode(`${decoder.decode(canonical)}#${' '.repeat(paddingLength)}\n`);
    expect(exactBytes).toHaveLength(limits.maxYamlBytes);
    expect(prepareImport(exactBytes).ok).toBe(true);
    expect(failureCodes(prepareImport(new Uint8Array(limits.maxYamlBytes + 1))))
      .toContain('DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED');

    const exactDepth = minimalProfile(nestedRecord(limits.maxDepth));
    expect(prepareImport(exportYaml(exactDepth)).ok).toBe(true);
    const tooDeep = encoder.encode(JSON.stringify(minimalProfile(nestedRecord(limits.maxDepth + 1))));
    expect(failureCodes(prepareImport(tooDeep))).toContain('DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED');

    const exactItems = minimalProfile({
      values: Array.from({ length: limits.maxItems - 8 }, () => null),
    });
    expect(prepareImport(encoder.encode(JSON.stringify(exactItems))).ok).toBe(true);
    const tooManyItems = minimalProfile({
      values: Array.from({ length: limits.maxItems - 7 }, () => null),
    });
    expect(failureCodes(prepareImport(encoder.encode(JSON.stringify(tooManyItems)))))
      .toContain('DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED');
  });

  it('rejects forged previews and leaves caller-owned inputs mutable and byte-identical', () => {
    const { exportYaml, prepareImport, activateImport } = requireApi();
    const active = profile();
    const source = exportYaml(active);
    const sourceBefore = [...source];
    const result = prepareImport(source);
    expect(result.ok).toBe(true);

    const forged = { ...result.preview! };
    expect(() => activateImport(active, forged)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID',
    }));
    expect(Object.isFrozen(active)).toBe(false);
    expect([...source]).toEqual(sourceBefore);
    expect(activateImport(active, result.preview!)).toBe(result.preview?.profile);
  });

  it('checks bounded export admission before canonical encoding and exact encoded overflow', () => {
    const { exportYaml, limits } = requireApi();
    const maximumString = 'x'.repeat(16_384);
    const definitelyOversized = minimalProfile(Object.fromEntries(
      Array.from({ length: 129 }, (_, index) => [`field${index}`, maximumString]),
    ));

    expect(() => exportYaml(definitelyOversized)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
    }));

    const escapeExpanded = minimalProfile(Object.fromEntries(
      Array.from({ length: 65 }, (_, index) => [`field${index}`, '\0'.repeat(16_384)]),
    ));
    expect(65 * 16_384).toBeLessThan(limits.maxYamlBytes);
    expect(() => exportYaml(escapeExpanded)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
    }));
  });

  it('emits no BOM, quotes multiline values, and preserves exactly one framing LF', () => {
    const { exportYaml, prepareImport } = requireApi();
    const multiline = minimalProfile({ description: 'first\nsecond\n\n' });
    const bytes = exportYaml(multiline);
    const text = decoder.decode(bytes);

    expect([...bytes.slice(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.at(-1)).toBe(0x0a);
    expect(bytes.at(-2)).not.toBe(0x0a);
    expect(text).toMatch(/description: ["']/);
    expect(text).not.toMatch(/description: [>|]/);
    expect(prepareImport(bytes).preview?.profile).toEqual(multiline);
  });

  it('snapshots intrinsic Uint8Array bytes across subclasses and realms', () => {
    const { exportYaml, prepareImport, limits } = requireApi();
    const canonical = exportYaml(profile());
    const padded = new Uint8Array(canonical.byteLength + 11).fill(0xff);
    padded.set(canonical, 5);
    const subarray = padded.subarray(5, 5 + canonical.byteLength);
    class HostileBytes extends Uint8Array {}
    const hostile = new HostileBytes(canonical);
    Object.defineProperties(hostile, {
      byteLength: {
        get: () => limits.maxYamlBytes + 1,
      },
      byteOffset: {
        get: () => {
          throw new Error('hostile byteOffset getter');
        },
      },
      buffer: {
        get: () => {
          throw new Error('hostile buffer getter');
        },
      },
    });
    const crossRealm = runInNewContext('Uint8Array.from(bytes)', {
      bytes: [...canonical],
    }) as Uint8Array;

    expect(prepareImport(hostile).ok).toBe(true);
    expect(crossRealm).not.toBeInstanceOf(Uint8Array);
    expect(prepareImport(crossRealm).ok).toBe(true);
    expect(prepareImport(subarray).preview?.profile).toEqual(profile());
    expect(prepareImport(new Uint16Array(1) as unknown as Uint8Array).ok).toBe(false);
  });

  it('rejects parser warnings and explicit non-1.2 YAML directives', () => {
    const { prepareImport } = requireApi();
    const warning = prepareImport(encoder.encode('%FOO bar\n---\nschemaVersion: 1\n'));
    const yaml11 = prepareImport(encoder.encode(`%YAML 1.1
---
schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []
`));

    expect(failureCodes(warning)).toContain('DESIGNER_PROFILE_YAML_MALFORMED');
    expect(warning.diagnostics.some(diagnostic =>
      diagnostic.safeDetails?.parserSeverity === 'warning')).toBe(true);
    expect(failureCodes(yaml11)).toContain('DESIGNER_PROFILE_YAML_MALFORMED');
    expect(yaml11.diagnostics.some(diagnostic =>
      diagnostic.safeDetails?.parserCode === 'YAML_VERSION_UNSUPPORTED')).toBe(true);
  });

  it('inspects anchors and custom tags attached to mapping keys', () => {
    const { prepareImport } = requireApi();
    const result = prepareImport(encoder.encode(`schemaVersion: 1
&metadataKey metadata: { id: portable, name: Portable profile }
!host activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []
`));

    expect(result.ok).toBe(false);
    expect(failureCodes(result)).toContain('DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN');
    expect(failureCodes(result)).toContain('DESIGNER_PROFILE_YAML_TAG_FORBIDDEN');
  });

  it('normalizes punctuation only for exact forbidden field names and allows registry keys', () => {
    const { exportYaml, prepareImport } = requireApi();
    for (const key of [
      'raw.html',
      'raw/html',
      'raw:html',
      'hostCode',
      'host-code',
      'host.code',
      'hostCodes',
      'host-codes',
      'host.codes',
    ]) {
      expect(() => exportYaml(minimalProfile({ [key]: 'unsafe' }))).toThrow(
        expect.objectContaining({ code: 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN' }),
      );
      expect(failureCodes(prepareImport(
        encoder.encode(JSON.stringify(minimalProfile({ [key]: 'unsafe' }))),
      ))).toContain('DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');
    }

    const allowed = minimalProfile({
      componentKey: 'registered-component',
      hostCodeKey: 'registered-host-code',
    });
    expect(prepareImport(exportYaml(allowed)).ok).toBe(true);
  });

  it('treats direct registry keys as identifiers and still scans every registry payload', () => {
    const { exportYaml, prepareImport } = requireApi();
    const forbiddenNamedIdentifiers = {
      ...profile(),
      activeThemeId: 'light',
      themes: { component: { parentId: 'light', styles: { node: { color: '#ffffff' } } } },
      tokens: { rawHtml: '#ffffff' },
      shapes: {
        script: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 240, height: 100 },
        },
      },
    };

    const imported = prepareImport(exportYaml(forbiddenNamedIdentifiers));
    expect(imported.ok).toBe(true);
    expect(imported.preview?.profile).toEqual(forbiddenNamedIdentifiers);

    const unsafePayload = {
      ...forbiddenNamedIdentifiers,
      themes: {
        component: {
          parentId: 'light',
          styles: { node: { color: '#ffffff' } },
          variants: [{ rawHtml: '<p>unsafe</p>' }],
        },
      },
    };
    expect(() => exportYaml(unsafePayload)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN',
    }));
    expect(failureCodes(prepareImport(encoder.encode(JSON.stringify(unsafePayload)))))
      .toContain('DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');
  });

  it('rejects forbidden fields nested inside sequence objects on both boundaries', () => {
    const { exportYaml, prepareImport } = requireApi();
    const unsafeProfile = minimalProfile({
      values: [{ nested: [{ hostCodes: ['unsafe'] }] }],
    });

    expect(() => exportYaml(unsafeProfile)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN',
    }));
    expect(failureCodes(prepareImport(encoder.encode(JSON.stringify(unsafeProfile)))))
      .toContain('DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');
  });

  it('admits exactly representable integers across both safe boundaries without rounded previews', () => {
    const { prepareImport } = requireApi();
    for (const exactInteger of [
      '-9007199254740994',
      '-9007199254740992',
      String(Number.MIN_SAFE_INTEGER),
      String(Number.MAX_SAFE_INTEGER),
      '9007199254740992',
      '9007199254740994',
    ]) {
      const source = JSON.stringify(minimalProfile({ value: 'INTEGER' }))
        .replace('"INTEGER"', exactInteger);
      const result = prepareImport(encoder.encode(source));
      expect(result.ok).toBe(true);
      expect((result.preview?.profile.canvas as Row).value).toBe(Number(exactInteger));
    }

    for (const inexactInteger of ['-9007199254740993', '9007199254740993']) {
      const source = JSON.stringify(minimalProfile({ value: 'INTEGER' }))
        .replace('"INTEGER"', inexactInteger);
      const result = prepareImport(encoder.encode(source));
      expect(result.ok).toBe(false);
      expect(result.preview).toBeUndefined();
      expect(failureCodes(result)).toContain('DESIGNER_PROFILE_NON_JSON_VALUE');
    }
  });

  it('preserves every nonempty v0 field through migration', () => {
    const { prepareImport } = requireApi();
    const source = {
      schemaVersion: 0,
      id: 'legacy',
      name: 'Legacy profile',
      activeThemeId: 'light',
      themes: { base: { parentId: 'light', styles: { node: { backgroundColor: '#ffffff' } } } },
      tokens: { color: '#fff' },
      shapes: {
        rectangle: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 240, height: 100 },
        },
        default: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 240, height: 100 },
        },
        unknown: {
          geometry: 'rectangle',
          sizing: { mode: 'fixed', width: 240, height: 100 },
        },
      },
      nodeRules: [{
        id: 'node-rule',
        enabled: true,
        priority: 0,
        matcher: { type: 'TASK' },
        result: { shapeId: 'rectangle' },
      }],
      connectivityRules: [{
        id: 'connection-rule',
        enabled: true,
        priority: 0,
        selector: { sourceShapeId: 'rectangle' },
        appearance: {
          color: '#2563eb',
          edge: { path: 'orthogonal', stroke: 'solid' },
          marker: { form: 'closed-triangle', placement: 'end' },
          sourceHandle: { form: 'circle' },
          targetHandle: { form: 'circle' },
        },
      }],
      canvas: { gridSize: 8 },
      sampleWorkflows: [{ id: 'sample' }],
    };

    const result = prepareImport(encoder.encode(JSON.stringify(source)));

    expect(result.ok).toBe(true);
    expect(result.preview?.profile).toEqual({
      schemaVersion: 1,
      metadata: { id: 'legacy', name: 'Legacy profile' },
      activeThemeId: source.activeThemeId,
      themes: source.themes,
      tokens: source.tokens,
      shapes: source.shapes,
      nodeRules: source.nodeRules,
      connectivityRules: source.connectivityRules,
      canvas: source.canvas,
      sampleWorkflows: source.sampleWorkflows,
    });
  });

  it('caps aggregate parser and tree diagnostics at exactly 4,096', () => {
    const { prepareImport, limits } = requireApi();
    const taggedFields = Array.from(
      { length: limits.maxDiagnostics + 64 },
      (_, index) => `  field${index}: !host value`,
    ).join('\n');
    const source = encoder.encode(`schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
${taggedFields}
sampleWorkflows: []
`);
    const result = prepareImport(source);

    expect(result.ok).toBe(false);
    expect(result.diagnostics).toHaveLength(limits.maxDiagnostics);
    expect(result.diagnostics).toEqual(prepareImport(source).diagnostics);
  });

  it('orders parser diagnostics by exact numeric source offset', () => {
    const { prepareImport } = requireApi();
    const source = `a: 1
a: 2
padding: ${'x'.repeat(100)}
b: 1
b: 2
`;
    const malformed = encoder.encode(source);

    const first = prepareImport(malformed);
    const second = prepareImport(malformed);
    const duplicateKeyDiagnostics = first.diagnostics.filter(diagnostic =>
      diagnostic.code === 'DESIGNER_PROFILE_YAML_MALFORMED'
      && diagnostic.safeDetails?.parserCode === 'DUPLICATE_KEY');

    expect(first.ok).toBe(false);
    expect(duplicateKeyDiagnostics.map(diagnostic => [
      diagnostic.safeDetails?.parserCode,
      diagnostic.safeDetails?.startOffset,
    ])).toEqual([
      ['DUPLICATE_KEY', source.indexOf('a: 2')],
      ['DUPLICATE_KEY', source.indexOf('b: 2')],
    ]);
    expect(first.diagnostics).toEqual(second.diagnostics);
  });

  it('bounds deeply composed YAML diagnostic source paths to 4,096 characters', () => {
    const { prepareImport } = requireApi();
    const canvas: Record<string, unknown> = {};
    let cursor = canvas;
    for (let index = 0; index < 16; index += 1) {
      const child: Record<string, unknown> = {};
      cursor[`${String(index).padStart(2, '0')}-${'a'.repeat(300)}`] = child;
      cursor = child;
    }
    cursor['raw.html'] = '<p>unsafe</p>';

    const result = prepareImport(encoder.encode(JSON.stringify(minimalProfile(canvas))));
    const portable = result.diagnostics.find(diagnostic =>
      diagnostic.code === 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');

    expect(result.ok).toBe(false);
    expect(portable?.sourcePath?.[0]).toHaveLength(4_096);
  });

  it('rejects streams containing anything other than exactly one YAML document', () => {
    const { exportYaml, prepareImport } = requireApi();
    const canonical = decoder.decode(exportYaml(profile()));
    const result = prepareImport(encoder.encode(`${canonical}---\n${canonical}`));

    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_PROFILE_YAML_MALFORMED',
        safeDetails: expect.objectContaining({
          documentCount: 2,
          parserCode: 'MULTIPLE_DOCS',
        }),
      }),
    ]);
  });

  it('rejects extreme nesting with the stable depth code before YAML composition', () => {
    const { prepareImport } = requireApi();
    const nesting = 10_000;
    const source = encoder.encode(
      `schemaVersion: 1\ncanvas: ${'['.repeat(nesting)}null${']'.repeat(nesting)}\n`,
    );

    expect(prepareImport(source)).toMatchObject({
      ok: false,
      diagnostics: [
        expect.objectContaining({ code: 'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED' }),
      ],
    });
  });

  it('rejects an over-budget collection before composing its malformed tail', () => {
    const { prepareImport, limits } = requireApi();
    const nullEntries = Array.from(
      { length: limits.maxItems + 100 },
      () => '    -',
    ).join('\n');
    const source = encoder.encode(`schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
  values:
${nullEntries}
sampleWorkflows: [unterminated
`);

    const result = prepareImport(source);
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED' }),
    ]);
  });

  it('maps export and import schema failures to stable public codes, paths, and frozen results', () => {
    const { exportYaml, prepareImport } = requireApi();
    const missingMetadata = { ...profile() };
    delete (missingMetadata as Record<string, unknown>).metadata;
    expect(() => exportYaml(missingMetadata)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_MISSING_FIELD',
      path: '$["metadata"]',
    }));

    const missingShapes = { ...profile() };
    delete (missingShapes as Record<string, unknown>).shapes;
    const result = prepareImport(encoder.encode(JSON.stringify(missingShapes)));
    expect(result).toMatchObject({
      ok: false,
      diagnostics: [
        expect.objectContaining({
          code: 'DESIGNER_PROFILE_MISSING_FIELD',
          sourcePath: ['$["shapes"]'],
        }),
      ],
    });
    expect(result.preview).toBeUndefined();
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.diagnostics)).toBe(true);
    expect(Object.isFrozen(result.diagnostics[0])).toBe(true);
  });

  it('rejects empty and whitespace-only streams as zero-document imports', () => {
    const { prepareImport } = requireApi();
    for (const source of [new Uint8Array(), encoder.encode(' \n  \n')]) {
      const result = prepareImport(source);
      expect(result).toMatchObject({
        ok: false,
        diagnostics: [
          expect.objectContaining({
            code: 'DESIGNER_PROFILE_YAML_MALFORMED',
            safeDetails: expect.objectContaining({
              documentCount: 0,
              parserCode: 'DOCUMENT_COUNT_INVALID',
              startOffset: 0,
            }),
          }),
        ],
      });
    }
  });

  it('preserves numeric identity through canonical export and rejects inexact source numerals', () => {
    const { exportYaml, prepareImport } = requireApi();
    for (const value of [
      -0,
      0.1,
      -0.1,
      1.5,
      Number.MIN_VALUE,
      Number.MAX_VALUE,
      2 ** 53,
      -(2 ** 53),
      (2 ** 53) + 2,
      -((2 ** 53) + 2),
    ]) {
      const bytes = exportYaml(minimalProfile({ value }));
      const result = prepareImport(bytes);
      expect(result.ok).toBe(true);
      const imported = (result.preview?.profile.canvas as Row).value;
      expect(Object.is(imported, value)).toBe(true);
      expect([...exportYaml(result.preview?.profile ?? {})]).toEqual([...bytes]);
    }

    for (const [sourceNumber, expected] of [
      ['1.25e+1', 12.5],
      ['125e-1', 12.5],
      ['-25e-1', -2.5],
    ] as const) {
      const source = JSON.stringify(minimalProfile({ value: 'NUMBER' }))
        .replace('"NUMBER"', sourceNumber);
      const result = prepareImport(encoder.encode(source));
      expect(result.ok).toBe(true);
      expect((result.preview?.profile.canvas as Row).value).toBe(expected);
    }

    for (const sourceNumber of [
      '9007199254740993.0',
      '-9007199254740993.0',
      '1e-324',
      '0.1',
    ]) {
      const source = JSON.stringify(minimalProfile({ value: 'NUMBER' }))
        .replace('"NUMBER"', sourceNumber);
      const result = prepareImport(encoder.encode(source));
      expect(result.ok).toBe(false);
      expect(result.preview).toBeUndefined();
      expect(failureCodes(result)).toContain('DESIGNER_PROFILE_NON_JSON_VALUE');
    }
  });

  it('rejects the first true block-map item overflow before composing a malformed tail', () => {
    const { prepareImport, limits } = requireApi();
    const fields = Array.from(
      { length: limits.maxItems - 5 },
      (_, index) => `  field${String(index).padStart(5, '0')}: null`,
    ).join('\n');
    const source = encoder.encode(`schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
${fields}
sampleWorkflows: [unterminated
`);

    expect(prepareImport(source)).toEqual(expect.objectContaining({
      ok: false,
      diagnostics: [
        expect.objectContaining({ code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED' }),
      ],
    }));
  });

  it('rejects over-limit plain, quoted, and block scalars before malformed tails', () => {
    const { prepareImport, limits } = requireApi();
    const oversizedText = 'x'.repeat(limits.maxStringLength + 1);
    const prefix = `schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
`;
    const suffix = 'sampleWorkflows: [unterminated\n';
    const oversizedScalars = [
      `${prefix}  value: ${oversizedText}\n${suffix}`,
      `${prefix}  value: ${JSON.stringify(oversizedText)}\n${suffix}`,
      `${prefix}  value: |-\n    ${oversizedText}\n${suffix}`,
    ];
    for (const scalar of oversizedScalars) {
      expect(prepareImport(encoder.encode(scalar)).diagnostics).toEqual([
        expect.objectContaining({ code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED' }),
      ]);
    }

    const compact = '\0'.repeat(3_000);
    const encoded = encoder.encode(JSON.stringify(minimalProfile({ value: compact })));
    expect(encoded.byteLength).toBeGreaterThan(limits.maxStringLength);
    expect((prepareImport(encoded).preview?.profile.canvas as Row).value).toBe(compact);
  });

  it('traverses deep-wide trees with bounded lazy paths and stable portable diagnostics', () => {
    const { prepareImport } = requireApi();
    const canvas: Record<string, unknown> = {};
    let cursor = canvas;
    for (let depth = 0; depth < 16; depth += 1) {
      const child: Record<string, unknown> = {};
      cursor[`depth-${String(depth).padStart(2, '0')}-${'p'.repeat(300)}`] = child;
      cursor = child;
    }
    cursor.entries = Object.fromEntries(Array.from(
      { length: 2_500 },
      (_, index) => [
        `entry-${String(index).padStart(4, '0')}-${'w'.repeat(180)}`,
        index === 2_499 ? { rawHtml: '<p>unsafe</p>' } : { safe: true },
      ],
    ));

    const first = prepareImport(encoder.encode(JSON.stringify(minimalProfile(canvas))));
    const second = prepareImport(encoder.encode(JSON.stringify(minimalProfile(canvas))));
    const portable = first.diagnostics.find(diagnostic =>
      diagnostic.code === 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN');
    expect(first.ok).toBe(false);
    expect(first.diagnostics).toEqual(second.diagnostics);
    expect(portable?.sourcePath?.[0]).toHaveLength(4_096);
    expect(portable?.sourcePath?.[0]).toMatch(/^\$\["canvas"\]\["depth-00-/u);
    expect(portable?.sourcePath?.[0]).not.toContain('rawHtml');
  });

  it('counts duplicate fixed scaffold keys toward streaming item admission', () => {
    const { prepareImport, limits } = requireApi();
    const rootDuplicates = Array.from(
      { length: limits.maxItems + 2 },
      () => 'schemaVersion: 1',
    ).join('\n');
    const metadataDuplicates = Array.from(
      { length: limits.maxItems + 2 },
      () => '  id: portable',
    ).join('\n');
    for (const source of [
      `${rootDuplicates}\ncanvas: [unterminated\n`,
      `schemaVersion: 1\nmetadata:\n${metadataDuplicates}\ncanvas: [unterminated\n`,
    ]) {
      expect(prepareImport(encoder.encode(source)).diagnostics).toEqual([
        expect.objectContaining({ code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED' }),
      ]);
    }
  });

  it('admits the exact v0 decoded-item limit and rejects its first overflow', () => {
    const { prepareImport, limits } = requireApi();
    const exactV0 = {
      schemaVersion: 0,
      id: 'legacy-limits',
      name: 'Legacy limits',
      activeThemeId: 'light',
      themes: {},
      tokens: {},
      shapes: {},
      nodeRules: [],
      connectivityRules: [],
      canvas: {
        values: Array.from({ length: limits.maxItems - 8 }, () => null),
      },
      sampleWorkflows: [],
    };
    expect(prepareImport(encoder.encode(JSON.stringify(exactV0))).ok).toBe(true);

    const overV0 = {
      ...exactV0,
      canvas: {
        values: Array.from({ length: limits.maxItems - 7 }, () => null),
      },
    };
    expect(failureCodes(prepareImport(encoder.encode(JSON.stringify(overV0)))))
      .toContain('DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED');
  });

  it('reports nested duplicate mapping keys at the second key source offset', () => {
    const { prepareImport } = requireApi();
    const source = `schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
  nested:
    value: 1
    value: 2
sampleWorkflows: []
`;
    const result = prepareImport(encoder.encode(source));
    const duplicates = result.diagnostics.filter(diagnostic =>
      diagnostic.safeDetails?.parserCode === 'DUPLICATE_KEY');
    expect(duplicates).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_PROFILE_YAML_MALFORMED',
        safeDetails: expect.objectContaining({
          parserSeverity: 'error',
          startOffset: source.lastIndexOf('    value: 2') + 4,
        }),
      }),
    ]);
  });

  it('preserves the earliest export validation error without rescanning huge invalid keys', () => {
    const { exportYaml, limits } = requireApi();
    const invalid = {
      schemaVersion: 999,
      rawHtml: '<p>must not replace the version error</p>',
      ['x'.repeat(limits.maxStringLength + 1)]: null,
    };
    expect(() => exportYaml(invalid)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
      path: '$["schemaVersion"]',
    }));
  });

  it('selects the source-ordered capped prefix across parser warnings and errors', () => {
    const { prepareImport, limits } = requireApi();
    const invalidValues = Array.from(
      { length: limits.maxDiagnostics + 64 },
      () => '    - "\\q"',
    ).join('\n');
    const source = `%FOO bar
---
schemaVersion: 1
metadata: { id: portable, name: Portable profile }
activeThemeId: light
themes: {}
tokens: {}
shapes: {}
nodeRules: []
connectivityRules: []
canvas:
  values:
${invalidValues}
sampleWorkflows: []
`;
    const result = prepareImport(encoder.encode(source));
    const offsets = result.diagnostics.map(diagnostic =>
      diagnostic.safeDetails?.startOffset as number);
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toHaveLength(limits.maxDiagnostics);
    expect(result.diagnostics[0]?.safeDetails).toMatchObject({
      parserSeverity: 'warning',
      startOffset: 0,
    });
    expect(offsets).toEqual([...offsets].sort((left, right) => left - right));
  });

  it('exports exactly 2 MiB successfully and rejects the one-byte overflow', () => {
    const { exportYaml, limits } = requireApi();
    const canvas = Object.fromEntries([
      ...Array.from(
        { length: 127 },
        (_, index) => [`field${String(index).padStart(3, '0')}`, 'x'.repeat(16_384)],
      ),
      ['zzPadding', ''],
    ]);
    const oneByte = exportYaml(minimalProfile({
      ...canvas,
      zzPadding: 'x',
    }));
    const paddingLength = 1 + limits.maxYamlBytes - oneByte.byteLength;
    expect(paddingLength).toBeGreaterThan(0);
    expect(paddingLength).toBeLessThan(16_384);

    const exactProfile = minimalProfile({
      ...canvas,
      zzPadding: 'x'.repeat(paddingLength),
    });
    expect(exportYaml(exactProfile)).toHaveLength(limits.maxYamlBytes);
    expect(() => exportYaml(minimalProfile({
      ...canvas,
      zzPadding: 'x'.repeat(paddingLength + 1),
    }))).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
    }));
  });
});
