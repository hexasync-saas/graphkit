import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  defineWorkflowDesign,
  compileDesignerProfile,
  resolveWorkflowIdentities,
  type DesignerDiagnostic,
  type DesignerProfile,
  type DesignerProfileJsonObject,
  type DesignerProfileJsonValue,
  type WorkflowDefinition,
  type WorkflowDesign,
} from '@beehexa/workflow-designer-core';
import { cloneOwned, isObject } from './ownedData.js';
import type { PlaygroundSampleStep } from './sampleWorkflowComposition.js';
import type {
  PlaygroundWorkspaceHistorySession,
  PlaygroundWorkspaceHistoryView,
} from './workspaceHistory.js';
import { historyPersistenceControls } from './workspaceSessionCoordination.js';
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

export const PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION = 1 as const;
export const PLAYGROUND_LOCAL_INDEXED_DB_NAME = 'workflow-designer-playground' as const;
export const PLAYGROUND_LOCAL_INDEXED_DB_VERSION = 1 as const;
export const PLAYGROUND_LOCAL_INDEXED_DB_OBJECT_STORE_NAME = 'profile-workspaces' as const;

const EMPTY_DIAGNOSTICS: readonly PlaygroundLocalStorageDiagnostic[] = Object.freeze([]);
const MAX_QUARANTINE_ENTRIES = 16;

export interface PlaygroundLocalWorkspaceActive<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly profile: DesignerProfile;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
}

export interface PlaygroundLocalProfileDraft {
  readonly id: string;
  readonly profile: DesignerProfile;
}

export interface PlaygroundRecentImport {
  readonly id: string;
  readonly kind: 'profile' | 'sample';
  readonly value: DesignerProfileJsonObject;
}

export interface PlaygroundLocalSampleWorkflow<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly id: string;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
}

export interface PlaygroundLocalFilesystemHandle {
  readonly id: string;
  readonly handle: unknown;
}

export interface PlaygroundLocalWorkspaceState<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly active: PlaygroundLocalWorkspaceActive<TStep>;
  readonly profileDrafts: readonly PlaygroundLocalProfileDraft[];
  readonly recentImports: readonly PlaygroundRecentImport[];
  readonly sampleWorkflows: readonly PlaygroundLocalSampleWorkflow<TStep>[];
  readonly filesystemHandles: readonly PlaygroundLocalFilesystemHandle[];
}

export type PlaygroundLocalStorageDiagnostic = Readonly<
  Omit<DesignerDiagnostic, 'phase' | 'severity'> & {
    readonly phase: 'compatibility';
    readonly severity: DesignerDiagnostic['severity'] | 'info';
  }
>;

export type PlaygroundLocalWorkspaceLoadResult<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> = Readonly<{
  readonly ok: true;
  readonly revision: number | null;
  readonly state: PlaygroundLocalWorkspaceState<TStep>;
  readonly diagnostics: readonly PlaygroundLocalStorageDiagnostic[];
}>;

export type PlaygroundLocalWorkspaceSaveResult =
  | Readonly<{ readonly ok: true; readonly revision: number }>
  | Readonly<{
      readonly ok: false;
      readonly revision: number | null;
      readonly diagnostics: readonly PlaygroundLocalStorageDiagnostic[];
    }>;

export interface ProfileWorkspaceStore<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly load: (input: Readonly<{
    readonly workspaceId: string;
    readonly fallback: PlaygroundLocalWorkspaceState<TStep>;
  }>) => Promise<PlaygroundLocalWorkspaceLoadResult<TStep>>;
  readonly save: (input: Readonly<{
    readonly workspaceId: string;
    readonly expectedRevision: number | null;
    readonly state: PlaygroundLocalWorkspaceState<TStep>;
  }>) => Promise<PlaygroundLocalWorkspaceSaveResult>;
  readonly close: () => Promise<void>;
}

export type PlaygroundLocalIndexedDbEventHandler = ((event: unknown) => unknown) | null;

export interface PlaygroundLocalIndexedDbRequest {
  result?: unknown;
  error?: unknown;
  onsuccess: PlaygroundLocalIndexedDbEventHandler;
  onerror: PlaygroundLocalIndexedDbEventHandler;
}

export interface PlaygroundLocalIndexedDbObjectStore {
  get(key: string): PlaygroundLocalIndexedDbRequest;
  put(value: unknown, key?: string): PlaygroundLocalIndexedDbRequest;
  delete(key: string): PlaygroundLocalIndexedDbRequest;
}

export interface PlaygroundLocalIndexedDbTransaction {
  error?: unknown;
  oncomplete: PlaygroundLocalIndexedDbEventHandler;
  onerror: PlaygroundLocalIndexedDbEventHandler;
  onabort: PlaygroundLocalIndexedDbEventHandler;
  objectStore(name: string): PlaygroundLocalIndexedDbObjectStore;
  abort(): void;
}

export interface PlaygroundLocalIndexedDbDatabase {
  readonly objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string): unknown;
  transaction(
    name: string,
    mode: 'readonly' | 'readwrite',
  ): PlaygroundLocalIndexedDbTransaction;
  close(): void;
}

export interface PlaygroundLocalIndexedDbOpenRequest extends PlaygroundLocalIndexedDbRequest {
  result?: PlaygroundLocalIndexedDbDatabase;
  readonly transaction?: PlaygroundLocalIndexedDbTransaction;
  onupgradeneeded: PlaygroundLocalIndexedDbEventHandler;
  onblocked: PlaygroundLocalIndexedDbEventHandler;
}

export interface PlaygroundLocalIndexedDbFactory {
  open(name: string, version?: number): PlaygroundLocalIndexedDbOpenRequest;
}

export interface IndexedDbProfileWorkspaceStoreOptions {
  readonly indexedDB?: PlaygroundLocalIndexedDbFactory;
}

export interface PlaygroundLocalPersistenceView<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly durableRevision: number | null;
  readonly state: PlaygroundLocalWorkspaceState<TStep>;
  readonly dirty: boolean;
  readonly diagnostics: readonly PlaygroundLocalStorageDiagnostic[];
}

