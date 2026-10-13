import { captureAdmittedTree, createBoundedAdmission } from './boundedAdmission.js';

export const WORKFLOW_DESIGN_SCHEMA_VERSION = 1 as const;

export type WorkflowDesignJsonPrimitive = null | boolean | number | string;
export type WorkflowDesignJsonValue =
  | WorkflowDesignJsonPrimitive
  | readonly WorkflowDesignJsonValue[]
  | WorkflowDesignJsonObject;
export type WorkflowDesignJsonObject = Readonly<{ [key: string]: WorkflowDesignJsonValue }>;

export interface PointDesign {
  readonly x: number;
  readonly y: number;
}

export interface SizeDesign {
  readonly width: number;
  readonly height: number;
}

export type PortSideDesign = 'top' | 'right' | 'bottom' | 'left';

export interface PortDesign {
  readonly portId: string;
  readonly side: PortSideDesign;
  readonly offset: number;
}

export interface NodeDesign {
  readonly workflowPath: readonly string[];
  readonly nodeId: string;
  readonly contentKey?: string;
  readonly position?: PointDesign;
  readonly size?: SizeDesign;
  readonly ports?: Readonly<Record<string, PortDesign>>;
  readonly style?: WorkflowDesignJsonObject;
  readonly rendererData?: WorkflowDesignJsonValue;
}

export interface EdgeDesign {
  readonly workflowPath: readonly string[];
  readonly edgeId: string;
  readonly waypoints?: readonly PointDesign[];
  readonly style?: WorkflowDesignJsonObject;
}

export interface ViewportDesign {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

export interface NestedWorkflowDesign {
  readonly workflowPath: readonly string[];
  readonly workflowId: string;
  readonly collapsed: boolean;
  readonly viewport?: ViewportDesign;
}

export interface WorkflowDesign {
  readonly schemaVersion: typeof WORKFLOW_DESIGN_SCHEMA_VERSION;
  readonly workflowPath: readonly string[];
  readonly nodes: Readonly<Record<string, NodeDesign>>;
  readonly edges: Readonly<Record<string, EdgeDesign>>;
  readonly workflows?: Readonly<Record<string, NestedWorkflowDesign>>;
  readonly viewport?: ViewportDesign;
  readonly extensions?: Readonly<Record<string, WorkflowDesignJsonValue>>;
}

export type WorkflowDesignValidationErrorCode =
  | 'WORKFLOW_DESIGN_INVALID_INPUT'
  | 'WORKFLOW_DESIGN_MISSING_FIELD'
  | 'WORKFLOW_DESIGN_UNKNOWN_FIELD'
  | 'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED'
  | 'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH'
  | 'WORKFLOW_DESIGN_WORKFLOW_PATH_LIMIT_EXCEEDED'
  | 'WORKFLOW_DESIGN_INVALID_IDENTITY'
  | 'WORKFLOW_DESIGN_IDENTITY_MISMATCH'
  | 'WORKFLOW_DESIGN_IDENTITY_COLLISION'
  | 'WORKFLOW_DESIGN_INVALID_GEOMETRY'
  | 'WORKFLOW_DESIGN_INVALID_PORT'
  | 'WORKFLOW_DESIGN_INVALID_COLLAPSED_STATE'
  | 'WORKFLOW_DESIGN_NON_JSON_VALUE'
  | 'WORKFLOW_DESIGN_ACCESSOR_VALUE'
  | 'WORKFLOW_DESIGN_CYCLIC_VALUE'
  | 'WORKFLOW_DESIGN_NON_PLAIN_VALUE'
  | 'WORKFLOW_DESIGN_REFLECTION_FAILED'
  | 'WORKFLOW_DESIGN_DEPTH_LIMIT_EXCEEDED'
  | 'WORKFLOW_DESIGN_STRING_LIMIT_EXCEEDED'
  | 'WORKFLOW_DESIGN_ENTRY_LIMIT_EXCEEDED'
  | 'WORKFLOW_DESIGN_OPERATION_LIMIT_EXCEEDED';

/** A deterministic, source-locatable rejection from {@link defineWorkflowDesign}. */
export class WorkflowDesignValidationError extends TypeError {
  override readonly cause: unknown;

