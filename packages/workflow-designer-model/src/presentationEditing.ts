import { captureAdmittedTree, createBoundedAdmission } from './boundedAdmission.js';

export type WorkflowPresentationPrimitive = null | boolean | number | string;
export type WorkflowPresentationStyleValue =
  | WorkflowPresentationPrimitive
  | readonly WorkflowPresentationStyleValue[]
  | Readonly<{ [key: string]: WorkflowPresentationStyleValue }>;

export interface WorkflowPresentationPoint {
  readonly x: number;
  readonly y: number;
}

export interface WorkflowPresentationSize {
  readonly width: number;
  readonly height: number;
}

export interface WorkflowPresentationNode {
  readonly workflowPath: readonly string[];
  readonly nodeId: string;
  readonly position?: WorkflowPresentationPoint;
  readonly size?: WorkflowPresentationSize;
  readonly style?: Readonly<Record<string, WorkflowPresentationStyleValue>>;
}

export interface WorkflowPresentationEdge {
  readonly workflowPath: readonly string[];
  readonly edgeId: string;
  readonly waypoints?: readonly WorkflowPresentationPoint[];
  readonly style?: Readonly<Record<string, WorkflowPresentationStyleValue>>;
}

export interface WorkflowPresentationWorkflow {
  readonly workflowPath: readonly string[];
  readonly workflowId: string;
  readonly collapsed: boolean;
}

export interface WorkflowPresentationState {
  readonly nodes: readonly WorkflowPresentationNode[];
  readonly edges: readonly WorkflowPresentationEdge[];
  readonly workflows: readonly WorkflowPresentationWorkflow[];
}

export interface WorkflowPresentationCapabilities {
  readonly moveNode: boolean;
  readonly resizeNode: boolean;
  readonly editWaypoints: boolean;
  readonly editNodeStyle: boolean;
  readonly editEdgeStyle: boolean;
  readonly collapseWorkflow: boolean;
}

export interface WorkflowPresentationNodeTarget {
  readonly workflowPath: readonly string[];
  readonly nodeId: string;
}

export interface WorkflowPresentationEdgeTarget {
  readonly workflowPath: readonly string[];
  readonly edgeId: string;
}

export interface WorkflowPresentationWorkflowTarget {
  readonly workflowPath: readonly string[];
  readonly workflowId: string;
}

export interface MoveNodePresentationEdit {
  readonly kind: 'moveNode';
  readonly target: WorkflowPresentationNodeTarget;
  readonly position: WorkflowPresentationPoint;
}

export interface ResizeNodePresentationEdit {
  readonly kind: 'resizeNode';
  readonly target: WorkflowPresentationNodeTarget;
  readonly size: WorkflowPresentationSize;
}

export interface EditWaypointsPresentationEdit {
  readonly kind: 'editWaypoints';
  readonly target: WorkflowPresentationEdgeTarget;
  readonly endpoints: Readonly<{
    readonly source: WorkflowPresentationPoint;
    readonly target: WorkflowPresentationPoint;
  }>;
  readonly waypoints: readonly WorkflowPresentationPoint[];
}

export interface EditNodeStylePresentationEdit {
  readonly kind: 'editNodeStyle';
  readonly target: WorkflowPresentationNodeTarget;
  readonly style: Readonly<Record<string, WorkflowPresentationStyleValue>>;
}

export interface EditEdgeStylePresentationEdit {
  readonly kind: 'editEdgeStyle';
  readonly target: WorkflowPresentationEdgeTarget;
  readonly style: Readonly<Record<string, WorkflowPresentationStyleValue>>;
}

export interface CollapseWorkflowPresentationEdit {
  readonly kind: 'collapseWorkflow';
  readonly target: WorkflowPresentationWorkflowTarget;
  readonly collapsed: boolean;
}

export type WorkflowPresentationEditOperation =
  | MoveNodePresentationEdit
  | ResizeNodePresentationEdit
  | EditWaypointsPresentationEdit
  | EditNodeStylePresentationEdit
  | EditEdgeStylePresentationEdit
  | CollapseWorkflowPresentationEdit;

export interface WorkflowPresentationEditOptions {
  readonly maxOperations: number;
}

