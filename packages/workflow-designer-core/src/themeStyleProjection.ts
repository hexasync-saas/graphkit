import {
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  isDesignerThemePaint,
  type DesignerThemeStyle,
  type DesignerThemeStyleRegion,
  type ResolvedDesignerTheme,
} from '@beehexa/workflow-designer-profile';

import {
  DESIGNER_THEME_NODE_CONTENT_REGIONS,
} from './themeStyleContract.js';
import type { ContentSlot, WorkflowRendererRoute } from './rendererScene.js';

/**
 * ⛔ WHY THIS MODULE EXISTS. `ResolvedDesignerTheme.styles` carried authored style regions all the
 * way to `scene.theme` and then stopped: every adapter projected visuals from `theme.tokens` alone,
 * so a profile that authored `themes.<id>.styles` was validated, frozen, published in the JSON
 * schema and rendered as if it had authored nothing. `visual-contract.md` nevertheless documented a
 * style cascade. This module is the one place that turns a published style region into the inline
 * style record the three adapters already apply, so the three stay in step by construction rather
 * than by three separate copies that drift.
 */

/**
 * The published style properties that project directly onto an inline style record, mapped to the
 * DOM/SVG camelCase property name. `shadow*` are absent on purpose: they compose into one
 * `boxShadow` and are handled separately below.
 */
export const STYLE_PROPERTY_TO_CSS: Readonly<Record<string, string>> = Object.freeze({
  backgroundColor: 'backgroundColor',
  borderColor: 'borderColor',
  borderStyle: 'borderStyle',
  borderWidth: 'borderWidth',
  color: 'color',
  fontFamily: 'fontFamily',
  fontSize: 'fontSize',
  fontStyle: 'fontStyle',
  fontWeight: 'fontWeight',
  lineHeight: 'lineHeight',
  opacity: 'opacity',
  strokeColor: 'stroke',
  strokeDashArray: 'strokeDasharray',
  strokeLineCap: 'strokeLinecap',
  strokeLineJoin: 'strokeLinejoin',
  strokeWidth: 'strokeWidth',
  textDecoration: 'textDecoration',
  textTransform: 'textTransform',
});

const EMPTY_PROJECTED_STYLE: Readonly<Record<string, string | number>> = Object.freeze({});

const SHADOW_PROPERTIES = Object.freeze([
  'shadowBlur',
  'shadowColor',
  'shadowOffsetX',
  'shadowOffsetY',
] as const);

/** Named coverage for the four inputs composed by projectShadow rather than mapped directly. */
export const STYLE_PROPERTY_COMPOSITIONS = Object.freeze({
  shadowBlur: Object.freeze({ helper: 'projectShadow', target: 'boxShadow' }),
  shadowColor: Object.freeze({ helper: 'projectShadow', target: 'boxShadow' }),
  shadowOffsetX: Object.freeze({ helper: 'projectShadow', target: 'boxShadow' }),
  shadowOffsetY: Object.freeze({ helper: 'projectShadow', target: 'boxShadow' }),
});

/**
 * Where the region's authored `color` lands.
 *
 * ⛔ It is NOT a constant of the region. A connection label is SVG `<text>` in the vanilla adapter —
 * `fill` wins and `color` is inert — but the same region reaches Vue/React Flow as a marker
 * descriptor whose paint key is literally `color`. The adapter knows which medium it is painting
 * into; this module must not guess.
 */
export type ThemeStylePaintTarget = 'color' | 'fill';

/**
 * The regions with shipped adapter consumers. Other regions remain resolved on the theme, with
 * their intended disposition and property restrictions recorded in the product contract.
 */
export const PROJECTED_THEME_STYLE_REGIONS: readonly DesignerThemeStyleRegion[] = Object.freeze([
  'canvas',
  'canvasGrid',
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
  'diagnosticError',
] as const);

const isProjectedProperty = (name: string): boolean =>
  Object.prototype.hasOwnProperty.call(STYLE_PROPERTY_TO_CSS, name);

