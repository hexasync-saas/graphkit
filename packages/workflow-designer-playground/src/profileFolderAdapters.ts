import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  type DesignerDiagnostic,
  type DesignerProfileJsonValue,
} from '@beehexa/workflow-designer-core';
import {
  canonicalizeProfileFolderWorkspaceFiles,
  compareProfileFolderPaths,
  defaultProfileFolderDigest,
  ProfileFolderCandidateFailure,
} from './profileFolderWorkspace.js';

const AVAILABLE_CAPABILITIES: ProfileFolderCapabilities = Object.freeze({
  folderOpen: true,
  canonicalImport: true,
  canonicalExport: true,
});
const EMPTY_DIAGNOSTICS: readonly ProfileFolderDiagnostic[] = Object.freeze([]);
const CANONICAL_ROOT_DIRECTORIES: Readonly<Record<string, true>> = Object.freeze({
  rules: true,
  samples: true,
  themes: true,
});
const ATOMIC_PRIVATE_DIRECTORY = '.hexasync-profile-workspace';
const FILE_TYPE = 1;
const DIRECTORY_TYPE = 2;

export type ProfileFolderPermission =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'not-applicable'
  | 'unavailable';

export interface ProfileFolderCapabilities {
  readonly folderOpen: boolean;
  readonly canonicalImport: true;
  readonly canonicalExport: true;
  readonly reason?: 'insecure-context' | 'unsupported-browser';
}

export interface ProfileFolderView {
  readonly adapter: 'browser-directory' | 'workspace-fs';
  readonly permission: ProfileFolderPermission;
  readonly readOnly: true;
  readonly capabilities: ProfileFolderCapabilities;
}

export interface ProfileFolderWorkspaceFile {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly hash: `sha256:${string}`;
}

export interface WorkspaceSnapshot {
  readonly revision: number | null;
  readonly files: Readonly<Record<string, Readonly<{
    readonly hash: `sha256:${string}`;
  }>>>;
}

export interface LoadedProfileFolderWorkspace {
  readonly files: readonly ProfileFolderWorkspaceFile[];
  readonly snapshot: WorkspaceSnapshot;
}

export type ProfileFolderDiagnostic = Readonly<
  Omit<DesignerDiagnostic, 'phase'> & { readonly phase: 'compatibility' }
>;

export type ProfileFolderOpenResult<THost = unknown> =
  | Readonly<{
      readonly ok: true;
      readonly view: ProfileFolderView;
      readonly active: LoadedProfileFolderWorkspace;
      readonly host?: THost;
      readonly diagnostics: readonly ProfileFolderDiagnostic[];
    }>
  | Readonly<{
      readonly ok: false;
      readonly view: ProfileFolderView;
      readonly active: LoadedProfileFolderWorkspace;
      readonly diagnostics: readonly ProfileFolderDiagnostic[];
    }>;

export type ProfileFolderDigest = (
  algorithm: 'SHA-256',
  bytes: Uint8Array,
) => Promise<ArrayBuffer>;

export type PlaygroundBrowserPermissionState = 'granted' | 'prompt' | 'denied';

export interface PlaygroundBrowserFile {
  readonly size: number;
  readonly arrayBuffer: () => Promise<ArrayBuffer>;
}

export interface PlaygroundBrowserWritableFileStream {
  readonly write: (data: Uint8Array) => Promise<void>;
  readonly close: () => Promise<void>;
}

export interface PlaygroundBrowserFileHandle {
  readonly kind: 'file';
  readonly name: string;
  readonly getFile: () => Promise<PlaygroundBrowserFile>;
  readonly createWritable?: () => Promise<PlaygroundBrowserWritableFileStream>;
}

export interface PlaygroundBrowserDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  readonly queryPermission: (
    options: Readonly<{ readonly mode: 'read' | 'readwrite' }>,
  ) => Promise<PlaygroundBrowserPermissionState>;
  readonly requestPermission: (
    options: Readonly<{ readonly mode: 'read' | 'readwrite' }>,
  ) => Promise<PlaygroundBrowserPermissionState>;
  readonly getFileHandle?: (
    name: string,
    options?: Readonly<{ readonly create?: boolean }>,
  ) => Promise<PlaygroundBrowserFileHandle>;
  readonly getDirectoryHandle?: (
    name: string,
    options?: Readonly<{ readonly create?: boolean }>,
  ) => Promise<PlaygroundBrowserDirectoryHandle>;
  readonly removeEntry?: (
    name: string,
    options?: Readonly<{ readonly recursive?: boolean }>,
  ) => Promise<void>;
  readonly entries: () => AsyncIterableIterator<readonly [
    name: string,
    handle: PlaygroundBrowserFileHandle | PlaygroundBrowserDirectoryHandle,
  ]>;
}

