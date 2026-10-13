import {
  assertProfileFields,
  createProfileRecordBoundary,
  createProfileReflectionBoundary,
  failProfileValidation as fail,
  freezeProfileSnapshot as deepFreeze,
  profilePropertyPath as propertyPath,
  sortedProfileKeys,
} from './profileBoundaryTraversal.js';
import { qaPipelineObserver, endQaPipelinePhase } from './qaPipelineObservation.js';
import {
  isBuiltInDesignerThemeId,
  validateDesignerThemeDeclarations,
  type DesignerThemeDeclarations,
} from './designerTheme.js';
import {
  validateDesignerShapeDeclarations,
  type DesignerShapeDeclarations,
} from './designerShape.js';
import {
  validateDesignerNodeRuleDeclarations,
  type CompiledDesignerNodeRuleDeclarations,
  type DesignerNodeRuleDeclarations,
} from './designerNodeRule.js';
import {
  validateDesignerConnectivityRuleDeclarations,
  type CompiledDesignerConnectivityRuleDeclarations,
  type DesignerConnectivityRuleDeclarations,
} from './designerConnectivityRule.js';
import type { DesignerDiagnosticCatalogCode } from './designerDiagnosticCatalog.js';
import { DESIGNER_THEME_STYLE_REGION_DISPOSITIONS } from './designerThemeStyleDisposition.js';

import {
  DESIGNER_PROFILE_SCHEMA_VERSION,
  DESIGNER_COMPILER_PROTOCOL_VERSION,
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
} from './protocolVersions.js';

export const DESIGNER_PROFILE_LIMITS = Object.freeze({
  schemaVersion: 1,
  maxYamlBytes: 2 * 1024 * 1024,
  maxDepth: 32,
  maxItems: 50_000,
  maxStringLength: 16_384,
  maxThemes: 64,
  maxShapes: 256,
  maxNodeRules: 2_048,
  maxConnectivityRules: 2_048,
  maxJsonataRules: 256,
  maxExpressionBytes: 16 * 1024,
  maxTotalExpressionBytes: 256 * 1024,
  maxRuleInputSnapshotBytes: 256 * 1024,
  maxRuleInputSnapshotDepth: 16,
  maxRuleInputSnapshotItems: 4_096,
  maxClassificationOperations: 65_536,
  maxClassificationAllocations: 65_536,
  maxConnectivityOperations: 65_536,
  maxConnectivityTraceAllocations: 32_768,
  maxDiagnosticDetailReferences: 16_384,
  maxSampleWorkflows: 50_000,
  maxDiagnostics: 4_096,
} as const);

/** @internal Shared by profile/theme boundaries; intentionally not re-exported from the package root. */
export const hasLoneUtf16Surrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true;
    }
  }
  return false;
};

export type DesignerProfileJsonPrimitive = null | boolean | number | string;
export type DesignerProfileJsonValue =
  | DesignerProfileJsonPrimitive
  | readonly DesignerProfileJsonValue[]
  | DesignerProfileJsonObject;
export type DesignerProfileJsonObject = Readonly<{
  [key: string]: DesignerProfileJsonValue;
}>;

export interface DesignerProfileMetadata {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
}

/** Portable visual policy. Workflow semantics and per-workflow design state remain separate. */
export interface DesignerProfile {
  readonly schemaVersion: typeof DESIGNER_PROFILE_SCHEMA_VERSION;
  readonly metadata: DesignerProfileMetadata;
  readonly activeThemeId: string;
  readonly themes: DesignerThemeDeclarations;
  readonly fallbackContentKey?: string;
  readonly tokens: DesignerProfileJsonObject;
  readonly shapes: DesignerShapeDeclarations;
  readonly nodeRules: DesignerNodeRuleDeclarations;
  readonly connectivityRules: DesignerConnectivityRuleDeclarations;
  readonly canvas: DesignerProfileJsonObject;
  readonly sampleWorkflows: readonly DesignerProfileJsonObject[];
}

/** A detached, deeply immutable v1 snapshot safe for compiler consumption. */
export type CompiledDesignerProfile = Omit<
  DesignerProfile,
  'nodeRules' | 'connectivityRules'
> & Readonly<{
  readonly nodeRules: CompiledDesignerNodeRuleDeclarations;
  readonly connectivityRules: CompiledDesignerConnectivityRuleDeclarations;
}>;