export interface WorkflowPresentationEditRequest {
  readonly presentation: WorkflowPresentationState;
  readonly capabilities: WorkflowPresentationCapabilities;
  readonly operation: WorkflowPresentationEditOperation;
  readonly options: WorkflowPresentationEditOptions;
}

export interface WorkflowPresentationEditDiagnostic {
  readonly code: string;
  readonly severity: 'error';
  readonly message: string;
  readonly path: string;
}

export interface WorkflowPresentationEditOperationCount {
  readonly limit: number;
  readonly used: number;
  readonly exhausted: boolean;
  readonly measurement: 'operation-count';
}

export interface WorkflowPresentationEditResult {
  readonly status: 'applied' | 'rejected';
  readonly presentation: WorkflowPresentationState;
  readonly diagnostics: readonly WorkflowPresentationEditDiagnostic[];
  readonly operationCount: WorkflowPresentationEditOperationCount;
}

const MAX_WORKFLOW_PATH_DEPTH = 128;
const MAX_WAYPOINTS = 4_096;
const MAX_STYLE_KEYS = 128;
const MAX_STYLE_VALUES = 4_096;
const MAX_STYLE_DEPTH = 16;
const MAX_STYLE_ARRAY_LENGTH = 4_096;
const MAX_EDITABLE_ENTRIES = 20_000;
const FIXED_OPERATION_COST = 55;

const EMPTY_PRESENTATION: WorkflowPresentationState = deepFreeze({ nodes: [], edges: [], workflows: [] });

type MutableStyleValue = WorkflowPresentationPrimitive | MutableStyleValue[] | { [key: string]: MutableStyleValue };
type MutableNode = {
  workflowPath: string[];
  nodeId: string;
  position?: WorkflowPresentationPoint;
  size?: WorkflowPresentationSize;
  style?: Record<string, MutableStyleValue>;
};
type MutableEdge = {
  workflowPath: string[];
  edgeId: string;
  waypoints?: WorkflowPresentationPoint[];
  style?: Record<string, MutableStyleValue>;
};
type MutableWorkflow = { workflowPath: string[]; workflowId: string; collapsed: boolean };
type MutablePresentation = { nodes: MutableNode[]; edges: MutableEdge[]; workflows: MutableWorkflow[] };
type ArrayView = { readonly source: unknown[]; readonly length: number };
type StyleMetrics = { keys: number; values: number };

class PresentationInputError extends Error {
  constructor(
    readonly code: string,
    readonly inputPath: string,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
  }
}

const propertyPath = (base: string, key: string): string => `${base}[${JSON.stringify(key)}]`;
const indexPath = (base: string, index: number): string => `${base}[${index}]`;

function deepFreeze<T>(root: T): T {
  const pending: object[] = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        const child = value[index] as unknown;
        if (child !== null && typeof child === 'object') pending.push(child);
      }
    } else {
      for (const child of Object.values(value)) {
        if (child !== null && typeof child === 'object') pending.push(child);
      }
    }
    Object.freeze(value);
  }
  return root;
}

const fail = (code: string, path: string, message: string, cause?: unknown): never => {
  throw new PresentationInputError(code, path, message, cause);
};

const { descriptorOf, isArray: arrayIsArray, ownKeysOf, record: ordinaryRecord, array: arrayView } = createBoundedAdmission<string>({
  fail: (code, message, path, cause) => fail(code, path, message, cause),
  reflection: 'PRESENTATION_REFLECTION_FAILED', reflectionMessage: 'Input reflection failed.',
  record: 'PRESENTATION_INVALID_INPUT', styleRecord: 'PRESENTATION_INVALID_STYLE_RECORD',
  recordMessage: 'Expected an ordinary record.',
  array: 'PRESENTATION_INVALID_INPUT', lengthMessage: 'Array length is invalid.',
  limitMessage: 'Collection exceeds its fixed limit.',
});

const ownData = (
  record: Record<string, unknown>,
  key: string,
  path: string,
  required = true,
): unknown => {
  const childPath = propertyPath(path, key);
  const descriptor = descriptorOf(record, key, childPath);
  if (!descriptor) {
    if (!required) return undefined;
    return fail('PRESENTATION_MISSING_FIELD', childPath, 'Required field is missing.');
  }
  if (!('value' in descriptor)) {
    return fail('PRESENTATION_ACCESSOR_NOT_ALLOWED', childPath, 'Accessors are not supported.');
  }
  return descriptor.value;
};


