import type { WorkflowDesign } from './workflowDesign.js';
import { WorkflowDesignValidationError, defineWorkflowDesign } from './workflowDesign.js';
import { encodeWorkflowDesignStorageKey } from './workflowDesignStorageIdentity.js';
/**
 * `Promise.withResolvers`, file-locally, because this module is bundled into runtimes BELOW the
 * version that has it.
 *
 * ⛔ V8 12.0 / Node 22.0 / Chrome 119. This IndexedDB code is browser code: anything that imports it
 * reaches `dist/extension.browser.js` or `assets/playground/app.js`, both of which esbuild builds at
 * `target: chrome102` (see `workflow-designer-vscode/scripts/build.mjs`). esbuild lowers
 * SYNTAX to a target, never runtime APIs, so the built-in would have arrived on a floor-era web host
 * as a `TypeError` at first store open rather than as a build error. Eight lines of local code make
 * the declared floor true.
 *
 * ⚠️ NOT a global polyfill, and deliberately not a shared module either. Assigning
 * `Promise.withResolvers` onto the `Promise` intrinsic from inside a library is a side effect on the
 * embedder's realm — in a VS Code web host that realm is shared with every other extension. And this
 * package would need a NEW dependency edge to import the identical helper that
 * `workflow-designer-mcp/src/deferred.ts` and `workflow-designer-core/src/jsonataEvaluator.ts`
 * already hold; a ten-line function is not worth coupling two packages that do not otherwise depend
 * on each other. `scripts/lib/browserTargetApis.mjs` is the gate that keeps the built-in from
 * returning here, which is what actually makes the duplication safe.
 */
const deferred = <T>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
} => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((settle, fail) => { resolve = settle; reject = fail; });
  return { promise, resolve, reject };
};

export const WORKFLOW_DESIGN_INDEXED_DB_NAME = 'hexasync-workflow-designer' as const;
export const WORKFLOW_DESIGN_INDEXED_DB_VERSION = 1 as const;
export const WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME = 'workflow-designs' as const;

export type DesignStoreOperation = 'load' | 'save' | 'delete' | 'close';

export type DesignStoreErrorCode =
  | 'DESIGN_STORE_CLOSED'
  | 'DESIGN_STORE_HOST_FAILED'
  | 'DESIGN_STORE_INDEXEDDB_UNAVAILABLE'
  | 'DESIGN_STORE_OPEN_FAILED'
  | 'DESIGN_STORE_TRANSACTION_FAILED'
  | 'DESIGN_STORE_REQUEST_FAILED'
  | 'DESIGN_STORE_STORED_DESIGN_INVALID'
  | 'DESIGN_STORE_STORED_PATH_MISMATCH';

/** A stable persistence-boundary failure retaining the underlying platform or validation cause. */
export class DesignStoreError extends Error {
  override readonly cause: unknown;

  constructor(
    readonly code: DesignStoreErrorCode,
    readonly operation: DesignStoreOperation,
    message: string,
    cause: unknown,
  ) {
    super(message, { cause });
    this.name = 'DesignStoreError';
    this.cause = cause;
  }
}

export interface DesignStore {
  load(workflowPath: readonly string[]): Promise<WorkflowDesign | undefined>;
  save(workflowPath: readonly string[], design: WorkflowDesign): Promise<void>;
  delete(workflowPath: readonly string[]): Promise<void>;
  close(): Promise<void>;
}

export interface HostDesignStoreAdapter {
  load(key: string): Promise<unknown>;
  save(key: string, design: WorkflowDesign): Promise<void>;
  delete(key: string): Promise<void>;
  close?(): void | Promise<void>;
}

export type DesignStoreIndexedDbTransactionMode = 'readonly' | 'readwrite';
export type DesignStoreIndexedDbEventHandler = ((event: never) => unknown) | null;

export interface DesignStoreIndexedDbRequest {
  result?: unknown;
  error?: unknown;
  onsuccess: DesignStoreIndexedDbEventHandler;
  onerror: DesignStoreIndexedDbEventHandler;
}

export interface DesignStoreIndexedDbObjectStore {
  get(key: string): DesignStoreIndexedDbRequest;
  put(value: unknown, key?: string): DesignStoreIndexedDbRequest;
  delete(key: string): DesignStoreIndexedDbRequest;
}