export type DesignerProfileValidationErrorCode =
  | 'DESIGNER_PROFILE_INVALID_INPUT'
  | 'DESIGNER_PROFILE_MISSING_FIELD'
  | 'DESIGNER_PROFILE_UNKNOWN_FIELD'
  | 'DESIGNER_PROFILE_VERSION_UNSUPPORTED'
  | 'DESIGNER_PROFILE_ACCESSOR_VALUE'
  | 'DESIGNER_PROFILE_NON_PLAIN_VALUE'
  | 'DESIGNER_PROFILE_NON_JSON_VALUE'
  | 'DESIGNER_PROFILE_CYCLIC_VALUE'
  | 'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED'
  | 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED'
  | 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED'
  | 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED'
  | 'DESIGNER_PROFILE_REFLECTION_FAILED'
  | 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED'
  | 'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY'
  | 'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED'
  | 'DESIGNER_PROFILE_THEME_UNSUPPORTED'
  | 'DESIGNER_PROFILE_THEME_PARENT_MISSING'
  | 'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE'
  | 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE'
  | 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN'
  | 'DESIGNER_PROFILE_YAML_MALFORMED'
  | 'DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN'
  | 'DESIGNER_PROFILE_YAML_TAG_FORBIDDEN'
  | 'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED'
  | 'DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID'
  | 'DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED'
  | 'DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED'
  | 'DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED';

export class DesignerProfileValidationError extends TypeError {
  override readonly cause: unknown;

  constructor(
    readonly code: DesignerProfileValidationErrorCode,
    readonly path: string,
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = 'DesignerProfileValidationError';
    this.cause = cause;
  }
}

export type DesignerThemeInheritanceErrorCode = Extract<
  DesignerProfileValidationErrorCode,
  | 'DESIGNER_PROFILE_THEME_PARENT_MISSING'
  | 'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE'
  | 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE'
>;

export class DesignerThemeInheritanceError extends DesignerProfileValidationError {
  readonly involvedThemeIds: readonly string[];
  readonly inheritancePath: readonly string[];

  constructor(
    code: DesignerThemeInheritanceErrorCode,
    path: string,
    message: string,
    involvedThemeIds: readonly string[],
    inheritancePath: readonly string[],
  ) {
    super(code, path, message);
    this.name = 'DesignerThemeInheritanceError';
    this.involvedThemeIds = Object.freeze([...involvedThemeIds]);
    this.inheritancePath = Object.freeze([...inheritancePath]);
  }
}

export type DesignerDiagnosticCode =
  | DesignerDiagnosticCatalogCode
  | (string & {});

export type DesignerDiagnosticPhase =
  | 'compatibility'
  | 'profile'
  | 'workflow'
  | 'layout'
  | 'routing'
  | 'readability';

export interface DesignerDiagnostic {
  readonly schemaVersion: typeof DESIGNER_DIAGNOSTIC_SCHEMA_VERSION;
  readonly id: string;
  readonly code: DesignerDiagnosticCode;
  readonly severity: 'error' | 'warning';
  readonly phase: DesignerDiagnosticPhase;
  readonly workflowPath: readonly string[];
  readonly sourceStepIdentity?: string;
  readonly sourcePath?: readonly string[];
  readonly routeId?: string;
  readonly targetIdentity?: string;
  readonly readerId?: string;
  readonly safeMessage: string;
  readonly safeDetails: Readonly<Record<string, DesignerProfileJsonValue>>;
}

export interface DesignerRegistrationAdapter {
  readonly id: string;
  readonly protocolVersion: number;
  readonly capabilities: readonly string[];
}

export interface DesignerRegistration {
  readonly hostId: string;
  readonly routeId: string;
  readonly protocolVersion: number;
  readonly adapter: DesignerRegistrationAdapter;
}

export interface DesignerProtocolCompatibilityDescriptor {
  readonly hostId: string;
  readonly routeId: string;
  readonly registrationProtocolVersion: unknown;
  readonly adapterId: string;
  readonly adapterProtocolVersion: unknown;
  readonly inputIndex: number;
}

type MutableJsonValue =
  | DesignerProfileJsonPrimitive
  | MutableJsonValue[]
  | { [key: string]: MutableJsonValue };
type ReadState = {
  items: number;
  readonly active: WeakSet<object>;
};

const ROOT_FIELDS = [
  'schemaVersion',
  'metadata',
  'activeThemeId',
  'fallbackContentKey',
  'themes',
  'tokens',
  'shapes',
  'nodeRules',
  'connectivityRules',
  'canvas',
  'sampleWorkflows',
] as const;
const METADATA_FIELDS = ['id', 'name', 'description'] as const;

