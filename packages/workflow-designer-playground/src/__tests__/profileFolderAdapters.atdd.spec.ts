import { runInNewContext } from 'node:vm';
import { describe, expect, test, vi, type Mock } from 'vitest';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type PermissionState = 'granted' | 'prompt' | 'denied';
type UriLike = Readonly<{ readonly scheme: string }>;
type DirectoryEntry = readonly [name: string, type: 1 | 2];

type FolderCapabilities = Readonly<{
  folderOpen: boolean;
  canonicalImport: true;
  canonicalExport: true;
  reason?: 'insecure-context' | 'unsupported-browser';
}>;

type FolderView = Readonly<{
  adapter: 'browser-directory' | 'workspace-fs';
  permission: PermissionState | 'not-applicable' | 'unavailable';
  readOnly: true;
  capabilities: FolderCapabilities;
}>;

type LoadedFolderWorkspace = Readonly<{
  files: readonly Readonly<{
    path: string;
    bytes: Uint8Array;
    hash: string;
  }>[];
  snapshot: Readonly<{
    revision: null;
    files: Readonly<Record<string, Readonly<{ hash: string }>>>;
  }>;
}>;

type FolderDiagnostic = Readonly<{
  schemaVersion: 1;
  id: string;
  code: string;
  severity: 'warning' | 'error';
  phase: 'compatibility';
  workflowPath: readonly string[];
  sourcePath: readonly string[];
  safeMessage: string;
  safeDetails: Row;
}>;

type BrowserFileHandle = Readonly<{
  kind: 'file';
  name: string;
  getFile: () => Promise<Readonly<{
    size: number;
    arrayBuffer: () => Promise<ArrayBuffer>;
  }>>;
  createWritable: Mock;
}>;

type BrowserDirectoryEntry = readonly [
  name: string,
  handle: BrowserFileHandle | BrowserDirectoryHandle,
];

type BrowserDirectoryHandle = Readonly<{
  kind: 'directory';
  name: string;
  queryPermission: (options: Readonly<{ mode: 'read' }>) => Promise<PermissionState>;
  requestPermission: (options: Readonly<{ mode: 'read' }>) => Promise<PermissionState>;
  getDirectoryHandle: (
    name: string,
    options?: Readonly<{ create?: boolean }>,
  ) => Promise<BrowserDirectoryHandle>;
  getFileHandle: (
    name: string,
    options?: Readonly<{ create?: boolean }>,
  ) => Promise<BrowserFileHandle>;
  entries: () => AsyncIterableIterator<BrowserDirectoryEntry>;
  removeEntry: Mock;
}>;

type BrowserOpenResult =
  | Readonly<{
      ok: true;
      view: FolderView;
      active: LoadedFolderWorkspace;
      handle: BrowserDirectoryHandle;
      diagnostics: readonly FolderDiagnostic[];
    }>
  | Readonly<{
      ok: false;
      view: FolderView;
      active: LoadedFolderWorkspace;
      diagnostics: readonly FolderDiagnostic[];
    }>;

type BrowserFolderAdapter = Readonly<{
  getCapabilities: () => FolderCapabilities;
  open: (input: Readonly<{
    lastValid: LoadedFolderWorkspace;
    handle?: BrowserDirectoryHandle;
  }>) => Promise<BrowserOpenResult>;
}>;

type CreateBrowserFolderAdapter = (options: Readonly<{
  isSecureContext: boolean;
  showDirectoryPicker?: () => Promise<BrowserDirectoryHandle>;
}>) => BrowserFolderAdapter;

type WorkspaceFs = Readonly<{
  stat: (uri: UriLike) => Promise<Readonly<{ type: 1 | 2; size: number }>>;
  readDirectory: (uri: UriLike) => Promise<readonly DirectoryEntry[]>;
  readFile: (uri: UriLike) => Promise<Uint8Array>;
  writeFile: Mock;
  createDirectory: Mock;
  delete: Mock;
  rename: Mock;
  copy: Mock;
}>;

type WorkspaceFsFolderAdapter = Readonly<{
  open: (input: Readonly<{
    root: UriLike;
    lastValid: LoadedFolderWorkspace;
  }>) => Promise<Readonly<{
    ok: true;
    view: FolderView;
    active: LoadedFolderWorkspace;
    diagnostics: readonly FolderDiagnostic[];
  }>>;
}>;

