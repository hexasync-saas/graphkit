import {
  MAX_ARRAY_LENGTH, MAX_LABELS, MAX_PATH_DEPTH, MAX_POINTS, MAX_ROUTES,
  Meter, exactString, fail, finiteNumber, indexPath, runEdgeReadability,
} from './edgeReadabilityKernel.js';
import type {
  AdmittedReadabilityRequest, AdmissionState, EdgeReadabilityRequest, EdgeReadabilityResult, MutableEndpoint,
  MutablePoint, MutablePort, MutableRoute, RouteLabelDescriptor,
} from './edgeReadabilityKernel.js';

// Package-private compiler stage: arrays/records are constructed by scoped routing,
// projectDesignRoutes, and route-label projection, never supplied by a raw caller.
// Only descriptor/prototype/cycle checks and temporary snapshots are unnecessary.
// Scalar/collection admission and the historical ordered snapshot charges remain:
// authored geometry and labels can still exceed readability's stricter limits.
const admitArray = (source: readonly unknown[], path: string, ceiling: number, state: AdmissionState): void => {
  state.meter.reserve();
  if (source.length > ceiling || source.length > MAX_ARRAY_LENGTH) {
    fail('EDGE_READABILITY_COLLECTION_LIMIT_EXCEEDED', 'Collection exceeds its fixed limit.', path);
  }
  state.meter.reserve(source.length);
};

const admitPath = (source: readonly string[], path: string, state: AdmissionState, allowEmpty = false): void => {
  admitArray(source, path, MAX_PATH_DEPTH, state);
  if (!allowEmpty && source.length === 0) {
    fail('EDGE_READABILITY_EMPTY_WORKFLOW_PATH', 'Workflow paths must not be empty.', path);
  }
  state.meter.reserve(source.length + 1);
  for (let index = 0; index < source.length; index += 1) {
    exactString(source[index], indexPath(path, index), state);
  }
};

const admitPoint = (point: MutablePoint, path: string, state: AdmissionState): void => {
  state.meter.reserve(); // record admission
  state.meter.reserve(1); // historical snapshot materialization
  finiteNumber(point.x, `${path}["x"]`, state);
  finiteNumber(point.y, `${path}["y"]`, state);
};

const admitEndpoint = (endpoint: MutableEndpoint, path: string, state: AdmissionState): void => {
  state.meter.reserve();
  state.meter.reserve(1);
  admitPath(endpoint.workflowPath, `${path}["workflowPath"]`, state);
  exactString(endpoint.id, `${path}["id"]`, state);
};

const admitPort = (port: MutablePort, path: string, state: AdmissionState): void => {
  state.meter.reserve();
  const side = exactString(port.side, `${path}["side"]`, state);
  if (side !== 'top' && side !== 'right' && side !== 'bottom' && side !== 'left') {
    fail('EDGE_READABILITY_INVALID_PORT_SIDE', 'Port side is invalid.', `${path}["side"]`);
  }
  const offset = finiteNumber(port.offset, `${path}["offset"]`, state);
  if (offset < 0) {
    fail('EDGE_READABILITY_INVALID_PORT_OFFSET', 'Port offset must be non-negative.', `${path}["offset"]`);
  }
  state.meter.reserve(1);
  admitPoint(port.point, `${path}["point"]`, state);
  admitPoint(port.localPoint, `${path}["localPoint"]`, state);
};

const admitPoints = (points: readonly MutablePoint[], path: string, state: AdmissionState): void => {
  admitArray(points, path, MAX_POINTS, state);
  if (points.length < 2) {
    fail('EDGE_READABILITY_ROUTE_TOO_SHORT', 'A routed edge needs at least two points.', path);
  }
  if (state.aggregatePoints > MAX_POINTS - points.length) {
    fail('EDGE_READABILITY_AGGREGATE_POINT_LIMIT_EXCEEDED', 'Routes contain too many aggregate points.', path);
  }
  state.aggregatePoints += points.length;
  state.meter.reserve(points.length + 1);
  for (let index = 0; index < points.length; index += 1) {
    admitPoint(points[index]!, indexPath(path, index), state);
  }
};