const profileReflection = createProfileReflectionBoundary('Designer profile input could not be inspected.');
const profileKeyPolicy = {
  reflection: profileReflection,
  symbolMessage: 'Symbol keys are not JSON-safe.',
  stringMessage: 'Record key exceeds its fixed length limit.',
};
const indexPath = (base: string, index: number): string => `${base}[${index}]`;

const { record: ordinaryRecord, descriptor: dataDescriptor, field: dataField, optionalField: optionalDataField } =
  createProfileRecordBoundary({
    reflection: profileReflection,
    recordMessage: 'Expected an ordinary record.',
    accessorMessage: 'Accessors are not supported.',
    enumerableMessage: 'Fields must be enumerable.',
    missingMessage: 'Required field is missing.',
  });


const ownStringKeys = (
  record: object,
  path: string,
  maxKeyCount: number = DESIGNER_PROFILE_LIMITS.maxItems,
  overflowCode: DesignerProfileValidationErrorCode = 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
  overflowMessage = 'Designer profile record exceeds its fixed key-count limit.',
): readonly string[] => {
  return sortedProfileKeys(record, path, profileKeyPolicy, maxKeyCount, overflowCode, overflowMessage);
};
type RecordCaptureLimit = Readonly<{
  readonly maxKeyCount: number;
  readonly overflowCode: DesignerProfileValidationErrorCode;
  readonly overflowMessage: string;
}>;
const THEME_CAPTURE_LIMIT: RecordCaptureLimit = Object.freeze({
  maxKeyCount: DESIGNER_PROFILE_LIMITS.maxThemes,
  overflowCode: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
  overflowMessage: 'Theme catalog exceeds its fixed entry limit.',
});
const SHAPE_CAPTURE_LIMIT: RecordCaptureLimit = Object.freeze({
  maxKeyCount: DESIGNER_PROFILE_LIMITS.maxShapes,
  overflowCode: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
  overflowMessage: 'Shape catalog exceeds its fixed entry limit.',
});

const assertKnownFields = (
  record: Record<string, unknown>,
  path: string,
  allowed: readonly string[],
): void => {
  assertProfileFields(
    record, path, ownStringKeys(record, path), allowed, dataField,
    'Field is not part of DesignerProfile v1.', profileKeyPolicy.symbolMessage,
  );
};

const tick = (state: ReadState, path: string): void => {
  state.items += 1;
  if (state.items > DESIGNER_PROFILE_LIMITS.maxItems) {
    fail(
      'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
      path,
      'Designer profile exceeds its fixed decoded-item limit.',
    );
  }
};

const JSONATA_NODE_RULE_EXPRESSION_PATH =
  /^\$\["nodeRules"\]\[(?:0|[1-9]\d*)\]\["classifier"\]\["expression"\]$/u;

