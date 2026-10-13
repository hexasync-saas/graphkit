import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import type {
  WorkflowDefinition as WorkflowDefinitionContract,
  WorkflowStep as WorkflowStepContract,
} from '../index.js';
type WorkflowStep = WorkflowStepContract & Readonly<Record<string, unknown>>;
type WorkflowDefinition<TStep extends WorkflowStepContract = WorkflowStep> = WorkflowDefinitionContract<TStep>;

type IdentityField = 'id' | 'key';

interface ResolvedStep {
  readonly source: WorkflowStep;
  readonly identity: string;
  readonly identityField: IdentityField;
}

interface ResolvedWorkflow {
  readonly source: WorkflowDefinition;
  readonly identity: string;
  readonly identityField: IdentityField;
  readonly path: readonly string[];
  readonly pathKey: string;
  readonly steps: readonly ResolvedStep[];
  readonly subWorkflows: readonly ResolvedWorkflow[];
}

type IdentityDiagnosticCode =
  | 'WORKFLOW_IDENTITY_MISSING'
  | 'WORKFLOW_IDENTITY_DUPLICATE'
  | 'STEP_IDENTITY_MISSING'
  | 'STEP_IDENTITY_DUPLICATE';

interface IdentityDiagnostic {
  readonly code: IdentityDiagnosticCode;
  readonly sourcePath: string;
  readonly workflowPath: readonly string[];
  readonly source: WorkflowDefinition | WorkflowStep;
}

type IdentityResolutionResult =
  | Readonly<{
      ok: true;
      value: ResolvedWorkflow;
      diagnostics: readonly [];
    }>
  | Readonly<{
      ok: false;
      value?: undefined;
      diagnostics: readonly IdentityDiagnostic[];
    }>;

type WorkflowIdentityApi = Readonly<{
  resolveWorkflowIdentities?: (workflow: WorkflowDefinition) => IdentityResolutionResult;
  encodeWorkflowPath?: (path: readonly string[]) => string;
}>;

const api = publicApi as unknown as WorkflowIdentityApi;

const requirePublicFunction = <T extends (...args: never[]) => unknown>(
  name: keyof WorkflowIdentityApi,
): T => {
  const candidate = api[name];
  expect(candidate, 'public ' + name + ' contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public ' + name);
  return candidate as unknown as T;
};

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
};

const expectCallerOwnedMutable = (values: readonly object[]): void => {
  for (const value of values) {
    expect(Object.isFrozen(value)).toBe(false);
    expect(Object.isExtensible(value)).toBe(true);
  }
};

