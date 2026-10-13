import {
  numericSemanticTokenFields,
  numericStyleFields,
  numericSemanticTokens,
  numericStyleProperties,
  styleEnums,
  themeRingStyles,
  themeFontWeightTextValues,
  themeNumberDomains,
  type DesignerThemeNumberDomain,
} from './themeFieldVocabulary.js';
import {
  createProfileRecordBoundary,
  createProfileReflectionBoundary,
  failProfileValidation,
  freezeProfileSnapshot,
  profilePropertyPath as propertyPath,
  sortedProfileKeys,
  snapshotProfileDataArray,
} from './profileBoundaryTraversal.js';
import {
  DESIGNER_PROFILE_LIMITS,
  DesignerProfileValidationError,
  DesignerThemeInheritanceError,
  hasLoneUtf16Surrogate,
  type DesignerProfileJsonObject,
} from './designerProfile.js';

export const DESIGNER_THEME_VOCABULARY_VERSION = 1 as const;

export const DESIGNER_SEMANTIC_TOKEN_KEYS = Object.freeze([
  'canvas.background',
  'canvas.grid.dot',
  'canvas.minimap.background',
  'canvas.controls.background',
  'canvas.controls.border',
  'canvas.controls.icon',
  'node.background',
  'node.border',
  'node.shadow',
  'node.radius',
  'node.leadingIcon.background',
  'node.leadingIcon.foreground',
  'node.trailingIcon.background',
  'node.trailingIcon.foreground',
  'node.eyebrow.text',
  'node.title.text',
  'node.body.text',
  'node.badge.background',
  'node.badge.text',
  'typography.fontFamily',
  'typography.fontSize',
  'typography.fontWeight',
  'typography.lineHeight',
  'connection.stroke',
  'connection.strokeWidth',
  'connection.label.background',
  'connection.label.text',
  'connection.marker.fill',
  'handle.background',
  'handle.border',
  'selection.outline',
  'focus.outline',
  'focus.ringStyle',
  'resize.handle.background',
  'resize.handle.border',
  'diagnostic.warning.background',
  'diagnostic.warning.border',
  'diagnostic.warning.text',
  'diagnostic.error.background',
  'diagnostic.error.border',
  'diagnostic.error.text',
  'diagnostic.conflict.background',
  'diagnostic.conflict.border',
  'diagnostic.conflict.text',
] as const);

export type DesignerSemanticTokenKey = typeof DESIGNER_SEMANTIC_TOKEN_KEYS[number];
export type NumericDesignerSemanticTokenKey =
  | 'node.radius'
  | 'typography.fontSize'
  | 'typography.fontWeight'
  | 'typography.lineHeight'
  | 'connection.strokeWidth';
export type DesignerThemeRingStyle = typeof DESIGNER_THEME_RING_STYLES[number];
declare const designerThemePaintBrand: unique symbol;
declare const designerThemeFontFamilyBrand: unique symbol;
declare const designerThemeDashArrayBrand: unique symbol;
export type DesignerThemePaint = string & {
  readonly [designerThemePaintBrand]: true;
};
export type DesignerThemeFontFamily = string & {
  readonly [designerThemeFontFamilyBrand]: true;
};
export type DesignerThemeDashArray = string & {
  readonly [designerThemeDashArrayBrand]: true;
};
export type DesignerThemeTokenValue =
  | DesignerThemePaint
  | DesignerThemeFontFamily
  | DesignerThemeRingStyle
  | number;
export type DesignerThemeTokens = Readonly<{
  readonly [TKey in DesignerSemanticTokenKey]:
    TKey extends NumericDesignerSemanticTokenKey
      ? number
      : TKey extends 'focus.ringStyle'
        ? DesignerThemeRingStyle
        : TKey extends 'typography.fontFamily'
          ? DesignerThemeFontFamily
          : DesignerThemePaint;
}>;

export const DESIGNER_THEME_STYLE_PROPERTIES = Object.freeze([
  'backgroundColor',
  'borderColor',
  'borderStyle',
  'borderWidth',
  'color',
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'lineHeight',
  'opacity',
  'shadowBlur',
  'shadowColor',
  'shadowOffsetX',
  'shadowOffsetY',
  'strokeColor',
  'strokeDashArray',
  'strokeLineCap',
  'strokeLineJoin',
  'strokeWidth',
  'textDecoration',
  'textTransform',
] as const);

export const DESIGNER_THEME_STYLE_REGIONS = Object.freeze([
  'canvas',
  'canvasGrid',
  'minimap',
  'controls',
  'node',
  'nodeLeadingIcon',
  'nodeEyebrow',
  'nodeTitle',
  'nodeBody',
  'nodeTrailingIcon',
  'nodeBadge',
  'nodePort',
  'nodeResizeHandle',
  'connection',
  'connectionLabel',
  'connectionMarker',
  'selection',
  'focus',
  'diagnosticWarning',
  'diagnosticError',
  'diagnosticConflict',
] as const);