export interface PlaygroundLocalPersistenceSession<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly getView: () => PlaygroundLocalPersistenceView<TStep>;
  readonly setProfileDraft: (
    id: string,
    profile: DesignerProfile,
  ) => Promise<PlaygroundLocalPersistenceView<TStep>>;
  readonly rememberImport: (
    id: string,
    kind: 'profile' | 'sample',
    value: DesignerProfileJsonObject,
  ) => Promise<PlaygroundLocalPersistenceView<TStep>>;
  readonly saveSampleWorkflow: (
    id: string,
    workflow: WorkflowDefinition<TStep>,
    design: WorkflowDesign,
  ) => Promise<PlaygroundLocalPersistenceView<TStep>>;
  readonly rememberFilesystemHandle: (
    id: string,
    handle: unknown,
  ) => Promise<PlaygroundLocalPersistenceView<TStep>>;
  readonly flush: () => Promise<PlaygroundLocalPersistenceView<TStep>>;
  readonly dispose: () => Promise<void>;
}

export interface CreatePlaygroundLocalPersistenceSessionOptions<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly workspaceId: string;
  readonly store: ProfileWorkspaceStore<TStep>;
  readonly historySession: PlaygroundWorkspaceHistorySession<TStep>;
  readonly fallback: PlaygroundLocalWorkspaceState<TStep>;
}

type Severity = PlaygroundLocalStorageDiagnostic['severity'];

const diagnostic = (
  code: string,
  severity: Severity,
  safeMessage: string,
  sourcePath: readonly string[],
  safeDetails: Readonly<Record<string, DesignerProfileJsonValue>>,
): PlaygroundLocalStorageDiagnostic => Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: `designer:local-workspace:${JSON.stringify([code, sourcePath, safeDetails])}`,
  code,
  severity,
  phase: 'compatibility',
  workflowPath: Object.freeze([]),
  sourcePath: Object.freeze([...sourcePath]),
  safeMessage,
  safeDetails,
});

const storageDiagnostic = (
  code: string,
  workspaceId: string,
  retainedRevision: number | null,
  safeMessage: string,
  sourcePath: readonly string[] = Object.freeze(['$']),
): PlaygroundLocalStorageDiagnostic => diagnostic(
  code,
  'error',
  safeMessage,
  sourcePath,
  Object.freeze({ workspaceId, retainedRevision, retryable: true }),
);

const inputDiagnostic = (
  workspaceId: string,
  safeMessage = 'The local workspace contains unsupported or invalid data.',
): PlaygroundLocalStorageDiagnostic => diagnostic(
  'DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID',
  'error',
  safeMessage,
  Object.freeze(['$']),
  Object.freeze({ workspaceId, retryable: false }),
);

const nonblank = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${label} must be non-blank.`);
  return value;
};

const dataRecord = (value: unknown, label: string): Readonly<Record<string, unknown>> => {
  if (!isObject(value) || Array.isArray(value)) throw new TypeError(`${label} must be a record.`);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError(`${label} must be a plain record.`);
  return value as Readonly<Record<string, unknown>>;
};

const dataValue = (record: Readonly<Record<string, unknown>>, key: string, label: string): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (descriptor === undefined || !descriptor.enumerable || !('value' in descriptor)) {
    throw new TypeError(`${label}.${key} must be an enumerable data property.`);
  }
  return descriptor.value;
};

const arrayValue = (value: unknown, label: string): readonly unknown[] => {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array.`);
  return value;
};


const admitProfile = (value: unknown): DesignerProfile => {
  const source = cloneOwned(value) as DesignerProfile;
  compileDesignerProfile(source);
  return source;
};

const admitJsonObject = (value: unknown): DesignerProfileJsonObject => {
  const root = cloneOwned(value);
  dataRecord(root, 'JSON object');
  const pending: unknown[] = [root];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) throw new TypeError('JSON numbers must be finite.');
      continue;
    }
    if (!isObject(current)) throw new TypeError('recent import values must contain JSON data only.');
    if (Array.isArray(current)) {
      pending.push(...current);
    } else {
      pending.push(...Object.values(current));
    }
  }
  return root as DesignerProfileJsonObject;
};

type AdmittedWorkflow<TStep extends PlaygroundSampleStep> = Readonly<{
  readonly workflow: WorkflowDefinition<TStep>;
  readonly paths: readonly (readonly string[])[];
}>;

const admitWorkflow = <TStep extends PlaygroundSampleStep>(
  value: unknown,
): AdmittedWorkflow<TStep> => {
  const workflow = cloneOwned(value) as WorkflowDefinition<TStep>;
  const result = resolveWorkflowIdentities(workflow);
  if (!result.ok) throw new TypeError('workflow identities are invalid.');
  const paths: Array<readonly string[]> = [];
  const pending = [result.value];
  while (pending.length > 0) {
    const scope = pending.pop()!;
    const source = dataRecord(scope.source, 'workflow');
    nonblank(dataValue(source, 'name', 'workflow'), 'workflow.name');
    paths.push(Object.freeze([...scope.path]));
    pending.push(...scope.subWorkflows);
  }
  return Object.freeze({ workflow, paths: Object.freeze(paths) });
};

const admitWorkflowDesign = <TStep extends PlaygroundSampleStep>(
  workflowValue: unknown,
  designValue: unknown,
): Readonly<{
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
}> => {
  const admittedWorkflow = admitWorkflow<TStep>(workflowValue);
  const design = defineWorkflowDesign(designValue);
  const pathMatches = admittedWorkflow.paths.some(path =>
    path.length === design.workflowPath.length
    && path.every((segment, index) => segment === design.workflowPath[index]));
  if (!pathMatches) throw new TypeError('workflow and design paths do not match.');
  return Object.freeze({ workflow: admittedWorkflow.workflow, design });
};

const isNativeFilesystemHandle = (value: object): boolean => {
  const host = globalThis as unknown as Readonly<Record<string, unknown>>;
  for (const name of ['FileSystemHandle', 'FileSystemFileHandle', 'FileSystemDirectoryHandle']) {
    const candidate = host[name];
    if (typeof candidate === 'function' && value instanceof candidate) return true;
  }
  return false;
};

const validateHandleMetadata = (value: unknown, active = new WeakSet<object>()): void => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('filesystem handle metadata numbers must be finite.');
    return;
  }
  if (!isObject(value)) throw new TypeError('filesystem handle metadata contains an unsupported value.');
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null && prototype !== Array.prototype) {
    if (isNativeFilesystemHandle(value)) return;
    throw new TypeError('filesystem handle metadata contains an unsupported object.');
  }
  if (active.has(value)) throw new TypeError('filesystem handle metadata must not be cyclic.');
  active.add(value);
  try {
    for (const key of Reflect.ownKeys(value)) {
      if (Array.isArray(value) && key === 'length') continue;
      if (typeof key !== 'string') throw new TypeError('filesystem handle metadata must not contain symbol keys.');
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !descriptor.enumerable) continue;
      if (!('value' in descriptor)) throw new TypeError('filesystem handle metadata must not contain accessors.');
      validateHandleMetadata(descriptor.value, active);
    }
  } finally {
    active.delete(value);
  }
};

