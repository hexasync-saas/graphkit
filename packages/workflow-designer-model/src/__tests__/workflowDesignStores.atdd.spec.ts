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
  type DesignStoreErrorCode,
  type DesignStoreOperation,
  type IndexedDbDesignStoreOptions,
  type WorkflowDesign,
} from '../index.js';

type TransactionMode = 'readonly' | 'readwrite';
type EventHandler = ((event: unknown) => void) | null;


interface RequestLike {
  result?: unknown;
  error?: unknown;
  onsuccess: EventHandler;
  onerror: EventHandler;
}

interface ObjectStoreLike {
  get(key: string): RequestLike;
  put(value: unknown, key?: string): RequestLike;
  delete(key: string): RequestLike;
}

interface TransactionLike {
  error?: unknown;
  oncomplete: EventHandler;
  onerror: EventHandler;
  onabort: EventHandler;
  objectStore(name: string): ObjectStoreLike;
  abort(): void;
}

interface DatabaseLike {
  readonly objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string): unknown;
  transaction(name: string, mode: TransactionMode): TransactionLike;
  close(): void;
}

interface OpenRequestLike extends RequestLike {
  result?: DatabaseLike;
  onupgradeneeded: EventHandler;
  onblocked: EventHandler;
}

interface FakeIndexedDbFactory {
  open(name: string, version?: number): OpenRequestLike;
}


type DesignStoreErrorConstructor = new (...args: never[]) => DesignStoreError;
type CreateMemoryDesignStore = () => DesignStore;
type CreateIndexedDbDesignStore = (options?: IndexedDbDesignStoreOptions) => DesignStore;

type StorePublicApi = Readonly<{
  WORKFLOW_DESIGN_INDEXED_DB_NAME?: unknown;
  WORKFLOW_DESIGN_INDEXED_DB_VERSION?: unknown;
  WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME?: unknown;
  DesignStoreError?: DesignStoreErrorConstructor;
  createMemoryDesignStore?: CreateMemoryDesignStore;
  createIndexedDbDesignStore?: CreateIndexedDbDesignStore;
}>;

const api = publicApi as unknown as StorePublicApi;
const EXPECTED_DATABASE_NAME = 'hexasync-workflow-designer' as const;
const EXPECTED_DATABASE_VERSION = 1 as const;
const EXPECTED_OBJECT_STORE_NAME = 'workflow-designs' as const;

const requirePublicFunction = <T,>(
  name: 'createMemoryDesignStore' | 'createIndexedDbDesignStore',
): T => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as unknown as T;
};

const requireErrorConstructor = (): DesignStoreErrorConstructor => {
  const candidate = api.DesignStoreError;
  expect(candidate, 'public DesignStoreError contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public DesignStoreError');
  return candidate;
};

const createMemoryStore = (): DesignStore =>
  requirePublicFunction<CreateMemoryDesignStore>('createMemoryDesignStore')();

const createIndexedDbStore = (indexedDB?: FakeIndexedDbFactory): DesignStore =>
  requirePublicFunction<CreateIndexedDbDesignStore>('createIndexedDbDesignStore')(
    indexedDB === undefined ? undefined : { indexedDB },
  );

const invokeLoad = (store: DesignStore, workflowPath: unknown): Promise<WorkflowDesign | undefined> =>
  (store.load as (value: unknown) => Promise<WorkflowDesign | undefined>)(workflowPath);

const invokeSave = (
  store: DesignStore,
  workflowPath: unknown,
  design: unknown,
): Promise<void> => (store.save as (path: unknown, value: unknown) => Promise<void>)(workflowPath, design);

const invokeDelete = (store: DesignStore, workflowPath: unknown): Promise<void> =>
  (store.delete as (value: unknown) => Promise<void>)(workflowPath);