let nodeContentRegions: Readonly<Partial<Record<DesignerThemeStyleRegion, true>>> | undefined;
const isNodeContentRegion = (region: DesignerThemeStyleRegion): boolean => {
  if (nodeContentRegions === undefined) {
    // Resolve product metadata lazily: the contract imports projection coverage metadata.
    const regions: Partial<Record<DesignerThemeStyleRegion, true>> = {};
    for (const name in DESIGNER_THEME_NODE_CONTENT_REGIONS) {
      if (!Object.prototype.hasOwnProperty.call(DESIGNER_THEME_NODE_CONTENT_REGIONS, name)) continue;
      regions[DESIGNER_THEME_NODE_CONTENT_REGIONS[
        name as keyof typeof DESIGNER_THEME_NODE_CONTENT_REGIONS
      ]] = true;
    }
    nodeContentRegions = Object.freeze(regions);
  }
  return nodeContentRegions[region] === true;
};

const projectShadow = (style: DesignerThemeStyle): string | undefined => {
  const authored = SHADOW_PROPERTIES.some(property =>
    Object.prototype.hasOwnProperty.call(style, property));
  if (!authored) return undefined;
  if (style.shadowColor === 'none') return 'none';
  const offsetX = style.shadowOffsetX ?? 0;
  const offsetY = style.shadowOffsetY ?? 0;
  const blur = style.shadowBlur ?? 0;
  const color = style.shadowColor ?? 'currentColor';
  return `${offsetX}px ${offsetY}px ${blur}px ${String(color)}`;
};

/**
 * Projects ONE authored style region onto an inline style record.
 *
 * Returns the empty frozen record when the theme chain authored nothing for the region, which is
 * what every profile that predates style support does — so overlaying this on a token-derived base
 * is a no-op for them, by construction.
 */
export const projectDesignerThemeStyleRegion = (
  theme: ResolvedDesignerTheme,
  region: DesignerThemeStyleRegion,
  paintTarget: ThemeStylePaintTarget = 'color',
): Readonly<Record<string, string | number>> => {
  const style = theme.styles[region];
  if (style === undefined) return EMPTY_PROJECTED_STYLE;
  const paintAsFill = paintTarget === 'fill';
  const projected: Record<string, string | number> = {};
  for (const property of DESIGNER_THEME_STYLE_PROPERTIES) {
    if (!isProjectedProperty(property)) continue;
    const value = style[property];
    if (value === undefined) continue;
    const cssName = property === 'color' && paintAsFill
      ? 'fill'
      : STYLE_PROPERTY_TO_CSS[property]!;
    // Vue does not infer px for numeric HTML lengths; content records are portable CSS.
    projected[cssName] = typeof value === 'number'
      && (cssName === 'borderWidth' || cssName === 'fontSize')
      && isNodeContentRegion(region)
      ? `${value}px`
      : value === 'none'
        && (cssName === 'color' || cssName === 'backgroundColor' || cssName === 'borderColor')
        ? 'transparent'
        : value as string | number;
  }
  const boxShadow = projectShadow(style);
  if (boxShadow !== undefined) projected.boxShadow = boxShadow;
  if (Object.keys(projected).length === 0) return EMPTY_PROJECTED_STYLE;
  return Object.freeze(projected);
};

export type DesignerThemeNodeContentStyles = Readonly<
  Partial<Record<ContentSlot, Readonly<Record<string, string | number>>>>
>;

/** Project once per scene and share these immutable records across every node. */
export const projectDesignerThemeNodeContentStyles = (
  theme: ResolvedDesignerTheme,
): DesignerThemeNodeContentStyles => {
  const projected: Partial<Record<ContentSlot, Readonly<Record<string, string | number>>>> = {};
  for (const name in DESIGNER_THEME_NODE_CONTENT_REGIONS) {
    if (!Object.prototype.hasOwnProperty.call(DESIGNER_THEME_NODE_CONTENT_REGIONS, name)) continue;
    const slot = name as keyof typeof DESIGNER_THEME_NODE_CONTENT_REGIONS;
    projected[slot] = projectDesignerThemeStyleRegion(
      theme, DESIGNER_THEME_NODE_CONTENT_REGIONS[slot], 'color',
    );
  }
  return Object.freeze(projected);
};

