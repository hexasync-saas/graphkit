import {
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  type DesignerThemeStyleAdapter,
  type DesignerThemeStyleRegionDisposition,
  type DesignerThemeStyleProperty,
  type DesignerThemeStyleRegion,
} from '@beehexa/workflow-designer-profile';

import { STYLE_PROPERTY_COMPOSITIONS, STYLE_PROPERTY_TO_CSS } from './themeStyleProjection.js';
import type { ContentSlot } from './rendererScene.js';

/** Explicit product mapping; the singular nodeBadge region styles the plural badges slot. */
export const DESIGNER_THEME_NODE_CONTENT_REGIONS = Object.freeze({
  'leading-icon': 'nodeLeadingIcon',
  eyebrow: 'nodeEyebrow',
  title: 'nodeTitle',
  body: 'nodeBody',
  'trailing-icon': 'nodeTrailingIcon',
  badges: 'nodeBadge',
} as const satisfies Record<Exclude<ContentSlot, 'full-content' | 'footer'>, DesignerThemeStyleRegion>);

/**
 * Footer is existing content, but has no published region: a vocabulary gap, not a failed
 * projection. A future region requires all of these coordinated product changes.
 */
export const DESIGNER_THEME_FOOTER_VOCABULARY_GAP = Object.freeze({
  slot: 'footer',
  reason: 'The published twenty-one-region vocabulary has no footer style region.',
  requiredChanges: Object.freeze([
    'Published region vocabulary and disposition contract',
    'Schema and profile validation',
    'Explicit slot mapping and shared adapter projectors',
    'Product documentation',
    'Rendered parity evidence across vanilla, React and Vue',
  ]),
});

export type DesignerThemeStyleContractIssueCode =
  | 'REGION_MISSING'
  | 'REGION_UNKNOWN'
  | 'REGION_DUPLICATE'
  | 'REGION_DISPOSITION_INVALID'
  | 'REGION_TARGET_INVALID'
  | 'REGION_REASON_INVALID'
  | 'REGION_REVISIT_TRIGGER_INVALID'
  | 'REGION_PROPERTIES_INVALID'
  | 'PROPERTY_UNCOVERED'
  | 'PROPERTY_MAPPING_INVALID'
  | 'PROPERTY_COMPOSITION_INVALID'
  | 'REGION_PROPERTY_NOT_HONORED';

export type DesignerThemeStyleContractIssue = Readonly<{
  code: DesignerThemeStyleContractIssueCode;
  region?: string;
  property?: string;
  adapter?: DesignerThemeStyleAdapter;
}>;

export type DesignerThemeStyleContractInput = Readonly<{
  regionDispositions?: readonly unknown[];
  styleProperties?: readonly string[];
  propertyToCss?: Readonly<Record<string, unknown>>;
  composedProperties?: Readonly<Record<string, unknown>>;
  styles?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}>;

export type DesignerThemeStyleContractResult = Readonly<{
  ok: boolean;
  issues: readonly DesignerThemeStyleContractIssue[];
}>;

const adapters: readonly DesignerThemeStyleAdapter[] = ['vanilla', 'react', 'vue'];
const approvedRows: Readonly<Partial<Record<DesignerThemeStyleRegion, DesignerThemeStyleRegionDisposition>>> =
  Object.fromEntries(DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.map(row => [row.region, row]));
const isNonblank = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const hasOwn = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);

/**
 * Pure metadata and restricted authored-property check; never emits warnings or invokes a renderer.
 * Omitted options use the committed contract. Injected metadata is checked without being mutated.
 */
