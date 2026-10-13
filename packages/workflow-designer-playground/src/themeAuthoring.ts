/**
 * Story 9.6 — the framework-free theme authoring command layer. A command is one thing a designer asks of the
 * Theme Studio; planning turns it into exactly ONE candidate `DesignerProfile`, validated by the profile contract
 * (`compileDesignerProfile`) before anything is applied, so an invalid value is refused at the control that
 * produced it — with its reason — rather than accepted and failed at save.
 *
 * Every control kind and value rule here is read from the published theme vocabulary; nothing is restated. Theme
 * declarations are re-serialized canonically (themes by id; tokens, regions and properties in published order), so
 * a replayed command sequence yields byte-identical profiles.
 */
import {
  BUILT_IN_DESIGNER_THEME_IDS,
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_NUMERIC_SEMANTIC_TOKEN_KEYS,
  DESIGNER_NUMERIC_THEME_STYLE_PROPERTIES,
  DESIGNER_SEMANTIC_TOKEN_KEYS,
  DESIGNER_THEME_FONT_WEIGHT_TEXT_VALUES,
  DESIGNER_THEME_NUMBER_DOMAINS,
  DESIGNER_THEME_RING_STYLES,
  DESIGNER_THEME_STYLE_ENUMS,
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
  DesignerProfileValidationError,
  DesignerThemeInheritanceError,
  compileDesignerProfile,
  isBuiltInDesignerThemeId,
  isDesignerThemeDashArray,
  isDesignerThemeFontFamily,
  isDesignerThemePaint,
  type DesignerDiagnostic,
  type DesignerProfile,
  type DesignerSemanticTokenKey,
  type DesignerThemeDeclaration,
  type DesignerThemeDeclarations,
  type DesignerThemeNumberDomain,
  type DesignerThemeStyleProperty,
  type DesignerThemeStyleRegion,
} from '@beehexa/workflow-designer-core';
import { PLAYGROUND_CANVAS_AUTHORING_REFUSED } from './canvasAuthoring.js';

/** A theme value as a command carries it; `null` clears the override so the value is inherited again. */
export type PlaygroundThemeAuthoringValue = string | number | null;

export type PlaygroundThemeAuthoringCommand =
  | Readonly<{ readonly kind: 'setActiveTheme'; readonly themeId: string }>
  /** Declares a custom theme and makes it active. A theme has exactly one parent; an array of any other length is refused. */
  | Readonly<{ readonly kind: 'createTheme'; readonly themeId: string; readonly parentId: string | readonly string[] }>
  | Readonly<{ readonly kind: 'setThemeParent'; readonly themeId: string; readonly parentId: string | readonly string[] }>
  | Readonly<{
      readonly kind: 'setThemeToken';
      readonly themeId: string;
      readonly token: string;
      readonly value: PlaygroundThemeAuthoringValue;
    }>
  | Readonly<{
      readonly kind: 'setThemeStyle';
      readonly themeId: string;
      readonly region: string;
      readonly property: string;
      readonly value: PlaygroundThemeAuthoringValue;
    }>;

/** Which part of a command a refusal is about, so an editor marks the control that produced it. */
export type PlaygroundThemeAuthoringField = 'themeId' | 'parentId' | 'token' | 'region' | 'property' | 'value';

export type PlaygroundThemeAuthoringPlan =
  | Readonly<{
      readonly ok: true;
      /** The complete candidate portable profile, already accepted by `compileDesignerProfile`. */
      readonly profile: DesignerProfile;
      /** `true` when the candidate equals the current profile, so applying it would record an empty entry. */
      readonly unchanged: boolean;
      readonly announcement: string;
      readonly attempt: string;
    }>
  | Readonly<{
      readonly ok: false;
      readonly attempt: string;
      readonly field: PlaygroundThemeAuthoringField;
      readonly diagnostic: DesignerDiagnostic;
    }>;

/**
 * The input a theme field takes, derived from the published contract: numeric where the contract is numeric (with its
 * domain), a closed select where the vocabulary is closed, a colour where the value is a paint, and a text grammar
 * otherwise. Style `fontWeight` is numeric with a closed keyword alternative.
 */
