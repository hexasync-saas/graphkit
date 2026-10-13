import {
  DESIGNER_PROFILE_LIMITS,
  DesignerProfileValidationError,
  type DesignerProfileValidationErrorCode,
} from './designerProfile.js';

export const profilePropertyPath = (base: string, key: string): string =>
  `${base}[${JSON.stringify(key)}]`;

export function failProfileValidation(
  code: DesignerProfileValidationErrorCode,
  path: string,
  message: string,
  cause?: unknown,
): never {
  throw new DesignerProfileValidationError(code, path, message, cause);
}

type ReflectionOperation = 'array' | 'prototype' | 'keys' | 'descriptor';

/** Inspect one primitive without allocating a closure for each reflected property. */
const inspect = (
  value: unknown,
  path: string,
  operation: ReflectionOperation,
  key: string | undefined,
  message: string,
  code: DesignerProfileValidationErrorCode,
  preserveValidationErrors: boolean,
): unknown => {
  try {
    switch (operation) {
      case 'array': return Array.isArray(value);
      case 'prototype': return Object.getPrototypeOf(value);
      case 'keys': return Reflect.ownKeys(value as object);
      case 'descriptor': return Object.getOwnPropertyDescriptor(value, key!);
    }
  } catch (cause) {
    if (preserveValidationErrors && cause instanceof DesignerProfileValidationError) throw cause;
    return failProfileValidation(code, path, message, cause);
  }
};

export interface ProfileReflectionBoundary {
  readonly isArray: (value: unknown, path: string) => boolean;
  readonly prototype: (value: unknown, path: string) => unknown;
  readonly keys: (value: object, path: string) => (string | symbol)[];
  readonly descriptor: (value: object, key: string, path: string) => PropertyDescriptor | undefined;
}

/** Policies and method closures are allocated once, never during proportional traversal. */
export const createProfileReflectionBoundary = (
  message: string,
  code: DesignerProfileValidationErrorCode = 'DESIGNER_PROFILE_REFLECTION_FAILED',
  preserveValidationErrors = false,
): ProfileReflectionBoundary => ({
  isArray: (value, path) => inspect(value, path, 'array', undefined, message, code, preserveValidationErrors) as boolean,
  prototype: (value, path) => inspect(value, path, 'prototype', undefined, message, code, preserveValidationErrors),
  keys: (value, path) => inspect(value, path, 'keys', undefined, message, code, preserveValidationErrors) as (string | symbol)[],
  descriptor: (value, key, path) => inspect(value, path, 'descriptor', key, message, code, preserveValidationErrors) as PropertyDescriptor | undefined,
});

export interface ProfileRecordPolicy {
  readonly reflection: ProfileReflectionBoundary;
  readonly recordMessage: string;
  readonly accessorMessage: string;
  readonly enumerableMessage: string;
  readonly missingMessage: string;
  /** Snapshot boundaries reject vanished own keys as accessors, not missing required fields. */
  readonly missingCode?: 'DESIGNER_PROFILE_ACCESSOR_VALUE';
}

/** Shared descriptor-only record admission; collection traversal stays with its owning grammar. */
export const createProfileRecordBoundary = (policy: ProfileRecordPolicy) => {
  const record = (value: unknown, path: string, message = policy.recordMessage): Record<string, unknown> => {
    if (value === null || typeof value !== 'object' || policy.reflection.isArray(value, path)) {
      return failProfileValidation('DESIGNER_PROFILE_INVALID_INPUT', path, message);
    }
    const prototype = policy.reflection.prototype(value, path);
    if (prototype !== Object.prototype && prototype !== null) {
      return failProfileValidation('DESIGNER_PROFILE_NON_PLAIN_VALUE', path, message);
    }
    // The object passed ordinary-record admission; fields are still read only through descriptors.
    const source = value as Record<string, unknown>;
    return source;
  };
  const descriptor = (source: object, key: string, path: string): PropertyDescriptor | undefined => {
    const childPath = profilePropertyPath(path, key);
    const candidate = policy.reflection.descriptor(source, key, childPath);
    if (candidate === undefined) return undefined;
    if (!('value' in candidate)) {
      return failProfileValidation('DESIGNER_PROFILE_ACCESSOR_VALUE', childPath, policy.accessorMessage);
    }
    if (candidate.enumerable !== true) {
      return failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', childPath, policy.enumerableMessage);
    }
    return candidate;
  };
  const field = (source: object, key: string, path: string): unknown => {
    const candidate = descriptor(source, key, path);
    if (candidate === undefined) {
      return failProfileValidation(
        policy.missingCode ?? 'DESIGNER_PROFILE_MISSING_FIELD',
        profilePropertyPath(path, key), policy.missingMessage,
      );
    }
    return candidate.value;
  };
  const optionalField = (
    source: object, key: string, path: string,
  ): Readonly<{ readonly present: boolean; readonly value?: unknown }> => {
    const candidate = descriptor(source, key, path);
    return candidate === undefined ? { present: false } : { present: true, value: candidate.value };
  };
  return { record, descriptor, field, optionalField };
};

