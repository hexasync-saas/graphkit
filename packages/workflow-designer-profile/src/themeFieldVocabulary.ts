import type { DesignerSemanticTokenKey, DesignerThemeStyleProperty, NumericDesignerSemanticTokenKey } from './designerTheme.js';

export const numericSemanticTokenFields: Readonly<Record<NumericDesignerSemanticTokenKey, true>> = Object.freeze({
  'node.radius': true,
  'typography.fontSize': true,
  'typography.fontWeight': true,
  'typography.lineHeight': true,
  'connection.strokeWidth': true,
});
export const numericStyleFields: Readonly<Partial<Record<DesignerThemeStyleProperty, true>>> = Object.freeze({
  borderWidth: true,
  fontSize: true,
  lineHeight: true,
  opacity: true,
  shadowBlur: true,
  shadowOffsetX: true,
  shadowOffsetY: true,
  strokeWidth: true,
});
export const numericSemanticTokens: readonly NumericDesignerSemanticTokenKey[] =
  Object.freeze(Object.keys(numericSemanticTokenFields) as NumericDesignerSemanticTokenKey[]);
export const numericStyleProperties: readonly DesignerThemeStyleProperty[] =
  Object.freeze(Object.keys(numericStyleFields) as DesignerThemeStyleProperty[]);
export const themeRingStyles = Object.freeze(['none', 'solid', 'dashed', 'dotted', 'double'] as const);
export const themeFontWeightTextValues = Object.freeze([
  'normal',
  'bold',
  'bolder',
  'lighter',
] as const);
export const styleEnums: Readonly<Partial<Record<DesignerThemeStyleProperty, readonly string[]>>> = Object.freeze({
  borderStyle: themeRingStyles,
  fontStyle: Object.freeze(['normal', 'italic', 'oblique']),
  strokeLineCap: Object.freeze(['butt', 'round', 'square']),
  strokeLineJoin: Object.freeze(['miter', 'round', 'bevel']),
  textDecoration: Object.freeze(['none', 'underline', 'overline', 'line-through']),
  textTransform: Object.freeze(['none', 'capitalize', 'uppercase', 'lowercase']),
});

export interface DesignerThemeNumberDomain {
  readonly min: number;
  readonly max?: number;
  readonly exclusiveMin?: boolean;
}
const nonNegative: DesignerThemeNumberDomain = Object.freeze({ min: 0 });
const positive: DesignerThemeNumberDomain = Object.freeze({ min: 0, exclusiveMin: true });
const fontWeight: DesignerThemeNumberDomain = Object.freeze({ min: 1, max: 1000 });

/** Scalar ranges are shared by semantic tokens and style properties, not renderer CSS rules. */
export const themeNumberDomains: Readonly<Partial<Record<
  DesignerSemanticTokenKey | DesignerThemeStyleProperty, DesignerThemeNumberDomain
>>> = Object.freeze({
  'node.radius': nonNegative,
  'typography.fontSize': positive,
  'typography.fontWeight': fontWeight,
  'typography.lineHeight': positive,
  'connection.strokeWidth': positive,
  borderWidth: nonNegative,
  fontSize: positive,
  fontWeight,
  lineHeight: positive,
  opacity: Object.freeze({ min: 0, max: 1 }),
  shadowBlur: nonNegative,
  strokeWidth: nonNegative,
});