  constructor(
    readonly code: WorkflowDesignValidationErrorCode,
    readonly path: string,
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = 'WorkflowDesignValidationError';
    this.cause = cause;
  }
}

export const WORKFLOW_DESIGN_MAX_PATH_SEGMENTS = 128;
export const WORKFLOW_DESIGN_MAX_STRING_LENGTH = 4_096;
const MAX_COLLECTION_ENTRIES = 20_000;
const MAX_JSON_DEPTH = 64;
const MAX_OPERATIONS = 200_000;

const ROOT_FIELDS = ['schemaVersion', 'workflowPath', 'nodes', 'edges', 'workflows', 'viewport', 'extensions'] as const;
const NODE_FIELDS = ['workflowPath', 'nodeId', 'contentKey', 'position', 'size', 'ports', 'style', 'rendererData'] as const;
const EDGE_FIELDS = ['workflowPath', 'edgeId', 'waypoints', 'style'] as const;
const WORKFLOW_FIELDS = ['workflowPath', 'workflowId', 'collapsed', 'viewport'] as const;
const PORT_FIELDS = ['portId', 'side', 'offset'] as const;
const POINT_FIELDS = ['x', 'y'] as const;
const SIZE_FIELDS = ['width', 'height'] as const;
const VIEWPORT_FIELDS = ['x', 'y', 'width', 'height', 'scale'] as const;

type MutableJsonValue = WorkflowDesignJsonPrimitive | MutableJsonValue[] | { [key: string]: MutableJsonValue };
type MutableNodeDesign = {
  workflowPath: string[];
  nodeId: string;
  contentKey?: string;
  position?: PointDesign;
  size?: SizeDesign;
  ports?: Record<string, PortDesign>;
  style?: Record<string, MutableJsonValue>;
  rendererData?: MutableJsonValue;
};
type MutableEdgeDesign = {
  workflowPath: string[];
  edgeId: string;
  waypoints?: PointDesign[];
  style?: Record<string, MutableJsonValue>;
};
type MutableNestedWorkflowDesign = {
  workflowPath: string[];
  workflowId: string;
  collapsed: boolean;
  viewport?: ViewportDesign;
};
type MutableWorkflowDesign = {
  schemaVersion: typeof WORKFLOW_DESIGN_SCHEMA_VERSION;
  workflowPath: string[];
  nodes: Record<string, NodeDesign>;
  edges: Record<string, EdgeDesign>;
  workflows?: Record<string, MutableNestedWorkflowDesign>;
  viewport?: ViewportDesign;
  extensions?: Record<string, MutableJsonValue>;
};
type ReadState = { operations: number };
type DataField = { readonly present: boolean; readonly value?: unknown };
type ArrayView = { readonly source: unknown[]; readonly length: number };

// Only newly detached nodes enter this map, after their complete design is deeply frozen.
// Successful node work is path length + port count + JSON-tree occurrences (containers included).
// Normalization preserves these counts: JSON aliases are expanded per occurrence by
// captureAdmittedTree, and field ordering, geometry, identities and scalar values add no ticks.
// Thus a successful raw-node delta is also its canonical-output revalidation cost.
const normalizedNodeCosts = new WeakMap<object, number>();
// Edge work is path length + the bulk waypoint tick + style JSON-tree occurrences.
// Detachment preserves path/waypoint lengths and expands style aliases per occurrence,
// so its successful parse delta is also its canonical-output revalidation cost.
const normalizedEdgeCosts = new WeakMap<object, number>();

const propertyPath = (base: string, key: string): string => `${base}[${JSON.stringify(key)}]`;
const indexPath = (base: string, index: number): string => `${base}[${index}]`;

const fail = (
  code: WorkflowDesignValidationErrorCode,
  path: string,
  message: string,
  cause?: unknown,
): never => {
  throw new WorkflowDesignValidationError(code, path, message, cause);
};
const dynamicPropertyPath = (base: string, key: string): string => {
  if (key.length > WORKFLOW_DESIGN_MAX_STRING_LENGTH) {
    fail('WORKFLOW_DESIGN_STRING_LIMIT_EXCEEDED', base, 'Record key exceeds its fixed length limit.');
  }
  return propertyPath(base, key);
};

const admission = createBoundedAdmission<WorkflowDesignValidationErrorCode>({
  fail: (code, message, path, cause) => fail(code, path, message, cause),
  reflection: 'WORKFLOW_DESIGN_REFLECTION_FAILED', reflectionMessage: 'Workflow design input could not be inspected.',
  record: 'WORKFLOW_DESIGN_INVALID_INPUT', recordPrototype: 'WORKFLOW_DESIGN_NON_PLAIN_VALUE',
  recordMessage: 'Expected an ordinary record.',
  array: 'WORKFLOW_DESIGN_INVALID_INPUT', arrayPrototype: 'WORKFLOW_DESIGN_NON_PLAIN_VALUE',
  lengthMessage: 'Array length is invalid.', limitMessage: 'Collection exceeds its fixed entry limit.',
});
const { descriptorOf, ownKeysOf, isArray: arrayIsArray, record: ordinaryRecord } = admission;

const tick = (state: ReadState, path: string, amount = 1): void => {
  state.operations += amount;
  if (state.operations > MAX_OPERATIONS) {
    fail(
      'WORKFLOW_DESIGN_OPERATION_LIMIT_EXCEEDED',
      path,
      'Workflow design exceeds its fixed operation limit.',
    );
  }
};


const field = (
  record: Record<string, unknown>,
  key: string,
  path: string,
  required = true,
): DataField => {
  const childPath = propertyPath(path, key);
  const descriptor = descriptorOf(record, key, childPath);
  if (!descriptor) {
    if (!required) return { present: false };
    return fail('WORKFLOW_DESIGN_MISSING_FIELD', childPath, 'Required field is missing.');
  }
  if (!('value' in descriptor)) {
    return fail('WORKFLOW_DESIGN_ACCESSOR_VALUE', childPath, 'Accessors are not supported.');
  }
  return { present: true, value: descriptor.value };
};

const requiredField = (record: Record<string, unknown>, key: string, path: string): unknown =>
  field(record, key, path).value;

const ownStringKeys = (record: object, path: string): string[] => {
  const keys = ownKeysOf(record, path);
  if (keys.length > MAX_COLLECTION_ENTRIES) {
    return fail(
      'WORKFLOW_DESIGN_ENTRY_LIMIT_EXCEEDED',
      path,
      'Collection exceeds its fixed entry limit.',
    );
  }
  const result = new Array<string>(keys.length);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== 'string') {
      return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', path, 'Symbol keys are not JSON-safe.');
    }
    result[index] = key;
  }
  result.sort();
  return result;
};