const captureJson = (
  value: unknown,
  path: string,
  depth: number,
  state: ReadState,
  recordCaptureLimit?: RecordCaptureLimit,
): MutableJsonValue => {
  tick(state, path);
  if (depth > DESIGNER_PROFILE_LIMITS.maxDepth) {
    return fail(
      'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED',
      path,
      'Designer profile exceeds its fixed nesting-depth limit.',
    );
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return fail('DESIGNER_PROFILE_NON_JSON_VALUE', path, 'Numbers must be finite.');
    }
    return value;
  }
  if (typeof value === 'string') {
    const jsonataExpression = JSONATA_NODE_RULE_EXPRESSION_PATH.test(path);
    if (value.length > DESIGNER_PROFILE_LIMITS.maxStringLength && !jsonataExpression) {
      return fail(
        'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
        path,
        'String exceeds its fixed length limit.',
      );
    }
    return value;
  }
  if (typeof value !== 'object') {
    return fail('DESIGNER_PROFILE_NON_JSON_VALUE', path, 'Expected a JSON-safe value.');
  }
  if (state.active.has(value)) {
    return fail('DESIGNER_PROFILE_CYCLIC_VALUE', path, 'Cyclic values are not supported.');
  }
  state.active.add(value);
  try {
    const isArray = profileReflection.isArray(value, path);
    const prototype = profileReflection.prototype(value, path);
    if (isArray) {
      if (prototype !== Array.prototype) {
        return fail('DESIGNER_PROFILE_NON_PLAIN_VALUE', path, 'Expected an ordinary array.');
      }
      const lengthDescriptor = profileReflection.descriptor(value, 'length', propertyPath(path, 'length'));
      const length = lengthDescriptor !== undefined && 'value' in lengthDescriptor
        ? lengthDescriptor.value
        : undefined;
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
        return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Array length is invalid.');
      }
      if (length > DESIGNER_PROFILE_LIMITS.maxItems - state.items) {
        return fail(
          'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
          path,
          'Designer profile exceeds its fixed decoded-item limit.',
        );
      }
      const keys = ownStringKeys(value, path, DESIGNER_PROFILE_LIMITS.maxItems + 1);
      for (const key of keys) {
        if (key === 'length') continue;
        if (!/^(?:0|[1-9]\d*)$/.test(key)) {
          return fail('DESIGNER_PROFILE_NON_JSON_VALUE', path, 'Arrays cannot contain named fields.');
        }
        const index = Number(key);
        if (!Number.isSafeInteger(index) || index >= length || String(index) !== key) {
          return fail(
            'DESIGNER_PROFILE_NON_JSON_VALUE',
            propertyPath(path, key),
            'Arrays may contain only canonical indices below their length.',
          );
        }
      }
      const output = new Array<MutableJsonValue>(length);
      for (let index = 0; index < length; index += 1) {
        const descriptor = profileReflection.descriptor(value, String(index), indexPath(path, index));
        if (descriptor === undefined || !('value' in descriptor) || descriptor.enumerable !== true) {
          return fail(
            descriptor !== undefined && !('value' in descriptor)
              ? 'DESIGNER_PROFILE_ACCESSOR_VALUE'
              : 'DESIGNER_PROFILE_NON_JSON_VALUE',
            indexPath(path, index),
            'Arrays must be dense enumerable data arrays.',
          );
        }
        output[index] = captureJson(descriptor.value, indexPath(path, index), depth + 1, state);
      }
      return output;
    }
    if (prototype !== Object.prototype && prototype !== null) {
      return fail('DESIGNER_PROFILE_NON_PLAIN_VALUE', path, 'Expected an ordinary record.');
    }
    const output = Object.create(null) as { [key: string]: MutableJsonValue };
    const recordKeys = ownStringKeys(
      value,
      path,
      recordCaptureLimit?.maxKeyCount,
      recordCaptureLimit?.overflowCode,
      recordCaptureLimit?.overflowMessage,
    );
    for (const key of recordKeys) {
      const childPath = propertyPath(path, key);
      // JSON capture historically reports a vanished enumerated property as an accessor.
      const candidate = dataDescriptor(value, key, path);
      if (candidate === undefined) {
        return fail('DESIGNER_PROFILE_ACCESSOR_VALUE', childPath, 'Accessors are not supported.');
      }
      output[key] = captureJson(candidate.value, childPath, depth + 1, state);
    }
    return output;
  } finally {
    state.active.delete(value);
  }
};

const captureRecord = (
  value: unknown,
  path: string,
  state: ReadState,
  recordCaptureLimit?: RecordCaptureLimit,
): { [key: string]: MutableJsonValue } => {
  const captured = captureJson(value, path, 1, state, recordCaptureLimit);
  if (captured === null || typeof captured !== 'object' || Array.isArray(captured)) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expected an ordinary record.');
  }
  return captured as { [key: string]: MutableJsonValue };
};

const captureRecordArray = (
  value: unknown,
  path: string,
  limit: number,
  state: ReadState,
): { [key: string]: MutableJsonValue }[] => {
  const captured = captureJson(value, path, 1, state);
  if (!Array.isArray(captured)) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expected an ordinary array.');
  }
  if (captured.length > limit) {
    return fail(
      'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path,
      'Collection exceeds its fixed entry limit.',
    );
  }
  for (let index = 0; index < captured.length; index += 1) {
    const item = captured[index];
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return fail(
        'DESIGNER_PROFILE_INVALID_INPUT',
        indexPath(path, index),
        'Expected an ordinary record.',
      );
    }
  }
  return captured as { [key: string]: MutableJsonValue }[];
};
const preflightRecordArrayLimit = (
  value: unknown,
  path: string,
  limit: number,
  collectionName: string,
): void => {
  if (!profileReflection.isArray(value, path)) return;
  const lengthDescriptor = profileReflection.descriptor(value as object, 'length', propertyPath(path, 'length'));
  const length = lengthDescriptor !== undefined && 'value' in lengthDescriptor
    ? lengthDescriptor.value
    : undefined;
  if (typeof length === 'number' && Number.isSafeInteger(length) && length > limit) {
    fail(
      'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path,
      `${collectionName} exceeds its fixed entry limit.`,
    );
  }
};


const boundedString = (value: unknown, path: string): string => {
  if (typeof value !== 'string' || value.length === 0) {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expected a non-empty string.');
  }
  if (value.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
    return fail('DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED', path, 'String exceeds its fixed length limit.');
  }
  return value;
};

