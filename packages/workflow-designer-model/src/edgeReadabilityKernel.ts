import type { EdgeReadabilityDiagnosticCode } from './modelDiagnosticCodes.js';
import type { InitialLayoutPoint } from './initialLayout.js';
import type { EdgeRoutingPort, RoutedEdge } from './edgeRouting.js';

export type CrossingTreatmentMode = 'bridge' | 'gap' | 'halo' | 'elevation';
export type EdgeReadabilityOrientation = 'horizontal' | 'vertical';

export interface RouteLabelDescriptor {
  readonly workflowPath: readonly string[];
  readonly edgeId: string;
  readonly text: string;
  readonly role?: string;
  readonly sourcePath: readonly string[];
}

export interface EdgeReadabilityOptions {
  readonly crossingTreatment: CrossingTreatmentMode;
  readonly treatmentSize: number;
  readonly maxOperations: number;
}

export interface EdgeReadabilityRequest {
  readonly routes: readonly RoutedEdge[];
  readonly labels: readonly RouteLabelDescriptor[];
  readonly options: EdgeReadabilityOptions;
}

export interface EdgeReadabilityTreatment {
  readonly mode: CrossingTreatmentMode;
  readonly size: number;
  readonly edgeId: string;
  readonly segmentIndex: number;
  readonly axis: EdgeReadabilityOrientation;
  readonly from: InitialLayoutPoint;
  readonly to: InitialLayoutPoint;
  readonly localFrom: InitialLayoutPoint;
  readonly localTo: InitialLayoutPoint;
}

export interface EdgeCrossingInstruction {
  readonly workflowPath: readonly string[];
  readonly edgeIds: readonly [string, string];
  readonly point: InitialLayoutPoint;
  readonly localPoint: InitialLayoutPoint;
  readonly treatment: EdgeReadabilityTreatment;
}

export interface EdgeLabelInstruction extends RouteLabelDescriptor {
  readonly segmentIndex: number;
  readonly anchor: InitialLayoutPoint;
  readonly localAnchor: InitialLayoutPoint;
  readonly orientation: EdgeReadabilityOrientation;
}

export interface EdgeReadabilityDiagnostic {
  readonly code: EdgeReadabilityDiagnosticCode | (string & {});
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly path: string;
}

export interface EdgeReadabilityResult {
  readonly status: 'readable' | 'fallback';
  readonly routes: readonly RoutedEdge[];
  readonly crossings: readonly EdgeCrossingInstruction[];
  readonly labels: readonly EdgeLabelInstruction[];
  readonly diagnostics: readonly EdgeReadabilityDiagnostic[];
  readonly operationCount: Readonly<{
    readonly limit: number;
    readonly used: number;
    readonly exhausted: boolean;
    readonly measurement: 'operation-count';
  }>;
}

export const MAX_ROUTES = 20_000;
export const MAX_LABELS = 20_000;
export const MAX_POINTS = 200_000;
export const MAX_PATH_DEPTH = 128;
export const MAX_ARRAY_LENGTH = 200_000;
export const MAX_TEXT_LENGTH = 4_096;
export const MAX_AGGREGATE_TEXT_UNITS = 1_000_000;
const MAX_CROSSINGS = 10_000;
const MAX_LABEL_INSTRUCTIONS = 5_000;
const MAX_DIAGNOSTICS = 256;
const MAX_OUTPUT_OBJECTS = 400_000;
const MAX_OUTPUT_RECORD_PROPERTIES = 32;
const BUDGET_EXCEEDED = Symbol('edge-readability-budget-exceeded');
const OUTPUT_EXCEEDED = Symbol('edge-readability-output-exceeded');

export type MutablePoint = { x: number; y: number };
export type MutableEndpoint = { workflowPath: readonly string[]; id: string };
export type MutablePort = { side: EdgeRoutingPort['side']; offset: number; point: MutablePoint; localPoint: MutablePoint };
export type MutableRoute = {
  id: string;
  workflowPath: readonly string[];
  source: MutableEndpoint;
  target: MutableEndpoint;
  sourcePort: MutablePort;
  targetPort: MutablePort;
  laneIndex: number;
  points: readonly MutablePoint[];
  localPoints: readonly MutablePoint[];
};
export type MutableLabel = { workflowPath: readonly string[]; edgeId: string; text: string; role?: string; sourcePath: readonly string[] };
type Segment = {
  route: MutableRoute;
  index: number;
  start: MutablePoint;
  end: MutablePoint;
  axis: EdgeReadabilityOrientation;
  length: number;
  minimum: number;
  maximum: number;
};
type NormalizedRouteSet = {
  routes: MutableRoute[];
  scopeKeys: ReadonlyMap<MutableRoute, string>;
  identityKeys: ReadonlyMap<MutableRoute, string>;
  inputIndices: ReadonlyMap<MutableRoute, number>;
  frames: ReadonlyMap<string, MutablePoint>;
};
type ResolvedLabel = { label: MutableLabel; labelIndex: number; route: MutableRoute; scopeKey: string };

export class Meter {
  used = 0;
  exhausted = false;
  outputObjects = 0;

  constructor(readonly limit: number) {}

  reserve(count = 1): void {
    if (!Number.isSafeInteger(count) || count < 0 || this.used > this.limit - count) {
      this.exhausted = true;
      throw BUDGET_EXCEEDED;
    }
    this.used += count;
  }

  allocate(count: number): void {
    this.reserve(count);
    if (this.outputObjects > MAX_OUTPUT_OBJECTS - count) {
      this.exhausted = true;
      throw OUTPUT_EXCEEDED;
    }
    this.outputObjects += count;
  }

  release(count: number): void {
    this.outputObjects -= count;
  }
}

const diagnostic = (code: EdgeReadabilityDiagnosticCode, message: string, path: string): EdgeReadabilityDiagnostic => ({
  code, severity: 'error', message, path,
});

