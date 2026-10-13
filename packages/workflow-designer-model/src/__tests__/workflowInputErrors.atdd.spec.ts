import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import {
  defineWorkflow,
  deriveStandardNextRoutes,
  deriveDashboardFrontendRoutes,
  deriveHexasyncWorkflowsRoutes,
  deriveLegacyWorkerControlRoutes,
  WorkflowInputError as WorkflowInputErrorClass,
  type IdentityResolutionResult,
  type ResolvedWorkflow,
  type WorkflowCompileOptions,
  type WorkflowDefinition,
  type WorkflowInputError,
  type WorkflowInputErrorContext,
  type WorkflowRoutingOptions,
  type WorkflowRoutingResult,
  type WorkflowSourceLocation,
  type WorkflowStep,
} from '../index.js';

type Assert<T extends true> = T;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2) ? true : false;
type RequiredKeys<Value> = {
  [Key in keyof Value]-?: Record<never, never> extends Pick<Value, Key> ? never : Key;
}[keyof Value];

type ResolveWorkflowIdentities = <TStep extends WorkflowStep>(
  workflow: WorkflowDefinition<TStep>,
  options?: WorkflowCompileOptions,
) => IdentityResolutionResult<TStep>;
type DeriveWorkflowRouting = (
  workflow: ResolvedWorkflow,
  options?: WorkflowRoutingOptions,
) => WorkflowRoutingResult;
type CapturedInputError = WorkflowInputError & Readonly<{
  code: 'WORKFLOW_INPUT_READ_FAILED';
  context: WorkflowInputErrorContext;
  cause: unknown;
}>;

type PublicRuntime = Readonly<{
  resolveWorkflowIdentities?: ResolveWorkflowIdentities;
  deriveWorkflowRouting?: DeriveWorkflowRouting;
  WorkflowInputError?: typeof Error;
}>;

const api = publicApi as unknown as PublicRuntime;

const requireResolve = (): ResolveWorkflowIdentities => {
  const candidate = api.resolveWorkflowIdentities;
  if (typeof candidate !== 'function') throw new Error('Missing public resolveWorkflowIdentities');
  return candidate;
};

const requireDerive = (): DeriveWorkflowRouting => {
  const candidate = api.deriveWorkflowRouting;
  if (typeof candidate !== 'function') throw new Error('Missing public deriveWorkflowRouting');
  return candidate;
};

const captureThrown = (action: () => unknown): unknown => {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the public workflow API to throw');
};

const asInputError = (error: unknown): CapturedInputError => error as CapturedInputError;

const workflow = (
  overrides: Readonly<Record<string, unknown>> = {},
): WorkflowDefinition => ({
  id: 'root',
  name: 'Root workflow',
  steps: [],
  ...overrides,
} as unknown as WorkflowDefinition);

const descriptorFailure = <Target extends object>(
  target: Target,
  property: PropertyKey,
  cause: unknown,
): Target => new Proxy(target, {
  getOwnPropertyDescriptor: (source, candidate) => {
    if (candidate === property) throw cause;
    return Reflect.getOwnPropertyDescriptor(source, candidate);
  },
});