const boundedSemanticKey = (value: unknown, path: string): string => {
  const key = boundedString(value, path);
  if (key.trim().length === 0 || hasLoneUtf16Surrogate(key)) {
    return fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      path,
      'Semantic content keys must be non-blank valid-Unicode strings.',
    );
  }
  return key;
};

/** @internal Descriptor-safe inert capture used by closed profile sub-catalog validators. */
export const captureDesignerProfileJsonValue = (
  value: unknown,
  path: string,
): DesignerProfileJsonValue => deepFreeze(captureJson(
  value,
  path,
  1,
  { items: 0, active: new WeakSet<object>() },
));


/** Internal boundary preflight shared by direct compilation and YAML precedence handling. */
export const preflightDesignerProfileSchemaVersion = (
  input: unknown,
): Record<string, unknown> => {
  const root = ordinaryRecord(input, '$');
  const schemaVersion = dataField(root, 'schemaVersion', '$');
  if (schemaVersion !== DESIGNER_PROFILE_SCHEMA_VERSION) {
    fail(
      'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
      '$["schemaVersion"]',
      `DesignerProfile schema version must be ${DESIGNER_PROFILE_SCHEMA_VERSION}.`,
    );
  }
  return root;
};

const compiledDesignerProfiles = new WeakSet<object>();

/** Validate, detach, canonicalize, and deeply freeze a DesignerProfile v1 value. */
export const compileDesignerProfile = (input: unknown): CompiledDesignerProfile => {
  if (input !== null && typeof input === 'object' && compiledDesignerProfiles.has(input)) {
    return input as CompiledDesignerProfile;
  }
  const qaNormalize = qaPipelineObserver === undefined ? -1 : performance.now();
  const root = preflightDesignerProfileSchemaVersion(input);
  assertKnownFields(root, '$', ROOT_FIELDS);

  const state: ReadState = { items: 0, active: new WeakSet<object>() };
  const nodeRulesSource = dataField(root, 'nodeRules', '$');
  preflightRecordArrayLimit(
    nodeRulesSource,
    '$["nodeRules"]',
    DESIGNER_PROFILE_LIMITS.maxNodeRules,
    'Node rule catalog',
  );
  const connectivityRulesSource = dataField(root, 'connectivityRules', '$');
  preflightRecordArrayLimit(
    connectivityRulesSource,
    '$["connectivityRules"]',
    DESIGNER_PROFILE_LIMITS.maxConnectivityRules,
    'Connectivity rule catalog',
  );
  const metadataSource = ordinaryRecord(dataField(root, 'metadata', '$'), '$["metadata"]');
  assertKnownFields(metadataSource, '$["metadata"]', METADATA_FIELDS);
  const description = optionalDataField(metadataSource, 'description', '$["metadata"]');
  const metadata: {
    id: string;
    name: string;
    description?: string;
  } = {
    id: boundedString(dataField(metadataSource, 'id', '$["metadata"]'), '$["metadata"]["id"]'),
    name: boundedString(dataField(metadataSource, 'name', '$["metadata"]'), '$["metadata"]["name"]'),
  };
  if (description.present) {
    metadata.description = boundedString(description.value, '$["metadata"]["description"]');
  }
  const fallbackContentKeyField = optionalDataField(root, 'fallbackContentKey', '$');
  const fallbackContentKey = fallbackContentKeyField.present
    ? boundedSemanticKey(fallbackContentKeyField.value, '$["fallbackContentKey"]')
    : undefined;

  const capturedThemes = captureRecord(
    dataField(root, 'themes', '$'),
    '$["themes"]',
    state,
    THEME_CAPTURE_LIMIT,
  );
  const capturedShapes = captureRecord(
    dataField(root, 'shapes', '$'),
    '$["shapes"]',
    state,
    SHAPE_CAPTURE_LIMIT,
  );
  const shapes = validateDesignerShapeDeclarations(capturedShapes);
  const themes = validateDesignerThemeDeclarations(capturedThemes);
  const nodeRules = validateDesignerNodeRuleDeclarations(
    captureRecordArray(
      nodeRulesSource,
      '$["nodeRules"]',
      DESIGNER_PROFILE_LIMITS.maxNodeRules,
      state,
    ),
    shapes,
  );
  const activeThemeId = boundedString(
    dataField(root, 'activeThemeId', '$'),
    '$["activeThemeId"]',
  );
  if (hasLoneUtf16Surrogate(activeThemeId)) {
    fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      '$["activeThemeId"]',
      'Active theme ID must contain valid Unicode scalar values.',
    );
  }
  if (
    !isBuiltInDesignerThemeId(activeThemeId)
    && !Object.prototype.hasOwnProperty.call(themes, activeThemeId)
  ) {
    fail(
      'DESIGNER_PROFILE_THEME_UNSUPPORTED',
      '$["activeThemeId"]',
      'Active theme must identify a built-in or declared custom theme.',
    );
  }


  const result: CompiledDesignerProfile = {
    schemaVersion: DESIGNER_PROFILE_SCHEMA_VERSION,
    metadata,
    activeThemeId,
    ...(fallbackContentKey === undefined ? {} : { fallbackContentKey }),
    themes,
    tokens: captureRecord(dataField(root, 'tokens', '$'), '$["tokens"]', state),
    shapes,
    nodeRules,
    connectivityRules: validateDesignerConnectivityRuleDeclarations(
      captureRecordArray(
        connectivityRulesSource,
        '$["connectivityRules"]',
        DESIGNER_PROFILE_LIMITS.maxConnectivityRules,
        state,
      ),
      shapes,
    ),
    canvas: captureRecord(dataField(root, 'canvas', '$'), '$["canvas"]', state),
    sampleWorkflows: captureRecordArray(
      dataField(root, 'sampleWorkflows', '$'),
      '$["sampleWorkflows"]',
      DESIGNER_PROFILE_LIMITS.maxSampleWorkflows,
      state,
    ),
  };
  const frozen = deepFreeze(result);
  compiledDesignerProfiles.add(frozen);
  if (qaNormalize >= 0) endQaPipelinePhase('normalize', qaNormalize);
  return frozen;
};