export interface DesignStoreIndexedDbTransaction {
  error?: unknown;
  oncomplete: DesignStoreIndexedDbEventHandler;
  onerror: DesignStoreIndexedDbEventHandler;
  onabort: DesignStoreIndexedDbEventHandler;
  objectStore(name: string): DesignStoreIndexedDbObjectStore;
  abort(): void;
}

export interface DesignStoreIndexedDbDatabase {
  readonly objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string): unknown;
  transaction(
    name: string,
    mode: DesignStoreIndexedDbTransactionMode,
  ): DesignStoreIndexedDbTransaction;
  close(): void;
}

export interface DesignStoreIndexedDbOpenRequest extends DesignStoreIndexedDbRequest {
  result?: DesignStoreIndexedDbDatabase;
  onupgradeneeded: DesignStoreIndexedDbEventHandler;
  onblocked: DesignStoreIndexedDbEventHandler;
}

export interface DesignStoreIndexedDbFactory {
  open(name: string, version?: number): DesignStoreIndexedDbOpenRequest;
}

export interface IndexedDbDesignStoreOptions {
  readonly indexedDB?: DesignStoreIndexedDbFactory;
}

const closedError = (operation: DesignStoreOperation): DesignStoreError => {
  const cause = new Error('Design store is closed.');
  return new DesignStoreError(
    'DESIGN_STORE_CLOSED',
    operation,
    'The design store is closed.',
    cause,
  );
};

const assertMatchingDesignPath = (key: string, design: WorkflowDesign): void => {
  if (encodeWorkflowDesignStorageKey(design.workflowPath) === key) return;
  throw new WorkflowDesignValidationError(
    'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
    '$["workflowPath"]',
    'WorkflowDesign workflow path must match the store workflow path.',
  );
};

const snapshotForSave = (
  workflowPath: readonly string[],
  design: WorkflowDesign,
): Readonly<{ key: string; design: WorkflowDesign }> => {
  const key = encodeWorkflowDesignStorageKey(workflowPath);
  const snapshot = defineWorkflowDesign(design);
  assertMatchingDesignPath(key, snapshot);
  return { key, design: snapshot };
};

const snapshotFromStored = (key: string, stored: unknown): WorkflowDesign => {
  let snapshot: WorkflowDesign;
  try {
    snapshot = defineWorkflowDesign(stored);
  } catch (cause) {
    throw new DesignStoreError(
      'DESIGN_STORE_STORED_DESIGN_INVALID',
      'load',
      'Stored WorkflowDesign is invalid.',
      cause,
    );
  }
  if (encodeWorkflowDesignStorageKey(snapshot.workflowPath) !== key) {
    throw new DesignStoreError(
      'DESIGN_STORE_STORED_PATH_MISMATCH',
      'load',
      'Stored WorkflowDesign path does not match its storage key.',
      new WorkflowDesignValidationError(
        'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
        '$["workflowPath"]',
        'Stored WorkflowDesign path does not match the requested workflow path.',
      ),
    );
  }
  return snapshot;
};

const hostFailure = (
  operation: DesignStoreOperation,
  cause: unknown,
): DesignStoreError => new DesignStoreError(
  'DESIGN_STORE_HOST_FAILED',
  operation,
  `Host design store ${operation} failed.`,
  cause,
);

const invokeHost = async <T>(
  operation: DesignStoreOperation,
  invoke: () => T | Promise<T>,
): Promise<T> => {
  try {
    return await invoke();
  } catch (cause) {
    throw hostFailure(operation, cause);
  }
};