const assertKnownFields = (
  record: Record<string, unknown>,
  path: string,
  allowed: readonly string[],
): void => {
  for (const key of ownStringKeys(record, path)) {
    const childPath = dynamicPropertyPath(path, key);
    if (!allowed.includes(key)) {
      fail('WORKFLOW_DESIGN_UNKNOWN_FIELD', childPath, 'Field is not part of WorkflowDesign v1.');
    }
    const descriptor = descriptorOf(record, key, childPath);
    if (!descriptor || !('value' in descriptor)) {
      fail('WORKFLOW_DESIGN_ACCESSOR_VALUE', childPath, 'Accessors are not supported.');
    }
    if (descriptor?.enumerable !== true) {
      fail('WORKFLOW_DESIGN_NON_JSON_VALUE', childPath, 'Non-enumerable fields are not JSON-safe.');
    }
  }
};

const arrayView = (
  value: unknown,
  path: string,
  limit = MAX_COLLECTION_ENTRIES,
): ArrayView => {
  const view = admission.array(value, path, limit, limit === WORKFLOW_DESIGN_MAX_PATH_SEGMENTS
    ? 'WORKFLOW_DESIGN_WORKFLOW_PATH_LIMIT_EXCEEDED' : 'WORKFLOW_DESIGN_ENTRY_LIMIT_EXCEEDED');
  const { source, length } = view;
  const keys = ownKeysOf(source, path);
  if (keys.length > length + 1) {
    return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', path, 'Array contains non-index fields.');
  }
  for (const key of keys) {
    if (typeof key !== 'string') {
      return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', path, 'Symbol keys are not JSON-safe.');
    }
    if (key === 'length') continue;
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) {
      const childPath = dynamicPropertyPath(path, key);
      const descriptor = descriptorOf(source, key, childPath);
      if (!descriptor || !('value' in descriptor)) {
        return fail('WORKFLOW_DESIGN_ACCESSOR_VALUE', childPath, 'Accessors are not supported.');
      }
      return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', childPath, 'Array contains a non-index field.');
    }
  }
  return view;
};