// Only owned output reaches this traversal. Small diagnostics/fallbacks are
// unmetered; successful results reserve before enumeration and freeze their
// operation count last so it includes the complete traversal.
const freezeOwned = <T>(root: T, meter?: Meter, operationCount?: { used: number }): T => {
  const pending: object[] = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = new WeakSet<object>();
  let count = 0;
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    if (meter) {
      count += 1;
      if (count > MAX_OUTPUT_OBJECTS) throw OUTPUT_EXCEEDED;
    }
    if (meter && Array.isArray(value)) {
      meter.reserve(value.length + 1);
      for (let index = 0; index < value.length; index += 1) {
        const child = value[index] as unknown;
        if (child !== null && typeof child === 'object') pending.push(child);
      }
    } else {
      // Successful records have fixed shapes; reserve before enumeration.
      meter?.reserve(MAX_OUTPUT_RECORD_PROPERTIES + 1);
      // Enumerate the same owned enumerable fields without allocating a values array per record.
      const owned = value as Readonly<Record<string, unknown>>;
      for (const key in owned) {
        if (!Object.hasOwn(owned, key)) continue;
        const child = owned[key];
        if (child !== null && typeof child === 'object') pending.push(child);
      }
    }
    if (!meter || (value !== root && value !== operationCount)) Object.freeze(value);
  }
  if (operationCount && meter) {
    operationCount.used = meter.used;
    Object.freeze(operationCount);
  }
  if (meter && root !== null && typeof root === 'object') Object.freeze(root);
  return root;
};

const diagnosticString = (item: object, key: string, path: string): string => {
  const fieldPath = `${path}.${key}`;
  const descriptor = descriptorOf(item, key, fieldPath, true);
  if (!descriptor || !('value' in descriptor) || typeof descriptor.value !== 'string') {
    throw new TypeError(`${fieldPath} must be an own data string.`);
  }
  return descriptor.value;
};

export class EdgeReadabilityError extends Error {
  readonly diagnostics: readonly EdgeReadabilityDiagnostic[];

  constructor(diagnostics: readonly EdgeReadabilityDiagnostic[], cause?: unknown) {
    super('Edge readability input is invalid.');
    this.name = 'EdgeReadabilityError';
    const arrayInput = isArray(diagnostics, 'diagnostics', true);
    const lengthDescriptor = arrayInput ? descriptorOf(diagnostics, 'length', 'diagnostics', true) : undefined;
    if (!arrayInput) throw new TypeError('diagnostics must be an array.');
    if (!lengthDescriptor || !('value' in lengthDescriptor) || typeof lengthDescriptor.value !== 'number'
      || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0) {
      throw new TypeError('diagnostics must have an own data length.');
    }
    const snapshots: EdgeReadabilityDiagnostic[] = [];
    const length = Math.min(lengthDescriptor.value, MAX_DIAGNOSTICS);
    for (let index = 0; index < length; index += 1) {
      const path = `diagnostics[${index}]`;
      const itemDescriptor = descriptorOf(diagnostics, String(index), path, true);
      const itemIsArray = isArray(itemDescriptor?.value, path, true);
      if (!itemDescriptor || !('value' in itemDescriptor) || itemDescriptor.value === null
        || typeof itemDescriptor.value !== 'object' || itemIsArray) {
        throw new TypeError(`${path} must be an own data object.`);
      }
      const item = itemDescriptor.value as object;
      const code = diagnosticString(item, 'code', path);
      const severity = diagnosticString(item, 'severity', path);
      if (severity !== 'error' && severity !== 'warning') {
        throw new TypeError(`${path}.severity is invalid.`);
      }
      snapshots.push({
        code,
        severity,
        message: diagnosticString(item, 'message', path),
        path: diagnosticString(item, 'path', path),
      });
    }
    this.diagnostics = freezeOwned(snapshots);
    if (cause !== undefined) (this as Error & { cause?: unknown }).cause = cause;
  }
}

export const fail = (code: EdgeReadabilityDiagnosticCode, message: string, path: string, cause?: unknown): never => {
  throw new EdgeReadabilityError([diagnostic(code, message, path)], cause);
};

const compareNumber = (left: number, right: number): number => left < right ? -1 : left > right ? 1 : 0;
const serializedStringCost = (value: string): number => {
  let cost = 2;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x22 || code === 0x5c || code === 0x08 || code === 0x09
      || code === 0x0a || code === 0x0c || code === 0x0d) cost += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length
      && value.charCodeAt(index + 1) >= 0xdc00 && value.charCodeAt(index + 1) <= 0xdfff) {
      cost += 2;
      index += 1;
    } else if (code < 0x20 || (code >= 0xd800 && code <= 0xdfff)) cost += 6;
    else cost += 1;
  }
  return cost;
};
const serializedPathCost = (path: readonly string[]): number => {
  let cost = 2 + Math.max(0, path.length - 1);
  for (const segment of path) cost += serializedStringCost(segment);
  return cost;
};
const pathKey = (path: readonly string[], meter: Meter): string => {
  meter.reserve(path.length + 1);
  let textLength = 0;
  for (const segment of path) textLength += segment.length;
  meter.reserve(textLength + 1);
  const cost = serializedPathCost(path);
  meter.reserve(cost);
  return JSON.stringify(path);
};
const routeKey = (path: readonly string[], id: string, meter: Meter): string => {
  meter.reserve(path.length + 1);
  let textLength = id.length;
  for (const segment of path) textLength += segment.length;
  meter.reserve(textLength + 1);
  const cost = serializedPathCost(path) + serializedStringCost(id) + 3;
  meter.reserve(cost);
  return JSON.stringify([path, id]);
};
const compareTextBounded = (left: string, right: string): number => {
  const sharedLength = Math.min(left.length, right.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const difference = left.charCodeAt(index) - right.charCodeAt(index);
    if (difference !== 0) return difference < 0 ? -1 : 1;
  }
  return compareNumber(left.length, right.length);
};
const worstSortComparisonCost = <T>(
  items: readonly T[],
  meter: Meter,
  textFields: readonly ((item: T) => number)[],
  numericFields = 0,
): number => {
  meter.reserve(items.length * textFields.length + 1);
  const maximumLengths = textFields.map(() => 0);
  for (const item of items) {
    for (let fieldIndex = 0; fieldIndex < textFields.length; fieldIndex += 1) {
      maximumLengths[fieldIndex] = Math.max(maximumLengths[fieldIndex]!, textFields[fieldIndex]!(item));
    }
  }
  return maximumLengths.reduce((total, length) => total + length + 1, numericFields);
};
const stableBoundedSort = <T>(
  items: T[],
  meter: Meter,
  worstComparisonCost: number,
  compare: (left: T, right: T) => number,
): void => {
  meter.reserve();
  if (items.length <= 1) return;
  const passes = Math.ceil(Math.log2(items.length));
  const comparisonWork = items.length * passes * worstComparisonCost;
  const moveWork = items.length * passes + (passes % 2 === 1 ? items.length : 0);
  meter.reserve(comparisonWork + moveWork);
  meter.allocate(items.length);
  try {
    const buffer = new Array<T>(items.length);
    let source = items;
    let target = buffer;
    for (let width = 1; width < items.length; width *= 2) {
      for (let start = 0; start < items.length; start += width * 2) {
        const middle = Math.min(start + width, items.length);
        const end = Math.min(start + width * 2, items.length);
        let left = start;
        let right = middle;
        let destination = start;
        while (left < middle && right < end) {
          const takeLeft = compare(source[left]!, source[right]!) <= 0;
          target[destination++] = source[takeLeft ? left++ : right++]!;
        }
        while (left < middle) target[destination++] = source[left++]!;
        while (right < end) target[destination++] = source[right++]!;
      }
      const previousSource = source;
      source = target;
      target = previousSource;
    }
    if (source !== items) {
      for (let index = 0; index < items.length; index += 1) items[index] = source[index]!;
    }
  } finally {
    meter.release(items.length);
  }
};
export const indexPath = (base: string, index: number): string => `${base}[${index}]`;
export const propertyPath = (base: string, property: string): string => `${base}[${JSON.stringify(property)}]`;
const sameNumber = (left: number, right: number): boolean => left === right;
const samePoint = (left: InitialLayoutPoint, right: InitialLayoutPoint): boolean => (
  sameNumber(left.x, right.x) && sameNumber(left.y, right.y)
);