export const createHostDesignStore = (adapter: HostDesignStoreAdapter): DesignStore => {
  let closed = false;
  let closePromise: Promise<void> | undefined;

  const assertOpen = (operation: DesignStoreOperation): void => {
    if (closed) throw closedError(operation);
  };

  return {
    async load(workflowPath) {
      assertOpen('load');
      const key = encodeWorkflowDesignStorageKey(workflowPath);
      const stored = await invokeHost('load', () => adapter.load(key));
      return stored === undefined ? undefined : snapshotFromStored(key, stored);
    },
    async save(workflowPath, design) {
      assertOpen('save');
      const snapshot = snapshotForSave(workflowPath, design);
      await invokeHost('save', () => adapter.save(snapshot.key, snapshot.design));
    },
    async delete(workflowPath) {
      assertOpen('delete');
      const key = encodeWorkflowDesignStorageKey(workflowPath);
      await invokeHost('delete', () => adapter.delete(key));
    },
    close() {
      if (closePromise !== undefined) return closePromise;
      closed = true;
      const completion = deferred<void>();
      closePromise = completion.promise;
      try {
        const hostClose = adapter.close?.();
        if (hostClose === closePromise) {
          completion.resolve();
        } else {
          void Promise.resolve(hostClose).then(
            completion.resolve,
            cause => completion.reject(hostFailure('close', cause)),
          );
        }
      } catch (cause) {
        completion.reject(hostFailure('close', cause));
      }
      return closePromise;
    },
  };
};

export const createMemoryDesignStore = (): DesignStore => {
  const entries = new Map<string, WorkflowDesign>();
  let closed = false;
  let closePromise: Promise<void> | undefined;

  const assertOpen = (operation: DesignStoreOperation): void => {
    if (closed) throw closedError(operation);
  };

  return {
    async load(workflowPath) {
      assertOpen('load');
      const key = encodeWorkflowDesignStorageKey(workflowPath);
      const stored = entries.get(key);
      return stored === undefined ? undefined : defineWorkflowDesign(stored);
    },
    async save(workflowPath, design) {
      assertOpen('save');
      const snapshot = snapshotForSave(workflowPath, design);
      entries.set(snapshot.key, snapshot.design);
    },
    async delete(workflowPath) {
      assertOpen('delete');
      const key = encodeWorkflowDesignStorageKey(workflowPath);
      entries.delete(key);
    },
    close() {
      if (closePromise !== undefined) return closePromise;
      closed = true;
      entries.clear();
      closePromise = Promise.resolve();
      return closePromise;
    },
  };
};

type OpenFailure = Readonly<{
  readonly kind: 'unavailable' | 'open' | 'closed';
  readonly cause: unknown;
}>;

const eventCause = (candidate: unknown, fallback: string): unknown =>
  candidate ?? new Error(fallback);