const DIAGNOSTIC_TEXT_LIMIT = 4_096;

const boundedDiagnosticText = (value: string): string =>
  value.length <= DIAGNOSTIC_TEXT_LIMIT ? value : value.slice(0, DIAGNOSTIC_TEXT_LIMIT);

const boundedDiagnosticString = (value: unknown): string =>
  boundedDiagnosticText(typeof value === 'string' ? value : '');

const stablePrimitive = (value: unknown): DesignerProfileJsonPrimitive => {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return boundedDiagnosticText(value);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return typeof value;
};

const frozenDiagnostic = (
  value: Omit<DesignerDiagnostic, 'schemaVersion' | 'workflowPath'>,
): DesignerDiagnostic => deepFreeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  workflowPath: [],
  ...value,
});

const appendThemeStyleDiagnostic = (
  diagnostics: DesignerDiagnostic[],
  themeId: string,
  region: string,
  reason: string,
  property?: string,
): void => {
  if (diagnostics.length >= DESIGNER_PROFILE_LIMITS.maxDiagnostics) return;
  const regionPath = `$["themes"][${JSON.stringify(themeId)}]["styles"][${JSON.stringify(region)}]`;
  diagnostics.push(frozenDiagnostic({
    id: `designer:theme-style:v1:${JSON.stringify([themeId, region, property ?? null])}`,
    code: 'DESIGNER_THEME_STYLE_NOT_PROJECTED',
    severity: 'warning',
    phase: 'profile',
    sourcePath: [property === undefined ? regionPath : `${regionPath}[${JSON.stringify(property)}]`],
    safeMessage: boundedDiagnosticText(
      `Style region ${JSON.stringify(region)}${property === undefined ? '' : ` property ${JSON.stringify(property)}`} will not paint. ${reason} Authored theme: ${JSON.stringify(themeId)}.`,
    ),
    safeDetails: {
      themeId,
      region,
      ...(property === undefined ? {} : { property }),
      reason,
    },
  }));
};

/**
 * Diagnose validated declarations, not the resolved active theme: ancestors and inactive themes
 * retain their own suppression identities even when their values are overridden.
 */
export const designerThemeStyleDiagnostics = (
  themes: DesignerThemeDeclarations,
): readonly DesignerDiagnostic[] => {
  const diagnostics: DesignerDiagnostic[] = [];
  for (const themeId of Object.keys(themes).sort()) {
    const styles = themes[themeId]!.styles;
    if (styles === undefined) continue;
    for (const row of DESIGNER_THEME_STYLE_REGION_DISPOSITIONS) {
      const style = styles[row.region];
      if (style === undefined) continue;
      if (row.disposition === 'non-projecting') {
        appendThemeStyleDiagnostic(diagnostics, themeId, row.region, row.reason);
      } else if (row.properties !== 'all') {
        for (const property of Object.keys(style).sort()) {
          if (!(row.properties as readonly string[]).includes(property)) {
            appendThemeStyleDiagnostic(
              diagnostics, themeId, row.region,
              `The ${row.region} region honors only ${row.properties.join(', ')}.`, property,
            );
          }
        }
      }
    }
  }
  return Object.freeze(diagnostics.sort(compareDesignerDiagnostics));
};

