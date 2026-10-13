import {
  captureDesignerProfileJsonValue,
  DESIGNER_PROFILE_LIMITS,
  type DesignerProfileJsonPrimitive,
  type DesignerProfileJsonObject,
  type DesignerProfileJsonValue,
} from './designerProfile.js';
import {
  boundedCatalogString as boundedString,
  createCatalogBoundary,
  failProfileValidation as fail,
  profilePropertyPath as propertyPath,
} from './catalogBoundary.js';
import type { DesignerShapeDeclarations } from './designerShape.js';
import { snapshotProfileDataArray } from './profileBoundaryTraversal.js';

export const DESIGNER_NODE_RULE_MATCH_FIELDS = Object.freeze([
  'id',
  'key',
  'type',
  'displayType',
  'provider',
  'next',
  'rootStep',
] as const);

export const DESIGNER_NODE_RULE_RESULT_FIELDS = Object.freeze([
  'shapeId',
  'contentKey',
  'styleKey',
  'connectivityKey',
  'semanticRole',
] as const);

export const DESIGNER_NODE_RULE_PRECEDENCE = Object.freeze([
  'priority:desc',
  'specificity:desc',
  'declarationIndex:asc',
  'ruleId:asc',
] as const);

export type DesignerNodeRuleMatchField = typeof DESIGNER_NODE_RULE_MATCH_FIELDS[number];
export type DesignerNodeRuleExactValue = DesignerProfileJsonPrimitive;
export type DesignerNodeRuleMatcher = Readonly<Partial<
  Record<DesignerNodeRuleMatchField, DesignerNodeRuleExactValue>
>>;

export interface DesignerNodeClassification {
  readonly shapeId: string;
  readonly contentKey?: string;
  readonly styleKey?: string;
  readonly connectivityKey?: string;
  readonly semanticRole?: string;
}

export type DesignerNodeRuleProvenance = Readonly<{
  readonly ruleId: string;
  readonly matcherKind: 'simple' | 'jsonata';
  readonly priority: number;
  readonly specificity: number;
  readonly outcome: 'matched';
  readonly declarationIndex: number;
}>;

export interface DesignerNodeRuleUnsupportedField {
  readonly kind: 'field-unsupported';
  readonly field: string;
  readonly sourcePath: string;
}

export interface DesignerNodeRuleInvalidExactValue {
  readonly kind: 'matcher-invalid';
  readonly field: DesignerNodeRuleMatchField;
  readonly actualValueKind: 'array' | 'record';
  readonly sourcePath: string;
}

export type DesignerNodeRuleInvalidMatcher =
  | DesignerNodeRuleUnsupportedField
  | DesignerNodeRuleInvalidExactValue;

export interface DesignerJsonataClassifier {
  readonly language: 'jsonata';
  readonly expression: string;
}

interface DesignerNodeRuleCommon {
  readonly id: string;
  readonly enabled: boolean;
  readonly priority: number;
  readonly description?: string;
}

/** The closed portable simple-or-JSONata node-rule declaration grammar. */
export type DesignerNodeRuleDeclaration = DesignerNodeRuleCommon & (
  | Readonly<{
      readonly matcher: DesignerNodeRuleMatcher;
      readonly result: DesignerNodeClassification;
      readonly classifier?: never;
    }>
  | Readonly<{
      readonly classifier: DesignerJsonataClassifier;
      readonly matcher?: never;
      readonly result?: never;
    }>
);

interface CompiledDesignerNodeRuleCommon extends DesignerNodeRuleCommon {
  readonly declarationIndex: number;
}

/** Detached normalized rule plus compiler-only source and semantic-validation provenance. */
export type CompiledDesignerNodeRuleDeclaration = CompiledDesignerNodeRuleCommon & (
  | Readonly<{
      readonly kind: 'simple';
      readonly matcher: DesignerProfileJsonObject;
      readonly exactMatcher: DesignerNodeRuleMatcher;
      readonly result: DesignerNodeClassification;
      readonly invalidMatchers: readonly DesignerNodeRuleInvalidMatcher[];
      readonly classifier?: never;
    }>
  | Readonly<{
      readonly kind: 'jsonata';
      readonly classifier: DesignerJsonataClassifier;
      readonly matcher?: never;
      readonly exactMatcher?: never;
      readonly result?: never;
      readonly invalidMatchers?: never;
    }>
);

