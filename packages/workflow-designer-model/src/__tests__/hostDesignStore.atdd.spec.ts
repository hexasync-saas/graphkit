import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import * as publicApi from '../index.js';
import {
  WorkflowDesignStorageIdentityError,
  WorkflowDesignValidationError,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  encodeWorkflowDesignStorageKey,
  type DesignStore,
  type DesignStoreError,
  type HostDesignStoreAdapter,
  type WorkflowDesign,
} from '../index.js';

/** Story 5.5's expected public, transport-neutral host port. */
interface HostDesignStoreAdapterContract {
  load(key: string): Promise<unknown>;
  save(key: string, design: WorkflowDesign): Promise<void>;
  delete(key: string): Promise<void>;
  close?(): void | Promise<void>;
}

type CreateHostDesignStore = (adapter: HostDesignStoreAdapterContract) => DesignStore;
type HostStorePublicApi = Readonly<{
  createHostDesignStore?: CreateHostDesignStore;
  DesignStoreError?: new (...args: never[]) => DesignStoreError;
}>;

const api = publicApi as unknown as HostStorePublicApi;

const requireCreateHostDesignStore = (): CreateHostDesignStore => {
  const candidate = api.createHostDesignStore;
  expect(candidate, 'public createHostDesignStore contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public createHostDesignStore');
  return candidate;
};

const createHostStore = (adapter: HostDesignStoreAdapterContract): DesignStore =>
  requireCreateHostDesignStore()(adapter);

const captureStoreError = async (operation: () => unknown): Promise<DesignStoreError> => {
  let caught: unknown;
  try {
    await operation();
  } catch (error) {
    caught = error;
  }

  const ErrorConstructor = api.DesignStoreError;
  expect(ErrorConstructor, 'public DesignStoreError contract').toBeTypeOf('function');
  if (typeof ErrorConstructor !== 'function') throw new Error('Missing public DesignStoreError');
  expect(caught).toBeInstanceOf(ErrorConstructor);
  if (!(caught instanceof ErrorConstructor)) throw new Error('Expected DesignStoreError');
  return caught;
};

const designInput = (workflowPath: readonly string[] = ['root', 'child']): WorkflowDesign =>
  structuredClone(defineWorkflowDesign({
    schemaVersion: 1,
    workflowPath,
    nodes: {
      'node-a': {
        workflowPath,
        nodeId: 'node-a',
        position: { x: 40, y: 60 },
        size: { width: 160, height: 80 },
        ports: {
          input: { portId: 'input', side: 'left', offset: 0.5 },
          output: { portId: 'output', side: 'right', offset: 0.5 },
        },
        style: { fill: '#dbeafe' },
        rendererData: { shape: 'decision' },
      },
    },
    edges: {
      'edge-a': {
        workflowPath,
        edgeId: 'edge-a',
        waypoints: [{ x: 210, y: 100 }],
        style: { stroke: '#2563eb' },
      },
    },
    workflows: {
      nested: {
        workflowPath: [...workflowPath, 'nested'],
        workflowId: 'nested',
        collapsed: false,
        viewport: { x: 0, y: 0, width: 640, height: 480, scale: 1 },
      },
    },
    viewport: { x: 0, y: 0, width: 1_440, height: 900, scale: 1 },
    extensions: { 'example.layout': { grid: 16 } },
  }));

const setNodeX = (design: WorkflowDesign, x: number): void => {
  const position = design.nodes['node-a']?.position;
  if (position === undefined) throw new Error('Test design is missing node-a position');
  const mutablePosition = position as { x: number; y: number };
  mutablePosition.x = x;
};

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value)) assertDeepFrozen(child, seen);
};

const deferred = <T,>() => {
  const result = Promise.withResolvers<T>();
  return { promise: result.promise, resolve: result.resolve, reject: result.reject };
};

const flushMicrotasks = async (): Promise<void> => {
  for (let count = 0; count < 8; count += 1) await Promise.resolve();
};

const invokeLoad = (store: DesignStore, workflowPath: unknown): Promise<WorkflowDesign | undefined> =>
  (store.load as (value: unknown) => Promise<WorkflowDesign | undefined>)(workflowPath);