const captureStoreError = async (operation: Promise<unknown>): Promise<DesignStoreError> => {
  let caught: unknown;
  try {
    await operation;
  } catch (error) {
    caught = error;
  }
  const ErrorConstructor = requireErrorConstructor();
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
    edges: {},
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

const flushMicrotasks = async (): Promise<void> => {
  for (let count = 0; count < 8; count += 1) await Promise.resolve();
};

type FakeFailure = 'open' | 'transaction' | 'request' | 'commit';
type StagedChange =
  | { readonly kind: 'put'; readonly key: string; readonly value: unknown }
  | { readonly kind: 'delete'; readonly key: string };

type FakeTransactionMetric = Readonly<{
  readonly storeName: string;
  readonly mode: TransactionMode;
  readonly requests: { readonly operation: 'get' | 'put' | 'delete'; readonly key: string }[];
}>;

interface FakeIndexedDb {
  readonly factory: FakeIndexedDbFactory;
  readonly metrics: {
    readonly openCalls: { readonly name: string; readonly version: number | undefined }[];
    readonly createdStores: string[];
    readonly transactions: FakeTransactionMetric[];
    readonly committedTransactions: number[];
    closeCalls: number;
  };
  readonly failureCause: Error | undefined;
  commitNext(): void;
  seed(databaseName: string, key: string, value: unknown): void;
  readRaw(databaseName: string, key: string): unknown;
}

/** Deterministic, dependency-free IndexedDB contract double with staged atomic writes and FIFO transactions. */
const fakeIndexedDb = (options: Readonly<{
  failure?: FakeFailure;
  manualReadwriteCommits?: boolean;
}> = {}): FakeIndexedDb => {
  type DatabaseState = {
    readonly rows: Map<string, unknown>;
    readonly stores: Set<string>;
    readonly queue: TransactionState[];
  };
  type TransactionState = {
    readonly index: number;
    readonly database: DatabaseState;
    readonly storeName: string;
    readonly mode: TransactionMode;
    readonly metric: FakeTransactionMetric;
    readonly transaction: TransactionLike;
    readonly changes: StagedChange[];
    request?: RequestLike;
    operation?: () => unknown;
    active: boolean;
    settled: boolean;
  };

  const databases = new Map<string, DatabaseState>();
  const manualTransactions: TransactionState[] = [];
  const metrics: FakeIndexedDb['metrics'] = {
    openCalls: [],
    createdStores: [],
    transactions: [],
    committedTransactions: [],
    closeCalls: 0,
  };
  const failureCause = options.failure === undefined
    ? undefined
    : Object.assign(new Error(`injected IndexedDB ${options.failure} failure`), {
        name: options.failure === 'commit' ? 'QuotaExceededError' : 'UnknownError',
      });

  const databaseState = (name: string): DatabaseState => {
    let state = databases.get(name);
    if (state === undefined) {
      state = { rows: new Map(), stores: new Set(), queue: [] };
      databases.set(name, state);
    }
    return state;
  };

  const finish = (state: TransactionState, committed: boolean): void => {
    if (state.settled) return;
    state.settled = true;
    if (committed) {
      for (const change of state.changes) {
        if (change.kind === 'put') state.database.rows.set(change.key, structuredClone(change.value));
        else state.database.rows.delete(change.key);
      }
      metrics.committedTransactions.push(state.index);
      state.transaction.oncomplete?.({ target: state.transaction });
    } else {
      state.transaction.onabort?.({ target: state.transaction });
    }
    const head = state.database.queue.shift();
    if (head !== state) throw new Error('Fake IndexedDB transaction queue lost FIFO order');
    queueMicrotask(() => startNext(state.database));
  };

  const commit = (state: TransactionState): void => {
    if (options.failure === 'commit' && state.mode === 'readwrite') {
      state.transaction.error = failureCause;
      finish(state, false);
      return;
    }
    finish(state, true);
  };

  const startNext = (database: DatabaseState): void => {
    const state = database.queue[0];
    if (state === undefined || state.active || state.settled) return;
    state.active = true;
    queueMicrotask(() => {
      const request = state.request;
      if (request === undefined || state.operation === undefined) {
        state.transaction.error = new Error('IndexedDB transaction performed no request');
        finish(state, false);
        return;
      }
      if (options.failure === 'request') {
        request.error = failureCause;
        state.transaction.error = failureCause;
        request.onerror?.({ target: request });
        state.transaction.onerror?.({ target: state.transaction });
        finish(state, false);
        return;
      }
      request.result = state.operation();
      request.onsuccess?.({ target: request });
      if (options.manualReadwriteCommits === true && state.mode === 'readwrite') {
        manualTransactions.push(state);
      } else {
        queueMicrotask(() => commit(state));
      }
    });
  };

  const requestFor = (
    state: TransactionState,
    operationName: 'get' | 'put' | 'delete',
    key: string,
    operation: () => unknown,
  ): RequestLike => {
    if (state.request !== undefined) throw new Error('Fake supports one request per transaction');
    const request: RequestLike = { result: undefined, error: null, onsuccess: null, onerror: null };
    state.metric.requests.push({ operation: operationName, key });
    state.request = request;
    state.operation = operation;
    startNext(state.database);
    return request;
  };

  const createTransaction = (
    database: DatabaseState,
    storeName: string,
    mode: TransactionMode,
  ): TransactionLike => {
    if (options.failure === 'transaction') throw failureCause;
    if (!database.stores.has(storeName)) throw new Error(`Unknown object store: ${storeName}`);
    const index = metrics.transactions.length;
    const metric: FakeTransactionMetric = { storeName, mode, requests: [] };
    const transaction: TransactionLike = {
      error: null,
      oncomplete: null,
      onerror: null,
      onabort: null,
      objectStore(requestedName: string): ObjectStoreLike {
        if (requestedName !== storeName) throw new Error(`Unexpected object store: ${requestedName}`);
        return {
          get(key: string) {
            return requestFor(state, 'get', key, () => {
              const value = database.rows.get(key);
              return value === undefined ? undefined : structuredClone(value);
            });
          },
          put(value: unknown, key?: string) {
            let resolvedKey = key;
            if (resolvedKey === undefined) {
              if (value === null || typeof value !== 'object' || !('key' in value)) {
                throw new Error('Fake IndexedDB put requires an explicit key or keyed value');
              }
              resolvedKey = String(value.key);
            }
            return requestFor(state, 'put', resolvedKey, () => {
              state.changes.push({ kind: 'put', key: resolvedKey, value: structuredClone(value) });
              return resolvedKey;
            });
          },
          delete(key: string) {
            return requestFor(state, 'delete', key, () => {
              state.changes.push({ kind: 'delete', key });
              return undefined;
            });
          },
        };
      },
      abort() {
        transaction.error ??= new Error('IndexedDB transaction aborted');
        finish(state, false);
      },
    };
    const state: TransactionState = {
      index,
      database,
      storeName,
      mode,
      metric,
      transaction,
      changes: [],
      active: false,
      settled: false,
    };
    metrics.transactions.push(metric);
    database.queue.push(state);
    return transaction;
  };

  const factory: FakeIndexedDbFactory = {
    open(name: string, version?: number): OpenRequestLike {
      metrics.openCalls.push({ name, version });
      const request: OpenRequestLike = {
        result: undefined,
        error: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        if (options.failure === 'open') {
          request.error = failureCause;
          request.onerror?.({ target: request });
          return;
        }
        const isNew = !databases.has(name);
        const state = databaseState(name);
        const database: DatabaseLike = {
          objectStoreNames: { contains: storeName => state.stores.has(storeName) },
          createObjectStore(storeName: string) {
            if (state.stores.has(storeName)) throw new Error(`Object store already exists: ${storeName}`);
            state.stores.add(storeName);
            metrics.createdStores.push(storeName);
            return {};
          },
          transaction: (storeName, mode) => createTransaction(state, storeName, mode),
          close: () => { metrics.closeCalls += 1; },
        };
        request.result = database;
        if (isNew) request.onupgradeneeded?.({ target: request });
        request.onsuccess?.({ target: request });
      });
      return request;
    },
  };

  return {
    factory,
    metrics,
    failureCause,
    commitNext() {
      const state = manualTransactions.shift();
      if (state === undefined) throw new Error('No readwrite transaction is awaiting commit');
      commit(state);
    },
    seed(databaseName: string, key: string, value: unknown) {
      const state = databaseState(databaseName);
      state.stores.add(EXPECTED_OBJECT_STORE_NAME);
      state.rows.set(key, structuredClone(value));
    },
    readRaw(databaseName: string, key: string) {
      const value = databaseState(databaseName).rows.get(key);
      return value === undefined ? undefined : structuredClone(value);
    },
  };
};