export const reflectionFailure = (path: string, error: unknown, diagnosticInput = false): never => {
  if (diagnosticInput) throw new TypeError(`${path} is unreadable.`, { cause: error });
  return fail('EDGE_READABILITY_NON_PLAIN_INPUT', 'Input reflection failed.', path, error);
};
export const descriptorOf = (value: object, key: PropertyKey, path: string, diagnosticInput = false): PropertyDescriptor | undefined => {
  try {
    return Object.getOwnPropertyDescriptor(value, key);
  } catch (error) {
    return reflectionFailure(path, error, diagnosticInput);
  }
};

export const isArray = (value: unknown, path: string, diagnosticInput = false): boolean => {
  try {
    return Array.isArray(value);
  } catch (error) {
    return reflectionFailure(path, error, diagnosticInput);
  }
};

export interface AdmissionState {
  readonly meter: Meter;
  aggregatePoints: number;
  aggregateTextUnits: number;
}

export const finiteNumber = (value: unknown, path: string, state: AdmissionState): number => {
  state.meter.reserve();
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail('EDGE_READABILITY_INVALID_NUMBER', 'Expected a finite number.', path);
  }
  return value;
};

export const exactString = (value: unknown, path: string, state: AdmissionState, allowBlank = false): string => {
  if (typeof value === 'function') {
    return fail('EDGE_READABILITY_EXECUTABLE_INPUT', 'Executable values are not supported.', path);
  }
  if (typeof value !== 'string') return fail('EDGE_READABILITY_INVALID_STRING', 'Expected a string.', path);
  if (value.length > MAX_TEXT_LENGTH) return fail('EDGE_READABILITY_TEXT_LIMIT_EXCEEDED', 'Text is too long.', path);
  if (state.aggregateTextUnits > MAX_AGGREGATE_TEXT_UNITS - value.length) {
    return fail('EDGE_READABILITY_AGGREGATE_TEXT_LIMIT_EXCEEDED', 'Declared text exceeds the aggregate limit.', path);
  }
  state.aggregateTextUnits += value.length;
  state.meter.reserve(value.length + 1);
  if (!allowBlank && value.length === 0) return fail('EDGE_READABILITY_INVALID_STRING', 'Expected a non-empty string.', path);
  return value;
};
const buffer = new ArrayBuffer(8);
const view = new DataView(buffer);
const SIGN = 0x8000_0000_0000_0000n;
const floatBits = (value: number): bigint => {
  view.setFloat64(0, value === 0 ? 0 : value, false);
  return view.getBigUint64(0, false);
};
const floatOrdinal = (value: number): bigint => {
  const bits = floatBits(value);
  return (bits & SIGN) === 0n ? SIGN + bits : SIGN - (bits & ~SIGN);
};
const withinUlps = (left: number, right: number, ulps: bigint): boolean => {
  if (left === right) return true;
  const a = floatOrdinal(left);
  const b = floatOrdinal(right);
  return (a > b ? a - b : b - a) <= ulps;
};

// Subtracting large local/world coordinates can amplify rounding in the much
// smaller inferred frame. An exact bidirectional affine join proves consistency
// without spending any additional ULP tolerance on that cancellation.
const matchesTranslation = (
  absolute: number, local: number, inferredFrame: number, frame: number, exactFrame = frame,
): boolean => (
  withinUlps(inferredFrame, frame, 8n)
  || (local + exactFrame === absolute && absolute - exactFrame === local)
);

const adjacentToward = (value: number, target: number): number => {
  if (value === target) return value;
  if (value === 0) return target > 0 ? Number.MIN_VALUE : -Number.MIN_VALUE;
  const bits = floatBits(value);
  view.setBigUint64(0, (target > value) === (value > 0) ? bits + 1n : bits - 1n, false);
  return view.getFloat64(0, false);
};

const binadeFloor = (value: number): number => {
  const exponent = Number((floatBits(value) >> 52n) & 0x7ffn);
  return 2 ** (exponent === 0 ? -1022 : exponent - 1023);
};

const safeDifference = (left: number, right: number, path: string): number => {
  const result = left - right;
  if (!Number.isFinite(result)) return fail('EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY', 'Geometry difference is not finite.', path);
  return result;
};

const safeMidpoint = (left: number, right: number, path: string): number => {
  const sum = left + right;
  const result = Number.isFinite(sum) ? sum / 2 : left / 2 + right / 2;
  if (!Number.isFinite(result)) return fail('EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY', 'Geometry midpoint is not finite.', path);
  return result;
};