export const createDesignerProfileVersionUnsupportedDiagnostic = (
  actualVersion: unknown,
): DesignerDiagnostic => {
  const stableActualVersion = stablePrimitive(actualVersion);
  return frozenDiagnostic({
    id: 'designer:compatibility:profile-version',
    code: 'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
    severity: 'error',
    phase: 'compatibility',
    safeMessage: boundedDiagnosticText(
      `Designer profile schema version ${String(stableActualVersion)} is unsupported.`,
    ),
    safeDetails: {
      actualVersion: stableActualVersion,
      supportedVersion: DESIGNER_PROFILE_SCHEMA_VERSION,
    },
  });
};

export const createDesignerProtocolVersionUnsupportedDiagnostic = (
  descriptor: DesignerProtocolCompatibilityDescriptor,
): DesignerDiagnostic => {
  const routeId = boundedDiagnosticString(descriptor.routeId);
  const hostId = boundedDiagnosticString(descriptor.hostId);
  const adapterId = boundedDiagnosticString(descriptor.adapterId);
  const inputIndex = stablePrimitive(descriptor.inputIndex);
  const uniqueInputIndex = typeof descriptor.inputIndex === 'number'
    && Number.isSafeInteger(descriptor.inputIndex)
    ? descriptor.inputIndex
    : 0;
  return frozenDiagnostic({
    id: `designer:compatibility:protocol:${String(uniqueInputIndex)}`,
    code: 'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
    severity: 'error',
    phase: 'compatibility',
    safeMessage: boundedDiagnosticText(
      `Designer protocol version is unsupported for route '${routeId}' and host '${hostId}'.`,
    ),
    safeDetails: {
      routeId,
      hostId,
      adapterId,
      registrationProtocolVersion: stablePrimitive(descriptor.registrationProtocolVersion),
      adapterProtocolVersion: stablePrimitive(descriptor.adapterProtocolVersion),
      supportedVersion: DESIGNER_COMPILER_PROTOCOL_VERSION,
      inputIndex,
    },
  });
};

/**
 * Presentation order for `compareDesignerDiagnostics` — most specific cause first.
 *
 * ⛔ ONE ORDERED LIST, AND IT MUST COVER THE CATALOG. This was a hand-numbered record of 32 codes while
 * `DESIGNER_DIAGNOSTIC_CATALOG` declared 71 for the same topics, and `compareDesignerDiagnostics` ranks
 * anything it cannot find at a flat `10_000`. So 39 codes — every `DESIGNER_JSONATA_*`, i.e. every
 * diagnostic about the AUTHOR'S OWN EXPRESSION, plus the shape, workflow-admission, inline-content and
 * bundle families — all tied last and were therefore the FIRST things truncated by `maxDiagnostics`: the
 * user lost exactly the diagnostics that named their mistake. The ranks are now derived from this one
 * array, and `designerProfile.atdd.spec.ts` asserts it covers the catalog, so the two lists cannot
 * drift apart again without a red test.
 */
