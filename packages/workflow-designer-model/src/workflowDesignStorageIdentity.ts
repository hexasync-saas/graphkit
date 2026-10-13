import type { WorkflowPath } from './workflowDefinition.js';
import {
  WORKFLOW_DESIGN_MAX_PATH_SEGMENTS,
  WORKFLOW_DESIGN_MAX_STRING_LENGTH,
  WorkflowDesignValidationError,
  validateWorkflowDesignPath,
} from './workflowDesign.js';

export const WORKFLOW_DESIGN_STORAGE_PREFIX = '_hx:workflow-designer:' as const;

export type WorkflowDesignStorageIdentityErrorCode =
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_KEY'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_NON_CANONICAL_KEY'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_REFLECTION_FAILED';

/** A deterministic, source-locatable workflow-design storage identity rejection. */
export class WorkflowDesignStorageIdentityError extends TypeError {
  override readonly cause: unknown;

  constructor(
    readonly code: WorkflowDesignStorageIdentityErrorCode,
    readonly path: string,
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = 'WorkflowDesignStorageIdentityError';
    this.cause = cause;
  }
}

const MAX_CANONICAL_KEY_LENGTH =
  WORKFLOW_DESIGN_STORAGE_PREFIX.length +
  2 +
  (WORKFLOW_DESIGN_MAX_PATH_SEGMENTS - 1) +
  WORKFLOW_DESIGN_MAX_PATH_SEGMENTS * (2 + WORKFLOW_DESIGN_MAX_STRING_LENGTH * 6);

const fail = (
  code: WorkflowDesignStorageIdentityErrorCode,
  path: string,
  message: string,
  cause?: unknown,
): never => {
  throw new WorkflowDesignStorageIdentityError(code, path, message, cause);
};

const failPathValidation = (error: WorkflowDesignValidationError): never => {
  switch (error.code) {
    case 'WORKFLOW_DESIGN_WORKFLOW_PATH_LIMIT_EXCEEDED':
    case 'WORKFLOW_DESIGN_STRING_LIMIT_EXCEEDED':
    case 'WORKFLOW_DESIGN_OPERATION_LIMIT_EXCEEDED':
      return fail(
        'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
        error.path,
        'Workflow path exceeds a fixed storage identity limit.',
        error.cause,
      );
    case 'WORKFLOW_DESIGN_REFLECTION_FAILED':
      return fail(
        'WORKFLOW_DESIGN_STORAGE_IDENTITY_REFLECTION_FAILED',
        error.path,
        'Workflow path could not be inspected.',
        error.cause,
      );
    default:
      return fail(
        'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
        error.path,
        'Workflow path is invalid.',
        error.cause,
      );
  }
};

const validatedPath = (input: unknown): readonly string[] => {
  try {
    return validateWorkflowDesignPath(input);
  } catch (error) {
    if (error instanceof WorkflowDesignValidationError) return failPathValidation(error);
    throw error;
  }
};

/** Encode a valid WorkflowDesign path as its canonical renderer-neutral storage key. */
export const encodeWorkflowDesignStorageKey = (workflowPath: unknown): string => {
  const path = validatedPath(workflowPath);
  return WORKFLOW_DESIGN_STORAGE_PREFIX + JSON.stringify(path);
};

/** Decode only the exact current canonical WorkflowDesign storage-key representation. */
export const decodeWorkflowDesignStorageKey = (key: unknown): WorkflowPath => {
  if (typeof key !== 'string' || !key.startsWith(WORKFLOW_DESIGN_STORAGE_PREFIX)) {
    return fail(
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_KEY',
      '$',
      'Expected a WorkflowDesign storage identity key with the exact current prefix.',
    );
  }
  if (key.length > MAX_CANONICAL_KEY_LENGTH) {
    return fail(
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
      '$',
      'WorkflowDesign storage identity key exceeds its fixed length limit.',
    );
  }

  const encodedPath = key.slice(WORKFLOW_DESIGN_STORAGE_PREFIX.length);
  let parsed: unknown;
  try {
    parsed = JSON.parse(encodedPath);
  } catch {
    return fail(
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_KEY',
      '$',
      'WorkflowDesign storage identity key contains malformed JSON.',
    );
  }
  if (!Array.isArray(parsed)) {
    return fail(
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_KEY',
      '$',
      'WorkflowDesign storage identity key must contain a JSON array.',
    );
  }

  const path = validatedPath(parsed);
  if (WORKFLOW_DESIGN_STORAGE_PREFIX + JSON.stringify(path) !== key) {
    return fail(
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_NON_CANONICAL_KEY',
      '$',
      'WorkflowDesign storage identity key is not canonical.',
    );
  }
  return Object.freeze(path);
};