const validateAndNormalize = (routes: readonly MutableRoute[], meter: Meter): NormalizedRouteSet => {
  type RouteEntry = { route: MutableRoute; inputIndex: number; scopeKey: string; identityKey: string };
  const entries: RouteEntry[] = [];
  for (let inputIndex = 0; inputIndex < routes.length; inputIndex += 1) {
    const route = routes[inputIndex]!;
    const scopeKey = pathKey(route.workflowPath, meter);
    entries.push({ route, inputIndex, scopeKey, identityKey: routeKey(route.workflowPath, route.id, meter) });
  }
  stableBoundedSort(entries, meter, worstSortComparisonCost(
    entries, meter, [entry => entry.scopeKey.length, entry => entry.route.id.length],
  ), (left, right) => (
    compareTextBounded(left.scopeKey, right.scopeKey)
    || compareTextBounded(left.route.id, right.route.id)
  ));
  const identities = new Set<string>();
  const frames = new Map<string, MutablePoint>();
  const routeFrames = new Map<MutableRoute, MutablePoint>();
  for (let routeIndex = 0; routeIndex < entries.length; routeIndex += 1) {
    meter.reserve(2);
    const entry = entries[routeIndex]!;
    const route = entry.route;
    const path = indexPath('$["routes"]', entry.inputIndex);
    if (identities.has(entry.identityKey)) return fail('EDGE_READABILITY_DUPLICATE_ROUTE', 'Route identity is duplicated.', propertyPath(path, 'id'));
    identities.add(entry.identityKey);
    if (pathKey(route.source.workflowPath, meter) !== entry.scopeKey) {
      return fail('EDGE_READABILITY_ENDPOINT_SCOPE_MISMATCH', 'Source workflow path does not match the route.', `${path}["source"]["workflowPath"]`);
    }
    if (pathKey(route.target.workflowPath, meter) !== entry.scopeKey) {
      return fail('EDGE_READABILITY_ENDPOINT_SCOPE_MISMATCH', 'Target workflow path does not match the route.', `${path}["target"]["workflowPath"]`);
    }
    if (route.points.length !== route.localPoints.length) {
      return fail('EDGE_READABILITY_POINT_COUNT_MISMATCH', 'Absolute and local point counts differ.', `${path}["localPoints"]`);
    }
    if (!samePoint(route.sourcePort.point, route.points[0]!) || !samePoint(route.sourcePort.localPoint, route.localPoints[0]!)) {
      return fail('EDGE_READABILITY_SOURCE_PORT_MISMATCH', 'Source port must equal the first route point.', `${path}["sourcePort"]`);
    }
    const last = route.points.length - 1;
    if (!samePoint(route.targetPort.point, route.points[last]!) || !samePoint(route.targetPort.localPoint, route.localPoints[last]!)) {
      return fail('EDGE_READABILITY_TARGET_PORT_MISMATCH', 'Target port must equal the final route point.', `${path}["targetPort"]`);
    }
    const routeFrame = {
      x: safeDifference(route.points[0]!.x, route.localPoints[0]!.x, `${path}["localPoints"][0]["x"]`),
      y: safeDifference(route.points[0]!.y, route.localPoints[0]!.y, `${path}["localPoints"][0]["y"]`),
    };
    const canonicalFrame = frames.get(entry.scopeKey) ?? routeFrame;
    for (let pointIndex = 0; pointIndex < route.points.length; pointIndex += 1) {
      meter.reserve();
      const pointFrameX = safeDifference(route.points[pointIndex]!.x, route.localPoints[pointIndex]!.x, `${path}["localPoints"][${pointIndex}]["x"]`);
      const pointFrameY = safeDifference(route.points[pointIndex]!.y, route.localPoints[pointIndex]!.y, `${path}["localPoints"][${pointIndex}]["y"]`);
      if (!matchesTranslation(route.points[pointIndex]!.x, route.localPoints[pointIndex]!.x, pointFrameX, routeFrame.x, canonicalFrame.x)
        || !matchesTranslation(route.points[pointIndex]!.y, route.localPoints[pointIndex]!.y, pointFrameY, routeFrame.y, canonicalFrame.y)) {
        return fail('EDGE_READABILITY_TRANSLATION_MISMATCH', 'Route points do not share one translation.', `${path}["localPoints"][${pointIndex}]`);
      }
    }
    const scope = entry.scopeKey;
    if (!frames.has(scope)) frames.set(scope, canonicalFrame);
    if (!matchesTranslation(route.points[0]!.x, route.localPoints[0]!.x, routeFrame.x, canonicalFrame.x)
      || !matchesTranslation(route.points[0]!.y, route.localPoints[0]!.y, routeFrame.y, canonicalFrame.y)) {
      return fail('EDGE_READABILITY_SCOPE_FRAME_MISMATCH', 'Routes in one workflow path must share one coordinate frame.', path);
    }
    meter.reserve();
    routeFrames.set(route, canonicalFrame);
    meter.reserve(route.points.length * 2 + 1);
    for (let segmentIndex = 0; segmentIndex < route.points.length - 1; segmentIndex += 1) {
      const absoluteStart = route.points[segmentIndex]!;
      const absoluteEnd = route.points[segmentIndex + 1]!;
      const localStartX = safeDifference(absoluteStart.x, canonicalFrame.x, `${path}["localPoints"][${segmentIndex}]["x"]`);
      const localStartY = safeDifference(absoluteStart.y, canonicalFrame.y, `${path}["localPoints"][${segmentIndex}]["y"]`);
      const localEndX = safeDifference(absoluteEnd.x, canonicalFrame.x, `${path}["localPoints"][${segmentIndex + 1}]["x"]`);
      const localEndY = safeDifference(absoluteEnd.y, canonicalFrame.y, `${path}["localPoints"][${segmentIndex + 1}]["y"]`);
      if (samePoint(absoluteStart, absoluteEnd)) {
        return fail('EDGE_READABILITY_ZERO_LENGTH_SEGMENT', 'Routed edges must not contain zero-length segments.', `${path}["points"][${segmentIndex + 1}]`);
      }
      if (localStartX === localEndX && localStartY === localEndY) {
        return fail('EDGE_READABILITY_ZERO_LENGTH_SEGMENT', 'Normalized local geometry must not collapse.', `${path}["localPoints"][${segmentIndex + 1}]`);
      }
      const absoluteOrthogonal = absoluteStart.x === absoluteEnd.x || absoluteStart.y === absoluteEnd.y;
      const localOrthogonal = localStartX === localEndX || localStartY === localEndY;
      if (!absoluteOrthogonal || !localOrthogonal) {
        return fail('EDGE_READABILITY_DIAGONAL_SEGMENT', 'Routed edges must be orthogonal.', `${path}["points"][${segmentIndex + 1}]`);
      }
      if ((absoluteStart.x === absoluteEnd.x) !== (localStartX === localEndX)) {
        return fail('EDGE_READABILITY_TRANSLATION_MISMATCH', 'Local and absolute segments disagree.', `${path}["localPoints"][${segmentIndex + 1}]`);
      }
    }
    for (let pointIndex = 0; pointIndex < route.points.length; pointIndex += 1) {
      const point = route.points[pointIndex]!;
      const localX = safeDifference(point.x, canonicalFrame.x, `${path}["localPoints"][${pointIndex}]["x"]`);
      const localY = safeDifference(point.y, canonicalFrame.y, `${path}["localPoints"][${pointIndex}]["y"]`);
      if (localX + canonicalFrame.x !== point.x || localY + canonicalFrame.y !== point.y) {
        return fail('EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY', 'Canonical local geometry cannot reproduce the absolute route.', `${path}["localPoints"][${pointIndex}]`);
      }
    }
  }
  const normalized: MutableRoute[] = [];
  const scopeKeys = new Map<MutableRoute, string>();
  const identityKeys = new Map<MutableRoute, string>();
  const inputIndices = new Map<MutableRoute, number>();
  for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
    meter.reserve();
    const entry = entries[entryIndex]!;
    const { route } = entry;
    meter.allocate(route.points.length * 2 + route.workflowPath.length * 3 + 10);
    const canonicalFrame = routeFrames.get(route)!;
    const path = indexPath('$["routes"]', entry.inputIndex);
    const last = route.points.length - 1;
    const localPoints = route.points.map((point, pointIndex) => ({
      x: safeDifference(point.x, canonicalFrame.x, `${path}["localPoints"][${pointIndex}]["x"]`),
      y: safeDifference(point.y, canonicalFrame.y, `${path}["localPoints"][${pointIndex}]["y"]`),
    }));
    const normalizedRoute: MutableRoute = {
      id: route.id,
      workflowPath: [...route.workflowPath],
      source: { workflowPath: [...route.source.workflowPath], id: route.source.id },
      target: { workflowPath: [...route.target.workflowPath], id: route.target.id },
      sourcePort: {
        side: route.sourcePort.side, offset: route.sourcePort.offset,
        point: { x: route.sourcePort.point.x, y: route.sourcePort.point.y },
        localPoint: { ...localPoints[0]! },
      },
      targetPort: {
        side: route.targetPort.side, offset: route.targetPort.offset,
        point: { x: route.targetPort.point.x, y: route.targetPort.point.y },
        localPoint: { ...localPoints[last]! },
      },
      laneIndex: route.laneIndex,
      points: route.points.map(point => ({ x: point.x, y: point.y })),
      localPoints,
    };
    normalized.push(normalizedRoute);
    scopeKeys.set(normalizedRoute, entry.scopeKey);
    identityKeys.set(normalizedRoute, entry.identityKey);
    inputIndices.set(normalizedRoute, entry.inputIndex);
  }
  return { routes: normalized, scopeKeys, identityKeys, inputIndices, frames };
};

