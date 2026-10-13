import { describe, expect, expectTypeOf, it } from 'vitest';

import * as publicApi from '../index.js';
import type { WorkflowInteractionDispatchResult } from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type InteractionKind = (typeof INTERACTION_KINDS)[number];
type InteractionHandler = (context: unknown) => unknown | Promise<unknown>;
type InteractionRegistry = Readonly<Partial<Record<InteractionKind, InteractionHandler>>>;
type InteractionResult = Readonly<{
  handled: boolean;
  value?: unknown;
}>;
type PublicFunction = (...args: readonly unknown[]) => unknown;

const INTERACTION_KINDS = [
  'ready',
  'nodeClick',
  'nodeDoubleClick',
  'nodeDrag',
  'nodeResize',
  'edgeClick',
  'designChange',
  'diagnostic',
  'error',
] as const;

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;

const requirePublicFunction = (
  name: 'defineWorkflowInteractionHandlers' | 'dispatchWorkflowInteraction',
): PublicFunction => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as PublicFunction;
};

const defineHandlers = (input: object): InteractionRegistry =>
  requirePublicFunction('defineWorkflowInteractionHandlers')(input) as InteractionRegistry;

const dispatchRequest = (
  registry: InteractionRegistry,
  request: object,
): Promise<InteractionResult> =>
  requirePublicFunction('dispatchWorkflowInteraction')(
    registry,
    request,
  ) as Promise<InteractionResult>;

const request = (
  kind: InteractionKind,
  context: unknown,
  extensions: Row = {},
): object => ({ kind, context, ...extensions });

const captureDefineError = (input: object): unknown => {
  try {
    defineHandlers(input);
  } catch (error) {
    return error;
  }
  throw new Error('Expected handler registration to reject');
};

const captureDispatchError = async (
  registry: InteractionRegistry,
  interactionRequest: object,
): Promise<unknown> => {
  try {
    await dispatchRequest(registry, interactionRequest);
  } catch (error) {
    return error;
  }
  throw new Error('Expected interaction dispatch to reject');
};

