import { describe, expect, expectTypeOf, it } from 'vitest';

import * as publicApi from '../index.js';
import type {
  WorkflowDefinition,
  WorkflowInteractionDispatchResult,
  WorkflowInteractionKind,
  WorkflowInteractionContextMap,
  WorkflowInteractionRequest,
  WorkflowRoutingDiagnostic,
  WorkflowRoutingRoute,
  WorkflowStep,
} from '../index.js';

interface SourceStep extends WorkflowStep {
  readonly id: string;
  readonly hostStep: Readonly<{ readonly token: 'step-owned' }>;
}

interface SourceWorkflow extends WorkflowDefinition<SourceStep> {
  readonly id: string;
  readonly hostWorkflow: Readonly<{ readonly token: 'workflow-owned' }>;
}

type SourceRoute = WorkflowRoutingRoute<SourceStep> & Readonly<{
  readonly hostRoute: Readonly<{ readonly token: 'route-owned' }>;
}>;

interface DesignState {
  readonly revision: 7;
  readonly hostDesign: Readonly<{ readonly token: 'design-owned' }>;
}

interface HostDiagnostic extends WorkflowRoutingDiagnostic {
  readonly hostDiagnostic: Readonly<{ readonly token: 'diagnostic-owned' }>;
}

interface HostFailure extends Error {
  readonly code: 'HOST_FAILURE';
}

interface NativeInteraction {
  readonly adapter: 'host-native';
  readonly hostEvent: Readonly<{ readonly token: 'native-owned' }>;
}

type ExactContextMap = WorkflowInteractionContextMap<
  SourceStep,
  SourceWorkflow,
  SourceRoute,
  DesignState,
  HostDiagnostic,
  HostFailure,
  NativeInteraction
>;

type ReadyContext = Readonly<{
  readonly kind: 'ready';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
}>;

type NodeClickContext = Readonly<{
  readonly kind: 'nodeClick';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly sourceStep: SourceStep;
  readonly nativeEvent?: NativeInteraction;
}>;

type NodeDoubleClickContext = Readonly<{
  readonly kind: 'nodeDoubleClick';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly sourceStep: SourceStep;
  readonly nativeEvent?: NativeInteraction;
}>;

type NodeDragContext = Readonly<{
  readonly kind: 'nodeDrag';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly sourceStep: SourceStep;
  readonly designState: DesignState;
  readonly nativeEvent?: NativeInteraction;
}>;

type NodeResizeContext = Readonly<{
  readonly kind: 'nodeResize';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly sourceStep: SourceStep;
  readonly designState: DesignState;
  readonly nativeEvent?: NativeInteraction;
}>;

type EdgeClickContext = Readonly<{
  readonly kind: 'edgeClick';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly sourceRoute: SourceRoute;
  readonly nativeEvent?: NativeInteraction;
}>;

type DesignChangeContext = Readonly<{
  readonly kind: 'designChange';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly designState: DesignState;
}>;

type DiagnosticContext = Readonly<{
  readonly kind: 'diagnostic';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly diagnostic: HostDiagnostic;
}>;

type ErrorContext = Readonly<{
  readonly kind: 'error';
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: SourceWorkflow;
  readonly error: HostFailure;
}>;

interface CreateWorkflowInteractionContext {
  (
    kind: 'ready',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
    }>,
  ): ReadyContext;
  (
    kind: 'nodeClick',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly sourceStep: SourceStep;
      readonly nativeEvent?: NativeInteraction;
    }>,
  ): NodeClickContext;
  (
    kind: 'nodeDoubleClick',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly sourceStep: SourceStep;
      readonly nativeEvent?: NativeInteraction;
    }>,
  ): NodeDoubleClickContext;
  (
    kind: 'nodeDrag',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly sourceStep: SourceStep;
      readonly designState: DesignState;
      readonly nativeEvent?: NativeInteraction;
    }>,
  ): NodeDragContext;
  (
    kind: 'nodeResize',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly sourceStep: SourceStep;
      readonly designState: DesignState;
      readonly nativeEvent?: NativeInteraction;
    }>,
  ): NodeResizeContext;
  (
    kind: 'edgeClick',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly sourceRoute: SourceRoute;
      readonly nativeEvent?: NativeInteraction;
    }>,
  ): EdgeClickContext;
  (
    kind: 'designChange',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly designState: DesignState;
    }>,
  ): DesignChangeContext;
  (
    kind: 'diagnostic',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly diagnostic: HostDiagnostic;
    }>,
  ): DiagnosticContext;
  (
    kind: 'error',
    input: Readonly<{
      readonly workflowPath: readonly string[];
      readonly sourceWorkflow: SourceWorkflow;
      readonly error: HostFailure;
    }>,
  ): ErrorContext;
}

