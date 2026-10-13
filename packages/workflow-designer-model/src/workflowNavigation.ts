import { createBoundedAdmission } from './boundedAdmission.js';

export type WorkflowNavigationKind = 'node' | 'route';
export type WorkflowNavigationCommand = 'up' | 'down' | 'left' | 'right' | 'next' | 'previous';
export type WorkflowNavigationSeverity = 'info' | 'warning' | 'error';

export interface WorkflowNavigationPoint {
  readonly x: number;
  readonly y: number;
}

export interface WorkflowNavigationBounds extends WorkflowNavigationPoint {
  readonly width: number;
  readonly height: number;
}

export interface WorkflowNavigationIdentity {
  readonly kind: WorkflowNavigationKind;
  readonly workflowPath: readonly string[];
  readonly id: string;
}

export interface WorkflowNavigationEndpoint {
  readonly workflowPath: readonly string[];
  readonly id: string;
}

export interface WorkflowNavigationNode {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly kind: string;
  readonly bounds: WorkflowNavigationBounds;
  readonly accessibleName: string;
  readonly visualLabel: string;
}

export interface WorkflowNavigationRoute {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly source: WorkflowNavigationEndpoint;
  readonly target: WorkflowNavigationEndpoint;
  readonly points: readonly WorkflowNavigationPoint[];
  readonly accessibleName: string;
  readonly visualLabel: string;
}

export interface WorkflowNavigationScene {
  readonly workflowPath: readonly string[];
  readonly nodes: readonly WorkflowNavigationNode[];
  readonly routes: readonly WorkflowNavigationRoute[];
}

export interface WorkflowViewportState extends WorkflowNavigationBounds {
  readonly scale: number;
  readonly overscan?: number;
}

export interface WorkflowNavigationSelection {
  readonly nodes: readonly WorkflowNavigationIdentity[];
  readonly routes: readonly WorkflowNavigationIdentity[];
  readonly focus?: WorkflowNavigationIdentity;
}

export interface WorkflowNavigationDiagnostic {
  readonly id?: string;
  readonly code?: string;
  readonly severity: WorkflowNavigationSeverity;
  readonly message: string;
  readonly path?: string;
  readonly target?: WorkflowNavigationIdentity;
}

export interface WorkflowNavigationPreferences {
  readonly reducedMotion: boolean;
  readonly highContrast: boolean;
  readonly pointer: 'fine' | 'coarse';
}

export interface WorkflowSemanticZoomThresholds {
  readonly overviewBelow: number;
  readonly detailAt: number;
}

export interface WorkflowNavigationOptions {
  readonly maxOperations: number;
  readonly maxOverscan: number;
}

export interface WorkflowNavigationRequest {
  readonly scene: WorkflowNavigationScene;
  readonly viewport: WorkflowViewportState;
  readonly selection: WorkflowNavigationSelection;
  readonly diagnostics: readonly WorkflowNavigationDiagnostic[];
  readonly preferences: WorkflowNavigationPreferences;
  readonly semanticZoom: WorkflowSemanticZoomThresholds;
  readonly options: WorkflowNavigationOptions;
  readonly navigation?: {
    readonly command: WorkflowNavigationCommand;
    readonly current?: WorkflowNavigationIdentity;
  };
}

export interface WorkflowNavigationOperationCount {
  readonly limit: number;
  readonly used: number;
  readonly exhausted: boolean;
  readonly measurement: 'operation-count';
}

export interface WorkflowNavigationFocus {
  readonly identity: WorkflowNavigationIdentity;
  readonly accessibleName: string;
  readonly kind: WorkflowNavigationKind;
  readonly position: number;
  readonly count: number;
  readonly wrapped: boolean;
}

export interface WorkflowNavigationAccessibilityItem extends WorkflowNavigationFocus {
  readonly visualLabel: string;
  readonly fullValue: string;
  readonly truncated: boolean;
  readonly selected: boolean;
  readonly focused: boolean;
  readonly wrapped: false;
}

export interface WorkflowNavigationResult {
  readonly status: 'computed';
  readonly visibility: {
    readonly overscan: number;
    readonly visibleNodes: readonly WorkflowNavigationIdentity[];
    readonly virtualizedNodes: readonly WorkflowNavigationIdentity[];
    readonly visibleRoutes: readonly WorkflowNavigationIdentity[];
    readonly virtualizedRoutes: readonly WorkflowNavigationIdentity[];
  };
  readonly counts: { readonly nodes: number; readonly routes: number; readonly focusableItems: number };
  readonly semanticZoom: {
    readonly level: 'overview' | 'compact' | 'detail';
    readonly showPorts: boolean;
    readonly showContent: boolean;
  };
  readonly fit: { readonly bounds: WorkflowNavigationBounds };
  readonly outline: readonly Readonly<{
    identity: WorkflowNavigationIdentity;
    accessibleName: string;
    bounds: WorkflowNavigationBounds;
  }>[];
  readonly minimap: Readonly<{
    bounds: WorkflowNavigationBounds;
    nodeCount: number;
    routeCount: number;
    nodes: readonly Readonly<{ identity: WorkflowNavigationIdentity; bounds: WorkflowNavigationBounds }>[];
    routes: readonly Readonly<{ identity: WorkflowNavigationIdentity; bounds: WorkflowNavigationBounds }>[];
  }>;
  readonly accessibility: Readonly<{
    graphSummary: string;
    viewportSummary: string;
    selectionSummary: string;
    diagnosticSummary: string;
    items: readonly WorkflowNavigationAccessibilityItem[];
  }>;
  readonly presentation: Readonly<{
    motion: Readonly<{ animateTransitions: boolean; instruction: string }>;
    contrast: Readonly<{ highContrast: boolean; instruction: string }>;
    focusCue: Readonly<{ visible: true; usesColorOnly: false; cue: 'outline-and-indicator' }>;
    diagnosticCue: Readonly<{ usesColorOnly: false; includesText: true; cue: 'shape-icon-and-text' }>;
    pointer: Readonly<{
      minimumTargetSize: Readonly<{ width: number; height: number }>;
      hoverRequired: false;
      instruction: string;
    }>;
  }>;
  readonly diagnostics: readonly WorkflowNavigationDiagnostic[];
  readonly focus: WorkflowNavigationFocus | null;
  readonly operationCount: WorkflowNavigationOperationCount;
}

export interface ViewportNavigationRequest {
  readonly viewport: Omit<WorkflowViewportState, 'overscan'>;
  readonly operation:
    | Readonly<{ kind: 'zoom'; factor: number; anchor: WorkflowNavigationPoint }>
    | Readonly<{ kind: 'pan'; delta: WorkflowNavigationPoint }>
    | Readonly<{ kind: 'fit'; bounds: WorkflowNavigationBounds; padding: number }>;
  readonly limits: Readonly<{ minScale: number; maxScale: number }>;
  readonly trigger: 'keyboard' | 'pointer' | 'programmatic';
}

export interface ViewportNavigationResult {
  readonly viewport: Omit<WorkflowViewportState, 'overscan'>;
  readonly instruction: Readonly<{
    operation: 'zoom' | 'pan' | 'fit';
    keyboardSupported: true;
    keyboardCommands: readonly string[];
    trigger: 'keyboard' | 'pointer' | 'programmatic';
  }>;
}