type RestrictedRegion = 'canvasGrid' | 'connectionMarker' | 'selection' | 'focus';
const restrictedProperties: Partial<Record<RestrictedRegion, Readonly<Partial<Record<keyof DesignerThemeStyle, true>>>>> = {};

const admittedProperty = <Property extends keyof DesignerThemeStyle>(
  style: DesignerThemeStyle | undefined,
  region: RestrictedRegion,
  property: Property,
): DesignerThemeStyle[Property] | undefined => {
  if (style === undefined) return undefined;
  let properties = restrictedProperties[region];
  if (properties === undefined) {
    // Lazy lookup avoids reading contract metadata during the module's import cycle.
    const admitted: Partial<Record<keyof DesignerThemeStyle, true>> = {};
    for (const disposition of DESIGNER_THEME_STYLE_REGION_DISPOSITIONS) {
      if (disposition.region !== region || disposition.disposition !== 'projecting') continue;
      for (const name of disposition.properties === 'all'
        ? DESIGNER_THEME_STYLE_PROPERTIES : disposition.properties) admitted[name] = true;
      break;
    }
    properties = Object.freeze(admitted);
    restrictedProperties[region] = properties;
  }
  return properties[property] === true ? style[property] : undefined;
};

export type DesignerThemeOutlineStyle = Readonly<{
  outlineColor: string;
  outlineStyle: string;
  outlineWidth: string;
  opacity: number;
}>;

/** Shared per-scene records consumed by interaction-last node and route helpers. */
export interface DesignerThemeInteractionStyles {
  readonly selection: DesignerThemeOutlineStyle;
  readonly focus: DesignerThemeOutlineStyle;
}

/** Authored interaction inputs, restricted by product metadata, with independent defaults. */
export const projectDesignerThemeOutline = (
  theme: ResolvedDesignerTheme,
  region: 'selection' | 'focus',
): DesignerThemeOutlineStyle => {
  const style = theme.styles[region];
  const focused = region === 'focus';
  const color = String(admittedProperty(style, region, 'borderColor')
    ?? theme.tokens[focused ? 'focus.outline' : 'selection.outline']);
  return Object.freeze({
    outlineColor: color === 'none' ? 'transparent' : color,
    outlineStyle: admittedProperty(style, region, 'borderStyle')
      ?? (focused ? theme.tokens['focus.ringStyle'] : 'solid'),
    outlineWidth: `${admittedProperty(style, region, 'borderWidth') ?? (focused ? 3 : 2)}px`,
    opacity: admittedProperty(style, region, 'opacity') ?? 1,
  });
};

export interface DesignerThemeDiagnosticErrorStyle {
  readonly stroke: string;
  readonly circleFill: string;
  readonly labelFill: string;
  readonly strokeWidth?: number;
}

/** Paint the existing error decoration; width applies only to its connector line. */
export const projectDesignerThemeDiagnosticError = (
  theme: ResolvedDesignerTheme,
): DesignerThemeDiagnosticErrorStyle => {
  const style = theme.styles.diagnosticError;
  return Object.freeze({
    stroke: String(style?.borderColor ?? theme.tokens['diagnostic.error.border']),
    circleFill: String(style?.backgroundColor ?? theme.tokens['diagnostic.error.background']),
    labelFill: String(style?.color ?? theme.tokens['diagnostic.error.text']),
    ...(style?.strokeWidth === undefined ? {} : { strokeWidth: style.strokeWidth }),
  });
};

