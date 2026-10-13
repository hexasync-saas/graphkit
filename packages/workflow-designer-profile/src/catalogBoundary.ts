import {
  assertProfileFields,
  createProfileRecordBoundary,
  createProfileReflectionBoundary,
  failProfileValidation,
  sortedProfileKeys,
} from './profileBoundaryTraversal.js';
export { failProfileValidation, profilePropertyPath } from './profileBoundaryTraversal.js';
import {
  DESIGNER_PROFILE_LIMITS,
  hasLoneUtf16Surrogate,
} from './designerProfile.js';


/** Descriptor-only admission shared by the closed shape and rule catalogs. */
export const createCatalogBoundary = (kind: 'shape' | 'node rule' | 'connectivity rule') => {
  const label = kind.charAt(0).toUpperCase() + kind.slice(1);
  const unknownFieldMessage = `Field is not part of a DesignerProfile v1 ${kind}.`;
  const reflection = createProfileReflectionBoundary(
    `${label} declaration could not be inspected.`,
    'DESIGNER_PROFILE_REFLECTION_FAILED',
    true,
  );
  const keyPolicy = {
    reflection,
    symbolMessage: `${label} records cannot contain symbol keys.`,
    stringMessage: kind === 'shape'
      ? 'Shape record key exceeds its fixed length limit.'
      : 'Node rule field exceeds its fixed length limit.',
  };
  const { record, field, optionalField } = createProfileRecordBoundary({
    reflection,
    recordMessage: `Expected an ordinary ${kind} record.`,
    accessorMessage: `${label} accessors are not supported.`,
    enumerableMessage: `${label} fields must be enumerable.`,
    missingMessage: `Required ${kind} field is missing.`,
  });
  const keys = (source: object, path: string, maxKeyCount?: number): readonly string[] => {
    const overflowCode = kind === 'shape'
      ? 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED'
      : 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED';
    const overflowMessage = kind === 'shape'
      ? 'Shape catalog exceeds its fixed entry limit.'
      : `${label} record exceeds its fixed key-count limit.`;
    if (kind !== 'connectivity rule') {
      return sortedProfileKeys(
        source, path, keyPolicy,
        kind === 'shape' ? maxKeyCount ?? Infinity : DESIGNER_PROFILE_LIMITS.maxItems,
        overflowCode, overflowMessage,
      );
    }
    const ownKeys = reflection.keys(source, path);
    if (ownKeys.length > DESIGNER_PROFILE_LIMITS.maxItems) {
      failProfileValidation(overflowCode, path, overflowMessage);
    }
    for (const key of ownKeys) {
      if (typeof key !== 'string') {
        failProfileValidation('DESIGNER_PROFILE_NON_JSON_VALUE', path, keyPolicy.symbolMessage);
      }
    }
    return ownKeys as string[];
  };
  const assertFields = (source: Record<string, unknown>, path: string, allowed: readonly string[]): void => {
    // Connectivity declarations historically diagnose each key in reflection order,
    // before inspecting the next key. Keep that precedence distinct from sorted catalogs.
    const ownKeys = kind === 'connectivity rule'
      ? reflection.keys(source, path)
      : keys(source, path);
    if (kind === 'connectivity rule' && ownKeys.length > DESIGNER_PROFILE_LIMITS.maxItems) {
      failProfileValidation('DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED', path, `${label} record exceeds its fixed key-count limit.`);
    }
    assertProfileFields(
      source, path, ownKeys, allowed, field,
      unknownFieldMessage, keyPolicy.symbolMessage,
    );
  };
  return { reflection, record, keys, field, optionalField, assertFields };
};

export const boundedCatalogString = (value: unknown, path: string, trim = false): string => {
  if (typeof value !== 'string' || (trim ? value.trim().length : value.length) === 0 || hasLoneUtf16Surrogate(value)) {
    return failProfileValidation('DESIGNER_PROFILE_INVALID_INPUT', path, 'Expected a non-empty Unicode string.');
  }
  if (value.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
    return failProfileValidation('DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED', path, 'String exceeds its fixed length limit.');
  }
  return value;
};