const MAX_NODES = 2_000;
const MAX_ROUTES = 4_000;
const MAX_DIAGNOSTICS = 10_000;
const MAX_WORKFLOW_DEPTH = 12;
const MAX_ROUTE_POINTS = 4_096;
const MAX_AGGREGATE_POINTS = 100_000;
const MAX_TEXT_LENGTH = 65_536;
const MAX_AGGREGATE_TEXT = 4_000_000;
const BASE_OPERATIONS = 229;
const NODE_OPERATIONS = 32;
const ROUTE_OPERATIONS = 48;
const DIAGNOSTIC_OPERATIONS = 4;
const NAVIGATION_OPERATIONS = 64;
const SELECTION_OPERATIONS = 16;

type MutablePoint = { x: number; y: number };
type MutableBounds = MutablePoint & { width: number; height: number };
type MutableIdentity = { kind: WorkflowNavigationKind; workflowPath: string[]; id: string };
type ParsedNode = {
  identity: MutableIdentity;
  sourceKind: string;
  bounds: MutableBounds;
  center: MutablePoint;
  accessibleName: string;
  visualLabel: string;
  key: string;
};
type ParsedRoute = {
  identity: MutableIdentity;
  source: { workflowPath: string[]; id: string };
  target: { workflowPath: string[]; id: string };
  points: MutablePoint[];
  bounds: MutableBounds;
  center: MutablePoint;
  accessibleName: string;
  visualLabel: string;
  key: string;
};
type ParsedItem = {
  identity: MutableIdentity;
  bounds: MutableBounds;
  center: MutablePoint;
  accessibleName: string;
  visualLabel: string;
  key: string;
};
type CapturedArray = { source: unknown[]; length: number };
type ParsedDiagnostic = {
  id?: string;
  code?: string;
  severity: WorkflowNavigationSeverity;
  message: string;
  path?: string;
  target?: MutableIdentity;
};
type ParseState = { active: WeakSet<object>; aggregatePoints: number; aggregateText: number };

const propertyPath = (base: string, key: string): string => `${base}[${JSON.stringify(key)}]`;
const indexPath = (base: string, index: number): string => `${base}[${index}]`;
const compareText = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
const compareNumber = (left: number, right: number): number => left < right ? -1 : left > right ? 1 : 0;

const deepFreeze = <T>(root: T): T => {
  const pending: object[] = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    for (const child of Object.values(value)) {
      if (child !== null && typeof child === 'object') pending.push(child);
    }
    Object.freeze(value);
  }
  return root;
};

const errorDiagnostic = (code: string, message: string, path: string): WorkflowNavigationDiagnostic => ({
  code, severity: 'error', message, path,
});

export class WorkflowNavigationError extends Error {
  readonly diagnostics: readonly WorkflowNavigationDiagnostic[];
  readonly operationCount?: WorkflowNavigationOperationCount;

  constructor(
    diagnostics: readonly WorkflowNavigationDiagnostic[],
    operationCount?: WorkflowNavigationOperationCount,
    cause?: unknown,
  ) {
    super('Workflow navigation input is invalid.');
    this.name = 'WorkflowNavigationError';
    this.diagnostics = deepFreeze(diagnostics.map(item => ({ ...item })));
    if (operationCount !== undefined) this.operationCount = deepFreeze({ ...operationCount });
    if (cause !== undefined) (this as Error & { cause?: unknown }).cause = cause;
    Object.freeze(this);
  }
}

const fail = (code: string, message: string, path: string, cause?: unknown): never => {
  throw new WorkflowNavigationError([errorDiagnostic(code, message, path)], undefined, cause);
};

const admission = createBoundedAdmission<string>({
  fail,
  reflection: 'NAVIGATION_REFLECTION_FAILED', reflectionMessage: 'Input reflection failed.',
  record: 'NAVIGATION_INVALID_RECORD', recordMessage: 'Expected an ordinary object.',
  array: 'NAVIGATION_INVALID_COLLECTION', lengthMessage: 'Array length must be a non-negative safe integer.',
  limitMessage: 'Collection exceeds its fixed limit.',
  cycle: 'NAVIGATION_CYCLIC_VALUE', cycleMessage: 'Known input fields must not contain cycles.',
  dense: 'NAVIGATION_COLLECTION_NOT_DENSE', denseMessage: 'Arrays must contain own indexed data properties.',
  ownDescriptorValue: true,
});
const { descriptorOf } = admission;
const enterRecord = (value: unknown, path: string, state: ParseState): Record<string, unknown> =>
  admission.record(value, path, false, state);

const leave = (value: object, state: ParseState): void => { state.active.delete(value); };

const dataValue = (
  record: Record<string, unknown>,
  key: string,
  path: string,
  required = true,
): unknown => {
  const fieldPath = propertyPath(path, key);
  const descriptor = descriptorOf(record, key, fieldPath);
  if (!descriptor) {
    if (!required) return undefined;
    return fail('NAVIGATION_MISSING_FIELD', 'Required field is missing.', fieldPath);
  }
  if (!Object.hasOwn(descriptor, 'value')) {
    return fail('NAVIGATION_ACCESSOR_NOT_ALLOWED', 'Known fields must be own data properties.', fieldPath);
  }
  return descriptor.value;
};

const enterArray = (
  value: unknown,
  path: string,
  limit: number,
  limitCode: string,
  state: ParseState,
): CapturedArray => admission.array(value, path, limit, limitCode, state);

const arrayLengthOnly = (
  value: unknown,
  path: string,
  limit: number,
  limitCode: string,
  state: ParseState,
): number => admission.arrayLength(value, path, limit, limitCode, state);

const arrayValue = (array: CapturedArray, index: number, path: string): unknown => {
  const descriptor = descriptorOf(array.source, String(index), indexPath(path, index));
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) {
    return fail('NAVIGATION_COLLECTION_NOT_DENSE', 'Arrays must contain own indexed data properties.', indexPath(path, index));
  }
  return descriptor.value;
};

const text = (value: unknown, path: string, state: ParseState, allowBlank = false): string => {
  if (typeof value !== 'string' || (!allowBlank && value.length === 0)) {
    return fail('NAVIGATION_INVALID_TEXT', 'Expected a string.', path);
  }
  if (value.length > MAX_TEXT_LENGTH || state.aggregateText > MAX_AGGREGATE_TEXT - value.length) {
    return fail('NAVIGATION_TEXT_LIMIT_EXCEEDED', 'Declared text exceeds a fixed limit.', path);
  }
  state.aggregateText += value.length;
  return value;
};

const finite = (
  value: unknown,
  path: string,
  code = 'NAVIGATION_INVALID_NUMBER',
): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail(code, 'Expected a finite number.', path);
  }
  return value;
};

const nonNegative = (value: unknown, path: string, code?: string): number => {
  const result = finite(value, path, code);
  if (result < 0) return fail(code ?? 'NAVIGATION_INVALID_NUMBER', 'Expected a non-negative number.', path);
  return result;
};

const positive = (value: unknown, path: string, code?: string): number => {
  const result = finite(value, path, code);
  if (result <= 0) return fail(code ?? 'NAVIGATION_INVALID_NUMBER', 'Expected a positive number.', path);
  return result;
};