export type DesignerThemeStyleProperty = typeof DESIGNER_THEME_STYLE_PROPERTIES[number];
export type DesignerThemeStyleRegion = typeof DESIGNER_THEME_STYLE_REGIONS[number];
type NumericDesignerThemeStyleProperty =
  | 'borderWidth'
  | 'fontSize'
  | 'lineHeight'
  | 'opacity'
  | 'shadowBlur'
  | 'shadowOffsetX'
  | 'shadowOffsetY'
  | 'strokeWidth';
type DesignerThemeBorderStyle = 'none' | 'solid' | 'dashed' | 'dotted' | 'double';
type DesignerThemeFontStyle = 'normal' | 'italic' | 'oblique';
type DesignerThemeFontWeight = number | typeof themeFontWeightTextValues[number];
type DesignerThemeStrokeLineCap = 'butt' | 'round' | 'square';
type DesignerThemeStrokeLineJoin = 'miter' | 'round' | 'bevel';
type DesignerThemeTextDecoration = 'none' | 'underline' | 'overline' | 'line-through';
type DesignerThemeTextTransform = 'none' | 'capitalize' | 'uppercase' | 'lowercase';
type DesignerThemeStyleValue<TKey extends DesignerThemeStyleProperty> =
  TKey extends NumericDesignerThemeStyleProperty ? number
    : TKey extends 'backgroundColor' | 'borderColor' | 'color' | 'shadowColor' | 'strokeColor'
      ? DesignerThemePaint
      : TKey extends 'fontFamily' ? DesignerThemeFontFamily
        : TKey extends 'strokeDashArray' ? DesignerThemeDashArray
          : TKey extends 'borderStyle' ? DesignerThemeBorderStyle
            : TKey extends 'fontStyle' ? DesignerThemeFontStyle
              : TKey extends 'fontWeight' ? DesignerThemeFontWeight
                : TKey extends 'strokeLineCap' ? DesignerThemeStrokeLineCap
                  : TKey extends 'strokeLineJoin' ? DesignerThemeStrokeLineJoin
                    : TKey extends 'textDecoration' ? DesignerThemeTextDecoration
                      : TKey extends 'textTransform' ? DesignerThemeTextTransform
                        : never;
export type DesignerThemeStyle = Readonly<{
  readonly [TKey in DesignerThemeStyleProperty]?: DesignerThemeStyleValue<TKey>;
}>;
export type DesignerThemeStyles = Readonly<
  Partial<Record<DesignerThemeStyleRegion, DesignerThemeStyle>>
>;
export type DesignerThemeTokenOverrides = Readonly<Partial<DesignerThemeTokens>>;

export interface DesignerThemeDeclaration {
  readonly parentId: string;
  readonly tokens?: DesignerThemeTokenOverrides;
  readonly styles?: DesignerThemeStyles;
}

export type DesignerThemeDeclarations = Readonly<Record<string, DesignerThemeDeclaration>>;


export const BUILT_IN_DESIGNER_THEME_IDS = Object.freeze(['light', 'dark'] as const);
export type BuiltInDesignerThemeId = typeof BUILT_IN_DESIGNER_THEME_IDS[number];

export interface ResolvedDesignerTheme {
  /** Bounded by DesignerProfile v1's string limit at every profile-owned construction boundary. */
  readonly id: string;
  readonly tokens: DesignerThemeTokens;
  /**
   * The style regions the inheritance chain authored, flattened nearest-ancestor-last — the frozen
   * empty record when the chain authored none, so the member is always present and a consumer never
   * has to branch on it.
   *
   * ⛔ WHY THIS MEMBER EXISTS. `validateDesignerThemeDeclarations` validates the whole `styles`
   * vocabulary — 21 regions x 22 properties, with paint grammars, dash arrays and enums — and the
   * published JSON schema declares it at `/$defs/themeDeclaration/properties/styles`. The docs say a
   * custom theme is declared by "overriding only published semantic tokens AND STYLE REGIONS", and the
   * canonical `theme` example in `workflow-designer-docs` overrides nothing BUT `styles`.
   * `resolveDesignerTheme` merged only `tokens` and this interface had no styles member, so
   * `scene.theme` — the sole theme channel to any renderer — could not carry them: every authored
   * style was validated, frozen and then dropped on the floor, with no diagnostic, and the canonical
   * example was inert. Resolving them here is what makes the documented surface reachable at all.
   */
  readonly styles: DesignerThemeStyles;
}