const admitRoute = (route: MutableRoute, path: string, state: AdmissionState): void => {
  state.meter.reserve();
  const laneIndex = finiteNumber(route.laneIndex, `${path}["laneIndex"]`, state);
  if (!Number.isSafeInteger(laneIndex) || laneIndex < 0) {
    fail('EDGE_READABILITY_INVALID_LANE_INDEX', 'Lane index must be a non-negative safe integer.', `${path}["laneIndex"]`);
  }
  state.meter.reserve(1);
  exactString(route.id, `${path}["id"]`, state);
  admitPath(route.workflowPath, `${path}["workflowPath"]`, state);
  admitEndpoint(route.source, `${path}["source"]`, state);
  admitEndpoint(route.target, `${path}["target"]`, state);
  admitPort(route.sourcePort, `${path}["sourcePort"]`, state);
  admitPort(route.targetPort, `${path}["targetPort"]`, state);
  admitPoints(route.points, `${path}["points"]`, state);
  admitPoints(route.localPoints, `${path}["localPoints"]`, state);
};

const admitLabel = (label: RouteLabelDescriptor, path: string, state: AdmissionState): void => {
  state.meter.reserve();
  const role = label.role;
  state.meter.reserve(1);
  admitPath(label.workflowPath, `${path}["workflowPath"]`, state);
  exactString(label.edgeId, `${path}["edgeId"]`, state);
  exactString(label.text, `${path}["text"]`, state, true);
  admitPath(label.sourcePath, `${path}["sourcePath"]`, state, true);
  if (role !== undefined) exactString(role, `${path}["role"]`, state, true);
};

const admitOwnedRequest = (input: EdgeReadabilityRequest, meter: Meter): EdgeReadabilityRequest => {
  const state: AdmissionState = { meter, aggregatePoints: 0, aggregateTextUnits: 0 };
  meter.reserve(); // request record
  admitArray(input.routes, '$["routes"]', MAX_ROUTES, state);
  meter.reserve(input.routes.length + 1);
  for (let index = 0; index < input.routes.length; index += 1) {
    admitRoute(input.routes[index]!, indexPath('$["routes"]', index), state);
  }
  admitArray(input.labels, '$["labels"]', MAX_LABELS, state);
  meter.reserve(input.labels.length + 1);
  for (let index = 0; index < input.labels.length; index += 1) {
    admitLabel(input.labels[index]!, indexPath('$["labels"]', index), state);
  }
  meter.reserve(); // options record
  const crossingTreatment = exactString(input.options.crossingTreatment, '$["options"]["crossingTreatment"]', state);
  if (crossingTreatment !== 'bridge' && crossingTreatment !== 'gap'
    && crossingTreatment !== 'halo' && crossingTreatment !== 'elevation') {
    fail('EDGE_READABILITY_INVALID_TREATMENT', 'Crossing treatment is invalid.', '$["options"]["crossingTreatment"]');
  }
  const treatmentSize = finiteNumber(input.options.treatmentSize, '$["options"]["treatmentSize"]', state);
  if (treatmentSize <= 0) {
    fail('EDGE_READABILITY_INVALID_TREATMENT_SIZE', 'Treatment size must be positive.', '$["options"]["treatmentSize"]');
  }
  const maxOperations = finiteNumber(input.options.maxOperations, '$["options"]["maxOperations"]', state);
  if (!Number.isSafeInteger(maxOperations) || maxOperations < 0 || maxOperations !== meter.limit) {
    fail('EDGE_READABILITY_INVALID_OPERATION_LIMIT', 'maxOperations must be a non-negative safe integer.', '$["options"]["maxOperations"]');
  }
  meter.reserve(state.aggregatePoints + input.routes.length + input.labels.length + 1);
  return input;
};

// One detached last entry per workflow, not an input history. Both dependencies
// and the complete owned output contribute to these global retention ceilings.
const MAX_REUSE_SCOPES = 32;
const MAX_REUSE_SCALARS = 131_072;
const MAX_REUSE_OUTPUT_ROWS = 65_536;
const MAX_REUSE_TEXT_UNITS = 2_097_152;
type DependencyScalar = string | number | undefined;
type ReuseEntry = {
  dependencies: readonly DependencyScalar[];
  result: EdgeReadabilityResult;
  admissionUsed: number;
  operationDelta: number;
  outputObjects: number;
  outputRows: number;
  textUnits: number;
};
const reuseEntries = new Map<string, ReuseEntry>();
let retainedScalars = 0;
let retainedOutputRows = 0;
let retainedTextUnits = 0;