const freezeHandleMetadata = (value: unknown, seen = new WeakSet<object>()): void => {
  if (!isObject(value) || seen.has(value)) return;
  seen.add(value);
  const prototype = Object.getPrototypeOf(value);
  if (prototype === Object.prototype || prototype === null || prototype === Array.prototype) {
    for (const key of Reflect.ownKeys(value)) {
      if (Array.isArray(value) && key === 'length') continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor !== undefined && 'value' in descriptor) freezeHandleMetadata(descriptor.value, seen);
    }
  }
  try {
    Object.freeze(value);
  } catch {
    // Browser-native structured-cloneable handles need not be freezable.
  }
};

const cloneFilesystemHandle = (value: unknown): unknown => {
  if (!isObject(value)) throw new TypeError('filesystem handle must be an object.');
  validateHandleMetadata(value);
  const clone = globalThis.structuredClone(value);
  if (!isObject(clone)) throw new TypeError('filesystem handle could not be cloned.');
  freezeHandleMetadata(clone);
  return clone;
};

const uniqueId = (value: unknown, seen: Set<string>, label: string): string => {
  const id = nonblank(value, `${label}.id`);
  if (seen.has(id)) throw new TypeError(`${label}.id must be unique.`);
  seen.add(id);
  return id;
};

const admitWorkspaceState = <TStep extends PlaygroundSampleStep>(
  value: unknown,
): PlaygroundLocalWorkspaceState<TStep> => {
  const root = dataRecord(value, 'workspace');
  const activeRecord = dataRecord(dataValue(root, 'active', 'workspace'), 'workspace.active');
  const activeWorkflow = admitWorkflowDesign<TStep>(
    dataValue(activeRecord, 'workflow', 'workspace.active'),
    dataValue(activeRecord, 'design', 'workspace.active'),
  );
  const active: PlaygroundLocalWorkspaceActive<TStep> = Object.freeze({
    profile: admitProfile(dataValue(activeRecord, 'profile', 'workspace.active')),
    workflow: activeWorkflow.workflow,
    design: activeWorkflow.design,
  });

  const draftIds = new Set<string>();
  const profileDrafts = arrayValue(dataValue(root, 'profileDrafts', 'workspace'), 'workspace.profileDrafts')
    .map((entry, index): PlaygroundLocalProfileDraft => {
      const record = dataRecord(entry, `workspace.profileDrafts[${index}]`);
      return Object.freeze({
        id: uniqueId(dataValue(record, 'id', 'profile draft'), draftIds, 'profile draft'),
        profile: admitProfile(dataValue(record, 'profile', 'profile draft')),
      });
    });

  const importIds = new Set<string>();
  const recentImports = arrayValue(dataValue(root, 'recentImports', 'workspace'), 'workspace.recentImports')
    .map((entry, index): PlaygroundRecentImport => {
      const record = dataRecord(entry, `workspace.recentImports[${index}]`);
      const kind = dataValue(record, 'kind', 'recent import');
      if (kind !== 'profile' && kind !== 'sample') throw new TypeError('recent import kind is invalid.');
      const imported = admitJsonObject(dataValue(record, 'value', 'recent import'));
      return Object.freeze({
        id: uniqueId(dataValue(record, 'id', 'recent import'), importIds, 'recent import'),
        kind,
        value: imported,
      });
    });

  const sampleIds = new Set<string>();
  const sampleWorkflows = arrayValue(dataValue(root, 'sampleWorkflows', 'workspace'), 'workspace.sampleWorkflows')
    .map((entry, index): PlaygroundLocalSampleWorkflow<TStep> => {
      const record = dataRecord(entry, `workspace.sampleWorkflows[${index}]`);
      const admitted = admitWorkflowDesign<TStep>(
        dataValue(record, 'workflow', 'sample workflow'),
        dataValue(record, 'design', 'sample workflow'),
      );
      return Object.freeze({
        id: uniqueId(dataValue(record, 'id', 'sample workflow'), sampleIds, 'sample workflow'),
        workflow: admitted.workflow,
        design: admitted.design,
      });
    });

  const handleIds = new Set<string>();
  const filesystemHandles = arrayValue(dataValue(root, 'filesystemHandles', 'workspace'), 'workspace.filesystemHandles')
    .map((entry, index): PlaygroundLocalFilesystemHandle => {
      const record = dataRecord(entry, `workspace.filesystemHandles[${index}]`);
      return Object.freeze({
        id: uniqueId(dataValue(record, 'id', 'filesystem handle'), handleIds, 'filesystem handle'),
        handle: cloneFilesystemHandle(dataValue(record, 'handle', 'filesystem handle')),
      });
    });

  return Object.freeze({
    active,
    profileDrafts: Object.freeze(profileDrafts),
    recentImports: Object.freeze(recentImports),
    sampleWorkflows: Object.freeze(sampleWorkflows),
    filesystemHandles: Object.freeze(filesystemHandles),
  });
};

type CurrentRecord<TStep extends PlaygroundSampleStep> = Readonly<{
  readonly storageSchemaVersion: 1;
  readonly workspaceId: string;
  readonly revision: number;
  readonly current: PlaygroundLocalWorkspaceState<TStep>;
  readonly lastValid?: Readonly<{
    readonly revision: number;
    readonly state: PlaygroundLocalWorkspaceState<TStep>;
  }>;
  readonly quarantined: readonly unknown[];
}>;

type RecordInspection<TStep extends PlaygroundSampleStep> =
  | Readonly<{ readonly kind: 'empty' }>
  | Readonly<{ readonly kind: 'legacy'; readonly revision: number; readonly state: PlaygroundLocalWorkspaceState<TStep> }>
  | Readonly<{
      readonly kind: 'bootstrap';
      readonly corruptRevision: number | null;
      readonly quarantined: readonly unknown[];
    }>
  | Readonly<{
      readonly kind: 'current';
      readonly record: CurrentRecord<TStep>;
    }>
  | Readonly<{
      readonly kind: 'corrupt';
      readonly corruptRevision: number | null;
      readonly restoredRevision: number | null;
      readonly restoredState: PlaygroundLocalWorkspaceState<TStep> | null;
      readonly quarantined: readonly unknown[];
      readonly rawCurrent: unknown;
    }>;