interface Fixture {
  readonly workflowPath: string[];
  readonly sourceStep: SourceStep;
  readonly sourceWorkflow: SourceWorkflow;
  readonly sourceRoute: SourceRoute;
  readonly designState: DesignState;
  readonly diagnostic: HostDiagnostic;
  readonly error: HostFailure;
  readonly nativeEvent: NativeInteraction;
}

const MAX_WORKFLOW_PATH_DEPTH = 128;
const api = publicApi as unknown as Readonly<Record<string, unknown>>;
const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> =>
  value as Readonly<Record<string, unknown>>;

const requireCreateContext = (): CreateWorkflowInteractionContext => {
  const candidate = api.createWorkflowInteractionContext;
  expect(candidate, 'public createWorkflowInteractionContext contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public createWorkflowInteractionContext');
  }
  return candidate as unknown as CreateWorkflowInteractionContext;
};

const requireContextError = (): typeof Error => {
  const candidate = api.WorkflowInteractionContextError;
  expect(candidate, 'public WorkflowInteractionContextError contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public WorkflowInteractionContextError');
  }
  return candidate as typeof Error;
};

const captureContextError = (kind: WorkflowInteractionKind, input: object): unknown => {
  const create = requireCreateContext() as unknown as (
    interactionKind: WorkflowInteractionKind,
    interactionInput: object,
  ) => unknown;
  try {
    create(kind, input);
  } catch (error) {
    return error;
  }
  throw new Error(`Expected ${kind} context creation to reject`);
};

const fixture = (): Fixture => {
  const workflowPath = ['root', 'child'];
  const sourceStep: SourceStep = {
    id: 'step-a',
    hostStep: { token: 'step-owned' },
  };
  const sourceWorkflow: SourceWorkflow = {
    id: 'workflow-a',
    name: 'Workflow A',
    steps: [sourceStep],
    hostWorkflow: { token: 'workflow-owned' },
  };
  const sourceRoute: SourceRoute = {
    id: 'route-a-b',
    workflowPath,
    sourceStep,
    sourceStepIdentity: sourceStep.id,
    sourcePath: ['next'],
    routeFamily: 'host-custom',
    role: 'next',
    targetIdentity: 'step-b',
    hostRoute: { token: 'route-owned' },
  };
  const designState: DesignState = {
    revision: 7,
    hostDesign: { token: 'design-owned' },
  };
  const diagnostic: HostDiagnostic = {
    id: 'diagnostic-a',
    code: 'HOST_DIAGNOSTIC',
    workflowPath,
    hostDiagnostic: { token: 'diagnostic-owned' },
  };
  const error: HostFailure = Object.assign(new Error('Host failure'), {
    code: 'HOST_FAILURE' as const,
  });
  const nativeEvent: NativeInteraction = {
    adapter: 'host-native',
    hostEvent: { token: 'native-owned' },
  };
  return {
    workflowPath,
    sourceStep,
    sourceWorkflow,
    sourceRoute,
    designState,
    diagnostic,
    error,
    nativeEvent,
  };
};

