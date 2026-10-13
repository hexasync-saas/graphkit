import {
  DESIGNER_PROFILE_LIMITS,
  type DesignerProfileJsonObject,
} from './designerProfile.js';
import {
  boundedCatalogString,
  createCatalogBoundary,
  failProfileValidation as fail,
  profilePropertyPath as propertyPath,
} from './catalogBoundary.js';
import { isDesignerThemePaint, type DesignerThemePaint } from './designerTheme.js';
import type { DesignerShapeDeclarations } from './designerShape.js';

export const DESIGNER_CONNECTIVITY_EDGE_PATHS = Object.freeze([
  'straight',
  'orthogonal',
  'rounded-orthogonal',
  'smooth-step',
  'bezier',
] as const);
export const DESIGNER_CONNECTIVITY_STROKES = Object.freeze([
  'solid',
  'dashed',
  'dotted',
  'dash-dot',
] as const);
export const DESIGNER_CONNECTIVITY_MARKER_FORMS = Object.freeze([
  'none',
  'closed-triangle',
  'open-chevron',
  'diamond',
  'circle',
  'bar',
] as const);
export const DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS = Object.freeze([
  'start',
  'end',
  'both',
] as const);
export const DESIGNER_CONNECTIVITY_HANDLE_FORMS = Object.freeze([
  'circle',
  'square',
  'diamond',
  'pill',
  'triangle',
] as const);
export const DESIGNER_CONNECTIVITY_RULE_PRECEDENCE = Object.freeze([
  'priority:desc',
  'endpointSpecificity:desc',
  'declarationIndex:asc',
  'ruleId:asc',
] as const);

export type DesignerConnectivityEdgePath = typeof DESIGNER_CONNECTIVITY_EDGE_PATHS[number];
export type DesignerConnectivityStroke = typeof DESIGNER_CONNECTIVITY_STROKES[number];
export type DesignerConnectivityMarkerForm = typeof DESIGNER_CONNECTIVITY_MARKER_FORMS[number];
export type DesignerConnectivityMarkerPlacement = typeof DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS[number];
export type DesignerConnectivityHandleForm = typeof DESIGNER_CONNECTIVITY_HANDLE_FORMS[number];

export interface DesignerConnectivitySelector {
  readonly sourceShapeId?: string;
  readonly targetShapeId?: string;
}

export interface DesignerConnectionAppearance {
  readonly color: DesignerThemePaint;
  readonly edge: Readonly<{
    readonly path: DesignerConnectivityEdgePath;
    readonly stroke: DesignerConnectivityStroke;
  }>;
  readonly marker: Readonly<{
    readonly form: DesignerConnectivityMarkerForm;
    readonly placement: DesignerConnectivityMarkerPlacement;
  }>;
  readonly sourceHandle: Readonly<{ readonly form: DesignerConnectivityHandleForm }>;
  readonly targetHandle: Readonly<{ readonly form: DesignerConnectivityHandleForm }>;
}

export interface DesignerConnectivityRuleDeclaration {
  readonly id: string;
  readonly enabled: boolean;
  readonly priority: number;
  readonly selector: DesignerConnectivitySelector;
  readonly appearance: DesignerConnectionAppearance;
  readonly description?: string;
}

export interface CompiledDesignerConnectivityRuleDeclaration
  extends DesignerConnectivityRuleDeclaration {
  readonly declarationIndex: number;
}

export type DesignerConnectivityRuleDeclarations = readonly DesignerConnectivityRuleDeclaration[];
export type CompiledDesignerConnectivityRuleDeclarations = readonly CompiledDesignerConnectivityRuleDeclaration[];

export interface DesignerConnectivityRuleProvenance extends DesignerProfileJsonObject {
  readonly ruleId: string;
  readonly priority: number;
  readonly endpointSpecificity: 1 | 2;
  readonly declarationIndex: number;
  readonly outcome: 'matched';
}

const DECLARATION_FIELDS = Object.freeze([
  'id', 'enabled', 'priority', 'selector', 'appearance', 'description',
] as const);
const SELECTOR_FIELDS = Object.freeze(['sourceShapeId', 'targetShapeId'] as const);
const APPEARANCE_FIELDS = Object.freeze([
  'color', 'edge', 'marker', 'sourceHandle', 'targetHandle',
] as const);
const EDGE_FIELDS = Object.freeze(['path', 'stroke'] as const);
const MARKER_FIELDS = Object.freeze(['form', 'placement'] as const);
const HANDLE_FIELDS = Object.freeze(['form'] as const);

const { record, field, optionalField, assertFields } =
  /* @__PURE__ */ createCatalogBoundary('connectivity rule');
const indexPath = (base: string, index: number): string => `${base}[${index}]`;

const boundedString = (value: unknown, path: string): string =>
  boundedCatalogString(value, path, true);

const enumValue = <T extends string>(
  value: unknown,
  values: readonly T[],
  path: string,
): T => {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Value is outside the closed connectivity vocabulary.');
  }
  return value as T;
};