const indexedData = (view: ArrayView, index: number, path: string, denseCode: string): unknown => {
  const childPath = indexPath(path, index);
  const descriptor = descriptorOf(view.source, String(index), childPath);
  if (!descriptor || !('value' in descriptor)) {
    return fail(denseCode, childPath, 'Array must contain dense own data properties.');
  }
  return descriptor.value;
};

const finiteNumber = (value: unknown, path: string, code: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail(code, path, 'Expected a finite number.');
  }
  return value;
};

const nonBlankString = (value: unknown, path: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return fail('PRESENTATION_INVALID_IDENTITY', path, 'Identity must be a non-blank string.');
  }
  return value;
};

const parsePath = (value: unknown, path: string, overflow?: { path?: string }): string[] => {
  const ceiling = overflow === undefined ? MAX_WORKFLOW_PATH_DEPTH : MAX_WORKFLOW_PATH_DEPTH + 1;
  const view = arrayView(value, path, ceiling, 'PRESENTATION_WORKFLOW_PATH_LIMIT_EXCEEDED');
  if (view.length === 0) return fail('PRESENTATION_INVALID_IDENTITY', path, 'Workflow path must not be empty.');
  if (view.length > MAX_WORKFLOW_PATH_DEPTH && overflow?.path === undefined) overflow!.path = path;
  const result = new Array<string>(view.length);
  for (let index = 0; index < view.length; index += 1) {
    result[index] = nonBlankString(
      indexedData(view, index, path, 'PRESENTATION_INVALID_IDENTITY'),
      indexPath(path, index),
    );
  }
  return result;
};

const parsePoint = (value: unknown, path: string, code: string): WorkflowPresentationPoint => {
  const record = ordinaryRecord(value, path);
  return {
    x: finiteNumber(ownData(record, 'x', path), propertyPath(path, 'x'), code),
    y: finiteNumber(ownData(record, 'y', path), propertyPath(path, 'y'), code),
  };
};

const parseSize = (value: unknown, path: string): WorkflowPresentationSize => {
  const record = ordinaryRecord(value, path);
  const width = finiteNumber(ownData(record, 'width', path), propertyPath(path, 'width'), 'PRESENTATION_INVALID_SIZE');
  const height = finiteNumber(ownData(record, 'height', path), propertyPath(path, 'height'), 'PRESENTATION_INVALID_SIZE');
  if (width <= 0 || height <= 0) {
    return fail('PRESENTATION_INVALID_SIZE', path, 'Node size must be finite and positive.');
  }
  return { width, height };
};

const cloneStyle = (
  value: unknown,
  path: string,
  metrics: StyleMetrics = { keys: 0, values: 0 },
): MutableStyleValue => captureAdmittedTree(value, path, {
  propertyPath,
  primitive: (current, currentPath, depth) => {
    metrics.values += 1;
    if (metrics.values > MAX_STYLE_VALUES) {
      return fail('PRESENTATION_STYLE_VALUE_LIMIT_EXCEEDED', currentPath, 'Style exceeds its fixed value limit.');
    }
    if (depth > MAX_STYLE_DEPTH) {
      return fail('PRESENTATION_STYLE_DEPTH_LIMIT_EXCEEDED', currentPath, 'Style exceeds its fixed depth limit.');
    }
    if (current === null || typeof current === 'boolean' || typeof current === 'string') return current;
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) return fail('PRESENTATION_INVALID_STYLE_VALUE', currentPath, 'Style numbers must be finite.');
      return current;
    }
    if (typeof current === 'function') return fail('PRESENTATION_EXECUTABLE_STYLE_VALUE', currentPath, 'Executable style values are not supported.');
    if (typeof current !== 'object') return fail('PRESENTATION_INVALID_STYLE_VALUE', currentPath, 'Style value is not supported.');
    return undefined;
  },
  container: (current, currentPath, _depth, active) => {
    if (active.has(current)) return fail('PRESENTATION_CYCLIC_STYLE_VALUE', currentPath, 'Style values must not contain cycles.');
    if (arrayIsArray(current, currentPath)) {
      const view = arrayView(current, currentPath, MAX_STYLE_ARRAY_LENGTH, 'PRESENTATION_STYLE_VALUE_LIMIT_EXCEEDED');
      return { source: view.source, length: view.length, target: new Array<MutableStyleValue>(view.length) };
    }
    const record = ordinaryRecord(current, currentPath, true);
    const keys = ownKeysOf(record, currentPath);
    for (const key of keys) {
      if (typeof key !== 'string') return fail('PRESENTATION_INVALID_STYLE_VALUE', currentPath, 'Symbol style keys are not supported.');
    }
    metrics.keys += keys.length;
    if (metrics.keys > MAX_STYLE_KEYS) return fail('PRESENTATION_STYLE_KEY_LIMIT_EXCEEDED', currentPath, 'Style exceeds its fixed key limit.');
    // Every reflected key has passed the string guard above.
    const names = keys as readonly string[];
    return { source: record, keys: names, target: {} };
  },
  read: (source, key, childPath, array) => {
    const descriptor = descriptorOf(source, key, childPath);
    if (!descriptor || !('value' in descriptor)) {
      return fail('PRESENTATION_ACCESSOR_NOT_ALLOWED', childPath, array ? 'Array must contain dense own data properties.' : 'Accessors are not supported.');
    }
    return descriptor.value;
  },
});