export type BrowserProfileFolderOpenResult =
  | Readonly<{
      readonly ok: true;
      readonly view: ProfileFolderView;
      readonly active: LoadedProfileFolderWorkspace;
      readonly handle: PlaygroundBrowserDirectoryHandle;
      readonly diagnostics: readonly ProfileFolderDiagnostic[];
    }>
  | Readonly<{
      readonly ok: false;
      readonly view: ProfileFolderView;
      readonly active: LoadedProfileFolderWorkspace;
      readonly diagnostics: readonly ProfileFolderDiagnostic[];
    }>;

export interface BrowserProfileFolderAdapter {
  readonly getCapabilities: () => ProfileFolderCapabilities;
  readonly open: (input: Readonly<{
    readonly lastValid: LoadedProfileFolderWorkspace;
    readonly handle?: PlaygroundBrowserDirectoryHandle;
  }>) => Promise<BrowserProfileFolderOpenResult>;
}

export interface ProfileFolderWorkspaceFs<TUri> {
  readonly stat: (uri: TUri) => Promise<Readonly<{
    readonly type: number;
    readonly size: number;
  }>>;
  readonly readDirectory: (
    uri: TUri,
  ) => Promise<readonly (readonly [name: string, type: number])[]>;
  readonly readFile: (uri: TUri) => Promise<Uint8Array>;
}

export interface WorkspaceFsProfileFolderAdapter<TUri> {
  readonly open: (input: Readonly<{
    readonly root: TUri;
    readonly lastValid: LoadedProfileFolderWorkspace;
  }>) => Promise<ProfileFolderOpenResult>;
}

interface CandidateFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

type CandidateFailureKind = 'invalid' | 'missing' | 'read' | 'hash';

class CandidateFailure extends Error {
  constructor(
    readonly kind: CandidateFailureKind,
    readonly path?: string,
  ) {
    super(kind);
    this.name = 'CandidateFailure';
  }
}


const isValidSegment = (segment: unknown): segment is string => (
  typeof segment === 'string'
  && segment !== ''
  && segment !== '.'
  && segment !== '..'
  && !segment.includes('/')
  && !segment.includes('\\')
  && !segment.includes('\0')
);


const isCanonicalRootEntry = (
  parent: string,
  name: string,
  kind: 'file' | 'directory',
): boolean => {
  if (parent !== '') return true;
  if (name === 'designer.yaml') return kind === 'file';
  return Object.hasOwn(CANONICAL_ROOT_DIRECTORIES, name) && kind === 'directory';
};

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)!.get!;

const copyArrayBufferBytes = (value: unknown): Uint8Array | null => {
  try {
    const byteLength = ARRAY_BUFFER_BYTE_LENGTH.call(value) as number;
    const source = new Uint8Array(value as ArrayBuffer);
    const copy = new Uint8Array(byteLength);
    Uint8Array.prototype.set.call(copy, source);
    return copy;
  } catch {
    return null;
  }
};

const ownBytes = (bytes: unknown, path: string): Uint8Array => {
  if (
    !ArrayBuffer.isView(bytes)
    || Object.prototype.toString.call(bytes) !== '[object Uint8Array]'
  ) {
    throw new CandidateFailure('read', path);
  }
  const source = bytes as Uint8Array;
  const copy = new Uint8Array(source.byteLength);
  Uint8Array.prototype.set.call(copy, source);
  return copy;
};


const loadCandidate = async (
  candidates: readonly CandidateFile[],
  digest: ProfileFolderDigest | undefined,
): Promise<LoadedProfileFolderWorkspace> => {
  try {
    return await canonicalizeProfileFolderWorkspaceFiles(candidates, digest);
  } catch (error) {
    if (error instanceof ProfileFolderCandidateFailure) {
      throw new CandidateFailure(error.kind, error.path);
    }
    throw error;
  }
};