export type DesignerNodeRuleDeclarations = readonly DesignerNodeRuleDeclaration[];
export type CompiledDesignerNodeRuleDeclarations = readonly CompiledDesignerNodeRuleDeclaration[];
export type DesignerNodeRuleDiagnosticCode =
  | 'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED'
  | 'DESIGNER_NODE_RULE_MATCHER_INVALID'
  | 'DESIGNER_NODE_RULE_MULTI_MATCH'
  | 'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED'
  | 'DESIGNER_RULE_INPUT_REFLECTION_FAILED'
  | 'DESIGNER_JSONATA_SYNTAX_INVALID'
  | 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED'
  | 'DESIGNER_JSONATA_OUTPUT_INVALID'
  | 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED'
  | 'DESIGNER_JSONATA_TIMEOUT'
  | 'DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED'
  | 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE'
  | 'DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED'
  | 'DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED'
  | 'DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED';

const SIMPLE_DECLARATION_FIELDS = Object.freeze([
  'id',
  'enabled',
  'priority',
  'matcher',
  'result',
  'description',
] as const);
const JSONATA_DECLARATION_FIELDS = Object.freeze([
  'id',
  'enabled',
  'priority',
  'classifier',
  'description',
] as const);
const JSONATA_CLASSIFIER_FIELDS = Object.freeze(['language', 'expression'] as const);

const { reflection, record, keys, field, optionalField, assertFields } =
  /* @__PURE__ */ createCatalogBoundary('node rule');
const indexPath = (base: string, index: number): string => `${base}[${index}]`;


const exactValue = (value: unknown): value is DesignerNodeRuleExactValue =>
  value === null
  || typeof value === 'boolean'
  || typeof value === 'string'
  || (typeof value === 'number' && Number.isFinite(value));

const invalidValueKind = (
  value: unknown,
  path: string,
): DesignerNodeRuleInvalidExactValue['actualValueKind'] => {
  if (reflection.isArray(value, path)) return 'array';
  if (value !== null && typeof value === 'object') {
    const prototype = reflection.prototype(value, path);
    if (prototype === Object.prototype || prototype === null) return 'record';
  }
  return fail('DESIGNER_PROFILE_NON_JSON_VALUE', path, 'Expected an inert exact JSON scalar value.');
};

const validateMatcher = (
  value: unknown,
  path: string,
): Readonly<{
  readonly matcher: DesignerProfileJsonObject;
  readonly exactMatcher: DesignerNodeRuleMatcher;
  readonly invalidMatchers: readonly DesignerNodeRuleInvalidMatcher[];
}> => {
  const source = record(value, path);
  const matcherKeys = keys(source, path);
  if (matcherKeys.length === 0) {
    return fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      path,
      'Simple node rule matcher must contain at least one exact or invalid predicate.',
    );
  }
  const matcher = Object.create(null) as Record<string, DesignerProfileJsonValue>;
  const exactMatcher = Object.create(null) as Partial<
    Record<DesignerNodeRuleMatchField, DesignerNodeRuleExactValue>
  >;
  const invalidMatchers: DesignerNodeRuleInvalidMatcher[] = [];
  for (const key of matcherKeys) {
    const sourcePath = propertyPath(path, key);
    const candidate = captureDesignerProfileJsonValue(
      field(source, key, path),
      sourcePath,
    );
    matcher[key] = candidate;
    if (!DESIGNER_NODE_RULE_MATCH_FIELDS.includes(key as DesignerNodeRuleMatchField)) {
      invalidMatchers.push(Object.freeze({
        kind: 'field-unsupported',
        field: key,
        sourcePath,
      }));
      continue;
    }
    const matchField = key as DesignerNodeRuleMatchField;
    if (!exactValue(candidate)) {
      invalidMatchers.push(Object.freeze({
        kind: 'matcher-invalid',
        field: matchField,
        actualValueKind: invalidValueKind(candidate, sourcePath),
        sourcePath,
      }));
      continue;
    }
    exactMatcher[matchField] = candidate;
  }
  return Object.freeze({
    matcher: Object.freeze(matcher),
    exactMatcher: Object.freeze(exactMatcher),
    invalidMatchers: Object.freeze(invalidMatchers),
  });
};