const safeInteger = (value: unknown, path: string): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    return fail('NAVIGATION_INVALID_NUMBER', 'Expected a positive safe integer.', path);
  }
  return value;
};

const parsePath = (value: unknown, path: string, state: ParseState): string[] => {
  const captured = enterArray(value, path, MAX_WORKFLOW_DEPTH, 'NAVIGATION_WORKFLOW_PATH_LIMIT_EXCEEDED', state);
  if (captured.length === 0) return fail('NAVIGATION_INVALID_WORKFLOW_PATH', 'Workflow paths must not be empty.', path);
  const result: string[] = [];
  for (let index = 0; index < captured.length; index += 1) {
    const candidate = arrayValue(captured, index, path);
    if (candidate !== null && typeof candidate === 'object' && state.active.has(candidate)) {
      return fail('NAVIGATION_CYCLIC_VALUE', 'Known input fields must not contain cycles.', indexPath(path, index));
    }
    result.push(text(candidate, indexPath(path, index), state));
  }
  leave(captured.source, state);
  return result;
};

const parsePoint = (value: unknown, path: string, state: ParseState): MutablePoint => {
  const record = enterRecord(value, path, state);
  const result = {
    x: finite(dataValue(record, 'x', path), propertyPath(path, 'x')),
    y: finite(dataValue(record, 'y', path), propertyPath(path, 'y')),
  };
  leave(record, state);
  return result;
};

const parseBounds = (value: unknown, path: string, state: ParseState): MutableBounds => {
  const record = enterRecord(value, path, state);
  const result = {
    x: finite(dataValue(record, 'x', path), propertyPath(path, 'x'), 'NAVIGATION_INVALID_BOUNDS'),
    y: finite(dataValue(record, 'y', path), propertyPath(path, 'y'), 'NAVIGATION_INVALID_BOUNDS'),
    width: positive(dataValue(record, 'width', path), propertyPath(path, 'width'), 'NAVIGATION_INVALID_BOUNDS'),
    height: positive(dataValue(record, 'height', path), propertyPath(path, 'height'), 'NAVIGATION_INVALID_BOUNDS'),
  };
  leave(record, state);
  if (!Number.isFinite(result.x + result.width) || !Number.isFinite(result.y + result.height)) {
    return fail('NAVIGATION_INVALID_BOUNDS', 'Bounds must have finite extents.', path);
  }
  return result;
};