const LIGHT_TOKENS = Object.freeze({
  'canvas.background': '#f7f8fb',
  'canvas.grid.dot': '#d9dde7',
  'canvas.minimap.background': '#ffffff',
  'canvas.controls.background': '#ffffff',
  'canvas.controls.border': '#d9dee8',
  'canvas.controls.icon': '#475569',
  'node.background': '#ffffff',
  'node.border': '#d9dee8',
  'node.shadow': '#0f172a1f',
  'node.radius': 12,
  'node.leadingIcon.background': '#eef2ff',
  'node.leadingIcon.foreground': '#4f46e5',
  'node.trailingIcon.background': 'transparent',
  'node.trailingIcon.foreground': '#64748b',
  'node.eyebrow.text': '#64748b',
  'node.title.text': '#0f172a',
  'node.body.text': '#475569',
  'node.badge.background': '#eef2ff',
  'node.badge.text': '#4338ca',
  'typography.fontFamily': 'Inter, ui-sans-serif, system-ui, sans-serif' as DesignerThemeFontFamily,
  'typography.fontSize': 14,
  'typography.fontWeight': 400,
  'typography.lineHeight': 1.5,
  'connection.stroke': '#94a3b8',
  'connection.strokeWidth': 2,
  'connection.label.background': '#ffffff',
  'connection.label.text': '#334155',
  'connection.marker.fill': '#64748b',
  'handle.background': '#ffffff',
  'handle.border': '#94a3b8',
  'selection.outline': '#2563eb',
  'focus.outline': '#1d4ed8',
  'focus.ringStyle': 'double',
  'resize.handle.background': '#ffffff',
  'resize.handle.border': '#64748b',
  'diagnostic.warning.background': '#fffbeb',
  'diagnostic.warning.border': '#f59e0b',
  'diagnostic.warning.text': '#92400e',
  'diagnostic.error.background': '#fef2f2',
  'diagnostic.error.border': '#ef4444',
  'diagnostic.error.text': '#991b1b',
  'diagnostic.conflict.background': '#fff7ed',
  'diagnostic.conflict.border': '#f97316',
  'diagnostic.conflict.text': '#9a3412',
} satisfies Readonly<Record<DesignerSemanticTokenKey, string | number>>) as unknown as DesignerThemeTokens;

const DARK_TOKENS = Object.freeze({
  'canvas.background': '#0b1020',
  'canvas.grid.dot': '#25304a',
  'canvas.minimap.background': '#111827',
  'canvas.controls.background': '#1b2333',
  'canvas.controls.border': '#334155',
  'canvas.controls.icon': '#cbd5e1',
  'node.background': '#1b2333',
  'node.border': '#334155',
  'node.shadow': '#000000',
  'node.radius': 12,
  'node.leadingIcon.background': '#25304a',
  'node.leadingIcon.foreground': '#c7d2fe',
  'node.trailingIcon.background': 'transparent',
  'node.trailingIcon.foreground': '#94a3b8',
  'node.eyebrow.text': '#94a3b8',
  'node.title.text': '#e5e7eb',
  'node.body.text': '#94a3b8',
  'node.badge.background': '#312e81',
  'node.badge.text': '#e0e7ff',
  'typography.fontFamily': 'Inter, ui-sans-serif, system-ui, sans-serif' as DesignerThemeFontFamily,
  'typography.fontSize': 14,
  'typography.fontWeight': 400,
  'typography.lineHeight': 1.5,
  'connection.stroke': '#536078',
  'connection.strokeWidth': 2,
  'connection.label.background': '#1b2333',
  'connection.label.text': '#cbd5e1',
  'connection.marker.fill': '#64748b',
  'handle.background': '#1b2333',
  'handle.border': '#64748b',
  'selection.outline': '#7795ff',
  'focus.outline': '#93c5fd',
  'focus.ringStyle': 'double',
  'resize.handle.background': '#25304a',
  'resize.handle.border': '#94a3b8',
  'diagnostic.warning.background': '#422006',
  'diagnostic.warning.border': '#f59e0b',
  'diagnostic.warning.text': '#fde68a',
  'diagnostic.error.background': '#450a0a',
  'diagnostic.error.border': '#f87171',
  'diagnostic.error.text': '#fecaca',
  'diagnostic.conflict.background': '#431407',
  'diagnostic.conflict.border': '#fb923c',
  'diagnostic.conflict.text': '#fed7aa',
} satisfies Readonly<Record<DesignerSemanticTokenKey, string | number>>) as unknown as DesignerThemeTokens;

/** The built-in bases author no style regions; `styles` is the frozen empty record, never absent. */
const NO_THEME_STYLES = Object.freeze(
  Object.create(null) as Record<string, never>,
) as DesignerThemeStyles;

export const DESIGNER_BUILT_IN_THEMES = Object.freeze({
  light: Object.freeze({ id: 'light', tokens: LIGHT_TOKENS, styles: NO_THEME_STYLES }),
  dark: Object.freeze({ id: 'dark', tokens: DARK_TOKENS, styles: NO_THEME_STYLES }),
} satisfies Readonly<Record<BuiltInDesignerThemeId, ResolvedDesignerTheme>>);