const parseStyleRecord = (value: unknown, path: string): { value: Record<string, MutableStyleValue>; metrics: StyleMetrics } => {
  const metrics: StyleMetrics = { keys: 0, values: 0 };
  const cloned = cloneStyle(value, path, metrics);
  if (cloned === null || typeof cloned !== 'object' || Array.isArray(cloned)) {
    return fail('PRESENTATION_INVALID_STYLE_RECORD', path, 'Style must be an ordinary record.');
  }
  return { value: cloned as Record<string, MutableStyleValue>, metrics };
};

const parseWaypoints = (value: unknown, path: string): WorkflowPresentationPoint[] => {
  const view = arrayView(value, path, MAX_WAYPOINTS, 'PRESENTATION_WAYPOINT_LIMIT_EXCEEDED');
  const result = new Array<WorkflowPresentationPoint>(view.length);
  for (let index = 0; index < view.length; index += 1) {
    result[index] = parsePoint(
      indexedData(view, index, path, 'PRESENTATION_WAYPOINTS_NOT_DENSE'),
      indexPath(path, index),
      'PRESENTATION_INVALID_WAYPOINT',
    );
  }
  return result;
};

const optionalData = (record: Record<string, unknown>, key: string, path: string): { present: boolean; value?: unknown } => {
  const descriptor = descriptorOf(record, key, propertyPath(path, key));
  if (!descriptor) return { present: false };
  if (!('value' in descriptor)) {
    return fail('PRESENTATION_ACCESSOR_NOT_ALLOWED', propertyPath(path, key), 'Accessors are not supported.');
  }
  return { present: true, value: descriptor.value };
};

const parseNode = (value: unknown, path: string, overflow: { path?: string }): MutableNode => {
  const record = ordinaryRecord(value, path);
  const result: MutableNode = {
    workflowPath: parsePath(ownData(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), overflow),
    nodeId: nonBlankString(ownData(record, 'nodeId', path), propertyPath(path, 'nodeId')),
  };
  const position = optionalData(record, 'position', path);
  if (position.present) result.position = parsePoint(position.value, propertyPath(path, 'position'), 'PRESENTATION_INVALID_POSITION');
  const size = optionalData(record, 'size', path);
  if (size.present) result.size = parseSize(size.value, propertyPath(path, 'size'));
  const style = optionalData(record, 'style', path);
  if (style.present) result.style = parseStyleRecord(style.value, propertyPath(path, 'style')).value;
  return result;
};

