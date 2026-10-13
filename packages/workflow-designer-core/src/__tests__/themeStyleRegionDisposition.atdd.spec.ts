import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type MutableRow = Record<string, unknown>;
type ContractResult = Readonly<{
  ok: boolean;
  issues: readonly Readonly<{ code: string; region?: string; property?: string; adapter?: string }>[];
}>;
type ContractInput = Readonly<{ regionDispositions?: readonly unknown[] }>;
const api = publicApi as unknown as {
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS?: readonly MutableRow[];
  validateDesignerThemeStyleContract?: (input?: ContractInput) => ContractResult;
};

const removeField = (row: MutableRow, field: string): void => { Reflect.deleteProperty(row, field); };
const setField = (value: unknown) => (row: MutableRow, field: string): void => { row[field] = value; };

const restrictedProperties = {
  canvasGrid: ['color', 'borderWidth', 'opacity'],
  selection: ['borderColor', 'borderStyle', 'borderWidth', 'opacity'],
  focus: ['borderColor', 'borderStyle', 'borderWidth', 'opacity'],
  connectionMarker: ['color', 'strokeColor', 'strokeWidth', 'opacity'],
} as const;

// Public library boundary, not an HTTP provider. New names/codes follow the Story 1.11 API handoff.
// Fresh clones below preserve product-owned data; expected sets encode requirements, not a table copy.
describe('Story 1.11 AC1: total exclusive theme style region disposition', () => {
  it('[P1] partitions every published region into the four approved non-projecting regions and projecting remainder', () => {
    const rows = publicApi.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS;
    const nonProjecting = ['minimap', 'controls', 'diagnosticWarning', 'diagnosticConflict'];
    expect(rows.map(row => row.region).sort()).toEqual([...publicApi.DESIGNER_THEME_STYLE_REGIONS].sort());
    expect(rows.filter(row => row.disposition === 'non-projecting').map(row => row.region).sort())
      .toEqual(nonProjecting.sort());
    expect(rows.filter(row => row.disposition === 'projecting').map(row => row.region).sort())
      .toEqual(publicApi.DESIGNER_THEME_STYLE_REGIONS.filter(region => !nonProjecting.includes(region)).sort());
  });

  it('[P1] resists nested metadata mutations without changing validation or projection', () => {
    const rows = publicApi.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS;
    const before = structuredClone(rows);
    const grid = rows.find(row => row.region === 'canvasGrid')!;
    const minimap = rows.find(row => row.region === 'minimap')!;
    expect(grid.disposition).toBe('projecting');
    expect(minimap.disposition).toBe('non-projecting');
    if (grid.disposition !== 'projecting' || minimap.disposition !== 'non-projecting') {
      throw new Error('Approved region partition is required for mutation attempts');
    }
    const theme = {
      ...publicApi.resolveBuiltInDesignerTheme('light'),
      styles: { node: { color: '#123456' as publicApi.DesignerThemePaint, shadowBlur: 3 } },
    };
    const projected = publicApi.projectDesignerThemeStyleRegion(theme, 'node');
    expect(projected).toEqual({ color: '#123456', boxShadow: '0px 0px 3px currentColor' });
    expect(Reflect.set(rows, '0', minimap)).toBe(false);
    expect(Reflect.set(grid, 'region', 'node')).toBe(false);
    expect(Reflect.set(grid.targets, 'vue', 'wrong target')).toBe(false);
    expect(Reflect.set(grid.properties as readonly string[], '0', 'fontSize')).toBe(false);
    expect(Reflect.set(minimap, 'reason', '')).toBe(false);
    expect(Reflect.set(publicApi.STYLE_PROPERTY_TO_CSS, 'color', 'backgroundColor')).toBe(false);
    expect(Reflect.set(publicApi.STYLE_PROPERTY_COMPOSITIONS.shadowBlur, 'helper', 'missingHelper')).toBe(false);
    expect(Reflect.deleteProperty(publicApi.STYLE_PROPERTY_COMPOSITIONS, 'shadowBlur')).toBe(false);
    expect(rows).toEqual(before);
    expect(publicApi.validateDesignerThemeStyleContract()).toEqual({ ok: true, issues: [] });
    expect(publicApi.projectDesignerThemeStyleRegion(theme, 'node')).toEqual(projected);
  });

  it('[P1] collects combined invalid-input issues without altering caller metadata or authored styles', () => {
    const rows = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!) as MutableRow[];
    const selection = rows.find(row => row.region === 'selection')!;
    selection.properties = [...restrictedProperties.selection, 'backgroundColor'];
    const propertyToCss = { ...publicApi.STYLE_PROPERTY_TO_CSS };
    delete propertyToCss.strokeColor;
    const input = {
      regionDispositions: rows.filter(row => row.region !== 'minimap'),
      propertyToCss,
      styles: { selection: { backgroundColor: '#ef4444' } },
    };
    const before = structuredClone(input);
    const result = publicApi.validateDesignerThemeStyleContract(input);
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_MISSING', region: 'minimap' }),
      expect.objectContaining({ code: 'REGION_PROPERTIES_INVALID', region: 'selection' }),
      expect.objectContaining({ code: 'PROPERTY_UNCOVERED', property: 'strokeColor' }),
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'selection', property: 'backgroundColor' }),
    ]));
    expect(input).toEqual(before);
  });

  it('[P1] accepts the complete committed default contract', () => {
    expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
    expect(api.validateDesignerThemeStyleContract!()).toEqual({ ok: true, issues: [] });
  });

  it('[P1] accepts the complete cloned product contract explicitly supplied', () => {
    expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
    expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
    const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
    expect(api.validateDesignerThemeStyleContract!({ regionDispositions })).toEqual({ ok: true, issues: [] });
  });

  for (const region of ['canvas', 'minimap'] as const) {
    it(`[P1] reports deleted ${region} by name`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const rows = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
      const regionDispositions = rows.filter(row => row.region !== region);
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REGION_MISSING', region }),
      ]));
    });

    it(`[P1] reports duplicate ${region} even when its metadata agrees`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!) as MutableRow[];
      const row = regionDispositions.find(candidate => candidate.region === region);
      expect(row).toBeDefined();
      regionDispositions.push(structuredClone(row!));
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REGION_DUPLICATE', region }),
      ]));
    });
  }

  it('[P1] rejects an unknown region rather than silently accepting it', () => {
    expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
    expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
    const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!) as MutableRow[];
    const canvas = regionDispositions.find(row => row.region === 'canvas');
    expect(canvas).toBeDefined();
    regionDispositions.push({ ...structuredClone(canvas!), region: 'nodeUnknownDecoration' });
    const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_UNKNOWN', region: 'nodeUnknownDecoration' }),
    ]));
  });

  for (const [label, mutate] of [['missing', removeField], ['blank', setField('  ')], ['unknown', setField('deferred')], ['wrong type', setField(7)]] as const) {
    it(`[P1] rejects ${label} canvas disposition without throwing`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
      const row = regionDispositions.find(candidate => candidate.region === 'canvas');
      expect(row).toBeDefined();
      mutate(row!, 'disposition');
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REGION_DISPOSITION_INVALID', region: 'canvas' }),
      ]));
    });
  }

  for (const field of ['reason', 'revisitTrigger'] as const) {
    it(`[P1] rejects projecting canvas with non-projecting ${field} metadata`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
      const row = regionDispositions.find(candidate => candidate.region === 'canvas');
      expect(row).toBeDefined();
      row![field] = 'An absent canvas would require revisiting this disposition.';
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REGION_DISPOSITION_INVALID', region: 'canvas' }),
      ]));
    });
  }

  for (const region of ['minimap'] as const) {
    for (const field of ['targets', 'properties'] as const) {
      it(`[P1] rejects non-projecting ${region} with projecting ${field} metadata`, () => {
        expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
        expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
        const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
        const row = regionDispositions.find(candidate => candidate.region === region);
        const canvas = regionDispositions.find(candidate => candidate.region === 'canvas');
        expect(row).toBeDefined();
        expect(canvas).toBeDefined();
        row![field] = structuredClone(canvas![field]);
        const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
        expect(result.ok).toBe(false);
        expect(result.issues).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'REGION_DISPOSITION_INVALID', region }),
        ]));
      });
    }

    it(`[P1] rejects swapping ${region} and canvas roles despite preserving counts and valid metadata`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!) as MutableRow[];
      const nonprojectingIndex = regionDispositions.findIndex(row => row.region === region);
      const canvasIndex = regionDispositions.findIndex(row => row.region === 'canvas');
      expect(nonprojectingIndex).toBeGreaterThanOrEqual(0);
      expect(canvasIndex).toBeGreaterThanOrEqual(0);
      const nonprojecting = structuredClone(regionDispositions[nonprojectingIndex]!);
      const canvas = structuredClone(regionDispositions[canvasIndex]!);
      regionDispositions[nonprojectingIndex] = { ...canvas, region };
      regionDispositions[canvasIndex] = { ...nonprojecting, region: 'canvas' };
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REGION_DISPOSITION_INVALID', region }),
        expect.objectContaining({ code: 'REGION_DISPOSITION_INVALID', region: 'canvas' }),
      ]));
    });

    for (const [field, code] of [['reason', 'REGION_REASON_INVALID'], ['revisitTrigger', 'REGION_REVISIT_TRIGGER_INVALID']] as const) {
      for (const [label, mutate] of [['missing', removeField], ['empty', setField('')], ['whitespace only', setField(' \t\n')], ['wrong type', setField(42)]] as const) {
        it(`[P1] rejects ${label} ${field} for ${region}`, () => {
          expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
          expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
          const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
          const row = regionDispositions.find(candidate => candidate.region === region);
          expect(row).toBeDefined();
          mutate(row!, field);
          const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
          expect(result.ok).toBe(false);
          expect(result.issues).toEqual(expect.arrayContaining([
            expect.objectContaining({ code, region }),
          ]));
        });
      }
    }

    it(`[P1] accepts alternate nonblank reason and revisit text for ${region}`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
      const row = regionDispositions.find(candidate => candidate.region === region);
      expect(row).toBeDefined();
      row!.reason = 'No matching decoration or component is currently rendered by an adapter.';
      row!.revisitTrigger = 'Revisit when an adapter renders the corresponding component or diagnostic decoration.';
      expect(api.validateDesignerThemeStyleContract!({ regionDispositions })).toEqual({ ok: true, issues: [] });
    });
  }

  for (const adapter of ['vanilla', 'react', 'vue'] as const) {
    for (const [label, mutate] of [['missing', removeField], ['blank', setField(' \t\n')], ['wrong type', setField(42)]] as const) {
      it(`[P1] rejects ${label} canvas target for ${adapter}`, () => {
        expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
        expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
        const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
        const row = regionDispositions.find(candidate => candidate.region === 'canvas');
        expect(row).toBeDefined();
        const targets = row!.targets as Record<string, unknown>;
        expect(targets).toBeTypeOf('object');
        mutate(targets, adapter);
        const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
        expect(result.ok).toBe(false);
        expect(result.issues).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'REGION_TARGET_INVALID', region: 'canvas', adapter }),
        ]));
      });
    }
  }

  for (const [label, mutate] of [['missing', removeField], ['null', setField(null)], ['wrong type', setField('root')]] as const) {
    it(`[P1] rejects ${label} canvas target container for every adapter`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
      const row = regionDispositions.find(candidate => candidate.region === 'canvas');
      expect(row).toBeDefined();
      mutate(row!, 'targets');
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining(
        ['vanilla', 'react', 'vue'].map(adapter => expect.objectContaining({
          code: 'REGION_TARGET_INVALID', region: 'canvas', adapter,
        })),
      ));
    });
  }

  for (const [region, properties] of Object.entries(restrictedProperties)) {
    const invalidSets: readonly (readonly [string, unknown])[] = [
      ['broadened', [...properties, 'backgroundColor']],
      ['narrowed', properties.slice(1)],
    ];
    for (const [label, value] of invalidSets) {
      it(`[P1] rejects ${label} ${region} property metadata`, () => {
        expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
        expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
        const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
        const row = regionDispositions.find(candidate => candidate.region === region);
        expect(row).toBeDefined();
        row!.properties = structuredClone(value);
        const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
        expect(result.ok).toBe(false);
        expect(result.issues).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'REGION_PROPERTIES_INVALID', region }),
        ]));
      });
    }
  }

  it('[P1] accepts the exact canvasGrid set in a different order', () => {
    expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
    expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
    const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
    const row = regionDispositions.find(candidate => candidate.region === 'canvasGrid');
    expect(row).toBeDefined();
    row!.properties = [...restrictedProperties.canvasGrid].reverse();
    expect(api.validateDesignerThemeStyleContract!({ regionDispositions })).toEqual({ ok: true, issues: [] });
  });

  const invalidCanvasGridSets: readonly (readonly [string, unknown])[] = [
    ['unknown property', ['notAStyleProperty', 'borderWidth', 'opacity']],
    ['duplicate property', ['color', 'borderWidth', 'opacity', 'color']],
    ['unrestricted', 'all'],
    ['empty set', []],
  ];
  for (const [label, properties] of invalidCanvasGridSets) {
    it(`[P1] rejects ${label} canvasGrid property metadata`, () => {
      expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
      expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
      const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
      const row = regionDispositions.find(candidate => candidate.region === 'canvasGrid');
      expect(row).toBeDefined();
      row!.properties = structuredClone(properties);
      const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REGION_PROPERTIES_INVALID', region: 'canvasGrid' }),
      ]));
    });
  }

  it('[P1] rejects narrowing unrestricted node to a property subset', () => {
    expect(api.validateDesignerThemeStyleContract).toBeTypeOf('function');
    expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toBeInstanceOf(Array);
    const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!);
    const row = regionDispositions.find(candidate => candidate.region === 'node');
    expect(row).toBeDefined();
    row!.properties = ['color'];
    const result = api.validateDesignerThemeStyleContract!({ regionDispositions });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTIES_INVALID', region: 'node' }),
    ]));
  });
});