const validRevision = (value: unknown): value is number =>
  Number.isSafeInteger(value) && typeof value === 'number' && value > 0;

const inspectRecord = <TStep extends PlaygroundSampleStep>(
  stored: unknown,
  workspaceId: string,
): RecordInspection<TStep> => {
  if (stored === undefined) return Object.freeze({ kind: 'empty' });
  let observedRevision: number | null = null;
  try {
    const record = dataRecord(stored, 'stored workspace');
    if (dataValue(record, 'workspaceId', 'stored workspace') !== workspaceId) {
      throw new TypeError('workspace identity mismatch.');
    }
    const schemaVersion = dataValue(record, 'storageSchemaVersion', 'stored workspace');
    const revisionDescriptor = Object.getOwnPropertyDescriptor(record, 'revision');
    if (revisionDescriptor !== undefined && 'value' in revisionDescriptor
      && validRevision(revisionDescriptor.value)) {
      observedRevision = revisionDescriptor.value;
    }
    if (schemaVersion === 0) {
      if (observedRevision === null) throw new TypeError('stored revision is invalid.');
      return Object.freeze({
        kind: 'legacy',
        revision: observedRevision,
        state: admitWorkspaceState<TStep>(dataValue(record, 'state', 'stored workspace')),
      });
    }
    if (schemaVersion !== PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION) {
      throw new TypeError('stored schema version is unsupported.');
    }
    const quarantinedDescriptor = Object.getOwnPropertyDescriptor(record, 'quarantined');
    const quarantined = quarantinedDescriptor !== undefined
      && 'value' in quarantinedDescriptor
      && Array.isArray(quarantinedDescriptor.value)
      ? Object.freeze([...quarantinedDescriptor.value])
      : Object.freeze([]);
    const recoveryDescriptor = Object.getOwnPropertyDescriptor(record, 'recovery');
    if (recoveryDescriptor !== undefined && 'value' in recoveryDescriptor
      && recoveryDescriptor.value === 'bootstrap') {
      const corruptDescriptor = Object.getOwnPropertyDescriptor(record, 'corruptRevision');
      const corruptRevision = corruptDescriptor !== undefined
        && 'value' in corruptDescriptor
        && validRevision(corruptDescriptor.value)
        ? corruptDescriptor.value
        : null;
      return Object.freeze({ kind: 'bootstrap', corruptRevision, quarantined });
    }
    if (observedRevision === null) throw new TypeError('stored revision is invalid.');

    let current: PlaygroundLocalWorkspaceState<TStep> | null = null;
    try {
      current = admitWorkspaceState<TStep>(dataValue(record, 'current', 'stored workspace'));
    } catch {
      current = null;
    }

    let lastValid: CurrentRecord<TStep>['lastValid'];
    const lastValidDescriptor = Object.getOwnPropertyDescriptor(record, 'lastValid');
    if (lastValidDescriptor !== undefined
      && 'value' in lastValidDescriptor
      && lastValidDescriptor.value !== undefined) {
      try {
        const prior = dataRecord(lastValidDescriptor.value, 'stored workspace.lastValid');
        const priorRevision = dataValue(prior, 'revision', 'stored workspace.lastValid');
        if (!validRevision(priorRevision) || priorRevision >= observedRevision) {
          throw new TypeError('stored last-valid revision is invalid.');
        }
        lastValid = Object.freeze({
          revision: priorRevision,
          state: admitWorkspaceState<TStep>(dataValue(prior, 'state', 'stored workspace.lastValid')),
        });
      } catch {
        lastValid = undefined;
      }
    }

    if (current !== null) {
      return Object.freeze({
        kind: 'current',
        record: Object.freeze({
          storageSchemaVersion: PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
          workspaceId,
          revision: observedRevision,
          current,
          ...(lastValid === undefined ? {} : { lastValid }),
          quarantined,
        }),
      });
    }
    return Object.freeze({
      kind: 'corrupt',
      corruptRevision: observedRevision,
      restoredRevision: lastValid?.revision ?? null,
      restoredState: lastValid?.state ?? null,
      quarantined,
      rawCurrent: Object.getOwnPropertyDescriptor(record, 'current')?.value,
    });
  } catch {
    return Object.freeze({
      kind: 'corrupt',
      corruptRevision: observedRevision,
      restoredRevision: null,
      restoredState: null,
      quarantined: Object.freeze([]),
      rawCurrent: stored,
    });
  }
};

type OpenFailure = Readonly<{ readonly kind: 'unavailable' | 'open' | 'closed'; readonly cause: unknown }>;
type TransactionFailure = Readonly<{
  readonly kind: 'transaction' | 'request' | 'commit';
  readonly cause: unknown;
}>;

type TransactionPlan<T> = Readonly<{
  readonly value: T;
  readonly put?: unknown;
}>;
type PersistenceFailureKind = TransactionFailure['kind'] | OpenFailure['kind'];

const causeOr = (value: unknown, message: string): unknown => value ?? new Error(message);