const indexedValue = (view: ArrayView, index: number, path: string): unknown => {
  const childPath = indexPath(path, index);
  const descriptor = descriptorOf(view.source, String(index), childPath);
  if (!descriptor || !('value' in descriptor)) {
    return fail('WORKFLOW_DESIGN_ACCESSOR_VALUE', childPath, 'Array values must be dense own data properties.');
  }
  if (!descriptor.enumerable) {
    return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', childPath, 'Non-enumerable array values are not JSON-safe.');
  }
  return descriptor.value;
};

const boundedString = (
  value: unknown,
  path: string,
  code: WorkflowDesignValidationErrorCode = 'WORKFLOW_DESIGN_INVALID_IDENTITY',
  nonBlank = false,
): string => {
  if (typeof value !== 'string') {
    return fail(code, path, 'Expected a string.');
  }
  if (value.length > WORKFLOW_DESIGN_MAX_STRING_LENGTH) {
    return fail('WORKFLOW_DESIGN_STRING_LIMIT_EXCEEDED', path, 'String exceeds its fixed length limit.');
  }
  if (nonBlank && value.trim().length === 0) {
    return fail(code, path, 'Expected a non-blank string.');
  }
  return value;
};

const semanticContentKey = (value: unknown, path: string): string => {
  const key = boundedString(value, path, 'WORKFLOW_DESIGN_INVALID_IDENTITY', true);
  for (let index = 0; index < key.length; index += 1) {
    const code = key.charCodeAt(index);
    if (code < 0xd800 || code > 0xdfff) continue;
    if (
      code <= 0xdbff
      && index + 1 < key.length
      && key.charCodeAt(index + 1) >= 0xdc00
      && key.charCodeAt(index + 1) <= 0xdfff
    ) {
      index += 1;
      continue;
    }
    return fail(
      'WORKFLOW_DESIGN_INVALID_IDENTITY',
      path,
      'Content key must contain valid Unicode scalar values.',
    );
  }
  return key;
};

const finiteNumber = (value: unknown, path: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail('WORKFLOW_DESIGN_INVALID_GEOMETRY', path, 'Expected a finite geometry number.');
  }
  return value;
};

const positiveFiniteNumber = (value: unknown, path: string): number => {
  const number = finiteNumber(value, path);
  if (number <= 0) {
    return fail('WORKFLOW_DESIGN_INVALID_GEOMETRY', path, 'Expected a positive finite geometry number.');
  }
  return number;
};

const workflowPath = (value: unknown, path: string, state: ReadState): string[] => {
  const view = arrayView(value, path, WORKFLOW_DESIGN_MAX_PATH_SEGMENTS);
  tick(state, path, view.length);
  if (view.length === 0) {
    return fail('WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH', path, 'Workflow path must not be empty.');
  }
  const result = new Array<string>(view.length);
  for (let index = 0; index < view.length; index += 1) {
    result[index] = boundedString(
      indexedValue(view, index, path),
      indexPath(path, index),
      'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
      true,
    );
  }
  return result;
};

/** Validate and detach a workflow path using the exact WorkflowDesign v1 contract. */
export const validateWorkflowDesignPath = (input: unknown): readonly string[] =>
  workflowPath(input, '$', { operations: 0 });

