import { createBoundedAdmission } from './boundedAdmission.js';
import type { EdgeReadabilityDiagnosticCode } from './modelDiagnosticCodes.js';
import {
  MAX_ARRAY_LENGTH, MAX_LABELS, MAX_PATH_DEPTH, MAX_POINTS, MAX_ROUTES,
  Meter, exactString, fail, finiteNumber, indexPath,
  propertyPath, runEdgeReadability,
} from './edgeReadabilityKernel.js';
import type {
  EdgeReadabilityOptions, EdgeReadabilityRequest, EdgeReadabilityResult,
  MutableEndpoint, MutableLabel, MutablePoint, MutablePort, MutableRoute,
} from './edgeReadabilityKernel.js';

export { EdgeReadabilityError } from './edgeReadabilityKernel.js';
export type {
  CrossingTreatmentMode, EdgeReadabilityOrientation, RouteLabelDescriptor,
  EdgeReadabilityOptions, EdgeReadabilityRequest, EdgeReadabilityTreatment,
  EdgeCrossingInstruction, EdgeLabelInstruction, EdgeReadabilityDiagnostic,
  EdgeReadabilityResult,
} from './edgeReadabilityKernel.js';

type CapturedArray = { source: unknown[]; length: number };

interface ParseState {
  readonly meter: Meter;
  readonly active: WeakSet<object>;
  aggregatePoints: number;
  aggregateTextUnits: number;
}


const admission = createBoundedAdmission<EdgeReadabilityDiagnosticCode>({
  fail,
  reflection: 'EDGE_READABILITY_NON_PLAIN_INPUT', reflectionMessage: 'Input reflection failed.',
  record: 'EDGE_READABILITY_NON_PLAIN_INPUT', recordMessage: 'Expected an ordinary object.',
  array: 'EDGE_READABILITY_NON_PLAIN_INPUT', lengthMessage: 'Array length is invalid.',
  limitMessage: 'Collection exceeds its fixed limit.',
  cycle: 'EDGE_READABILITY_CYCLIC_INPUT', cycleMessage: 'Input must not contain cycles.',
  dense: 'EDGE_READABILITY_ACCESSOR_INPUT', denseMessage: 'Arrays must contain own indexed data properties.',
  lengthAtContainer: true, maxArrayLength: MAX_ARRAY_LENGTH,
});
const { descriptorOf } = admission;
const enterRecord = (value: unknown, path: string, state: ParseState): Record<string, unknown> =>
  admission.record(value, path, false, state);

const leaveRecord = (value: object, state: ParseState): void => { state.active.delete(value); };

const dataProperty = (record: object, key: string, path: string, required = true): unknown => {
  const descriptor = descriptorOf(record, key, path);
  if (!descriptor) {
    if (!required) return undefined;
    return fail('EDGE_READABILITY_MISSING_FIELD', 'Required field is missing.', path);
  }
  if (!('value' in descriptor)) {
    return fail('EDGE_READABILITY_ACCESSOR_INPUT', 'Accessor properties are not supported.', path);
  }
  return descriptor.value;
};

const dataValue = (record: object, key: string, path: string, required = true): unknown => (
  dataProperty(record, key, propertyPath(path, key), required)
);

const enterArray = (value: unknown, path: string, ceiling: number, state: ParseState): CapturedArray =>
  admission.array(value, path, ceiling, 'EDGE_READABILITY_COLLECTION_LIMIT_EXCEEDED', state);


const parseField = <T>(
  record: object,
  key: string,
  path: string,
  state: ParseState,
  parse: (value: unknown, path: string, state: ParseState, allowEmpty?: boolean) => T,
  allowEmpty = false,
): T => {
  const fieldPath = propertyPath(path, key);
  return parse(dataProperty(record, key, fieldPath), fieldPath, state, allowEmpty);
};

const stringArray = (value: unknown, path: string, state: ParseState, allowEmpty = false): string[] => {
  const source = enterArray(value, path, MAX_PATH_DEPTH, state);
  if (!allowEmpty && source.length === 0) return fail('EDGE_READABILITY_EMPTY_WORKFLOW_PATH', 'Workflow paths must not be empty.', path);
  state.meter.reserve(source.length + 1);
  const result: string[] = [];
  for (let index = 0; index < source.length; index += 1) {
    result.push(exactString(dataValue(source.source as unknown as Record<string, unknown>, String(index), path), indexPath(path, index), state));
  }
  state.active.delete(source.source);
  return result;
};