/** Multiply existing paint alpha without changing the validated paint vocabulary. */
const attenuateGridPaint = (paint: string, opacity: number): string => {
  if (paint === 'none' || paint === 'transparent') return 'transparent';
  if (opacity === 1) return paint;
  // Keep currentColor live: it must resolve against the actual canvas foreground in the browser.
  if (paint === 'currentColor') {
    return `color-mix(in srgb, currentColor ${opacity * 100}%, transparent)`;
  }
  if (paint.startsWith('#')) {
    const hex = paint.slice(1);
    // Decode packed nibbles/bytes once; no expansion arrays or per-channel string copies.
    const packed = Number.parseInt(hex, 16);
    const bits = hex.length <= 4 ? 4 : 8;
    const mask = bits === 4 ? 15 : 255;
    const scale = bits === 4 ? 17 : 1;
    const alphaBits = hex.length === 4 || hex.length === 8 ? bits : 0;
    const red = ((packed >>> (alphaBits + 2 * bits)) & mask) * scale;
    const green = ((packed >>> (alphaBits + bits)) & mask) * scale;
    const blue = ((packed >>> alphaBits) & mask) * scale;
    const alpha = alphaBits === 0 ? 1 : (packed & mask) / mask;
    return `rgba(${red}, ${green}, ${blue}, ${alpha * opacity})`;
  }
  const opening = paint.indexOf('(');
  const name = paint.slice(0, opening);
  const body = paint.slice(opening + 1, -1);
  const commaSeparated = body.includes(',');
  const components = body.trim().split(commaSeparated ? /\s*,\s*/ : /\s*\/\s*/);
  const authoredAlpha = components.length === (commaSeparated ? 4 : 2) ? components.pop()! : '1';
  // CSS clamps alpha before compositing, including percentage alpha.
  const alpha = Math.min(1, Math.max(0,
    Number.parseFloat(authoredAlpha) / (authoredAlpha.endsWith('%') ? 100 : 1)));
  const baseName = name.startsWith('rgb') ? 'rgb' : 'hsl';
  return commaSeparated
    ? `${baseName}a(${components.join(', ')}, ${alpha * opacity})`
    : `${baseName}(${components[0]} / ${alpha * opacity})`;
};

/** Compose only dot paint/radius; grid opacity never becomes canvas opacity. */
export const projectDesignerThemeCanvasGrid = (
  theme: ResolvedDesignerTheme,
): Readonly<Record<string, string | number>> => {
  const style = theme.styles.canvasGrid;
  const authoredColor = admittedProperty(style, 'canvasGrid', 'color');
  const opacity = admittedProperty(style, 'canvasGrid', 'opacity');
  const radius = admittedProperty(style, 'canvasGrid', 'borderWidth') ?? 1;
  const paint = String(authoredColor ?? theme.tokens['canvas.grid.dot']);
  if (!isDesignerThemePaint(paint)) return EMPTY_PROJECTED_STYLE;
  const color = authoredColor === undefined && opacity === undefined
    ? paint
    : attenuateGridPaint(paint, opacity ?? 1);
  return Object.freeze({
    backgroundImage: `radial-gradient(${color} ${radius}px, transparent ${radius}px)`,
    backgroundSize: '16px 16px',
  });
};

export interface DesignerThemeConnectionMarkerStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth?: number;
  readonly opacity?: number;
}

/** Rule paint wins only for a real match; fallback appearance is not a rule winner. */
export const projectDesignerThemeConnectionMarker = (
  theme: ResolvedDesignerTheme,
  route: Pick<WorkflowRendererRoute, 'connectionAppearance' | 'connectionTrace'>,
): DesignerThemeConnectionMarkerStyle => {
  const style = theme.styles.connectionMarker;
  const fallback = route.connectionAppearance.color;
  const matched = route.connectionTrace.winner !== null;
  const projected: { fill: string; stroke: string; strokeWidth?: number; opacity?: number } = {
    fill: String(matched ? fallback : admittedProperty(style, 'connectionMarker', 'color') ?? fallback),
    stroke: String(matched ? fallback : admittedProperty(style, 'connectionMarker', 'strokeColor') ?? fallback),
  };
  const width = admittedProperty(style, 'connectionMarker', 'strokeWidth');
  const opacity = admittedProperty(style, 'connectionMarker', 'opacity');
  if (width !== undefined) projected.strokeWidth = width;
  if (opacity !== undefined) projected.opacity = opacity;
  return Object.freeze(projected);
};