const facadeFor = (initialDesign: WorkflowDesign) => createWorkflowDesignerFacade({
  initialDesign,
  topology: {
    nodes: Object.values(initialDesign.nodes).map(({ workflowPath, nodeId }) => ({ workflowPath, nodeId })),
    edges: [],
    workflows: [],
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

/**
 * A factory whose first `open` fails and whose later opens succeed — a transient cold-start hiccup, or
 * another tab still holding the previous version. Both halves are the proven fake above.
 */
const transientlyFailingIndexedDb = () => {
  const failing = fakeIndexedDb({ failure: 'open' });
  const working = fakeIndexedDb();
  let opens = 0;
  const factory = {
    open(name: string, version?: number) {
      opens += 1;
      return (opens === 1 ? failing.factory : working.factory).open(name, version);
    },
  } as unknown as FakeIndexedDbFactory;
  return { factory, opens: () => opens, working };
};

/**
 * A factory whose `put` request reports an error and whose transaction then COMPLETES anyway, without
 * aborting. A browser's own IndexedDB aborts on an unprevented request error; a host supplying its own
 * factory through the public `IndexedDbDesignStoreOptions.indexedDB` seam need not.
 */
const requestFailsButTransactionCommitsIndexedDb = () => {
  const inner = fakeIndexedDb();
  const factory = {
    open(name: string, version?: number) {
      const request = inner.factory.open(name, version);
      const originalSuccess = request.onsuccess;
      Object.defineProperty(request, 'onsuccess', {
        configurable: true,
        get: () => originalSuccess,
        set(handler: EventHandler) {
          Object.defineProperty(request, 'onsuccess', {
            configurable: true,
            writable: true,
            value: (event: unknown) => {
              const database = request.result as DatabaseLike | undefined;
              if (database !== undefined) {
                const openTransaction = database.transaction.bind(database);
                (database as { transaction: DatabaseLike['transaction'] }).transaction = (
                  storeName,
                  mode,
                ) => {
                  const transaction = openTransaction(storeName, mode);
                  const openStore = transaction.objectStore.bind(transaction);
                  transaction.objectStore = (requestedName: string) => {
                    const store = openStore(requestedName);
                    return {
                      ...store,
                      put(value: unknown, key?: string) {
                        const issued = store.put(value, key);
                        queueMicrotask(() => {
                          issued.error = new Error('quota exceeded');
                          issued.onerror?.({ target: issued });
                          transaction.oncomplete?.({ target: transaction });
                        });
                        return issued;
                      },
                    };
                  };
                  return transaction;
                };
              }
              handler?.(event);
            },
          });
        },
      });
      return request;
    },
  } as unknown as FakeIndexedDbFactory;
  return { factory };
};

describe('Story 5.4 — optional memory and IndexedDB WorkflowDesign stores', () => {
  /**
   * REGRESSION — `pendingOpen` is a de-duplicator, not a verdict.
   *
   * `openDatabase` short-circuits on `pendingOpen !== undefined` and nothing cleared it on the reject
   * paths, so ONE failed open bricked design persistence for the whole lifetime of the store: every
   * later load, save and delete replayed the same rejected promise and `factory.open` was never called
   * again. `onblocked` — another tab still holding the old version — is the textbook TRANSIENT IndexedDB
   * failure, and it was permanent here. It also quietly falsified the lazy-ambient-lookup comment in
   * `openDatabase`, because a first miss on `globalThis.indexedDB` was cached away too.
   */
  it('retries factory.open after a transient open failure instead of caching the rejection', async () => {
    const fake = transientlyFailingIndexedDb();
    const store = createIndexedDbStore(fake.factory);

    await expect(store.load(['root', 'child'])).rejects.toMatchObject({
      code: 'DESIGN_STORE_OPEN_FAILED',
    });
    expect(fake.opens()).toBe(1);

    await expect(store.load(['root', 'child'])).resolves.toBeUndefined();
    expect(fake.opens()).toBe(2);

    const design = designInput();
    await store.save(['root', 'child'], design);
    await expect(store.load(['root', 'child'])).resolves.toEqual(design);
    await store.close();
  });

  it('keeps the ambient IndexedDB lookup lazy after an unavailable operation', async () => {
    const ambient = globalThis as unknown as { indexedDB?: unknown };
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    try {
      delete ambient.indexedDB;
      const store = createIndexedDbStore();
      await expect(store.load(['root', 'child'])).rejects.toMatchObject({
        code: 'DESIGN_STORE_INDEXEDDB_UNAVAILABLE',
      });

      const fake = fakeIndexedDb();
      ambient.indexedDB = fake.factory;
      await expect(store.load(['root', 'child'])).resolves.toBeUndefined();
      expect(fake.metrics.openCalls).toHaveLength(1);
      await store.close();
    } finally {
      delete ambient.indexedDB;
      if (descriptor !== undefined) Object.defineProperty(globalThis, 'indexedDB', descriptor);
    }
  });

  /**
   * REGRESSION — FAIL CLOSED. `request.onerror` recorded `requestCause` and only `onabort` ever read it,
   * so a transaction completing after a request error RESOLVED: `save()` answered success for a `put`
   * that never landed, and `load()` answered `undefined` — "no stored design" — so the caller rebuilt a
   * blank design and overwrote the real one on its next save. Evidence recorded and never asserted.
   */
  it('rejects a save whose request failed even when the transaction then completes', async () => {
    const fake = requestFailsButTransactionCommitsIndexedDb();
    const store = createIndexedDbStore(fake.factory);

    await expect(store.save(['root', 'child'], designInput())).rejects.toMatchObject({
      code: 'DESIGN_STORE_REQUEST_FAILED',
      operation: 'save',
    });
    // Whether the underlying write landed is the host's business; what matters is that the store does
    // not answer success for a request it was told failed.
    await store.close();
  });

  it('exports the common port factories, structured error, and fixed IndexedDB constants (AC1, AC3, AC4)', () => {
    const memory = createMemoryStore();
    const indexed = createIndexedDbStore(fakeIndexedDb().factory);
    const ErrorConstructor = requireErrorConstructor();

    expect(api.WORKFLOW_DESIGN_INDEXED_DB_NAME).toBe(EXPECTED_DATABASE_NAME);
    expect(api.WORKFLOW_DESIGN_INDEXED_DB_VERSION).toBe(EXPECTED_DATABASE_VERSION);
    expect(api.WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME).toBe(EXPECTED_OBJECT_STORE_NAME);
    expect(Object.getPrototypeOf(ErrorConstructor.prototype)).toBe(Error.prototype);
    expect([...Reflect.ownKeys(memory)].sort()).toEqual(['close', 'delete', 'load', 'save']);
    expect([...Reflect.ownKeys(indexed)].sort()).toEqual(['close', 'delete', 'load', 'save']);
    expectTypeOf<DesignStore['load']>().returns.toEqualTypeOf<Promise<WorkflowDesign | undefined>>();
    expectTypeOf<DesignStore['save']>().returns.toEqualTypeOf<Promise<void>>();
    expectTypeOf<DesignStore['delete']>().returns.toEqualTypeOf<Promise<void>>();
    expectTypeOf<DesignStore['close']>().returns.toEqualTypeOf<Promise<void>>();
    expectTypeOf<DesignStoreError['operation']>().toEqualTypeOf<DesignStoreOperation>();
    expectTypeOf<DesignStoreError['code']>().toEqualTypeOf<DesignStoreErrorCode>();
  });

  it('isolates memory instances, snapshots at save call time, and returns detached frozen loads (AC1, AC2)', async () => {
    const firstStore = createMemoryStore();
    const secondStore = createMemoryStore();
    const input = designInput();
    const expected = structuredClone(input);

    const pendingSave = firstStore.save(['root', 'child'], input);
    setNodeX(input, 999);
    await pendingSave;

    const firstLoad = await firstStore.load(['root', 'child']);
    const secondLoad = await firstStore.load(['root', 'child']);
    expect(firstLoad).toEqual(expected);
    expect(secondLoad).toEqual(expected);
    expect(firstLoad).not.toBe(input);
    expect(secondLoad).not.toBe(firstLoad);
    assertDeepFrozen(firstLoad);
    assertDeepFrozen(secondLoad);
    await expect(secondStore.load(['root', 'child'])).resolves.toBeUndefined();
  });

  it('overwrites and deletes only the exact memory key, with idempotent delete and missing loads (AC2)', async () => {
    const store = createMemoryStore();
    const root = designInput(['root']);
    const child = designInput(['root', 'child']);
    const replacement = designInput(['root']);
    setNodeX(replacement, 120);

    await store.save(['root'], root);
    await store.save(['root', 'child'], child);
    await store.save(['root'], replacement);
    expect(await store.load(['root'])).toEqual(replacement);
    expect(await store.load(['root', 'child'])).toEqual(child);

    await store.delete(['root']);
    await store.delete(['root']);
    await expect(store.load(['root'])).resolves.toBeUndefined();
    await expect(store.load(['root', 'child'])).resolves.toEqual(child);
    await expect(store.load(['ROOT', 'child'])).resolves.toBeUndefined();
  });

  it('closes a memory adapter idempotently and rejects every later operation deterministically (AC5)', async () => {
    const store = createMemoryStore();
    const design = designInput();
    await store.save(design.workflowPath, design);

    const firstClose = store.close();
    expect(firstClose).toBeInstanceOf(Promise);
    expect(store.close()).toBe(firstClose);
    await firstClose;
    for (const [operation, promise] of [
      ['load', store.load(design.workflowPath)],
      ['save', store.save(design.workflowPath, design)],
      ['delete', store.delete(design.workflowPath)],
    ] as const) {
      const error = await captureStoreError(promise);
      expect(error).toMatchObject({
        name: 'DesignStoreError',
        code: 'DESIGN_STORE_CLOSED',
        operation,
        cause: expect.any(Error),
      });
    }
  });

  it('opens lazily once, creates exactly the named store on upgrade, and uses exact canonical keys (AC3, AC6)', async () => {
    const fake = fakeIndexedDb();
    const store = createIndexedDbStore(fake.factory);
    const path = ['root', 'child:key'] as const;
    const design = designInput(path);

    expect(fake.metrics.openCalls).toEqual([]);
    expect(fake.metrics.createdStores).toEqual([]);
    await store.save(path, design);
    await store.load(path);
    await store.delete(path);

    expect(fake.metrics.openCalls).toEqual([{
      name: EXPECTED_DATABASE_NAME,
      version: EXPECTED_DATABASE_VERSION,
    }]);
    expect(fake.metrics.createdStores).toEqual([EXPECTED_OBJECT_STORE_NAME]);
    expect(fake.metrics.transactions.map(transaction => transaction.storeName)).toEqual([
      EXPECTED_OBJECT_STORE_NAME,
      EXPECTED_OBJECT_STORE_NAME,
      EXPECTED_OBJECT_STORE_NAME,
    ]);
    expect(fake.metrics.transactions.map(transaction => transaction.requests[0]?.key)).toEqual([
      encodeWorkflowDesignStorageKey(path),
      encodeWorkflowDesignStorageKey(path),
      encodeWorkflowDesignStorageKey(path),
    ]);
  });

  it('performs missing load, save, load, and idempotent delete in atomic transaction modes and closes only itself (AC3, AC5)', async () => {
    const fake = fakeIndexedDb();
    const first = createIndexedDbStore(fake.factory);
    const second = createIndexedDbStore(fake.factory);
    const design = designInput();

    await expect(first.load(design.workflowPath)).resolves.toBeUndefined();
    await first.save(design.workflowPath, design);
    const loaded = await first.load(design.workflowPath);
    expect(loaded).toEqual(design);
    expect(loaded).not.toBe(design);
    assertDeepFrozen(loaded);
    await first.delete(design.workflowPath);
    await first.delete(design.workflowPath);
    await expect(first.load(design.workflowPath)).resolves.toBeUndefined();
    expect(fake.metrics.transactions.map(transaction => transaction.mode)).toEqual([
      'readonly', 'readwrite', 'readonly', 'readwrite', 'readwrite', 'readonly',
    ]);

    await expect(second.load(design.workflowPath)).resolves.toBeUndefined();
    const firstClose = first.close();
    expect(firstClose).toBeInstanceOf(Promise);
    expect(first.close()).toBe(firstClose);
    await firstClose;
    expect(fake.metrics.closeCalls).toBe(1);
    await expect(captureStoreError(first.load(design.workflowPath))).resolves.toMatchObject({ operation: 'load' });
    await second.save(design.workflowPath, design);
    await expect(second.load(design.workflowPath)).resolves.toEqual(design);

    const racing = createIndexedDbStore(fake.factory);
    const racingLoad = racing.load(design.workflowPath);
    await racing.close();
    await expect(captureStoreError(racingLoad)).resolves.toMatchObject({
      code: 'DESIGN_STORE_CLOSED',
      operation: 'load',
    });
    expect(fake.metrics.closeCalls).toBe(2);
  });

  it('does not resolve a write on request success and publishes it only after transaction completion (AC3, AC5)', async () => {
    const fake = fakeIndexedDb({ manualReadwriteCommits: true });
    const store = createIndexedDbStore(fake.factory);
    const design = designInput();
    let settled = false;
    const save = store.save(design.workflowPath, design).finally(() => { settled = true; });

    await flushMicrotasks();
    expect(settled).toBe(false);
    expect(fake.readRaw(EXPECTED_DATABASE_NAME, encodeWorkflowDesignStorageKey(design.workflowPath))).toBeUndefined();

    fake.commitNext();
    await expect(save).resolves.toBeUndefined();
    expect(fake.readRaw(EXPECTED_DATABASE_NAME, encodeWorkflowDesignStorageKey(design.workflowPath))).toEqual(design);
  });

  it('serializes concurrent writes by committed transaction order without torn or merged snapshots (AC5)', async () => {
    const fake = fakeIndexedDb({ manualReadwriteCommits: true });
    const store = createIndexedDbStore(fake.factory);
    const first = designInput();
    const second = designInput();
    setNodeX(first, 100);
    setNodeX(second, 200);
    let firstSettled = false;
    let secondSettled = false;

    const firstSave = store.save(first.workflowPath, first).finally(() => { firstSettled = true; });
    const secondSave = store.save(second.workflowPath, second).finally(() => { secondSettled = true; });
    await flushMicrotasks();
    expect({ firstSettled, secondSettled }).toEqual({ firstSettled: false, secondSettled: false });

    fake.commitNext();
    await firstSave;
    await flushMicrotasks();
    expect({ firstSettled, secondSettled }).toEqual({ firstSettled: true, secondSettled: false });
    fake.commitNext();
    await secondSave;

    expect(fake.metrics.committedTransactions).toEqual([0, 1]);
    await expect(store.load(first.workflowPath)).resolves.toEqual(second);
  });

  it('rejects malformed, unsupported-version, and path-mismatched stored rows while preserving each raw record (AC4)', async () => {
    const fake = fakeIndexedDb();
    const requestedPath = ['root', 'child'] as const;
    const key = encodeWorkflowDesignStorageKey(requestedPath);
    const malformedRecords: readonly Readonly<{
      record: unknown;
      code: DesignStoreErrorCode;
    }>[] = [
      { record: null, code: 'DESIGN_STORE_STORED_DESIGN_INVALID' },
      {
        record: { ...designInput(requestedPath), schemaVersion: 2 },
        code: 'DESIGN_STORE_STORED_DESIGN_INVALID',
      },
      { record: designInput(['other']), code: 'DESIGN_STORE_STORED_PATH_MISMATCH' },
    ];
    for (const { record, code } of malformedRecords) {
      fake.seed(EXPECTED_DATABASE_NAME, key, record);
      const store = createIndexedDbStore(fake.factory);
      const error = await captureStoreError(store.load(requestedPath));
      expect(error).toMatchObject({
        name: 'DesignStoreError',
        code,
        operation: 'load',
      });
      expect(error.cause).toBeDefined();
      expect(fake.readRaw(EXPECTED_DATABASE_NAME, key)).toEqual(record);
      await store.close();
    }
  });

  it('surfaces open, transaction, request/quota, and unavailable IndexedDB failures without success or memory fallback (AC4, AC6)', async () => {
    const design = designInput();
    const failures: readonly (readonly [FakeFailure, DesignStoreErrorCode])[] = [
      ['open', 'DESIGN_STORE_OPEN_FAILED'],
      ['transaction', 'DESIGN_STORE_TRANSACTION_FAILED'],
      ['request', 'DESIGN_STORE_REQUEST_FAILED'],
      ['commit', 'DESIGN_STORE_TRANSACTION_FAILED'],
    ];
    for (const [failure, code] of failures) {
      const fake = fakeIndexedDb({ failure });
      const store = createIndexedDbStore(fake.factory);
      const error = await captureStoreError(store.save(design.workflowPath, design));
      expect(error).toMatchObject({
        name: 'DesignStoreError',
        code,
        operation: 'save',
        cause: fake.failureCause,
      });
      expect(fake.readRaw(EXPECTED_DATABASE_NAME, encodeWorkflowDesignStorageKey(design.workflowPath))).toBeUndefined();
    }

    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    let ambientReads = 0;
    try {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        get: () => { ambientReads += 1; return undefined; },
      });
      const unavailable = createIndexedDbStore();
      expect(ambientReads).toBe(0);
      const error = await captureStoreError(unavailable.load(design.workflowPath));
      expect(error).toMatchObject({
        code: 'DESIGN_STORE_INDEXEDDB_UNAVAILABLE',
        operation: 'load',
        cause: expect.any(Error),
      });
      expect(ambientReads).toBe(1);
    } finally {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, 'indexedDB');
      else Object.defineProperty(globalThis, 'indexedDB', descriptor);
    }
  });

  it('validates paths and complete designs before opening or mutating either adapter (AC1, AC2, AC4)', async () => {
    const valid = designInput();
    const invalidDesign = { ...valid, schemaVersion: 2 };
    const memory = createMemoryStore();
    await memory.save(valid.workflowPath, valid);

    await expect(invokeLoad(memory, [])).rejects.toBeInstanceOf(WorkflowDesignStorageIdentityError);
    await expect(invokeDelete(memory, [''])).rejects.toBeInstanceOf(WorkflowDesignStorageIdentityError);
    await expect(invokeSave(memory, valid.workflowPath, invalidDesign)).rejects.toBeInstanceOf(WorkflowDesignValidationError);
    await expect(memory.load(valid.workflowPath)).resolves.toEqual(valid);

    const fake = fakeIndexedDb();
    const indexed = createIndexedDbStore(fake.factory);
    await expect(invokeLoad(indexed, [])).rejects.toBeInstanceOf(WorkflowDesignStorageIdentityError);
    await expect(invokeDelete(indexed, [''])).rejects.toBeInstanceOf(WorkflowDesignStorageIdentityError);
    await expect(invokeSave(indexed, valid.workflowPath, invalidDesign)).rejects.toBeInstanceOf(WorkflowDesignValidationError);
    expect(fake.metrics.openCalls).toEqual([]);
    expect(fake.metrics.transactions).toEqual([]);
  });

  it('imports and constructs without browser I/O, and facade operations never persist automatically (AC6)', async () => {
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
            throw new Error(`Unexpected construction/import side effect: ${name}`);
          },
        });
      }

      vi.resetModules();
      // This dynamic import intentionally re-evaluates the known public entrypoint under side-effect traps.
      const fresh = await import('../index.js');
      const freshApi = fresh as unknown as StorePublicApi;
      expect(freshApi.createMemoryDesignStore).toBeTypeOf('function');
      expect(freshApi.createIndexedDbDesignStore).toBeTypeOf('function');
      freshApi.createMemoryDesignStore?.();
      freshApi.createIndexedDbDesignStore?.();

      const initial = designInput(['root']);
      const facade = facadeFor(initial);
      expect(facade.getCurrentDesign()).toEqual(initial);
      expect(facade.applyDesign(initial).design).toEqual(initial);
      expect(facade.resetDesign()).toEqual(initial);
      facade.dispose();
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