const makeSegments = (route: MutableRoute, inputIndex: number, meter: Meter): Segment[] => {
  meter.reserve(route.points.length);
  const result: Segment[] = [];
  for (let index = 0; index < route.points.length - 1; index += 1) {
    const start = route.points[index]!;
    const end = route.points[index + 1]!;
    const axis: EdgeReadabilityOrientation = start.y === end.y ? 'horizontal' : 'vertical';
    const length = axis === 'horizontal' ? Math.abs(end.x - start.x) : Math.abs(end.y - start.y);
    if (!Number.isFinite(length) || length === 0) {
      return fail(
        'EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY',
        'Segment length is not representable.',
        `$["routes"][${inputIndex}]["points"][${index + 1}]`,
      );
    }
    const startCoordinate = axis === 'horizontal' ? start.x : start.y;
    const endCoordinate = axis === 'horizontal' ? end.x : end.y;
    result.push({
      route, index, start, end, axis, length,
      minimum: Math.min(startCoordinate, endCoordinate),
      maximum: Math.max(startCoordinate, endCoordinate),
    });
  }
  return result;
};

const buildSegments = (
  routes: readonly MutableRoute[],
  inputIndices: ReadonlyMap<MutableRoute, number>,
  meter: Meter,
): Map<MutableRoute, Segment[]> => {
  const segments = new Map<MutableRoute, Segment[]>();
  for (const route of routes) {
    meter.reserve();
    segments.set(route, makeSegments(route, inputIndices.get(route)!, meter));
  }
  return segments;
};

const between = (value: number, left: number, right: number): boolean => value >= Math.min(left, right) && value <= Math.max(left, right);
const segmentInterior = (point: MutablePoint, segment: Segment): boolean => (
  segment.axis === 'horizontal'
    ? point.x > segment.minimum && point.x < segment.maximum
    : point.y > segment.minimum && point.y < segment.maximum
);
const straightAtOccurrence = (segment: Segment, point: MutablePoint, meter: Meter): boolean => {
  meter.reserve();
  let waypoint = -1;
  if (samePoint(point, segment.start)) waypoint = segment.index;
  else if (samePoint(point, segment.end)) waypoint = segment.index + 1;
  if (waypoint <= 0 || waypoint >= segment.route.points.length - 1) return false;
  const previous = segment.route.points[waypoint - 1]!;
  const current = segment.route.points[waypoint]!;
  const next = segment.route.points[waypoint + 1]!;
  return (previous.x === current.x && current.x === next.x)
    || (previous.y === current.y && current.y === next.y);
};
const endpointOccurrence = (segment: Segment, point: MutablePoint): boolean => (
  (segment.index === 0 && samePoint(point, segment.start))
  || (segment.index === segment.route.points.length - 2 && samePoint(point, segment.end))
);

const intersection = (left: Segment, right: Segment): MutablePoint | undefined => {
  if (left.axis === right.axis) return undefined;
  const horizontal = left.axis === 'horizontal' ? left : right;
  const vertical = left.axis === 'vertical' ? left : right;
  const x = vertical.start.x;
  const y = horizontal.start.y;
  // Most perpendicular segment pairs do not meet. Allocate only actual hits;
  // their inclusive bounds and subsequent occurrence checks remain unchanged.
  if (x < horizontal.minimum || x > horizontal.maximum
    || y < vertical.minimum || y > vertical.maximum) return undefined;
  return { x, y };
};