const removeReuseEntry = (key: string): void => {
  const entry = reuseEntries.get(key);
  if (!entry) return;
  retainedScalars -= entry.dependencies.length;
  retainedOutputRows -= entry.outputRows;
  retainedTextUnits -= entry.textUnits;
  reuseEntries.delete(key);
};

// Only primitives enter the tape; freezing a producer record is never evidence
// that its nested dependencies are immutable. Lengths preserve all boundaries,
// order and absent roles; Object.is also preserves signed zero.
class DependencyTape {
  private index = 0;
  private valid = true;
  textUnits = 0;
  readonly values: DependencyScalar[] | undefined;

  constructor(private readonly expected?: readonly DependencyScalar[]) {
    this.values = expected ? undefined : [];
  }

  private scalar(value: DependencyScalar): void {
    if (!this.valid) return;
    if (this.expected) {
      this.valid = this.index < this.expected.length && Object.is(value, this.expected[this.index]);
    } else {
      if (typeof value === 'string') this.textUnits += value.length;
      this.valid = this.index < MAX_REUSE_SCALARS && this.textUnits <= MAX_REUSE_TEXT_UNITS;
      if (this.valid) this.values!.push(value);
    }
    this.index += 1;
  }

  private path(value: readonly string[]): void {
    this.scalar(value.length);
    for (let index = 0; this.valid && index < value.length; index += 1) this.scalar(value[index]);
  }

  private point(value: MutablePoint): void {
    this.scalar(value.x);
    this.scalar(value.y);
  }

  private endpoint(value: MutableEndpoint): void {
    this.path(value.workflowPath);
    this.scalar(value.id);
  }

  private port(value: MutablePort): void {
    this.scalar(value.side);
    this.scalar(value.offset);
    this.point(value.point);
    this.point(value.localPoint);
  }

  private points(value: readonly MutablePoint[]): void {
    this.scalar(value.length);
    for (let index = 0; this.valid && index < value.length; index += 1) this.point(value[index]!);
  }

  scan(request: AdmittedReadabilityRequest): boolean {
    this.scalar(request.routes.length);
    for (let index = 0; this.valid && index < request.routes.length; index += 1) {
      const route = request.routes[index]!;
      this.scalar(route.id);
      this.path(route.workflowPath);
      this.endpoint(route.source);
      this.endpoint(route.target);
      this.port(route.sourcePort);
      this.port(route.targetPort);
      this.scalar(route.laneIndex);
      this.points(route.points);
      this.points(route.localPoints);
    }
    this.scalar(request.labels.length);
    for (let index = 0; this.valid && index < request.labels.length; index += 1) {
      const label = request.labels[index]!;
      this.path(label.workflowPath);
      this.scalar(label.edgeId);
      this.scalar(label.text);
      this.scalar(label.role);
      this.path(label.sourcePath);
    }
    this.scalar(request.options.crossingTreatment);
    this.scalar(request.options.treatmentSize);
    this.scalar(request.options.maxOperations);
    return this.valid && (!this.expected || this.index === this.expected.length);
  }
}

const scopeKey = (request: AdmittedReadabilityRequest): string | undefined => {
  const path = request.routes[0]?.workflowPath ?? request.labels[0]?.workflowPath;
  if (!path) return undefined;
  let textUnits = 0;
  for (const component of path) textUnits += component.length;
  if (textUnits > MAX_REUSE_TEXT_UNITS) return undefined;
  return JSON.stringify(path);
};

const rowsShareScope = (
  rows: readonly { readonly workflowPath: readonly string[] }[],
  path: readonly string[],
): boolean => {
  for (const row of rows) {
    if (row.workflowPath.length !== path.length) return false;
    for (let index = 0; index < path.length; index += 1) {
      if (row.workflowPath[index] !== path[index]) return false;
    }
  }
  return true;
};