export const createIndexedDbDesignStore = (
  options: IndexedDbDesignStoreOptions = {},
): DesignStore => {
  let closed = false;
  let database: DesignStoreIndexedDbDatabase | undefined;
  let pendingOpen: Promise<DesignStoreIndexedDbDatabase> | undefined;
  let closePromise: Promise<void> | undefined;

  const openDatabase = (): Promise<DesignStoreIndexedDbDatabase> => {
    if (closed) return Promise.reject({ kind: 'closed', cause: new Error('Design store is closed.') } satisfies OpenFailure);
    if (database !== undefined) return Promise.resolve(database);
    if (pendingOpen !== undefined) return pendingOpen;

    const opening = deferred<DesignStoreIndexedDbDatabase>();
    pendingOpen = opening.promise;
    /**
     * ⛔ A FAILED OPEN MUST NOT BE CACHED — `pendingOpen` is a de-duplicator, not a verdict.
     *
     * `openDatabase` short-circuits on `pendingOpen !== undefined`, and nothing used to clear it on the
     * reject paths. One `onblocked` (another tab still holding the old version — the textbook TRANSIENT
     * IndexedDB failure) or one cold-start `onerror` therefore bricked design persistence for the whole
     * lifetime of the store: every later load, save and delete replayed the same rejected promise and
     * `factory.open` was never called again. It also quietly falsified the lazy-ambient-lookup comment
     * below, because a first miss on `globalThis.indexedDB` was cached away even after a factory
     * appeared. Clearing it on rejection restores both: the next call retries, a successful open still
     * resolves once and is then served from `database`.
     */
    void opening.promise.catch(() => {
      if (pendingOpen === opening.promise) pendingOpen = undefined;
    });
    let factory: DesignStoreIndexedDbFactory | undefined;
    try {
      factory = options.indexedDB;
      if (factory === undefined) {
        // This structural view avoids a DOM-library dependency while preserving lazy ambient lookup.
        const ambient = globalThis as unknown as { indexedDB?: DesignStoreIndexedDbFactory };
        factory = ambient.indexedDB;
      }
    } catch (cause) {
      opening.reject({ kind: 'unavailable', cause } satisfies OpenFailure);
      return pendingOpen;
    }
    if (factory === undefined || typeof factory.open !== 'function') {
      opening.reject({
        kind: 'unavailable',
        cause: new Error('IndexedDB is unavailable.'),
      } satisfies OpenFailure);
      return pendingOpen;
    }

    let request: DesignStoreIndexedDbOpenRequest;
    try {
      request = factory.open(WORKFLOW_DESIGN_INDEXED_DB_NAME, WORKFLOW_DESIGN_INDEXED_DB_VERSION);
    } catch (cause) {
      opening.reject({ kind: 'open', cause } satisfies OpenFailure);
      return pendingOpen;
    }

    let upgradeCause: unknown;
    let openRejected = false;
    request.onupgradeneeded = () => {
      try {
        const opened = request.result;
        if (opened === undefined) throw new Error('IndexedDB upgrade produced no database.');
        if (!opened.objectStoreNames.contains(WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME)) {
          opened.createObjectStore(WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME);
        }
      } catch (cause) {
        upgradeCause = cause;
      }
    };
    request.onerror = () => {
      openRejected = true;
      opening.reject({
        kind: closed ? 'closed' : 'open',
        cause: closed
          ? new Error('Design store was closed while IndexedDB was opening.')
          : eventCause(request.error, 'IndexedDB open request failed.'),
      } satisfies OpenFailure);
    };
    request.onblocked = () => {
      openRejected = true;
      opening.reject({
        kind: closed ? 'closed' : 'open',
        cause: closed
          ? new Error('Design store was closed while IndexedDB was opening.')
          : eventCause(request.error, 'IndexedDB open request was blocked.'),
      } satisfies OpenFailure);
    };
    request.onsuccess = () => {
      const opened = request.result;
      if (opened === undefined) {
        opening.reject({
          kind: 'open',
          cause: new Error('IndexedDB open request produced no database.'),
        } satisfies OpenFailure);
        return;
      }
      if (openRejected) {
        opened.close();
        return;
      }
      if (closed) {
        opened.close();
        opening.reject({
          kind: 'closed',
          cause: new Error('Design store was closed while IndexedDB was opening.'),
        } satisfies OpenFailure);
        return;
      }
      if (upgradeCause !== undefined) {
        opened.close();
        opening.reject({ kind: 'open', cause: upgradeCause } satisfies OpenFailure);
        return;
      }
      database = opened;
      opening.resolve(opened);
    };
    return pendingOpen;
  };

  const databaseFor = async (
    operation: DesignStoreOperation,
  ): Promise<DesignStoreIndexedDbDatabase> => {
    if (closed) throw closedError(operation);
    try {
      return await openDatabase();
    } catch (failure) {
      const known = failure as Partial<OpenFailure>;
      // ⚠️ The known kind wins over a racing `close()`. `|| closed` used to come first, so a genuine,
      // deterministic `unavailable`/`open` failure was relabelled DESIGN_STORE_CLOSED and its real
      // cause discarded in favour of a synthetic "store is closed" error, pushing a reportable storage
      // defect into the branch callers treat as expected teardown.
      if (known.kind === 'closed' || (closed && known.kind === undefined)) {
        throw closedError(operation);
      }
      if (known.kind === 'unavailable') {
        throw new DesignStoreError(
          'DESIGN_STORE_INDEXEDDB_UNAVAILABLE',
          operation,
          'IndexedDB is unavailable.',
          known.cause,
        );
      }
      throw new DesignStoreError(
        'DESIGN_STORE_OPEN_FAILED',
        operation,
        'IndexedDB database could not be opened.',
        known.cause ?? failure,
      );
    }
  };

  const transact = async (
    operation: DesignStoreOperation,
    mode: DesignStoreIndexedDbTransactionMode,
    issueRequest: (store: DesignStoreIndexedDbObjectStore) => DesignStoreIndexedDbRequest,
  ): Promise<unknown> => {
    const opened = await databaseFor(operation);
    if (closed) throw closedError(operation);

    let transaction: DesignStoreIndexedDbTransaction;
    try {
      transaction = opened.transaction(WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME, mode);
    } catch (cause) {
      throw new DesignStoreError(
        'DESIGN_STORE_TRANSACTION_FAILED',
        operation,
        'IndexedDB transaction could not be started.',
        cause,
      );
    }

    const completion = deferred<unknown>();
    let requestResult: unknown;
    let requestCause: unknown;
    let transactionCause: unknown;
    let settled = false;

    const rejectOnce = (error: DesignStoreError): void => {
      if (settled) return;
      settled = true;
      completion.reject(error);
    };
    transaction.oncomplete = () => {
      if (settled) return;
      /**
       * ⛔ FAIL CLOSED: `requestCause` IS EVIDENCE, AND IT USED TO BE RECORDED AND NEVER ASSERTED.
       *
       * `request.onerror` stores the cause; only `onabort` ever read it. A transaction that completes
       * after a request error therefore RESOLVED — `save()` answered success for a `put` that never
       * landed, and `load()` answered `undefined`, i.e. "no stored design", so the caller rebuilt a
       * blank design and overwrote the real one on the next save. A browser's own IndexedDB aborts on
       * an unprevented request error, but `IndexedDbDesignStoreOptions.indexedDB` is a public,
       * exported host seam, and nothing else held this invariant for the hosts that use it.
       */
      if (requestCause !== undefined) {
        settled = true;
        completion.reject(new DesignStoreError(
          'DESIGN_STORE_REQUEST_FAILED',
          operation,
          'IndexedDB request failed.',
          requestCause,
        ));
        return;
      }
      settled = true;
      completion.resolve(requestResult);
    };
    transaction.onerror = () => {
      transactionCause = eventCause(transaction.error, 'IndexedDB transaction failed.');
    };
    transaction.onabort = () => {
      if (requestCause !== undefined) {
        rejectOnce(new DesignStoreError(
          'DESIGN_STORE_REQUEST_FAILED',
          operation,
          'IndexedDB request failed.',
          requestCause,
        ));
        return;
      }
      rejectOnce(new DesignStoreError(
        'DESIGN_STORE_TRANSACTION_FAILED',
        operation,
        'IndexedDB transaction failed.',
        transactionCause ?? eventCause(transaction.error, 'IndexedDB transaction was aborted.'),
      ));
    };

    let request: DesignStoreIndexedDbRequest;
    try {
      request = issueRequest(transaction.objectStore(WORKFLOW_DESIGN_INDEXED_DB_OBJECT_STORE_NAME));
    } catch (cause) {
      requestCause = cause;
      try {
        transaction.abort();
      } catch {
        // The synchronous request cause remains the deterministic failure.
      }
      rejectOnce(new DesignStoreError(
        'DESIGN_STORE_REQUEST_FAILED',
        operation,
        'IndexedDB request could not be issued.',
        cause,
      ));
      return completion.promise;
    }
    request.onsuccess = () => {
      requestResult = request.result;
    };
    request.onerror = () => {
      requestCause = eventCause(request.error, 'IndexedDB request failed.');
    };
    return completion.promise;
  };

  return {
    async load(workflowPath) {
      if (closed) throw closedError('load');
      const key = encodeWorkflowDesignStorageKey(workflowPath);
      const stored = await transact('load', 'readonly', store => store.get(key));
      if (stored === undefined) return undefined;

      return snapshotFromStored(key, stored);
    },
    async save(workflowPath, design) {
      if (closed) throw closedError('save');
      const snapshot = snapshotForSave(workflowPath, design);
      await transact('save', 'readwrite', store => store.put(snapshot.design, snapshot.key));
    },
    async delete(workflowPath) {
      if (closed) throw closedError('delete');
      const key = encodeWorkflowDesignStorageKey(workflowPath);
      await transact('delete', 'readwrite', store => store.delete(key));
    },
    close() {
      if (closePromise !== undefined) return closePromise;
      closed = true;
      if (database !== undefined) {
        database.close();
        database = undefined;
      }
      closePromise = Promise.resolve();
      return closePromise;
    },
  };
};