const treatmentFor = (
  segment: Segment,
  point: MutablePoint,
  mode: CrossingTreatmentMode,
  requestedSize: number,
  frame: MutablePoint,
  meter: Meter,
): EdgeReadabilityTreatment => {
  const coordinate = segment.axis === 'horizontal' ? point.x : point.y;
  const startCoordinate = segment.axis === 'horizontal' ? segment.start.x : segment.start.y;
  const direction = (segment.axis === 'horizontal' ? segment.end.x : segment.end.y) > startCoordinate ? 1 : -1;
  const distance = Math.abs(coordinate - startCoordinate);
  const size = Math.min(requestedSize, segment.length);
  let fromDistance = Math.max(0, distance - size / 2);
  let toDistance = Math.min(segment.length, fromDistance + size);
  fromDistance = Math.max(0, toDistance - size);
  const endCoordinate = segment.axis === 'horizontal' ? segment.end.x : segment.end.y;
  const fromCoordinate = fromDistance === 0
    ? startCoordinate
    : fromDistance === segment.length ? endCoordinate : startCoordinate + direction * fromDistance;
  const toCoordinate = toDistance === 0
    ? startCoordinate
    : toDistance === segment.length ? endCoordinate : startCoordinate + direction * toDistance;
  const from = segment.axis === 'horizontal' ? { x: fromCoordinate, y: point.y } : { x: point.x, y: fromCoordinate };
  const to = segment.axis === 'horizontal' ? { x: toCoordinate, y: point.y } : { x: point.x, y: toCoordinate };
  let actualSize = segment.axis === 'horizontal' ? Math.abs(to.x - from.x) : Math.abs(to.y - from.y);
  const fromProgress = direction * (fromCoordinate - startCoordinate);
  const toProgress = direction * (toCoordinate - startCoordinate);
  if (!Number.isFinite(actualSize) || actualSize === 0 || actualSize > requestedSize
    || fromProgress < 0 || toProgress < fromProgress || toProgress > segment.length
    || !between(fromCoordinate, startCoordinate, endCoordinate) || !between(toCoordinate, startCoordinate, endCoordinate)) {
    return fail('EDGE_READABILITY_TREATMENT_PRECISION_COLLAPSE', 'Treatment is not representable at this coordinate.', '$["options"]["treatmentSize"]');
  }
  const localFrom = { x: safeDifference(from.x, frame.x, '$["crossings"]'), y: safeDifference(from.y, frame.y, '$["crossings"]') };
  const localTo = { x: safeDifference(to.x, frame.x, '$["crossings"]'), y: safeDifference(to.y, frame.y, '$["crossings"]') };
  const axis = segment.axis === 'horizontal' ? 'x' : 'y';
  let localSize = Math.abs(localTo[axis] - localFrom[axis]);
  if (Number.isFinite(localSize) && localSize > 0
    && (localSize !== actualSize || localFrom[axis] + frame[axis] !== from[axis] || localTo[axis] + frame[axis] !== to[axis])) {
    // Inward rounding or clipping at an exact binary-spacing boundary can
    // construct a smaller treatment with equal world/local lengths. Never
    // expand the interval or waive the strict checks; real collapse still fails.
    for (let candidate = 0; candidate < 4; candidate += 1) {
      meter.reserve(16);
      let candidateFrom: number;
      let candidateTo: number;
      if (candidate < 3) {
        candidateFrom = candidate === 1 ? from[axis] : adjacentToward(from[axis], to[axis]);
        candidateTo = candidate === 0 ? to[axis] : adjacentToward(to[axis], from[axis]);
      } else {
        meter.reserve(12);
        const localCoordinate = coordinate - frame[axis];
        const worldBinade = binadeFloor(coordinate);
        const localBinade = binadeFloor(localCoordinate);
        const localLower = localCoordinate >= 0 ? localBinade : -2 * localBinade;
        const localUpper = localCoordinate >= 0 ? 2 * localBinade : -localBinade;
        let lower = Math.max(
          Math.min(from[axis], to[axis]),
          coordinate >= 0 ? worldBinade : -2 * worldBinade,
          localLower + frame[axis],
        );
        let upper = Math.min(
          Math.max(from[axis], to[axis]),
          coordinate >= 0 ? 2 * worldBinade : -worldBinade,
          localUpper + frame[axis],
        );
        // Projecting an exact local binary-spacing boundary can round just
        // outside that binade. Round inward before testing the exact interval.
        meter.reserve(2);
        if (lower - frame[axis] < localLower) {
          meter.reserve(4);
          lower = adjacentToward(lower, coordinate);
        }
        if (upper - frame[axis] > localUpper) {
          meter.reserve(4);
          upper = adjacentToward(upper, coordinate);
        }
        candidateFrom = direction > 0 ? lower : upper;
        candidateTo = direction > 0 ? upper : lower;
      }
      const candidateSize = Math.abs(candidateTo - candidateFrom);
      const candidateLocalFrom = candidateFrom - frame[axis];
      const candidateLocalTo = candidateTo - frame[axis];
      if (!Number.isFinite(candidateSize) || candidateSize === 0 || candidateSize > actualSize || candidateSize > requestedSize
        || direction * (candidateTo - candidateFrom) <= 0
        || !between(candidateFrom, from[axis], to[axis]) || !between(candidateTo, from[axis], to[axis])
        || !between(coordinate, candidateFrom, candidateTo)
        || Math.abs(candidateLocalTo - candidateLocalFrom) !== candidateSize
        || candidateLocalFrom + frame[axis] !== candidateFrom || candidateLocalTo + frame[axis] !== candidateTo) continue;
      from[axis] = candidateFrom;
      to[axis] = candidateTo;
      localFrom[axis] = candidateLocalFrom;
      localTo[axis] = candidateLocalTo;
      actualSize = candidateSize;
      localSize = candidateSize;
      break;
    }
  }
  if (!Number.isFinite(localSize) || localSize === 0 || localSize !== actualSize || localSize > requestedSize) {
    return fail('EDGE_READABILITY_TREATMENT_PRECISION_COLLAPSE', 'Treatment collapses in the local coordinate frame.', '$["options"]["treatmentSize"]');
  }
  if (localFrom.x + frame.x !== from.x || localFrom.y + frame.y !== from.y
    || localTo.x + frame.x !== to.x || localTo.y + frame.y !== to.y) {
    return fail('EDGE_READABILITY_TREATMENT_PRECISION_COLLAPSE', 'Treatment frames cannot be represented consistently.', '$["options"]["treatmentSize"]');
  }
  return { mode, size: actualSize, edgeId: segment.route.id, segmentIndex: segment.index, axis: segment.axis, from, to, localFrom, localTo };
};