const invokeSave = (store: DesignStore, workflowPath: unknown, design: unknown): Promise<void> =>
  (store.save as (path: unknown, value: unknown) => Promise<void>)(workflowPath, design);

const invokeDelete = (store: DesignStore, workflowPath: unknown): Promise<void> =>
  (store.delete as (value: unknown) => Promise<void>)(workflowPath);

const facadeFor = (initialDesign: WorkflowDesign) => createWorkflowDesignerFacade({
  initialDesign,
  topology: {
    nodes: Object.values(initialDesign.nodes).map(({ workflowPath, nodeId }) => ({ workflowPath, nodeId })),
    edges: Object.values(initialDesign.edges).map(({ workflowPath, edgeId }) => ({ workflowPath, edgeId })),
    workflows: Object.values(initialDesign.workflows ?? {}).map(({ workflowPath, workflowId }) => ({
      workflowPath,
      workflowId,
    })),
  },
  layoutRequest: () => { throw new Error('layout must not run'); },
  navigationRequest: () => { throw new Error('navigation must not run'); },
  handlers: defineWorkflowInteractionHandlers({}),
  capabilities: {
    moveNode: true,
    resizeNode: true,
    editWaypoints: true,
    editNodeStyle: true,
    editEdgeStyle: true,
    collapseWorkflow: true,
  },
});