describe('Story 1.8 — fixed step contract and contextual input failures', () => {
  it('[P0] 1.8-UNIT-001 narrows WorkflowStep to seven optional fields while preserving host extensions and exact references (AC1)', () => {
    type FixedStepKeys =
      | 'id'
      | 'key'
      | 'type'
      | 'displayType'
      | 'provider'
      | 'next'
      | 'rootStep';
    type ContractAssertions = readonly [
      Assert<Equal<keyof WorkflowStep, FixedStepKeys>>,
      Assert<Equal<RequiredKeys<WorkflowStep>, never>>,
      Assert<WorkflowInputError extends Error ? true : false>,
      Assert<Equal<
        ReturnType<NonNullable<WorkflowCompileOptions['locateSource']>>,
        WorkflowSourceLocation | undefined
      >>,
    ];
    const contractAssertions: ContractAssertions = [true, true, true, true];
  
    const renderer = { component: 'approval-card', accent: '#6d28d9' } as const;
    const dialect = { retryLimit: 3, queue: 'high-priority' } as const;
    const hostStep = {
      id: 'approval',
      key: 'approval-fallback',
      type: 'decision',
      displayType: 'diamond',
      provider: 'host.approval.v2',
      next: { then: 'complete', else: 'rejected' },
      rootStep: true,
      renderer,
      dialect,
    } as const satisfies WorkflowStep & Readonly<{
      renderer: typeof renderer;
      dialect: typeof dialect;
    }>;
    const source = {
      id: 'purchase-order',
      name: 'Purchase order approval',
      steps: [hostStep],
    } as const satisfies WorkflowDefinition<typeof hostStep>;
  
    const accepted = defineWorkflow(source);
    type InferenceAssertions = readonly [
      Assert<Equal<typeof accepted, typeof source>>,
      Assert<Equal<typeof accepted.steps[0]['renderer'], typeof renderer>>,
      Assert<Equal<typeof accepted.steps[0]['dialect']['retryLimit'], 3>>,
    ];
    const inferenceAssertions: InferenceAssertions = [true, true, true];
  
    expect(contractAssertions).toEqual([true, true, true, true]);
    expect(inferenceAssertions).toEqual([true, true, true]);
    expect(accepted).toBe(source);
    expect(accepted.steps).toBe(source.steps);
    expect(accepted.steps[0]).toBe(hostStep);
    expect(accepted.steps[0].renderer).toBe(renderer);

    const invalidFixedType = {
      id: 'invalid-fixed-type',
      name: 'Invalid fixed type',
      steps: [{ id: 42 }],
    } as const;
    // @ts-expect-error fixed fields retain their declared types through defineWorkflow
    expect(defineWorkflow(invalidFixedType)).toBe(invalidFixedType);
    expect(accepted.steps[0].dialect).toBe(dialect);
  });

  it('[P0] 1.8-UNIT-002 prefers readable own id over own key and treats inherited identities as absent (AC2)', () => {
    const inherited = { id: 'prototype-id', key: 'prototype-key' };
    const ownKeyOnly = Object.assign(Object.create(inherited) as Record<string, unknown>, {
      key: 'own-key',
      name: 'Own key wins over prototype identity',
    });
    const ownBoth = {
      id: 'own-id',
      key: 'own-key-fallback',
      name: 'Own id wins',
    };
    let identityAccessorCalls = 0;
    const accessorId = {
      get id(): string {
        identityAccessorCalls += 1;
        return 'must-not-be-invoked';
      },
      key: 'own-key-after-accessor',
      name: 'Accessor id is not a data property',
    };
    const accepted = requireResolve()(workflow({ steps: [ownBoth, ownKeyOnly, accessorId] }));
  
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) throw new Error('Readable own identities must resolve');
    expect(accepted.value.steps.map(step => ({
      identity: step.identity,
      identityField: step.identityField,
    }))).toEqual([
      { identity: 'own-id', identityField: 'id' },
      { identity: 'own-key', identityField: 'key' },
      { identity: 'own-key-after-accessor', identityField: 'key' },
    ]);
    expect(identityAccessorCalls).toBe(0);
  
    const inheritedOnly = Object.assign(Object.create(inherited) as Record<string, unknown>, {
      name: 'Inherited identities are absent',
    });
    const rejected = requireResolve()(workflow({ steps: [inheritedOnly] }));
  
    expect(rejected.ok).toBe(false);
    if (rejected.ok) throw new Error('An inherited identity must not resolve');
    expect(rejected.diagnostics).toEqual([
      expect.objectContaining({
        code: 'STEP_IDENTITY_MISSING',
        sourcePath: '$.steps[0]',
        workflowPath: ['root'],
        source: inheritedOnly,
      }),
    ]);
  });

  it('[P0] treats inherited root and nested workflow identities as absent with exact provenance', () => {
    const inheritedRoot = Object.assign(Object.create({ id: 'prototype-root' }) as Record<string, unknown>, {
      name: 'Inherited root',
      steps: [],
    }) as unknown as WorkflowDefinition;
    const rootResult = requireResolve()(inheritedRoot);
    expect(rootResult.ok).toBe(false);
    if (rootResult.ok) throw new Error('Inherited root identity must be absent');
    expect(rootResult.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_IDENTITY_MISSING',
      sourcePath: '$',
      workflowPath: [],
      source: inheritedRoot,
    }));

    const inheritedChild = Object.assign(Object.create({ id: 'prototype-child' }) as Record<string, unknown>, {
      name: 'Inherited child',
      steps: [],
    });
    const nestedResult = requireResolve()(workflow({ subWorkflows: [inheritedChild] }));
    expect(nestedResult.ok).toBe(false);
    if (nestedResult.ok) throw new Error('Inherited nested identity must be absent');
    expect(nestedResult.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_IDENTITY_MISSING',
      sourcePath: '$.subWorkflows[0]',
      workflowPath: ['root'],
      source: inheritedChild,
    }));
  });

  it('[P0] reports nested workflow identity and collection failures with the child index', () => {
    const identityCause = new Error('child id descriptor failed');
    const unreadableIdentity = descriptorFailure({
      id: 'child',
      name: 'Child',
      steps: [],
    }, 'id', identityCause);
    const identityError = asInputError(captureThrown(() => requireResolve()(
      workflow({ subWorkflows: [unreadableIdentity] }),
    )));
    expect(identityError.cause).toBe(identityCause);
    expect(identityError.context).toEqual(expect.objectContaining({
      workflowPath: ['root'],
      workflowIdentity: 'root',
      propertyPath: '$.subWorkflows[0].id',
      collectionIndex: 0,
    }));

    const collectionCause = new Error('child steps descriptor failed');
    const unreadableCollection = descriptorFailure({
      id: 'child',
      name: 'Child',
      steps: [],
    }, 'steps', collectionCause);
    const collectionError = asInputError(captureThrown(() => requireResolve()(
      workflow({ subWorkflows: [unreadableCollection] }),
    )));
    expect(collectionError.cause).toBe(collectionCause);
    expect(collectionError.context).toEqual(expect.objectContaining({
      workflowPath: ['root', 'child'],
      workflowIdentity: 'child',
      propertyPath: '$.subWorkflows[0].steps',
      collectionIndex: 0,
    }));
  });

  it('[P0] 1.8-UNIT-003 wraps a throwing fixed-field descriptor exactly once with path, reason, and original cause (AC3)', () => {
    const cause = new Error('id descriptor refused inspection');
    const hostileStep = descriptorFailure({
      id: 'descriptor-backed-id',
      key: 'fallback-must-not-hide-the-failure',
      name: 'Hostile descriptor step',
    }, 'id', cause);
  
    const thrown = captureThrown(() => requireResolve()(workflow({ steps: [hostileStep] })));
    const error = asInputError(thrown);
  
    expect(api.WorkflowInputError, 'exported WorkflowInputError constructor').toBeTypeOf('function');
    expect(thrown).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(error.code).toBe('WORKFLOW_INPUT_READ_FAILED');
    expect(error.cause).toBe(cause);
    expect(error.context).toEqual(expect.objectContaining({
      workflowPath: ['root'],
      workflowIdentity: 'root',
      propertyPath: '$.steps[0].id',
      collectionIndex: 0,
      reason: expect.any(String),
    }));
    expect(error.context).not.toHaveProperty('stepIdentity');
    expect(error.cause).not.toBeInstanceOf(api.WorkflowInputError as typeof Error);
  });

  it('[P0] rewraps caller-created WorkflowInputError values at the current boundary', () => {
    const callerError = new WorkflowInputErrorClass(
      {
        workflowPath: ['forged'],
        propertyPath: '$.forged',
        reason: 'Caller-created context must not pass through.',
      },
      new Error('forged inner cause'),
    );
    const callerErrorStep = descriptorFailure(
      { id: 'caller-error', name: 'Caller error step' },
      'id',
      callerError,
    );
    const rewrapped = asInputError(captureThrown(() => requireResolve()(
      workflow({ steps: [callerErrorStep] }),
    )));
    expect(rewrapped).not.toBe(callerError);
    expect(rewrapped.cause).toBe(callerError);
    expect(rewrapped.context.propertyPath).toBe('$.steps[0].id');
    expect(rewrapped.context.workflowPath).toEqual(['root']);
  });

  it('[P0] 1.8-UNIT-004 rejects unreadable workflow collections, lengths, and indexed elements instead of substituting empty arrays (AC3)', () => {
    const ordinaryStep = { id: 'ordinary', name: 'Ordinary step' };
    const stepsPropertyCause = new Error('steps descriptor failed');
    const subWorkflowsPropertyCause = new Error('subWorkflows descriptor failed');
    const lengthCause = new Error('steps length descriptor failed');
    const indexCause = new Error('steps index descriptor failed');
  
    const unreadableStepsProperty = descriptorFailure({
      id: 'root',
      name: 'Unreadable steps property',
      steps: [ordinaryStep],
    }, 'steps', stepsPropertyCause) as unknown as WorkflowDefinition;
    const unreadableSubWorkflowsProperty = descriptorFailure({
      id: 'root',
      name: 'Unreadable sub-workflows property',
      steps: [ordinaryStep],
      subWorkflows: [],
    }, 'subWorkflows', subWorkflowsPropertyCause) as unknown as WorkflowDefinition;
    const unreadableLength = new Proxy([ordinaryStep], {
      getOwnPropertyDescriptor: (source, property) => {
        if (property === 'length') throw lengthCause;
        return Reflect.getOwnPropertyDescriptor(source, property);
      },
    });
    const unreadableIndex = new Proxy([ordinaryStep], {
      getOwnPropertyDescriptor: (source, property) => {
        if (property === '0') throw indexCause;
        return Reflect.getOwnPropertyDescriptor(source, property);
      },
    });
    const cases = [
      {
        source: unreadableStepsProperty,
        cause: stepsPropertyCause,
        propertyPath: '$.steps',
        collectionIndex: undefined,
      },
      {
        source: unreadableSubWorkflowsProperty,
        cause: subWorkflowsPropertyCause,
        propertyPath: '$.subWorkflows',
        collectionIndex: undefined,
      },
      {
        source: workflow({ steps: unreadableLength }),
        cause: lengthCause,
        propertyPath: '$.steps.length',
        collectionIndex: undefined,
      },
      {
        source: workflow({ steps: unreadableIndex }),
        cause: indexCause,
        propertyPath: '$.steps[0]',
        collectionIndex: 0,
      },
    ] as const;
  
    for (const fixture of cases) {
      const thrown = captureThrown(() => requireResolve()(fixture.source));
      const error = asInputError(thrown);
  
      expect(thrown).toBeInstanceOf(api.WorkflowInputError as typeof Error);
      expect(error.code).toBe('WORKFLOW_INPUT_READ_FAILED');
      expect(error.cause).toBe(fixture.cause);
      expect(error.context.propertyPath).toBe(fixture.propertyPath);
      expect(error.context.workflowPath).toEqual(['root']);
      expect(error.context.workflowIdentity).toBe('root');
      expect(error.context.collectionIndex).toBe(fixture.collectionIndex);
    }
  });

  it('[P0] rejects malformed, sparse, and accessor-backed collections without invoking accessors', () => {
    const ordinaryStep = { id: 'ordinary', name: 'Ordinary step' };
    let collectionAccessorCalls = 0;
    const accessorCollection = {
      id: 'root',
      name: 'Accessor collection',
      get steps(): readonly object[] {
        collectionAccessorCalls += 1;
        return [ordinaryStep];
      },
    } as unknown as WorkflowDefinition;
    const sparseSteps = new Array<object>(1);
    let indexAccessorCalls = 0;
    const accessorElements: object[] = [];
    Object.defineProperty(accessorElements, '0', {
      configurable: true,
      enumerable: true,
      get: () => {
        indexAccessorCalls += 1;
        return ordinaryStep;
      },
    });
    accessorElements.length = 1;
    const malformed = [
      {
        source: workflow({ steps: {} }),
        propertyPath: '$.steps',
      },
      {
        source: accessorCollection,
        propertyPath: '$.steps',
      },
      {
        source: workflow({ steps: sparseSteps }),
        propertyPath: '$.steps[0]',
      },
      {
        source: workflow({ steps: accessorElements }),
        propertyPath: '$.steps[0]',
      },
    ] as const;

    for (const fixture of malformed) {
      const thrown = captureThrown(() => requireResolve()(fixture.source));
      const error = asInputError(thrown);
      expect(thrown).toBeInstanceOf(WorkflowInputErrorClass);
      expect(error.context.propertyPath).toBe(fixture.propertyPath);
    }
    expect(collectionAccessorCalls).toBe(0);
    expect(indexAccessorCalls).toBe(0);
  });

  it('[P1] 1.8-UNIT-005 reports nested scope and readable step context without fabricating an unreadable identity (AC3)', () => {
    const identityCause = new Error('nested step id descriptor failed');
    const unreadableIdentityStep = descriptorFailure({
      id: 'unreadable-id',
      key: 'must-not-be-used-after-a-read-failure',
      name: 'Unreadable nested identity',
    }, 'id', identityCause);
    const nested = workflow({
      id: 'root',
      subWorkflows: [{
        id: 'child',
        name: 'Child workflow',
        steps: [
          { id: 'readable', name: 'Readable sibling' },
          unreadableIdentityStep,
        ],
      }],
    });
  
    const identityThrown = captureThrown(() => requireResolve()(nested));
    const identityError = asInputError(identityThrown);
  
    expect(identityThrown).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(identityError.cause).toBe(identityCause);
    expect(identityError.context).toEqual(expect.objectContaining({
      workflowPath: ['root', 'child'],
      workflowIdentity: 'child',
      propertyPath: '$.subWorkflows[0].steps[1].id',
      collectionIndex: 1,
      reason: expect.any(String),
    }));
    expect(identityError.context).not.toHaveProperty('stepIdentity');
  
    const nextCause = new Error('next descriptor failed after identity resolution');
    const readableIdentityStep = new Proxy({
      id: 'decision',
      name: 'Readable decision',
      rootStep: true,
      next: 'target',
    }, {
      get: (source, property, receiver) => {
        if (property === 'next') throw nextCause;
        return Reflect.get(source, property, receiver);
      },
      getOwnPropertyDescriptor: (source, property) => {
        if (property === 'next') throw nextCause;
        return Reflect.getOwnPropertyDescriptor(source, property);
      },
    });
    const routeSource = workflow({
      steps: [readableIdentityStep, { id: 'target', name: 'Target' }],
    });
    const resolved = requireResolve()(routeSource);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) throw new Error('The route fixture identity must resolve before route inspection');
  
    const routeLocation: WorkflowSourceLocation = {
      file: 'workflows/routing.yaml',
      line: 12,
    };
    const routeThrown = captureThrown(() => requireDerive()(resolved.value, {
      locateSource: (source, property) =>
        source === readableIdentityStep && property === 'next' ? routeLocation : undefined,
    }));
    const routeError = asInputError(routeThrown);
  
    expect(routeThrown).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(routeError.cause).toBe(nextCause);
    expect(routeError.context).toEqual(expect.objectContaining({
      workflowPath: ['root'],
      workflowIdentity: 'root',
      propertyPath: '$.steps[0].next',
      collectionIndex: 0,
      stepIdentity: 'decision',
      reason: expect.any(String),
      sourceLocation: routeLocation,
    }));
  });

  it('[P1] propagates locateSource through a direct nested specialized-reader failure', () => {
    const cause = new Error('nested next descriptor failed');
    const nestedStep = descriptorFailure({
      id: 'nested-decision',
      name: 'Nested decision',
      next: 'target',
    }, 'next', cause);
    const source = workflow({
      subWorkflows: [{
        id: 'child',
        name: 'Child',
        steps: [nestedStep, { id: 'target', name: 'Target' }],
      }],
    });
    const resolved = requireResolve()(source);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) throw new Error('Nested fixture identities must resolve');
    const location = { file: 'workflows/child.yaml', line: 9 } as const;

    const thrown = captureThrown(() => deriveStandardNextRoutes(resolved.value, {
      locateSource: (candidate, property) =>
        candidate === nestedStep && property === 'next' ? location : undefined,
    }));
    const error = asInputError(thrown);

    expect(error.cause).toBe(cause);
    expect(error.context).toEqual(expect.objectContaining({
      workflowPath: ['root', 'child'],
      workflowIdentity: 'child',
      propertyPath: '$.subWorkflows[0].steps[0].next',
      collectionIndex: 0,
      stepIdentity: 'nested-decision',
      sourceLocation: location,
    }));
  });

  it('[P1] propagates source locations through every direct dialect reader', () => {
    const location = { file: 'workflows/dialects.yaml', line: 14 } as const;
    const fixtures = [
      {
        field: 'data',
        source: descriptorFailure({
          id: 'legacy',
          name: 'Legacy',
          provider: 'IF',
          data: { if: 'ready', then: 'target' },
        }, 'data', new Error('legacy data descriptor failed')),
        derive: deriveLegacyWorkerControlRoutes,
      },
      {
        field: 'metadata',
        source: descriptorFailure({
          id: 'dashboard',
          name: 'Dashboard',
          type: 'IF',
          metadata: { condition: 'ready', then: 'target' },
        }, 'metadata', new Error('dashboard metadata descriptor failed')),
        derive: deriveDashboardFrontendRoutes,
      },
      {
        field: 'true',
        source: descriptorFailure({
          id: 'hexasync',
          name: 'Hexasync',
          provider: 'hexasync.flow.if.v1',
          true: 'target',
        }, 'true', new Error('hexasync true descriptor failed')),
        derive: deriveHexasyncWorkflowsRoutes,
      },
    ] as const;

    for (const fixture of fixtures) {
      const resolved = requireResolve()(workflow({
        steps: [fixture.source, { id: 'target', name: 'Target' }],
      }));
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) throw new Error('Dialect fixture identities must resolve');
      const thrown = captureThrown(() => fixture.derive(resolved.value, {
        locateSource: (candidate, property) =>
          candidate === fixture.source && property === fixture.field ? location : undefined,
      }));
      const error = asInputError(thrown);
      expect(error.context).toEqual(expect.objectContaining({
        workflowPath: ['root'],
        workflowIdentity: 'root',
        propertyPath: `$.steps[0].${fixture.field}`,
        collectionIndex: 0,
        stepIdentity: fixture.source.id,
        sourceLocation: location,
      }));
    }
  });

  it('[P1] treats direct dialect-reader accessors and inherited fields as absent', () => {
    let getterCalls = 0;
    const legacyAccessor = {
      id: 'legacy',
      name: 'Legacy',
      provider: 'IF',
      get data(): unknown {
        getterCalls += 1;
        return { if: 'ready', then: 'target' };
      },
    };
    const dashboardAccessor = {
      id: 'dashboard',
      name: 'Dashboard',
      type: 'IF',
      get metadata(): unknown {
        getterCalls += 1;
        return { condition: 'ready', then: 'target' };
      },
    };
    const hexasyncAccessor = {
      id: 'hexasync',
      name: 'Hexasync',
      provider: 'hexasync.flow.if.v1',
      get true(): string {
        getterCalls += 1;
        return 'target';
      },
    };
    const inheritedLegacy = Object.assign(Object.create({
      provider: 'IF',
      data: { if: 'ready', then: 'target' },
    }) as Record<string, unknown>, { id: 'inherited-legacy', name: 'Inherited legacy' });
    const inheritedDashboard = Object.assign(Object.create({
      type: 'IF',
      metadata: { condition: 'ready', then: 'target' },
    }) as Record<string, unknown>, { id: 'inherited-dashboard', name: 'Inherited Dashboard' });
    const inheritedHexasync = Object.assign(Object.create({
      provider: 'hexasync.flow.if.v1',
      true: 'target',
    }) as Record<string, unknown>, { id: 'inherited-hexasync', name: 'Inherited Hexasync' });
    const directCases = [
      [legacyAccessor, deriveLegacyWorkerControlRoutes],
      [dashboardAccessor, deriveDashboardFrontendRoutes],
      [hexasyncAccessor, deriveHexasyncWorkflowsRoutes],
      [inheritedLegacy, deriveLegacyWorkerControlRoutes],
      [inheritedDashboard, deriveDashboardFrontendRoutes],
      [inheritedHexasync, deriveHexasyncWorkflowsRoutes],
    ] as const;

    for (const [step, derive] of directCases) {
      const resolved = requireResolve()(workflow({ steps: [step] }));
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) throw new Error('Direct reader fixture identities must resolve');
      expect(derive(resolved.value)).toEqual([]);
    }
    expect(getterCalls).toBe(0);
  });

  it('[P1] 1.8-UNIT-006 copies host source locations and preserves the input cause when the locator is absent or fails (AC4)', () => {
    const locatedCause = new Error('located id descriptor failed');
    const locatedStep = descriptorFailure({
      id: 'located-step',
      name: 'Located step',
    }, 'id', locatedCause);
    const location: WorkflowSourceLocation = {
      file: 'workflows/purchase-order.yaml',
      line: 37,
      column: 11,
    };
    const locatorCalls: Array<readonly [object, PropertyKey | undefined]> = [];
    const options: WorkflowCompileOptions = {
      locateSource: (source, property) => {
        locatorCalls.push([source, property]);
        return location;
      },
    };
  
    const locatedThrown = captureThrown(() => requireResolve()(
      workflow({ steps: [locatedStep] }),
      options,
    ));
    const locatedError = asInputError(locatedThrown);
  
    expect(locatedError.cause).toBe(locatedCause);
    expect(locatedError.context.propertyPath).toBe('$.steps[0].id');
    expect(locatedError.context.sourceLocation).toEqual(location);
    expect(locatedError.context.sourceLocation).not.toBe(location);
    expect(locatorCalls).toContainEqual([locatedStep, 'id']);
    expect(Object.prototype.hasOwnProperty.call(locatedStep, 'sourceLocation')).toBe(false);
  
    const unlocatedCause = new Error('unlocated id descriptor failed');
    const unlocatedStep = descriptorFailure({
      id: 'unlocated-step',
      name: 'Unlocated step',
    }, 'id', unlocatedCause);
    const absentLocatorThrown = captureThrown(() => requireResolve()(
      workflow({ steps: [unlocatedStep] }),
    ));
    const absentLocatorError = asInputError(absentLocatorThrown);
  
    expect(absentLocatorError.cause).toBe(unlocatedCause);
    expect(absentLocatorError.context.propertyPath).toBe('$.steps[0].id');
    expect(absentLocatorError.context).not.toHaveProperty('sourceLocation');
  
    const failedLocatorCause = new Error('locator adapter failed');
    const failedLocatorThrown = captureThrown(() => requireResolve()(
      workflow({ steps: [unlocatedStep] }),
      {
        locateSource: () => {
          throw failedLocatorCause;
        },
      },
    ));
    const failedLocatorError = asInputError(failedLocatorThrown);
  
    expect(failedLocatorError.cause).toBe(unlocatedCause);
    expect(failedLocatorError.cause).not.toBe(failedLocatorCause);
    expect(failedLocatorError.context.propertyPath).toBe('$.steps[0].id');
    expect(failedLocatorError.context).not.toHaveProperty('sourceLocation');
  });

  it('[P1] reads routingFamily only from own data and reports nested descriptor provenance', () => {
    let accessorCalls = 0;
    const accessorSource = {
      id: 'root',
      name: 'Accessor routing family',
      steps: [{ id: 'source', name: 'Source', rootStep: true, next: 'target' }, { id: 'target', name: 'Target' }],
      get routingFamily(): string {
        accessorCalls += 1;
        return 'legacy-worker';
      },
    } as unknown as WorkflowDefinition;
    const inheritedSource = Object.assign(Object.create({
      routingFamily: 'legacy-worker',
    }) as Record<string, unknown>, {
      id: 'root',
      name: 'Inherited routing family',
      steps: [{ id: 'source', name: 'Source', rootStep: true, next: 'target' }, { id: 'target', name: 'Target' }],
    }) as unknown as WorkflowDefinition;
    for (const source of [accessorSource, inheritedSource]) {
      const resolved = requireResolve()(source);
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) throw new Error('Routing-family fixture identities must resolve');
      const routing = requireDerive()(resolved.value);
      expect(routing.readerSelections).toEqual([]);
      expect(routing.routes).toContainEqual(expect.objectContaining({
        sourceStepIdentity: 'source',
        targetIdentity: 'target',
      }));
    }
    expect(accessorCalls).toBe(0);

    const rootCause = new Error('root routingFamily descriptor failed');
    const unreadableRoot = descriptorFailure({
      id: 'root',
      name: 'Unreadable root routing family',
      routingFamily: 'legacy-worker',
      steps: [{ id: 'entry', name: 'Entry', rootStep: true }],
    }, 'routingFamily', rootCause) as unknown as WorkflowDefinition;
    const resolvedRoot = requireResolve()(unreadableRoot);
    expect(resolvedRoot.ok).toBe(true);
    if (!resolvedRoot.ok) throw new Error('Root routing fixture identities must resolve');
    const rootError = asInputError(captureThrown(() => requireDerive()(resolvedRoot.value)));
    expect(rootError.cause).toBe(rootCause);
    expect(rootError.context).toEqual(expect.objectContaining({
      workflowPath: ['root'],
      workflowIdentity: 'root',
      propertyPath: '$["routingFamily"]',
    }));

    const nestedCause = new Error('nested routingFamily descriptor failed');
    const nestedWorkflow = descriptorFailure({
      id: 'child',
      name: 'Child',
      routingFamily: 'legacy-worker',
      steps: [{ id: 'entry', name: 'Entry', rootStep: true }],
    }, 'routingFamily', nestedCause);
    const resolvedNested = requireResolve()(workflow({
      steps: [{ id: 'root-entry', name: 'Root entry', rootStep: true }],
      subWorkflows: [nestedWorkflow],
    }));
    expect(resolvedNested.ok).toBe(true);
    if (!resolvedNested.ok) throw new Error('Nested routing fixture identities must resolve');
    const nestedError = asInputError(captureThrown(() => requireDerive()(resolvedNested.value)));
    expect(nestedError.cause).toBe(nestedCause);
    expect(nestedError.context).toEqual(expect.objectContaining({
      workflowPath: ['root', 'child'],
      workflowIdentity: 'child',
      propertyPath: '$["subWorkflows"][0]["routingFamily"]',
      collectionIndex: 0,
    }));
  });

  it('[P1] 1.8-UNIT-007 keeps readable routing problems diagnostic-bearing but stops before routing on structural failure (AC5)', () => {
    const readableSource = workflow({
      routingFamily: 'unregistered-host-reader',
      steps: [{
        id: 'dispatch',
        rootStep: true,
        name: 'Dispatch order',
        next: 'missing-carrier',
      }],
    });
    const readableResolution = requireResolve()(readableSource);
  
    expect(readableResolution.ok).toBe(true);
    if (!readableResolution.ok) throw new Error('Readable routing fixture identities must resolve');
    const routing = requireDerive()(readableResolution.value);
    expect(routing.routes).toContainEqual(expect.objectContaining({
      sourceStepIdentity: 'dispatch',
      targetIdentity: 'missing-carrier',
      routeFamily: 'next',
    }));
    expect(routing.diagnostics.map(diagnostic => diagnostic.code)).toEqual(expect.arrayContaining([
      'ROUTING_READER_UNKNOWN',
      'ROUTE_TARGET_MISSING',
    ]));
  
    const structuralCause = new Error('steps collection cannot be inspected');
    const unreadableSource = descriptorFailure({
      id: 'root',
      name: 'Structurally unreadable workflow',
      routingFamily: 'unregistered-host-reader',
      steps: [{ id: 'dispatch', name: 'Dispatch order', next: 'missing-carrier' }],
    }, 'steps', structuralCause) as unknown as WorkflowDefinition;
    let routingCalls = 0;
    const compileThroughPublicStages = (): WorkflowRoutingResult => {
      const resolution = requireResolve()(unreadableSource);
      if (!resolution.ok) throw new Error('Structural read failures must throw before diagnostics');
      routingCalls += 1;
      return requireDerive()(resolution.value);
    };
  
    const thrown = captureThrown(compileThroughPublicStages);
    const error = asInputError(thrown);
  
    expect(thrown).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(error.cause).toBe(structuralCause);
    expect(error.context.propertyPath).toBe('$.steps');
    expect(routingCalls).toBe(0);
    expect(thrown).not.toHaveProperty('diagnostics');
  });

  it('[P1] 1.8-UNIT-008 keeps defineWorkflow zero-read while later compilation fails contextually on the same hostile source (AC1, AC3)', () => {
    const cause = new Error('hostile workflow refuses structural inspection');
    let interactions = 0;
    const target = {
      id: 'explosive-root',
      name: 'Explosive workflow',
      steps: [],
    };
    const hostile = new Proxy(target, {
      get: () => {
        interactions += 1;
        throw cause;
      },
      has: () => {
        interactions += 1;
        throw cause;
      },
      ownKeys: () => {
        interactions += 1;
        throw cause;
      },
      getOwnPropertyDescriptor: () => {
        interactions += 1;
        throw cause;
      },
      preventExtensions: () => {
        interactions += 1;
        throw cause;
      },
    }) as unknown as WorkflowDefinition;
  
    const accepted = defineWorkflow(hostile);
  
    expect(accepted).toBe(hostile);
    expect(interactions).toBe(0);
    expect(Object.isFrozen(target)).toBe(false);
    expect(Object.isExtensible(target)).toBe(true);
  
    const thrown = captureThrown(() => requireResolve()(accepted));
    const error = asInputError(thrown);
  
    expect(thrown).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(error.code).toBe('WORKFLOW_INPUT_READ_FAILED');
    expect(error.cause).toBe(cause);
    expect(error.context).toEqual(expect.objectContaining({
      workflowPath: [],
      propertyPath: '$.id',
      reason: expect.any(String),
    }));
    expect(error.context).not.toHaveProperty('workflowIdentity');
    expect(interactions).toBeGreaterThan(0);
  });
});