const THEME_DECLARATION_FIELDS = Object.freeze(['parentId', 'tokens', 'styles'] as const);
const MAX_THEME_STRING_LENGTH = 16_384;
const UNSAFE_PORTABLE_STRING =
  /(?:[\u0000-\u001f\u007f{};<>]|\/\*|\*\/|--[\w-]+|(?:https?|file|data|javascript):|@(?:import|media|supports|font-face|keyframes)\b)/i;

const PAINT_STYLE_PROPERTIES: Readonly<Partial<Record<DesignerThemeStyleProperty, true>>> =
  Object.freeze({
    backgroundColor: true,
    borderColor: true,
    color: true,
    shadowColor: true,
    strokeColor: true,
  });
const CSS_NUMBER = String.raw`[-+]?(?:\d+(?:\.\d+)?|\.\d+)`;
const RGB_COMPONENT = `${CSS_NUMBER}%?`;
const ALPHA_COMPONENT = `${CSS_NUMBER}%?`;
const HUE_COMPONENT = `${CSS_NUMBER}(?:deg|grad|rad|turn)?`;
const PERCENT_COMPONENT = `${CSS_NUMBER}%`;
const FUNCTIONAL_PAINT = new RegExp(
  `^(?:`
  + `rgb\\(\\s*(?:${RGB_COMPONENT}\\s*,\\s*${RGB_COMPONENT}\\s*,\\s*${RGB_COMPONENT}`
  + `|${RGB_COMPONENT}\\s+${RGB_COMPONENT}\\s+${RGB_COMPONENT}(?:\\s*\\/\\s*${ALPHA_COMPONENT})?)\\s*\\)`
  + `|rgba\\(\\s*${RGB_COMPONENT}\\s*,\\s*${RGB_COMPONENT}\\s*,\\s*${RGB_COMPONENT}\\s*,\\s*${ALPHA_COMPONENT}\\s*\\)`
  + `|hsl\\(\\s*(?:${HUE_COMPONENT}\\s*,\\s*${PERCENT_COMPONENT}\\s*,\\s*${PERCENT_COMPONENT}`
  + `|${HUE_COMPONENT}\\s+${PERCENT_COMPONENT}\\s+${PERCENT_COMPONENT}(?:\\s*\\/\\s*${ALPHA_COMPONENT})?)\\s*\\)`
  + `|hsla\\(\\s*${HUE_COMPONENT}\\s*,\\s*${PERCENT_COMPONENT}\\s*,\\s*${PERCENT_COMPONENT}\\s*,\\s*${ALPHA_COMPONENT}\\s*\\)`
  + `)$`,
);
const PORTABLE_FONT_FAMILY = /^[\w "',.-]+$/;
const PORTABLE_DASH_ARRAY =
  /^\d+(?:\.\d+)?(?:(?:\s+|\s*,\s*)\d+(?:\.\d+)?)*$/;

export const isDesignerThemePaint = (value: string): value is DesignerThemePaint =>
  value.length <= MAX_THEME_STRING_LENGTH
  && (
    value === 'none'
    || value === 'currentColor'
    || value === 'transparent'
    || /^#[0-9a-fA-F]{3,4}$/.test(value)
    || /^#[0-9a-fA-F]{6}$/.test(value)
    || /^#[0-9a-fA-F]{8}$/.test(value)
    || FUNCTIONAL_PAINT.test(value)
  );

export const isDesignerThemeFontFamily = (value: string): value is DesignerThemeFontFamily =>
  value.length > 0
  && value.length <= MAX_THEME_STRING_LENGTH
  && PORTABLE_FONT_FAMILY.test(value)
  && !UNSAFE_PORTABLE_STRING.test(value);

export const isDesignerThemeDashArray = (value: string): value is DesignerThemeDashArray =>
  value.length <= MAX_THEME_STRING_LENGTH && PORTABLE_DASH_ARRAY.test(value);

const invalidThemeValue = (path: string): never => {
  throw new DesignerProfileValidationError(
    'DESIGNER_PROFILE_INVALID_INPUT',
    path,
    'Theme values must be finite inert renderer-neutral primitives.',
  );
};

const assertPortableThemeValue: (
  value: unknown,
  path: string,
) => asserts value is DesignerThemeTokenValue = (value, path) => {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalidThemeValue(path);
    return;
  }
  if (
    typeof value !== 'string'
    || value.length === 0
    || value.length > MAX_THEME_STRING_LENGTH
    || UNSAFE_PORTABLE_STRING.test(value)
  ) {
    invalidThemeValue(path);
  }
};

