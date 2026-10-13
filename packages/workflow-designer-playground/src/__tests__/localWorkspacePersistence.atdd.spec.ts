import { describe, expect, test, vi, type Mock } from 'vitest';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type EventHandler = ((event: Readonly<{ target: unknown }>) => void) | null;

type RequestLike = MutableRow & {
  result?: unknown;
  error?: unknown;
  onsuccess: EventHandler;
  onerror: EventHandler;
};

type OpenRequestLike = RequestLike & {
  onupgradeneeded: EventHandler;
  onblocked: EventHandler;
  transaction?: Readonly<{ abort(): void }>;
};

type TransactionLike = MutableRow & {
  error?: unknown;
  oncomplete: EventHandler;
  onerror: EventHandler;
  onabort: EventHandler;
  objectStore(name: string): ObjectStoreLike;
  abort(): void;
};

type ObjectStoreLike = Readonly<{
  get(key: string): RequestLike;
  put(value: unknown, key?: string): RequestLike;
  delete(key: string): RequestLike;
}>;

type DatabaseLike = Readonly<{
  objectStoreNames: Readonly<{ contains(name: string): boolean }>;
  createObjectStore(name: string): unknown;
  transaction(name: string, mode: 'readonly' | 'readwrite'): TransactionLike;
  close(): void;
}>;

type LocalWorkspaceState = Readonly<{
  active: Readonly<{
    profile: Row;
    workflow: Row;
    design: Row;
  }>;
  profileDrafts: readonly Readonly<{ id: string; profile: Row }>[];
  recentImports: readonly Readonly<{ id: string; kind: 'profile' | 'sample'; value: Row }>[];
  sampleWorkflows: readonly Readonly<{ id: string; workflow: Row; design: Row }>[];
  filesystemHandles: readonly Readonly<{ id: string; handle: Row }>[];
}>;

type StorageDiagnostic = Readonly<{
  code: string;
  severity: 'info' | 'warning' | 'error';
  sourcePath: readonly string[];
  safeDetails: Row;
}>;

type LoadResult = Readonly<{
  ok: true;
  revision: number | null;
  state: LocalWorkspaceState;
  diagnostics: readonly StorageDiagnostic[];
}>;

type SaveResult =
  | Readonly<{ ok: true; revision: number }>
  | Readonly<{ ok: false; revision: number | null; diagnostics: readonly StorageDiagnostic[] }>;

type ProfileWorkspaceStore = Readonly<{
  load(input: Readonly<{ workspaceId: string; fallback: LocalWorkspaceState }>): Promise<LoadResult>;
  save(input: Readonly<{
    workspaceId: string;
    expectedRevision: number | null;
    state: LocalWorkspaceState;
  }>): Promise<SaveResult>;
  close(): Promise<void>;
}>;

type CreateIndexedDbStore = (options?: Readonly<{ indexedDB: Row }>) => ProfileWorkspaceStore;

type PersistenceView = Readonly<{
  durableRevision: number | null;
  state: LocalWorkspaceState;
  dirty: boolean;
  diagnostics: readonly StorageDiagnostic[];
}>;

type PersistenceSession = Readonly<{
  getView(): PersistenceView;
  setProfileDraft(id: string, profile: Row): Promise<PersistenceView>;
  rememberImport(id: string, kind: 'profile' | 'sample', value: Row): Promise<PersistenceView>;
  saveSampleWorkflow(id: string, workflow: Row, design: Row): Promise<PersistenceView>;
  rememberFilesystemHandle(id: string, handle: Row): Promise<PersistenceView>;
  flush(): Promise<PersistenceView>;
  dispose(): Promise<void>;
}>;

type CreatePersistenceSession = (options: Readonly<{
  workspaceId: string;
  store: ProfileWorkspaceStore;
  historySession: Row;
  fallback: LocalWorkspaceState;
}>) => Promise<PersistenceSession>;

type StorageConstants = Readonly<{
  schemaVersion: number;
  databaseName: string;
  databaseVersion: number;
  objectStoreName: string;
}>;

const api = playground as unknown as Row;

const requireFunction = <T,>(name: string): T => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  return candidate as T;
};

const requireConstants = (): StorageConstants => {
  const constants = {
    schemaVersion: api.PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
    databaseName: api.PLAYGROUND_LOCAL_INDEXED_DB_NAME,
    databaseVersion: api.PLAYGROUND_LOCAL_INDEXED_DB_VERSION,
    objectStoreName: api.PLAYGROUND_LOCAL_INDEXED_DB_OBJECT_STORE_NAME,
  };
  expect(constants).toEqual({
    schemaVersion: 1,
    databaseName: 'workflow-designer-playground',
    databaseVersion: 1,
    objectStoreName: 'profile-workspaces',
  });
  return constants as StorageConstants;
};

const profile = (id: string): Row => Object.freeze({
  schemaVersion: 1,
  metadata: Object.freeze({ id, name: id }),
  activeThemeId: 'light',
  themes: Object.freeze({}),
  tokens: Object.freeze({}),
  shapes: Object.freeze({}),
  nodeRules: Object.freeze([]),
  connectivityRules: Object.freeze([]),
  canvas: Object.freeze({}),
  sampleWorkflows: Object.freeze([]),
});

const workflow = (id: string): Row => Object.freeze({
  schemaVersion: 1,
  id,
  name: id,
  steps: Object.freeze([
    Object.freeze({ id: 'start', name: 'Start', next: null }),
  ]),
});

const design = (id: string): Row => Object.freeze({
  schemaVersion: 1,
  workflowPath: Object.freeze([id]),
  nodes: Object.freeze({}),
  edges: Object.freeze({}),
});

const activeState = (id: string): LocalWorkspaceState['active'] => Object.freeze({
  profile: profile(`${id}-profile`),
  workflow: workflow(id),
  design: design(id),
});

const completeState = (id: string): LocalWorkspaceState => Object.freeze({
  active: activeState(id),
  profileDrafts: Object.freeze([
    Object.freeze({ id: 'draft-theme', profile: profile(`${id}-draft`) }),
  ]),
  recentImports: Object.freeze([
    Object.freeze({ id: 'import-profile', kind: 'profile' as const, value: profile(`${id}-import`) }),
  ]),
  sampleWorkflows: Object.freeze([
    Object.freeze({ id: 'sample-review', workflow: workflow(`${id}-sample`), design: design(`${id}-sample`) }),
  ]),
  filesystemHandles: Object.freeze([
    Object.freeze({ id: 'profiles-folder', handle: Object.freeze({ kind: 'directory', name: `${id}-profiles` }) }),
  ]),
});

