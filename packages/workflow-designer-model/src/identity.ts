import type {
  IdentityFieldResolutionFailure,
  IdentityFieldResolutionFailureCode,
  IdentityFieldResolutionResult,
  WorkflowElementAddress,
  WorkflowIdentityTuple,
  WorkflowRef,
} from './contracts.js';

const WORKFLOW_COORDINATES = ['namespace', 'projectScope', 'id'] as const;
const MAX_IDENTITY_FIELDS = 1_024;
const ELEMENT_KINDS: ReadonlySet<WorkflowElementAddress['kind']> = new Set([
  'node',
  'edge',
  'group',
  'port',
  'alias',
  'subflow',
]);

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
};

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const ownValue = (record: object, field: string): unknown => {
  if (!Object.prototype.hasOwnProperty.call(record, field)) return undefined;
  return Reflect.get(record, field, record);
};

const workflowIdentityTuple = (workflowRef: WorkflowRef): WorkflowIdentityTuple => {
  if (!isPlainRecord(workflowRef)) {
    throw new TypeError('A workflow reference must be a plain object.');
  }
  const coordinates: string[] = [];
  try {
    for (const field of WORKFLOW_COORDINATES) {
      const value = ownValue(workflowRef, field);
      if (!isNonEmptyString(value)) {
        throw new TypeError('A workflow reference coordinate is invalid.');
      }
      coordinates.push(value);
    }
  } catch (error) {
    if (error instanceof TypeError
      && error.message === 'A workflow reference coordinate is invalid.') throw error;
    throw new TypeError('A workflow reference coordinate could not be read.');
  }
  return Object.freeze(coordinates) as unknown as WorkflowIdentityTuple;
};

export const workflowIdentityKey = (workflowRef: WorkflowRef): string =>
  JSON.stringify(workflowIdentityTuple(workflowRef));

export const elementIdentityKey = (address: WorkflowElementAddress): string => {
  if (!isPlainRecord(address)) throw new TypeError('An element address must be a plain object.');
  let workflowRef: unknown;
  try {
    workflowRef = ownValue(address, 'workflowRef');
  } catch {
    throw new TypeError('The workflow reference coordinate could not be read.');
  }
  const workflowTuple = workflowIdentityTuple(workflowRef as WorkflowRef);
  let instanceScope: unknown;
  try {
    instanceScope = ownValue(address, 'instanceScope');
  } catch {
    throw new TypeError('The instance scope coordinate could not be read.');
  }
  if (!isNonEmptyString(instanceScope)) {
    throw new TypeError('An element address requires a non-empty instance scope.');
  }
  let kind: unknown;
  try {
    kind = ownValue(address, 'kind');
  } catch {
    throw new TypeError('The element kind coordinate could not be read.');
  }
  if (typeof kind !== 'string'
    || !ELEMENT_KINDS.has(kind as WorkflowElementAddress['kind'])) {
    throw new TypeError('An element address requires a supported element kind.');
  }
  let id: unknown;
  try {
    id = ownValue(address, 'id');
  } catch {
    throw new TypeError('The local identity coordinate could not be read.');
  }
  if (!isNonEmptyString(id)) {
    throw new TypeError('An element address requires a non-empty local identity.');
  }
  return JSON.stringify([
    workflowTuple,
    instanceScope,
    kind,
    id,
  ]);
};

const failure = (
  code: IdentityFieldResolutionFailureCode,
  fields: readonly string[],
  field?: string,
): IdentityFieldResolutionFailure => Object.freeze({
  ok: false,
  code,
  fields: Object.freeze([...fields]),
  ...(field === undefined ? {} : { field }),
});

interface FieldPolicySnapshot {
  readonly valid: boolean;
  readonly fields: readonly string[];
}

const snapshotFields = (fields: readonly string[]): FieldPolicySnapshot => {
  const snapshot: string[] = [];
  const seen = new Set<string>();
  try {
    if (!Array.isArray(fields)) return { valid: false, fields: snapshot };
    const length: unknown = fields.length;
    if (typeof length !== 'number'
      || !Number.isSafeInteger(length)
      || length <= 0
      || length > MAX_IDENTITY_FIELDS) {
      return { valid: false, fields: snapshot };
    }
    for (let index = 0; index < length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(fields, index)) {
        return { valid: false, fields: snapshot };
      }
      const field = fields[index];
      if (typeof field === 'string') snapshot.push(field);
      if (!isNonEmptyString(field) || seen.has(field)) {
        return { valid: false, fields: snapshot };
      }
      seen.add(field);
    }
  } catch {
    return { valid: false, fields: snapshot };
  }
  return { valid: true, fields: snapshot };
};

export const resolveIdentityFromFields = (
  record: object,
  fields: readonly string[],
): IdentityFieldResolutionResult => {
  const policy = snapshotFields(fields);
  if (!policy.valid) {
    return failure('IDENTITY_FIELDS_INVALID', policy.fields);
  }
  const configuredFields = policy.fields;
  if (!isPlainRecord(record)) return failure('IDENTITY_NOT_FOUND', configuredFields);
  for (const field of configuredFields) {
    let candidate: unknown;
    try {
      candidate = ownValue(record, field);
    } catch {
      return failure('IDENTITY_FIELD_READ_FAILED', configuredFields, field);
    }
    if (isNonEmptyString(candidate)) {
      return Object.freeze({ ok: true, id: candidate, field });
    }
  }
  return failure('IDENTITY_NOT_FOUND', configuredFields);
};