const point = (value: unknown, path: string): PointDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, POINT_FIELDS);
  return {
    x: finiteNumber(requiredField(record, 'x', path), propertyPath(path, 'x')),
    y: finiteNumber(requiredField(record, 'y', path), propertyPath(path, 'y')),
  };
};

const size = (value: unknown, path: string): SizeDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, SIZE_FIELDS);
  return {
    width: positiveFiniteNumber(requiredField(record, 'width', path), propertyPath(path, 'width')),
    height: positiveFiniteNumber(requiredField(record, 'height', path), propertyPath(path, 'height')),
  };
};

const viewport = (value: unknown, path: string): ViewportDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, VIEWPORT_FIELDS);
  return {
    x: finiteNumber(requiredField(record, 'x', path), propertyPath(path, 'x')),
    y: finiteNumber(requiredField(record, 'y', path), propertyPath(path, 'y')),
    width: positiveFiniteNumber(requiredField(record, 'width', path), propertyPath(path, 'width')),
    height: positiveFiniteNumber(requiredField(record, 'height', path), propertyPath(path, 'height')),
    scale: positiveFiniteNumber(requiredField(record, 'scale', path), propertyPath(path, 'scale')),
  };
};

const defineData = <T>(record: Record<string, T>, key: string, value: T): void => {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
};

const cloneJson = (
  value: unknown,
  path: string,
  state: ReadState,
  operationPath: string,
): MutableJsonValue => captureAdmittedTree(value, path, {
  propertyPath: dynamicPropertyPath,
  primitive: (current, currentPath) => {
    tick(state, operationPath);
    if (current === null || typeof current === 'boolean') return current;
    if (typeof current === 'string') return boundedString(current, currentPath);
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', currentPath, 'JSON numbers must be finite.');
      return current;
    }
    if (typeof current !== 'object') return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', currentPath, 'Value is not JSON-safe.');
    return undefined;
  },
  container: (current, currentPath, depth, active) => {
    if (depth >= MAX_JSON_DEPTH) return fail('WORKFLOW_DESIGN_DEPTH_LIMIT_EXCEEDED', currentPath, 'JSON value exceeds its fixed depth limit.');
    if (active.has(current)) return fail('WORKFLOW_DESIGN_CYCLIC_VALUE', currentPath, 'JSON values must not contain cycles.');
    if (arrayIsArray(current, currentPath)) {
      const view = arrayView(current, currentPath);
      return { source: view.source, length: view.length, target: new Array<MutableJsonValue>(view.length) };
    }
    const record = ordinaryRecord(current, currentPath);
    return { source: record, keys: ownStringKeys(record, currentPath), target: {} };
  },
  read: (source, key, childPath, array) => {
    const descriptor = descriptorOf(source, key, childPath);
    if (!descriptor || !('value' in descriptor)) {
      return fail('WORKFLOW_DESIGN_ACCESSOR_VALUE', childPath, array ? 'Array values must be dense own data properties.' : 'Accessors are not supported.');
    }
    if (!descriptor.enumerable) {
      return fail('WORKFLOW_DESIGN_NON_JSON_VALUE', childPath, array ? 'Non-enumerable array values are not JSON-safe.' : 'Non-enumerable fields are not JSON-safe.');
    }
    return descriptor.value;
  },
});

const jsonObject = (
  value: unknown,
  path: string,
  state: ReadState,
): Record<string, MutableJsonValue> => {
  const cloned = cloneJson(value, path, state, path);
  if (cloned === null || typeof cloned !== 'object' || Array.isArray(cloned)) {
    return fail('WORKFLOW_DESIGN_INVALID_INPUT', path, 'Expected an ordinary JSON record.');
  }
  return cloned as Record<string, MutableJsonValue>;
};