const clone = <T,>(value: T): T => structuredClone(value);

interface IndexedDbDouble {
  readonly factory: Row;
  readonly metrics: Readonly<{
    opens: readonly Readonly<{ name: string; version: number | undefined }>[];
    transactions: readonly Readonly<{ storeName: string; mode: 'readonly' | 'readwrite' }>[];
  }>;
  seed(databaseName: string, version: number, storeName: string, key: string, value: unknown): void;
  readRaw(databaseName: string, storeName: string, key: string): unknown;
  failNextCommit(error?: Error): void;
  failNextOpen(error?: Error): void;
  failNextUpgrade(error?: Error): void;
}

/** Dependency-free IndexedDB contract double with staged, atomic readwrite transactions. */
const indexedDbDouble = (): IndexedDbDouble => {
  type DatabaseState = {
    version: number;
    readonly stores: Map<string, Map<string, unknown>>;
    readwriteActive: boolean;
    readonly queuedReadwrites: Array<() => void>;
  };
  const databases = new Map<string, DatabaseState>();
  const opens: Array<{ name: string; version: number | undefined }> = [];
  const transactions: Array<{ storeName: string; mode: 'readonly' | 'readwrite' }> = [];
  let nextCommitFailure: Error | undefined;
  let nextOpenFailure: Error | undefined;
  let nextUpgradeFailure: Error | undefined;

  const databaseState = (name: string): DatabaseState => {
    let state = databases.get(name);
    if (state === undefined) {
      state = { version: 0, stores: new Map(), readwriteActive: false, queuedReadwrites: [] };
      databases.set(name, state);
    }
    return state;
  };

  const databaseFor = (state: DatabaseState): DatabaseLike => ({
    objectStoreNames: { contains: name => state.stores.has(name) },
    createObjectStore(name: string) {
      if (nextUpgradeFailure !== undefined) {
        const failure = nextUpgradeFailure;
        nextUpgradeFailure = undefined;
        throw failure;
      }
      if (state.stores.has(name)) throw new Error(`Object store already exists: ${name}`);
      state.stores.set(name, new Map());
      return {};
    },
    transaction(storeName, mode) {
      const durable = state.stores.get(storeName);
      if (durable === undefined) throw new Error(`Unknown object store: ${storeName}`);
      transactions.push({ storeName, mode });
      let active = mode === 'readonly';
      let staged = active
        ? new Map([...durable].map(([key, value]) => [key, clone(value)]))
        : new Map<string, unknown>();
      let pending = 0;
      let aborted = false;
      let settled = false;
      let commitQueued = false;
      let lockReleased = mode === 'readonly';
      const operations: Array<() => void> = [];
      const transaction: TransactionLike = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore(requestedName: string): ObjectStoreLike {
          if (requestedName !== storeName) throw new Error(`Unexpected object store: ${requestedName}`);
          const request = (operation: () => unknown): RequestLike => {
            const result: RequestLike = { result: undefined, error: null, onsuccess: null, onerror: null };
            pending += 1;
            operations.push(() => {
              if (aborted || settled) return;
              try {
                result.result = operation();
                result.onsuccess?.({ target: result });
              } catch (error) {
                result.error = error;
                transaction.error = error;
                result.onerror?.({ target: result });
                transaction.onerror?.({ target: transaction });
                transaction.abort();
              } finally {
                pending -= 1;
                drain();
              }
            });
            drain();
            return result;
          };
          return {
            get: key => request(() => {
              const value = staged.get(key);
              return value === undefined ? undefined : clone(value);
            }),
            put: (value, key) => request(() => {
              const resolvedKey = key ?? String((value as Row).key);
              staged.set(resolvedKey, clone(value));
              return resolvedKey;
            }),
            delete: key => request(() => {
              staged.delete(key);
              return undefined;
            }),
          };
        },
        abort() {
          if (settled || aborted) return;
          aborted = true;
          queueMicrotask(() => {
            transaction.onabort?.({ target: transaction });
            releaseReadwrite();
          });
        },
      };

      const releaseReadwrite = (): void => {
        if (mode !== 'readwrite' || lockReleased) return;
        lockReleased = true;
        const next = state.queuedReadwrites.shift();
        if (next === undefined) {
          state.readwriteActive = false;
          return;
        }
        queueMicrotask(next);
      };

      const settle = (): void => {
        if (settled || aborted || pending !== 0 || operations.length !== 0) return;
        settled = true;
        if (mode === 'readwrite' && nextCommitFailure !== undefined) {
          transaction.error = nextCommitFailure;
          nextCommitFailure = undefined;
          transaction.onabort?.({ target: transaction });
          releaseReadwrite();
          return;
        }
        if (mode === 'readwrite') {
          durable.clear();
          for (const [key, value] of staged) durable.set(key, clone(value));
        }
        transaction.oncomplete?.({ target: transaction });
        releaseReadwrite();
      };

      function drain(): void {
        if (!active || aborted || settled) return;
        const operation = operations.shift();
        if (operation !== undefined) {
          queueMicrotask(operation);
          return;
        }
        if (!commitQueued) {
          commitQueued = true;
          queueMicrotask(() => {
            commitQueued = false;
            settle();
          });
        }
      }

      if (mode === 'readwrite') {
        const activate = (): void => {
          active = true;
          staged = new Map([...durable].map(([key, value]) => [key, clone(value)]));
          if (aborted) {
            releaseReadwrite();
            return;
          }
          drain();
        };
        if (state.readwriteActive) state.queuedReadwrites.push(activate);
        else {
          state.readwriteActive = true;
          activate();
        }
      }

      return transaction;
    },
    close() {},
  });

  const factory = {
    open(name: string, version?: number): OpenRequestLike {
      opens.push({ name, version });
      const request: OpenRequestLike = {
        result: undefined,
        error: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        if (nextOpenFailure !== undefined) {
          request.error = nextOpenFailure;
          nextOpenFailure = undefined;
          request.onerror?.({ target: request });
          return;
        }
        const state = databaseState(name);
        const requestedVersion = version ?? Math.max(1, state.version);
        if (requestedVersion < state.version) {
          request.error = new Error('VersionError');
          request.onerror?.({ target: request });
          return;
        }
        const upgrade = requestedVersion > state.version;
        const previousVersion = state.version;
        const previousStores = new Map(
          [...state.stores].map(([storeName, store]) => [
            storeName,
            new Map([...store].map(([key, value]) => [key, clone(value)])),
          ]),
        );
        let upgradeAborted = false;
        request.transaction = { abort: () => { upgradeAborted = true; } };
        request.result = databaseFor(state);
        if (upgrade) request.onupgradeneeded?.({ target: request });
        if (upgradeAborted) {
          state.version = previousVersion;
          state.stores.clear();
          for (const [storeName, store] of previousStores) state.stores.set(storeName, store);
          request.error = new Error('IndexedDB upgrade aborted.');
          request.onerror?.({ target: request });
          return;
        }
        state.version = requestedVersion;
        request.transaction = undefined;
        request.onsuccess?.({ target: request });
      });
      return request;
    },
  };

  return {
    factory,
    metrics: { opens, transactions },
    seed(databaseName, version, storeName, key, value) {
      const state = databaseState(databaseName);
      state.version = version;
      let store = state.stores.get(storeName);
      if (store === undefined) {
        store = new Map();
        state.stores.set(storeName, store);
      }
      store.set(key, clone(value));
    },
    readRaw(databaseName, storeName, key) {
      const value = databaseState(databaseName).stores.get(storeName)?.get(key);
      return value === undefined ? undefined : clone(value);
    },
    failNextCommit(error = Object.assign(new Error('Injected IndexedDB commit failure'), {
      name: 'QuotaExceededError',
    })) {
      nextCommitFailure = error;
    },
    failNextOpen(error = new Error('Injected IndexedDB open failure')) {
      nextOpenFailure = error;
    },
    failNextUpgrade(error = new Error('Injected IndexedDB upgrade failure')) {
      nextUpgradeFailure = error;
    },
  };
};