export type PlaygroundThemeFieldControl =
  | Readonly<{
      readonly input: 'number';
      readonly domain: DesignerThemeNumberDomain | null;
      /** Closed keyword alternatives the contract also admits; empty unless the field accepts both. */
      readonly keywords: readonly string[];
    }>
  | Readonly<{ readonly input: 'select'; readonly options: readonly string[] }>
  | Readonly<{ readonly input: 'color' }>
  | Readonly<{ readonly input: 'text'; readonly grammar: 'font-family' | 'dash-array' }>;

const NUMERIC_TOKENS: ReadonlySet<string> = new Set(DESIGNER_NUMERIC_SEMANTIC_TOKEN_KEYS);
const NUMERIC_PROPERTIES: ReadonlySet<string> = new Set(DESIGNER_NUMERIC_THEME_STYLE_PROPERTIES);
const PAINT_PROPERTIES: ReadonlySet<string> = new Set(['backgroundColor', 'borderColor', 'color', 'shadowColor', 'strokeColor']);
const NUMBER_CONTROL_DOMAINS: Readonly<Partial<Record<string, DesignerThemeNumberDomain>>> = DESIGNER_THEME_NUMBER_DOMAINS;
const STYLE_ENUMS: Readonly<Partial<Record<string, readonly string[]>>> = DESIGNER_THEME_STYLE_ENUMS;
const NO_KEYWORDS: readonly string[] = Object.freeze([]);
const COLOR_CONTROL: PlaygroundThemeFieldControl = Object.freeze({ input: 'color' });

/** The control a semantic token (`scope: 'token'`) or style property (`scope: 'style'`) takes. */
export const describePlaygroundThemeFieldControl = (
  scope: 'token' | 'style',
  key: DesignerSemanticTokenKey | DesignerThemeStyleProperty,
): PlaygroundThemeFieldControl => {
  const domain = NUMBER_CONTROL_DOMAINS[key] ?? null;
  if (scope === 'token') {
    if (NUMERIC_TOKENS.has(key)) return Object.freeze({ input: 'number', domain, keywords: NO_KEYWORDS });
    if (key === 'focus.ringStyle') return Object.freeze({ input: 'select', options: DESIGNER_THEME_RING_STYLES });
    if (key === 'typography.fontFamily') return Object.freeze({ input: 'text', grammar: 'font-family' });
    return COLOR_CONTROL;
  }
  if (NUMERIC_PROPERTIES.has(key)) return Object.freeze({ input: 'number', domain, keywords: NO_KEYWORDS });
  if (key === 'fontWeight') {
    return Object.freeze({ input: 'number', domain, keywords: DESIGNER_THEME_FONT_WEIGHT_TEXT_VALUES });
  }
  const options = STYLE_ENUMS[key];
  if (options !== undefined) return Object.freeze({ input: 'select', options });
  if (PAINT_PROPERTIES.has(key)) return COLOR_CONTROL;
  return Object.freeze({ input: 'text', grammar: key === 'fontFamily' ? 'font-family' : 'dash-array' });
};

class ThemeAuthoringRefusal extends Error {
  public constructor(message: string, public readonly field: PlaygroundThemeAuthoringField) {
    super(message);
  }
}

const refuse = (message: string, field: PlaygroundThemeAuthoringField): never => {
  throw new ThemeAuthoringRefusal(message, field);
};

const quoted = (value: string): string => `"${value}"`;