describe('Story 4.1 — expose renderer-neutral interaction callbacks', () => {
  it('registers exactly the nine public handler keys in a frozen null-prototype registry (AC1, AC5)', () => {
    const handlers: Record<InteractionKind, InteractionHandler> = {
      ready: () => 'ready',
      nodeClick: () => 'nodeClick',
      nodeDoubleClick: () => 'nodeDoubleClick',
      nodeDrag: () => 'nodeDrag',
      nodeResize: () => 'nodeResize',
      edgeClick: () => 'edgeClick',
      designChange: () => 'designChange',
      diagnostic: () => 'diagnostic',
      error: () => 'error',
    };

    const registry = defineHandlers(handlers);

    expect(Reflect.ownKeys(registry)).toEqual(INTERACTION_KINDS);
    expect(Object.getPrototypeOf(registry)).toBeNull();
    expect(Object.isFrozen(registry)).toBe(true);
    for (const kind of INTERACTION_KINDS) {
      const descriptor = Object.getOwnPropertyDescriptor(registry, kind);
      expect(descriptor?.value).toBe(handlers[kind]);
      expect(descriptor).toEqual(expect.objectContaining({
        configurable: false,
        writable: false,
      }));
      expect(Object.isFrozen(handlers[kind])).toBe(false);
    }

    const concealedHandler = () => 'not-declared-by-own-keys';
    const concealedRegistration = new Proxy({}, {
      ownKeys: () => [],
      getOwnPropertyDescriptor: (_target, key) => key === 'ready'
        ? {
            configurable: true,
            enumerable: true,
            value: concealedHandler,
            writable: true,
          }
        : undefined,
    });
    expect(Reflect.ownKeys(defineHandlers(concealedRegistration))).toEqual([]);
  });

  it('rejects unknown names, duplicate-key reflection, accessors, and non-functions without invoking host code (AC1, AC5)', () => {
    let accessorCalls = 0;
    const accessorRegistration: Record<string, unknown> = {};
    Object.defineProperty(accessorRegistration, 'ready', {
      enumerable: true,
      get: () => {
        accessorCalls += 1;
        throw new Error('registration getter must remain inert');
      },
    });

    const unknownError = captureDefineError({ nodeClik: () => undefined });
    const repeatedUnknownError = captureDefineError({ nodeClik: () => undefined });
    const accessorError = captureDefineError(accessorRegistration);
    const nonFunctionError = captureDefineError({ nodeClick: 'not-a-function' });

    const duplicateOwnKeys = new Proxy({ ready: () => undefined }, {
      ownKeys: () => ['ready', 'ready'],
    });
    const duplicateError = captureDefineError(duplicateOwnKeys);

    const disappearingOwnKey = new Proxy({}, {
      ownKeys: () => ['ready'],
    });
    const disappearingError = captureDefineError(disappearingOwnKey);

    expect(unknownError).toBeInstanceOf(Error);
    expect(accessorError).toBeInstanceOf(Error);
    expect(nonFunctionError).toBeInstanceOf(Error);
    expect(duplicateError).toBeInstanceOf(Error);
    expect(disappearingError).toBeInstanceOf(Error);
    expect(accessorCalls).toBe(0);
    expect(row(repeatedUnknownError).name).toBe(row(unknownError).name);
    expect(row(repeatedUnknownError).message).toBe(row(unknownError).message);
    expect(row(duplicateError).cause).toBeInstanceOf(TypeError);
  });

  it('invokes only the exact handler once with the exact context and returned-value identities (AC2, AC5)', async () => {
    let targetCalls = 0;
    let receivedContext: unknown;
    let receivedThis: unknown = 'not-called';
    let otherCalls = 0;
    let otherObservations = 0;
    const returnedValue = { hostOwned: true };
    const context = { source: { id: 'source-step' }, native: { pointerId: 7 } };

    const unobservedHandler = new Proxy((_context: unknown) => {
      otherCalls += 1;
    }, {
      get: (target, key, receiver) => {
        otherObservations += 1;
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor: (target, key) => {
        otherObservations += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      ownKeys: target => {
        otherObservations += 1;
        return Reflect.ownKeys(target);
      },
    });

    const registry = defineHandlers({
      nodeClick: function (this: unknown, candidate: unknown) {
        targetCalls += 1;
        receivedThis = this;
        receivedContext = candidate;
        return returnedValue;
      },
      nodeDoubleClick: unobservedHandler,
      error: unobservedHandler,
    });

    const result = await dispatchRequest(registry, request('nodeClick', context));

    expect(targetCalls).toBe(1);
    expect(receivedContext).toBe(context);
    expect(receivedThis).toBeUndefined();
    expect(otherCalls).toBe(0);
    expect(otherObservations).toBe(0);
    expect(result.handled).toBe(true);
    expect(result.value).toBe(returnedValue);
    expect(Object.isFrozen(returnedValue)).toBe(false);
    expect(Object.isFrozen(context)).toBe(false);
  });

  it('returns a deterministic unhandled result when the exact handler is absent (AC2)', async () => {
    let unrelatedCalls = 0;
    const context = { nodeId: 'missing-handler-node' };
    const registry = defineHandlers({
      ready: () => {
        unrelatedCalls += 1;
        return 'must-not-be-used-as-a-fallback';
      },
    });

    const first = await dispatchRequest(registry, request('nodeResize', context));
    const second = await dispatchRequest(registry, request('nodeResize', context));

    expect(first.handled).toBe(false);
    expect(second).toEqual(first);
    expect(unrelatedCalls).toBe(0);
    expect(Object.isFrozen(context)).toBe(false);
  });

  it('always returns a promise and preserves exact synchronous and asynchronous values (AC3)', async () => {
    const synchronousValue = { mode: 'sync' };
    const asynchronousValue = { mode: 'async' };
    const registry = defineHandlers({
      nodeDrag: () => synchronousValue,
      designChange: async () => asynchronousValue,
    });

    const typedStep = { id: 'typed-step' } as const;
    const typedWorkflow = { name: 'typed-workflow', steps: [typedStep] } as const;
    const typedDesignState = { gesture: 'typed-drag' };
    const typedContext = publicApi.createWorkflowInteractionContext('nodeDrag', {
      workflowPath: ['typed-workflow'],
      sourceWorkflow: typedWorkflow,
      sourceStep: typedStep,
      designState: typedDesignState,
    });
    const typedRegistry = publicApi.defineWorkflowInteractionHandlers({
      ready: () => 'ready' as const,
      nodeDrag: (context: typeof typedContext) => ({
        gesture: context.designState.gesture,
      } as const),
    });
    const typedPending = publicApi.dispatchWorkflowInteraction(typedRegistry, {
      kind: 'nodeDrag',
      context: typedContext,
    });
    expectTypeOf(typedPending).toEqualTypeOf<
      Promise<
        WorkflowInteractionDispatchResult<
          Readonly<{ readonly gesture: string }>
        >
      >
    >();

    const synchronousPending = dispatchRequest(
      registry,
      request('nodeDrag', { gesture: 'drag' }),
    );
    const asynchronousPending = dispatchRequest(
      registry,
      request('designChange', { revision: 2 }),
    );

    expect(synchronousPending).toBeInstanceOf(Promise);
    expect(asynchronousPending).toBeInstanceOf(Promise);

    const synchronousResult = await synchronousPending;
    const asynchronousResult = await asynchronousPending;
    expect(synchronousResult.handled).toBe(true);
    expect(synchronousResult.value).toBe(synchronousValue);
    expect(asynchronousResult.handled).toBe(true);
    expect(asynchronousResult.value).toBe(asynchronousValue);
    expect(Object.isFrozen(synchronousValue)).toBe(false);
    expect(Object.isFrozen(asynchronousValue)).toBe(false);
    await expect(typedPending).resolves.toEqual({
      handled: true,
      value: { gesture: 'typed-drag' },
    });
  });

  it('wraps synchronous throws and promise rejections with exact kind, cause, and context provenance (AC3)', async () => {
    const synchronousCause = new Error('synchronous host failure');
    const rejectionCause = { code: 'HOST_REJECTED' };
    const clickContext = { nodeId: 'node-a' };
    const dragContext = { nodeId: 'node-b' };
    const registry = defineHandlers({
      nodeClick: () => {
        throw synchronousCause;
      },
      nodeDrag: () => Promise.reject(rejectionCause),
    });

    const synchronousError = await captureDispatchError(
      registry,
      request('nodeClick', clickContext),
    );
    const rejectionError = await captureDispatchError(
      registry,
      request('nodeDrag', dragContext),
    );

    expect(api.WorkflowInteractionHandlerError).toBeTypeOf('function');
    const HandlerError = api.WorkflowInteractionHandlerError as typeof Error;
    expect(synchronousError).toBeInstanceOf(HandlerError);
    expect(rejectionError).toBeInstanceOf(HandlerError);
    expect(row(synchronousError).kind).toBe('nodeClick');
    expect(row(synchronousError).cause).toBe(synchronousCause);
    expect(row(synchronousError).context).toBe(clickContext);
    expect(row(rejectionError).kind).toBe('nodeDrag');
    expect(row(rejectionError).cause).toBe(rejectionCause);
    expect(row(rejectionError).context).toBe(dragContext);
  });

  it('never auto-dispatches error and wraps a later error-handler failure exactly once (AC4)', async () => {
    const nodeCause = new Error('node handler failed');
    const errorCause = new Error('error observer failed');
    const nodeContext = { nodeId: 'node-with-error' };
    let errorCalls = 0;
    let errorContextSeen: unknown;
    const registry = defineHandlers({
      nodeClick: () => {
        throw nodeCause;
      },
      error: (context: unknown) => {
        errorCalls += 1;
        errorContextSeen = context;
        throw errorCause;
      },
    });

    const nodeFailure = await captureDispatchError(
      registry,
      request('nodeClick', nodeContext),
    );
    expect(errorCalls).toBe(0);

    const laterHostContext = { failure: nodeFailure, channel: 'host-observer' };
    const errorFailure = await captureDispatchError(
      registry,
      request('error', laterHostContext),
    );

    expect(api.WorkflowInteractionHandlerError).toBeTypeOf('function');
    expect(errorFailure).toBeInstanceOf(api.WorkflowInteractionHandlerError as typeof Error);
    expect(errorCalls).toBe(1);
    expect(errorContextSeen).toBe(laterHostContext);
    expect(row(errorFailure).kind).toBe('error');
    expect(row(errorFailure).cause).toBe(errorCause);
    expect(row(errorFailure).context).toBe(laterHostContext);
  });

  it('translates registration and dispatch reflection failures into stable errors with original causes (AC5)', async () => {
    const registrationCause = new Error('registration keys unavailable');
    const unreadableRegistration = new Proxy({ ready: () => undefined }, {
      ownKeys: () => {
        throw registrationCause;
      },
    });

    const firstRegistrationError = captureDefineError(unreadableRegistration);
    const secondRegistrationError = captureDefineError(unreadableRegistration);

    expect(firstRegistrationError).toBeInstanceOf(Error);
    expect(row(firstRegistrationError).cause).toBe(registrationCause);
    expect(row(secondRegistrationError).cause).toBe(registrationCause);
    expect(row(secondRegistrationError).name).toBe(row(firstRegistrationError).name);
    expect(row(secondRegistrationError).message).toBe(row(firstRegistrationError).message);

    const registrationDescriptorCause = new Error('registration handler unavailable');
    const unreadableHandler = new Proxy({ ready: () => undefined }, {
      getOwnPropertyDescriptor: () => {
        throw registrationDescriptorCause;
      },
    });
    const descriptorRegistrationError = captureDefineError(unreadableHandler);
    expect(row(descriptorRegistrationError).cause).toBe(registrationDescriptorCause);

    const registry = defineHandlers({ ready: () => undefined });
    const dispatchCause = new Error('request kind unavailable');
    const requestTarget = { kind: 'ready', context: { lifecycle: 'ready' } };
    const unreadableRequest = new Proxy(requestTarget, {
      get: (target, key, receiver) => {
        if (key === 'kind') throw dispatchCause;
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor: (target, key) => {
        if (key === 'kind') throw dispatchCause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });

    const firstDispatchError = await captureDispatchError(registry, unreadableRequest);
    const secondDispatchError = await captureDispatchError(registry, unreadableRequest);

    expect(firstDispatchError).toBeInstanceOf(Error);
    expect(row(firstDispatchError).cause).toBe(dispatchCause);
    expect(row(secondDispatchError).cause).toBe(dispatchCause);
    expect(row(secondDispatchError).name).toBe(row(firstDispatchError).name);
    expect(row(secondDispatchError).message).toBe(row(firstDispatchError).message);
    expect(api.WorkflowInteractionHandlerError).toBeTypeOf('function');
    expect(firstDispatchError).not.toBeInstanceOf(
      api.WorkflowInteractionHandlerError as typeof Error,
    );

    const registryDescriptorCause = new Error('registered handler unavailable');
    const unreadableRegistry = new Proxy(registry, {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === 'ready') throw registryDescriptorCause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const descriptorDispatchError = await captureDispatchError(
      unreadableRegistry,
      request('ready', requestTarget.context),
    );
    expect(row(descriptorDispatchError).cause).toBe(registryDescriptorCause);
    expect(row(descriptorDispatchError).name).toBe(row(firstDispatchError).name);
    expect(descriptorDispatchError).not.toBeInstanceOf(
      api.WorkflowInteractionHandlerError as typeof Error,
    );
  });

  it('keeps unknown request, context, source, and native-interaction fields opaque and mutable by their owner (AC5, AC6)', async () => {
    let requestEnumerations = 0;
    let requestExtensionReads = 0;
    let contextEnumerations = 0;
    let contextExtensionReads = 0;
    let sourceReads = 0;
    let nativeReads = 0;
    let receivedContext: unknown;

    const source: Record<string, unknown> = { id: 'opaque-source' };
    Object.defineProperty(source, 'hostSecret', {
      enumerable: true,
      get: () => {
        sourceReads += 1;
        throw new Error('source extension must remain opaque');
      },
    });
    const nativeInteraction: Record<string, unknown> = { type: 'adapter-signal' };
    Object.defineProperty(nativeInteraction, 'target', {
      enumerable: true,
      get: () => {
        nativeReads += 1;
        throw new Error('native interaction must remain opaque');
      },
    });

    const contextTarget: Record<string, unknown> = { source, nativeInteraction };
    Object.defineProperty(contextTarget, 'adapterState', {
      enumerable: true,
      get: () => {
        contextExtensionReads += 1;
        throw new Error('unknown context field must remain opaque');
      },
    });
    const opaqueContext = new Proxy(contextTarget, {
      ownKeys: () => {
        requestEnumerations += 0;
        contextEnumerations += 1;
        throw new Error('context must not be enumerated');
      },
    });

    const requestTarget: Record<string, unknown> = {
      kind: 'diagnostic',
      context: opaqueContext,
    };
    Object.defineProperty(requestTarget, 'adapterMetadata', {
      enumerable: true,
      get: () => {
        requestExtensionReads += 1;
        throw new Error('unknown request field must remain opaque');
      },
    });
    const opaqueRequest = new Proxy(requestTarget, {
      ownKeys: () => {
        requestEnumerations += 1;
        throw new Error('request must not be enumerated');
      },
    });

    const registry = defineHandlers({
      diagnostic: (context: unknown) => {
        receivedContext = context;
        return source;
      },
    });
    const result = await dispatchRequest(registry, opaqueRequest);

    expect(result.handled).toBe(true);
    expect(result.value).toBe(source);
    expect(receivedContext).toBe(opaqueContext);
    expect(requestEnumerations).toBe(0);
    expect(requestExtensionReads).toBe(0);
    expect(contextEnumerations).toBe(0);
    expect(contextExtensionReads).toBe(0);
    expect(sourceReads).toBe(0);
    expect(nativeReads).toBe(0);
    expect(Object.isExtensible(requestTarget)).toBe(true);
    expect(Object.isExtensible(contextTarget)).toBe(true);
    expect(Object.isExtensible(source)).toBe(true);
    expect(Object.isExtensible(nativeInteraction)).toBe(true);

    source.afterDispatch = 'still-host-owned';
    expect(source.afterDispatch).toBe('still-host-owned');
  });
});