const workspaceKey = (workspaceId: string): string => `workspace:${workspaceId}`;

const historySource = (initial: LocalWorkspaceState['active']): Readonly<{
  session: Row;
  markClean: Mock;
  publish(revision: number, active: LocalWorkspaceState['active']): void;
}> => {
  let view: Readonly<{
    revision: number;
    snapshot: Readonly<{ state: LocalWorkspaceState['active'] }>;
  }> = Object.freeze({ revision: 0, snapshot: Object.freeze({ state: initial }) });
  const listeners = new Set<(next: typeof view) => void>();
  const markClean = vi.fn(() => view);
  return {
    session: {
      getView: () => view,
      subscribe(listener: (next: typeof view) => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      markClean,
    },
    markClean,
    publish(revision, active) {
      view = Object.freeze({ revision, snapshot: Object.freeze({ state: active }) });
      for (const listener of listeners) listener(view);
    },
  };
};

const guardNetworkAndRuntime = (): Readonly<Record<string, Mock>> => {
  const guarded = {
    fetch: vi.fn(() => { throw new Error('Local persistence must not call fetch.'); }),
    XMLHttpRequest: vi.fn(() => { throw new Error('Local persistence must not create XHR.'); }),
    WebSocket: vi.fn(() => { throw new Error('Local persistence must not open WebSocket.'); }),
    executeWorkflow: vi.fn(() => { throw new Error('Local persistence must not execute a workflow.'); }),
  };
  vi.stubGlobal('fetch', guarded.fetch);
  vi.stubGlobal('XMLHttpRequest', guarded.XMLHttpRequest);
  vi.stubGlobal('WebSocket', guarded.WebSocket);
  vi.stubGlobal('__hexasyncExecuteWorkflow', guarded.executeWorkflow);
  return guarded;
};

// All Story 2.6 acceptance scenarios are active.
describe('Story 2.6 — persist local work in IndexedDB', () => {
  test('[P0] stores and restores every versioned local-workspace category without a server (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const constants = requireConstants();
    const indexedDB = indexedDbDouble();
    const guarded = guardNetworkAndRuntime();
    const alphaState = completeState('alpha');
    const betaState = completeState('beta');
    const alpha = createStore({ indexedDB: indexedDB.factory });
    try {
      await expect(alpha.save({
        workspaceId: 'alpha',
        expectedRevision: null,
        state: alphaState,
      })).resolves.toEqual({ ok: true, revision: 1 });
      const queuedBetaSave = alpha.save({
        workspaceId: 'beta',
        expectedRevision: null,
        state: betaState,
      });
      const closeAfterQueuedSave = alpha.close();
      await expect(queuedBetaSave).resolves.toEqual({ ok: true, revision: 1 });
      await closeAfterQueuedSave;

      const reopened = createStore({ indexedDB: indexedDB.factory });
      await expect(reopened.load({
        workspaceId: 'alpha',
        fallback: completeState('fallback'),
      })).resolves.toEqual({
        ok: true,
        revision: 1,
        state: alphaState,
        diagnostics: [],
      });
      await expect(reopened.load({
        workspaceId: 'beta',
        fallback: completeState('fallback'),
      })).resolves.toEqual({
        ok: true,
        revision: 1,
        state: betaState,
        diagnostics: [],
      });

      expect(indexedDB.metrics.opens).toEqual([
        { name: constants.databaseName, version: constants.databaseVersion },
        { name: constants.databaseName, version: constants.databaseVersion },
      ]);
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('alpha'),
      )).toMatchObject({
        storageSchemaVersion: constants.schemaVersion,
        workspaceId: 'alpha',
        revision: 1,
        current: alphaState,
      });
      const beforeConflict = indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('alpha'),
      );
      await expect(reopened.save({
        workspaceId: 'alpha',
        expectedRevision: null,
        state: completeState('stale-alpha'),
      })).resolves.toEqual({
        ok: false,
        revision: 1,
        diagnostics: [
          expect.objectContaining({
            code: 'DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT',
            safeDetails: expect.objectContaining({
              workspaceId: 'alpha',
              expectedRevision: null,
              actualRevision: 1,
            }),
          }),
        ],
      });
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('alpha'),
      )).toEqual(beforeConflict);
      expect(guarded.fetch).not.toHaveBeenCalled();
      expect(guarded.XMLHttpRequest).not.toHaveBeenCalled();
      expect(guarded.WebSocket).not.toHaveBeenCalled();
      expect(guarded.executeWorkflow).not.toHaveBeenCalled();
      await reopened.close();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('[P0] persists and reloads through the production global IndexedDB path (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const indexedDB = indexedDbDouble();
    const originalIndexedDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const committed = completeState('global-default');
    let store: ProfileWorkspaceStore | undefined;
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: indexedDB.factory,
    });

    try {
      store = createStore();
      await expect(store.save({
        workspaceId: 'global-default',
        expectedRevision: null,
        state: committed,
      })).resolves.toEqual({ ok: true, revision: 1 });
      await store.close();

      store = createStore();
      await expect(store.load({
        workspaceId: 'global-default',
        fallback: completeState('global-fallback'),
      })).resolves.toEqual({
        ok: true,
        revision: 1,
        state: committed,
        diagnostics: [],
      });
    } finally {
      await store?.close();
      if (originalIndexedDB === undefined) Reflect.deleteProperty(globalThis, 'indexedDB');
      else Object.defineProperty(globalThis, 'indexedDB', originalIndexedDB);
    }
  });

  test('[P0] rejects an independent stale writer and reloads the exact winning workspace (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const indexedDB = indexedDbDouble();
    const firstWriter = createStore({ indexedDB: indexedDB.factory });
    const secondWriter = createStore({ indexedDB: indexedDB.factory });
    const fallback = completeState('concurrent-fallback');
    const initial = completeState('concurrent-initial');
    const winner = completeState('concurrent-winner');
    const loser = completeState('concurrent-loser');

    try {
      await expect(firstWriter.save({
        workspaceId: 'concurrent',
        expectedRevision: null,
        state: initial,
      })).resolves.toEqual({ ok: true, revision: 1 });
      const firstSnapshot = await firstWriter.load({ workspaceId: 'concurrent', fallback });
      const secondSnapshot = await secondWriter.load({ workspaceId: 'concurrent', fallback });
      expect(firstSnapshot).toMatchObject({ revision: 1, state: initial });
      expect(secondSnapshot).toMatchObject({ revision: 1, state: initial });

      const firstSave = firstWriter.save({
        workspaceId: 'concurrent',
        expectedRevision: firstSnapshot.revision,
        state: winner,
      });
      const secondSave = secondWriter.save({
        workspaceId: 'concurrent',
        expectedRevision: secondSnapshot.revision,
        state: loser,
      });
      const [firstResult, secondResult] = await Promise.all([firstSave, secondSave]);
      expect([firstResult, secondResult].filter(result => result.ok)).toHaveLength(1);
      expect(firstResult).toEqual({ ok: true, revision: 2 });
      expect(secondResult).toEqual({
        ok: false,
        revision: 2,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT',
          safeDetails: expect.objectContaining({
            workspaceId: 'concurrent',
            expectedRevision: 1,
            actualRevision: 2,
          }),
        })],
      });

      await expect(secondWriter.load({ workspaceId: 'concurrent', fallback })).resolves.toEqual({
        ok: true,
        revision: 2,
        state: winner,
        diagnostics: [],
      });
    } finally {
      await Promise.all([firstWriter.close(), secondWriter.close()]);
    }
  });
  test('[P0] admits only complete paired canonical data and deeply owns handle metadata (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const constants = requireConstants();
    const indexedDB = indexedDbDouble();
    const store = createStore({ indexedDB: indexedDB.factory });
    try {
      const invalidNameBase = completeState('invalid-name');
      const invalidName = {
        ...invalidNameBase,
        active: {
          ...invalidNameBase.active,
          workflow: { ...workflow('invalid-name'), name: '' },
        },
      } as unknown as LocalWorkspaceState;
      await expect(store.save({
        workspaceId: 'invalid-name',
        expectedRevision: null,
        state: invalidName,
      })).resolves.toMatchObject({
        ok: false,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });

      const mismatchedBase = completeState('mismatched');
      const mismatched = {
        ...mismatchedBase,
        active: { ...mismatchedBase.active, design: design('another-workflow') },
      } as unknown as LocalWorkspaceState;
      await expect(store.save({
        workspaceId: 'mismatched',
        expectedRevision: null,
        state: mismatched,
      })).resolves.toMatchObject({
        ok: false,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });

      const invalidImportBase = completeState('invalid-import');
      const invalidImport = {
        ...invalidImportBase,
        recentImports: [{ id: 'invalid', kind: 'sample', value: { amount: Number.POSITIVE_INFINITY } }],
      } as unknown as LocalWorkspaceState;
      await expect(store.save({
        workspaceId: 'invalid-import',
        expectedRevision: null,
        state: invalidImport,
      })).resolves.toMatchObject({
        ok: false,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });

      const unsupportedHandleBase = completeState('unsupported-handle');
      const unsupportedHandle = {
        ...unsupportedHandleBase,
        filesystemHandles: [{ id: 'unsupported', handle: new Map([['kind', 'directory']]) }],
      } as unknown as LocalWorkspaceState;
      await expect(store.save({
        workspaceId: 'unsupported-handle',
        expectedRevision: null,
        state: unsupportedHandle,
      })).resolves.toMatchObject({
        ok: false,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });
      const cyclicHandle: Record<string, unknown> = { kind: 'directory' };
      cyclicHandle.self = cyclicHandle;
      const cyclicHandleBase = completeState('cyclic-handle');
      await expect(store.save({
        workspaceId: 'cyclic-handle',
        expectedRevision: null,
        state: {
          ...cyclicHandleBase,
          filesystemHandles: [{ id: 'cyclic', handle: cyclicHandle }],
        } as unknown as LocalWorkspaceState,
      })).resolves.toMatchObject({
        ok: false,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });
      expect(indexedDB.metrics.transactions).toHaveLength(0);

      const mutableHandle = {
        kind: 'directory',
        name: 'owned-handle',
        metadata: { tags: ['before-save'] },
      };
      const ownedBase = completeState('owned-handle');
      const ownedState = {
        ...ownedBase,
        filesystemHandles: [{ id: 'owned', handle: mutableHandle }],
      } as unknown as LocalWorkspaceState;
      await expect(store.save({
        workspaceId: 'owned-handle',
        expectedRevision: null,
        state: ownedState,
      })).resolves.toEqual({ ok: true, revision: 1 });
      mutableHandle.metadata.tags[0] = 'after-save';
      const loaded = await store.load({
        workspaceId: 'owned-handle',
        fallback: completeState('fallback'),
      });
      const loadedHandle = loaded.state.filesystemHandles[0]!.handle as Row;
      const loadedMetadata = loadedHandle.metadata as Row;
      expect(loadedMetadata.tags).toEqual(['before-save']);
      expect(Object.isFrozen(loadedHandle)).toBe(true);
      expect(Object.isFrozen(loadedMetadata)).toBe(true);
      expect(Object.isFrozen(loadedMetadata.tags)).toBe(true);

      const accessorHandle = { kind: 'directory', name: 'accessor' };
      Object.defineProperty(accessorHandle, 'metadata', {
        enumerable: true,
        get: () => ({ secret: 'must-not-run' }),
      });
      const accessorBase = completeState('accessor-handle');
      const accessorState = {
        ...accessorBase,
        filesystemHandles: [{ id: 'accessor', handle: accessorHandle }],
      } as unknown as LocalWorkspaceState;
      await expect(store.save({
        workspaceId: 'accessor-handle',
        expectedRevision: null,
        state: accessorState,
      })).resolves.toMatchObject({
        ok: false,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('accessor-handle'),
      )).toBeUndefined();
    } finally {
      await store.close();
    }
  });

  test('[P1] settles invalid operations in invocation order without opening their own transaction (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const indexedDB = indexedDbDouble();
    const store = createStore({ indexedDB: indexedDB.factory });
    const settlement: string[] = [];
    const valid = store.save({
      workspaceId: 'ordered-input',
      expectedRevision: null,
      state: completeState('ordered-input'),
    }).then(() => { settlement.push('valid'); });
    const invalidBase = completeState('ordered-invalid');
    const invalid = store.save({
      workspaceId: 'ordered-input',
      expectedRevision: 0,
      state: invalidBase,
    }).then(() => { settlement.push('invalid'); });
    await Promise.all([valid, invalid]);
    expect(settlement).toEqual(['valid', 'invalid']);
    expect(indexedDB.metrics.transactions).toHaveLength(1);
    await store.close();
  });

  test('[P0] autosaves only durable changes in order and retains the last valid revision on commit failure (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const createSession = requireFunction<CreatePersistenceSession>('createPlaygroundLocalPersistenceSession');
    const constants = requireConstants();
    const indexedDB = indexedDbDouble();
    const store = createStore({ indexedDB: indexedDB.factory });
    const fallback = completeState('session');
    const history = historySource(fallback.active);
    const session = await createSession({
      workspaceId: 'session',
      store,
      historySession: history.session,
      fallback,
    });
    try {
      history.publish(1, activeState('accepted-profile'));
      await session.setProfileDraft('draft-theme', profile('changed-draft'));
      await session.rememberImport('import-sample', 'sample', Object.freeze({ source: 'local-file' }));
      await session.saveSampleWorkflow('sample-review', workflow('changed-sample'), design('changed-sample'));
      await session.rememberFilesystemHandle(
        'profiles-folder',
        Object.freeze({ kind: 'directory', name: 'changed-profiles' }),
      );
      const saved = await session.flush();

      expect(saved).toMatchObject({
        durableRevision: 5,
        dirty: false,
        diagnostics: [],
        state: {
          active: activeState('accepted-profile'),
          profileDrafts: [{ id: 'draft-theme', profile: profile('changed-draft') }],
          recentImports: [
            { id: 'import-profile', kind: 'profile', value: profile('session-import') },
            { id: 'import-sample', kind: 'sample', value: { source: 'local-file' } },
          ],
          sampleWorkflows: [{
            id: 'sample-review',
            workflow: workflow('changed-sample'),
            design: design('changed-sample'),
          }],
          filesystemHandles: [{
            id: 'profiles-folder',
            handle: { kind: 'directory', name: 'changed-profiles' },
          }],
        },
      });

      // Selection/focus/mark-clean notifications reuse the same history revision and are not durable changes.
      history.publish(1, activeState('accepted-profile'));
      await session.flush();
      expect(session.getView().durableRevision).toBe(5);

      const beforeFailure = indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('session'),
      );
      indexedDB.failNextCommit();
      await session.setProfileDraft('draft-theme', profile('must-not-publish'));
      const failed = await session.flush();
      expect(failed.durableRevision).toBe(5);
      expect(failed.dirty).toBe(true);
      expect(failed.diagnostics).toEqual([
        expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_COMMIT_FAILED',
          severity: 'error',
          sourcePath: ['$'],
          safeDetails: expect.objectContaining({
            workspaceId: 'session',
            retainedRevision: 5,
            retryable: true,
          }),
        }),
      ]);
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('session'),
      )).toEqual(beforeFailure);

      const retried = await session.flush();
      expect(retried).toMatchObject({
        durableRevision: 6,
        dirty: false,
        diagnostics: [],
        state: {
          profileDrafts: [{ id: 'draft-theme', profile: profile('must-not-publish') }],
        },
      });
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('session'),
      )).toMatchObject({
        revision: 6,
        current: {
          profileDrafts: [{ id: 'draft-theme', profile: profile('must-not-publish') }],
        },
      });

      history.markClean.mockClear();
      indexedDB.failNextCommit();
      history.publish(2, activeState('history-retry'));
      const failedHistory = await session.flush();
      expect(failedHistory).toMatchObject({ durableRevision: 6, dirty: true });
      await session.setProfileDraft('draft-theme', profile('auxiliary-after-history-failure'));
      const auxiliaryRecovery = await session.flush();
      expect(auxiliaryRecovery).toMatchObject({
        durableRevision: 7,
        dirty: false,
        state: {
          active: activeState('history-retry'),
          profileDrafts: [{
            id: 'draft-theme',
            profile: profile('auxiliary-after-history-failure'),
          }],
        },
      });
      expect(history.markClean).toHaveBeenCalledTimes(1);

      const beforeInvalidImport = session.getView();
      await session.rememberImport(
        'invalid-json',
        'sample',
        { amount: Number.NaN } as unknown as Row,
      );
      expect(session.getView()).toMatchObject({
        durableRevision: beforeInvalidImport.durableRevision,
        state: beforeInvalidImport.state,
        diagnostics: [expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
        })],
      });

    } finally {
      await session.dispose();
      await store.close();
    }
  });
  test('[P1] keeps a durable save successful when history is disposed during settlement (AC-1)', async () => {
    const createSession = requireFunction<CreatePersistenceSession>('createPlaygroundLocalPersistenceSession');
    const fallback = completeState('dispose-race');
    const history = historySource(fallback.active);
    const pendingSave = Promise.withResolvers<SaveResult>();
    const store: ProfileWorkspaceStore = {
      load: async () => ({
        ok: true,
        revision: null,
        state: fallback,
        diagnostics: [],
      }),
      save: () => pendingSave.promise,
      close: async () => {},
    };
    const session = await createSession({
      workspaceId: 'dispose-race',
      store,
      historySession: history.session,
      fallback,
    });
    history.markClean.mockImplementation(() => {
      throw new Error('History session is disposed.');
    });
    history.publish(1, activeState('dispose-race-next'));
    pendingSave.resolve({ ok: true, revision: 1 });
    await expect(session.flush()).resolves.toMatchObject({
      durableRevision: 1,
      dirty: false,
      diagnostics: [],
    });
    await session.dispose();
  });

  test('[P1] claims one armed retry across concurrent flush callers (AC-1)', async () => {
    const createSession = requireFunction<CreatePersistenceSession>('createPlaygroundLocalPersistenceSession');
    const fallback = completeState('retry-race');
    const history = historySource(fallback.active);
    let saves = 0;
    const store: ProfileWorkspaceStore = {
      load: async () => ({
        ok: true,
        revision: null,
        state: fallback,
        diagnostics: [],
      }),
      save: async () => {
        saves += 1;
        return saves === 1
          ? {
              ok: false,
              revision: null,
              diagnostics: [{
                code: 'DESIGNER_LOCAL_WORKSPACE_COMMIT_FAILED',
                severity: 'error',
                sourcePath: ['$'],
                safeDetails: { retryable: true },
              }],
            }
          : { ok: true, revision: 1 };
      },
      close: async () => {},
    };
    const session = await createSession({
      workspaceId: 'retry-race',
      store,
      historySession: history.session,
      fallback,
    });
    history.publish(1, activeState('retry-race-next'));
    await expect(session.flush()).resolves.toMatchObject({ dirty: true });
    const views = await Promise.all([session.flush(), session.flush(), session.flush()]);
    expect(saves).toBe(2);
    expect(views).toEqual([
      expect.objectContaining({ durableRevision: 1, dirty: false }),
      expect.objectContaining({ durableRevision: 1, dirty: false }),
      expect.objectContaining({ durableRevision: 1, dirty: false }),
    ]);
    await session.dispose();

    const permanentHistory = historySource(fallback.active);
    let permanentSaves = 0;
    const permanentStore: ProfileWorkspaceStore = {
      load: async () => ({
        ok: true,
        revision: null,
        state: fallback,
        diagnostics: [],
      }),
      save: async (): Promise<SaveResult> => {
        permanentSaves += 1;
        return {
          ok: false,
          revision: Number.MAX_SAFE_INTEGER,
          diagnostics: [{
            code: 'DESIGNER_LOCAL_WORKSPACE_REVISION_EXHAUSTED',
            severity: 'error',
            sourcePath: ['$'],
            safeDetails: {
              retryable: false,
              action: 'export-and-reset-workspace',
            },
          }],
        };
      },
      close: async () => {},
    };
    const permanentSession = await createSession({
      workspaceId: 'permanent-retry',
      store: permanentStore,
      historySession: permanentHistory.session,
      fallback,
    });
    permanentHistory.publish(1, activeState('permanent-retry-next'));
    const permanentViews = await Promise.all([
      permanentSession.flush(),
      permanentSession.flush(),
      permanentSession.flush(),
    ]);
    expect(permanentSaves).toBe(1);
    expect(permanentViews).toEqual([
      expect.objectContaining({ dirty: true }),
      expect.objectContaining({ dirty: true }),
      expect.objectContaining({ dirty: true }),
    ]);
    await permanentSession.dispose();
  });

  test('[P0] reconciles every history publication that arrives while initial storage load is pending (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const createSession = requireFunction<CreatePersistenceSession>('createPlaygroundLocalPersistenceSession');
    const constants = requireConstants();
    const indexedDB = indexedDbDouble();
    const baseStore = createStore({ indexedDB: indexedDB.factory });
    const fallback = completeState('load-race');
    const history = historySource(fallback.active);
    const pendingLoad = Promise.withResolvers<LoadResult>();
    const delayedStore: ProfileWorkspaceStore = {
      load: () => pendingLoad.promise,
      save: input => baseStore.save(input),
      close: () => baseStore.close(),
    };

    const creating = createSession({
      workspaceId: 'load-race',
      store: delayedStore,
      historySession: history.session,
      fallback,
    });
    history.publish(1, activeState('published-during-load'));
    history.publish(2, activeState('second-published-during-load'));
    pendingLoad.resolve({
      ok: true,
      revision: null,
      state: fallback,
      diagnostics: [],
    });

    const session = await creating;
    try {
      const reconciled = await session.flush();
      expect(reconciled).toMatchObject({
        durableRevision: 2,
        dirty: false,
        state: { active: activeState('second-published-during-load') },
      });
      expect(history.markClean).toHaveBeenCalledTimes(1);
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('load-race'),
      )).toMatchObject({
        revision: 2,
        current: { active: activeState('second-published-during-load') },
        lastValid: {
          revision: 1,
          state: { active: activeState('published-during-load') },
        },
      });
    } finally {
      await session.dispose();
      await baseStore.close();
    }
  });

  test('[P0] preserves each real-history portable profile source while replaying initial-load revisions (AC-1)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const createSession = requireFunction<CreatePersistenceSession>('createPlaygroundLocalPersistenceSession');
    const createStudio = requireFunction<(options: Row) => Row>('createPlaygroundProfileStudioSession');
    const createComposition = requireFunction<(options: Row) => Row>('createSampleWorkflowCompositionSession');
    const createHistory = requireFunction<(options: Row) => Row>('createPlaygroundWorkspaceHistorySession');
    const constants = requireConstants();
    const indexedDB = indexedDbDouble();
    const baseStore = createStore({ indexedDB: indexedDB.factory });
    const realProfile = (id: string): Row => Object.freeze({
      ...profile(id),
      shapes: Object.freeze({
        default: Object.freeze({
          geometry: 'rectangle',
          sizing: Object.freeze({ mode: 'fixed', width: 220, height: 80 }),
        }),
        unknown: Object.freeze({
          geometry: 'rectangle',
          sizing: Object.freeze({ mode: 'fixed', width: 220, height: 80 }),
        }),
      }),
    });
    const workflowValue = Object.freeze({
      ...workflow('real-history'),
      steps: Object.freeze([
        Object.freeze({
          id: 'start',
          name: 'Start',
          rootStep: true,
          type: 'TASK',
          provider: 'hexasync',
        }),
      ]),
    });
    const designValue = design('real-history');
    const studio = createStudio({
      profile: realProfile('real-initial'),
      workflow: workflowValue,
      design: designValue,
      registrations: [],
      initialFocus: { kind: 'theme' },
    });
    const openedStudio = await (studio.open as () => Promise<Row>)();
    expect(openedStudio.ok).toBe(true);
    const studioView = openedStudio.view as Row;
    const composition = createComposition({
      profile: studioView.activeProfile,
      workflow: workflowValue,
      design: designValue,
      registrations: [],
    });
    const openedComposition = await (composition.open as () => Promise<Row>)();
    expect(openedComposition.ok).toBe(true);
    const history = createHistory({
      profileStudioSession: studio,
      compositionSession: composition,
      historyLimit: 10,
    });
    const fallback = completeState('real-history');
    const pendingLoad = Promise.withResolvers<LoadResult>();
    const delayedStore: ProfileWorkspaceStore = {
      load: () => pendingLoad.promise,
      save: input => baseStore.save(input),
      close: () => baseStore.close(),
    };
    const creating = createSession({
      workspaceId: 'real-history',
      store: delayedStore,
      historySession: history,
      fallback,
    });
    const applyProfile = history.applyProfile as (
      candidate: Row,
      focus: Row,
    ) => Promise<Row>;
    await expect(applyProfile(realProfile('real-first'), { kind: 'theme' }))
      .resolves.toMatchObject({ ok: true });
    await expect(applyProfile(realProfile('real-second'), { kind: 'theme' }))
      .resolves.toMatchObject({ ok: true });
    pendingLoad.resolve({
      ok: true,
      revision: null,
      state: fallback,
      diagnostics: [],
    });

    const persistence = await creating;
    try {
      await expect(persistence.flush()).resolves.toMatchObject({
        durableRevision: 2,
        dirty: false,
        state: {
          active: {
            profile: expect.objectContaining({
              metadata: expect.objectContaining({ id: 'real-second' }),
            }),
          },
        },
      });
      expect(indexedDB.readRaw(
        constants.databaseName,
        constants.objectStoreName,
        workspaceKey('real-history'),
      )).toMatchObject({
        revision: 2,
        current: {
          active: {
            profile: expect.objectContaining({
              metadata: expect.objectContaining({ id: 'real-second' }),
            }),
          },
        },
        lastValid: {
          revision: 1,
          state: {
            active: {
              profile: expect.objectContaining({
                metadata: expect.objectContaining({ id: 'real-first' }),
              }),
            },
          },
        },
      });
    } finally {
      await persistence.dispose();
      (history.dispose as () => void)();
      await baseStore.close();
    }
  });

  test('[P0] migrates or quarantines atomically while restoring a usable last-valid state (AC-2)', async () => {
    const createStore = requireFunction<CreateIndexedDbStore>('createIndexedDbProfileWorkspaceStore');
    const constants = requireConstants();
    const indexedDB = indexedDbDouble();
    const legacyState = completeState('legacy');
    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('legacy'),
      {
        storageSchemaVersion: 0,
        workspaceId: 'legacy',
        revision: 4,
        state: legacyState,
      },
    );

    const store = createStore({ indexedDB: indexedDB.factory });
    const migrated = await store.load({ workspaceId: 'legacy', fallback: completeState('fallback') });
    expect(migrated).toEqual({
      ok: true,
      revision: 4,
      state: legacyState,
      diagnostics: [
        expect.objectContaining({
          code: 'DESIGNER_LOCAL_WORKSPACE_MIGRATED',
          severity: 'info',
          sourcePath: ['$'],
          safeDetails: {
            workspaceId: 'legacy',
            fromVersion: 0,
            toVersion: 1,
            action: 'review-restored-workspace',
          },
        }),
      ],
    });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('legacy'),
    )).toMatchObject({
      storageSchemaVersion: 1,
      workspaceId: 'legacy',
      revision: 4,
      current: legacyState,
    });

    const lastValid = completeState('last-valid');
    const corruptCurrent = { ...completeState('corrupt'), active: { profile: null } };
    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('corrupt'),
      {
        storageSchemaVersion: 1,
        workspaceId: 'corrupt',
        revision: 8,
        current: corruptCurrent,
        lastValid: { revision: 7, state: lastValid },
        quarantined: [],
      },
    );
    const quarantined = await store.load({ workspaceId: 'corrupt', fallback: completeState('fallback') });
    expect(quarantined.revision).toBe(7);
    expect(quarantined.state).toEqual(lastValid);
    expect(quarantined.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED',
        severity: 'warning',
        sourcePath: ['$["current"]'],
        safeDetails: expect.objectContaining({
          workspaceId: 'corrupt',
          corruptRevision: 8,
          restoredRevision: 7,
          action: 'inspect-quarantine-or-reset',
        }),
      }),
    ]);
    expect(JSON.stringify(quarantined.diagnostics)).not.toContain('corrupt-profile');
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('corrupt'),
    )).toMatchObject({
      storageSchemaVersion: 1,
      workspaceId: 'corrupt',
      revision: 7,
      current: lastValid,
      quarantined: [expect.objectContaining({ revision: 8 })],
    });

    const failureBytes = {
      storageSchemaVersion: 1,
      workspaceId: 'quarantine-failure',
      revision: 3,
      current: corruptCurrent,
      lastValid: { revision: 2, state: lastValid },
      quarantined: [],
    };
    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('quarantine-failure'),
      failureBytes,
    );
    indexedDB.failNextCommit();
    const recovered = await store.load({
      workspaceId: 'quarantine-failure',
      fallback: completeState('fallback'),
    });
    expect(recovered.revision).toBe(2);
    expect(recovered.state).toEqual(lastValid);
    expect(recovered.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_RECORD_CORRUPT',
        severity: 'warning',
        sourcePath: ['$["current"]'],
      }),
      expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_QUARANTINE_FAILED',
        severity: 'error',
        sourcePath: ['$'],
        safeDetails: expect.objectContaining({
          workspaceId: 'quarantine-failure',
          retainedRevision: 2,
          retryable: true,
        }),
      }),
    ]);
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('quarantine-failure'),
    )).toEqual(failureBytes);
    await expect(store.save({
      workspaceId: 'quarantine-failure',
      expectedRevision: recovered.revision,
      state: completeState('saved-after-quarantine-failure'),
    })).resolves.toEqual({ ok: true, revision: 3 });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('quarantine-failure'),
    )).toMatchObject({
      revision: 3,
      current: completeState('saved-after-quarantine-failure'),
      lastValid: { revision: 2, state: lastValid },
      quarantined: [expect.objectContaining({
        revision: 3,
        value: corruptCurrent,
      })],
    });

    const noPriorFailureBytes = {
      storageSchemaVersion: 1,
      workspaceId: 'no-prior-failure',
      revision: 3,
      current: corruptCurrent,
      quarantined: [],
    };
    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('no-prior-failure'),
      noPriorFailureBytes,
    );
    indexedDB.failNextCommit();
    const noPriorFailure = await store.load({
      workspaceId: 'no-prior-failure',
      fallback: completeState('no-prior-failure-fallback'),
    });
    expect(noPriorFailure).toMatchObject({ revision: null });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('no-prior-failure'),
    )).toEqual(noPriorFailureBytes);
    await expect(store.save({
      workspaceId: 'no-prior-failure',
      expectedRevision: noPriorFailure.revision,
      state: completeState('saved-after-no-prior-failure'),
    })).resolves.toEqual({ ok: true, revision: 1 });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('no-prior-failure'),
    )).toMatchObject({
      revision: 1,
      current: completeState('saved-after-no-prior-failure'),
      quarantined: [expect.objectContaining({
        revision: 3,
        value: corruptCurrent,
      })],
    });

    const validCurrent = completeState('valid-current');
    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('invalid-prior'),
      {
        storageSchemaVersion: 1,
        workspaceId: 'invalid-prior',
        revision: 5,
        current: validCurrent,
        lastValid: { revision: 'invalid', state: null },
        quarantined: [],
      },
    );
    await expect(store.load({
      workspaceId: 'invalid-prior',
      fallback: completeState('fallback'),
    })).resolves.toEqual({
      ok: true,
      revision: 5,
      state: validCurrent,
      diagnostics: [],
    });

    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('no-prior'),
      {
        storageSchemaVersion: 1,
        workspaceId: 'no-prior',
        revision: 3,
        current: corruptCurrent,
        quarantined: [],
      },
    );
    const noPriorFallback = completeState('no-prior-fallback');
    const noPrior = await store.load({ workspaceId: 'no-prior', fallback: noPriorFallback });
    expect(noPrior).toMatchObject({
      revision: null,
      state: noPriorFallback,
      diagnostics: [expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED',
      })],
    });
    const stableBootstrapBytes = indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('no-prior'),
    );
    expect(stableBootstrapBytes).toMatchObject({
      storageSchemaVersion: 1,
      workspaceId: 'no-prior',
      recovery: 'bootstrap',
      corruptRevision: 3,
    });
    expect(stableBootstrapBytes).not.toHaveProperty('revision');
    expect(stableBootstrapBytes).not.toHaveProperty('current');
    const secondFallback = completeState('second-fallback');
    await expect(store.load({
      workspaceId: 'no-prior',
      fallback: secondFallback,
    })).resolves.toMatchObject({
      revision: null,
      state: secondFallback,
      diagnostics: [expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED',
      })],
    });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('no-prior'),
    )).toEqual(stableBootstrapBytes);

    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('legacy-cas'),
      {
        storageSchemaVersion: 0,
        workspaceId: 'legacy-cas',
        revision: 4,
        state: completeState('legacy-cas'),
      },
    );
    await expect(store.save({
      workspaceId: 'legacy-cas',
      expectedRevision: null,
      state: completeState('legacy-overwrite'),
    })).resolves.toMatchObject({
      ok: false,
      revision: 4,
      diagnostics: [expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT',
      })],
    });
    await expect(store.save({
      workspaceId: 'legacy-cas',
      expectedRevision: 4,
      state: completeState('legacy-overwrite'),
    })).resolves.toEqual({ ok: true, revision: 5 });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('legacy-cas'),
    )).toMatchObject({
      revision: 5,
      current: completeState('legacy-overwrite'),
      lastValid: { revision: 4, state: completeState('legacy-cas') },
    });

    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('corrupt-cas'),
      {
        storageSchemaVersion: 1,
        workspaceId: 'corrupt-cas',
        revision: 8,
        current: corruptCurrent,
        lastValid: { revision: 7, state: lastValid },
        quarantined: [],
      },
    );
    await expect(store.save({
      workspaceId: 'corrupt-cas',
      expectedRevision: null,
      state: completeState('corrupt-overwrite'),
    })).resolves.toMatchObject({ ok: false, revision: 7 });
    await expect(store.save({
      workspaceId: 'corrupt-cas',
      expectedRevision: 7,
      state: completeState('corrupt-overwrite'),
    })).resolves.toEqual({ ok: true, revision: 8 });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('corrupt-cas'),
    )).toMatchObject({
      revision: 8,
      current: completeState('corrupt-overwrite'),
      lastValid: { revision: 7, state: lastValid },
      quarantined: [expect.objectContaining({
        revision: 8,
        value: corruptCurrent,
      })],
    });

    const exhaustedBytes = {
      storageSchemaVersion: 1,
      workspaceId: 'exhausted',
      revision: Number.MAX_SAFE_INTEGER,
      current: completeState('exhausted'),
      quarantined: [],
    };
    indexedDB.seed(
      constants.databaseName,
      constants.databaseVersion,
      constants.objectStoreName,
      workspaceKey('exhausted'),
      exhaustedBytes,
    );
    await expect(store.save({
      workspaceId: 'exhausted',
      expectedRevision: Number.MAX_SAFE_INTEGER,
      state: completeState('exhausted-next'),
    })).resolves.toMatchObject({
      ok: false,
      revision: Number.MAX_SAFE_INTEGER,
      diagnostics: [expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_REVISION_EXHAUSTED',
        safeDetails: expect.objectContaining({
          retryable: false,
          action: 'export-and-reset-workspace',
        }),
      })],
    });
    expect(indexedDB.readRaw(
      constants.databaseName,
      constants.objectStoreName,
      workspaceKey('exhausted'),
    )).toEqual(exhaustedBytes);

    const transientIndexedDB = indexedDbDouble();
    const upgradeIndexedDB = indexedDbDouble();
    upgradeIndexedDB.failNextUpgrade();
    const upgradeStore = createStore({ indexedDB: upgradeIndexedDB.factory });
    const upgradeFallback = completeState('upgrade-retry');
    await expect(upgradeStore.load({
      workspaceId: 'upgrade-retry',
      fallback: upgradeFallback,
    })).resolves.toMatchObject({
      revision: null,
      state: upgradeFallback,
      diagnostics: [expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED',
      })],
    });
    await expect(upgradeStore.load({
      workspaceId: 'upgrade-retry',
      fallback: upgradeFallback,
    })).resolves.toEqual({
      ok: true,
      revision: null,
      state: upgradeFallback,
      diagnostics: [],
    });
    await upgradeStore.close();
    transientIndexedDB.failNextOpen();
    const transientStore = createStore({ indexedDB: transientIndexedDB.factory });
    const transientFallback = completeState('transient');
    await expect(transientStore.load({
      workspaceId: 'transient',
      fallback: transientFallback,
    })).resolves.toMatchObject({
      revision: null,
      state: transientFallback,
      diagnostics: [expect.objectContaining({
        code: 'DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED',
      })],
    });
    await expect(transientStore.load({
      workspaceId: 'transient',
      fallback: transientFallback,
    })).resolves.toEqual({
      ok: true,
      revision: null,
      state: transientFallback,
      diagnostics: [],
    });
    await transientStore.close();
    await store.close();
  });
});