type CreateWorkspaceFsFolderAdapter = (options: Readonly<{
  workspaceFs: WorkspaceFs;
  joinUri: (root: UriLike, ...segments: readonly string[]) => UriLike;
}>) => WorkspaceFsFolderAdapter;

const api = playground as unknown as Row;

const requireFunction = <T,>(name: string): T => {
  const candidate = api[name];
  expect(candidate, `Missing public Story 2.7 contract: ${name}`).toBeTypeOf('function');
  return candidate as T;
};


const encoder = new TextEncoder();

const CANONICAL_MEMBERS = Object.freeze([
  Object.freeze({
    path: 'designer.yaml',
    bytes: encoder.encode('schemaVersion: designer-profile/v1\nid: orders\ntheme: daylight\n'),
    hash: 'sha256:e2035db12695af991c6f2f1abecb353f90328162a9e7d45ca4d996ea7903b90a',
  }),
  Object.freeze({
    path: 'rules/connectivity.yaml',
    bytes: encoder.encode('default: directional\ncycles: allowed\n'),
    hash: 'sha256:fa3db59be0b093a746bb5f2a386def43bab0ed068a49dde84d15051d2c982d0d',
  }),
  Object.freeze({
    path: 'rules/nodes.yaml',
    bytes: encoder.encode('task: rounded-rectangle\ndecision: diamond\n'),
    hash: 'sha256:de8d7e45a5ff4d42e02980995aa25ee6cf709d2c0146ea19decd2bc9d175276f',
  }),
  Object.freeze({
    path: 'samples/order-sync.yaml',
    bytes: encoder.encode('name: Order sync\nsteps: []\n'),
    hash: 'sha256:dfe94e7f94feb54f5a6e1a040da63fd3e8551eafb48a8a31436a1a386c7f65bf',
  }),
  Object.freeze({
    path: 'themes/daylight.yaml',
    bytes: encoder.encode('canvas: "#f8fafc"\nnode: "#ffffff"\n'),
    hash: 'sha256:84589145f95af44190ad637afa23f12554aab493ed9fd0f0bee63214491bfd09',
  }),
] as const);

const CANONICAL_WORKSPACE: LoadedFolderWorkspace = Object.freeze({
  files: CANONICAL_MEMBERS,
  snapshot: Object.freeze({
    revision: null,
    files: Object.freeze(Object.fromEntries(
      CANONICAL_MEMBERS.map(({ path, hash }) => [path, Object.freeze({ hash })]),
    )),
  }),
});

const LAST_VALID_WORKSPACE: LoadedFolderWorkspace = Object.freeze({
  files: Object.freeze([
    Object.freeze({
      path: 'designer.yaml',
      bytes: encoder.encode('schemaVersion: designer-profile/v1\nid: retained\n'),
      hash: 'sha256:last-valid-fixture',
    }),
  ]),
  snapshot: Object.freeze({
    revision: null,
    files: Object.freeze({
      'designer.yaml': Object.freeze({ hash: 'sha256:last-valid-fixture' }),
    }),
  }),
});

const AVAILABLE_CAPABILITIES: FolderCapabilities = Object.freeze({
  folderOpen: true,
  canonicalImport: true,
  canonicalExport: true,
});


interface BrowserDirectoryDouble {
  readonly handle: BrowserDirectoryHandle;
  readonly setPermission: (state: PermissionState) => void;
  readonly metrics: Readonly<{
    permission: string[];
    reads: string[];
    writes: string[];
  }>;
}