const parseEdge = (value: unknown, path: string, overflow: { path?: string }): MutableEdge => {
  const record = ordinaryRecord(value, path);
  const result: MutableEdge = {
    workflowPath: parsePath(ownData(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), overflow),
    edgeId: nonBlankString(ownData(record, 'edgeId', path), propertyPath(path, 'edgeId')),
  };
  const waypoints = optionalData(record, 'waypoints', path);
  if (waypoints.present) result.waypoints = parseWaypoints(waypoints.value, propertyPath(path, 'waypoints'));
  const style = optionalData(record, 'style', path);
  if (style.present) result.style = parseStyleRecord(style.value, propertyPath(path, 'style')).value;
  return result;
};

const parseWorkflow = (value: unknown, path: string, overflow: { path?: string }): MutableWorkflow => {
  const record = ordinaryRecord(value, path);
  const collapsed = ownData(record, 'collapsed', path);
  if (typeof collapsed !== 'boolean') {
    return fail('PRESENTATION_INVALID_COLLAPSED', propertyPath(path, 'collapsed'), 'Collapsed state must be a boolean.');
  }
  return {
    workflowPath: parsePath(ownData(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), overflow),
    workflowId: nonBlankString(ownData(record, 'workflowId', path), propertyPath(path, 'workflowId')),
    collapsed,
  };
};

const parsePresentation = (value: unknown, path: string): {
  presentation: MutablePresentation;
  pathOverflow?: string;
} => {
  const record = ordinaryRecord(value, path);
  const nodes = arrayView(ownData(record, 'nodes', path), propertyPath(path, 'nodes'), MAX_EDITABLE_ENTRIES, 'PRESENTATION_ENTRY_LIMIT_EXCEEDED');
  const edges = arrayView(ownData(record, 'edges', path), propertyPath(path, 'edges'), MAX_EDITABLE_ENTRIES, 'PRESENTATION_ENTRY_LIMIT_EXCEEDED');
  const workflows = arrayView(ownData(record, 'workflows', path), propertyPath(path, 'workflows'), MAX_EDITABLE_ENTRIES, 'PRESENTATION_ENTRY_LIMIT_EXCEEDED');
  if (nodes.length + edges.length + workflows.length > MAX_EDITABLE_ENTRIES) {
    return fail('PRESENTATION_ENTRY_LIMIT_EXCEEDED', path, 'Presentation exceeds its fixed aggregate entry limit.');
  }
  const result: MutablePresentation = {
    nodes: new Array<MutableNode>(nodes.length),
    edges: new Array<MutableEdge>(edges.length),
    workflows: new Array<MutableWorkflow>(workflows.length),
  };
  const overflow: { path?: string } = {};
  for (let index = 0; index < nodes.length; index += 1) {
    result.nodes[index] = parseNode(
      indexedData(nodes, index, propertyPath(path, 'nodes'), 'PRESENTATION_INVALID_INPUT'),
      indexPath(propertyPath(path, 'nodes'), index),
      overflow,
    );
  }
  for (let index = 0; index < edges.length; index += 1) {
    result.edges[index] = parseEdge(
      indexedData(edges, index, propertyPath(path, 'edges'), 'PRESENTATION_INVALID_INPUT'),
      indexPath(propertyPath(path, 'edges'), index),
      overflow,
    );
  }
  for (let index = 0; index < workflows.length; index += 1) {
    result.workflows[index] = parseWorkflow(
      indexedData(workflows, index, propertyPath(path, 'workflows'), 'PRESENTATION_INVALID_INPUT'),
      indexPath(propertyPath(path, 'workflows'), index),
      overflow,
    );
  }
  return { presentation: result, ...(overflow.path === undefined ? {} : { pathOverflow: overflow.path }) };
};

/** Validate, detach, and deeply freeze one complete presentation state. */
export const snapshotWorkflowPresentationState = (
  input: WorkflowPresentationState,
): WorkflowPresentationState => {
  try {
    const parsed = parsePresentation(input, '$');
    if (parsed.pathOverflow !== undefined) {
      fail(
        'PRESENTATION_WORKFLOW_PATH_LIMIT_EXCEEDED',
        parsed.pathOverflow,
        'Workflow path exceeds its fixed depth limit.',
      );
    }
    return deepFreeze(parsed.presentation);
  } catch (cause) {
    if (cause instanceof PresentationInputError) {
      throw new TypeError(
        `Invalid workflow presentation. ${cause.code} at ${cause.inputPath}: ${cause.message}`,
        { cause },
      );
    }
    throw new TypeError('Workflow presentation could not be inspected.', { cause });
  }
};