const observedOpaque = <TValue extends object>(value: TValue): Readonly<{
  readonly proxy: TValue;
  readonly observations: () => number;
}> => {
  let count = 0;
  const proxy = new Proxy(value, {
    defineProperty: (target, key, descriptor) => {
      count += 1;
      return Reflect.defineProperty(target, key, descriptor);
    },
    get: (target, key, receiver) => {
      count += 1;
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor: (target, key) => {
      count += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf: target => {
      count += 1;
      return Reflect.getPrototypeOf(target);
    },
    isExtensible: target => {
      count += 1;
      return Reflect.isExtensible(target);
    },
    ownKeys: target => {
      count += 1;
      return Reflect.ownKeys(target);
    },
    preventExtensions: target => {
      count += 1;
      return Reflect.preventExtensions(target);
    },
    set: (target, key, next, receiver) => {
      count += 1;
      return Reflect.set(target, key, next, receiver);
    },
  });
  return { proxy, observations: () => count };
};

type HasKey<TValue, TKey extends PropertyKey> = TKey extends keyof TValue ? true : false;

describe('Story 4.2 — deliver exact readonly callback context', () => {
  it('creates all nine exact discriminated shapes with source, design, route, diagnostic, error, and native identities (AC1, AC2)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const ready = create('ready', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
    });
    const nodeClick = create('nodeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      nativeEvent: value.nativeEvent,
    });
    const nodeDoubleClick = create('nodeDoubleClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      nativeEvent: value.nativeEvent,
    });
    const nodeDrag = create('nodeDrag', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      designState: value.designState,
      nativeEvent: value.nativeEvent,
    });
    const nodeResize = create('nodeResize', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      designState: value.designState,
      nativeEvent: value.nativeEvent,
    });
    const edgeClick = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceRoute: value.sourceRoute,
      nativeEvent: value.nativeEvent,
    });
    const designChange = create('designChange', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      designState: value.designState,
    });
    const diagnostic = create('diagnostic', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      diagnostic: value.diagnostic,
    });
    const error = create('error', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      error: value.error,
    });

    expect([
      ready.kind,
      nodeClick.kind,
      nodeDoubleClick.kind,
      nodeDrag.kind,
      nodeResize.kind,
      edgeClick.kind,
      designChange.kind,
      diagnostic.kind,
      error.kind,
    ]).toEqual([
      'ready',
      'nodeClick',
      'nodeDoubleClick',
      'nodeDrag',
      'nodeResize',
      'edgeClick',
      'designChange',
      'diagnostic',
      'error',
    ]);
    expect(Reflect.ownKeys(ready)).toEqual(['kind', 'workflowPath', 'sourceWorkflow']);
    expect(Reflect.ownKeys(nodeClick)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'sourceStep', 'nativeEvent',
    ]);
    expect(Reflect.ownKeys(nodeDoubleClick)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'sourceStep', 'nativeEvent',
    ]);
    expect(Reflect.ownKeys(nodeDrag)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'sourceStep', 'designState', 'nativeEvent',
    ]);
    expect(Reflect.ownKeys(nodeResize)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'sourceStep', 'designState', 'nativeEvent',
    ]);
    expect(Reflect.ownKeys(edgeClick)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'sourceRoute', 'nativeEvent',
    ]);
    expect(Reflect.ownKeys(designChange)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'designState',
    ]);
    expect(Reflect.ownKeys(diagnostic)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'diagnostic',
    ]);
    expect(Reflect.ownKeys(error)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'error',
    ]);
    for (const context of [
      ready,
      nodeClick,
      nodeDoubleClick,
      nodeDrag,
      nodeResize,
      edgeClick,
      designChange,
      diagnostic,
      error,
    ]) {
      expect(context.sourceWorkflow).toBe(value.sourceWorkflow);
    }
    expect(nodeClick.sourceStep).toBe(value.sourceStep);
    expect(nodeDoubleClick.sourceStep).toBe(value.sourceStep);
    expect(nodeDrag.sourceStep).toBe(value.sourceStep);
    expect(nodeResize.sourceStep).toBe(value.sourceStep);
    expect(nodeDrag.designState).toBe(value.designState);
    expect(nodeResize.designState).toBe(value.designState);
    expect(edgeClick.sourceRoute).toBe(value.sourceRoute);
    expect(designChange.designState).toBe(value.designState);
    expect(diagnostic.diagnostic).toBe(value.diagnostic);
    expect(error.error).toBe(value.error);
    expect(nodeClick.nativeEvent).toBe(value.nativeEvent);
    expect(nodeDoubleClick.nativeEvent).toBe(value.nativeEvent);
    expect(nodeDrag.nativeEvent).toBe(value.nativeEvent);
    expect(nodeResize.nativeEvent).toBe(value.nativeEvent);
    expect(edgeClick.nativeEvent).toBe(value.nativeEvent);
  });

  it('does not enumerate, evaluate, clone, freeze, serialize, or mutate opaque host references (AC3)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const workflow = observedOpaque(value.sourceWorkflow);
    const step = observedOpaque(value.sourceStep);
    const route = observedOpaque(value.sourceRoute);
    const design = observedOpaque(value.designState);
    const diagnostic = observedOpaque(value.diagnostic);
    const error = observedOpaque(value.error);
    const nativeEvent = observedOpaque(value.nativeEvent);

    const node = create('nodeDrag', {
      workflowPath: value.workflowPath,
      sourceWorkflow: workflow.proxy,
      sourceStep: step.proxy,
      designState: design.proxy,
      nativeEvent: nativeEvent.proxy,
    });
    const edge = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: workflow.proxy,
      sourceRoute: route.proxy,
    });
    const diagnosticContext = create('diagnostic', {
      workflowPath: value.workflowPath,
      sourceWorkflow: workflow.proxy,
      diagnostic: diagnostic.proxy,
    });
    const errorContext = create('error', {
      workflowPath: value.workflowPath,
      sourceWorkflow: workflow.proxy,
      error: error.proxy,
    });

    expect(node.sourceWorkflow).toBe(workflow.proxy);
    expect(node.sourceStep).toBe(step.proxy);
    expect(node.designState).toBe(design.proxy);
    expect(node.nativeEvent).toBe(nativeEvent.proxy);
    expect(edge.sourceRoute).toBe(route.proxy);
    expect(diagnosticContext.diagnostic).toBe(diagnostic.proxy);
    expect(errorContext.error).toBe(error.proxy);
    expect([
      workflow,
      step,
      route,
      design,
      diagnostic,
      error,
      nativeEvent,
    ].map(observed => observed.observations())).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect([
      value.sourceWorkflow,
      value.sourceStep,
      value.sourceRoute,
      value.designState,
      value.diagnostic,
      value.error,
      value.nativeEvent,
    ].every(reference => !Object.isFrozen(reference))).toBe(true);
  });

  it('returns a frozen null-prototype shallow wrapper with immutable own data descriptors (AC3)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const context = create('nodeDrag', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      designState: value.designState,
      nativeEvent: value.nativeEvent,
    });

    expect(Object.getPrototypeOf(context)).toBeNull();
    expect(Object.isFrozen(context)).toBe(true);
    expect(Object.isFrozen(context.workflowPath)).toBe(true);
    expect(context.workflowPath).not.toBe(value.workflowPath);
    for (const key of Reflect.ownKeys(context)) {
      expect(Object.getOwnPropertyDescriptor(context, key)).toEqual(expect.objectContaining({
        configurable: false,
        enumerable: true,
        writable: false,
      }));
    }
    expect(Reflect.set(context as object, 'kind', 'ready')).toBe(false);
    expect(Object.isFrozen(value.workflowPath)).toBe(false);
    expect(Object.isFrozen(value.sourceWorkflow)).toBe(false);
    expect(Object.isFrozen(value.sourceStep)).toBe(false);
    expect(Object.isFrozen(value.designState)).toBe(false);
    expect(Object.isFrozen(value.nativeEvent)).toBe(false);
  });

  it('keeps delimiter-colliding paths distinct and detached from later caller mutation (AC5)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const leftInput = ['root', 'a:b', 'c'];
    const rightInput = ['root', 'a', 'b:c'];
    const left = create('ready', {
      workflowPath: leftInput,
      sourceWorkflow: value.sourceWorkflow,
    });
    const right = create('ready', {
      workflowPath: rightInput,
      sourceWorkflow: value.sourceWorkflow,
    });

    leftInput[1] = 'mutated';
    leftInput.push('later');
    rightInput.length = 1;

    expect(left.workflowPath).toEqual(['root', 'a:b', 'c']);
    expect(right.workflowPath).toEqual(['root', 'a', 'b:c']);
    expect(left.workflowPath).not.toEqual(right.workflowPath);
    expect(left.workflowPath).not.toBe(leftInput);
    expect(right.workflowPath).not.toBe(rightInput);
    expect(Object.isFrozen(left.workflowPath)).toBe(true);
    expect(Object.isFrozen(right.workflowPath)).toBe(true);
  });

  it('accepts exactly 128 path segments and rejects empty, overflow, blank, sparse, inherited, and accessor entries (AC4, AC5)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const exact = Array.from(
      { length: MAX_WORKFLOW_PATH_DEPTH },
      (_, index) => `scope-${index}`,
    );
    const accepted = create('ready', {
      workflowPath: exact,
      sourceWorkflow: value.sourceWorkflow,
    });
    const overflow = Array.from(
      { length: MAX_WORKFLOW_PATH_DEPTH + 1 },
      (_, index) => `scope-${index}`,
    );
    const sparse = new Array<string>(1);
    const inherited = new Array<string>(1);
    const inheritedPrototype = Object.create(Array.prototype) as Record<string, unknown>;
    Object.defineProperty(inheritedPrototype, '0', { value: 'inherited-scope' });
    Object.setPrototypeOf(inherited, inheritedPrototype);
    let accessorCalls = 0;
    const accessor = ['unread-sentinel'];
    Object.defineProperty(accessor, '0', {
      enumerable: true,
      get: () => {
        accessorCalls += 1;
        return 'accessor-scope';
      },
    });

    const failures = [
      captureContextError('ready', { workflowPath: [], sourceWorkflow: value.sourceWorkflow }),
      captureContextError('ready', { workflowPath: overflow, sourceWorkflow: value.sourceWorkflow }),
      captureContextError('ready', { workflowPath: ['root', ' '], sourceWorkflow: value.sourceWorkflow }),
      captureContextError('ready', { workflowPath: sparse, sourceWorkflow: value.sourceWorkflow }),
      captureContextError('ready', { workflowPath: inherited, sourceWorkflow: value.sourceWorkflow }),
      captureContextError('ready', { workflowPath: accessor, sourceWorkflow: value.sourceWorkflow }),
    ];
    const createWithUnknownKind = create as unknown as (
      kind: string,
      input: object,
    ) => unknown;
    expect(() => createWithUnknownKind('unknown', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
    })).toThrow(TypeError);

    expect(accepted.workflowPath).toHaveLength(MAX_WORKFLOW_PATH_DEPTH);
    expect(accepted.workflowPath).toEqual(exact);
    expect(failures.every(error => error instanceof requireContextError())).toBe(true);
    expect(failures.map(error => fieldsOf(error).kind)).toEqual([
      'ready', 'ready', 'ready', 'ready', 'ready', 'ready',
    ]);
    expect(fieldsOf(failures[0]).path).toBe('$.workflowPath');
    expect(accessorCalls).toBe(0);
  });

  it('rejects missing, wrongly typed, inherited, accessor-backed, mismatched, and irrelevant fixed fields (AC4)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const base = {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
    };
    const inheritedStep = Object.assign(
      Object.create({ sourceStep: value.sourceStep }) as object,
      base,
    );
    let accessorCalls = 0;
    const accessorStep = { ...base };
    Object.defineProperty(accessorStep, 'sourceStep', {
      enumerable: true,
      get: () => {
        accessorCalls += 1;
        return value.sourceStep;
      },
    });
    let unrelatedCalls = 0;
    const unrelatedHostField = { ...base, sourceStep: value.sourceStep };
    Object.defineProperty(unrelatedHostField, 'hostPayload', {
      enumerable: true,
      get: () => {
        unrelatedCalls += 1;
        throw new Error('Unrelated host field must remain inert');
      },
    });

    const failures = [
      captureContextError('nodeClick', base),
      captureContextError('nodeClick', inheritedStep),
      captureContextError('nodeClick', accessorStep),
      captureContextError('nodeClick', {
        workflowPath: value.workflowPath,
        sourceWorkflow: null,
        sourceStep: value.sourceStep,
      }),
      captureContextError('edgeClick', { ...base, sourceStep: value.sourceStep }),
      captureContextError('edgeClick', {
        ...base,
        sourceRoute: value.sourceRoute,
        sourceStep: value.sourceStep,
      }),
      captureContextError('nodeClick', {
        ...base,
        sourceStep: value.sourceStep,
        sourceRoute: value.sourceRoute,
      }),
    ];
    const accepted = create('nodeClick', unrelatedHostField as typeof base & {
      readonly sourceStep: SourceStep;
    });

    expect(failures.every(error => error instanceof requireContextError())).toBe(true);
    expect(failures.map(error => fieldsOf(error).path)).toEqual([
      '$.sourceStep',
      '$.sourceStep',
      '$.sourceStep',
      '$.sourceWorkflow',
      '$.sourceRoute',
      '$.sourceStep',
      '$.sourceRoute',
    ]);
    expect(accessorCalls).toBe(0);
    expect(unrelatedCalls).toBe(0);
    expect(Reflect.ownKeys(accepted)).toEqual([
      'kind', 'workflowPath', 'sourceWorkflow', 'sourceStep',
    ]);
  });

  it('preserves exact reflection causes with contextual kind and property paths (AC4)', () => {
    const value = fixture();
    const inputCause = new Error('sourceStep descriptor unavailable');
    const trappedInput = new Proxy({
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
    }, {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === 'sourceStep') throw inputCause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const pathCause = new Error('path index descriptor unavailable');
    const trappedPath = new Proxy(['root', 'child'], {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === '1') throw pathCause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });

    const inputError = captureContextError('nodeClick', trappedInput);
    const pathError = captureContextError('ready', {
      workflowPath: trappedPath,
      sourceWorkflow: value.sourceWorkflow,
    });

    expect(inputError).toBeInstanceOf(requireContextError());
    expect(fieldsOf(inputError).kind).toBe('nodeClick');
    expect(fieldsOf(inputError).path).toBe('$.sourceStep');
    expect(fieldsOf(inputError).cause).toBe(inputCause);
    expect(pathError).toBeInstanceOf(requireContextError());
    expect(fieldsOf(pathError).kind).toBe('ready');
    expect(fieldsOf(pathError).path).toBe('$.workflowPath[1]');
    expect(fieldsOf(pathError).cause).toBe(pathCause);
  });

  it('exposes optional native identity only for node and edge interactions and rejects it everywhere else (AC2, AC4)', () => {
    const create = requireCreateContext();
    const value = fixture();
    const nodeWithoutNative = create('nodeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
    });
    const edgeWithoutNative = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceRoute: value.sourceRoute,
    });
    const nodeWithNative = create('nodeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      nativeEvent: value.nativeEvent,
    });
    const edgeWithNative = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceRoute: value.sourceRoute,
      nativeEvent: value.nativeEvent,
    });
    const optionalNativeEvent: NativeInteraction | undefined = undefined;
    const nodeWithUndefinedNative = create('nodeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      nativeEvent: optionalNativeEvent,
    });
    const edgeWithUndefinedNative = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceRoute: value.sourceRoute,
      nativeEvent: optionalNativeEvent,
    });
    let nativeAccessorCalls = 0;
    const accessorNative = {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
    };
    Object.defineProperty(accessorNative, 'nativeEvent', {
      enumerable: true,
      get: () => {
        nativeAccessorCalls += 1;
        return value.nativeEvent;
      },
    });

    const rejectedKinds: readonly WorkflowInteractionKind[] = [
      'ready', 'designChange', 'diagnostic', 'error',
    ];
    const failures = [
      captureContextError('ready', {
        workflowPath: value.workflowPath,
        sourceWorkflow: value.sourceWorkflow,
        nativeEvent: value.nativeEvent,
      }),
      captureContextError('designChange', {
        workflowPath: value.workflowPath,
        sourceWorkflow: value.sourceWorkflow,
        designState: value.designState,
        nativeEvent: value.nativeEvent,
      }),
      captureContextError('diagnostic', {
        workflowPath: value.workflowPath,
        sourceWorkflow: value.sourceWorkflow,
        diagnostic: value.diagnostic,
        nativeEvent: value.nativeEvent,
      }),
      captureContextError('error', {
        workflowPath: value.workflowPath,
        sourceWorkflow: value.sourceWorkflow,
        error: value.error,
        nativeEvent: value.nativeEvent,
      }),
      captureContextError('nodeClick', accessorNative),
    ];

    expect(Reflect.ownKeys(nodeWithoutNative)).not.toContain('nativeEvent');
    expect(Reflect.ownKeys(edgeWithoutNative)).not.toContain('nativeEvent');
    expect(Reflect.ownKeys(nodeWithUndefinedNative)).not.toContain('nativeEvent');
    expect(Reflect.ownKeys(edgeWithUndefinedNative)).not.toContain('nativeEvent');
    expect(nodeWithNative.nativeEvent).toBe(value.nativeEvent);
    expect(edgeWithNative.nativeEvent).toBe(value.nativeEvent);
    expect(failures.slice(0, 4).map(error => fieldsOf(error).kind)).toEqual(rejectedKinds);
    expect(failures.map(error => fieldsOf(error).path)).toEqual([
      '$.nativeEvent', '$.nativeEvent', '$.nativeEvent', '$.nativeEvent', '$.nativeEvent',
    ]);
    expect(nativeAccessorCalls).toBe(0);
  });

  it('dispatches the exact created context once and preserves the selected handler result identity (AC1, AC6)', async () => {
    const create = requireCreateContext();
    const value = fixture();
    const context = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceRoute: value.sourceRoute,
      nativeEvent: value.nativeEvent,
    });
    const handlerResult = { acceptedRoute: value.sourceRoute } as const;
    let received: EdgeClickContext | undefined;
    const handlers = publicApi.defineWorkflowInteractionHandlers({
      edgeClick: (candidate: EdgeClickContext) => {
        received = candidate;
        return handlerResult;
      },
      nodeClick: (_candidate: NodeClickContext) => {
        throw new Error('Unselected node handler must not run');
      },
    });

    const result = await publicApi.dispatchWorkflowInteraction(handlers, {
      kind: 'edgeClick',
      context,
    });

    expect(received).toBe(context);
    expect(result).toEqual({ handled: true, value: handlerResult });
    if (result.handled) expect(result.value).toBe(handlerResult);
  });

  it('keeps public handler parameters, field narrowing, native relevance, and dispatch results correlated by kind (AC6)', () => {
    const create = publicApi.createWorkflowInteractionContext;
    const value = fixture();
    const node = create('nodeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceStep: value.sourceStep,
      nativeEvent: value.nativeEvent,
    });
    const edge = create('edgeClick', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      sourceRoute: value.sourceRoute,
      nativeEvent: value.nativeEvent,
    });
    const design = create('designChange', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      designState: value.designState,
    });
    const diagnostic = create('diagnostic', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      diagnostic: value.diagnostic,
    });
    const error = create('error', {
      workflowPath: value.workflowPath,
      sourceWorkflow: value.sourceWorkflow,
      error: value.error,
    });

    expectTypeOf(node.kind).toEqualTypeOf<'nodeClick'>();
    expectTypeOf(node.sourceStep).toEqualTypeOf<SourceStep>();
    expectTypeOf(node.nativeEvent).toEqualTypeOf<NativeInteraction | undefined>();
    expectTypeOf(edge.sourceRoute).toEqualTypeOf<SourceRoute>();
    expectTypeOf(design.designState).toEqualTypeOf<DesignState>();
    expectTypeOf(diagnostic.diagnostic).toEqualTypeOf<HostDiagnostic>();
    expectTypeOf(error.error).toEqualTypeOf<HostFailure>();
    expectTypeOf<HasKey<ReadyContext, 'nativeEvent'>>().toEqualTypeOf<false>();
    expectTypeOf<HasKey<DesignChangeContext, 'nativeEvent'>>().toEqualTypeOf<false>();
    expectTypeOf<HasKey<DiagnosticContext, 'nativeEvent'>>().toEqualTypeOf<false>();
    expectTypeOf<HasKey<ErrorContext, 'nativeEvent'>>().toEqualTypeOf<false>();
    expectTypeOf<HasKey<NodeClickContext, 'sourceRoute'>>().toEqualTypeOf<false>();
    expectTypeOf<HasKey<EdgeClickContext, 'sourceStep'>>().toEqualTypeOf<false>();
    if (false) {
      // @ts-expect-error Node contexts cannot be created from an edge-only field set.
      publicApi.createWorkflowInteractionContext('nodeClick', {
        workflowPath: value.workflowPath,
        sourceWorkflow: value.sourceWorkflow,
        sourceRoute: value.sourceRoute,
      });
    }

    const handlers = publicApi.defineWorkflowInteractionHandlers({
      nodeClick: (context: NodeClickContext) => ({
        kind: context.kind,
        step: context.sourceStep,
        nativeEvent: context.nativeEvent,
      } as const),
      edgeClick: (context: EdgeClickContext) => context.sourceRoute,
      designChange: (context: DesignChangeContext) => context.designState,
      diagnostic: (context: DiagnosticContext) => context.diagnostic,
      error: (context: ErrorContext) => context.error,
    });
    const dispatchBroadKind = (
      request: WorkflowInteractionRequest<WorkflowInteractionKind, ExactContextMap>,
    ) => publicApi.dispatchWorkflowInteraction(handlers, request);
    const nodePending = publicApi.dispatchWorkflowInteraction(handlers, {
      kind: 'nodeClick',
      context: node,
    });
    const edgePending = publicApi.dispatchWorkflowInteraction(handlers, {
      kind: 'edgeClick',
      context: edge,
    });
    const designPending = publicApi.dispatchWorkflowInteraction(handlers, {
      kind: 'designChange',
      context: design,
    });
    const diagnosticPending = publicApi.dispatchWorkflowInteraction(handlers, {
      kind: 'diagnostic',
      context: diagnostic,
    });
    const errorPending = publicApi.dispatchWorkflowInteraction(handlers, {
      kind: 'error',
      context: error,
    });
    if (false) {
      void publicApi.dispatchWorkflowInteraction(handlers, {
        kind: 'nodeClick',
        // @ts-expect-error Dispatch keeps the request kind paired with its handler context.
        context: edge,
      });
      publicApi.defineWorkflowInteractionHandlers({
        // @ts-expect-error A nodeClick handler cannot replace its required context with unrelated data.
        nodeClick: (_context: { readonly foo: string }) => undefined,
      });
      const invalidHandlers = {
        nodeClick: (_context: { readonly foo: string }) => undefined,
      };
      // @ts-expect-error Dispatch rejects registries whose handler context is unrelated to nodeClick.
      void publicApi.dispatchWorkflowInteraction(invalidHandlers, {
        kind: 'nodeClick',
        context: { foo: 'not-a-node-context' },
      });
    }

    expectTypeOf(handlers.nodeClick)
      .parameter(0)
      .toEqualTypeOf<NodeClickContext>();
    expectTypeOf(dispatchBroadKind).returns.toEqualTypeOf<
      Promise<
        WorkflowInteractionDispatchResult<
          | Readonly<{
            readonly kind: 'nodeClick';
            readonly step: SourceStep;
            readonly nativeEvent: NativeInteraction | undefined;
          }>
          | SourceRoute
          | DesignState
          | HostDiagnostic
          | HostFailure
        >
      >
    >();
    expectTypeOf(nodePending).toEqualTypeOf<
      Promise<WorkflowInteractionDispatchResult<Readonly<{
        readonly kind: 'nodeClick';
        readonly step: SourceStep;
        readonly nativeEvent: NativeInteraction | undefined;
      }>>>
    >();
    expectTypeOf(edgePending).toEqualTypeOf<
      Promise<WorkflowInteractionDispatchResult<SourceRoute>>
    >();
    expectTypeOf(designPending).toEqualTypeOf<
      Promise<WorkflowInteractionDispatchResult<DesignState>>
    >();
    expectTypeOf(diagnosticPending).toEqualTypeOf<
      Promise<WorkflowInteractionDispatchResult<HostDiagnostic>>
    >();
    expectTypeOf(errorPending).toEqualTypeOf<
      Promise<WorkflowInteractionDispatchResult<HostFailure>>
    >();
  });
});