const browserDirectoryDouble = (
  initialPermission: PermissionState,
  requestedPermission: PermissionState,
): BrowserDirectoryDouble => {
  let permission = initialPermission;
  const permissionTrace: string[] = [];
  const reads: string[] = [];
  const writes: string[] = [];
  const members = Object.freeze(Object.fromEntries(
    CANONICAL_MEMBERS.map((member) => [member.path, member]),
  )) as Readonly<Record<string, (typeof CANONICAL_MEMBERS)[number]>>;

  const rejectWrite = (operation: string): never => {
    throw new Error(`Story 2.7 folder access is read-only: ${operation}`);
  };

  const file = (name: string, path: string): BrowserFileHandle => {
    const member = members[path];
    if (member === undefined) throw new Error(`Missing file fixture: ${path}`);
    const bytes = member.bytes.slice();
    return Object.freeze({
      kind: 'file' as const,
      name,
      getFile: async () => Object.freeze({
        size: bytes.byteLength,
        arrayBuffer: async () => {
          reads.push(path);
          return runInNewContext(
            'new Uint8Array(values).buffer',
            { values: [...bytes] },
          ) as ArrayBuffer;
        },
      }),
      createWritable: vi.fn(() => rejectWrite(`create-writable:${path}`)),
    });
  };

  const directory = (path: string): BrowserDirectoryHandle => {
    const name = path === '' ? 'profiles' : path.split('/').at(-1)!;
    return Object.freeze({
      kind: 'directory' as const,
      name,
      queryPermission: async (options) => {
        expect(options).toEqual({ mode: 'read' });
        permissionTrace.push(`query:${permission}`);
        return permission;
      },
      requestPermission: async (options) => {
        expect(options).toEqual({ mode: 'read' });
        permissionTrace.push(`request:${permission}`);
        permission = requestedPermission;
        return permission;
      },
      getDirectoryHandle: async (childName, options) => {
        if (options?.create === true) rejectWrite(`mkdir:${childName}`);
        const childPath = path === '' ? childName : `${path}/${childName}`;
        if (!CANONICAL_MEMBERS.some((member) => member.path.startsWith(`${childPath}/`))) {
          throw new Error(`Missing directory fixture: ${childPath}`);
        }
        return directory(childPath);
      },
      getFileHandle: async (fileName, options) => {
        if (options?.create === true) rejectWrite(`create-file:${fileName}`);
        const filePath = path === '' ? fileName : `${path}/${fileName}`;
        return file(fileName, filePath);
      },
      entries: () => (async function* (): AsyncIterableIterator<BrowserDirectoryEntry> {
        const prefix = path === '' ? '' : `${path}/`;
        const children: Array<Readonly<{ name: string; kind: 'file' | 'directory' }>> = [];
        const seen = new Set<string>();
        for (const member of CANONICAL_MEMBERS) {
          if (!member.path.startsWith(prefix)) continue;
          const remainder = member.path.slice(prefix.length);
          const [childName, ...descendants] = remainder.split('/');
          if (childName === undefined || childName === '' || seen.has(childName)) continue;
          seen.add(childName);
          children.push(Object.freeze({
            name: childName,
            kind: descendants.length === 0 ? 'file' : 'directory',
          }));
        }
        for (const child of children.reverse()) {
          const childPath = path === '' ? child.name : `${path}/${child.name}`;
          yield Object.freeze([
            child.name,
            child.kind === 'file' ? file(child.name, childPath) : directory(childPath),
          ] as const);
        }
      })(),
      removeEntry: vi.fn((childName: string) => rejectWrite(`remove:${childName}`)),
    });
  };

  return Object.freeze({
    handle: directory(''),
    setPermission: (state: PermissionState) => { permission = state; },
    metrics: Object.freeze({ permission: permissionTrace, reads, writes }),
  });
};

interface WorkspaceFsDouble {
  readonly fs: WorkspaceFs;
  readonly root: (identity: string) => UriLike;
  readonly joinUri: (root: UriLike, ...segments: readonly string[]) => UriLike;
  readonly metrics: Readonly<{
    trace: string[];
    localPathAccesses: string[];
    writes: string[];
    readBuffers: Uint8Array[];
  }>;
}