describe('Story 1.2 — resolve workflow and step identity', () => {
  it('prefers non-empty id, falls back to key, and never treats name as identity (AC-1)', () => {
    const resolveWorkflowIdentities = requirePublicFunction<
      (workflow: WorkflowDefinition) => IdentityResolutionResult
    >('resolveWorkflowIdentities');
    const invalidIdStep = {
      id: 17,
      key: 'step-from-key-after-non-string-id',
      name: 'Non-string id step',
    } as unknown as WorkflowStep;
    const source = {
      id: 'root-id',
      key: 'root-key',
      name: 'Root',
      steps: [
        { id: 'step-id', key: 'step-key', name: 'Both fields' },
        { id: '   ', key: 'step-from-key-after-blank-id', name: 'Blank id' },
        invalidIdStep,
      ],
      subWorkflows: [{ key: 'child-key', name: 'Child', steps: [] }],
    } as const satisfies WorkflowDefinition;

    const result = resolveWorkflowIdentities(source);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected identity resolution success');
    expect(result.diagnostics).toEqual([]);
    expect(result.value).toMatchObject({
      identity: 'root-id',
      identityField: 'id',
      steps: [
        { identity: 'step-id', identityField: 'id' },
        { identity: 'step-from-key-after-blank-id', identityField: 'key' },
        { identity: 'step-from-key-after-non-string-id', identityField: 'key' },
      ],
      subWorkflows: [{ identity: 'child-key', identityField: 'key' }],
    });

    const nameOnly = {
      name: 'A display name is not an identity',
      steps: [],
    } as const satisfies WorkflowDefinition;
    const missing = resolveWorkflowIdentities(nameOnly);

    expect(missing.ok).toBe(false);
    if (missing.ok) throw new Error('A name-only workflow must be rejected');
    expect(missing.value).toBeUndefined();
    expect(missing.diagnostics).toEqual([
      expect.objectContaining({
        code: 'WORKFLOW_IDENTITY_MISSING',
        sourcePath: '$',
        workflowPath: [],
        source: nameOnly,
      }),
    ]);
  });

  it('builds recursive source-preserving paths with collision-safe physical keys (AC-2)', () => {
    const resolveWorkflowIdentities = requirePublicFunction<
      (workflow: WorkflowDefinition) => IdentityResolutionResult
    >('resolveWorkflowIdentities');
    const encodeWorkflowPath = requirePublicFunction<
      (path: readonly string[]) => string
    >('encodeWorkflowPath');
    const grandchildStep = { id: 'grandchild-step', name: 'Grandchild step' } as const;
    const grandchild = {
      id: 'grandchild',
      name: 'Grandchild',
      steps: [grandchildStep],
    } as const;
    const childStep = { key: 'child-step', name: 'Child step' } as const;
    const child = {
      key: 'child',
      name: 'Child',
      steps: [childStep],
      subWorkflows: [grandchild],
    } as const;
    const rootStep = {
      id: 'root-step',
      name: 'Root step',
      data: { nested: { retained: true } },
    } as const;
    const source = {
      id: 'root',
      name: 'Root',
      steps: [rootStep],
      subWorkflows: [child],
    } as const satisfies WorkflowDefinition;
    const before = JSON.stringify(source);

    const result = resolveWorkflowIdentities(source);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected recursive identity resolution success');
    const resolvedRoot = result.value;
    const resolvedChild = resolvedRoot.subWorkflows[0];
    const resolvedGrandchild = resolvedChild.subWorkflows[0];

    expect(resolvedRoot.source).toBe(source);
    expect(resolvedRoot.steps[0].source).toBe(rootStep);
    expect(resolvedChild.source).toBe(child);
    expect(resolvedChild.steps[0].source).toBe(childStep);
    expect(resolvedGrandchild.source).toBe(grandchild);
    expect(resolvedGrandchild.steps[0].source).toBe(grandchildStep);
    expect(resolvedRoot.path).toEqual(['root']);
    expect(resolvedChild.path).toEqual(['root', 'child']);
    expect(resolvedGrandchild.path).toEqual(['root', 'child', 'grandchild']);
    expect(resolvedRoot.pathKey).toBe(encodeWorkflowPath(resolvedRoot.path));
    expect(resolvedChild.pathKey).toBe(encodeWorkflowPath(resolvedChild.path));
    expect(resolvedGrandchild.pathKey).toBe(encodeWorkflowPath(resolvedGrandchild.path));

    const left = ['a/b', 'c'] as const;
    const right = ['a', 'b/c'] as const;
    expect(left.join('/')).toBe(right.join('/'));
    expect(encodeWorkflowPath(left)).not.toBe(encodeWorkflowPath(right));
    expect(encodeWorkflowPath(left)).toBe(encodeWorkflowPath(left));
    expect(JSON.stringify(source)).toBe(before);
    expectCallerOwnedMutable([
      source,
      source.steps,
      source.subWorkflows,
      rootStep,
      rootStep.data,
      rootStep.data.nested,
      child,
      child.steps,
      child.subWorkflows,
      grandchild,
      grandchild.steps,
    ]);
  });

  it('scopes duplicate step identities to their containing workflow (AC-3)', () => {
    const resolveWorkflowIdentities = requirePublicFunction<
      (workflow: WorkflowDefinition) => IdentityResolutionResult
    >('resolveWorkflowIdentities');
    const rootStep = { id: 'shared-step', name: 'Root shared step' } as const;
    const childStep = { id: 'shared-step', name: 'Child shared step' } as const;
    const source = {
      id: 'root',
      name: 'Root',
      steps: [rootStep],
      subWorkflows: [{ id: 'child', name: 'Child', steps: [childStep] }],
    } as const satisfies WorkflowDefinition;

    const scoped = resolveWorkflowIdentities(source);

    expect(scoped.ok).toBe(true);
    if (!scoped.ok) throw new Error('Equal step identities in separate workflows must succeed');
    expect(scoped.value.steps[0]).toMatchObject({ source: rootStep, identity: 'shared-step' });
    expect(scoped.value.subWorkflows[0].steps[0]).toMatchObject({
      source: childStep,
      identity: 'shared-step',
    });
    expect(scoped.value.pathKey).not.toBe(scoped.value.subWorkflows[0].pathKey);

    const sameChildIdentityUnderDifferentParents = {
      id: 'scoped-root',
      name: 'Scoped root',
      steps: [],
      subWorkflows: [
        {
          id: 'left-parent',
          name: 'Left parent',
          steps: [],
          subWorkflows: [{ id: 'shared-child', name: 'Left child', steps: [] }],
        },
        {
          id: 'right-parent',
          name: 'Right parent',
          steps: [],
          subWorkflows: [{ key: 'shared-child', name: 'Right child', steps: [] }],
        },
      ],
    } as const satisfies WorkflowDefinition;
    const nestedScoped = resolveWorkflowIdentities(sameChildIdentityUnderDifferentParents);

    expect(nestedScoped.ok).toBe(true);
    if (!nestedScoped.ok) throw new Error('Child identities must be scoped to their direct parent');
    const leftChild = nestedScoped.value.subWorkflows[0].subWorkflows[0];
    const rightChild = nestedScoped.value.subWorkflows[1].subWorkflows[0];
    expect(leftChild.identity).toBe('shared-child');
    expect(rightChild.identity).toBe('shared-child');
    expect(leftChild.path).toEqual(['scoped-root', 'left-parent', 'shared-child']);
    expect(rightChild.path).toEqual(['scoped-root', 'right-parent', 'shared-child']);
    expect(leftChild.pathKey).not.toBe(rightChild.pathKey);

    const first = { id: 'duplicate', name: 'First duplicate' } as const;
    const second = { key: 'duplicate', name: 'Second duplicate' } as const;
    const duplicated = {
      id: 'duplicate-root',
      name: 'Duplicate root',
      steps: [first, second],
    } as const satisfies WorkflowDefinition;
    const rejected = resolveWorkflowIdentities(duplicated);

    expect(rejected.ok).toBe(false);
    if (rejected.ok) throw new Error('Duplicate local step identities must fail');
    expect(rejected.value).toBeUndefined();
    expect(rejected.diagnostics).toContainEqual(expect.objectContaining({
      code: 'STEP_IDENTITY_DUPLICATE',
      sourcePath: '$.steps[1]',
      workflowPath: ['duplicate-root'],
      source: second,
    }));
  });

  it('returns deterministic source-ordered diagnostics and no partial tree without mutation (AC-4)', () => {
    const resolveWorkflowIdentities = requirePublicFunction<
      (workflow: WorkflowDefinition) => IdentityResolutionResult
    >('resolveWorkflowIdentities');
    const missingStep = { name: 'Missing step identity' } as const;
    const firstStep = { id: 'duplicate-step', name: 'First step' } as const;
    const secondStep = { key: 'duplicate-step', name: 'Second step' } as const;
    const missingChildStep = { name: 'Missing child step identity' } as const;
    const missingChild = {
      name: 'Missing child identity',
      steps: [missingChildStep],
    } as const;
    const firstChild = { id: 'duplicate-child', name: 'First child', steps: [] } as const;
    const duplicateChildStep = { name: 'Duplicate child step identity' } as const;
    const secondChild = {
      key: 'duplicate-child',
      name: 'Second child',
      steps: [duplicateChildStep],
    } as const;
    const source = deepFreeze({
      id: 'root',
      name: 'Root',
      steps: [missingStep, firstStep, secondStep],
      subWorkflows: [missingChild, firstChild, secondChild],
    } as const satisfies WorkflowDefinition);
    const before = JSON.stringify(source);

    const first = resolveWorkflowIdentities(source);
    const second = resolveWorkflowIdentities(source);

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    if (first.ok || second.ok) throw new Error('Invalid identity tree must fail');
    expect(first.value).toBeUndefined();
    expect(second.value).toBeUndefined();
    expect(first.diagnostics).toEqual(second.diagnostics);
    expect(first.diagnostics.map(diagnostic => ({
      code: diagnostic.code,
      sourcePath: diagnostic.sourcePath,
      workflowPath: diagnostic.workflowPath,
    }))).toEqual([
      { code: 'STEP_IDENTITY_MISSING', sourcePath: '$.steps[0]', workflowPath: ['root'] },
      { code: 'STEP_IDENTITY_DUPLICATE', sourcePath: '$.steps[2]', workflowPath: ['root'] },
      { code: 'WORKFLOW_IDENTITY_MISSING', sourcePath: '$.subWorkflows[0]', workflowPath: ['root'] },
      {
        code: 'STEP_IDENTITY_MISSING',
        sourcePath: '$.subWorkflows[0].steps[0]',
        workflowPath: ['root'],
      },
      { code: 'WORKFLOW_IDENTITY_DUPLICATE', sourcePath: '$.subWorkflows[2]', workflowPath: ['root'] },
      {
        code: 'STEP_IDENTITY_MISSING',
        sourcePath: '$.subWorkflows[2].steps[0]',
        workflowPath: ['root', 'duplicate-child'],
      },
    ]);
    expect(first.diagnostics.map(diagnostic => diagnostic.source)).toEqual([
      missingStep,
      secondStep,
      missingChild,
      missingChildStep,
      secondChild,
      duplicateChildStep,
    ]);
    expect(first.diagnostics[0].source).toBe(missingStep);
    expect(first.diagnostics[1].source).toBe(secondStep);
    expect(first.diagnostics[2].source).toBe(missingChild);
    expect(first.diagnostics[3].source).toBe(missingChildStep);
    expect(first.diagnostics[4].source).toBe(secondChild);
    expect(first.diagnostics[5].source).toBe(duplicateChildStep);
    expect(JSON.stringify(source)).toBe(before);
    expect(Object.isFrozen(source)).toBe(true);
    expect(Object.isFrozen(source.steps[0])).toBe(true);

    const mutableMissingStep = {
      name: 'Mutable missing step',
      data: { nested: { retained: true } },
    };
    const mutableSteps = [mutableMissingStep];
    const mutableSubWorkflows: WorkflowDefinition[] = [];
    const mutableSource: WorkflowDefinition = {
      id: 'mutable-root',
      name: 'Mutable root',
      steps: mutableSteps,
      subWorkflows: mutableSubWorkflows,
    };
    const mutableBefore = JSON.stringify(mutableSource);

    const mutableFailure = resolveWorkflowIdentities(mutableSource);

    expect(mutableFailure.ok).toBe(false);
    expect(JSON.stringify(mutableSource)).toBe(mutableBefore);
    expect(mutableSource.steps).toBe(mutableSteps);
    expect(mutableSource.subWorkflows).toBe(mutableSubWorkflows);
    expectCallerOwnedMutable([
      mutableSource,
      mutableSteps,
      mutableSubWorkflows,
      mutableMissingStep,
      mutableMissingStep.data,
      mutableMissingStep.data.nested,
    ]);
  });

  it('is repeatable and rejects invalid path segments without coercion or disclosure (AC-2, AC-4)', () => {
    const resolveWorkflowIdentities = requirePublicFunction<
      (workflow: WorkflowDefinition) => IdentityResolutionResult
    >('resolveWorkflowIdentities');
    const encodeWorkflowPath = requirePublicFunction<
      (path: readonly string[]) => string
    >('encodeWorkflowPath');
    const source = {
      key: 'repeatable-root',
      name: 'Repeatable root',
      steps: [{ key: 'repeatable-step', name: 'Repeatable step' }],
    } as const satisfies WorkflowDefinition;

    const first = resolveWorkflowIdentities(source);
    const second = resolveWorkflowIdentities(source);

    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(encodeWorkflowPath(['repeatable-root'])).toBe(encodeWorkflowPath(['repeatable-root']));

    let coercions = 0;
    const hostileSegment = {
      toString: () => {
        coercions += 1;
        return 'private-source-identity';
      },
    };
    const sparsePath = ['repeatable-root'];
    sparsePath.length = 2;
    const inheritedSegments = Object.create(Array.prototype) as string[];
    Object.defineProperty(inheritedSegments, 1, { value: 'private-inherited-identity' });
    Object.setPrototypeOf(sparsePath, inheritedSegments);
    const invalidPaths = [
      ['repeatable-root', ''],
      ['repeatable-root', hostileSegment],
      sparsePath,
    ] as const;

    for (const invalidPath of invalidPaths) {
      let thrown: unknown;
      try {
        encodeWorkflowPath(invalidPath as unknown as readonly string[]);
      } catch (error) {
        thrown = error;
      }
      expect(thrown, 'invalid path must be rejected').toBeDefined();
      expect(String(thrown)).not.toContain('private-source-identity');
      expect(String(thrown)).not.toContain('private-inherited-identity');
    }
    expect(coercions).toBe(0);
  });
});