/** Inspect closed fields in the caller's chosen key order, before advancing to the next field. */
export const assertProfileFields = (
  source: object,
  path: string,
  keys: readonly (string | symbol)[],
  allowed: readonly string[],
  field: (source: object, key: string, path: string) => unknown,
  unknownMessage: string,
  symbolMessage: string,
): void => {
  for (const key of keys) {
    if (typeof key !== 'string') {
      failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', path, symbolMessage);
    }
    if (!allowed.includes(key)) {
      failProfileValidation('DESIGNER_PROFILE_UNKNOWN_FIELD', profilePropertyPath(path, key), unknownMessage);
    }
    field(source, key, path);
  }
};

/** Capture the two bounded, non-recursive array grammars without reading user properties. */
export const snapshotProfileDataArray = (
  value: object,
  path: string,
  reflection: ProfileReflectionBoundary,
  kind: 'node rule' | 'theme parent',
): unknown[] => {
  const nodeRules = kind === 'node rule';
  const canonicalMessage = 'Theme parent arrays may contain only canonical indices.';
  const denseMessage = nodeRules
    ? 'Node rule arrays must be dense enumerable data arrays.'
    : 'Theme parent arrays must contain dense own data properties.';
  if (reflection.prototype(value, path) !== Array.prototype) {
    failProfileValidation('DESIGNER_PROFILE_NON_PLAIN_VALUE', path, nodeRules
      ? 'Expected an ordinary node rule array.'
      : 'Theme parent arrays must be ordinary arrays.');
  }
  const lengthDescriptor = reflection.descriptor(value, 'length', nodeRules ? profilePropertyPath(path, 'length') : path);
  const length: unknown = lengthDescriptor !== undefined && 'value' in lengthDescriptor
    ? lengthDescriptor.value : undefined;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
    failProfileValidation('DESIGNER_PROFILE_INVALID_INPUT', path, nodeRules
      ? 'Node rule array length is invalid.'
      : 'Theme parentId could not be inspected as inert data.');
  }
  if (length > (nodeRules ? DESIGNER_PROFILE_LIMITS.maxNodeRules : DESIGNER_PROFILE_LIMITS.maxItems)) {
    failProfileValidation(nodeRules ? 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED' : 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
      path, nodeRules ? 'Node rule catalog exceeds its fixed entry limit.'
        : 'Theme parent array exceeds the fixed decoded-item limit.');
  }
  for (const key of reflection.keys(value, path)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') {
      failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', path, nodeRules
        ? 'Node rule arrays cannot contain symbol keys.' : canonicalMessage);
    }
    if (!/^(?:0|[1-9]\d*)$/.test(key)) {
      failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', nodeRules ? profilePropertyPath(path, key) : path, nodeRules
        ? 'Node rule arrays cannot contain named fields.' : canonicalMessage);
    }
    const index = Number(key);
    if ((nodeRules && !Number.isSafeInteger(index)) || index >= length || String(index) !== key) {
      failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', nodeRules ? profilePropertyPath(path, key) : path, nodeRules
        ? 'Node rule arrays may contain only canonical indices below their length.' : canonicalMessage);
    }
  }
  const snapshot = new Array<unknown>(length);
  for (let index = 0; index < length; index += 1) {
    const childPath = `${path}[${index}]`;
    const descriptor = reflection.descriptor(value, String(index), nodeRules ? childPath : path);
    if (descriptor === undefined || !('value' in descriptor)) {
      failProfileValidation(descriptor === undefined ? 'DESIGNER_PROFILE_NON_JSON_VALUE' : 'DESIGNER_PROFILE_ACCESSOR_VALUE',
        childPath, denseMessage);
    }
    if (descriptor.enumerable !== true) {
      failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', childPath, nodeRules
        ? denseMessage : 'Theme parent array entries must be enumerable.');
    }
    snapshot[index] = descriptor.value;
  }
  return snapshot;
};

export interface ProfileKeyPolicy {
  readonly reflection: ProfileReflectionBoundary;
  readonly symbolMessage: string;
  readonly stringMessage: string;
}

export const sortedProfileKeys = (
  value: object,
  path: string,
  policy: ProfileKeyPolicy,
  maxKeyCount: number,
  overflowCode: DesignerProfileValidationErrorCode,
  overflowMessage: string,
): string[] => {
  const keys = policy.reflection.keys(value, path);
  if (keys.length > maxKeyCount) failProfileValidation(overflowCode, path, overflowMessage);
  // Reflection already allocated this array. Validate every key before sorting it in place.
  for (const key of keys) {
    if (typeof key !== 'string') {
      failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', path, policy.symbolMessage);
    }
    if (key.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
      failProfileValidation('DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED', path, policy.stringMessage);
    }
  }
  return (keys as string[]).sort();
};

/** Only detached, descriptor-validated snapshots or module-owned schema data enter here. */
export const freezeProfileSnapshot = <T>(root: T, skipFrozenChildren = false): T => {
  const pending: object[] = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = skipFrozenChildren ? undefined : new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen?.has(value)) continue;
    seen?.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !('value' in descriptor)) continue;
      const child: unknown = descriptor.value;
      if (child !== null && typeof child === 'object'
        && (!skipFrozenChildren || !Object.isFrozen(child))) pending.push(child);
    }
    Object.freeze(value);
  }
  return root;
};