export const createIndexedDbProfileWorkspaceStore = <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  options: IndexedDbProfileWorkspaceStoreOptions = {},
): ProfileWorkspaceStore<TStep> => {
  let closed = false;
  let closing = false;
  let database: PlaygroundLocalIndexedDbDatabase | undefined;
  let pendingOpen: Promise<PlaygroundLocalIndexedDbDatabase> | undefined;
  let operationQueue: Promise<void> = Promise.resolve();
  let closePromise: Promise<void> | undefined;

  const openDatabase = (): Promise<PlaygroundLocalIndexedDbDatabase> => {
    if (closed) return Promise.reject({ kind: 'closed', cause: new Error('Store closed.') } satisfies OpenFailure);
    if (database !== undefined) return Promise.resolve(database);
    if (pendingOpen !== undefined) return pendingOpen;
    const completion = deferred<PlaygroundLocalIndexedDbDatabase>();
    pendingOpen = completion.promise.catch((failure: unknown) => {
      pendingOpen = undefined;
      throw failure;
    });
    let factory: PlaygroundLocalIndexedDbFactory | undefined;
    try {
      factory = options.indexedDB ?? (globalThis as unknown as { indexedDB?: PlaygroundLocalIndexedDbFactory }).indexedDB;
    } catch (cause) {
      completion.reject({ kind: 'unavailable', cause } satisfies OpenFailure);
      return pendingOpen;
    }
    if (factory === undefined || typeof factory.open !== 'function') {
      completion.reject({ kind: 'unavailable', cause: new Error('IndexedDB unavailable.') } satisfies OpenFailure);
      return pendingOpen;
    }
    let request: PlaygroundLocalIndexedDbOpenRequest;
    try {
      request = factory.open(PLAYGROUND_LOCAL_INDEXED_DB_NAME, PLAYGROUND_LOCAL_INDEXED_DB_VERSION);
    } catch (cause) {
      completion.reject({ kind: 'open', cause } satisfies OpenFailure);
      return pendingOpen;
    }
    let upgradeCause: unknown;
    let rejected = false;
    request.onupgradeneeded = () => {
      try {
        const opened = request.result;
        if (opened === undefined) throw new Error('IndexedDB upgrade returned no database.');
        if (!opened.objectStoreNames.contains(PLAYGROUND_LOCAL_INDEXED_DB_OBJECT_STORE_NAME)) {
          opened.createObjectStore(PLAYGROUND_LOCAL_INDEXED_DB_OBJECT_STORE_NAME);
        }
      } catch (cause) {
        upgradeCause = cause;
        rejected = true;
        try {
          request.transaction?.abort();
        } catch {
          // The original upgrade cause remains authoritative.
        }
        completion.reject({ kind: 'open', cause } satisfies OpenFailure);
      }
    };
    request.onerror = () => {
      rejected = true;
      completion.reject({ kind: closed ? 'closed' : 'open', cause: causeOr(request.error, 'IndexedDB open failed.') } satisfies OpenFailure);
    };
    request.onblocked = () => {
      rejected = true;
      completion.reject({ kind: closed ? 'closed' : 'open', cause: causeOr(request.error, 'IndexedDB open blocked.') } satisfies OpenFailure);
    };
    request.onsuccess = () => {
      const opened = request.result;
      if (opened === undefined) {
        completion.reject({ kind: 'open', cause: new Error('IndexedDB open returned no database.') } satisfies OpenFailure);
      } else if (rejected || closed || upgradeCause !== undefined) {
        opened.close();
        completion.reject({ kind: closed ? 'closed' : 'open', cause: upgradeCause ?? new Error('IndexedDB open rejected.') } satisfies OpenFailure);
      } else {
        database = opened;
        completion.resolve(opened);
      }
    };
    return pendingOpen;
  };


  const transactKey = async <T>(
    key: string,
    plan: (stored: unknown) => TransactionPlan<T>,
  ): Promise<T> => {
    let opened: PlaygroundLocalIndexedDbDatabase;
    try {
      opened = await openDatabase();
    } catch (failure) {
      throw failure;
    }
    let transaction: PlaygroundLocalIndexedDbTransaction;
    try {
      transaction = opened.transaction(PLAYGROUND_LOCAL_INDEXED_DB_OBJECT_STORE_NAME, 'readwrite');
    } catch (cause) {
      throw { kind: 'transaction', cause } satisfies TransactionFailure;
    }
    const completion = deferred<T>();
    let planned: TransactionPlan<T> | undefined;
    let requestCause: unknown;
    let transactionCause: unknown;
    let putIssued = false;
    let settled = false;
    const reject = (failure: TransactionFailure): void => {
      if (settled) return;
      settled = true;
      completion.reject(failure);
    };
    transaction.onerror = () => {
      transactionCause = causeOr(transaction.error, 'IndexedDB transaction failed.');
    };
    transaction.onabort = () => reject({
      kind: requestCause !== undefined ? 'request' : putIssued ? 'commit' : 'transaction',
      cause: requestCause ?? transactionCause ?? causeOr(transaction.error, 'IndexedDB transaction aborted.'),
    });
    transaction.oncomplete = () => {
      if (settled) return;
      if (planned === undefined) {
        reject({ kind: 'transaction', cause: new Error('IndexedDB completed without a result.') });
        return;
      }
      settled = true;
      completion.resolve(planned.value);
    };
    let store: PlaygroundLocalIndexedDbObjectStore;
    let getRequest: PlaygroundLocalIndexedDbRequest;
    try {
      store = transaction.objectStore(PLAYGROUND_LOCAL_INDEXED_DB_OBJECT_STORE_NAME);
      getRequest = store.get(key);
    } catch (cause) {
      try { transaction.abort(); } catch { /* deterministic synchronous cause wins */ }
      reject({ kind: 'request', cause });
      return completion.promise;
    }
    getRequest.onerror = () => {
      requestCause = causeOr(getRequest.error, 'IndexedDB read request failed.');
    };
    getRequest.onsuccess = () => {
      try {
        planned = plan(getRequest.result);
        if (planned.put !== undefined) {
          putIssued = true;
          const putRequest = store.put(planned.put, key);
          putRequest.onerror = () => {
            requestCause = causeOr(putRequest.error, 'IndexedDB write request failed.');
          };
        }
      } catch (cause) {
        requestCause = cause;
        try { transaction.abort(); } catch { /* deterministic plan cause wins */ }
        reject({ kind: 'request', cause });
      }
    };
    return completion.promise;
  };

  // Keep every operation ordered even after a preceding failure.
  const serialize = <T>(operation: () => Promise<T>): Promise<T> => {
    const task = operationQueue.then(operation);
    operationQueue = task.then(() => undefined, () => undefined);
    return task;
  };

  const load: ProfileWorkspaceStore<TStep>['load'] = input => {
    let workspaceId = '';
    let fallback: PlaygroundLocalWorkspaceState<TStep>;
    try {
      workspaceId = nonblank(input.workspaceId, 'workspaceId');
      fallback = admitWorkspaceState<TStep>(input.fallback);
    } catch {
      const safeId = typeof input?.workspaceId === 'string' ? input.workspaceId : '';
      return serialize(async () => Object.freeze({
        ok: true,
        revision: null,
        state: input.fallback,
        diagnostics: Object.freeze([inputDiagnostic(safeId)]),
      }));
    }
    if (closing || closed) {
      return serialize(async () => Object.freeze({
        ok: true,
        revision: null,
        state: fallback,
        diagnostics: Object.freeze([storageDiagnostic(
          'DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED', workspaceId, null, 'The local workspace store is closed.',
        )]),
      }));
    }
    return serialize(async () => {
      let usableRevision: number | null = null;
      let usableState = fallback;
      const operation = { kind: 'read' as 'read' | 'migration' | 'quarantine' };
      let corruptRevision: number | null = null;
      try {
        return await transactKey(workspaceKey(workspaceId), stored => {
          const inspection = inspectRecord<TStep>(stored, workspaceId);
          if (inspection.kind === 'empty') {
            return Object.freeze({
              value: Object.freeze({ ok: true, revision: null, state: fallback, diagnostics: EMPTY_DIAGNOSTICS }),
            });
          }
          if (inspection.kind === 'legacy') {
            operation.kind = 'migration';
            usableRevision = inspection.revision;
            usableState = inspection.state;
            const migrated: CurrentRecord<TStep> = Object.freeze({
              storageSchemaVersion: PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
              workspaceId,
              revision: inspection.revision,
              current: inspection.state,
              quarantined: Object.freeze([]),
            });
            return Object.freeze({
              put: migrated,
              value: Object.freeze({
                ok: true,
                revision: inspection.revision,
                state: inspection.state,
                diagnostics: Object.freeze([diagnostic(
                  'DESIGNER_LOCAL_WORKSPACE_MIGRATED',
                  'info',
                  'The local workspace was migrated to the current storage schema.',
                  Object.freeze(['$']),
                  Object.freeze({
                    workspaceId,
                    fromVersion: 0,
                    toVersion: PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
                    action: 'review-restored-workspace',
                  }),
                )]),
              }),
            });
          }
          if (inspection.kind === 'bootstrap') {
            return Object.freeze({
              value: Object.freeze({
                ok: true,
                revision: null,
                state: fallback,
                diagnostics: Object.freeze([diagnostic(
                  'DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED',
                  'warning',
                  'A corrupt local workspace revision remains quarantined; the validated bootstrap was restored.',
                  Object.freeze(['$["current"]']),
                  Object.freeze({
                    workspaceId,
                    corruptRevision: inspection.corruptRevision,
                    restoredRevision: null,
                    action: 'inspect-quarantine-or-reset',
                  }),
                )]),
              }),
            });
          }
          if (inspection.kind === 'current') {
            usableRevision = inspection.record.revision;
            usableState = inspection.record.current;
            return Object.freeze({
              value: Object.freeze({
                ok: true,
                revision: inspection.record.revision,
                state: inspection.record.current,
                diagnostics: EMPTY_DIAGNOSTICS,
              }),
            });
          }

          operation.kind = 'quarantine';
          usableRevision = inspection.restoredRevision;
          usableState = inspection.restoredState ?? fallback;
          corruptRevision = inspection.corruptRevision;
          const quarantineEntry = Object.freeze({
            revision: inspection.corruptRevision,
            value: inspection.rawCurrent,
          });
          const quarantined = Object.freeze([
            ...inspection.quarantined.slice(-(MAX_QUARANTINE_ENTRIES - 1)),
            quarantineEntry,
          ]);
          const replacement = inspection.restoredState === null
            ? Object.freeze({
                storageSchemaVersion: PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
                workspaceId,
                recovery: 'bootstrap',
                corruptRevision: inspection.corruptRevision,
                quarantined,
              })
            : Object.freeze({
                storageSchemaVersion: PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
                workspaceId,
                revision: inspection.restoredRevision!,
                current: inspection.restoredState,
                quarantined,
              });
          return Object.freeze({
            put: replacement,
            value: Object.freeze({
              ok: true,
              revision: usableRevision,
              state: usableState,
              diagnostics: Object.freeze([diagnostic(
                'DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED',
                'warning',
                'A corrupt local workspace revision was quarantined and a usable state was restored.',
                Object.freeze(['$["current"]']),
                Object.freeze({
                  workspaceId,
                  corruptRevision: inspection.corruptRevision,
                  restoredRevision: usableRevision,
                  action: 'inspect-quarantine-or-reset',
                }),
              )]),
            }),
          });
        });
      } catch (failure) {
        const kind = (failure as Readonly<{ readonly kind?: PersistenceFailureKind }>).kind;
        if (operation.kind === 'quarantine') {
          return Object.freeze({
            ok: true,
            revision: usableRevision,
            state: usableState,
            diagnostics: Object.freeze([
              diagnostic(
                'DESIGNER_LOCAL_WORKSPACE_RECORD_CORRUPT',
                'warning',
                'The current local workspace record is corrupt; a usable prior state was retained.',
                Object.freeze(['$["current"]']),
                Object.freeze({ workspaceId, corruptRevision, restoredRevision: usableRevision }),
              ),
              storageDiagnostic(
                'DESIGNER_LOCAL_WORKSPACE_QUARANTINE_FAILED',
                workspaceId,
                usableRevision,
                'The corrupt local workspace record could not be quarantined.',
              ),
            ]),
          });
        }
        if (operation.kind === 'migration') {
          return Object.freeze({
            ok: true,
            revision: usableRevision,
            state: usableState,
            diagnostics: Object.freeze([storageDiagnostic(
              'DESIGNER_LOCAL_WORKSPACE_MIGRATION_FAILED',
              workspaceId,
              usableRevision,
              'The local workspace migration could not be published.',
            )]),
          });
        }
        const code = kind === 'unavailable'
          ? 'DESIGNER_LOCAL_WORKSPACE_INDEXEDDB_UNAVAILABLE'
          : kind === 'open'
            ? 'DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED'
            : kind === 'closed'
              ? 'DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED'
              : kind === 'request'
                ? 'DESIGNER_LOCAL_WORKSPACE_REQUEST_FAILED'
                : 'DESIGNER_LOCAL_WORKSPACE_TRANSACTION_FAILED';
        return Object.freeze({
          ok: true,
          revision: null,
          state: fallback,
          diagnostics: Object.freeze([storageDiagnostic(
            code, workspaceId, null, 'The local workspace could not be loaded from IndexedDB.',
          )]),
        });
      }
    });
  };

  const save: ProfileWorkspaceStore<TStep>['save'] = input => {
    let workspaceId = '';
    let candidate: PlaygroundLocalWorkspaceState<TStep>;
    try {
      workspaceId = nonblank(input.workspaceId, 'workspaceId');
      if (input.expectedRevision !== null && !validRevision(input.expectedRevision)) {
        throw new TypeError('expectedRevision is invalid.');
      }
      candidate = admitWorkspaceState<TStep>(input.state);
      globalThis.structuredClone(candidate);
    } catch {
      const safeId = typeof input?.workspaceId === 'string' ? input.workspaceId : '';
      return serialize(async () => Object.freeze({
        ok: false,
        revision: input?.expectedRevision ?? null,
        diagnostics: Object.freeze([inputDiagnostic(safeId)]),
      }));
    }
    if (closing || closed) {
      return serialize(async () => Object.freeze({
        ok: false,
        revision: input.expectedRevision,
        diagnostics: Object.freeze([storageDiagnostic(
          'DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED', workspaceId, input.expectedRevision, 'The local workspace store is closed.',
        )]),
      }));
    }
    return serialize(async () => {
      let retainedRevision = input.expectedRevision;
      try {
        return await transactKey<PlaygroundLocalWorkspaceSaveResult>(workspaceKey(workspaceId), stored => {
          const inspection = inspectRecord<TStep>(stored, workspaceId);
          const actualRevision = inspection.kind === 'current'
            ? inspection.record.revision
            : inspection.kind === 'corrupt'
              ? inspection.restoredRevision
              : inspection.kind === 'legacy'
                ? inspection.revision
                : null;
          retainedRevision = actualRevision;
          if (actualRevision !== input.expectedRevision) {
            return Object.freeze({
              value: Object.freeze({
                ok: false,
                revision: actualRevision,
                diagnostics: Object.freeze([diagnostic(
                  'DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT',
                  'error',
                  'The expected durable local workspace revision is stale.',
                  Object.freeze(['$']),
                  Object.freeze({
                    workspaceId,
                    expectedRevision: input.expectedRevision,
                    actualRevision,
                    retryable: true,
                  }),
                )]),
              }),
            });
          }
          const nextRevision = (actualRevision ?? 0) + 1;
          if (!validRevision(nextRevision)) {
            return Object.freeze({
              value: Object.freeze({
                ok: false,
                revision: actualRevision,
                diagnostics: Object.freeze([diagnostic(
                  'DESIGNER_LOCAL_WORKSPACE_REVISION_EXHAUSTED',
                  'error',
                  'The local workspace revision cannot be advanced safely; export the workspace and reset its local storage.',
                  Object.freeze(['$']),
                  Object.freeze({
                    workspaceId,
                    retainedRevision: actualRevision,
                    retryable: false,
                    action: 'export-and-reset-workspace',
                  }),
                )]),
              }),
            });
          }
          const prior = inspection.kind === 'current'
            ? Object.freeze({ revision: inspection.record.revision, state: inspection.record.current })
            : inspection.kind === 'legacy'
              ? Object.freeze({ revision: inspection.revision, state: inspection.state })
              : inspection.kind === 'corrupt' && inspection.restoredState !== null
                ? Object.freeze({
                    revision: inspection.restoredRevision!,
                    state: inspection.restoredState,
                  })
                : undefined;
          const quarantined = inspection.kind === 'current'
            ? inspection.record.quarantined
            : inspection.kind === 'corrupt'
              ? Object.freeze([
                  ...inspection.quarantined.slice(-(MAX_QUARANTINE_ENTRIES - 1)),
                  Object.freeze({
                    revision: inspection.corruptRevision,
                    value: inspection.rawCurrent,
                  }),
                ])
              : inspection.kind === 'bootstrap'
                ? inspection.quarantined
                : Object.freeze([]);
          const record: CurrentRecord<TStep> = Object.freeze({
            storageSchemaVersion: PLAYGROUND_LOCAL_STORAGE_SCHEMA_VERSION,
            workspaceId,
            revision: nextRevision,
            current: candidate,
            ...(prior === undefined ? {} : { lastValid: prior }),
            quarantined,
          });
          return Object.freeze({
            put: record,
            value: Object.freeze({ ok: true, revision: nextRevision }),
          });
        });
      } catch (failure) {
        const kind = (failure as Readonly<{ readonly kind?: PersistenceFailureKind }>).kind;
        const code = kind === 'unavailable'
          ? 'DESIGNER_LOCAL_WORKSPACE_INDEXEDDB_UNAVAILABLE'
          : kind === 'open'
            ? 'DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED'
            : kind === 'closed'
              ? 'DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED'
              : kind === 'request'
                ? 'DESIGNER_LOCAL_WORKSPACE_REQUEST_FAILED'
                : kind === 'commit'
                  ? 'DESIGNER_LOCAL_WORKSPACE_COMMIT_FAILED'
                  : 'DESIGNER_LOCAL_WORKSPACE_TRANSACTION_FAILED';
        return Object.freeze({
          ok: false,
          revision: retainedRevision,
          diagnostics: Object.freeze([storageDiagnostic(
            code,
            workspaceId,
            retainedRevision,
            kind === 'commit'
              ? 'The local workspace transaction did not commit; the prior durable revision was retained.'
              : 'The local workspace could not be saved to IndexedDB.',
          )]),
        });
      }
    });
  };

  return Object.freeze({
    load,
    save,
    close: (): Promise<void> => {
      if (closePromise !== undefined) return closePromise;
      closing = true;
      closePromise = operationQueue.then(() => {
        closed = true;
        database?.close();
        database = undefined;
      });
      return closePromise;
    },
  });
};