const singleScope = (request: AdmittedReadabilityRequest): boolean => {
  const path = request.routes[0]?.workflowPath ?? request.labels[0]?.workflowPath;
  return path !== undefined && rowsShareScope(request.routes, path) && rowsShareScope(request.labels, path);
};

// Count every occurrence, including repeated strings/objects, conservatively.
// Kernel-owned successful output has a fixed shallow, acyclic record shape;
// this does not inspect or retain arbitrary producer properties.
const outputRetention = (result: EdgeReadabilityResult, dependencyTextUnits: number, key: string):
  { rows: number; textUnits: number } | undefined => {
  let rows = 0;
  let textUnits = dependencyTextUnits + key.length;
  const visit = (value: unknown): boolean => {
    if (typeof value === 'string') {
      textUnits += value.length;
      return textUnits <= MAX_REUSE_TEXT_UNITS;
    }
    if (value === null || typeof value !== 'object') return true;
    rows += 1;
    if (rows > MAX_REUSE_OUTPUT_ROWS) return false;
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        if (!visit(value[index])) return false;
      }
    } else {
      const record = value as Readonly<Record<string, unknown>>;
      for (const property in record) {
        if (Object.hasOwn(record, property) && !visit(record[property])) return false;
      }
    }
    return true;
  };
  return textUnits <= MAX_REUSE_TEXT_UNITS && visit(result) ? { rows, textUnits } : undefined;
};

const ownedReuse = {
  read(request: AdmittedReadabilityRequest, meter: Meter): EdgeReadabilityResult | undefined {
    const key = scopeKey(request);
    if (key === undefined) return undefined;
    const entry = reuseEntries.get(key);
    if (!entry) return undefined;
    if (!singleScope(request) || entry.admissionUsed !== meter.used
      || meter.exhausted || meter.outputObjects !== 0
      || entry.operationDelta > meter.limit - meter.used
      || !new DependencyTape(entry.dependencies).scan(request)) {
      removeReuseEntry(key);
      return undefined;
    }
    // Only proven normal success can coalesce reservations. Misses, changed
    // budgets and insufficient headroom execute the unchanged ordered kernel.
    meter.reserve(entry.operationDelta);
    meter.outputObjects = entry.outputObjects;
    reuseEntries.delete(key);
    reuseEntries.set(key, entry);
    return entry.result;
  },
  publish(request: AdmittedReadabilityRequest, result: EdgeReadabilityResult, admissionUsed: number, meter: Meter): void {
    const key = scopeKey(request);
    if (key === undefined) return;
    removeReuseEntry(key);
    if (result.status !== 'readable' || result.operationCount.exhausted || !singleScope(request)) return;
    const tape = new DependencyTape();
    if (!tape.scan(request) || !tape.values) return;
    const dependencies = tape.values;
    const retention = outputRetention(result, tape.textUnits, key);
    if (!retention) return;
    while (reuseEntries.size >= MAX_REUSE_SCOPES
      || retainedScalars > MAX_REUSE_SCALARS - dependencies.length
      || retainedOutputRows > MAX_REUSE_OUTPUT_ROWS - retention.rows
      || retainedTextUnits > MAX_REUSE_TEXT_UNITS - retention.textUnits) {
      const oldest = reuseEntries.keys().next().value;
      if (oldest === undefined) return;
      removeReuseEntry(oldest);
    }
    reuseEntries.set(key, {
      dependencies, result, admissionUsed,
      operationDelta: meter.used - admissionUsed, outputObjects: meter.outputObjects,
      outputRows: retention.rows, textUnits: retention.textUnits,
    });
    retainedScalars += dependencies.length;
    retainedOutputRows += retention.rows;
    retainedTextUnits += retention.textUnits;
  },
};

export const computeOwnedEdgeReadability = (input: EdgeReadabilityRequest): EdgeReadabilityResult => {
  const budget = input.options.maxOperations;
  if (!Number.isSafeInteger(budget) || budget < 0) {
    fail('EDGE_READABILITY_INVALID_OPERATION_LIMIT', 'maxOperations must be a non-negative safe integer.', '$["options"]["maxOperations"]');
  }
  return runEdgeReadability(input, new Meter(budget), admitOwnedRequest, ownedReuse);
};