const parseIdentity = (
  value: unknown,
  path: string,
  state: ParseState,
  expectedKind?: WorkflowNavigationKind,
): MutableIdentity => {
  const record = enterRecord(value, path, state);
  const kindValue = dataValue(record, 'kind', path);
  if (kindValue !== 'node' && kindValue !== 'route') {
    return fail('NAVIGATION_INVALID_IDENTITY', 'Identity kind must be node or route.', propertyPath(path, 'kind'));
  }
  if (expectedKind !== undefined && kindValue !== expectedKind) {
    return fail('NAVIGATION_INVALID_IDENTITY', 'Identity kind does not match its collection.', propertyPath(path, 'kind'));
  }
  const result: MutableIdentity = {
    kind: kindValue,
    workflowPath: parsePath(dataValue(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    id: text(dataValue(record, 'id', path), propertyPath(path, 'id'), state),
  };
  leave(record, state);
  return result;
};

const parseEndpoint = (value: unknown, path: string, state: ParseState): { workflowPath: string[]; id: string } => {
  const record = enterRecord(value, path, state);
  const result = {
    workflowPath: parsePath(dataValue(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    id: text(dataValue(record, 'id', path), propertyPath(path, 'id'), state),
  };
  leave(record, state);
  return result;
};

const identityKey = (identity: WorkflowNavigationIdentity): string => JSON.stringify([
  identity.workflowPath, identity.kind, identity.id,
]);

const copyIdentity = (identity: MutableIdentity): MutableIdentity => ({
  kind: identity.kind, workflowPath: [...identity.workflowPath], id: identity.id,
});
const copyBounds = (bounds: MutableBounds): MutableBounds => ({ ...bounds });
const midpoint = (low: number, high: number): number => low / 2 + high / 2;

const parseNode = (value: unknown, path: string, state: ParseState): ParsedNode => {
  const record = enterRecord(value, path, state);
  const identity: MutableIdentity = {
    kind: 'node',
    workflowPath: parsePath(dataValue(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    id: text(dataValue(record, 'id', path), propertyPath(path, 'id'), state),
  };
  const sourceKind = text(dataValue(record, 'kind', path), propertyPath(path, 'kind'), state);
  const bounds = parseBounds(dataValue(record, 'bounds', path), propertyPath(path, 'bounds'), state);
  const accessibleName = text(dataValue(record, 'accessibleName', path), propertyPath(path, 'accessibleName'), state, true);
  const visualLabel = text(dataValue(record, 'visualLabel', path), propertyPath(path, 'visualLabel'), state, true);
  leave(record, state);
  return {
    identity, sourceKind, bounds,
    center: { x: midpoint(bounds.x, bounds.x + bounds.width), y: midpoint(bounds.y, bounds.y + bounds.height) },
    accessibleName, visualLabel, key: identityKey(identity),
  };
};

const boundsForPoints = (points: readonly MutablePoint[], path: string): MutableBounds => {
  let minX = points[0]!.x;
  let maxX = minX;
  let minY = points[0]!.y;
  let maxY = minY;
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index]!;
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return fail('NAVIGATION_INVALID_BOUNDS', 'Route geometry must have finite extents.', path);
  }
  return { x: minX, y: minY, width, height };
};

const parseRoute = (value: unknown, path: string, state: ParseState): ParsedRoute => {
  const record = enterRecord(value, path, state);
  const identity: MutableIdentity = {
    kind: 'route',
    workflowPath: parsePath(dataValue(record, 'workflowPath', path), propertyPath(path, 'workflowPath'), state),
    id: text(dataValue(record, 'id', path), propertyPath(path, 'id'), state),
  };
  const source = parseEndpoint(dataValue(record, 'source', path), propertyPath(path, 'source'), state);
  const target = parseEndpoint(dataValue(record, 'target', path), propertyPath(path, 'target'), state);
  const pointsPath = propertyPath(path, 'points');
  const captured = enterArray(
    dataValue(record, 'points', path), pointsPath, MAX_ROUTE_POINTS,
    'NAVIGATION_ROUTE_POINT_LIMIT_EXCEEDED', state,
  );
  if (captured.length < 2) return fail('NAVIGATION_INVALID_ROUTE', 'Routes require at least two points.', pointsPath);
  if (state.aggregatePoints > MAX_AGGREGATE_POINTS - captured.length) {
    return fail('NAVIGATION_ROUTE_POINT_LIMIT_EXCEEDED', 'Route points exceed the aggregate limit.', pointsPath);
  }
  state.aggregatePoints += captured.length;
  const points: MutablePoint[] = [];
  for (let index = 0; index < captured.length; index += 1) {
    points.push(parsePoint(arrayValue(captured, index, pointsPath), indexPath(pointsPath, index), state));
  }
  leave(captured.source, state);
  const accessibleName = text(dataValue(record, 'accessibleName', path), propertyPath(path, 'accessibleName'), state, true);
  const visualLabel = text(dataValue(record, 'visualLabel', path), propertyPath(path, 'visualLabel'), state, true);
  leave(record, state);
  const bounds = boundsForPoints(points, pointsPath);
  return {
    identity, source, target, points, bounds,
    center: { x: midpoint(bounds.x, bounds.x + bounds.width), y: midpoint(bounds.y, bounds.y + bounds.height) },
    accessibleName, visualLabel, key: identityKey(identity),
  };
};

const parseDiagnostic = (value: unknown, path: string, state: ParseState): ParsedDiagnostic => {
  const record = enterRecord(value, path, state);
  const severityValue = dataValue(record, 'severity', path);
  if (severityValue !== 'info' && severityValue !== 'warning' && severityValue !== 'error') {
    return fail('NAVIGATION_INVALID_DIAGNOSTIC', 'Diagnostic severity is invalid.', propertyPath(path, 'severity'));
  }
  const optionalText = (key: 'id' | 'code' | 'path'): string | undefined => {
    const candidate = dataValue(record, key, path, false);
    return candidate === undefined ? undefined : text(candidate, propertyPath(path, key), state, true);
  };
  const targetValue = dataValue(record, 'target', path, false);
  const result: ParsedDiagnostic = {
    id: optionalText('id'),
    code: optionalText('code'),
    severity: severityValue,
    message: text(dataValue(record, 'message', path), propertyPath(path, 'message'), state, true),
    path: optionalText('path'),
    target: targetValue === undefined ? undefined : parseIdentity(targetValue, propertyPath(path, 'target'), state),
  };
  leave(record, state);
  return result;
};

const sortOperationBound = (length: number): number => (
  length < 2 ? 0 : length * Math.ceil(Math.log2(length))
);

const requiredOperations = (
  nodes: number,
  routes: number,
  diagnostics: number,
  points: number,
  selections: number,
  navigation: boolean,
): number => {
  const focusableItems = nodes + routes;
  const diagnosticOutputBound = diagnostics + selections + (navigation ? 1 : 0);
  return BASE_OPERATIONS + nodes * NODE_OPERATIONS + routes * ROUTE_OPERATIONS
    + diagnostics * DIAGNOSTIC_OPERATIONS + points + selections * SELECTION_OPERATIONS
    + (navigation ? NAVIGATION_OPERATIONS : 0)
    + sortOperationBound(nodes) + sortOperationBound(routes)
    + sortOperationBound(focusableItems) + sortOperationBound(diagnosticOutputBound);
};

const preflightRoutePointCount = (
  routes: CapturedArray,
  routesPath: string,
  state: ParseState,
): number => {
  let total = 0;
  for (let index = 0; index < routes.length; index += 1) {
    const routePath = indexPath(routesPath, index);
    const routeRecord = enterRecord(arrayValue(routes, index, routesPath), routePath, state);
    const pointsPath = propertyPath(routePath, 'points');
    const length = arrayLengthOnly(
      dataValue(routeRecord, 'points', routePath),
      pointsPath,
      MAX_ROUTE_POINTS,
      'NAVIGATION_ROUTE_POINT_LIMIT_EXCEEDED',
      state,
    );
    leave(routeRecord, state);
    if (length < 2 || total > MAX_AGGREGATE_POINTS - length) {
      return fail('NAVIGATION_ROUTE_POINT_LIMIT_EXCEEDED', 'Route points exceed a fixed limit.', pointsPath);
    }
    total += length;
  }
  return total;
};

const budgetFailure = (limit: number): never => {
  throw new WorkflowNavigationError(
    [errorDiagnostic('NAVIGATION_BUDGET_EXCEEDED', 'Navigation computation exceeded its operation budget.', '$')],
    { limit, used: limit, exhausted: true, measurement: 'operation-count' },
  );
};

const canonicalItemOrder = (left: ParsedItem, right: ParsedItem): number => (
  compareNumber(left.center.y, right.center.y)
  || compareNumber(left.center.x, right.center.x)
  || compareText(left.key, right.key)
);

const diagnosticOrder = (left: ParsedDiagnostic, right: ParsedDiagnostic): number => (
  compareText(left.id ?? '', right.id ?? '')
  || compareText(left.code ?? '', right.code ?? '')
  || compareText(left.severity, right.severity)
  || compareText(left.message, right.message)
  || compareText(left.path ?? '', right.path ?? '')
  || compareText(left.target === undefined ? '' : identityKey(left.target), right.target === undefined ? '' : identityKey(right.target))
);

const parseNavigationRequest = (input: unknown): {
  nodes: ParsedNode[];
  routes: ParsedRoute[];
  viewport: WorkflowViewportState;
  selection: { nodes: MutableIdentity[]; routes: MutableIdentity[]; focus?: MutableIdentity };
  diagnostics: ParsedDiagnostic[];
  preferences: WorkflowNavigationPreferences;
  semanticZoom: WorkflowSemanticZoomThresholds;
  maxOverscan: number;
  maxOperations: number;
  usedOperations: number;
  navigation?: { command: WorkflowNavigationCommand; current?: MutableIdentity };
} => {
  const state: ParseState = { active: new WeakSet<object>(), aggregatePoints: 0, aggregateText: 0 };
  const root = enterRecord(input, '$', state);
  const optionsPath = '$["options"]';
  const optionsRecord = enterRecord(dataValue(root, 'options', '$'), optionsPath, state);
  const maxOperations = safeInteger(dataValue(optionsRecord, 'maxOperations', optionsPath), propertyPath(optionsPath, 'maxOperations'));
  const maxOverscan = nonNegative(dataValue(optionsRecord, 'maxOverscan', optionsPath), propertyPath(optionsPath, 'maxOverscan'));
  leave(optionsRecord, state);

  const scenePath = '$["scene"]';
  const sceneRecord = enterRecord(dataValue(root, 'scene', '$'), scenePath, state);
  parsePath(dataValue(sceneRecord, 'workflowPath', scenePath), propertyPath(scenePath, 'workflowPath'), state);
  const nodesPath = propertyPath(scenePath, 'nodes');
  const routesPath = propertyPath(scenePath, 'routes');
  const nodesArray = enterArray(dataValue(sceneRecord, 'nodes', scenePath), nodesPath, MAX_NODES, 'NAVIGATION_NODE_LIMIT_EXCEEDED', state);
  const routesArray = enterArray(dataValue(sceneRecord, 'routes', scenePath), routesPath, MAX_ROUTES, 'NAVIGATION_ROUTE_LIMIT_EXCEEDED', state);

  const diagnosticsPath = '$["diagnostics"]';
  const diagnosticsArray = enterArray(
    dataValue(root, 'diagnostics', '$'), diagnosticsPath, MAX_DIAGNOSTICS,
    'NAVIGATION_DIAGNOSTIC_LIMIT_EXCEEDED', state,
  );
  const selectionPath = '$[\"selection\"]';
  const selectionRecord = enterRecord(dataValue(root, 'selection', '$'), selectionPath, state);
  const selectedNodesPath = propertyPath(selectionPath, 'nodes');
  const selectedRoutesPath = propertyPath(selectionPath, 'routes');
  const selectedNodesArray = enterArray(
    dataValue(selectionRecord, 'nodes', selectionPath), selectedNodesPath, MAX_NODES,
    'NAVIGATION_NODE_LIMIT_EXCEEDED', state,
  );
  const selectedRoutesArray = enterArray(
    dataValue(selectionRecord, 'routes', selectionPath), selectedRoutesPath, MAX_ROUTES,
    'NAVIGATION_ROUTE_LIMIT_EXCEEDED', state,
  );
  const navigationValue = dataValue(root, 'navigation', '$', false);
  const aggregatePoints = preflightRoutePointCount(routesArray, routesPath, state);
  const usedOperations = requiredOperations(
    nodesArray.length,
    routesArray.length,
    diagnosticsArray.length,
    aggregatePoints,
    selectedNodesArray.length + selectedRoutesArray.length,
    navigationValue !== undefined,
  );
  if (usedOperations > maxOperations) budgetFailure(maxOperations);
  const selectedNodes: MutableIdentity[] = [];
  const selectedRoutes: MutableIdentity[] = [];
  const selectionKeys = new Set<string>();
  for (let index = 0; index < selectedNodesArray.length; index += 1) {
    const identity = parseIdentity(
      arrayValue(selectedNodesArray, index, selectedNodesPath),
      indexPath(selectedNodesPath, index),
      state,
      'node',
    );
    const key = identityKey(identity);
    if (selectionKeys.has(key)) {
      return fail('NAVIGATION_DUPLICATE_IDENTITY', 'Selection identity is duplicated.', indexPath(selectedNodesPath, index));
    }
    selectionKeys.add(key);
    selectedNodes.push(identity);
  }
  leave(selectedNodesArray.source, state);
  for (let index = 0; index < selectedRoutesArray.length; index += 1) {
    const identity = parseIdentity(
      arrayValue(selectedRoutesArray, index, selectedRoutesPath),
      indexPath(selectedRoutesPath, index),
      state,
      'route',
    );
    const key = identityKey(identity);
    if (selectionKeys.has(key)) {
      return fail('NAVIGATION_DUPLICATE_IDENTITY', 'Selection identity is duplicated.', indexPath(selectedRoutesPath, index));
    }
    selectionKeys.add(key);
    selectedRoutes.push(identity);
  }
  leave(selectedRoutesArray.source, state);
  const selectionFocusValue = dataValue(selectionRecord, 'focus', selectionPath, false);
  const selection = {
    nodes: selectedNodes,
    routes: selectedRoutes,
    focus: selectionFocusValue === undefined
      ? undefined
      : parseIdentity(selectionFocusValue, propertyPath(selectionPath, 'focus'), state),
  };
  leave(selectionRecord, state);

  const nodes: ParsedNode[] = [];
  const routes: ParsedRoute[] = [];
  const identities = new Set<string>();
  for (let index = 0; index < nodesArray.length; index += 1) {
    const parsed = parseNode(arrayValue(nodesArray, index, nodesPath), indexPath(nodesPath, index), state);
    if (identities.has(parsed.key)) {
      return fail('NAVIGATION_DUPLICATE_IDENTITY', 'Node or route identity is duplicated.', indexPath(nodesPath, index));
    }
    identities.add(parsed.key);
    nodes.push(parsed);
  }
  leave(nodesArray.source, state);
  for (let index = 0; index < routesArray.length; index += 1) {
    const parsed = parseRoute(arrayValue(routesArray, index, routesPath), indexPath(routesPath, index), state);
    if (identities.has(parsed.key)) {
      return fail('NAVIGATION_DUPLICATE_IDENTITY', 'Node or route identity is duplicated.', indexPath(routesPath, index));
    }
    identities.add(parsed.key);
    routes.push(parsed);
  }
  leave(routesArray.source, state);
  leave(sceneRecord, state);

  const viewportPath = '$["viewport"]';
  const viewportRecord = enterRecord(dataValue(root, 'viewport', '$'), viewportPath, state);
  const viewport: WorkflowViewportState = {
    x: finite(dataValue(viewportRecord, 'x', viewportPath), propertyPath(viewportPath, 'x')),
    y: finite(dataValue(viewportRecord, 'y', viewportPath), propertyPath(viewportPath, 'y')),
    width: positive(dataValue(viewportRecord, 'width', viewportPath), propertyPath(viewportPath, 'width')),
    height: positive(dataValue(viewportRecord, 'height', viewportPath), propertyPath(viewportPath, 'height')),
    scale: positive(dataValue(viewportRecord, 'scale', viewportPath), propertyPath(viewportPath, 'scale')),
    overscan: nonNegative(dataValue(viewportRecord, 'overscan', viewportPath, false) ?? 0, propertyPath(viewportPath, 'overscan')),
  };
  leave(viewportRecord, state);
  if (!Number.isFinite(viewport.width / viewport.scale) || !Number.isFinite(viewport.height / viewport.scale)) {
    return fail('NAVIGATION_INVALID_VIEWPORT', 'Viewport world dimensions must be finite.', viewportPath);
  }


  const diagnostics: ParsedDiagnostic[] = [];
  for (let index = 0; index < diagnosticsArray.length; index += 1) {
    diagnostics.push(parseDiagnostic(arrayValue(diagnosticsArray, index, diagnosticsPath), indexPath(diagnosticsPath, index), state));
  }
  leave(diagnosticsArray.source, state);

  const preferencesPath = '$["preferences"]';
  const preferencesRecord = enterRecord(dataValue(root, 'preferences', '$'), preferencesPath, state);
  const reducedMotion = dataValue(preferencesRecord, 'reducedMotion', preferencesPath);
  const highContrast = dataValue(preferencesRecord, 'highContrast', preferencesPath);
  const pointer = dataValue(preferencesRecord, 'pointer', preferencesPath);
  if (typeof reducedMotion !== 'boolean' || typeof highContrast !== 'boolean' || (pointer !== 'fine' && pointer !== 'coarse')) {
    return fail('NAVIGATION_INVALID_PREFERENCES', 'Accessibility preferences are invalid.', preferencesPath);
  }
  const preferences: WorkflowNavigationPreferences = { reducedMotion, highContrast, pointer };
  leave(preferencesRecord, state);

  const zoomPath = '$["semanticZoom"]';
  const zoomRecord = enterRecord(dataValue(root, 'semanticZoom', '$'), zoomPath, state);
  const overviewBelow = positive(dataValue(zoomRecord, 'overviewBelow', zoomPath), propertyPath(zoomPath, 'overviewBelow'));
  const detailAt = positive(dataValue(zoomRecord, 'detailAt', zoomPath), propertyPath(zoomPath, 'detailAt'));
  if (overviewBelow >= detailAt) {
    return fail('NAVIGATION_INVALID_SEMANTIC_ZOOM', 'Semantic zoom thresholds must be increasing.', zoomPath);
  }
  const semanticZoom: WorkflowSemanticZoomThresholds = { overviewBelow, detailAt };
  leave(zoomRecord, state);

  let navigation: { command: WorkflowNavigationCommand; current?: MutableIdentity } | undefined;
  if (navigationValue !== undefined) {
    const navigationPath = '$["navigation"]';
    const navigationRecord = enterRecord(navigationValue, navigationPath, state);
    const command = dataValue(navigationRecord, 'command', navigationPath);
    if (command !== 'up' && command !== 'down' && command !== 'left' && command !== 'right'
      && command !== 'next' && command !== 'previous') {
      return fail('NAVIGATION_INVALID_COMMAND', 'Navigation command is invalid.', propertyPath(navigationPath, 'command'));
    }
    const currentValue = dataValue(navigationRecord, 'current', navigationPath, false);
    navigation = {
      command,
      current: currentValue === undefined
        ? undefined
        : parseIdentity(currentValue, propertyPath(navigationPath, 'current'), state),
    };
    leave(navigationRecord, state);
  }
  leave(root, state);

  return {
    nodes, routes, viewport, selection, diagnostics, preferences, semanticZoom,
    maxOverscan, maxOperations, usedOperations, navigation,
  };
};

const intersectsBounds = (left: MutableBounds, right: MutableBounds): boolean => (
  left.x <= right.x + right.width && left.x + left.width >= right.x
  && left.y <= right.y + right.height && left.y + left.height >= right.y
);

const pointInBounds = (point: MutablePoint, bounds: MutableBounds): boolean => (
  point.x >= bounds.x && point.x <= bounds.x + bounds.width
  && point.y >= bounds.y && point.y <= bounds.y + bounds.height
);

const orientation = (a: MutablePoint, b: MutablePoint, c: MutablePoint): number => {
  const scale = Math.max(
    Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y), Math.abs(c.x), Math.abs(c.y), 1,
  );
  const ax = a.x / scale;
  const ay = a.y / scale;
  return (b.x / scale - ax) * (c.y / scale - ay)
    - (b.y / scale - ay) * (c.x / scale - ax);
};

const between = (value: number, first: number, second: number): boolean => (
  value >= Math.min(first, second) && value <= Math.max(first, second)
);

const segmentsIntersect = (a: MutablePoint, b: MutablePoint, c: MutablePoint, d: MutablePoint): boolean => {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0))
    && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
  if (abC === 0 && between(c.x, a.x, b.x) && between(c.y, a.y, b.y)) return true;
  if (abD === 0 && between(d.x, a.x, b.x) && between(d.y, a.y, b.y)) return true;
  if (cdA === 0 && between(a.x, c.x, d.x) && between(a.y, c.y, d.y)) return true;
  return cdB === 0 && between(b.x, c.x, d.x) && between(b.y, c.y, d.y);
};

const routeVisible = (route: ParsedRoute, viewport: MutableBounds): boolean => {
  if (!intersectsBounds(route.bounds, viewport)) return false;
  const leftTop = { x: viewport.x, y: viewport.y };
  const rightTop = { x: viewport.x + viewport.width, y: viewport.y };
  const rightBottom = { x: viewport.x + viewport.width, y: viewport.y + viewport.height };
  const leftBottom = { x: viewport.x, y: viewport.y + viewport.height };
  for (let index = 0; index < route.points.length; index += 1) {
    if (pointInBounds(route.points[index]!, viewport)) return true;
    if (index === 0) continue;
    const start = route.points[index - 1]!;
    const end = route.points[index]!;
    if (segmentsIntersect(start, end, leftTop, rightTop)
      || segmentsIntersect(start, end, rightTop, rightBottom)
      || segmentsIntersect(start, end, rightBottom, leftBottom)
      || segmentsIntersect(start, end, leftBottom, leftTop)) return true;
  }
  return false;
};

const unionBounds = (nodes: readonly ParsedNode[], routes: readonly ParsedRoute[]): MutableBounds => {
  if (nodes.length === 0 && routes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const item of [...nodes, ...routes]) {
    minX = Math.min(minX, item.bounds.x);
    minY = Math.min(minY, item.bounds.y);
    maxX = Math.max(maxX, item.bounds.x + item.bounds.width);
    maxY = Math.max(maxY, item.bounds.y + item.bounds.height);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return fail('NAVIGATION_INVALID_BOUNDS', 'Scene fit bounds must be finite.', '$["scene"]');
  }
  return { x: minX, y: minY, width, height };
};

const distanceOrder = (
  current: MutablePoint,
  left: ParsedItem,
  right: ParsedItem,
  command: 'up' | 'down' | 'left' | 'right',
): number => {
  const coordinateScale = Math.max(
    Math.abs(current.x),
    Math.abs(current.y),
    Math.abs(left.center.x),
    Math.abs(left.center.y),
    Math.abs(right.center.x),
    Math.abs(right.center.y),
  );
  const currentX = coordinateScale === 0 ? 0 : current.x / coordinateScale;
  const currentY = coordinateScale === 0 ? 0 : current.y / coordinateScale;
  const leftDx = coordinateScale === 0 ? 0 : left.center.x / coordinateScale - currentX;
  const leftDy = coordinateScale === 0 ? 0 : left.center.y / coordinateScale - currentY;
  const rightDx = coordinateScale === 0 ? 0 : right.center.x / coordinateScale - currentX;
  const rightDy = coordinateScale === 0 ? 0 : right.center.y / coordinateScale - currentY;
  const leftDistance = leftDx ** 2 + leftDy ** 2;
  const rightDistance = rightDx ** 2 + rightDy ** 2;
  const leftAxis = command === 'left' || command === 'right' ? Math.abs(leftDx) : Math.abs(leftDy);
  const rightAxis = command === 'left' || command === 'right' ? Math.abs(rightDx) : Math.abs(rightDy);
  const leftCross = command === 'left' || command === 'right' ? Math.abs(leftDy) : Math.abs(leftDx);
  const rightCross = command === 'left' || command === 'right' ? Math.abs(rightDy) : Math.abs(rightDx);
  return compareNumber(leftDistance, rightDistance)
    || compareNumber(leftAxis, rightAxis)
    || compareNumber(leftCross, rightCross)
    || compareText(left.key, right.key);
};

const inHalfPlane = (
  current: MutablePoint,
  candidate: MutablePoint,
  command: 'up' | 'down' | 'left' | 'right',
): boolean => {
  if (command === 'up') return candidate.y < current.y;
  if (command === 'down') return candidate.y > current.y;
  if (command === 'left') return candidate.x < current.x;
  return candidate.x > current.x;
};

const focusFor = (item: ParsedItem, ordered: readonly ParsedItem[], wrapped: boolean): WorkflowNavigationFocus => ({
  identity: copyIdentity(item.identity), accessibleName: item.accessibleName, kind: item.identity.kind,
  position: ordered.indexOf(item) + 1, count: ordered.length, wrapped,
});

const resolveFocus = (
  navigation: { command: WorkflowNavigationCommand; current?: MutableIdentity } | undefined,
  ordered: ParsedItem[],
  diagnostics: ParsedDiagnostic[],
): WorkflowNavigationFocus | null => {
  if (navigation === undefined || ordered.length === 0) return null;
  if (navigation.current === undefined) return focusFor(ordered[0]!, ordered, false);
  const currentKey = identityKey(navigation.current);
  const currentIndex = ordered.findIndex(item => item.key === currentKey);
  if (currentIndex < 0) {
    diagnostics.push({
      code: 'NAVIGATION_CURRENT_FOCUS_NOT_FOUND', severity: 'error',
      message: 'The requested current focus is not present in the workflow scene.',
      path: '$["navigation"]["current"]', target: copyIdentity(navigation.current),
    });
    return null;
  }
  if (navigation.command === 'next') {
    const nextIndex = (currentIndex + 1) % ordered.length;
    return focusFor(ordered[nextIndex]!, ordered, nextIndex === 0);
  }
  if (navigation.command === 'previous') {
    const previousIndex = (currentIndex - 1 + ordered.length) % ordered.length;
    return focusFor(ordered[previousIndex]!, ordered, currentIndex === 0);
  }
  const current = ordered[currentIndex]!;
  const directionalCommand = navigation.command as 'up' | 'down' | 'left' | 'right';
  let best: ParsedItem | undefined;
  for (const candidate of ordered) {
    if (candidate === current || !inHalfPlane(current.center, candidate.center, directionalCommand)) continue;
    if (best === undefined || distanceOrder(current.center, candidate, best, directionalCommand) < 0) {
      best = candidate;
    }
  }
  return focusFor(best ?? current, ordered, false);
};

const plural = (count: number, singular: string): string => `${count} ${singular}${count === 1 ? '' : 's'}`;

export const computeWorkflowNavigation = (request: WorkflowNavigationRequest): WorkflowNavigationResult => {
  const parsed = parseNavigationRequest(request);
  const nodes = [...parsed.nodes].sort(canonicalItemOrder);
  const routes = [...parsed.routes].sort(canonicalItemOrder);
  const ordered: ParsedItem[] = [...nodes, ...routes].sort(canonicalItemOrder);
  const sceneKeys = new Set(ordered.map(item => item.key));
  const selectedNodes = new Set<string>();
  const selectedRoutes = new Set<string>();
  for (const identity of parsed.selection.nodes) {
    const key = identityKey(identity);
    if (sceneKeys.has(key)) selectedNodes.add(key);
    else parsed.diagnostics.push({
      code: 'NAVIGATION_SELECTION_NOT_FOUND',
      severity: 'warning',
      message: 'A selected node is not present in the workflow scene.',
      path: '$[\"selection\"][\"nodes\"]',
      target: copyIdentity(identity),
    });
  }
  for (const identity of parsed.selection.routes) {
    const key = identityKey(identity);
    if (sceneKeys.has(key)) selectedRoutes.add(key);
    else parsed.diagnostics.push({
      code: 'NAVIGATION_SELECTION_NOT_FOUND',
      severity: 'warning',
      message: 'A selected route is not present in the workflow scene.',
      path: '$[\"selection\"][\"routes\"]',
      target: copyIdentity(identity),
    });
  }
  const selected = new Set([...selectedNodes, ...selectedRoutes]);
  const selectedFocusKey = parsed.selection.focus === undefined ? undefined : identityKey(parsed.selection.focus);
  if (parsed.selection.focus !== undefined && !sceneKeys.has(selectedFocusKey!)) {
    parsed.diagnostics.push({
      code: 'NAVIGATION_SELECTION_FOCUS_NOT_FOUND',
      severity: 'warning',
      message: 'The selected focus is not present in the workflow scene.',
      path: '$[\"selection\"][\"focus\"]',
      target: copyIdentity(parsed.selection.focus),
    });
  }
  const focus = resolveFocus(parsed.navigation, ordered, parsed.diagnostics);
  const focusedKey = focus === null ? selectedFocusKey : identityKey(focus.identity);
  if (parsed.diagnostics.length > MAX_DIAGNOSTICS) {
    return fail('NAVIGATION_DIAGNOSTIC_LIMIT_EXCEEDED', 'Output diagnostics exceed their fixed limit.', '$[\"diagnostics\"]');
  }
  parsed.diagnostics.sort(diagnosticOrder);

  const overscan = Math.min(parsed.viewport.overscan ?? 0, parsed.maxOverscan);
  const scaledOverscan = overscan / parsed.viewport.scale;
  const visibleBounds: MutableBounds = {
    x: parsed.viewport.x - scaledOverscan,
    y: parsed.viewport.y - scaledOverscan,
    width: parsed.viewport.width / parsed.viewport.scale + scaledOverscan * 2,
    height: parsed.viewport.height / parsed.viewport.scale + scaledOverscan * 2,
  };
  if (!Object.values(visibleBounds).every(Number.isFinite)
    || !Number.isFinite(visibleBounds.x + visibleBounds.width)
    || !Number.isFinite(visibleBounds.y + visibleBounds.height)) {
    return fail('NAVIGATION_INVALID_VIEWPORT', 'Viewport visibility bounds must have finite extents.', '$["viewport"]');
  }
  const visibleNodes: ParsedNode[] = [];
  const virtualizedNodes: ParsedNode[] = [];
  for (const node of nodes) {
    (intersectsBounds(node.bounds, visibleBounds) ? visibleNodes : virtualizedNodes).push(node);
  }
  const visibleRoutes: ParsedRoute[] = [];
  const virtualizedRoutes: ParsedRoute[] = [];
  for (const route of routes) {
    (routeVisible(route, visibleBounds) ? visibleRoutes : virtualizedRoutes).push(route);
  }
  const fitBounds = unionBounds(nodes, routes);

  const accessibilityItems: WorkflowNavigationAccessibilityItem[] = ordered.map((item, index) => ({
    identity: copyIdentity(item.identity),
    accessibleName: item.accessibleName,
    visualLabel: item.visualLabel,
    fullValue: item.accessibleName,
    truncated: item.visualLabel.length < item.accessibleName.length
      && (item.visualLabel.endsWith('…') || item.visualLabel.endsWith('...')),
    selected: selected.has(item.key),
    focused: focusedKey === item.key,
    kind: item.identity.kind,
    position: index + 1,
    count: ordered.length,
    wrapped: false,
  }));
  const diagnostics: WorkflowNavigationDiagnostic[] = parsed.diagnostics.map(item => ({
    ...(item.id === undefined ? {} : { id: item.id }),
    ...(item.code === undefined ? {} : { code: item.code }),
    severity: item.severity,
    message: item.message,
    ...(item.path === undefined ? {} : { path: item.path }),
    ...(item.target === undefined ? {} : { target: copyIdentity(item.target) }),
  }));
  const semanticLevel = parsed.viewport.scale < parsed.semanticZoom.overviewBelow
    ? 'overview'
    : parsed.viewport.scale < parsed.semanticZoom.detailAt ? 'compact' : 'detail';

  const result: WorkflowNavigationResult = {
    status: 'computed',
    visibility: {
      overscan,
      visibleNodes: visibleNodes.map(item => copyIdentity(item.identity)),
      virtualizedNodes: virtualizedNodes.map(item => copyIdentity(item.identity)),
      visibleRoutes: visibleRoutes.map(item => copyIdentity(item.identity)),
      virtualizedRoutes: virtualizedRoutes.map(item => copyIdentity(item.identity)),
    },
    counts: { nodes: nodes.length, routes: routes.length, focusableItems: ordered.length },
    semanticZoom: {
      level: semanticLevel,
      showPorts: semanticLevel === 'detail',
      showContent: semanticLevel === 'detail',
    },
    fit: { bounds: copyBounds(fitBounds) },
    outline: nodes.map(item => ({
      identity: copyIdentity(item.identity), accessibleName: item.accessibleName, bounds: copyBounds(item.bounds),
    })),
    minimap: {
      bounds: copyBounds(fitBounds), nodeCount: nodes.length, routeCount: routes.length,
      nodes: nodes.map(item => ({ identity: copyIdentity(item.identity), bounds: copyBounds(item.bounds) })),
      routes: routes.map(item => ({ identity: copyIdentity(item.identity), bounds: copyBounds(item.bounds) })),
    },
    accessibility: {
      graphSummary: `${plural(nodes.length, 'node')} and ${plural(routes.length, 'route')}; ${plural(ordered.length, 'focusable item')}.`,
      viewportSummary: `${plural(visibleNodes.length, 'visible node')} and ${plural(virtualizedNodes.length, 'virtualized node')}; ${plural(visibleRoutes.length, 'visible route')} and ${plural(virtualizedRoutes.length, 'virtualized route')}.`,
      selectionSummary: `${plural(selectedNodes.size, 'node')} and ${plural(selectedRoutes.size, 'route')} selected.`,
      diagnosticSummary: diagnostics.length === 0 ? 'No diagnostics' : diagnostics.map(item => item.message).join('; '),
      items: accessibilityItems,
    },
    presentation: {
      motion: {
        animateTransitions: !parsed.preferences.reducedMotion,
        instruction: parsed.preferences.reducedMotion
          ? 'Apply viewport and focus changes without animation.'
          : 'Viewport and focus transitions may animate.',
      },
      contrast: {
        highContrast: parsed.preferences.highContrast,
        instruction: parsed.preferences.highContrast
          ? 'Use system high-contrast colors with the non-color focus and diagnostic cues.'
          : 'Preserve non-color focus and diagnostic cues in the active color scheme.',
      },
      focusCue: { visible: true, usesColorOnly: false, cue: 'outline-and-indicator' },
      diagnosticCue: { usesColorOnly: false, includesText: true, cue: 'shape-icon-and-text' },
      pointer: parsed.preferences.pointer === 'coarse'
        ? {
          minimumTargetSize: { width: 44, height: 44 }, hoverRequired: false,
          instruction: 'Expose every hover action as a persistent touch-safe control.',
        }
        : {
          minimumTargetSize: { width: 24, height: 24 }, hoverRequired: false,
          instruction: 'Expose every hover action through focus and a persistent control.',
        },
    },
    diagnostics,
    focus,
    operationCount: {
      limit: parsed.maxOperations,
      used: parsed.usedOperations,
      exhausted: false,
      measurement: 'operation-count',
    },
  };
  return deepFreeze(result);
};

const parseViewportOnly = (value: unknown, path: string, state: ParseState): Omit<WorkflowViewportState, 'overscan'> => {
  const record = enterRecord(value, path, state);
  const viewport = {
    x: finite(dataValue(record, 'x', path), propertyPath(path, 'x')),
    y: finite(dataValue(record, 'y', path), propertyPath(path, 'y')),
    width: positive(dataValue(record, 'width', path), propertyPath(path, 'width')),
    height: positive(dataValue(record, 'height', path), propertyPath(path, 'height')),
    scale: positive(dataValue(record, 'scale', path), propertyPath(path, 'scale')),
  };
  leave(record, state);
  if (!Number.isFinite(viewport.width / viewport.scale) || !Number.isFinite(viewport.height / viewport.scale)) {
    return fail('NAVIGATION_INVALID_VIEWPORT', 'Viewport world dimensions must be finite.', path);
  }
  return viewport;
};

export const applyViewportNavigation = (request: ViewportNavigationRequest): ViewportNavigationResult => {
  const state: ParseState = { active: new WeakSet<object>(), aggregatePoints: 0, aggregateText: 0 };
  const root = enterRecord(request, '$', state);
  const viewport = parseViewportOnly(dataValue(root, 'viewport', '$'), '$["viewport"]', state);
  const limitsPath = '$["limits"]';
  const limitsRecord = enterRecord(dataValue(root, 'limits', '$'), limitsPath, state);
  const minScale = positive(dataValue(limitsRecord, 'minScale', limitsPath), propertyPath(limitsPath, 'minScale'));
  const maxScale = positive(dataValue(limitsRecord, 'maxScale', limitsPath), propertyPath(limitsPath, 'maxScale'));
  if (minScale > maxScale) return fail('NAVIGATION_INVALID_SCALE_LIMITS', 'Scale limits must be ordered.', limitsPath);
  leave(limitsRecord, state);
  const trigger = dataValue(root, 'trigger', '$');
  if (trigger !== 'keyboard' && trigger !== 'pointer' && trigger !== 'programmatic') {
    return fail('NAVIGATION_INVALID_TRIGGER', 'Viewport trigger is invalid.', '$["trigger"]');
  }
  const operationPath = '$["operation"]';
  const operationRecord = enterRecord(dataValue(root, 'operation', '$'), operationPath, state);
  const kind = dataValue(operationRecord, 'kind', operationPath);
  let nextViewport: Omit<WorkflowViewportState, 'overscan'>;
  let keyboardCommands: readonly string[];
  if (kind === 'zoom') {
    const factor = positive(dataValue(operationRecord, 'factor', operationPath), propertyPath(operationPath, 'factor'));
    const anchor = parsePoint(dataValue(operationRecord, 'anchor', operationPath), propertyPath(operationPath, 'anchor'), state);
    const scale = Math.min(maxScale, Math.max(minScale, viewport.scale * factor));
    const worldAnchorX = viewport.x + anchor.x / viewport.scale;
    const worldAnchorY = viewport.y + anchor.y / viewport.scale;
    nextViewport = {
      ...viewport,
      x: worldAnchorX - anchor.x / scale,
      y: worldAnchorY - anchor.y / scale,
      scale,
    };
    keyboardCommands = ['Control++', 'Control+-'];
  } else if (kind === 'pan') {
    const delta = parsePoint(dataValue(operationRecord, 'delta', operationPath), propertyPath(operationPath, 'delta'), state);
    nextViewport = { ...viewport, x: viewport.x + delta.x, y: viewport.y + delta.y };
    keyboardCommands = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
  } else if (kind === 'fit') {
    const target = parseBounds(dataValue(operationRecord, 'bounds', operationPath), propertyPath(operationPath, 'bounds'), state);
    const padding = nonNegative(dataValue(operationRecord, 'padding', operationPath), propertyPath(operationPath, 'padding'));
    const paddedWidth = target.width + padding * 2;
    const paddedHeight = target.height + padding * 2;
    if (!Number.isFinite(paddedWidth) || !Number.isFinite(paddedHeight) || paddedWidth <= 0 || paddedHeight <= 0) {
      return fail('NAVIGATION_INVALID_BOUNDS', 'Fit bounds and padding must produce finite extents.', operationPath);
    }
    const scale = Math.min(maxScale, Math.max(minScale, Math.min(viewport.width / paddedWidth, viewport.height / paddedHeight)));
    nextViewport = { ...viewport, x: target.x - padding, y: target.y - padding, scale };
    keyboardCommands = ['0'];
  } else {
    return fail('NAVIGATION_INVALID_VIEWPORT_OPERATION', 'Viewport operation kind is invalid.', propertyPath(operationPath, 'kind'));
  }
  leave(operationRecord, state);
  leave(root, state);
  if (!Object.values(nextViewport).every(Number.isFinite)) {
    return fail('NAVIGATION_INVALID_VIEWPORT', 'Viewport operation produced non-finite state.', '$["viewport"]');
  }
  return deepFreeze({
    viewport: nextViewport,
    instruction: { operation: kind, keyboardSupported: true as const, keyboardCommands, trigger },
  });
};