const parsePoint = (value: unknown, path: string, state: ParseState): MutablePoint => {
  const record = enterRecord(value, path, state);
  state.meter.reserve(1);
  const result = {
    x: parseField(record, 'x', path, state, finiteNumber),
    y: parseField(record, 'y', path, state, finiteNumber),
  };
  leaveRecord(record, state);
  return result;
};

const parseEndpoint = (value: unknown, path: string, state: ParseState): MutableEndpoint => {
  const record = enterRecord(value, path, state);
  state.meter.reserve(1);
  const result = {
    workflowPath: parseField(record, 'workflowPath', path, state, stringArray),
    id: parseField(record, 'id', path, state, exactString),
  };
  leaveRecord(record, state);
  return result;
};

const parsePort = (value: unknown, path: string, state: ParseState): MutablePort => {
  const record = enterRecord(value, path, state);
  const side = parseField(record, 'side', path, state, exactString);
  if (side !== 'top' && side !== 'right' && side !== 'bottom' && side !== 'left') {
    return fail('EDGE_READABILITY_INVALID_PORT_SIDE', 'Port side is invalid.', propertyPath(path, 'side'));
  }
  const offset = parseField(record, 'offset', path, state, finiteNumber);
  if (offset < 0) return fail('EDGE_READABILITY_INVALID_PORT_OFFSET', 'Port offset must be non-negative.', propertyPath(path, 'offset'));
  state.meter.reserve(1);
  const result: MutablePort = {
    side,
    offset,
    point: parseField(record, 'point', path, state, parsePoint),
    localPoint: parseField(record, 'localPoint', path, state, parsePoint),
  };
  leaveRecord(record, state);
  return result;
};

const parsePoints = (value: unknown, path: string, state: ParseState): MutablePoint[] => {
  const source = enterArray(value, path, MAX_POINTS, state);
  if (source.length < 2) return fail('EDGE_READABILITY_ROUTE_TOO_SHORT', 'A routed edge needs at least two points.', path);
  if (state.aggregatePoints > MAX_POINTS - source.length) {
    return fail('EDGE_READABILITY_AGGREGATE_POINT_LIMIT_EXCEEDED', 'Routes contain too many aggregate points.', path);
  }
  state.aggregatePoints += source.length;
  state.meter.reserve(source.length + 1);
  const result: MutablePoint[] = [];
  for (let index = 0; index < source.length; index += 1) {
    result.push(parsePoint(dataValue(source.source as unknown as Record<string, unknown>, String(index), path), indexPath(path, index), state));
  }
  state.active.delete(source.source);
  return result;
};

const parseRoute = (value: unknown, path: string, state: ParseState): MutableRoute => {
  const record = enterRecord(value, path, state);
  const laneIndex = parseField(record, 'laneIndex', path, state, finiteNumber);
  if (!Number.isSafeInteger(laneIndex) || laneIndex < 0) {
    return fail('EDGE_READABILITY_INVALID_LANE_INDEX', 'Lane index must be a non-negative safe integer.', propertyPath(path, 'laneIndex'));
  }
  state.meter.reserve(1);
  const result: MutableRoute = {
    id: parseField(record, 'id', path, state, exactString),
    workflowPath: parseField(record, 'workflowPath', path, state, stringArray),
    source: parseField(record, 'source', path, state, parseEndpoint),
    target: parseField(record, 'target', path, state, parseEndpoint),
    sourcePort: parseField(record, 'sourcePort', path, state, parsePort),
    targetPort: parseField(record, 'targetPort', path, state, parsePort),
    laneIndex,
    points: parseField(record, 'points', path, state, parsePoints),
    localPoints: parseField(record, 'localPoints', path, state, parsePoints),
  };
  leaveRecord(record, state);
  return result;
};

const parseLabel = (value: unknown, path: string, state: ParseState): MutableLabel => {
  const record = enterRecord(value, path, state);
  const roleValue = dataValue(record, 'role', path, false);
  state.meter.reserve(1);
  const result: MutableLabel = {
    workflowPath: parseField(record, 'workflowPath', path, state, stringArray),
    edgeId: parseField(record, 'edgeId', path, state, exactString),
    text: parseField(record, 'text', path, state, exactString, true),
    sourcePath: parseField(record, 'sourcePath', path, state, stringArray, true),
  };
  if (roleValue !== undefined) result.role = exactString(roleValue, propertyPath(path, 'role'), state, true);
  leaveRecord(record, state);
  return result;
};