/**
 * The ring styles `focus.ringStyle` accepts, as a VALUE rather than a pattern.
 *
 * ⛔ `DesignerThemeRingStyle` is now `typeof DESIGNER_THEME_RING_STYLES[number]`, and
 * `assertThemeValue` tests membership of this array rather than a hand-kept regular
 * expression. Three copies of the same five words (type, regex, documentation) could disagree;
 * one cannot. The published vocabulary reference reads this constant.
 */
export const DESIGNER_THEME_RING_STYLES = themeRingStyles;
export const DESIGNER_THEME_FONT_WEIGHT_TEXT_VALUES = themeFontWeightTextValues;

/** Numeric semantic tokens, in the published token order; also used by the validator and schema. */
export const DESIGNER_NUMERIC_SEMANTIC_TOKEN_KEYS: readonly NumericDesignerSemanticTokenKey[] =
  numericSemanticTokens;

/** The style properties whose value is a NUMBER, in declared property order. */
export const DESIGNER_NUMERIC_THEME_STYLE_PROPERTIES: readonly DesignerThemeStyleProperty[] =
  numericStyleProperties;

export type { DesignerThemeNumberDomain };

/**
 * The closed value vocabulary of every enumerated style property, keyed by property — the same arrays the
 * validator tests membership of, so an editor offering these as a closed choice cannot drift from the contract.
 */
export const DESIGNER_THEME_STYLE_ENUMS: Readonly<Partial<Record<DesignerThemeStyleProperty, readonly string[]>>> =
  styleEnums;

/**
 * The numeric domain of every numeric semantic token and style property (and of numeric `fontWeight`), the same
 * records the validator enforces. `exclusiveMin` means the value must be strictly greater than `min`.
 */
export const DESIGNER_THEME_NUMBER_DOMAINS: Readonly<Partial<Record<
  DesignerSemanticTokenKey | DesignerThemeStyleProperty, DesignerThemeNumberDomain
>>> = themeNumberDomains;

/** Both published vocabularies admit the same inert scalar grammars and numeric domains. */
const assertThemeValue = (
  key: DesignerSemanticTokenKey | DesignerThemeStyleProperty,
  value: unknown,
  path: string,
  semantic: boolean,
): void => {
  assertPortableThemeValue(value, path);
  const numericFields: Readonly<Partial<Record<string, true>>> =
    semantic ? numericSemanticTokenFields : numericStyleFields;
  const numeric = numericFields[key] === true;
  if (numeric && typeof value !== 'number') invalidThemeValue(path);
  const domains: Readonly<Record<string, typeof themeNumberDomains['fontSize']>> = themeNumberDomains;
  const domain = domains[key];
  if (typeof value === 'number' && domain !== undefined
    && (value < domain.min
      || (domain.exclusiveMin === true && value === domain.min)
      || (domain.max !== undefined && value > domain.max))) {
    invalidThemeValue(path);
  }
  if (numeric) return;
  if (key === 'fontWeight') {
    if (
      typeof value !== 'number'
      && !themeFontWeightTextValues.includes(
        value as typeof themeFontWeightTextValues[number],
      )
    ) {
      invalidThemeValue(path);
    }
    return;
  }
  const enums: Readonly<Partial<Record<string, readonly string[]>>> = styleEnums;
  const grammar: readonly string[] | undefined = semantic
    ? key === 'focus.ringStyle' ? DESIGNER_THEME_RING_STYLES : undefined
    : enums[key];
  if (grammar !== undefined) {
    if (typeof value !== 'string' || !grammar.includes(value)) invalidThemeValue(path);
    return;
  }
  if (key === 'typography.fontFamily' || key === 'fontFamily') {
    if (typeof value !== 'string' || !isDesignerThemeFontFamily(value)) invalidThemeValue(path);
    return;
  }
  if (key === 'strokeDashArray') {
    if (typeof value !== 'string' || !isDesignerThemeDashArray(value)) invalidThemeValue(path);
    return;
  }
  const paintFields: Readonly<Partial<Record<string, true>>> = PAINT_STYLE_PROPERTIES;
  if ((semantic || paintFields[key] === true)
    && (typeof value !== 'string' || !isDesignerThemePaint(value))) invalidThemeValue(path);
};

const themeReflection = createProfileReflectionBoundary('Theme declarations could not be inspected.');
const themeParentReflection = createProfileReflectionBoundary(
  'Theme parentId could not be inspected as inert data.',
  'DESIGNER_PROFILE_INVALID_INPUT',
);
const themeKeyPolicy = {
  reflection: themeReflection,
  symbolMessage: 'Theme records cannot contain symbol keys.',
  stringMessage: 'Theme record key exceeds its fixed string limit.',
};
type MutableThemeRecord = Record<string, unknown>;
const { record: themeRecord, field: themeField } = createProfileRecordBoundary({
  reflection: themeReflection,
  recordMessage: 'Theme declarations must be ordinary records.',
  accessorMessage: 'Theme records must contain only own data properties.',
  enumerableMessage: 'Theme record fields must be enumerable.',
  missingMessage: 'Theme records must contain only own data properties.',
  missingCode: 'DESIGNER_PROFILE_ACCESSOR_VALUE',
});

