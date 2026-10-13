import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type ContractInput = Readonly<{
  regionDispositions?: readonly unknown[];
  styleProperties?: readonly string[];
  propertyToCss?: Readonly<Record<string, unknown>>;
  composedProperties?: Readonly<Record<string, unknown>>;
  styles?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}>;
type ContractIssue = Readonly<{
  code: string;
  region?: string;
  property?: string;
  adapter?: string;
}>;
type ContractResult = Readonly<{ ok: boolean; issues: readonly ContractIssue[] }>;
type Api = Readonly<{
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS?: readonly unknown[];
  DESIGNER_THEME_STYLE_PROPERTIES?: readonly string[];
  STYLE_PROPERTY_TO_CSS?: Readonly<Record<string, unknown>>;
  STYLE_PROPERTY_COMPOSITIONS?: Readonly<Record<string, unknown>>;
  validateDesignerThemeStyleContract?: (input?: ContractInput) => ContractResult;
}>;

const api = publicApi as unknown as Api;

// Provider: the core public library entrypoint; no HTTP, UI, or Pact interaction.
// Story 1.11 owns coverage/restriction validation, not rendered CSS projection or warnings.
const completeAuthoredStyle = {
  backgroundColor: '#f8fafc',
  borderColor: '#334155',
  borderStyle: 'solid',
  borderWidth: 2,
  color: '#0f172a',
  fontFamily: 'Inter, sans-serif',
  fontSize: 14,
  fontStyle: 'italic',
  fontWeight: 'bold',
  lineHeight: 1.5,
  opacity: 0.8,
  shadowBlur: 6,
  shadowColor: '#0f172a33',
  shadowOffsetX: 2,
  shadowOffsetY: 3,
  strokeColor: '#64748b',
  strokeDashArray: '4 2',
  strokeLineCap: 'round',
  strokeLineJoin: 'round',
  strokeWidth: 2,
  textDecoration: 'underline',
  textTransform: 'uppercase',
} as const;