const workspaceFsDouble = (): WorkspaceFsDouble => {
  const identities = new WeakMap<object, string>();
  const trace: string[] = [];
  const localPathAccesses: string[] = [];
  const writes: string[] = [];
  const readBuffers: Uint8Array[] = [];
  const members = Object.freeze(Object.fromEntries(
    CANONICAL_MEMBERS.map((member) => [member.path, member]),
  )) as Readonly<Record<string, (typeof CANONICAL_MEMBERS)[number]>>;

  const identityOf = (uri: UriLike): string => {
    const identity = identities.get(uri);
    if (identity === undefined) throw new Error('URI did not originate from the host URI port.');
    return identity;
  };

  const uri = (identity: string): UriLike => {
    const scheme = identity.slice(0, identity.indexOf(':'));
    const value = { scheme } as { scheme: string } & Row;
    const rejectLocalPath = (property: string): never => {
      localPathAccesses.push(`${identity}:${property}`);
      throw new Error(`Opaque workspace URI does not expose ${property}.`);
    };
    Object.defineProperties(value, {
      fsPath: { get: () => rejectLocalPath('fsPath') },
      path: { get: () => rejectLocalPath('path') },
      toString: { value: () => rejectLocalPath('toString') },
      valueOf: { value: () => rejectLocalPath('valueOf') },
      [Symbol.toPrimitive]: { value: () => rejectLocalPath('Symbol.toPrimitive') },
    });
    identities.set(value, identity);
    return Object.freeze(value);
  };

  const relativePath = (identity: string): string => {
    const marker = '/profiles/orders';
    const index = identity.indexOf(marker);
    if (index < 0) throw new Error(`Unexpected root identity: ${identity}`);
    return identity.slice(index + marker.length).replace(/^\//, '');
  };

  const directoryEntries = (relative: string): readonly DirectoryEntry[] => {
    if (relative === '') {
      return Object.freeze([
        Object.freeze(['designer.yaml', 1] as const),
        Object.freeze(['rules', 2] as const),
        Object.freeze(['samples', 2] as const),
        Object.freeze(['themes', 2] as const),
      ]);
    }
    const names = CANONICAL_MEMBERS
      .map((member) => member.path)
      .filter((path) => path.startsWith(`${relative}/`))
      .map((path) => path.slice(relative.length + 1))
      .filter((path) => !path.includes('/'))
      .map((name) => Object.freeze([name, 1] as const));
    if (names.length === 0) throw new Error(`Missing directory fixture: ${relative}`);
    return Object.freeze(names);
  };

  const rejectWrite = (operation: string): never => {
    writes.push(operation);
    throw new Error(`Story 2.7 workspace.fs access is read-only: ${operation}`);
  };

  const fs: WorkspaceFs = Object.freeze({
    stat: async (target) => {
      const identity = identityOf(target);
      trace.push(`stat:${identity}`);
      const relative = relativePath(identity);
      const member = members[relative];
      return Object.freeze(member === undefined
        ? { type: 2 as const, size: 0 }
        : { type: 1 as const, size: member.bytes.byteLength });
    },
    readDirectory: async (target) => {
      const identity = identityOf(target);
      trace.push(`readDirectory:${identity}`);
      return directoryEntries(relativePath(identity));
    },
    readFile: async (target) => {
      const identity = identityOf(target);
      trace.push(`readFile:${identity}`);
      const member = members[relativePath(identity)];
      if (member === undefined) throw new Error(`Missing file fixture: ${identity}`);
      const values = [...member.bytes];
      const readBytes = readBuffers.length % 2 === 0
        ? Buffer.from(values)
        : runInNewContext('new Uint8Array(values)', { values }) as Uint8Array;
      readBuffers.push(readBytes);
      return readBytes;
    },
    writeFile: vi.fn(() => rejectWrite('writeFile')),
    createDirectory: vi.fn(() => rejectWrite('createDirectory')),
    delete: vi.fn(() => rejectWrite('delete')),
    rename: vi.fn(() => rejectWrite('rename')),
    copy: vi.fn(() => rejectWrite('copy')),
  });

  return Object.freeze({
    fs,
    root: uri,
    joinUri: (root: UriLike, ...segments: readonly string[]) => {
      const base = identityOf(root).replace(/\/$/, '');
      return uri(`${base}/${segments.join('/')}`);
    },
    metrics: Object.freeze({ trace, localPathAccesses, writes, readBuffers }),
  });
};

const expectedWorkspaceFsTrace = (root: string): readonly string[] => Object.freeze([
  `stat:${root}`,
  `readDirectory:${root}`,
  `readFile:${root}/designer.yaml`,
  `readDirectory:${root}/rules`,
  `readFile:${root}/rules/connectivity.yaml`,
  `readFile:${root}/rules/nodes.yaml`,
  `readDirectory:${root}/samples`,
  `readFile:${root}/samples/order-sync.yaml`,
  `readDirectory:${root}/themes`,
  `readFile:${root}/themes/daylight.yaml`,
]);

const guardNetworkAndRuntime = (): Readonly<{
  fetch: Mock;
  XMLHttpRequest: Mock;
  WebSocket: Mock;
  executeWorkflow: Mock;
}> => {
  const guarded = Object.freeze({
    fetch: vi.fn(() => { throw new Error('Folder loading must not call fetch.'); }),
    XMLHttpRequest: vi.fn(() => { throw new Error('Folder loading must not create XHR.'); }),
    WebSocket: vi.fn(() => { throw new Error('Folder loading must not open WebSocket.'); }),
    executeWorkflow: vi.fn(() => { throw new Error('Folder loading must not execute a workflow.'); }),
  });
  vi.stubGlobal('fetch', guarded.fetch);
  vi.stubGlobal('XMLHttpRequest', guarded.XMLHttpRequest);
  vi.stubGlobal('WebSocket', guarded.WebSocket);
  vi.stubGlobal('__hexasyncExecuteWorkflow', guarded.executeWorkflow);
  return guarded;
};

const expectNoExternalEffects = (guarded: ReturnType<typeof guardNetworkAndRuntime>): void => {
  expect(guarded.fetch).not.toHaveBeenCalled();
  expect(guarded.XMLHttpRequest).not.toHaveBeenCalled();
  expect(guarded.WebSocket).not.toHaveBeenCalled();
  expect(guarded.executeWorkflow).not.toHaveBeenCalled();
};

const successfulView = (adapter: FolderView['adapter']): FolderView => Object.freeze({
  adapter,
  permission: adapter === 'browser-directory' ? 'granted' : 'not-applicable',
  readOnly: true,
  capabilities: AVAILABLE_CAPABILITIES,
});

// RED activation: remove `.skip` from exactly one scenario at a time. The runtime namespace
// lookup is intentionally its first assertion, so an absent public Story 2.7 factory fails clearly.
describe('Story 2.7 — open profile folders through supported adapters', () => {
  test('[P1] revalidates supported browser permission and contains a later denial (AC-1)', async () => {
    // Given a secure supported browser, a prompt-state canonical folder, and a last-valid workspace.
    const createAdapter = requireFunction<CreateBrowserFolderAdapter>(
      'createBrowserProfileFolderAdapter',
    );
    const directory = browserDirectoryDouble('prompt', 'granted');
    const showDirectoryPicker = vi.fn(async () => directory.handle);
    const guarded = guardNetworkAndRuntime();
    const adapter = createAdapter({ isSecureContext: true, showDirectoryPicker });

    try {
      // When an explicit open picks the folder, then permission is requested once and bytes load read-only.
      const first = await adapter.open({ lastValid: LAST_VALID_WORKSPACE });
      expect(first).toEqual({
        ok: true,
        view: successfulView('browser-directory'),
        active: CANONICAL_WORKSPACE,
        handle: directory.handle,
        diagnostics: [],
      });
      if (!first.ok) throw new Error('Expected the first folder open to succeed.');
      const publishedDesigner = first.active.files[0]!;
      const publishedByte = publishedDesigner.bytes[0]!;
      const publishedHash = first.active.snapshot.files[publishedDesigner.path]!.hash;
      expect(() => {
        publishedDesigner.bytes[0] = publishedByte ^ 0xff;
      }).toThrow(TypeError);
      expect(() => publishedDesigner.bytes.fill(0)).toThrow(TypeError);
      expect(() => {
        publishedDesigner.bytes.subarray(0, 1)[0] = publishedByte ^ 0xff;
      }).toThrow(TypeError);
      const detachedBuffer = publishedDesigner.bytes.buffer;
      new Uint8Array(detachedBuffer)[0] = publishedByte ^ 0xff;
      expect(publishedDesigner.bytes[0]).toBe(publishedByte);
      expect(first.active.snapshot.files[publishedDesigner.path]!.hash).toBe(publishedHash);
      expect(showDirectoryPicker).toHaveBeenCalledTimes(1);
      expect(directory.metrics.permission).toEqual(['query:prompt', 'request:prompt']);
      expect(directory.metrics.reads).toEqual(CANONICAL_MEMBERS.map(({ path }) => path));
      expect(directory.metrics.writes).toEqual([]);

      // When the retained handle opens again, then granted permission is revalidated without another prompt.
      const second = await adapter.open({
        lastValid: first.ok ? first.active : LAST_VALID_WORKSPACE,
        handle: directory.handle,
      });
      expect(second).toEqual({
        ok: true,
        view: successfulView('browser-directory'),
        active: CANONICAL_WORKSPACE,
        handle: directory.handle,
        diagnostics: [],
      });
      expect(showDirectoryPicker).toHaveBeenCalledTimes(1);
      expect(directory.metrics.permission).toEqual([
        'query:prompt',
        'request:prompt',
        'query:granted',
      ]);
      expect(directory.metrics.reads).toEqual([
        ...CANONICAL_MEMBERS.map(({ path }) => path),
        ...CANONICAL_MEMBERS.map(({ path }) => path),
      ]);

      // When permission later becomes denied, then no member is read and the exact unfrozen
      // caller-owned last-valid value survives without being frozen by the adapter.
      if (!second.ok) throw new Error('Expected the remembered folder open to succeed.');
      const unfrozenLastValid: LoadedFolderWorkspace = {
        files: second.active.files.map(file => ({
          path: file.path,
          bytes: file.bytes.slice(),
          hash: file.hash,
        })),
        snapshot: {
          revision: second.active.snapshot.revision,
          files: Object.fromEntries(Object.entries(second.active.snapshot.files).map(
            ([path, file]) => [path, { hash: file.hash }],
          )),
        },
      };
      expect(Object.isFrozen(unfrozenLastValid)).toBe(false);
      expect(Object.isFrozen(unfrozenLastValid.files)).toBe(false);
      expect(Object.isFrozen(unfrozenLastValid.snapshot)).toBe(false);
      const readsBeforeDenial = [...directory.metrics.reads];
      directory.setPermission('denied');
      const denied = await adapter.open({
        lastValid: unfrozenLastValid,
        handle: directory.handle,
      });
      expect(denied).toEqual({
        ok: false,
        view: {
          adapter: 'browser-directory',
          permission: 'denied',
          readOnly: true,
          capabilities: AVAILABLE_CAPABILITIES,
        },
        active: unfrozenLastValid,
        diagnostics: [expect.objectContaining({
          schemaVersion: 1,
          id: expect.stringContaining('DESIGNER_PROFILE_FOLDER_PERMISSION_DENIED'),
          code: 'DESIGNER_PROFILE_FOLDER_PERMISSION_DENIED',
          severity: 'warning',
          phase: 'compatibility',
          workflowPath: [],
          sourcePath: ['$'],
          safeMessage: expect.any(String),
          safeDetails: {
            adapter: 'browser-directory',
            action: 'grant-folder-permission',
          },
        })],
      });
      expect(denied.active).toBe(unfrozenLastValid);
      expect(Object.isFrozen(unfrozenLastValid)).toBe(false);
      expect(Object.isFrozen(unfrozenLastValid.files)).toBe(false);
      expect(Object.isFrozen(unfrozenLastValid.snapshot)).toBe(false);
      expect(directory.metrics.permission).toEqual([
        'query:prompt',
        'request:prompt',
        'query:granted',
        'query:denied',
      ]);
      const malformedHandle: BrowserDirectoryHandle = Object.freeze({
        ...directory.handle,
        queryPermission: async () => 'granted' as const,
        entries: () => (async function* (): AsyncIterableIterator<BrowserDirectoryEntry> {
          yield ['designer.yaml', { kind: 'file' }] as unknown as BrowserDirectoryEntry;
          yield [Symbol('bad-name'), { kind: 'file' }] as unknown as BrowserDirectoryEntry;
        })(),
      });
      const malformed = await adapter.open({
        lastValid: unfrozenLastValid,
        handle: malformedHandle,
      });
      expect(malformed.ok).toBe(false);
      expect(malformed.active).toBe(unfrozenLastValid);
      expect(malformed.diagnostics[0]?.code).toBe('DESIGNER_PROFILE_FOLDER_MEMBER_INVALID');
      expect(directory.metrics.reads).toEqual(readsBeforeDenial);
      expect(directory.metrics.writes).toEqual([]);
      expectNoExternalEffects(guarded);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('[P1] reads equivalent local, remote, and virtual URIs only through workspace.fs (AC-2)', async () => {
    // Given one injected workspace.fs-shaped host port and opaque roots for all supported URI schemes.
    const createAdapter = requireFunction<CreateWorkspaceFsFolderAdapter>(
      'createWorkspaceFsProfileFolderAdapter',
    );
    const host = workspaceFsDouble();
    const guarded = guardNetworkAndRuntime();
    const adapter = createAdapter({ workspaceFs: host.fs, joinUri: host.joinUri });
    const rootIdentities = Object.freeze([
      'file:///workspaces/project/profiles/orders',
      'vscode-remote://ssh-remote+build/workspaces/project/profiles/orders',
      'vscode-vfs://tenant/workspaces/project/profiles/orders',
    ]);
    const loaded: LoadedFolderWorkspace[] = [];

    try {
      // When each root is opened, then listing and canonical byte reads stay on the host port.
      for (const identity of rootIdentities) {
        const result = await adapter.open({
          root: host.root(identity),
          lastValid: LAST_VALID_WORKSPACE,
        });

        // Then every scheme produces the same complete snapshot and visible read-only adapter state.
        expect(result).toEqual({
          ok: true,
          view: successfulView('workspace-fs'),
          active: CANONICAL_WORKSPACE,
          diagnostics: [],
        });
        if (!result.ok) throw new Error('Expected the opaque URI folder open to succeed.');
        loaded.push(result.active);
      }
      for (const sourceBytes of host.metrics.readBuffers) sourceBytes.fill(0);
      expect(loaded).toEqual(rootIdentities.map(() => CANONICAL_WORKSPACE));

      expect(host.metrics.trace).toEqual(
        rootIdentities.flatMap((identity) => expectedWorkspaceFsTrace(identity)),
      );
      expect(host.metrics.localPathAccesses).toEqual([]);
      expect(host.metrics.writes).toEqual([]);
      expect(host.fs.writeFile).not.toHaveBeenCalled();
      expect(host.fs.createDirectory).not.toHaveBeenCalled();
      expect(host.fs.delete).not.toHaveBeenCalled();
      expect(host.fs.rename).not.toHaveBeenCalled();
      expect(host.fs.copy).not.toHaveBeenCalled();
      const malformedHost = workspaceFsDouble();
      const malformedFs: WorkspaceFs = Object.freeze({
        ...malformedHost.fs,
        readDirectory: async () => Object.freeze([
          Object.freeze(['designer.yaml', 1] as const),
          Object.freeze([Symbol('bad-name'), 1] as unknown as DirectoryEntry),
        ]),
      });
      const malformedResult = await createAdapter({
        workspaceFs: malformedFs,
        joinUri: malformedHost.joinUri,
      }).open({
        root: malformedHost.root('file:///workspaces/project/profiles/orders'),
        lastValid: LAST_VALID_WORKSPACE,
      });
      expect(malformedResult.ok).toBe(false);
      expect(malformedResult.active).toBe(LAST_VALID_WORKSPACE);
      expect(malformedResult.diagnostics[0]?.code).toBe(
        'DESIGNER_PROFILE_FOLDER_MEMBER_INVALID',
      );
      expectNoExternalEffects(guarded);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('[P1] hides insecure or unsupported folder open while preserving import and export (AC-3)', async () => {
    // Given browser environments that cannot honestly expose selected-directory mode.
    const createAdapter = requireFunction<CreateBrowserFolderAdapter>(
      'createBrowserProfileFolderAdapter',
    );
    const pickerTrap = vi.fn(() => {
      throw new Error('Unavailable folder mode must not invoke a directory picker.');
    });
    const handleTrap: BrowserDirectoryHandle = Object.freeze({
      kind: 'directory',
      name: 'must-not-touch',
      queryPermission: vi.fn(() => { throw new Error('Unavailable mode must not query a handle.'); }),
      requestPermission: vi.fn(() => { throw new Error('Unavailable mode must not request permission.'); }),
      getDirectoryHandle: vi.fn(() => { throw new Error('Unavailable mode must not list directories.'); }),
      getFileHandle: vi.fn(() => { throw new Error('Unavailable mode must not read files.'); }),
      entries: vi.fn(() => { throw new Error('Unavailable mode must not enumerate entries.'); }),
      removeEntry: vi.fn(() => { throw new Error('Unavailable mode must not remove files.'); }),
    });
    const guarded = guardNetworkAndRuntime();
    const insecure = createAdapter({
      isSecureContext: false,
      showDirectoryPicker: pickerTrap,
    });
    const unsupported = createAdapter({ isSecureContext: true });
    const unfrozenLastValid: LoadedFolderWorkspace = {
      files: LAST_VALID_WORKSPACE.files.map(file => ({
        path: file.path,
        bytes: file.bytes.slice(),
        hash: file.hash,
      })),
      snapshot: {
        revision: LAST_VALID_WORKSPACE.snapshot.revision,
        files: Object.fromEntries(Object.entries(LAST_VALID_WORKSPACE.snapshot.files).map(
          ([path, file]) => [path, { hash: file.hash }],
        )),
      },
    };
    expect(Object.isFrozen(unfrozenLastValid)).toBe(false);
    expect(Object.isFrozen(unfrozenLastValid.files)).toBe(false);
    expect(Object.isFrozen(unfrozenLastValid.snapshot)).toBe(false);

    try {
      // When folder mode is projected or requested, then no unusable action or host call is exposed.
      expect(insecure.getCapabilities()).toEqual({
        folderOpen: false,
        canonicalImport: true,
        canonicalExport: true,
        reason: 'insecure-context',
      });
      expect(unsupported.getCapabilities()).toEqual({
        folderOpen: false,
        canonicalImport: true,
        canonicalExport: true,
        reason: 'unsupported-browser',
      });

      const insecureFailure = await insecure.open({
        lastValid: unfrozenLastValid,
        handle: handleTrap,
      });
      expect(insecureFailure).toEqual({
        ok: false,
        view: {
          adapter: 'browser-directory',
          permission: 'unavailable',
          readOnly: true,
          capabilities: {
            folderOpen: false,
            canonicalImport: true,
            canonicalExport: true,
            reason: 'insecure-context',
          },
        },
        active: unfrozenLastValid,
        diagnostics: [expect.objectContaining({
          schemaVersion: 1,
          id: expect.stringContaining('DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT'),
          code: 'DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT',
          severity: 'warning',
          phase: 'compatibility',
          workflowPath: [],
          sourcePath: ['$'],
          safeMessage: expect.any(String),
          safeDetails: {
            adapter: 'browser-directory',
            action: 'use-canonical-import-export',
          },
        })],
      });
      const unsupportedFailure = await unsupported.open({
        lastValid: unfrozenLastValid,
        handle: handleTrap,
      });
      expect(unsupportedFailure).toEqual({
        ok: false,
        view: {
          adapter: 'browser-directory',
          permission: 'unavailable',
          readOnly: true,
          capabilities: {
            folderOpen: false,
            canonicalImport: true,
            canonicalExport: true,
            reason: 'unsupported-browser',
          },
        },
        active: unfrozenLastValid,
        diagnostics: [expect.objectContaining({
          schemaVersion: 1,
          id: expect.stringContaining('DESIGNER_PROFILE_FOLDER_UNSUPPORTED'),
          code: 'DESIGNER_PROFILE_FOLDER_UNSUPPORTED',
          severity: 'warning',
          phase: 'compatibility',
          workflowPath: [],
          sourcePath: ['$'],
          safeMessage: expect.any(String),
          safeDetails: {
            adapter: 'browser-directory',
            action: 'use-canonical-import-export',
          },
        })],
      });
      expect(insecureFailure.active).toBe(unfrozenLastValid);
      expect(unsupportedFailure.active).toBe(unfrozenLastValid);
      expect(Object.isFrozen(unfrozenLastValid)).toBe(false);
      expect(Object.isFrozen(unfrozenLastValid.files)).toBe(false);
      expect(Object.isFrozen(unfrozenLastValid.snapshot)).toBe(false);
      expect(handleTrap.entries).not.toHaveBeenCalled();

      // Then import/export stays available and picker, retained handle, writes, network, and runtime stay untouched.
      expect(pickerTrap).not.toHaveBeenCalled();
      expect(handleTrap.queryPermission).not.toHaveBeenCalled();
      expect(handleTrap.requestPermission).not.toHaveBeenCalled();
      expect(handleTrap.getDirectoryHandle).not.toHaveBeenCalled();
      expect(handleTrap.getFileHandle).not.toHaveBeenCalled();
      expect(handleTrap.removeEntry).not.toHaveBeenCalled();
      expectNoExternalEffects(guarded);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