const buildCrossings = (
  routes: MutableRoute[],
  scopeKeys: ReadonlyMap<MutableRoute, string>,
  frames: ReadonlyMap<string, MutablePoint>,
  segments: ReadonlyMap<MutableRoute, Segment[]>,
  mode: CrossingTreatmentMode,
  treatmentSize: number,
  meter: Meter,
): EdgeCrossingInstruction[] => {
  const scopes = new Map<string, MutableRoute[]>();
  for (const route of routes) {
    meter.reserve();
    const scope = scopeKeys.get(route)!;
    const collection = scopes.get(scope);
    if (collection) collection.push(route); else scopes.set(scope, [route]);
  }
  const result: EdgeCrossingInstruction[] = [];
  for (const [scope, scopedRoutes] of scopes) {
    for (let leftIndex = 0; leftIndex < scopedRoutes.length; leftIndex += 1) {
      const leftRoute = scopedRoutes[leftIndex]!;
      const leftSegments = segments.get(leftRoute)!;
      for (let rightIndex = leftIndex + 1; rightIndex < scopedRoutes.length; rightIndex += 1) {
        meter.reserve();
        const rightSegments = segments.get(scopedRoutes[rightIndex]!)!;
        const rightRoute = scopedRoutes[rightIndex]!;
        let crossingPoints: Map<number, Set<number>> | undefined;
        let pairCrossings: EdgeCrossingInstruction[] | undefined;
        for (let leftSegmentIndex = 0; leftSegmentIndex < leftSegments.length; leftSegmentIndex += 1) {
          const leftSegment = leftSegments[leftSegmentIndex]!;
          for (let rightSegmentIndex = 0; rightSegmentIndex < rightSegments.length; rightSegmentIndex += 1) {
            meter.reserve();
            const rightSegment = rightSegments[rightSegmentIndex]!;
            const point = intersection(leftSegment, rightSegment);
            if (!point) continue;
            if (endpointOccurrence(leftSegment, point) || endpointOccurrence(rightSegment, point)) continue;
            const proper = segmentInterior(point, leftSegment) || segmentInterior(point, rightSegment)
              || straightAtOccurrence(leftSegment, point, meter) || straightAtOccurrence(rightSegment, point, meter);
            if (!proper) continue;
            // Pair identity is already fixed by this loop. Numeric coordinates
            // avoid re-serializing the same scope and long edge IDs for every hit.
            meter.reserve(2);
            const ordinates = crossingPoints?.get(point.x);
            if (ordinates?.has(point.y)) continue;
            if (result.length + (pairCrossings?.length ?? 0) >= MAX_CROSSINGS) throw OUTPUT_EXCEEDED;
            meter.reserve(10);
            meter.reserve(2);
            if (!crossingPoints) {
              meter.reserve();
              crossingPoints = new Map<number, Set<number>>();
            }
            if (ordinates) ordinates.add(point.y);
            else {
              meter.reserve();
              crossingPoints.set(point.x, new Set([point.y]));
            }
            // Routes were already sorted by scope and ID during normalization.
            const treatmentSegment = rightSegment;
            const frame = frames.get(scope)!;
            meter.allocate(leftRoute.workflowPath.length + 12);
            const localPoint = {
              x: safeDifference(point.x, frame.x, '$["crossings"]'),
              y: safeDifference(point.y, frame.y, '$["crossings"]'),
            };
            if (localPoint.x + frame.x !== point.x || localPoint.y + frame.y !== point.y) {
              return fail('EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY', 'Crossing frames cannot be represented consistently.', '$["crossings"]');
            }
            const instruction: EdgeCrossingInstruction = {
              workflowPath: [...leftRoute.workflowPath],
              edgeIds: [leftRoute.id, rightRoute.id],
              point,
              localPoint,
              treatment: treatmentFor(treatmentSegment, point, mode, treatmentSize, frame, meter),
            };
            if (!pairCrossings) {
              meter.reserve();
              pairCrossings = [];
            }
            pairCrossings.push(instruction);
          }
        }
        if (pairCrossings) {
          stableBoundedSort(pairCrossings, meter, 2, (left, right) => (
            compareNumber(left.point.x, right.point.x) || compareNumber(left.point.y, right.point.y)
          ));
          meter.reserve(pairCrossings.length);
          for (const crossing of pairCrossings) result.push(crossing);
        }
      }
    }
  }
  return result;
};

const resolveLabels = (
  routes: MutableRoute[],
  routeKeys: ReadonlyMap<MutableRoute, string>,
  labels: readonly MutableLabel[],
  meter: Meter,
): ResolvedLabel[] => {
  const routeIndex = new Map<string, MutableRoute>();
  for (const route of routes) { meter.reserve(); routeIndex.set(routeKeys.get(route)!, route); }
  const identities = new Set<string>();
  const resolved: ResolvedLabel[] = [];
  for (let labelIndex = 0; labelIndex < labels.length; labelIndex += 1) {
    const label = labels[labelIndex]!;
    const identity = routeKey(label.workflowPath, label.edgeId, meter);
    if (identities.has(identity)) {
      return fail('EDGE_READABILITY_DUPLICATE_LABEL', 'A route may have at most one label descriptor.', `$["labels"][${labelIndex}]["edgeId"]`);
    }
    identities.add(identity);
    const route = routeIndex.get(identity);
    if (!route) return fail('EDGE_READABILITY_UNKNOWN_LABEL_ROUTE', 'Label route reference is missing or ambiguous.', `$["labels"][${labelIndex}]["edgeId"]`);
    resolved.push({ label, labelIndex, route, scopeKey: pathKey(label.workflowPath, meter) });
  }
  return resolved;
};