const recordEntries = (
  value: unknown,
  path: string,
  state: ReadState,
): { record: Record<string, unknown>; keys: string[] } => {
  const record = ordinaryRecord(value, path);
  const keys = ownStringKeys(record, path);
  tick(state, path, keys.length);
  for (const key of keys) {
    const childPath = dynamicPropertyPath(path, key);
    boundedString(key, childPath, 'WORKFLOW_DESIGN_INVALID_IDENTITY', true);
    const descriptor = descriptorOf(record, key, childPath);
    if (!descriptor || !('value' in descriptor)) {
      fail('WORKFLOW_DESIGN_ACCESSOR_VALUE', childPath, 'Accessors are not supported.');
    }
    if (descriptor?.enumerable !== true) {
      fail('WORKFLOW_DESIGN_NON_JSON_VALUE', childPath, 'Non-enumerable fields are not JSON-safe.');
    }
  }
  return { record, keys };
};

const port = (value: unknown, path: string): PortDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, PORT_FIELDS);
  const side = requiredField(record, 'side', path);
  if (side !== 'top' && side !== 'right' && side !== 'bottom' && side !== 'left') {
    return fail('WORKFLOW_DESIGN_INVALID_PORT', propertyPath(path, 'side'), 'Port side is invalid.');
  }
  return {
    portId: boundedString(requiredField(record, 'portId', path), propertyPath(path, 'portId'), 'WORKFLOW_DESIGN_INVALID_IDENTITY', true),
    side,
    offset: finiteNumber(requiredField(record, 'offset', path), propertyPath(path, 'offset')),
  };
};

const ports = (value: unknown, path: string, state: ReadState): Record<string, PortDesign> => {
  const { record, keys } = recordEntries(value, path, state);
  const result: Record<string, PortDesign> = {};
  const identities = new Set<string>();
  for (const key of keys) {
    const entryPath = propertyPath(path, key);
    const parsed = port(requiredField(record, key, path), entryPath);
    const identityPath = propertyPath(entryPath, 'portId');
    if (identities.has(parsed.portId)) {
      fail('WORKFLOW_DESIGN_IDENTITY_COLLISION', identityPath, 'Stable identity is duplicated.');
    }
    identities.add(parsed.portId);
    if (parsed.portId !== key) {
      fail('WORKFLOW_DESIGN_IDENTITY_MISMATCH', identityPath, 'Record key must equal its embedded stable identity.');
    }
    defineData(result, key, parsed);
  }
  return result;
};

const waypoints = (value: unknown, path: string, state: ReadState): PointDesign[] => {
  const view = arrayView(value, path);
  tick(state, path, view.length);
  const result = new Array<PointDesign>(view.length);
  for (let index = 0; index < view.length; index += 1) {
    result[index] = point(indexedValue(view, index, path), indexPath(path, index));
  }
  return result;
};