export const validateDesignerThemeStyleContract = (
  input: DesignerThemeStyleContractInput = {},
): DesignerThemeStyleContractResult => {
  const issues: DesignerThemeStyleContractIssue[] = [];
  const seen = new Set<string>();
  for (const value of input.regionDispositions ?? DESIGNER_THEME_STYLE_REGION_DISPOSITIONS) {
    const row: Readonly<Record<string, unknown>> =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as Readonly<Record<string, unknown>> : {};
    const region = typeof row.region === 'string' ? row.region : undefined;
    if (region === undefined || !DESIGNER_THEME_STYLE_REGIONS.includes(region as DesignerThemeStyleRegion)) {
      issues.push({ code: 'REGION_UNKNOWN', ...(region === undefined ? {} : { region }) });
      continue;
    }
    if (seen.has(region)) issues.push({ code: 'REGION_DUPLICATE', region });
    seen.add(region);
    const approved = approvedRows[region as DesignerThemeStyleRegion];
    if (row.disposition !== approved?.disposition) {
      issues.push({ code: 'REGION_DISPOSITION_INVALID', region });
    }
    if (row.disposition === 'projecting') {
      if (hasOwn(row, 'reason') || hasOwn(row, 'revisitTrigger')) {
        issues.push({ code: 'REGION_DISPOSITION_INVALID', region });
      }
      const targets: Readonly<Record<string, unknown>> =
        typeof row.targets === 'object' && row.targets !== null && !Array.isArray(row.targets)
          ? row.targets as Readonly<Record<string, unknown>> : {};
      for (const adapter of adapters) {
        if (!hasOwn(targets, adapter) || !isNonblank(targets[adapter])) {
          issues.push({ code: 'REGION_TARGET_INVALID', region, adapter });
        }
      }
      if (approved?.disposition === 'projecting') {
        const expected = approved.properties;
        const properties = row.properties;
        const valid = expected === 'all'
          ? properties === 'all'
          : Array.isArray(properties)
            && properties.length === expected.length
            && new Set(properties).size === properties.length
            && expected.every(property => properties.includes(property));
        if (!valid) issues.push({ code: 'REGION_PROPERTIES_INVALID', region });
      }
    } else if (row.disposition === 'non-projecting') {
      if (hasOwn(row, 'targets') || hasOwn(row, 'properties')) {
        issues.push({ code: 'REGION_DISPOSITION_INVALID', region });
      }
      if (!isNonblank(row.reason)) issues.push({ code: 'REGION_REASON_INVALID', region });
      if (!isNonblank(row.revisitTrigger)) issues.push({ code: 'REGION_REVISIT_TRIGGER_INVALID', region });
    }
  }
  for (const region of DESIGNER_THEME_STYLE_REGIONS) {
    if (!seen.has(region)) issues.push({ code: 'REGION_MISSING', region });
  }

  const propertyToCss = input.propertyToCss ?? STYLE_PROPERTY_TO_CSS;
  const composedProperties: Readonly<Record<string, unknown>> = input.composedProperties ?? STYLE_PROPERTY_COMPOSITIONS;
  for (const property of input.styleProperties ?? DESIGNER_THEME_STYLE_PROPERTIES) {
    const mapped = hasOwn(propertyToCss, property);
    const composed = hasOwn(composedProperties, property);
    const approvedDirect = hasOwn(STYLE_PROPERTY_TO_CSS, property);
    const approvedComposition = hasOwn(STYLE_PROPERTY_COMPOSITIONS, property);
    if ((!mapped && !composed) || (approvedDirect && !mapped) || (approvedComposition && !composed)) {
      issues.push({ code: 'PROPERTY_UNCOVERED', property });
    }
    if (mapped && (approvedComposition || !isNonblank(propertyToCss[property])
      || (approvedDirect && propertyToCss[property] !== STYLE_PROPERTY_TO_CSS[property]))) {
      issues.push({ code: 'PROPERTY_MAPPING_INVALID', property });
    }
    if (composed) {
      const value = composedProperties[property];
      const composition = typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as Readonly<{ helper?: unknown; target?: unknown }> : undefined;
      const expected = (STYLE_PROPERTY_COMPOSITIONS as Readonly<Record<string, { helper: string; target: string }>>)[property];
      if (approvedDirect || composition === undefined || !isNonblank(composition.helper) || !isNonblank(composition.target)
        || (expected !== undefined && (composition.helper !== expected.helper || composition.target !== expected.target))) {
        issues.push({ code: 'PROPERTY_COMPOSITION_INVALID', property });
      }
    }
  }

  // Invalid supplied metadata cannot broaden the approved authored-property contract.
  for (const row of DESIGNER_THEME_STYLE_REGION_DISPOSITIONS) {
    if (row.disposition !== 'projecting' || row.properties === 'all') continue;
    const style = input.styles?.[row.region];
    if (style === undefined) continue;
    for (const property of Object.keys(style)) {
      if (!row.properties.includes(property as DesignerThemeStyleProperty)) {
        issues.push({ code: 'REGION_PROPERTY_NOT_HONORED', region: row.region, property });
      }
    }
  }
  return Object.freeze({ ok: issues.length === 0, issues: Object.freeze(issues.map(issue => Object.freeze(issue))) });
};
