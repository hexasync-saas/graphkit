import type {
  IdentityDiagnostic,
  IdentityDiagnosticCode,
  IdentityField,
  IdentityResolutionResult,
  ResolvedStep,
  ResolvedWorkflow,
  WorkflowDefinition,
  WorkflowPath,
  WorkflowStep,
} from './workflowDefinition.js';
import {
  inputReadError,
  readOwnDataProperty,
  type WorkflowCompileOptions,
  type WorkflowReadScope,
} from './workflowInputError.js';

interface ResolvedLocalIdentity {
  readonly identity: string;
  readonly identityField: IdentityField;
}

interface IndexedSource<T> {
  readonly index: number;
  readonly value: T;
}

const invalidPathError = (): TypeError =>
  new TypeError('A workflow path requires non-empty string segments.');

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const resolveLocalIdentity = (
  source: object,
  scope: WorkflowReadScope,
): ResolvedLocalIdentity | undefined => {
  const id = readOwnDataProperty(source, 'id', scope).value;
  if (isNonEmptyString(id)) return { identity: id, identityField: 'id' };

  const key = readOwnDataProperty(source, 'key', scope).value;
  if (isNonEmptyString(key)) return { identity: key, identityField: 'key' };

  return undefined;
};

const sourceCollection = <T>(
  source: object,
  field: 'steps' | 'subWorkflows',
  scope: WorkflowReadScope,
): readonly IndexedSource<T>[] => {
  const collectionProperty = readOwnDataProperty(source, field, scope);
  if (collectionProperty.kind === 'missing' && field === 'subWorkflows') return [];
  if (collectionProperty.kind !== 'data') {
    throw inputReadError(
      source,
      field,
      scope,
      collectionProperty.kind === 'accessor'
        ? 'Workflow collections must be own data properties; accessors are not invoked.'
        : 'The required workflow collection is missing.',
      new TypeError(`Workflow ${field} must be an own dense array data property.`),
    );
  }

  let isArray: boolean;
  try {
    isArray = Array.isArray(collectionProperty.value);
  } catch (cause) {
    throw inputReadError(
      source,
      field,
      scope,
      'The workflow collection could not be inspected.',
      cause,
    );
  }
  if (!isArray) {
    throw inputReadError(
      source,
      field,
      scope,
      'Workflow collections must be dense arrays.',
      new TypeError(`Workflow ${field} must be an array.`),
    );
  }

  const collection = collectionProperty.value as readonly unknown[];
  const collectionScope: WorkflowReadScope = {
    ...scope,
    sourcePath: `${scope.sourcePath}.${field}`,
  };
  const lengthProperty = readOwnDataProperty(collection, 'length', collectionScope);
  const length = lengthProperty.value;
  if (
    lengthProperty.kind !== 'data'
    || !Number.isSafeInteger(length)
    || (length as number) < 0
  ) {
    throw inputReadError(
      collection,
      'length',
      collectionScope,
      'Workflow collection length must be a readable non-negative safe integer data property.',
      new TypeError(`Workflow ${field} length is invalid.`),
    );
  }

  const values: IndexedSource<T>[] = [];
  for (let index = 0; index < (length as number); index += 1) {
    const itemScope: WorkflowReadScope = {
      ...scope,
      sourcePath: `${scope.sourcePath}.${field}`,
      collectionIndex: index,
    };
    const item = readOwnDataProperty(collection, String(index), itemScope);
    if (item.kind !== 'data') {
      throw inputReadError(
        collection,
        String(index),
        itemScope,
        item.kind === 'accessor'
          ? 'Workflow collection elements must be data properties; accessors are not invoked.'
          : 'Workflow collections must be dense and cannot contain holes.',
        new TypeError(`Workflow ${field}[${index}] is not a readable data element.`),
      );
    }
    values.push({ index, value: item.value as T });
  }
  return values;
};

const freezePath = (path: readonly string[]): WorkflowPath => Object.freeze([...path]);

const identityDiagnostic = <TStep extends WorkflowStep>(
  code: IdentityDiagnosticCode,
  sourcePath: string,
  workflowPath: readonly string[],
  source: WorkflowDefinition<TStep> | TStep,
): IdentityDiagnostic<TStep> => Object.freeze({
  code,
  sourcePath,
  workflowPath: freezePath(workflowPath),
  source,
});

export const encodeWorkflowPath = (path: readonly string[]): string => {
  let length: number;
  try {
    if (!Array.isArray(path)) throw invalidPathError();
    length = path.length;
  } catch {
    throw invalidPathError();
  }

  if (!Number.isSafeInteger(length) || length < 0) throw invalidPathError();

  const segments: string[] = [];
  for (let index = 0; index < length; index += 1) {
    let segment: unknown;
    try {
      if (!Object.prototype.hasOwnProperty.call(path, index)) throw invalidPathError();
      segment = path[index];
    } catch {
      throw invalidPathError();
    }
    if (!isNonEmptyString(segment)) throw invalidPathError();
    segments.push(segment);
  }

  return JSON.stringify(segments);
};