const snapshotThemeRecord = (
  value: unknown,
  path: string,
  invalidMessage: string,
  maxKeyCount: number = DESIGNER_PROFILE_LIMITS.maxItems,
  overflowCode: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED'
    | 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED' = 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
): MutableThemeRecord => {
  const source = themeRecord(value, path, invalidMessage);
  const stringKeys = sortedProfileKeys(
    source, path, themeKeyPolicy, maxKeyCount, overflowCode,
    'Theme record exceeds its fixed key-count limit.',
  );
  const snapshot = Object.create(null) as MutableThemeRecord;
  for (const key of stringKeys) {
    snapshot[key] = themeField(source, key, path);
  }
  return snapshot;
};

const isThemeParentArray = (value: unknown, path: string): value is readonly unknown[] =>
  themeParentReflection.isArray(value, path);

export const isBuiltInDesignerThemeId = (value: string): value is BuiltInDesignerThemeId =>
  value === 'light' || value === 'dark';

export const isDesignerSemanticTokenKey = (value: string): value is DesignerSemanticTokenKey =>
  DESIGNER_SEMANTIC_TOKEN_KEYS.includes(value as DesignerSemanticTokenKey);

export const assertBuiltInDesignerThemeId: (
  value: string,
  path?: string,
) => asserts value is BuiltInDesignerThemeId = (
  value,
  path = '$["activeThemeId"]',
) => {
  if (!isBuiltInDesignerThemeId(value)) {
    throw new DesignerProfileValidationError(
      'DESIGNER_PROFILE_THEME_UNSUPPORTED',
      path,
      'Active theme must identify the built-in light or dark theme.',
    );
  }
};

const themeFieldLookup = (keys: readonly string[]): Readonly<Record<string, true>> => {
  const fields = Object.create(null) as Record<string, true>;
  for (const key of keys) fields[key] = true;
  return Object.freeze(fields);
};

type ThemeMapKind = 'tokens' | 'styles' | 'region';
const THEME_MAP_FIELDS: Readonly<Record<ThemeMapKind, {
  readonly invalidMessage: string;
  readonly keys: Readonly<Record<string, true>>;
  readonly unknownCode: 'DESIGNER_PROFILE_UNKNOWN_FIELD' | 'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED';
  readonly unknownMessage: string;
}>> = {
  tokens: {
    invalidMessage: 'Theme tokens must be an ordinary semantic-token map.',
    keys: themeFieldLookup(DESIGNER_SEMANTIC_TOKEN_KEYS),
    unknownCode: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
    unknownMessage: 'Theme token is not part of the Designer Theme vocabulary.',
  },
  styles: {
    invalidMessage: 'Theme styles must be an ordinary semantic-region map.',
    keys: themeFieldLookup(DESIGNER_THEME_STYLE_REGIONS),
    unknownCode: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
    unknownMessage: 'Theme style region is not part of the approved semantic vocabulary.',
  },
  region: {
    invalidMessage: 'Theme style regions must be ordinary records.',
    keys: themeFieldLookup(DESIGNER_THEME_STYLE_PROPERTIES),
    unknownCode: 'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED',
    unknownMessage: 'Theme style property is not part of the approved portable vocabulary.',
  },
};

/** All descriptors at a level are captured before its closed vocabulary is validated. */
const snapshotThemeMap = (value: unknown, path: string, kind: ThemeMapKind): MutableThemeRecord => {
  if (value === undefined && kind !== 'region') {
    failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', path, 'Expected a JSON-safe value.');
  }
  const fields = THEME_MAP_FIELDS[kind];
  const record = snapshotThemeRecord(value, path, fields.invalidMessage);
  for (const key of Object.keys(record)) {
    const childPath = propertyPath(path, key);
    if (fields.keys[key] !== true) {
      failProfileValidation(fields.unknownCode, childPath, fields.unknownMessage);
    }
    if (kind === 'styles') record[key] = snapshotThemeMap(record[key], childPath, 'region');
    else {
      // The selected closed vocabulary above proves the key belongs to this scalar domain.
      const valueKey = key as DesignerSemanticTokenKey | DesignerThemeStyleProperty;
      assertThemeValue(valueKey, record[key], childPath, kind === 'tokens');
    }
  }
  return record;
};
const boundedThemeString = (
  value: unknown,
  path: string,
  invalidMessage: string,
  limitMessage = invalidMessage,
  unicodeMessage = invalidMessage,
): string => {
  if (typeof value !== 'string' || value.length === 0) {
    failProfileValidation('DESIGNER_PROFILE_INVALID_INPUT', path, invalidMessage);
  }
  if (value.length > MAX_THEME_STRING_LENGTH) {
    failProfileValidation('DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED', path, limitMessage);
  }
  if (hasLoneUtf16Surrogate(value)) {
    failProfileValidation('DESIGNER_PROFILE_INVALID_INPUT', path, unicodeMessage);
  }
  return value;
};