const CATALOG_RANKED_CODES: readonly string[] = Object.freeze([
  'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
  'DESIGNER_PROFILE_YAML_MALFORMED',
  'DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN',
  'DESIGNER_PROFILE_YAML_TAG_FORBIDDEN',
  'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN',
  'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
  'DESIGNER_PROFILE_MISSING_FIELD',
  'DESIGNER_PROFILE_UNKNOWN_FIELD',
  'DESIGNER_PROFILE_INVALID_INPUT',
  'DESIGNER_PROFILE_ACCESSOR_VALUE',
  'DESIGNER_PROFILE_NON_PLAIN_VALUE',
  'DESIGNER_PROFILE_NON_JSON_VALUE',
  'DESIGNER_PROFILE_CYCLIC_VALUE',
  'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED',
  'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
  'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
  'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
  'DESIGNER_PROFILE_REFLECTION_FAILED',
  'DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID',
  'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
  'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED',
  'DESIGNER_PROFILE_THEME_UNSUPPORTED',
  'DESIGNER_PROFILE_THEME_PARENT_MISSING',
  'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE',
  'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
  'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
  'DESIGNER_NODE_RULE_MATCHER_INVALID',
  'DESIGNER_RULE_INPUT_REFLECTION_FAILED',
  'DESIGNER_NODE_RULE_MULTI_MATCH',
  'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED',
  'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH',
  'DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED',
  'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
  'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY',
  'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
  'DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE',
  'DESIGNER_WORKFLOW_ROUTING_INHERITED_VALUE',
  'DESIGNER_WORKFLOW_ROUTING_REPEATED_OBJECT',
  'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
  'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
  'DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED',
  'DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED',
  'DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED',
  'DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED',
  'DESIGNER_JSONATA_SYNTAX_INVALID',
  'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
  'DESIGNER_JSONATA_OUTPUT_INVALID',
  'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED',
  'DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED',
  'DESIGNER_JSONATA_TIMEOUT',
  'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE',
  'DESIGNER_NODE_TRACE_TARGET_NOT_FOUND',
  'DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND',
  'DESIGNER_CONTENT_REGISTRATION_MISSING',
  'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
  'DESIGNER_CONTENT_RENDER_FAILED',
  'DESIGNER_BUNDLE_MALFORMED',
  'DESIGNER_BUNDLE_VERSION_UNSUPPORTED',
  'DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE',
  'DESIGNER_BUNDLE_MEMBER_DUPLICATE',
  'DESIGNER_BUNDLE_PROFILE_MEMBER_MISSING',
  'DESIGNER_BUNDLE_PROFILE_INVALID',
  'DESIGNER_BUNDLE_KIND_MEMBERS_INVALID',
  'DESIGNER_BUNDLE_SAMPLE_INVALID',
  'DESIGNER_BUNDLE_STATE_LIMIT_EXCEEDED',
  'DESIGNER_BUNDLE_CODEC_FAILED',
  'DESIGNER_BUNDLE_LIKELY_SECRET',
  'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED',
  'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH',
  'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_STALE',
  'DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID',
  'DESIGNER_BUNDLE_EXPORT_PREVIEW_INVALID',
  'DESIGNER_MODEL_DIAGNOSTIC',
  'DESIGNER_THEME_STYLE_NOT_PROJECTED',
]);

export const DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(CATALOG_RANKED_CODES.map((code, rank) => [code, rank])),
);

const CATALOG_ORDER = DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER;
const text = (value: DesignerProfileJsonValue | undefined): string =>
  typeof value === 'string' ? boundedDiagnosticText(value) : '';
const number = (value: DesignerProfileJsonValue | undefined): number =>
  typeof value === 'number' ? value : 0;
const compareText = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
const primitiveOrder = (value: DesignerProfileJsonValue | undefined): number => {
  if (value === null) return 0;
  if (typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 2;
  if (typeof value === 'string') return 3;
  return 4;
};
const comparePrimitive = (
  left: DesignerProfileJsonValue | undefined,
  right: DesignerProfileJsonValue | undefined,
): number => {
  const kind = primitiveOrder(left) - primitiveOrder(right);
  if (kind !== 0) return kind;
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left === 'boolean' && typeof right === 'boolean') {
    return Number(left) - Number(right);
  }
  return compareText(typeof left === 'string' ? left : '', typeof right === 'string' ? right : '');
};

/** Total order used by compiler diagnostics, independent of registration collection order. */
export const compareDesignerDiagnostics = (
  left: DesignerDiagnostic,
  right: DesignerDiagnostic,
): number => {
  const catalog = (CATALOG_ORDER[left.code] ?? 10_000) - (CATALOG_ORDER[right.code] ?? 10_000);
  if (catalog !== 0) return catalog;
  const code = compareText(left.code, right.code);
  if (code !== 0) return code;
  const route = compareText(text(left.safeDetails.routeId), text(right.safeDetails.routeId));
  if (route !== 0) return route;
  const host = compareText(text(left.safeDetails.hostId), text(right.safeDetails.hostId));
  if (host !== 0) return host;
  const adapter = compareText(text(left.safeDetails.adapterId), text(right.safeDetails.adapterId));
  if (adapter !== 0) return adapter;
  const registrationVersion = comparePrimitive(
    left.safeDetails.registrationProtocolVersion,
    right.safeDetails.registrationProtocolVersion,
  );
  if (registrationVersion !== 0) return registrationVersion;
  const adapterVersion = comparePrimitive(
    left.safeDetails.adapterProtocolVersion,
    right.safeDetails.adapterProtocolVersion,
  );
  if (adapterVersion !== 0) return adapterVersion;
  const input = number(left.safeDetails.inputIndex) - number(right.safeDetails.inputIndex);
  if (input !== 0) return input;
  const workflow = compareText(JSON.stringify(left.workflowPath), JSON.stringify(right.workflowPath));
  if (workflow !== 0) return workflow;
  const routeId = compareText(left.routeId ?? '', right.routeId ?? '');
  if (routeId !== 0) return routeId;
  return compareText(left.id, right.id);
};