describe('Story 5.5 — host-provided WorkflowDesign stores', () => {
  it('exports the host adapter factory with unknown load payloads and only the stable DesignStore surface (AC1)', () => {
    const create = requireCreateHostDesignStore();
    const adapter: HostDesignStoreAdapterContract = {
      load: vi.fn(async (_key: string): Promise<unknown> => undefined),
      save: vi.fn(async (_key: string, _design: WorkflowDesign): Promise<void> => undefined),
      delete: vi.fn(async (_key: string): Promise<void> => undefined),
    };

    expectTypeOf(create).parameter(0).toEqualTypeOf<HostDesignStoreAdapterContract>();
    expectTypeOf<HostDesignStoreAdapter>().toEqualTypeOf<HostDesignStoreAdapterContract>();
    expectTypeOf(create).returns.toEqualTypeOf<DesignStore>();
    expectTypeOf<HostDesignStoreAdapterContract['load']>().returns.toEqualTypeOf<Promise<unknown>>();
    const store = create(adapter);
    const closing = store.close();
    expect(closing).toBeInstanceOf(Promise);
    expect([...Reflect.ownKeys(store)].sort()).toEqual(['close', 'delete', 'load', 'save']);
    expect(store).not.toHaveProperty('adapter');
    expect(store).not.toHaveProperty('client');
    expect(store).not.toHaveProperty('transport');
    expect(store).not.toHaveProperty('auth');
  });

  it('delegates each accepted operation exactly once, in call order, with only the canonical key (AC2, AC3)', async () => {
    const path = ['root', 'child:key'] as const;
    const key = encodeWorkflowDesignStorageKey(path);
    const design = designInput(path);
    const pendingLoad = deferred<unknown>();
    const pendingSave = deferred<void>();
    const pendingDelete = deferred<void>();
    const calls: string[] = [];
    const load = vi.fn((receivedKey: string) => {
      calls.push(`load:${receivedKey}`);
      return pendingLoad.promise;
    });
    const save = vi.fn((receivedKey: string, _design: WorkflowDesign) => {
      calls.push(`save:${receivedKey}`);
      return pendingSave.promise;
    });
    const remove = vi.fn((receivedKey: string) => {
      calls.push(`delete:${receivedKey}`);
      return pendingDelete.promise;
    });
    const store = createHostStore({ load, save, delete: remove });

    const loading = store.load(path);
    const saving = store.save(path, design);
    const deleting = store.delete(path);
    await flushMicrotasks();

    expect(calls).toEqual([`load:${key}`, `save:${key}`, `delete:${key}`]);
    expect(load).toHaveBeenCalledExactlyOnceWith(key);
    expect(save).toHaveBeenCalledExactlyOnceWith(key, expect.any(Object));
    expect(remove).toHaveBeenCalledExactlyOnceWith(key);

    const settlements: string[] = [];
    const trackedLoad = loading.then(value => { settlements.push('load'); return value; });
    const trackedSave = saving.then(value => { settlements.push('save'); return value; });
    const trackedDelete = deleting.then(value => { settlements.push('delete'); return value; });
    pendingDelete.resolve();
    await trackedDelete;
    pendingLoad.resolve(undefined);
    await expect(trackedLoad).resolves.toBeUndefined();
    pendingSave.resolve();
    await trackedSave;
    expect(settlements).toEqual(['delete', 'load', 'save']);
  });

  it('validates and snapshots a complete design before invoking host save (AC2, AC4)', async () => {
    const path = ['root', 'child'] as const;
    const input = designInput(path);
    const expected = structuredClone(input);
    const pending = deferred<void>();
    const save = vi.fn((_key: string, _design: WorkflowDesign) => pending.promise);
    const store = createHostStore({
      load: vi.fn(async () => undefined),
      save,
      delete: vi.fn(async () => undefined),
    });

    const saving = store.save(path, input);
    expect(save).toHaveBeenCalledOnce();
    const [receivedKey, receivedDesign] = save.mock.calls[0] ?? [];
    expect(receivedKey).toBe(encodeWorkflowDesignStorageKey(path));
    expect(receivedDesign).toEqual(expected);
    expect(receivedDesign).not.toBe(input);
    assertDeepFrozen(receivedDesign);

    setNodeX(input, 999);
    expect(receivedDesign).toEqual(expected);
    pending.resolve();
    await expect(saving).resolves.toBeUndefined();
  });

  it('validates host loads, enforces the requested path, and returns missing or detached frozen values (AC2)', async () => {
    const path = ['root', 'child'] as const;
    const key = encodeWorkflowDesignStorageKey(path);
    const raw = designInput(path);
    const before = structuredClone(raw);
    const load = vi.fn()
      .mockResolvedValueOnce(raw)
      .mockResolvedValueOnce(undefined);
    const store = createHostStore({
      load,
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
    });

    const first = await store.load(path);
    expect(first).toEqual(before);
    expect(first).not.toBe(raw);
    assertDeepFrozen(first);
    expect(raw).toEqual(before);
    expect(Object.isFrozen(raw)).toBe(false);
    setNodeX(raw, 777);
    expect(first).toEqual(before);

    await expect(store.load(path)).resolves.toBeUndefined();
    expect(load).toHaveBeenNthCalledWith(1, key);
    expect(load).toHaveBeenNthCalledWith(2, key);
  });

  it('wraps synchronous throws and asynchronous rejections for load, save, delete, and close with exact causes (AC4)', async () => {
    const path = ['root'] as const;
    const design = designInput(path);
    const failureModes = ['sync', 'async'] as const;
    const operations = ['load', 'save', 'delete', 'close'] as const;

    for (const operation of operations) {
      for (const mode of failureModes) {
        const cause = new Error(`${mode} ${operation} failed`);
        const failing = vi.fn((): Promise<never> => {
          if (mode === 'sync') throw cause;
          return Promise.reject(cause);
        });
        const adapter: HostDesignStoreAdapterContract = {
          load: vi.fn(async () => undefined),
          save: vi.fn(async () => undefined),
          delete: vi.fn(async () => undefined),
        };
        if (operation === 'load') adapter.load = failing;
        else if (operation === 'save') adapter.save = failing;
        else if (operation === 'delete') adapter.delete = failing;
        else adapter.close = failing;

        const store = createHostStore(adapter);
        const invoke = (): unknown => {
          if (operation === 'load') return store.load(path);
          if (operation === 'save') return store.save(path, design);
          if (operation === 'delete') return store.delete(path);
          return store.close();
        };
        const error = await captureStoreError(invoke);
        expect(error).toMatchObject({
          name: 'DesignStoreError',
          code: 'DESIGN_STORE_HOST_FAILED',
          operation,
          cause,
        });
        expect(error.cause).toBe(cause);
        expect(failing).toHaveBeenCalledOnce();

        if (operation === 'close') {
          const repeatedError = await captureStoreError(invoke);
          expect(repeatedError).toMatchObject({
            code: 'DESIGN_STORE_HOST_FAILED',
            operation: 'close',
            cause,
          });
          expect(failing).toHaveBeenCalledOnce();
        }
      }
    }
  });

  it('rejects invalid caller input before host work and gives closed state precedence over validation (AC4, AC5)', async () => {
    const valid = designInput();
    const invalidDesign = { ...valid, schemaVersion: 2 };
    const load = vi.fn(async () => undefined);
    const save = vi.fn(async () => undefined);
    const remove = vi.fn(async () => undefined);
    const store = createHostStore({ load, save, delete: remove });

    await expect(invokeLoad(store, [])).rejects.toBeInstanceOf(WorkflowDesignStorageIdentityError);
    await expect(invokeDelete(store, [''])).rejects.toBeInstanceOf(WorkflowDesignStorageIdentityError);
    await expect(invokeSave(store, valid.workflowPath, invalidDesign)).rejects.toBeInstanceOf(WorkflowDesignValidationError);
    await expect(invokeSave(store, ['other'], valid)).rejects.toMatchObject({
      code: 'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
    });
    expect(load).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();

    await store.close();
    for (const [operation, invoke] of [
      ['load', () => invokeLoad(store, [])],
      ['save', () => invokeSave(store, [], invalidDesign)],
      ['delete', () => invokeDelete(store, [])],
    ] as const) {
      const error = await captureStoreError(invoke);
      expect(error).toMatchObject({
        name: 'DesignStoreError',
        code: 'DESIGN_STORE_CLOSED',
        operation,
      });
    }
    expect(load).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('preserves malformed and path-mismatched host payloads without repairing, saving, or deleting them (AC4)', async () => {
    const path = ['root', 'child'] as const;
    const malformed = { ...designInput(path), schemaVersion: 2 };
    const mismatched = designInput(['other']);
    const fixtures: readonly Readonly<{ raw: unknown; code: string }>[] = [
      { raw: null, code: 'DESIGN_STORE_STORED_DESIGN_INVALID' },
      { raw: malformed, code: 'DESIGN_STORE_STORED_DESIGN_INVALID' },
      { raw: mismatched, code: 'DESIGN_STORE_STORED_PATH_MISMATCH' },
    ];

    for (const { raw, code } of fixtures) {
      const before = structuredClone(raw);
      const load = vi.fn(async (_key: string): Promise<unknown> => raw);
      const save = vi.fn(async () => undefined);
      const remove = vi.fn(async () => undefined);
      const store = createHostStore({ load, save, delete: remove });

      const error = await captureStoreError(() => store.load(path));
      expect(error).toMatchObject({ name: 'DesignStoreError', code, operation: 'load' });
      expect(error.cause).toBeDefined();
      expect(load).toHaveBeenCalledExactlyOnceWith(encodeWorkflowDesignStorageKey(path));
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(raw).toEqual(before);
      if (raw !== null && typeof raw === 'object') expect(Object.isFrozen(raw)).toBe(false);
    }
  });

  it('closes an optional host close at most once and remains deterministically closed while close settles (AC5)', async () => {
    const pendingClose = deferred<void>();
    const close = vi.fn(() => pendingClose.promise);
    const load = vi.fn(async () => undefined);
    const store = createHostStore({
      load,
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
      close,
    });

    const firstClose = store.close();
    const secondClose = store.close();
    expect(firstClose).toBe(secondClose);
    expect(close).toHaveBeenCalledOnce();
    const closedError = await captureStoreError(() => store.load([]));
    expect(closedError).toMatchObject({ code: 'DESIGN_STORE_CLOSED', operation: 'load' });
    expect(load).not.toHaveBeenCalled();

    pendingClose.resolve();
    await firstClose;
    await secondClose;
    const thirdClose = store.close();
    expect(thirdClose).toBe(firstClose);
    await thirdClose;
    expect(close).toHaveBeenCalledOnce();

    const withoutHostClose = createHostStore({
      load: vi.fn(async () => undefined),
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
    });
    const optionalFirst = withoutHostClose.close();
    expect(withoutHostClose.close()).toBe(optionalFirst);
    await expect(optionalFirst).resolves.toBeUndefined();

    let reenteredClose: Promise<void> | undefined;
    let reentrantStore: DesignStore;
    const synchronousClose = vi.fn((): void => {
      reenteredClose = reentrantStore.close();
    });
    reentrantStore = createHostStore({
      load: vi.fn(async () => undefined),
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
      close: synchronousClose,
    });
    const synchronousResult = reentrantStore.close();
    expect(reenteredClose).toBe(synchronousResult);
    expect(reentrantStore.close()).toBe(synchronousResult);
    await expect(synchronousResult).resolves.toBeUndefined();
    expect(synchronousClose).toHaveBeenCalledOnce();
  });

  it('lets in-flight work settle and validate from its original promise while wrappers remain isolated (AC3, AC5)', async () => {
    const path = ['root'] as const;
    const design = designInput(path);
    const pending = deferred<unknown>();
    const pendingInvalid = deferred<unknown>();
    const pendingFailure = deferred<unknown>();
    const inFlightCause = new Error('in-flight host load failed');
    const firstLoad = vi.fn(() => pending.promise);
    const secondLoad = vi.fn(async () => designInput(path));
    const validatingLoad = vi.fn(() => pendingInvalid.promise);
    const failingLoad = vi.fn(() => pendingFailure.promise);
    const first = createHostStore({
      load: firstLoad,
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
    });
    const second = createHostStore({
      load: secondLoad,
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
    });
    const validating = createHostStore({
      load: validatingLoad,
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
    });
    const failing = createHostStore({
      load: failingLoad,
      save: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
    });

    const inFlight = first.load(path);
    const inFlightInvalid = validating.load(path);
    const inFlightFailure = failing.load(path);
    await flushMicrotasks();
    await Promise.all([first.close(), validating.close(), failing.close()]);
    pending.resolve(design);
    pendingInvalid.resolve(designInput(['other']));
    pendingFailure.reject(inFlightCause);
    await expect(inFlight).resolves.toEqual(design);
    await expect(captureStoreError(() => inFlightInvalid)).resolves.toMatchObject({
      code: 'DESIGN_STORE_STORED_PATH_MISMATCH',
      operation: 'load',
    });
    await expect(captureStoreError(() => inFlightFailure)).resolves.toMatchObject({
      code: 'DESIGN_STORE_HOST_FAILED',
      operation: 'load',
      cause: inFlightCause,
    });
    await expect(second.load(path)).resolves.toEqual(design);
    expect(firstLoad).toHaveBeenCalledOnce();
    expect(validatingLoad).toHaveBeenCalledOnce();
    expect(failingLoad).toHaveBeenCalledOnce();
    expect(secondLoad).toHaveBeenCalledOnce();

    await expect(captureStoreError(() => first.load(path))).resolves.toMatchObject({
      code: 'DESIGN_STORE_CLOSED',
      operation: 'load',
    });
    await expect(second.save(path, design)).resolves.toBeUndefined();
  });

  it('imports and constructs without host runtime access or automatic facade persistence (AC1, AC6)', async () => {
    const guardedNames = [
      'indexedDB',
      'localStorage',
      'fetch',
      'document',
      'acquireVsCodeApi',
    ] as const;
    const descriptors = guardedNames.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
    const accesses: string[] = [];

    try {
      for (const [name, descriptor] of descriptors) {
        if (descriptor?.configurable === false) continue;
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get: () => {
            accesses.push(name);
            throw new Error(`Unexpected host/runtime access: ${name}`);
          },
        });
      }

      vi.resetModules();
      // Dynamic re-import is intentional: this scenario exercises public-entrypoint evaluation.
      const fresh = await import('../index.js');
      const freshApi = fresh as unknown as HostStorePublicApi;
      expect(freshApi.createHostDesignStore).toBeTypeOf('function');

      const load = vi.fn(async () => undefined);
      const save = vi.fn(async () => undefined);
      const remove = vi.fn(async () => undefined);
      freshApi.createHostDesignStore?.({ load, save, delete: remove });

      const initial = designInput(['root']);
      const facade = facadeFor(initial);
      expect(facade.getCurrentDesign()).toEqual(initial);
      expect(facade.applyDesign(initial).design).toEqual(initial);
      expect(facade.resetDesign()).toEqual(initial);
      facade.dispose();

      expect(load).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(accesses).toEqual([]);
    } finally {
      for (const [name, descriptor] of descriptors) {
        if (descriptor?.configurable === false) continue;
        if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
        else Object.defineProperty(globalThis, name, descriptor);
      }
    }
  });
});