const diagnostic = (
  code: string,
  severity: ProfileFolderDiagnostic['severity'],
  safeMessage: string,
  adapter: ProfileFolderView['adapter'],
  action: string,
  path?: string,
): ProfileFolderDiagnostic => {
  const safeDetails: Record<string, DesignerProfileJsonValue> = { adapter, action };
  if (path !== undefined) safeDetails.member = path;
  const ownedDetails = Object.freeze(safeDetails);
  const sourcePath = Object.freeze([path ?? '$']);
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:profile-folder:${JSON.stringify([code, sourcePath, ownedDetails])}`,
    code,
    severity,
    phase: 'compatibility',
    workflowPath: Object.freeze([]),
    sourcePath,
    safeMessage,
    safeDetails: ownedDetails,
  });
};

const candidateDiagnostic = (
  failure: CandidateFailure,
  adapter: ProfileFolderView['adapter'],
): ProfileFolderDiagnostic => {
  switch (failure.kind) {
    case 'invalid':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_MEMBER_INVALID',
        'error',
        'The selected folder contains an invalid profile workspace member.',
        adapter,
        'inspect-profile-folder',
        failure.path,
      );
    case 'missing':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_MEMBER_MISSING',
        'error',
        'The selected folder is missing the required profile workspace member.',
        adapter,
        'add-required-profile-member',
        failure.path,
      );
    case 'read':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_READ_FAILED',
        'error',
        'A canonical profile workspace member could not be read.',
        adapter,
        'check-folder-read-access',
        failure.path,
      );
    case 'hash':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_HASH_FAILED',
        'error',
        'A canonical profile workspace member could not be hashed.',
        adapter,
        'retry-folder-open',
        failure.path,
      );
  }
};

const failedOpen = (
  view: ProfileFolderView,
  lastValid: LoadedProfileFolderWorkspace,
  value: ProfileFolderDiagnostic,
): ProfileFolderOpenResult => Object.freeze({
  ok: false,
  view,
  active: lastValid,
  diagnostics: Object.freeze([value]),
});


const browserView = (
  permission: ProfileFolderPermission,
  capabilities: ProfileFolderCapabilities,
): ProfileFolderView => Object.freeze({
  adapter: 'browser-directory',
  permission,
  readOnly: true,
  capabilities,
});


const enumerateBrowserDirectory = async (
  directory: PlaygroundBrowserDirectoryHandle,
  parent: string,
  seen: Set<string>,
  candidates: CandidateFile[],
): Promise<void> => {
  let entries: readonly (readonly [
    string,
    PlaygroundBrowserFileHandle | PlaygroundBrowserDirectoryHandle,
  ])[];
  try {
    const collected: unknown[] = [];
    for await (const entry of directory.entries()) collected.push(entry);
    const validated: Array<readonly [
      string,
      PlaygroundBrowserFileHandle | PlaygroundBrowserDirectoryHandle,
    ]> = [];
    for (const entry of collected) {
      if (!Array.isArray(entry) || entry.length !== 2 || !isValidSegment(entry[0])) {
        throw new CandidateFailure('invalid', parent || undefined);
      }
      const name = entry[0];
      const handle = entry[1] as unknown;
      const path = parent === '' ? name : `${parent}/${name}`;
      if (
        handle === null
        || typeof handle !== 'object'
        || !('kind' in handle)
        || (handle.kind !== 'file' && handle.kind !== 'directory')
      ) {
        throw new CandidateFailure('invalid', path);
      }
      validated.push([name, handle as PlaygroundBrowserFileHandle | PlaygroundBrowserDirectoryHandle]);
    }
    entries = validated.sort((left, right) => compareProfileFolderPaths(left[0], right[0]));
  } catch (error) {
    if (error instanceof CandidateFailure) throw error;
    throw new CandidateFailure('read', parent || undefined);
  }

  for (const entry of entries) {
    const [name, handle] = entry;
    const path = parent === '' ? name : `${parent}/${name}`;
    if (parent === '' && name === ATOMIC_PRIVATE_DIRECTORY && handle.kind === 'directory') {
      continue;
    }
    if (seen.has(path)) throw new CandidateFailure('invalid', path);
    seen.add(path);
    if (handle.kind === 'file') {
      if (!isCanonicalRootEntry(parent, name, 'file')) throw new CandidateFailure('invalid', path);
      let bytes: Uint8Array;
      try {
        const file = await handle.getFile();
        const buffer = await file.arrayBuffer();
        const copied = copyArrayBufferBytes(buffer);
        if (copied === null) throw new CandidateFailure('read', path);
        bytes = copied;
      } catch (error) {
        if (error instanceof CandidateFailure) throw error;
        throw new CandidateFailure('read', path);
      }
      candidates.push(Object.freeze({ path, bytes }));
      continue;
    }
    if (handle.kind !== 'directory' || !isCanonicalRootEntry(parent, name, 'directory')) {
      throw new CandidateFailure('invalid', path);
    }
    await enumerateBrowserDirectory(handle, path, seen, candidates);
  }
};

const browserGlobals = globalThis as typeof globalThis & Readonly<{
  showDirectoryPicker?: () => Promise<PlaygroundBrowserDirectoryHandle>;
}>;

export const createBrowserProfileFolderAdapter = (options: Readonly<{
  readonly isSecureContext?: boolean;
  readonly showDirectoryPicker?: () => Promise<PlaygroundBrowserDirectoryHandle>;
  readonly digest?: ProfileFolderDigest;
}> = {}): BrowserProfileFolderAdapter => {
  const isSecureContext = options.isSecureContext ?? globalThis.isSecureContext === true;
  const defaultPicker = browserGlobals.showDirectoryPicker;
  const showDirectoryPicker = options.showDirectoryPicker ?? (
    defaultPicker === undefined
      ? undefined
      : () => defaultPicker.call(browserGlobals)
  );
  const digest = options.digest ?? defaultProfileFolderDigest();
  const capabilities: ProfileFolderCapabilities = isSecureContext
    ? showDirectoryPicker === undefined
      ? Object.freeze({
          folderOpen: false,
          canonicalImport: true,
          canonicalExport: true,
          reason: 'unsupported-browser',
        })
      : AVAILABLE_CAPABILITIES
    : Object.freeze({
        folderOpen: false,
        canonicalImport: true,
        canonicalExport: true,
        reason: 'insecure-context',
      });

  return Object.freeze({
    getCapabilities: () => capabilities,
    open: async (input: Readonly<{
      readonly lastValid: LoadedProfileFolderWorkspace;
      readonly handle?: PlaygroundBrowserDirectoryHandle;
    }>): Promise<BrowserProfileFolderOpenResult> => {
      if (!capabilities.folderOpen) {
        const insecure = capabilities.reason === 'insecure-context';
        return failedOpen(
          browserView('unavailable', capabilities),
          input.lastValid,
          diagnostic(
            insecure
              ? 'DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT'
              : 'DESIGNER_PROFILE_FOLDER_UNSUPPORTED',
            'warning',
            insecure
              ? 'Folder access requires a secure browser context; use canonical import or export instead.'
              : 'This browser does not support folder access; use canonical import or export instead.',
            'browser-directory',
            'use-canonical-import-export',
          ),
        ) as BrowserProfileFolderOpenResult;
      }

      let handle = input.handle;
      if (handle === undefined) {
        try {
          handle = await showDirectoryPicker!();
        } catch {
          return failedOpen(
            browserView('prompt', capabilities),
            input.lastValid,
            diagnostic(
              'DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED',
              'warning',
              'No profile folder was selected.',
              'browser-directory',
              'choose-profile-folder',
            ),
          ) as BrowserProfileFolderOpenResult;
        }
      }

      if (handle === null || typeof handle !== 'object' || handle.kind !== 'directory') {
        return failedOpen(
          browserView('denied', capabilities),
          input.lastValid,
          diagnostic(
            'DESIGNER_PROFILE_FOLDER_MEMBER_INVALID',
            'error',
            'The selected profile folder handle is invalid.',
            'browser-directory',
            'choose-profile-folder',
          ),
        ) as BrowserProfileFolderOpenResult;
      }

      let permission: PlaygroundBrowserPermissionState;
      try {
        permission = await handle.queryPermission({ mode: 'read' });
        if (permission === 'prompt') permission = await handle.requestPermission({ mode: 'read' });
      } catch {
        permission = 'denied';
      }
      if (permission !== 'granted') {
        return failedOpen(
          browserView(permission === 'prompt' ? 'prompt' : 'denied', capabilities),
          input.lastValid,
          diagnostic(
            'DESIGNER_PROFILE_FOLDER_PERMISSION_DENIED',
            'warning',
            'Read permission for the selected profile folder was not granted.',
            'browser-directory',
            'grant-folder-permission',
          ),
        ) as BrowserProfileFolderOpenResult;
      }

      try {
        const candidates: CandidateFile[] = [];
        await enumerateBrowserDirectory(handle, '', new Set(), candidates);
        const active = await loadCandidate(candidates, digest);
        return Object.freeze({
          ok: true,
          view: browserView('granted', capabilities),
          active,
          handle,
          diagnostics: EMPTY_DIAGNOSTICS,
        });
      } catch (error) {
        const failure = error instanceof CandidateFailure
          ? error
          : new CandidateFailure('read');
        return failedOpen(
          browserView('granted', capabilities),
          input.lastValid,
          candidateDiagnostic(failure, 'browser-directory'),
        ) as BrowserProfileFolderOpenResult;
      }
    },
  });
};

const enumerateWorkspaceDirectory = async <TUri>(
  workspaceFs: ProfileFolderWorkspaceFs<TUri>,
  joinUri: (root: TUri, ...segments: readonly string[]) => TUri,
  directory: TUri,
  parent: string,
  seen: Set<string>,
  candidates: CandidateFile[],
): Promise<void> => {
  let entries: readonly (readonly [name: string, type: number])[];
  try {
    const rawEntries: unknown = await workspaceFs.readDirectory(directory);
    if (!Array.isArray(rawEntries)) throw new CandidateFailure('invalid', parent || undefined);
    const validated: Array<readonly [name: string, type: number]> = [];
    for (const entry of rawEntries) {
      if (
        !Array.isArray(entry)
        || entry.length !== 2
        || !isValidSegment(entry[0])
        || (entry[1] !== FILE_TYPE && entry[1] !== DIRECTORY_TYPE)
      ) {
        throw new CandidateFailure('invalid', parent || undefined);
      }
      validated.push([entry[0], entry[1]]);
    }
    entries = validated.sort((left, right) => compareProfileFolderPaths(left[0], right[0]));
  } catch (error) {
    if (error instanceof CandidateFailure) throw error;
    throw new CandidateFailure('read', parent || undefined);
  }

  for (const entry of entries) {
    const [name, type] = entry;
    const path = parent === '' ? name : `${parent}/${name}`;
    if (parent === '' && name === ATOMIC_PRIVATE_DIRECTORY && type === DIRECTORY_TYPE) {
      continue;
    }
    if (seen.has(path)) throw new CandidateFailure('invalid', path);
    seen.add(path);
    if (type === FILE_TYPE) {
      if (!isCanonicalRootEntry(parent, name, 'file')) throw new CandidateFailure('invalid', path);
      const uri = joinUri(directory, name);
      let bytes: Uint8Array;
      try {
        bytes = ownBytes(await workspaceFs.readFile(uri), path);
      } catch (error) {
        if (error instanceof CandidateFailure) throw error;
        throw new CandidateFailure('read', path);
      }
      candidates.push(Object.freeze({ path, bytes }));
      continue;
    }
    if (type !== DIRECTORY_TYPE || !isCanonicalRootEntry(parent, name, 'directory')) {
      throw new CandidateFailure('invalid', path);
    }
    await enumerateWorkspaceDirectory(
      workspaceFs,
      joinUri,
      joinUri(directory, name),
      path,
      seen,
      candidates,
    );
  }
};

export const createWorkspaceFsProfileFolderAdapter = <TUri>(options: Readonly<{
  readonly workspaceFs: ProfileFolderWorkspaceFs<TUri>;
  readonly joinUri: (root: TUri, ...segments: readonly string[]) => TUri;
  readonly digest?: ProfileFolderDigest;
}>): WorkspaceFsProfileFolderAdapter<TUri> => {
  const digest = options.digest ?? defaultProfileFolderDigest();
  const view: ProfileFolderView = Object.freeze({
    adapter: 'workspace-fs',
    permission: 'not-applicable',
    readOnly: true,
    capabilities: AVAILABLE_CAPABILITIES,
  });
  return Object.freeze({
    open: async (input: Readonly<{
      readonly root: TUri;
      readonly lastValid: LoadedProfileFolderWorkspace;
    }>): Promise<ProfileFolderOpenResult> => {
      try {
        let rootType: number;
        try {
          rootType = (await options.workspaceFs.stat(input.root)).type;
        } catch {
          throw new CandidateFailure('read');
        }
        if (rootType !== DIRECTORY_TYPE) throw new CandidateFailure('invalid');
        const candidates: CandidateFile[] = [];
        await enumerateWorkspaceDirectory(
          options.workspaceFs,
          options.joinUri,
          input.root,
          '',
          new Set(),
          candidates,
        );
        const active = await loadCandidate(candidates, digest);
        return Object.freeze({
          ok: true,
          view,
          active,
          diagnostics: EMPTY_DIAGNOSTICS,
        });
      } catch (error) {
        const failure = error instanceof CandidateFailure
          ? error
          : new CandidateFailure('read');
        return failedOpen(view, input.lastValid, candidateDiagnostic(failure, 'workspace-fs'));
      }
    },
  });
};