const samePath = (left: readonly string[], right: readonly string[]): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
  return true;
};

const targetIndex = <T extends { workflowPath: readonly string[] }>(
  entries: readonly T[],
  workflowPath: readonly string[],
  identity: string,
  identityOf: (entry: T) => string,
): number => {
  let match = -1;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]!;
    if (identityOf(entry) !== identity || !samePath(entry.workflowPath, workflowPath)) continue;
    if (match !== -1) return fail('PRESENTATION_TARGET_AMBIGUOUS', '$["operation"]["target"]', 'Edit target is ambiguous.');
    match = index;
  }
  if (match === -1) return fail('PRESENTATION_TARGET_NOT_FOUND', '$["operation"]["target"]', 'Edit target was not found.');
  return match;
};

const parseTarget = (value: unknown, identityField: 'nodeId' | 'edgeId' | 'workflowId'): { workflowPath: string[]; identity: string } => {
  const path = '$["operation"]["target"]';
  const record = ordinaryRecord(value, path);
  return {
    workflowPath: parsePath(ownData(record, 'workflowPath', path), propertyPath(path, 'workflowPath')),
    identity: nonBlankString(ownData(record, identityField, path), propertyPath(path, identityField)),
  };
};

const validateOrthogonalPath = (
  source: WorkflowPresentationPoint,
  waypoints: readonly WorkflowPresentationPoint[],
  target: WorkflowPresentationPoint,
): void => {
  let previous = source;
  for (let index = 0; index <= waypoints.length; index += 1) {
    const next = index === waypoints.length ? target : waypoints[index]!;
    if (previous.x === next.x && previous.y === next.y) {
      return fail('PRESENTATION_ZERO_LENGTH_SEGMENT', '$["operation"]["waypoints"]', 'Waypoint route contains a zero-length segment.');
    }
    if (previous.x !== next.x && previous.y !== next.y) {
      return fail('PRESENTATION_NON_ORTHOGONAL_WAYPOINTS', '$["operation"]["waypoints"]', 'Waypoint route must remain orthogonal.');
    }
    previous = next;
  }
};

const diagnosticFrom = (error: PresentationInputError): WorkflowPresentationEditDiagnostic => ({
  code: error.code,
  severity: 'error',
  message: error.message,
  path: error.inputPath,
});

const rejected = (
  presentation: WorkflowPresentationState,
  diagnostic: WorkflowPresentationEditDiagnostic,
  limit: number,
  used: number,
  exhausted = false,
): WorkflowPresentationEditResult => deepFreeze({
  status: 'rejected',
  presentation,
  diagnostics: [diagnostic],
  operationCount: { limit, used, exhausted, measurement: 'operation-count' },
});

const applied = (
  presentation: MutablePresentation,
  limit: number,
  used: number,
): WorkflowPresentationEditResult => deepFreeze({
  status: 'applied',
  presentation,
  diagnostics: [],
  operationCount: { limit, used, exhausted: false, measurement: 'operation-count' },
});

const readLimit = (input: unknown): number => {
  const root = ordinaryRecord(input, '$');
  const options = ordinaryRecord(ownData(root, 'options', '$'), '$["options"]');
  const value = ownData(options, 'maxOperations', '$["options"]');
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    return fail('PRESENTATION_INVALID_OPERATION_LIMIT', '$["options"]["maxOperations"]', 'maxOperations must be a non-negative safe integer.');
  }
  return value;
};

const capabilityEnabled = (value: unknown, kind: keyof WorkflowPresentationCapabilities): boolean => {
  const capabilities = ordinaryRecord(value, '$["capabilities"]');
  const descriptor = descriptorOf(capabilities, kind, propertyPath('$["capabilities"]', kind));
  if (!descriptor) return false;
  if (!('value' in descriptor)) {
    return fail('PRESENTATION_ACCESSOR_NOT_ALLOWED', propertyPath('$["capabilities"]', kind), 'Accessors are not supported.');
  }
  return descriptor.value === true;
};