const validateResult = (
  value: unknown,
  path: string,
  shapes: DesignerShapeDeclarations,
): DesignerNodeClassification => {
  const source = record(value, path);
  assertFields(source, path, DESIGNER_NODE_RULE_RESULT_FIELDS);
  const shapeId = boundedString(field(source, 'shapeId', path), propertyPath(path, 'shapeId'));
  if (!Object.prototype.hasOwnProperty.call(shapes, shapeId)) {
    fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      propertyPath(path, 'shapeId'),
      'Node rule result shapeId must reference a declared shape.',
    );
  }
  const result: {
    shapeId: string;
    contentKey?: string;
    styleKey?: string;
    connectivityKey?: string;
    semanticRole?: string;
  } = { shapeId };
  for (const key of DESIGNER_NODE_RULE_RESULT_FIELDS.slice(1)) {
    const candidate = optionalField(source, key, path);
    if (candidate.present) {
      const candidatePath = propertyPath(path, key);
      const normalized = boundedString(candidate.value, candidatePath);
      if (key === 'contentKey' && /^\s*$/u.test(normalized)) {
        fail(
          'DESIGNER_PROFILE_INVALID_INPUT',
          candidatePath,
          'Node rule result contentKey must be non-blank.',
        );
      }
      result[key] = normalized;
    }
  }
  return Object.freeze(result);
};
const utf8Bytes = (value: string, path: string): number => {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit <= 0x7f) bytes += 1;
    else if (unit <= 0x7ff) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) {
        return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expression must contain valid Unicode scalar values.');
      }
      bytes += 4;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expression must contain valid Unicode scalar values.');
    } else bytes += 3;
  }
  return bytes;
};

const validateJsonataClassifier = (
  value: unknown,
  path: string,
): Readonly<{ readonly classifier: DesignerJsonataClassifier; readonly sourceBytes: number }> => {
  const source = record(value, path);
  assertFields(source, path, JSONATA_CLASSIFIER_FIELDS);
  if (field(source, 'language', path) !== 'jsonata') {
    return fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      propertyPath(path, 'language'),
      'Dynamic node rule classifier language must be jsonata.',
    );
  }
  const expressionPath = propertyPath(path, 'expression');
  const expression = field(source, 'expression', path);
  if (typeof expression !== 'string' || expression.length === 0) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', expressionPath, 'JSONata expression must be a non-empty string.');
  }
  const sourceBytes = utf8Bytes(expression, expressionPath);
  if (sourceBytes > DESIGNER_PROFILE_LIMITS.maxExpressionBytes) {
    return fail(
      'DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED',
      expressionPath,
      'JSONata expression exceeds its fixed UTF-8 source limit.',
    );
  }
  return Object.freeze({
    classifier: Object.freeze({ language: 'jsonata' as const, expression }),
    sourceBytes,
  });
};

const captureRuleArray = (input: unknown, path: string): readonly unknown[] => {
  if (typeof input !== 'object' || input === null || !reflection.isArray(input, path)) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expected an ordinary node rule array.');
  }
  return snapshotProfileDataArray(input, path, reflection, 'node rule');
};