const workspaceKey = (workspaceId: string): string => `workspace:${workspaceId}`;

const replaceById = <T extends Readonly<{ readonly id: string }>>(
  entries: readonly T[],
  replacement: T,
): readonly T[] => {
  const index = entries.findIndex(entry => entry.id === replacement.id);
  if (index < 0) return Object.freeze([...entries, replacement]);
  const next = [...entries];
  next[index] = replacement;
  return Object.freeze(next);
};

const historyActive = <TStep extends PlaygroundSampleStep>(
  session: PlaygroundWorkspaceHistorySession<TStep>,
  view: PlaygroundWorkspaceHistoryView<TStep>,
): PlaygroundLocalWorkspaceActive<TStep> => {
  const controls = historyPersistenceControls<TStep>(session);
  const active = controls?.getPortableActive(view.snapshot) ?? view.snapshot.state;
  return Object.freeze({
    profile: active.profile as DesignerProfile,
    workflow: active.workflow,
    design: active.design,
  });
};

export const createPlaygroundLocalPersistenceSession = async <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  options: CreatePlaygroundLocalPersistenceSessionOptions<TStep>,
): Promise<PlaygroundLocalPersistenceSession<TStep>> => {
  const workspaceId = nonblank(options.workspaceId, 'workspaceId');
  const fallback = admitWorkspaceState<TStep>(options.fallback);
  const initialHistoryView = options.historySession.getView();
  const bufferedHistoryViews: Array<{
    readonly view: PlaygroundWorkspaceHistoryView<TStep>;
    readonly active?: PlaygroundLocalWorkspaceActive<TStep>;
  }> = [];
  let routeHistory = (next: PlaygroundWorkspaceHistoryView<TStep>): void => {
    try {
      bufferedHistoryViews.push(Object.freeze({
        view: next,
        active: historyActive(options.historySession, next),
      }));
    } catch {
      bufferedHistoryViews.push(Object.freeze({ view: next }));
    }
  };
  const unsubscribe = options.historySession.subscribe(next => routeHistory(next));
  let loaded: PlaygroundLocalWorkspaceLoadResult<TStep>;
  try {
    loaded = await options.store.load({ workspaceId, fallback });
  } catch (error) {
    unsubscribe();
    throw error;
  }
  let durableRevision = loaded.revision;
  let durableState = loaded.state;
  let state = loaded.state;
  let diagnostics = loaded.diagnostics;
  let dirty = false;
  let disposed = false;
  let operationQueue: Promise<void> = Promise.resolve();
  let disposePromise: Promise<void> | undefined;
  let lastHistoryRevision = initialHistoryView.revision;
  let activeHistoryRevision: number | null = null;
  let retryArmed = false;
  let retryInFlight = false;
  let retryAllowed = true;

  const view = (): PlaygroundLocalPersistenceView<TStep> => Object.freeze({
    durableRevision,
    state,
    dirty,
    diagnostics,
  });

  const disposedView = (): PlaygroundLocalPersistenceView<TStep> => {
    diagnostics = Object.freeze([storageDiagnostic(
      'DESIGNER_LOCAL_WORKSPACE_SESSION_DISPOSED',
      workspaceId,
      durableRevision,
      'The local persistence session is disposed.',
    )]);
    return view();
  };

  const enqueueSave = (
    candidate: PlaygroundLocalWorkspaceState<TStep>,
    historyRevision: number | null,
  ): Promise<PlaygroundLocalPersistenceView<TStep>> => {
    if (disposed) return Promise.resolve(disposedView());
    state = candidate;
    dirty = true;
    retryAllowed = true;
    const task = operationQueue.then(async () => {
      const result = await options.store.save({
        workspaceId,
        expectedRevision: durableRevision,
        state: candidate,
      });
      if (result.ok) {
        durableRevision = result.revision;
        durableState = candidate;
        diagnostics = EMPTY_DIAGNOSTICS;
        dirty = state !== durableState;
        retryArmed = false;
        retryAllowed = false;
        if (historyRevision !== null && typeof options.historySession.markClean === 'function') {
          try {
            if (options.historySession.getView().revision === historyRevision) {
              options.historySession.markClean();
            }
          } catch {
            // Durability succeeded; a caller-disposed history session cannot roll it back.
          }
        }
      } else {
        diagnostics = result.diagnostics;
        dirty = true;
        retryArmed = false;
        retryAllowed = result.diagnostics.some(item => item.safeDetails.retryable === true);
      }
    });
    operationQueue = task.then(() => undefined, () => undefined);
    return task.then(view);
  };

  const onHistory = (
    next: PlaygroundWorkspaceHistoryView<TStep>,
    capturedActive?: PlaygroundLocalWorkspaceActive<TStep>,
  ): void => {
    if (disposed || next.revision <= lastHistoryRevision) return;
    lastHistoryRevision = next.revision;
    activeHistoryRevision = next.revision;
    let candidate: PlaygroundLocalWorkspaceState<TStep>;
    try {
      candidate = admitWorkspaceState<TStep>({
        ...state,
        active: capturedActive ?? historyActive(options.historySession, next),
      });
    } catch {
      diagnostics = Object.freeze([inputDiagnostic(workspaceId)]);
      dirty = true;
      return;
    }
    void enqueueSave(candidate, next.revision);
  };

  routeHistory = onHistory;
  for (const buffered of bufferedHistoryViews) onHistory(buffered.view, buffered.active);

  const change = (
    create: () => PlaygroundLocalWorkspaceState<TStep>,
  ): Promise<PlaygroundLocalPersistenceView<TStep>> => {
    if (disposed) return Promise.resolve(disposedView());
    try {
      void enqueueSave(admitWorkspaceState<TStep>(create()), activeHistoryRevision);
      return Promise.resolve(view());
    } catch {
      diagnostics = Object.freeze([inputDiagnostic(workspaceId)]);
      return Promise.resolve(view());
    }
  };

  const session: PlaygroundLocalPersistenceSession<TStep> = Object.freeze({
    getView: view,
    setProfileDraft: (id: string, profile: DesignerProfile) => change(() => ({
      ...state,
      profileDrafts: replaceById(state.profileDrafts, Object.freeze({ id, profile })),
    })),
    rememberImport: (
      id: string,
      kind: 'profile' | 'sample',
      value: DesignerProfileJsonObject,
    ) => change(() => ({
      ...state,
      recentImports: replaceById(state.recentImports, Object.freeze({ id, kind, value })),
    })),
    saveSampleWorkflow: (
      id: string,
      workflow: WorkflowDefinition<TStep>,
      design: WorkflowDesign,
    ) => change(() => ({
      ...state,
      sampleWorkflows: replaceById(state.sampleWorkflows, Object.freeze({ id, workflow, design })),
    })),
    rememberFilesystemHandle: (id: string, handle: unknown) => change(() => ({
      ...state,
      filesystemHandles: replaceById(state.filesystemHandles, Object.freeze({ id, handle })),
    })),
    flush: async () => {
      await operationQueue;
      if (disposed) return view();
      if (dirty && retryAllowed && retryArmed && !retryInFlight) {
        retryArmed = false;
        retryInFlight = true;
        try {
          await enqueueSave(state, activeHistoryRevision);
        } finally {
          retryInFlight = false;
        }
      } else if (dirty && retryAllowed && !retryInFlight) {
        retryArmed = true;
      }
      await operationQueue;
      return view();
    },
    dispose: (): Promise<void> => {
      if (disposePromise !== undefined) return disposePromise;
      disposed = true;
      unsubscribe();
      disposePromise = operationQueue.then(() => undefined);
      return disposePromise;
    },
  });

  return session;
};