const node = (value: unknown, path: string, state: ReadState): MutableNodeDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, NODE_FIELDS);
  const result: MutableNodeDesign = {
    workflowPath: workflowPath(requiredField(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    nodeId: boundedString(requiredField(record, 'nodeId', path), propertyPath(path, 'nodeId'), 'WORKFLOW_DESIGN_INVALID_IDENTITY', true),
  };
  const nodeContentKey = field(record, 'contentKey', path, false);
  if (nodeContentKey.present) {
    result.contentKey = semanticContentKey(
      nodeContentKey.value,
      propertyPath(path, 'contentKey'),
    );
  }
  const position = field(record, 'position', path, false);
  if (position.present) result.position = point(position.value, propertyPath(path, 'position'));
  const nodeSize = field(record, 'size', path, false);
  if (nodeSize.present) result.size = size(nodeSize.value, propertyPath(path, 'size'));
  const nodePorts = field(record, 'ports', path, false);
  if (nodePorts.present) result.ports = ports(nodePorts.value, propertyPath(path, 'ports'), state);
  const style = field(record, 'style', path, false);
  if (style.present) result.style = jsonObject(style.value, propertyPath(path, 'style'), state);
  const rendererData = field(record, 'rendererData', path, false);
  if (rendererData.present) {
    result.rendererData = cloneJson(rendererData.value, propertyPath(path, 'rendererData'), state, propertyPath(path, 'rendererData'));
  }
  return result;
};

const edge = (value: unknown, path: string, state: ReadState): MutableEdgeDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, EDGE_FIELDS);
  const result: MutableEdgeDesign = {
    workflowPath: workflowPath(requiredField(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    edgeId: boundedString(requiredField(record, 'edgeId', path), propertyPath(path, 'edgeId'), 'WORKFLOW_DESIGN_INVALID_IDENTITY', true),
  };
  const edgeWaypoints = field(record, 'waypoints', path, false);
  if (edgeWaypoints.present) result.waypoints = waypoints(edgeWaypoints.value, propertyPath(path, 'waypoints'), state);
  const style = field(record, 'style', path, false);
  if (style.present) result.style = jsonObject(style.value, propertyPath(path, 'style'), state);
  return result;
};

const nestedWorkflow = (value: unknown, path: string, state: ReadState): MutableNestedWorkflowDesign => {
  const record = ordinaryRecord(value, path);
  assertKnownFields(record, path, WORKFLOW_FIELDS);
  const collapsed = requiredField(record, 'collapsed', path);
  if (typeof collapsed !== 'boolean') {
    return fail(
      'WORKFLOW_DESIGN_INVALID_COLLAPSED_STATE',
      propertyPath(path, 'collapsed'),
      'Collapsed state must be a boolean.',
    );
  }
  const result: MutableNestedWorkflowDesign = {
    workflowPath: workflowPath(requiredField(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    workflowId: boundedString(requiredField(record, 'workflowId', path), propertyPath(path, 'workflowId'), 'WORKFLOW_DESIGN_INVALID_IDENTITY', true),
    collapsed,
  };
  const childViewport = field(record, 'viewport', path, false);
  if (childViewport.present) result.viewport = viewport(childViewport.value, propertyPath(path, 'viewport'));
  return result;
};

const identityRecord = <T>(
  value: unknown,
  path: string,
  identityField: 'nodeId' | 'edgeId' | 'workflowId',
  parse: (entry: unknown, entryPath: string) => T,
  identityOf: (entry: T) => string,
  state: ReadState,
  scopedIdentityOf: (entry: T) => string = identityOf,
  recordKeyMatches: (entry: T, key: string) => boolean = (
    entry,
    key,
  ) => identityOf(entry) === key,
): Record<string, T> => {
  const { record, keys } = recordEntries(value, path, state);
  const result: Record<string, T> = {};
  const identities = new Set<string>();
  for (const key of keys) {
    const entryPath = propertyPath(path, key);
    const parsed = parse(requiredField(record, key, path), entryPath);
    const identity = scopedIdentityOf(parsed);
    const identityPath = propertyPath(entryPath, identityField);
    if (identities.has(identity)) {
      fail('WORKFLOW_DESIGN_IDENTITY_COLLISION', identityPath, 'Stable identity is duplicated.');
    }
    identities.add(identity);
    if (!recordKeyMatches(parsed, key)) {
      fail('WORKFLOW_DESIGN_IDENTITY_MISMATCH', identityPath, 'Record key must equal its embedded stable identity.');
    }
    defineData(result, key, parsed);
  }
  return result;
};

const extensions = (value: unknown, path: string, state: ReadState): Record<string, MutableJsonValue> => {
  const { record, keys } = recordEntries(value, path, state);
  const result: Record<string, MutableJsonValue> = {};
  for (const key of keys) {
    const childPath = propertyPath(path, key);
    defineData(
      result,
      key,
      cloneJson(requiredField(record, key, path), childPath, state, childPath),
    );
  }
  return result;
};

const deepFreeze = <T>(root: T, reuseNormalizedEntries = false): T => {
  if (root === null || typeof root !== 'object') return root;
  const pending: object[] = [root];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value) || (reuseNormalizedEntries
      && (normalizedNodeCosts.has(value) || normalizedEdgeCosts.has(value)))) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor)) continue;
      const child: unknown = descriptor.value;
      if (child !== null && typeof child === 'object') pending.push(child);
    }
    Object.freeze(value);
  }
  return root;
};