/** @internal Validates and normalizes the complete bounded simple-or-JSONata node-rule catalog. */
export const validateDesignerNodeRuleDeclarations = (
  input: unknown,
  shapes: DesignerShapeDeclarations,
): CompiledDesignerNodeRuleDeclarations => {
  const entries = captureRuleArray(input, '$["nodeRules"]');
  const seenIds = new Set<string>();
  const declarations: CompiledDesignerNodeRuleDeclaration[] = [];
  let jsonataRuleCount = 0;
  let totalExpressionBytes = 0;
  for (let declarationIndex = 0; declarationIndex < entries.length; declarationIndex += 1) {
    const path = indexPath('$["nodeRules"]', declarationIndex);
    const source = record(entries[declarationIndex], path);
    const classifierField = optionalField(source, 'classifier', path);
    assertFields(
      source,
      path,
      classifierField.present ? JSONATA_DECLARATION_FIELDS : SIMPLE_DECLARATION_FIELDS,
    );
    const id = boundedString(field(source, 'id', path), propertyPath(path, 'id'));
    if (seenIds.has(id)) {
      fail(
        'DESIGNER_PROFILE_INVALID_INPUT',
        propertyPath(path, 'id'),
        'Node rule IDs must be unique.',
      );
    }
    seenIds.add(id);
    const enabled = field(source, 'enabled', path);
    if (typeof enabled !== 'boolean') {
      fail('DESIGNER_PROFILE_INVALID_INPUT', propertyPath(path, 'enabled'), 'Node rule enabled must be boolean.');
    }
    const priority = field(source, 'priority', path);
    if (typeof priority !== 'number' || !Number.isSafeInteger(priority)) {
      fail(
        'DESIGNER_PROFILE_INVALID_INPUT',
        propertyPath(path, 'priority'),
        'Node rule priority must be a safe integer.',
      );
    }
    const description = optionalField(source, 'description', path);
    const common = {
      id,
      enabled,
      priority,
      ...(description.present
        ? { description: boundedString(description.value, propertyPath(path, 'description')) }
        : {}),
    };
    if (classifierField.present) {
      jsonataRuleCount += 1;
      if (jsonataRuleCount > DESIGNER_PROFILE_LIMITS.maxJsonataRules) {
        fail(
          'DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED',
          '$["nodeRules"]',
          'JSONata node rule catalog exceeds its fixed entry limit.',
        );
      }
      const normalized = validateJsonataClassifier(
        classifierField.value,
        propertyPath(path, 'classifier'),
      );
      if (normalized.sourceBytes > DESIGNER_PROFILE_LIMITS.maxTotalExpressionBytes - totalExpressionBytes) {
        fail(
          'DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED',
          '$["nodeRules"]',
          'Aggregate JSONata expression source exceeds its fixed UTF-8 limit.',
        );
      }
      totalExpressionBytes += normalized.sourceBytes;
      const declaration = { ...common, classifier: normalized.classifier };
      Object.defineProperties(declaration, {
        kind: { value: 'jsonata', enumerable: false },
        declarationIndex: { value: declarationIndex, enumerable: false },
      });
      declarations.push(Object.freeze(declaration) as CompiledDesignerNodeRuleDeclaration);
      continue;
    }

    const normalizedMatcher = validateMatcher(field(source, 'matcher', path), propertyPath(path, 'matcher'));
    const result = validateResult(field(source, 'result', path), propertyPath(path, 'result'), shapes);
    const declaration = {
      id: common.id,
      enabled: common.enabled,
      priority: common.priority,
      matcher: normalizedMatcher.matcher,
      result,
      ...(common.description === undefined ? {} : { description: common.description }),
    };
    Object.defineProperties(declaration, {
      kind: { value: 'simple', enumerable: false },
      declarationIndex: { value: declarationIndex, enumerable: false },
      exactMatcher: { value: normalizedMatcher.exactMatcher, enumerable: false },
      invalidMatchers: { value: normalizedMatcher.invalidMatchers, enumerable: false },
    });
    declarations.push(Object.freeze(declaration) as CompiledDesignerNodeRuleDeclaration);
  }

  if (declarations.length > 0) {
    if (!Object.prototype.hasOwnProperty.call(shapes, 'default')) {
      fail(
        'DESIGNER_PROFILE_INVALID_INPUT',
        '$["shapes"]["default"]',
        'Profiles with node rules must declare the default fallback shape.',
      );
    }
    const unknown = shapes.unknown;
    if (unknown === undefined || unknown.geometry !== 'rectangle' || unknown.sizing.mode !== 'fixed') {
      fail(
        'DESIGNER_PROFILE_INVALID_INPUT',
        '$["shapes"]["unknown"]',
        'Profiles with node rules must declare the fixed unknown rectangle fallback shape.',
      );
    }
  }
  return Object.freeze(declarations);
};