const validateSelector = (
  value: unknown,
  path: string,
  shapes: DesignerShapeDeclarations,
): DesignerConnectivitySelector => {
  const source = record(value, path);
  assertFields(source, path, SELECTOR_FIELDS);
  const sourceShape = optionalField(source, 'sourceShapeId', path);
  const targetShape = optionalField(source, 'targetShapeId', path);
  if (!sourceShape.present && !targetShape.present) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'A connectivity selector must declare at least one endpoint.');
  }
  const sourceShapeId = sourceShape.present
    ? boundedString(sourceShape.value, propertyPath(path, 'sourceShapeId'))
    : undefined;
  const targetShapeId = targetShape.present
    ? boundedString(targetShape.value, propertyPath(path, 'targetShapeId'))
    : undefined;
  if (sourceShapeId !== undefined && !Object.prototype.hasOwnProperty.call(shapes, sourceShapeId)) {
    fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      propertyPath(path, 'sourceShapeId'),
      'Connectivity selector source shape must identify a declared shape.',
    );
  }
  if (targetShapeId !== undefined && !Object.prototype.hasOwnProperty.call(shapes, targetShapeId)) {
    fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      propertyPath(path, 'targetShapeId'),
      'Connectivity selector target shape must identify a declared shape.',
    );
  }
  return Object.freeze({
    ...(sourceShapeId === undefined ? {} : { sourceShapeId }),
    ...(targetShapeId === undefined ? {} : { targetShapeId }),
  });
};

const validateHandle = (
  value: unknown,
  path: string,
): Readonly<{ readonly form: DesignerConnectivityHandleForm }> => {
  const source = record(value, path);
  assertFields(source, path, HANDLE_FIELDS);
  return Object.freeze({
    form: enumValue(field(source, 'form', path), DESIGNER_CONNECTIVITY_HANDLE_FORMS, propertyPath(path, 'form')),
  });
};

const validateAppearance = (value: unknown, path: string): DesignerConnectionAppearance => {
  const source = record(value, path);
  assertFields(source, path, APPEARANCE_FIELDS);
  const colorPath = propertyPath(path, 'color');
  const color = field(source, 'color', path);
  if (typeof color !== 'string' || !isDesignerThemePaint(color)) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', colorPath, 'Connection color must be a portable DesignerThemePaint.');
  }

  const edgePath = propertyPath(path, 'edge');
  const edge = record(field(source, 'edge', path), edgePath);
  assertFields(edge, edgePath, EDGE_FIELDS);
  const markerPath = propertyPath(path, 'marker');
  const marker = record(field(source, 'marker', path), markerPath);
  assertFields(marker, markerPath, MARKER_FIELDS);

  return Object.freeze({
    color,
    edge: Object.freeze({
      path: enumValue(
        field(edge, 'path', edgePath),
        DESIGNER_CONNECTIVITY_EDGE_PATHS,
        propertyPath(edgePath, 'path'),
      ),
      stroke: enumValue(
        field(edge, 'stroke', edgePath),
        DESIGNER_CONNECTIVITY_STROKES,
        propertyPath(edgePath, 'stroke'),
      ),
    }),
    marker: Object.freeze({
      form: enumValue(
        field(marker, 'form', markerPath),
        DESIGNER_CONNECTIVITY_MARKER_FORMS,
        propertyPath(markerPath, 'form'),
      ),
      placement: enumValue(
        field(marker, 'placement', markerPath),
        DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
        propertyPath(markerPath, 'placement'),
      ),
    }),
    sourceHandle: validateHandle(
      field(source, 'sourceHandle', path),
      propertyPath(path, 'sourceHandle'),
    ),
    targetHandle: validateHandle(
      field(source, 'targetHandle', path),
      propertyPath(path, 'targetHandle'),
    ),
  });
};

/** @internal Validates and normalizes the complete bounded connectivity-rule catalog. */
export const validateDesignerConnectivityRuleDeclarations = (
  input: unknown,
  shapes: DesignerShapeDeclarations,
): CompiledDesignerConnectivityRuleDeclarations => {
  if (!Array.isArray(input)) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', '$["connectivityRules"]', 'Expected a connectivity rule array.');
  }
  if (input.length > DESIGNER_PROFILE_LIMITS.maxConnectivityRules) {
    return fail(
      'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      '$["connectivityRules"]',
      'Connectivity rule catalog exceeds its fixed entry limit.',
    );
  }

  const seenIds = new Set<string>();
  const declarations: CompiledDesignerConnectivityRuleDeclaration[] = [];
  for (let declarationIndex = 0; declarationIndex < input.length; declarationIndex += 1) {
    const path = indexPath('$["connectivityRules"]', declarationIndex);
    const source = record(input[declarationIndex], path);
    assertFields(source, path, DECLARATION_FIELDS);
    const id = boundedString(field(source, 'id', path), propertyPath(path, 'id'));
    if (seenIds.has(id)) {
      fail('DESIGNER_PROFILE_INVALID_INPUT', propertyPath(path, 'id'), 'Connectivity rule IDs must be unique.');
    }
    seenIds.add(id);
    const enabled = field(source, 'enabled', path);
    if (typeof enabled !== 'boolean') {
      fail('DESIGNER_PROFILE_INVALID_INPUT', propertyPath(path, 'enabled'), 'Connectivity rule enabled must be boolean.');
    }
    const priority = field(source, 'priority', path);
    if (typeof priority !== 'number' || !Number.isSafeInteger(priority)) {
      fail('DESIGNER_PROFILE_INVALID_INPUT', propertyPath(path, 'priority'), 'Connectivity rule priority must be a safe integer.');
    }
    const description = optionalField(source, 'description', path);
    const declaration = {
      id,
      enabled,
      priority,
      selector: validateSelector(
        field(source, 'selector', path),
        propertyPath(path, 'selector'),
        shapes,
      ),
      appearance: validateAppearance(field(source, 'appearance', path), propertyPath(path, 'appearance')),
      ...(description.present
        ? { description: boundedString(description.value, propertyPath(path, 'description')) }
        : {}),
    };
    Object.defineProperty(declaration, 'declarationIndex', {
      value: declarationIndex,
      enumerable: false,
    });
    declarations.push(Object.freeze(declaration) as CompiledDesignerConnectivityRuleDeclaration);
  }
  return Object.freeze(declarations);
};