const kindOf = (operation: unknown): { record: Record<string, unknown>; kind: string } => {
  const record = ordinaryRecord(operation, '$["operation"]');
  const kind = ownData(record, 'kind', '$["operation"]');
  if (typeof kind !== 'string') {
    return fail('PRESENTATION_OPERATION_UNKNOWN', '$["operation"]["kind"]', 'Presentation edit operation is unknown.');
  }
  return { record, kind };
};

const operationCost = (
  presentation: MutablePresentation,
  targetDepth: number,
  payloadComplexity: number,
): number => FIXED_OPERATION_COST
  + presentation.nodes.length + presentation.edges.length + presentation.workflows.length
  + targetDepth + payloadComplexity;

/** Apply one capability-gated presentation-only edit without retaining caller-owned values. */
export const applyPresentationEdit = (input: WorkflowPresentationEditRequest): WorkflowPresentationEditResult => {
  let limit = 0;
  let prior: WorkflowPresentationState = EMPTY_PRESENTATION;
  try {
    /**
     * ⛔ PARSE THE PRESENTATION BEFORE READING THE LIMIT, SO A REJECTION CAN STILL RETURN IT.
     *
     * `readLimit` ran first, so a bad `options.maxOperations` threw before `prior` was ever assigned and
     * the catch returned `rejected(EMPTY_PRESENTATION, …)`. `WorkflowPresentationEditResult.presentation`
     * is the presentation the caller is meant to keep rendering on a rejection — every other rejection
     * path returns the unchanged diagram — so one malformed option silently blanked the whole canvas.
     * The limit is still validated, and still reported as `limit: 0` when it is the thing that failed.
     */
    const root = ordinaryRecord(input, '$');
    const parsedResult = parsePresentation(ownData(root, 'presentation', '$'), '$["presentation"]');
    const parsed = parsedResult.presentation;
    prior = parsed;
    limit = readLimit(input);
    if (parsedResult.pathOverflow !== undefined) {
      return rejected(prior, {
        code: 'PRESENTATION_WORKFLOW_PATH_LIMIT_EXCEEDED', severity: 'error',
        message: 'Workflow path exceeds its fixed depth limit.', path: parsedResult.pathOverflow,
      }, limit, Math.min(limit, FIXED_OPERATION_COST));
    }
    const operationValue = ownData(root, 'operation', '$');
    const operation = kindOf(operationValue);
    const knownKinds: readonly (keyof WorkflowPresentationCapabilities)[] = [
      'moveNode', 'resizeNode', 'editWaypoints', 'editNodeStyle', 'editEdgeStyle', 'collapseWorkflow',
    ];
    if (!knownKinds.includes(operation.kind as keyof WorkflowPresentationCapabilities)) {
      return rejected(prior, {
        code: 'PRESENTATION_OPERATION_UNKNOWN', severity: 'error',
        message: 'Presentation edit operation is unknown.', path: '$["operation"]["kind"]',
      }, limit, Math.min(limit, FIXED_OPERATION_COST));
    }
    const kind = operation.kind as keyof WorkflowPresentationCapabilities;
    if (!capabilityEnabled(ownData(root, 'capabilities', '$'), kind)) {
      return rejected(prior, {
        code: 'PRESENTATION_CAPABILITY_DISABLED', severity: 'error',
        message: `Capability ${kind} is disabled.`, path: propertyPath('$["capabilities"]', kind),
      }, limit, Math.min(limit, FIXED_OPERATION_COST));
    }

    let targetDepth = 0;
    let payloadComplexity = 0;
    let commit: (() => void) | undefined;
    if (kind === 'moveNode') {
      const target = parseTarget(ownData(operation.record, 'target', '$["operation"]'), 'nodeId');
      const position = parsePoint(ownData(operation.record, 'position', '$["operation"]'), '$["operation"]["position"]', 'PRESENTATION_INVALID_POSITION');
      const index = targetIndex(parsed.nodes, target.workflowPath, target.identity, entry => entry.nodeId);
      commit = () => { parsed.nodes[index] = { ...parsed.nodes[index]!, position }; };
      targetDepth = target.workflowPath.length;
      payloadComplexity = 2;
    } else if (kind === 'resizeNode') {
      const target = parseTarget(ownData(operation.record, 'target', '$["operation"]'), 'nodeId');
      const size = parseSize(ownData(operation.record, 'size', '$["operation"]'), '$["operation"]["size"]');
      const index = targetIndex(parsed.nodes, target.workflowPath, target.identity, entry => entry.nodeId);
      commit = () => { parsed.nodes[index] = { ...parsed.nodes[index]!, size }; };
      targetDepth = target.workflowPath.length;
      payloadComplexity = 2;
    } else if (kind === 'editWaypoints') {
      const target = parseTarget(ownData(operation.record, 'target', '$["operation"]'), 'edgeId');
      const endpoints = ordinaryRecord(ownData(operation.record, 'endpoints', '$["operation"]'), '$["operation"]["endpoints"]');
      const source = parsePoint(ownData(endpoints, 'source', '$["operation"]["endpoints"]'), '$["operation"]["endpoints"]["source"]', 'PRESENTATION_INVALID_WAYPOINT');
      const destination = parsePoint(ownData(endpoints, 'target', '$["operation"]["endpoints"]'), '$["operation"]["endpoints"]["target"]', 'PRESENTATION_INVALID_WAYPOINT');
      const waypoints = parseWaypoints(ownData(operation.record, 'waypoints', '$["operation"]'), '$["operation"]["waypoints"]');
      validateOrthogonalPath(source, waypoints, destination);
      const index = targetIndex(parsed.edges, target.workflowPath, target.identity, entry => entry.edgeId);
      commit = () => { parsed.edges[index] = { ...parsed.edges[index]!, waypoints }; };
      targetDepth = target.workflowPath.length;
      payloadComplexity = 4 + waypoints.length * 2;
    } else if (kind === 'editNodeStyle' || kind === 'editEdgeStyle') {
      const identityField = kind === 'editNodeStyle' ? 'nodeId' : 'edgeId';
      const target = parseTarget(ownData(operation.record, 'target', '$["operation"]'), identityField);
      const style = parseStyleRecord(ownData(operation.record, 'style', '$["operation"]'), '$["operation"]["style"]');
      if (kind === 'editNodeStyle') {
        const index = targetIndex(parsed.nodes, target.workflowPath, target.identity, entry => entry.nodeId);
        commit = () => { parsed.nodes[index] = { ...parsed.nodes[index]!, style: style.value }; };
      } else {
        const index = targetIndex(parsed.edges, target.workflowPath, target.identity, entry => entry.edgeId);
        commit = () => { parsed.edges[index] = { ...parsed.edges[index]!, style: style.value }; };
      }
      targetDepth = target.workflowPath.length;
      payloadComplexity = style.metrics.keys + style.metrics.values;
    } else {
      const target = parseTarget(ownData(operation.record, 'target', '$["operation"]'), 'workflowId');
      const collapsed = ownData(operation.record, 'collapsed', '$["operation"]');
      if (typeof collapsed !== 'boolean') {
        return rejected(prior, {
          code: 'PRESENTATION_INVALID_COLLAPSED', severity: 'error',
          message: 'Collapsed state must be a boolean.', path: '$["operation"]["collapsed"]',
        }, limit, Math.min(limit, FIXED_OPERATION_COST));
      }
      const index = targetIndex(parsed.workflows, target.workflowPath, target.identity, entry => entry.workflowId);
      commit = () => { parsed.workflows[index] = { ...parsed.workflows[index]!, collapsed }; };
      targetDepth = target.workflowPath.length;
      payloadComplexity = 1;
    }

    const used = operationCost(parsed, targetDepth, payloadComplexity);
    if (used > limit) {
      return rejected(prior, {
        code: 'PRESENTATION_BUDGET_EXCEEDED', severity: 'error',
        message: 'Presentation edit exceeded the operation budget.', path: '$["options"]["maxOperations"]',
      }, limit, limit, true);
    }
    commit();
    return applied(parsed, limit, used);
  } catch (error) {
    if (error instanceof PresentationInputError) {
      return rejected(prior, diagnosticFrom(error), limit, Math.min(limit, FIXED_OPERATION_COST));
    }
    return rejected(prior, {
      code: 'PRESENTATION_REFLECTION_FAILED', severity: 'error',
      message: 'Input reflection failed.', path: '$',
    }, limit, Math.min(limit, FIXED_OPERATION_COST));
  }
};