/** Validates every declaration, semantic region, property, and inert value after detachment. */
export const validateDesignerThemeDeclarations = (
  themes: DesignerProfileJsonObject,
): DesignerThemeDeclarations => {
  const sourceCatalog = snapshotThemeRecord(
    themes,
    '$["themes"]',
    'Theme catalog must be an ordinary record.',
    DESIGNER_PROFILE_LIMITS.maxThemes,
    'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
  );
  const themeIds = Object.keys(sourceCatalog).sort();

  const catalog = Object.create(null) as MutableThemeRecord;
  const arrayParentThemeIds = new Set<string>();
  for (const themeId of themeIds) {
    const declarationPath = propertyPath('$["themes"]', themeId);
    const declarationRecord = snapshotThemeRecord(
      sourceCatalog[themeId],
      declarationPath,
      'Theme declarations must be ordinary records.',
    );
    for (const field of Object.keys(declarationRecord)) {
      if (!THEME_DECLARATION_FIELDS.includes(field as typeof THEME_DECLARATION_FIELDS[number])) {
        throw new DesignerProfileValidationError(
          'DESIGNER_PROFILE_UNKNOWN_FIELD',
          propertyPath(declarationPath, field),
          'Field is not part of a Designer Theme declaration.',
        );
      }
    }

    for (const field of THEME_DECLARATION_FIELDS) {
      if (field === 'parentId' || !Object.prototype.hasOwnProperty.call(declarationRecord, field)) continue;
      declarationRecord[field] = snapshotThemeMap(
        declarationRecord[field], propertyPath(declarationPath, field), field,
      );
    }

    const parentId = declarationRecord.parentId;
    const parentPath = propertyPath(declarationPath, 'parentId');
    if (isThemeParentArray(parentId, parentPath)) {
      declarationRecord.parentId = snapshotProfileDataArray(parentId, parentPath, themeParentReflection, 'theme parent');
      arrayParentThemeIds.add(themeId);
    }
    catalog[themeId] = declarationRecord;
  }

  const parentByTheme = Object.create(null) as Record<string, string>;
  for (const themeId of themeIds) {
    const declarationPath = propertyPath('$["themes"]', themeId);
    const parentPath = propertyPath(declarationPath, 'parentId');
    boundedThemeString(
      themeId, declarationPath,
      'Custom theme IDs must be non-empty valid Unicode strings.',
      'Custom theme ID exceeds its fixed string limit.',
    );
    if (isBuiltInDesignerThemeId(themeId)) {
      throw new DesignerProfileValidationError(
        'DESIGNER_PROFILE_THEME_UNSUPPORTED',
        declarationPath,
        'Custom themes cannot shadow built-in theme IDs.',
      );
    }

    const declaration = catalog[themeId] as MutableThemeRecord;
    const parentId = declaration.parentId;
    if (arrayParentThemeIds.has(themeId)) {
      const parentIds = parentId as readonly unknown[];
      if (parentIds.length > 1) {
        const validatedParentIds: string[] = [];
        for (let index = 0; index < parentIds.length; index += 1) {
          validatedParentIds.push(boundedThemeString(
            parentIds[index], `${parentPath}[${index}]`,
            'Theme parent candidates must be non-empty valid Unicode strings.',
            'Theme parent candidate exceeds its fixed string limit.',
          ));
        }
        const inheritancePath = [themeId, ...validatedParentIds];
        throw new DesignerThemeInheritanceError(
          'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE',
          parentPath,
          'Custom themes must identify exactly one parent.',
          inheritancePath,
          inheritancePath,
        );
      }
    }
    if (parentId === undefined) {
      throw new DesignerProfileValidationError(
        'DESIGNER_PROFILE_MISSING_FIELD',
        parentPath,
        'Custom themes require exactly one parentId.',
      );
    }
    parentByTheme[themeId] = boundedThemeString(
      parentId, parentPath,
      'Theme parentId must be a non-empty bounded valid Unicode string.',
    );
  }

  const customThemeIds = new Set(themeIds);
  const complete = new Set<string>();
  for (const startThemeId of themeIds) {
    if (complete.has(startThemeId)) continue;
    const chain: string[] = [];
    const positions = new Map<string, number>();
    let themeId = startThemeId;
    while (!isBuiltInDesignerThemeId(themeId) && !complete.has(themeId)) {
      positions.set(themeId, chain.length);
      chain.push(themeId);
      const parentId = parentByTheme[themeId];
      if (!customThemeIds.has(parentId) && !isBuiltInDesignerThemeId(parentId)) {
        const inheritancePath = [...chain, parentId];
        throw new DesignerThemeInheritanceError(
          'DESIGNER_PROFILE_THEME_PARENT_MISSING',
          propertyPath(propertyPath('$["themes"]', themeId), 'parentId'),
          'Custom theme parent does not identify a declared custom or built-in theme.',
          inheritancePath,
          inheritancePath,
        );
      }
      const cycleStart = positions.get(parentId);
      if (cycleStart !== undefined) {
        const involvedThemeIds = chain.slice(cycleStart);
        const inheritancePath = [...involvedThemeIds, parentId];
        throw new DesignerThemeInheritanceError(
          'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
          propertyPath(propertyPath('$["themes"]', themeId), 'parentId'),
          'Custom theme inheritance must terminate at a built-in theme.',
          involvedThemeIds,
          inheritancePath,
        );
      }
      themeId = parentId;
    }
    for (const completedThemeId of chain) complete.add(completedThemeId);
  }

  return freezeProfileSnapshot(catalog, true) as unknown as DesignerThemeDeclarations;
};