describe('Story 1.11 AC2: public theme-style property coverage and authored restrictions', () => {
  it('[P1] rejects replacing approved direct strokeColor coverage with a nonexistent composition', () => {
    const propertyToCss = { ...api.STYLE_PROPERTY_TO_CSS };
    delete propertyToCss.strokeColor;
    const result = api.validateDesignerThemeStyleContract!({
      propertyToCss,
      composedProperties: { ...api.STYLE_PROPERTY_COMPOSITIONS, strokeColor: { helper: 'missingHelper', target: 'stroke' } },
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_UNCOVERED', property: 'strokeColor' }),
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'strokeColor' }),
    ]));
  });

  it('[P1] rejects replacing approved shadowBlur composition with a bogus direct mapping', () => {
    const composedProperties = { ...api.STYLE_PROPERTY_COMPOSITIONS };
    delete composedProperties.shadowBlur;
    const result = api.validateDesignerThemeStyleContract!({
      composedProperties,
      propertyToCss: { ...api.STYLE_PROPERTY_TO_CSS, shadowBlur: 'bogusCss' },
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_UNCOVERED', property: 'shadowBlur' }),
      expect.objectContaining({ code: 'PROPERTY_MAPPING_INVALID', property: 'shadowBlur' }),
    ]));
  });

  it('[P1] rejects direct coverage overlapping the approved shadowBlur composition', () => {
    const result = api.validateDesignerThemeStyleContract!({
      propertyToCss: { ...api.STYLE_PROPERTY_TO_CSS, shadowBlur: 'boxShadow' },
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_MAPPING_INVALID', property: 'shadowBlur' }),
    ]));
  });

  it('[P1] accepts custom direct/composed property universes without validating surplus registry entries', () => {
    expect(api.validateDesignerThemeStyleContract!({
      styleProperties: ['outlineOffset', 'customEffect'],
      propertyToCss: { outlineOffset: 'outlineOffset', unusedEntry: null },
      composedProperties: { customEffect: { helper: 'projectCustomEffect', target: 'filter' }, unusedEntry: null },
    })).toEqual({ ok: true, issues: [] });
  });

  it('[P1] rejects an incorrect nonblank CSS target for strokeColor', () => {
    const result = api.validateDesignerThemeStyleContract!({
      propertyToCss: { ...api.STYLE_PROPERTY_TO_CSS, strokeColor: 'backgroundColor' },
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_MAPPING_INVALID', property: 'strokeColor' }),
    ]));
  });

  it('[P1] rejects broadened selection metadata without allowing its unsupported authored background', () => {
    const regionDispositions = structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!) as Record<string, unknown>[];
    regionDispositions.find(row => row.region === 'selection')!.properties =
      ['borderColor', 'borderStyle', 'borderWidth', 'opacity', 'backgroundColor'];
    const result = api.validateDesignerThemeStyleContract!({
      regionDispositions,
      styles: { selection: { backgroundColor: '#ef4444' } },
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTIES_INVALID', region: 'selection' }),
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'selection', property: 'backgroundColor' }),
    ]));
  });

  it('[P1] accepts complete supplied coverage for all 22 declared properties on an unrestricted node', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.DESIGNER_THEME_STYLE_PROPERTIES).toEqual(expect.any(Array));
    expect(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS).toEqual(expect.any(Array));
    expect(api.STYLE_PROPERTY_TO_CSS).toEqual(expect.any(Object));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const styleProperties = structuredClone(api.DESIGNER_THEME_STYLE_PROPERTIES!);
    const authoredStyle = structuredClone(completeAuthoredStyle);
  
    const result = api.validateDesignerThemeStyleContract!({
      regionDispositions: structuredClone(api.DESIGNER_THEME_STYLE_REGION_DISPOSITIONS!),
      styleProperties,
      propertyToCss: structuredClone(api.STYLE_PROPERTY_TO_CSS!),
      composedProperties: structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!),
      styles: { node: authoredStyle },
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('[P1] names a formerly covered direct property when its CSS mapping is removed', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_TO_CSS).toEqual(expect.any(Object));
    const propertyToCss = structuredClone(api.STYLE_PROPERTY_TO_CSS!) as Record<string, unknown>;
    expect(propertyToCss.strokeColor).toBe('stroke');
    delete propertyToCss.strokeColor;
  
    const result = api.validateDesignerThemeStyleContract!({ propertyToCss });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_UNCOVERED', property: 'strokeColor' }),
    ]));
  });

  it('[P1] names a newly declared property absent from both coverage mechanisms', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.DESIGNER_THEME_STYLE_PROPERTIES).toEqual(expect.any(Array));
    const styleProperties = structuredClone(api.DESIGNER_THEME_STYLE_PROPERTIES!) as string[];
    styleProperties.push('outlineOffset');
  
    const result = api.validateDesignerThemeStyleContract!({ styleProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_UNCOVERED', property: 'outlineOffset' }),
    ]));
  });

  it('[P1] reports a named mapping error for a whitespace-only string', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_TO_CSS).toEqual(expect.any(Object));
    const propertyToCss = structuredClone(api.STYLE_PROPERTY_TO_CSS!) as Record<string, unknown>;
    propertyToCss.strokeColor = ' \t\n ';
  
    const result = api.validateDesignerThemeStyleContract!({ propertyToCss });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_MAPPING_INVALID', property: 'strokeColor' }),
    ]));
  });

  it('[P1] reports a named mapping error for a numeric target', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_TO_CSS).toEqual(expect.any(Object));
    const propertyToCss = structuredClone(api.STYLE_PROPERTY_TO_CSS!) as Record<string, unknown>;
    propertyToCss.strokeColor = 42;
  
    const result = api.validateDesignerThemeStyleContract!({ propertyToCss });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_MAPPING_INVALID', property: 'strokeColor' }),
    ]));
  });

  it('[P1] counts all four shadow properties as covered by projectShadow into boxShadow without direct mappings', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!);
    expect(composedProperties.shadowBlur).toMatchObject({ helper: 'projectShadow', target: 'boxShadow' });
    expect(composedProperties.shadowColor).toMatchObject({ helper: 'projectShadow', target: 'boxShadow' });
    expect(composedProperties.shadowOffsetX).toMatchObject({ helper: 'projectShadow', target: 'boxShadow' });
    expect(composedProperties.shadowOffsetY).toMatchObject({ helper: 'projectShadow', target: 'boxShadow' });
  
    const result = api.validateDesignerThemeStyleContract!({
      styleProperties: ['shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY'],
      propertyToCss: {},
      composedProperties,
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('[P1] names shadowBlur as uncovered when its composed entry is removed', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    expect(composedProperties.shadowBlur).toMatchObject({ helper: 'projectShadow', target: 'boxShadow' });
    delete composedProperties.shadowBlur;
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_UNCOVERED', property: 'shadowBlur' }),
    ]));
  });

  it('[P1] reports a named composition error for shadowBlur with missing helper', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    composedProperties.shadowBlur = { target: 'boxShadow' };
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'shadowBlur' }),
    ]));
  });

  it('[P1] reports a named composition error for shadowColor with blank helper', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    composedProperties.shadowColor = { helper: ' \t ', target: 'boxShadow' };
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'shadowColor' }),
    ]));
  });

  it('[P1] reports a named composition error for shadowOffsetY with wrong named helper', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    composedProperties.shadowOffsetY = { helper: 'projectOutline', target: 'boxShadow' };
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'shadowOffsetY' }),
    ]));
  });

  it('[P1] reports a named composition error for shadowBlur with missing target', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    composedProperties.shadowBlur = { helper: 'projectShadow' };
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'shadowBlur' }),
    ]));
  });

  it('[P1] reports a named composition error for shadowOffsetY with wrong composition target', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    composedProperties.shadowOffsetY = { helper: 'projectShadow', target: 'filter' };
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'shadowOffsetY' }),
    ]));
  });

  it('[P1] reports a named composition error for shadowBlur with null metadata', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    expect(api.STYLE_PROPERTY_COMPOSITIONS).toEqual(expect.any(Object));
    const composedProperties = structuredClone(api.STYLE_PROPERTY_COMPOSITIONS!) as Record<string, unknown>;
    composedProperties.shadowBlur = null;
  
    const result = api.validateDesignerThemeStyleContract!({ composedProperties });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'PROPERTY_COMPOSITION_INVALID', property: 'shadowBlur' }),
    ]));
  });

  it('[P1] names authored canvasGrid.fontSize as not honored by its restricted region', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { canvasGrid: { fontSize: 18 } },
    });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'canvasGrid', property: 'fontSize' }),
    ]));
  });

  it('[P1] names authored selection.backgroundColor as not honored by its restricted region', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { selection: { backgroundColor: '#ef4444' } },
    });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'selection', property: 'backgroundColor' }),
    ]));
  });

  it('[P1] names authored focus.backgroundColor as not honored by its restricted region', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { focus: { backgroundColor: '#f59e0b' } },
    });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'focus', property: 'backgroundColor' }),
    ]));
  });

  it('[P1] names authored connectionMarker.borderColor as not honored by its restricted region', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { connectionMarker: { borderColor: '#2563eb' } },
    });
  
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'connectionMarker', property: 'borderColor' }),
    ]));
  });

  it('[P1] accepts concrete values for every honored canvasGrid property without flagging absent others', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { canvasGrid: { color: '#64748b', borderWidth: 1.5, opacity: 0.6 } },
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('[P1] accepts concrete values for every honored selection property without flagging absent others', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { selection: { borderColor: '#2563eb', borderStyle: 'solid', borderWidth: 2, opacity: 0.9 } },
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('[P1] accepts concrete values for every honored focus property without flagging absent others', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { focus: { borderColor: '#1d4ed8', borderStyle: 'double', borderWidth: 3, opacity: 0.8 } },
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('[P1] accepts concrete values for every honored connectionMarker property without flagging absent others', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { connectionMarker: { color: '#334155', strokeColor: '#64748b', strokeWidth: 2, opacity: 0.7 } },
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('[P1] reports multiple rejected authored properties distinctly including the same property on two regions', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: {
        selection: { backgroundColor: '#ef4444', shadowBlur: 4, borderColor: '#2563eb' },
        focus: { backgroundColor: '#f59e0b', borderWidth: 2 },
        canvasGrid: { fontSize: 18, color: '#64748b' },
        connectionMarker: { borderColor: '#2563eb', strokeWidth: 2 },
      },
    });
  
    expect(result.ok).toBe(false);
    const restrictionIssues = result.issues.filter(issue => issue.code === 'REGION_PROPERTY_NOT_HONORED');
    expect(restrictionIssues).toHaveLength(5);
    expect(restrictionIssues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'selection', property: 'backgroundColor' }),
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'selection', property: 'shadowBlur' }),
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'focus', property: 'backgroundColor' }),
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'canvasGrid', property: 'fontSize' }),
      expect.objectContaining({ code: 'REGION_PROPERTY_NOT_HONORED', region: 'connectionMarker', property: 'borderColor' }),
    ]));
  });

  it('[P1] does not report non-authored properties on empty restricted region styles', () => {
    expect(api.validateDesignerThemeStyleContract).toEqual(expect.any(Function));
    const result = api.validateDesignerThemeStyleContract!({
      styles: { canvasGrid: {}, selection: {}, focus: {}, connectionMarker: {} },
    });
  
    expect(result).toEqual({ ok: true, issues: [] });
  });
});