/** The reason a value does not satisfy its field's contract, or `null` when it does. */
const valueRefusal = (
  key: string,
  control: PlaygroundThemeFieldControl,
  value: string | number,
): string | null => {
  switch (control.input) {
    case 'number': {
      if (typeof value === 'string' && control.keywords.includes(value)) return null;
      const alternatives = control.keywords.length === 0 ? '' : ` or one of ${control.keywords.join(', ')}`;
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${key} must be a number${alternatives}.`;
      const domain = control.domain;
      if (domain === null) return null;
      if (domain.exclusiveMin === true && value <= domain.min) return `${key} must be greater than ${domain.min}.`;
      if (value < domain.min) return `${key} must be at least ${domain.min}.`;
      if (domain.max !== undefined && value > domain.max) return `${key} must be at most ${domain.max}.`;
      return null;
    }
    case 'select':
      return typeof value === 'string' && control.options.includes(value)
        ? null
        : `${key} must be one of ${control.options.join(', ')}.`;
    case 'color':
      return typeof value === 'string' && isDesignerThemePaint(value)
        ? null
        : `${key} must be a colour: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), transparent, `
          + 'currentColor or none.';
    case 'text':
      if (control.grammar === 'font-family') {
        return typeof value === 'string' && isDesignerThemeFontFamily(value)
          ? null
          : `${key} must be a plain font family list: letters, digits, spaces, quotes, commas, dots and hyphens.`;
      }
      return typeof value === 'string' && isDesignerThemeDashArray(value)
        ? null
        : `${key} must be a dash array of non-negative numbers, for example “4 2”.`;
  }
};

type MutableDeclaration = {
  parentId: string;
  tokens: Partial<Record<DesignerSemanticTokenKey, string | number>>;
  styles: Partial<Record<DesignerThemeStyleRegion, Partial<Record<DesignerThemeStyleProperty, string | number>>>>;
};

const mutableDeclaration = (declaration: DesignerThemeDeclaration): MutableDeclaration => {
  const styles: MutableDeclaration['styles'] = {};
  for (const region of DESIGNER_THEME_STYLE_REGIONS) {
    const declared = declaration.styles?.[region];
    if (declared !== undefined) styles[region] = { ...(declared as Partial<Record<DesignerThemeStyleProperty, string | number>>) };
  }
  return {
    parentId: declaration.parentId,
    tokens: { ...(declaration.tokens as Partial<Record<DesignerSemanticTokenKey, string | number>> | undefined) },
    styles,
  };
};

/** Re-serializes the catalogue canonically: themes by id; tokens, regions and properties in published order. */
const canonicalThemes = (catalog: Readonly<Record<string, MutableDeclaration>>): DesignerThemeDeclarations => {
  const themes: Record<string, unknown> = {};
  for (const themeId of Object.keys(catalog).sort()) {
    const source = catalog[themeId]!;
    const declaration: Record<string, unknown> = { parentId: source.parentId };
    const tokens: Record<string, string | number> = {};
    for (const token of DESIGNER_SEMANTIC_TOKEN_KEYS) {
      const value = source.tokens[token];
      if (value !== undefined) tokens[token] = value;
    }
    if (Object.keys(tokens).length > 0) declaration.tokens = tokens;
    const styles: Record<string, Record<string, string | number>> = {};
    for (const region of DESIGNER_THEME_STYLE_REGIONS) {
      const declared = source.styles[region];
      if (declared === undefined) continue;
      const properties: Record<string, string | number> = {};
      for (const property of DESIGNER_THEME_STYLE_PROPERTIES) {
        const value = declared[property];
        if (value !== undefined) properties[property] = value;
      }
      if (Object.keys(properties).length > 0) styles[region] = properties;
    }
    if (Object.keys(styles).length > 0) declaration.styles = styles;
    themes[themeId] = declaration;
  }
  return themes as DesignerThemeDeclarations;
};

const ATTEMPTS: Readonly<Record<PlaygroundThemeAuthoringCommand['kind'], string>> = Object.freeze({
  setActiveTheme: 'select the active theme',
  createTheme: 'create the theme',
  setThemeParent: 'set the theme parent',
  setThemeToken: 'set the token',
  setThemeStyle: 'set the style property',
});

type Planned = Readonly<{
  readonly activeThemeId: string;
  readonly catalog: Readonly<Record<string, MutableDeclaration>>;
  readonly announcement: string;
}>;

const catalogOf = (profile: DesignerProfile): Record<string, MutableDeclaration> => {
  const catalog: Record<string, MutableDeclaration> = {};
  for (const themeId of Object.keys(profile.themes ?? {})) {
    catalog[themeId] = mutableDeclaration(profile.themes[themeId]!);
  }
  return catalog;
};

const planOne = (profile: DesignerProfile, command: PlaygroundThemeAuthoringCommand): Planned => {
  const catalog = catalogOf(profile);
  const declared = (themeId: string): boolean => Object.hasOwn(catalog, themeId);

  /** The one parent a command names, refused unless it is exactly one declared custom or built-in theme. */
  const singleParent = (parentId: string | readonly string[]): string => {
    let parent: unknown = parentId;
    if (Array.isArray(parentId)) {
      if (parentId.length !== 1) {
        refuse(`A custom theme has exactly one parent; ${parentId.length} were given.`, 'parentId');
      }
      parent = parentId[0];
    }
    if (typeof parent !== 'string' || parent.length === 0) {
      refuse('Choose a parent theme: a custom theme has exactly one parent.', 'parentId');
    }
    const named = parent as string;
    if (!isBuiltInDesignerThemeId(named) && !declared(named)) {
      refuse(`Parent theme ${quoted(named)} is not declared; choose ${BUILT_IN_DESIGNER_THEME_IDS.join(', ')} or a custom theme.`, 'parentId');
    }
    return named;
  };

  /** The custom theme an edit addresses; built-in themes are never edited in place. */
  const editable = (themeId: string): MutableDeclaration => {
    if (typeof themeId !== 'string' || themeId.length === 0 || isBuiltInDesignerThemeId(themeId)) {
      refuse('Create a custom theme first: built-in themes cannot be edited.', 'themeId');
    }
    if (!declared(themeId)) refuse(`Theme ${quoted(themeId)} is not declared.`, 'themeId');
    return catalog[themeId]!;
  };

  switch (command.kind) {
    case 'setActiveTheme': {
      const themeId = command.themeId;
      if (typeof themeId !== 'string' || (!isBuiltInDesignerThemeId(themeId) && !declared(themeId))) {
        refuse(`Theme ${quoted(String(themeId))} is not declared; choose a built-in or custom theme.`, 'themeId');
      }
      return { activeThemeId: themeId, catalog, announcement: `Active theme is now ${quoted(themeId)}.` };
    }
    case 'createTheme': {
      const themeId = command.themeId;
      if (typeof themeId !== 'string' || themeId.trim().length === 0) refuse('Enter a theme ID for the new theme.', 'themeId');
      if (themeId !== themeId.trim()) refuse('A theme ID must not start or end with spaces.', 'themeId');
      if (isBuiltInDesignerThemeId(themeId)) {
        refuse(`${quoted(themeId)} is a built-in theme ID; a custom theme cannot shadow a built-in theme.`, 'themeId');
      }
      if (declared(themeId)) refuse(`Theme ${quoted(themeId)} already exists; choose another theme ID.`, 'themeId');
      const parentId = singleParent(command.parentId);
      catalog[themeId] = { parentId, tokens: {}, styles: {} };
      return {
        activeThemeId: themeId,
        catalog,
        announcement: `Created theme ${quoted(themeId)} inheriting from ${quoted(parentId)}; it is now active.`,
      };
    }
    case 'setThemeParent': {
      const declaration = editable(command.themeId);
      const parentId = singleParent(command.parentId);
      // Walk the proposed ancestry: reaching the edited theme again before a built-in closes a cycle.
      const chain = [command.themeId];
      let ancestor = parentId;
      while (!isBuiltInDesignerThemeId(ancestor)) {
        chain.push(ancestor);
        if (ancestor === command.themeId) {
          refuse(`Making ${quoted(parentId)} the parent of ${quoted(command.themeId)} would create an inheritance cycle: `
            + `${chain.join(' → ')}.`, 'parentId');
        }
        if (chain.length > Object.keys(catalog).length + 1) break;
        ancestor = catalog[ancestor]!.parentId;
      }
      declaration.parentId = parentId;
      return {
        activeThemeId: profile.activeThemeId,
        catalog,
        announcement: `${quoted(command.themeId)} now inherits from ${quoted(parentId)}.`,
      };
    }
    case 'setThemeToken': {
      const declaration = editable(command.themeId);
      const token = command.token;
      if (!(DESIGNER_SEMANTIC_TOKEN_KEYS as readonly string[]).includes(token)) {
        refuse(`Token ${quoted(String(token))} is not a published semantic token.`, 'token');
      }
      const key = token as DesignerSemanticTokenKey;
      if (command.value === null) {
        delete declaration.tokens[key];
        return {
          activeThemeId: profile.activeThemeId,
          catalog,
          announcement: `Cleared ${key} in ${quoted(command.themeId)}; it is inherited again.`,
        };
      }
      const reason = valueRefusal(key, describePlaygroundThemeFieldControl('token', key), command.value);
      if (reason !== null) refuse(reason, 'value');
      declaration.tokens[key] = command.value;
      return {
        activeThemeId: profile.activeThemeId,
        catalog,
        announcement: `Set ${key} to ${typeof command.value === 'number' ? command.value : quoted(command.value)} in ${quoted(command.themeId)}.`,
      };
    }
    case 'setThemeStyle': {
      const declaration = editable(command.themeId);
      if (!(DESIGNER_THEME_STYLE_REGIONS as readonly string[]).includes(command.region)) {
        refuse(`Style region ${quoted(String(command.region))} is not a published style region.`, 'region');
      }
      if (!(DESIGNER_THEME_STYLE_PROPERTIES as readonly string[]).includes(command.property)) {
        refuse(`Style property ${quoted(String(command.property))} is not a published style property.`, 'property');
      }
      const region = command.region as DesignerThemeStyleRegion;
      const property = command.property as DesignerThemeStyleProperty;
      const label = `${region} ${property}`;
      if (command.value === null) {
        const declared = declaration.styles[region];
        if (declared !== undefined) delete declared[property];
        return {
          activeThemeId: profile.activeThemeId,
          catalog,
          announcement: `Cleared ${label} in ${quoted(command.themeId)}.`,
        };
      }
      const reason = valueRefusal(property, describePlaygroundThemeFieldControl('style', property), command.value);
      if (reason !== null) refuse(reason, 'value');
      declaration.styles[region] = { ...declaration.styles[region], [property]: command.value };
      return {
        activeThemeId: profile.activeThemeId,
        catalog,
        announcement: `Set ${label} to ${typeof command.value === 'number' ? command.value : quoted(command.value)} in ${quoted(command.themeId)}.`,
      };
    }
  }
  return refuse('The theme command is not valid.', 'value');
};

/** The safe reason the profile contract gives for refusing a candidate, with an inheritance path when it has one. */
const contractRefusal = (error: unknown): ThemeAuthoringRefusal => {
  if (error instanceof DesignerThemeInheritanceError) {
    return new ThemeAuthoringRefusal(`${error.message} (${error.inheritancePath.join(' → ')})`, 'parentId');
  }
  if (error instanceof DesignerProfileValidationError) {
    return new ThemeAuthoringRefusal(`${error.message} (${error.code} at ${error.path})`, 'value');
  }
  return new ThemeAuthoringRefusal('The profile contract refused the theme edit.', 'value');
};

/**
 * Plans one theme command against the current portable profile. A refusal names the reason and the field before
 * anything is applied; an accepted plan is one complete candidate profile the contract has already accepted.
 */
export const planPlaygroundThemeAuthoringEdit = (
  profile: DesignerProfile,
  command: PlaygroundThemeAuthoringCommand,
): PlaygroundThemeAuthoringPlan => {
  const attempt = Object.hasOwn(ATTEMPTS, command?.kind ?? '') ? ATTEMPTS[command.kind] : 'edit the theme';
  try {
    const planned = planOne(profile, command);
    const themes = canonicalThemes(planned.catalog);
    const candidate: DesignerProfile = { ...profile, activeThemeId: planned.activeThemeId, themes };
    try {
      compileDesignerProfile(candidate);
    } catch (error) {
      throw contractRefusal(error);
    }
    const unchanged = planned.activeThemeId === profile.activeThemeId
      && JSON.stringify(themes) === JSON.stringify(canonicalThemes(catalogOf(profile)));
    return Object.freeze({ ok: true, profile: candidate, unchanged, announcement: planned.announcement, attempt });
  } catch (error) {
    const refusal = error instanceof ThemeAuthoringRefusal
      ? error
      : new ThemeAuthoringRefusal('The theme command is not valid.', 'value');
    return Object.freeze({
      ok: false,
      attempt,
      field: refusal.field,
      diagnostic: Object.freeze({
        schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
        id: JSON.stringify([PLAYGROUND_CANVAS_AUTHORING_REFUSED, 'theme', attempt, refusal.message]),
        code: PLAYGROUND_CANVAS_AUTHORING_REFUSED,
        severity: 'error',
        phase: 'profile',
        workflowPath: Object.freeze([]),
        sourcePath: Object.freeze(['$["themes"]']),
        safeMessage: refusal.message,
        safeDetails: Object.freeze({ command: attempt, field: refusal.field }),
      }) as DesignerDiagnostic,
    });
  }
};