/** Returns a new deterministic, detached, recursively frozen renderer-neutral snapshot. */
export const resolveDesignerTheme = (
  activeThemeId: string,
  declarations: DesignerThemeDeclarations,
): ResolvedDesignerTheme => {
  boundedThemeString(
    activeThemeId, '$["activeThemeId"]',
    'Active theme ID must be a non-empty bounded string.',
    'Active theme ID exceeds its fixed string limit.',
    'Active theme ID must contain valid Unicode scalar values.',
  );
  const themes = validateDesignerThemeDeclarations(
    declarations as unknown as DesignerProfileJsonObject,
  );
  if (
    !isBuiltInDesignerThemeId(activeThemeId)
    && !Object.prototype.hasOwnProperty.call(themes, activeThemeId)
  ) {
    throw new DesignerProfileValidationError(
      'DESIGNER_PROFILE_THEME_UNSUPPORTED',
      '$["activeThemeId"]',
      'Active theme must identify a built-in or declared custom theme.',
    );
  }

  const chain: DesignerThemeDeclaration[] = [];
  let rootThemeId = activeThemeId;
  while (!isBuiltInDesignerThemeId(rootThemeId)) {
    const declaration = themes[rootThemeId];
    chain.push(declaration);
    rootThemeId = declaration.parentId;
  }

  const tokens = Object.create(null) as Record<
    DesignerSemanticTokenKey,
    DesignerThemeTokenValue
  >;
  const rootTokens = DESIGNER_BUILT_IN_THEMES[rootThemeId].tokens;
  for (const key of DESIGNER_SEMANTIC_TOKEN_KEYS) tokens[key] = rootTokens[key];
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const overrides = chain[index].tokens;
    if (overrides === undefined) continue;
    for (const key of DESIGNER_SEMANTIC_TOKEN_KEYS) {
      const value = overrides[key];
      if (value !== undefined) tokens[key] = value;
    }
  }

  Object.freeze(tokens);

  // Root-to-leaf, the same order the token merge uses, and merged PER REGION so a child overriding one
  // property of `node` does not erase its ancestor's other `node` properties. The built-in bases
  // declare no styles, so an all-built-in chain resolves to the frozen empty record.
  const styleRegions = new Map<DesignerThemeStyleRegion, Record<string, unknown>>();
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const overrides = chain[index].styles;
    if (overrides === undefined) continue;
    for (const region of DESIGNER_THEME_STYLE_REGIONS) {
      const declared = overrides[region];
      if (declared === undefined) continue;
      const merged = styleRegions.get(region) ?? {};
      for (const property of DESIGNER_THEME_STYLE_PROPERTIES) {
        const value = (declared as Record<string, unknown>)[property];
        if (value !== undefined) merged[property] = value;
      }
      styleRegions.set(region, merged);
    }
  }
  const styles = Object.create(null) as Record<string, unknown>;
  for (const region of DESIGNER_THEME_STYLE_REGIONS) {
    const merged = styleRegions.get(region);
    if (merged !== undefined) styles[region] = Object.freeze(merged);
  }
  Object.freeze(styles);

  return Object.freeze({
    id: activeThemeId,
    tokens: tokens as unknown as DesignerThemeTokens,
    styles: styles as unknown as DesignerThemeStyles,
  });
};

/** Returns a new deterministic, detached, recursively frozen renderer-neutral snapshot. */
export const resolveBuiltInDesignerTheme = (
  themeId: BuiltInDesignerThemeId,
): ResolvedDesignerTheme => {
  assertBuiltInDesignerThemeId(themeId);
  return resolveDesignerTheme(themeId, {});
};