const normalizeWorkflowDesign = (input: unknown, reuseNormalizedEntries: boolean): WorkflowDesign => {
  const state: ReadState = { operations: 0 };
  const normalizedNodes: NodeDesign[] = [];
  const nodeCosts: number[] = [];
  const normalizedEdges: EdgeDesign[] = [];
  const edgeCosts: number[] = [];
  const root = ordinaryRecord(input, '$');
  assertKnownFields(root, '$', ROOT_FIELDS);
  const schemaVersion = requiredField(root, 'schemaVersion', '$');
  if (schemaVersion !== WORKFLOW_DESIGN_SCHEMA_VERSION) {
    fail(
      'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED',
      '$["schemaVersion"]',
      `WorkflowDesign schema version must be ${WORKFLOW_DESIGN_SCHEMA_VERSION}.`,
    );
  }
  const result: MutableWorkflowDesign = {
    schemaVersion: WORKFLOW_DESIGN_SCHEMA_VERSION,
    workflowPath: workflowPath(requiredField(root, 'workflowPath', '$'), '$["workflowPath"]', state),
    nodes: identityRecord(
      requiredField(root, 'nodes', '$'),
      '$["nodes"]',
      'nodeId',
      (entry, path) => {
        if (reuseNormalizedEntries && entry !== null && typeof entry === 'object') {
          const cost = normalizedNodeCosts.get(entry);
          if (cost !== undefined && cost <= MAX_OPERATIONS - state.operations) {
            tick(state, path, cost);
            return entry as NodeDesign;
          }
        }
        // Insufficient headroom must retain the parser's original ordered failure path.
        const before = state.operations;
        const parsed = node(entry, path, state);
        normalizedNodes.push(parsed);
        nodeCosts.push(state.operations - before);
        return parsed;
      },
      entry => entry.nodeId,
      state,
      entry => JSON.stringify([entry.workflowPath, entry.nodeId]),
      (entry, key) => key === entry.nodeId
        || key === JSON.stringify(['node', entry.workflowPath, entry.nodeId]),
    ),
    edges: identityRecord(
      requiredField(root, 'edges', '$'),
      '$["edges"]',
      'edgeId',
      (entry, path) => {
        if (reuseNormalizedEntries && entry !== null && typeof entry === 'object') {
          const cost = normalizedEdgeCosts.get(entry);
          if (cost !== undefined && cost <= MAX_OPERATIONS - state.operations) {
            tick(state, path, cost);
            return entry as EdgeDesign;
          }
        }
        // Leave the allowance untouched so the ordered parser locates any overflow.
        const before = state.operations;
        const parsed = edge(entry, path, state);
        normalizedEdges.push(parsed);
        edgeCosts.push(state.operations - before);
        return parsed;
      },
      entry => entry.edgeId,
      state,
    ),
  };
  const workflows = field(root, 'workflows', '$', false);
  if (workflows.present) {
    result.workflows = identityRecord(
      workflows.value,
      '$["workflows"]',
      'workflowId',
      (entry, path) => nestedWorkflow(entry, path, state),
      entry => entry.workflowId,
      state,
    );
  }
  const rootViewport = field(root, 'viewport', '$', false);
  if (rootViewport.present) result.viewport = viewport(rootViewport.value, '$["viewport"]');
  const rootExtensions = field(root, 'extensions', '$', false);
  if (rootExtensions.present) result.extensions = extensions(rootExtensions.value, '$["extensions"]', state);
  deepFreeze(result, reuseNormalizedEntries);
  for (let index = 0; index < normalizedNodes.length; index += 1) {
    normalizedNodeCosts.set(normalizedNodes[index]!, nodeCosts[index]!);
  }
  for (let index = 0; index < normalizedEdges.length; index += 1) {
    normalizedEdgeCosts.set(normalizedEdges[index]!, edgeCosts[index]!);
  }
  return result as WorkflowDesign;
};

/** Validate, canonically detach, and deeply freeze a WorkflowDesign v1 value. */
export const defineWorkflowDesign = (input: unknown): WorkflowDesign =>
  normalizeWorkflowDesign(input, false);

/** Internal normalization may retain nominally owned, deeply frozen nodes and edges. */
export const defineInternalWorkflowDesign = (input: unknown): WorkflowDesign =>
  normalizeWorkflowDesign(input, true);