const rawBudget = (input: unknown): number => {
  if (input === null || typeof input !== 'object') {
    return fail('EDGE_READABILITY_NON_PLAIN_INPUT', 'Expected an ordinary object.', '$');
  }
  const options = dataProperty(input, 'options', '$["options"]');
  if (options === null || typeof options !== 'object') {
    return fail('EDGE_READABILITY_NON_PLAIN_INPUT', 'Expected an ordinary object.', '$["options"]');
  }
  const budget = dataProperty(options, 'maxOperations', '$["options"]["maxOperations"]');
  if (typeof budget !== 'number' || !Number.isSafeInteger(budget) || budget < 0) {
    return fail('EDGE_READABILITY_INVALID_OPERATION_LIMIT', 'maxOperations must be a non-negative safe integer.', '$["options"]["maxOperations"]');
  }
  return budget;
};

const parseRequest = (input: unknown, meter: Meter): {
  routes: MutableRoute[];
  labels: MutableLabel[];
  options: EdgeReadabilityOptions;
} => {
  const state: ParseState = { meter, active: new WeakSet<object>(), aggregatePoints: 0, aggregateTextUnits: 0 };
  const root = enterRecord(input, '$', state);
  const routesSource = enterArray(dataValue(root, 'routes', '$'), '$["routes"]', MAX_ROUTES, state);
  meter.reserve(routesSource.length + 1);
  const routes: MutableRoute[] = [];
  for (let index = 0; index < routesSource.length; index += 1) {
    routes.push(parseRoute(
      dataValue(routesSource.source as unknown as Record<string, unknown>, String(index), '$["routes"]'),
      indexPath('$["routes"]', index),
      state,
    ));
  }
  state.active.delete(routesSource.source);

  const labelsSource = enterArray(dataValue(root, 'labels', '$'), '$["labels"]', MAX_LABELS, state);
  meter.reserve(labelsSource.length + 1);
  const labels: MutableLabel[] = [];
  for (let index = 0; index < labelsSource.length; index += 1) {
    labels.push(parseLabel(
      dataValue(labelsSource.source as unknown as Record<string, unknown>, String(index), '$["labels"]'),
      indexPath('$["labels"]', index),
      state,
    ));
  }
  state.active.delete(labelsSource.source);

  const optionsRecord = enterRecord(dataValue(root, 'options', '$'), '$["options"]', state);
  const crossingTreatment = parseField(optionsRecord, 'crossingTreatment', '$["options"]', state, exactString);
  if (crossingTreatment !== 'bridge' && crossingTreatment !== 'gap'
    && crossingTreatment !== 'halo' && crossingTreatment !== 'elevation') {
    return fail('EDGE_READABILITY_INVALID_TREATMENT', 'Crossing treatment is invalid.', '$["options"]["crossingTreatment"]');
  }
  const treatmentSize = parseField(optionsRecord, 'treatmentSize', '$["options"]', state, finiteNumber);
  if (treatmentSize <= 0) {
    return fail('EDGE_READABILITY_INVALID_TREATMENT_SIZE', 'Treatment size must be positive.', '$["options"]["treatmentSize"]');
  }
  const maxOperations = parseField(optionsRecord, 'maxOperations', '$["options"]', state, finiteNumber);
  if (!Number.isSafeInteger(maxOperations) || maxOperations < 0 || maxOperations !== meter.limit) {
    return fail('EDGE_READABILITY_INVALID_OPERATION_LIMIT', 'maxOperations must be a non-negative safe integer.', '$["options"]["maxOperations"]');
  }
  leaveRecord(optionsRecord, state);
  leaveRecord(root, state);

  meter.reserve(state.aggregatePoints + routes.length + labels.length + 1);
  return { routes, labels, options: { crossingTreatment, treatmentSize, maxOperations } };
};

export const computeEdgeReadability = (input: EdgeReadabilityRequest): EdgeReadabilityResult => {
  const meter = new Meter(rawBudget(input));
  return runEdgeReadability(input, meter, parseRequest);
};