const resolveWorkflow = <TStep extends WorkflowStep>(
  source: WorkflowDefinition<TStep>,
  sourcePath: string,
  parentPath: readonly string[],
  localIdentity: ResolvedLocalIdentity | undefined,
  workflowFailure: IdentityDiagnosticCode | undefined,
  diagnostics: IdentityDiagnostic<TStep>[],
  options: WorkflowCompileOptions,
  collectionIndex?: number,
): ResolvedWorkflow<TStep> | undefined => {
  if (workflowFailure !== undefined) {
    diagnostics.push(identityDiagnostic(
      workflowFailure,
      sourcePath,
      parentPath,
      source,
    ));
  }

  const workflowPath = localIdentity === undefined
    ? freezePath(parentPath)
    : freezePath([...parentPath, localIdentity.identity]);
  const workflowScope: WorkflowReadScope = {
    workflowPath,
    ...(localIdentity === undefined ? {} : { workflowIdentity: localIdentity.identity }),
    sourcePath,
    ...(collectionIndex === undefined ? {} : { collectionIndex }),
    options,
  };
  const resolvedSteps: ResolvedStep<TStep>[] = [];
  const seenStepIdentities = new Set<string>();
  const steps = sourceCollection<TStep>(source, 'steps', workflowScope);

  for (const indexedStep of steps) {
    const stepSourcePath = `${sourcePath}.steps[${indexedStep.index}]`;
    const stepScope: WorkflowReadScope = {
      ...workflowScope,
      sourcePath: stepSourcePath,
      collectionIndex: indexedStep.index,
    };
    const stepIdentity = resolveLocalIdentity(indexedStep.value, stepScope);
    if (stepIdentity === undefined) {
      diagnostics.push(identityDiagnostic(
        'STEP_IDENTITY_MISSING',
        stepSourcePath,
        workflowPath,
        indexedStep.value,
      ));
      continue;
    }
    if (seenStepIdentities.has(stepIdentity.identity)) {
      diagnostics.push(identityDiagnostic(
        'STEP_IDENTITY_DUPLICATE',
        stepSourcePath,
        workflowPath,
        indexedStep.value,
      ));
      continue;
    }
    seenStepIdentities.add(stepIdentity.identity);
    resolvedSteps.push(Object.freeze({
      source: indexedStep.value,
      identity: stepIdentity.identity,
      identityField: stepIdentity.identityField,
    }));
  }

  const resolvedSubWorkflows: ResolvedWorkflow<TStep>[] = [];
  const seenWorkflowIdentities = new Set<string>();
  const subWorkflows = sourceCollection<WorkflowDefinition<TStep>>(
    source,
    'subWorkflows',
    workflowScope,
  );
  for (const indexedChild of subWorkflows) {
    const childSourcePath = `${sourcePath}.subWorkflows[${indexedChild.index}]`;
    const childScope: WorkflowReadScope = {
      ...workflowScope,
      sourcePath: childSourcePath,
      collectionIndex: indexedChild.index,
    };
    const childIdentity = resolveLocalIdentity(indexedChild.value, childScope);
    let failure: IdentityDiagnosticCode | undefined;
    if (childIdentity === undefined) failure = 'WORKFLOW_IDENTITY_MISSING';
    else if (seenWorkflowIdentities.has(childIdentity.identity)) {
      failure = 'WORKFLOW_IDENTITY_DUPLICATE';
    } else {
      seenWorkflowIdentities.add(childIdentity.identity);
    }

    const resolvedChild = resolveWorkflow(
      indexedChild.value,
      childSourcePath,
      workflowPath,
      childIdentity,
      failure,
      diagnostics,
      options,
      indexedChild.index,
    );
    if (resolvedChild !== undefined) resolvedSubWorkflows.push(resolvedChild);
  }

  if (localIdentity === undefined) return undefined;
  return Object.freeze({
    source,
    identity: localIdentity.identity,
    identityField: localIdentity.identityField,
    path: workflowPath,
    pathKey: encodeWorkflowPath(workflowPath),
    steps: Object.freeze(resolvedSteps),
    subWorkflows: Object.freeze(resolvedSubWorkflows),
  });
};

export const resolveWorkflowIdentities = <TStep extends WorkflowStep>(
  workflow: WorkflowDefinition<TStep>,
  options: WorkflowCompileOptions = {},
): IdentityResolutionResult<TStep> => {
  const diagnostics: IdentityDiagnostic<TStep>[] = [];
  const rootScope: WorkflowReadScope = {
    workflowPath: [],
    sourcePath: '$',
    options,
  };
  const rootIdentity = resolveLocalIdentity(workflow, rootScope);
  const resolved = resolveWorkflow(
    workflow,
    '$',
    [],
    rootIdentity,
    rootIdentity === undefined ? 'WORKFLOW_IDENTITY_MISSING' : undefined,
    diagnostics,
    options,
    undefined,
  );

  if (diagnostics.length > 0 || resolved === undefined) {
    return Object.freeze({
      ok: false,
      diagnostics: Object.freeze(diagnostics),
    });
  }

  return Object.freeze({
    ok: true,
    value: resolved,
    diagnostics: Object.freeze([]) as readonly [],
  });
};