const buildLabels = (
  resolved: readonly ResolvedLabel[],
  segments: ReadonlyMap<MutableRoute, Segment[]>,
  frames: ReadonlyMap<string, MutablePoint>,
  meter: Meter,
): EdgeLabelInstruction[] => {
  const result: EdgeLabelInstruction[] = [];
  const scopeKeys = new Map<EdgeLabelInstruction, string>();
  for (const row of resolved) {
    meter.reserve();
    const { label, labelIndex, route } = row;
    meter.reserve(label.text.length + 1);
    if (label.text.trim().length === 0) continue;
    if (result.length >= MAX_LABEL_INSTRUCTIONS) throw OUTPUT_EXCEEDED;
    const routeSegments = segments.get(route)!;
    let selected = routeSegments[0]!;
    for (let index = 1; index < routeSegments.length; index += 1) {
      meter.reserve();
      if (routeSegments[index]!.length > selected.length) selected = routeSegments[index]!;
    }
    meter.allocate(label.workflowPath.length + label.sourcePath.length + 6);
    const anchor = {
      x: safeMidpoint(selected.start.x, selected.end.x, `$["labels"][${labelIndex}]`),
      y: safeMidpoint(selected.start.y, selected.end.y, `$["labels"][${labelIndex}]`),
    };
    const frame = frames.get(row.scopeKey)!;
    const localAnchor = {
      x: safeDifference(anchor.x, frame.x, `$["labels"][${labelIndex}]`),
      y: safeDifference(anchor.y, frame.y, `$["labels"][${labelIndex}]`),
    };
    if (localAnchor.x + frame.x !== anchor.x || localAnchor.y + frame.y !== anchor.y) {
      meter.reserve();
      // Midpoints commute with translation in real arithmetic, but rounding a
      // world midpoint before subtraction can select a value that no local
      // double reconstructs. Construct that derived point in the canonical
      // local frame instead; authored route points remain untouched.
      const localStart = route.localPoints[selected.index]!;
      const localEnd = route.localPoints[selected.index + 1]!;
      const midpointX = safeMidpoint(localStart.x, localEnd.x, `$["labels"][${labelIndex}]`);
      const midpointY = safeMidpoint(localStart.y, localEnd.y, `$["labels"][${labelIndex}]`);
      if (localAnchor.x + frame.x !== anchor.x) {
        anchor.x = midpointX + frame.x;
        localAnchor.x = safeDifference(anchor.x, frame.x, `$["labels"][${labelIndex}]`);
      }
      if (localAnchor.y + frame.y !== anchor.y) {
        anchor.y = midpointY + frame.y;
        localAnchor.y = safeDifference(anchor.y, frame.y, `$["labels"][${labelIndex}]`);
      }
      if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)
        || !between(anchor.x, selected.start.x, selected.end.x)
        || !between(anchor.y, selected.start.y, selected.end.y)
        || (selected.start.x !== selected.end.x && (anchor.x === selected.start.x || anchor.x === selected.end.x))
        || (selected.start.y !== selected.end.y && (anchor.y === selected.start.y || anchor.y === selected.end.y))) {
        return fail('EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY', 'Label frames cannot be represented consistently.', `$["labels"][${labelIndex}]`);
      }
    }
    if (localAnchor.x + frame.x !== anchor.x || localAnchor.y + frame.y !== anchor.y) {
      return fail('EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY', 'Label frames cannot be represented consistently.', `$["labels"][${labelIndex}]`);
    }
    const instruction: EdgeLabelInstruction = {
      workflowPath: [...label.workflowPath], edgeId: label.edgeId, text: label.text,
      ...(label.role === undefined ? {} : { role: label.role }), sourcePath: [...label.sourcePath],
      segmentIndex: selected.index,
      anchor,
      localAnchor,
      orientation: selected.axis,
    };
    result.push(instruction);
    scopeKeys.set(instruction, row.scopeKey);
  }
  stableBoundedSort(result, meter, worstSortComparisonCost(
    result, meter, [label => scopeKeys.get(label)!.length, label => label.edgeId.length],
  ), (left, right) => (
    compareTextBounded(scopeKeys.get(left)!, scopeKeys.get(right)!)
    || compareTextBounded(left.edgeId, right.edgeId)
  ));
  return result;
};


const fallback = (
  meter: Meter,
  code: EdgeReadabilityDiagnosticCode = 'EDGE_READABILITY_BUDGET_EXCEEDED',
): EdgeReadabilityResult => freezeOwned({
  status: 'fallback' as const,
  routes: [],
  crossings: [],
  labels: [],
  diagnostics: [diagnostic(code, 'Edge readability analysis exceeded a fixed safety limit.', '$')],
  operationCount: {
    limit: meter.limit, used: meter.used, exhausted: true, measurement: 'operation-count' as const,
  },
});

export interface AdmittedReadabilityRequest {
  readonly routes: readonly MutableRoute[];
  readonly labels: readonly MutableLabel[];
  readonly options: EdgeReadabilityOptions;
}

export const runEdgeReadability = <T>(
  input: T,
  meter: Meter,
  admit: (input: T, meter: Meter) => AdmittedReadabilityRequest,
  reuse?: {
    read: (request: AdmittedReadabilityRequest, meter: Meter) => EdgeReadabilityResult | undefined;
    publish: (request: AdmittedReadabilityRequest, result: EdgeReadabilityResult, admissionUsed: number, meter: Meter) => void;
  },
): EdgeReadabilityResult => {
  try {
    const parsed = admit(input, meter);
    const admissionUsed = meter.used;
    const reused = reuse?.read(parsed, meter);
    if (reused) return reused;
    const normalized = validateAndNormalize(parsed.routes, meter);
    const resolvedLabels = resolveLabels(normalized.routes, normalized.identityKeys, parsed.labels, meter);
    const segments = buildSegments(normalized.routes, normalized.inputIndices, meter);
    const crossings = buildCrossings(
      normalized.routes,
      normalized.scopeKeys,
      normalized.frames,
      segments,
      parsed.options.crossingTreatment,
      parsed.options.treatmentSize,
      meter,
    );
    const labels = buildLabels(resolvedLabels, segments, normalized.frames, meter);
    meter.allocate(normalized.routes.length + crossings.length + labels.length + 8);
    const operationCount = { limit: meter.limit, used: 0, exhausted: false, measurement: 'operation-count' as const };
    const result: EdgeReadabilityResult = {
      status: 'readable', routes: normalized.routes, crossings, labels, diagnostics: [],
      operationCount,
    };
    const published = freezeOwned(result, meter, operationCount);
    reuse?.publish(parsed, published, admissionUsed, meter);
    return published;
  } catch (error) {
    if (error === BUDGET_EXCEEDED) return fallback(meter);
    if (error === OUTPUT_EXCEEDED) return fallback(meter, 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED');
    throw error;
  }
};
