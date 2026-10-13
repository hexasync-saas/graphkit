import type {
  ProfileFolderAtomicPublicationPort,
  ProfileFolderStagingRecord,
} from './atomicFolderWorkspaceSave.js';
import type {
  LoadedProfileFolderWorkspace,
  PlaygroundBrowserDirectoryHandle,
  PlaygroundBrowserFileHandle,
  ProfileFolderDigest,
  ProfileFolderWorkspaceFs,
  WorkspaceSnapshot,
} from './profileFolderAdapters.js';
import {
  createBrowserProfileFolderAdapter,
  createWorkspaceFsProfileFolderAdapter,
} from './profileFolderAdapters.js';
import {
  canonicalizeProfileFolderWorkspaceFiles,
  compareProfileFolderPaths,
  defaultProfileFolderDigest,
  profileFolderWorkspaceAtRevision,
} from './profileFolderWorkspace.js';

const PRIVATE_DIRECTORY = '.hexasync-profile-workspace';
const STAGES_DIRECTORY = 'stages';
const MANIFEST_FILE = 'manifest.json';
const COMMIT_INTENT_FILE = 'commit.json';
const STAGE_PREFIX = 'stage-';
const STAGE_SUFFIX = '.json';
const FILE_TYPE = 1;
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

type JsonRow = Record<string, unknown>;

export interface ProfileFolderAtomicWorkspaceFs<TUri> extends ProfileFolderWorkspaceFs<TUri> {
  readonly createDirectory: (uri: TUri) => Promise<void>;
  readonly writeFile: (uri: TUri, content: Uint8Array) => Promise<void>;
  readonly delete: (
    uri: TUri,
    options?: Readonly<{ readonly recursive?: boolean; readonly useTrash?: boolean }>,
  ) => Promise<void>;
}

interface SerializedWorkspace {
  readonly revision: number | null;
  readonly files: readonly Readonly<{
    readonly path: string;
    readonly bytes: string;
  }>[];
}

interface SerializedStage {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly expected: WorkspaceSnapshot;
  readonly candidate: SerializedWorkspace;
}

type CommitInput = Readonly<{
  readonly id: string;
  readonly expected: WorkspaceSnapshot;
  readonly nextRevision: number;
}>;

const encodeBase64 = (bytes: Uint8Array): string => {
  let result = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]!;
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    result += BASE64[first >> 2];
    result += BASE64[((first & 3) << 4) | ((second ?? 0) >> 4)];
    result += second === undefined ? '=' : BASE64[((second & 15) << 2) | ((third ?? 0) >> 6)];
    result += third === undefined ? '=' : BASE64[third & 63];
  }
  return result;
};

const decodeBase64 = (value: unknown): Uint8Array => {
  if (typeof value !== 'string' || value.length % 4 !== 0) throw new Error('invalid-base64');
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const output = new Uint8Array((value.length / 4) * 3 - padding);
  let offset = 0;
  for (let index = 0; index < value.length; index += 4) {
    const values = [0, 1, 2, 3].map(position => {
      const character = value[index + position]!;
      if (character === '=' && index + position >= value.length - 2) return 0;
      const decoded = BASE64.indexOf(character);
      if (decoded < 0) throw new Error('invalid-base64');
      return decoded;
    });
    const combined = (values[0]! << 18) | (values[1]! << 12) | (values[2]! << 6) | values[3]!;
    if (offset < output.length) output[offset++] = (combined >> 16) & 255;
    if (offset < output.length) output[offset++] = (combined >> 8) & 255;
    if (offset < output.length) output[offset++] = combined & 255;
  }
  return output;
};

const serializeWorkspace = (workspace: LoadedProfileFolderWorkspace): SerializedWorkspace => ({
  revision: workspace.snapshot.revision,
  files: workspace.files.map(file => ({ path: file.path, bytes: encodeBase64(file.bytes) })),
});

const parseJson = (bytes: Uint8Array): unknown => JSON.parse(decoder.decode(bytes));
const encodeJson = (value: unknown): Uint8Array => encoder.encode(JSON.stringify(value));

const readRow = (value: unknown): JsonRow => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('invalid-record');
  }
  return value as JsonRow;
};

const decodeWorkspace = async (
  value: unknown,
  digest: ProfileFolderDigest | undefined,
): Promise<LoadedProfileFolderWorkspace> => {
  const row = readRow(value);
  const revision = row.revision;
  if (revision !== null && (!Number.isSafeInteger(revision) || (revision as number) < 0)) {
    throw new Error('invalid-revision');
  }
  if (!Array.isArray(row.files)) throw new Error('invalid-files');
  const files = row.files.map(item => {
    const file = readRow(item);
    if (typeof file.path !== 'string') throw new Error('invalid-path');
    return Object.freeze({ path: file.path, bytes: decodeBase64(file.bytes) });
  });
  return canonicalizeProfileFolderWorkspaceFiles(files, digest, revision as number | null);
};

const decodeSnapshot = (value: unknown): WorkspaceSnapshot => {
  const row = readRow(value);
  const revision = row.revision;
  if (revision !== null && (!Number.isSafeInteger(revision) || (revision as number) < 0)) {
    throw new Error('invalid-revision');
  }
  const inputFiles = readRow(row.files);
  const files: Record<string, Readonly<{ readonly hash: `sha256:${string}` }>> = {};
  for (const path of Object.keys(inputFiles).sort(compareProfileFolderPaths)) {
    const item = readRow(inputFiles[path]);
    if (typeof item.hash !== 'string' || !/^sha256:[0-9a-f]{64}$/u.test(item.hash)) {
      throw new Error('invalid-hash');
    }
    files[path] = Object.freeze({ hash: item.hash as `sha256:${string}` });
  }
  return Object.freeze({ revision: revision as number | null, files: Object.freeze(files) });
};

/**
 * ⛔ A COMMIT THAT CRASHES MID-WAY MUST BE COMPLETABLE, NOT GUESSABLE.
 *
 * `commit()` writes the canonical members one by one and only then the manifest revision. A crash,
 * a revoked permission, or a failure inside the member loop therefore used to leave the folder
 * half-published under the OLD manifest revision, with no record that a publication was in flight
 * — every later reader read a mixture of two revisions and believed it authoritative. The intent
 * marker is written BEFORE the first member and removed only after the manifest, so any reader
 * that finds one knows a decided commit is incomplete and can roll it forward from the staged
 * candidate, which is still on disk for exactly that reason.
 */
interface SerializedCommitIntent {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly nextRevision: number;
}

const serializeCommitIntent = (id: string, nextRevision: number): SerializedCommitIntent => ({
  schemaVersion: 1,
  id,
  nextRevision,
});

const decodeCommitIntent = (value: unknown): SerializedCommitIntent => {
  const row = readRow(value);
  if (row.schemaVersion !== 1 || typeof row.id !== 'string') throw new Error('invalid-commit-intent');
  if (!/^[A-Za-z0-9_-]{1,128}$/u.test(row.id)) throw new Error('invalid-commit-intent');
  const nextRevision = row.nextRevision;
  if (!Number.isSafeInteger(nextRevision) || (nextRevision as number) < 0) {
    throw new Error('invalid-commit-intent');
  }
  return Object.freeze({
    schemaVersion: 1,
    id: row.id,
    nextRevision: nextRevision as number,
  });
};

interface SerializedManifest {
  readonly schemaVersion: 1;
  readonly revision: number | null;
}

// Story 2.8 AC-1: the manifest publishes only WHICH REVISION is authoritative. It deliberately
// carries no member bytes: a manifest that also stored the published bytes became the answer
// `inspect()` returned, so the canonical members were never re-read and an external edit made
// after the first commit was invisible to compare-and-swap.
const serializeManifest = (revision: number | null): SerializedManifest => ({
  schemaVersion: 1,
  revision,
});

const decodeManifestRevision = (value: unknown): number | null => {
  const row = readRow(value);
  if (row.schemaVersion !== 1) throw new Error('invalid-manifest');
  const revision = row.revision;
  if (revision === null) return null;
  if (!Number.isSafeInteger(revision) || (revision as number) < 0) {
    throw new Error('invalid-revision');
  }
  return revision as number;
};

const decodeStage = async (
  value: unknown,
  digest: ProfileFolderDigest | undefined,
): Promise<ProfileFolderStagingRecord> => {
  const row = readRow(value);
  if (row.schemaVersion !== 1 || typeof row.id !== 'string') throw new Error('invalid-stage');
  return Object.freeze({
    id: row.id,
    expected: decodeSnapshot(row.expected),
    candidate: await decodeWorkspace(row.candidate, digest),
  });
};

const snapshotsEqual = (left: WorkspaceSnapshot, right: WorkspaceSnapshot): boolean => {
  if (left.revision !== right.revision) return false;
  const leftPaths = Object.keys(left.files).sort(compareProfileFolderPaths);
  const rightPaths = Object.keys(right.files).sort(compareProfileFolderPaths);
  if (leftPaths.length !== rightPaths.length) return false;
  return leftPaths.every((path, index) => (
    path === rightPaths[index] && left.files[path]!.hash === right.files[path]!.hash
  ));
};

const stageFileName = (id: string): string => {
  if (!/^[A-Za-z0-9_-]{1,128}$/u.test(id)) throw new Error('invalid-stage-id');
  return `${STAGE_PREFIX}${id}${STAGE_SUFFIX}`;
};

const stageIdFromFileName = (name: string): string | null => {
  if (!name.startsWith(STAGE_PREFIX) || !name.endsWith(STAGE_SUFFIX)) return null;
  const id = name.slice(STAGE_PREFIX.length, -STAGE_SUFFIX.length);
  return /^[A-Za-z0-9_-]{1,128}$/u.test(id) ? id : null;
};

const serializeStage = (input: ProfileFolderStagingRecord): SerializedStage => ({
  schemaVersion: 1,
  id: input.id,
  expected: input.expected,
  candidate: serializeWorkspace(input.candidate),
});


const readBrowserFile = async (handle: PlaygroundBrowserFileHandle): Promise<Uint8Array> => {
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
};

const writeBrowserFile = async (
  directory: PlaygroundBrowserDirectoryHandle,
  name: string,
  bytes: Uint8Array,
): Promise<void> => {
  if (directory.getFileHandle === undefined) throw new Error('browser-write-unavailable');
  const file = await directory.getFileHandle(name, { create: true });
  if (file.createWritable === undefined) throw new Error('browser-write-unavailable');
  const writable = await file.createWritable();
  await writable.write(bytes.slice());
  await writable.close();
};

const browserDirectory = async (
  root: PlaygroundBrowserDirectoryHandle,
  name: string,
  create: boolean,
): Promise<PlaygroundBrowserDirectoryHandle> => {
  if (root.getDirectoryHandle === undefined) throw new Error('browser-write-unavailable');
  return root.getDirectoryHandle(name, { create });
};

export const createBrowserProfileFolderAtomicPublicationPort = (options: Readonly<{
  readonly handle: PlaygroundBrowserDirectoryHandle;
  readonly loaded: LoadedProfileFolderWorkspace;
  readonly digest?: ProfileFolderDigest;
}>): ProfileFolderAtomicPublicationPort => {
  const digest = options.digest ?? defaultProfileFolderDigest();
  const reader = createBrowserProfileFolderAdapter({
    isSecureContext: true,
    showDirectoryPicker: async () => options.handle,
    digest,
  });

  const memberParent = async (
    path: string,
    create: boolean,
  ): Promise<Readonly<{
    readonly directory: PlaygroundBrowserDirectoryHandle;
    readonly name: string;
  }>> => {
    const segments = path.split('/');
    let directory = options.handle;
    for (const segment of segments.slice(0, -1)) {
      directory = await browserDirectory(directory, segment, create);
    }
    return Object.freeze({ directory, name: segments[segments.length - 1]! });
  };

  const writeCanonicalMembers = async (
    previous: LoadedProfileFolderWorkspace,
    candidate: LoadedProfileFolderWorkspace,
  ): Promise<void> => {
    const kept = new Set(candidate.files.map(file => file.path));
    for (const file of candidate.files) {
      const target = await memberParent(file.path, true);
      await writeBrowserFile(target.directory, target.name, file.bytes.slice());
    }
    for (const file of previous.files) {
      if (kept.has(file.path)) continue;
      const target = await memberParent(file.path, false);
      if (target.directory.removeEntry === undefined) {
        throw new Error('browser-delete-unavailable');
      }
      await target.directory.removeEntry(target.name);
    }
  };

  const browserFile = async (
    directory: PlaygroundBrowserDirectoryHandle,
    name: string,
  ): Promise<PlaygroundBrowserFileHandle | undefined> => {
    if (directory.getFileHandle === undefined) throw new Error('browser-read-unavailable');
    try {
      return await directory.getFileHandle(name);
    } catch {
      return undefined;
    }
  };

  const manifestRevision = async (
    privateDirectory: PlaygroundBrowserDirectoryHandle,
  ): Promise<number | null> => {
    const manifest = await browserFile(privateDirectory, MANIFEST_FILE);
    if (manifest === undefined) return options.loaded.snapshot.revision;
    return decodeManifestRevision(parseJson(await readBrowserFile(manifest)));
  };

  // Roll a decided-but-incomplete commit forward. Idempotent: it rewrites exactly the members the
  // interrupted commit was writing, republishes the same revision, and only then drops the marker.
  const completePendingCommit = async (
    privateDirectory: PlaygroundBrowserDirectoryHandle,
  ): Promise<void> => {
    const marker = await browserFile(privateDirectory, COMMIT_INTENT_FILE);
    if (marker === undefined) return;
    const intent = decodeCommitIntent(parseJson(await readBrowserFile(marker)));
    const dropMarker = async (): Promise<void> => {
      if (privateDirectory.removeEntry === undefined) {
        throw new Error('browser-delete-unavailable');
      }
      await privateDirectory.removeEntry(COMMIT_INTENT_FILE);
    };
    let stages: PlaygroundBrowserDirectoryHandle | undefined;
    try {
      stages = await browserDirectory(privateDirectory, STAGES_DIRECTORY, false);
    } catch {
      stages = undefined;
    }
    const stageFile = stages === undefined
      ? undefined
      : await browserFile(stages, stageFileName(intent.id));
    if (stageFile === undefined) {
      // The staged candidate is already gone, so the manifest write it was deleted after must have
      // landed. Anything else is a folder this port cannot repair, and must not be read as settled.
      if (await manifestRevision(privateDirectory) !== intent.nextRevision) {
        throw new Error('unrepairable-partial-commit');
      }
      await dropMarker();
      return;
    }
    const record = await decodeStage(parseJson(await readBrowserFile(stageFile)), digest);
    if (record.candidate.snapshot.revision !== intent.nextRevision) {
      throw new Error('unrepairable-partial-commit');
    }
    const opened = await reader.open({ lastValid: options.loaded, handle: options.handle });
    if (!opened.ok) throw new Error('browser-published-read-failed');
    await writeCanonicalMembers(opened.active, record.candidate);
    await writeBrowserFile(
      privateDirectory,
      MANIFEST_FILE,
      encodeJson(serializeManifest(intent.nextRevision)),
    );
    await stages!.removeEntry?.(stageFileName(intent.id));
    await dropMarker();
  };

  const inspect = async () => {
    let privateDirectory: PlaygroundBrowserDirectoryHandle | undefined;
    try {
      privateDirectory = await browserDirectory(options.handle, PRIVATE_DIRECTORY, false);
    } catch {
      privateDirectory = undefined;
    }
    if (privateDirectory !== undefined) await completePendingCommit(privateDirectory);
    let revision = options.loaded.snapshot.revision;
    if (privateDirectory !== undefined) {
      if (privateDirectory.getFileHandle === undefined) throw new Error('browser-read-unavailable');
      let manifest: PlaygroundBrowserFileHandle | undefined;
      try {
        manifest = await privateDirectory.getFileHandle(MANIFEST_FILE);
      } catch {
        manifest = undefined;
      }
      if (manifest !== undefined) {
        revision = decodeManifestRevision(parseJson(await readBrowserFile(manifest)));
      }
    }
    // AC-1: re-read the authoritative published revision AND every canonical member.
    const opened = await reader.open({ lastValid: options.loaded, handle: options.handle });
    if (!opened.ok) throw new Error('browser-published-read-failed');
    const published = profileFolderWorkspaceAtRevision(opened.active, revision);

    const staging: ProfileFolderStagingRecord[] = [];
    if (privateDirectory !== undefined) {
      try {
        const stages = await browserDirectory(privateDirectory, STAGES_DIRECTORY, false);
        const entries: Array<readonly [string, PlaygroundBrowserFileHandle]> = [];
        for await (const [name, handle] of stages.entries()) {
          // ⛔ A FOREIGN ENTRY MUST NOT PIN THE SESSION. One `.DS_Store`, editor swapfile or
          // directory under the stages folder used to throw out of every `inspect()`, and an
          // uninspectable folder has no action that can clear it — not even `discard`, which needs
          // an inspection to find its stage. Entries that are not named like a stage file are not
          // this protocol's, so they are ignored. A file that IS named like a stage still fails
          // closed below, because it may hold a user's unpublished work.
          const id = stageIdFromFileName(name);
          if (id === null || handle.kind !== 'file') continue;
          entries.push([id, handle]);
        }
        entries.sort((left, right) => compareProfileFolderPaths(left[0], right[0]));
        for (const [id, handle] of entries) {
          const record = await decodeStage(parseJson(await readBrowserFile(handle)), digest);
          if (record.id !== id) throw new Error('invalid-stage-id');
          staging.push(record);
        }
      } catch (error) {
        if (privateDirectory.getDirectoryHandle !== undefined) {
          try {
            await privateDirectory.getDirectoryHandle(STAGES_DIRECTORY, { create: false });
          } catch {
            return Object.freeze({ published, staging: Object.freeze(staging) });
          }
        }
        throw error;
      }
    }
    return Object.freeze({ published, staging: Object.freeze(staging) });
  };

  return Object.freeze({
    inspect,
    stage: async (input: ProfileFolderStagingRecord) => {
      const current = await inspect();
      if (current.staging.some(record => record.id === input.id)) throw new Error('stage-exists');
      const privateDirectory = await browserDirectory(options.handle, PRIVATE_DIRECTORY, true);
      const stages = await browserDirectory(privateDirectory, STAGES_DIRECTORY, true);
      await writeBrowserFile(stages, stageFileName(input.id), encodeJson(serializeStage(input)));
    },
    commit: async (input: CommitInput) => {
      const current = await inspect();
      if (!snapshotsEqual(current.published.snapshot, input.expected)) throw new Error('stale');
      const stage = current.staging.find(record => record.id === input.id);
      if (stage === undefined || !snapshotsEqual(stage.expected, input.expected)) {
        throw new Error('missing-stage');
      }
      if (stage.candidate.snapshot.revision !== input.nextRevision) throw new Error('revision-mismatch');
      const privateDirectory = await browserDirectory(options.handle, PRIVATE_DIRECTORY, true);
      // A marker this host could never remove would pin every later inspection on a repair it
      // cannot finish, so a host without `removeEntry` keeps the pre-marker behaviour instead.
      if (privateDirectory.removeEntry !== undefined) {
        await writeBrowserFile(
          privateDirectory,
          COMMIT_INTENT_FILE,
          encodeJson(serializeCommitIntent(input.id, input.nextRevision)),
        );
      }
      await writeCanonicalMembers(current.published, stage.candidate);
      await writeBrowserFile(
        privateDirectory,
        MANIFEST_FILE,
        encodeJson(serializeManifest(input.nextRevision)),
      );
      if (privateDirectory.removeEntry !== undefined) {
        try {
          const stages = await browserDirectory(privateDirectory, STAGES_DIRECTORY, false);
          await stages.removeEntry?.(stageFileName(input.id));
        } catch {
          // Publication already committed; cleanup remains best effort.
        }
        try {
          await privateDirectory.removeEntry(COMMIT_INTENT_FILE);
        } catch {
          // Publication already committed; a surviving marker only replays an idempotent repair.
        }
      }
      return stage.candidate;
    },
    discard: async (id: string) => {
      const privateDirectory = await browserDirectory(options.handle, PRIVATE_DIRECTORY, false);
      const stages = await browserDirectory(privateDirectory, STAGES_DIRECTORY, false);
      if (stages.removeEntry === undefined) throw new Error('browser-delete-unavailable');
      await stages.removeEntry(stageFileName(id));
    },
  });
};

export const createWorkspaceFsProfileFolderAtomicPublicationPort = <TUri>(options: Readonly<{
  readonly root: TUri;
  readonly workspaceFs: ProfileFolderAtomicWorkspaceFs<TUri>;
  readonly joinUri: (root: TUri, ...segments: readonly string[]) => TUri;
  readonly loaded: LoadedProfileFolderWorkspace;
  readonly digest?: ProfileFolderDigest;
}>): ProfileFolderAtomicPublicationPort => {
  const digest = options.digest ?? defaultProfileFolderDigest();
  const privateUri = options.joinUri(options.root, PRIVATE_DIRECTORY);
  const stagesUri = options.joinUri(privateUri, STAGES_DIRECTORY);
  const manifestUri = options.joinUri(privateUri, MANIFEST_FILE);
  const commitIntentUri = options.joinUri(privateUri, COMMIT_INTENT_FILE);
  const reader = createWorkspaceFsProfileFolderAdapter({
    workspaceFs: options.workspaceFs,
    joinUri: options.joinUri,
    digest,
  });

  const publishedRevision = async (): Promise<number | null> => {
    let hasManifest = false;
    try {
      hasManifest = (await options.workspaceFs.stat(manifestUri)).type === FILE_TYPE;
    } catch {
      hasManifest = false;
    }
    if (!hasManifest) return options.loaded.snapshot.revision;
    return decodeManifestRevision(parseJson(await options.workspaceFs.readFile(manifestUri)));
  };

  const memberUri = (path: string): TUri => options.joinUri(options.root, ...path.split('/'));

  const writeCanonicalMembers = async (
    previous: LoadedProfileFolderWorkspace,
    candidate: LoadedProfileFolderWorkspace,
  ): Promise<void> => {
    const kept = new Set(candidate.files.map(file => file.path));
    for (const file of candidate.files) {
      const segments = file.path.split('/');
      let directory = options.root;
      for (const segment of segments.slice(0, -1)) {
        directory = options.joinUri(directory, segment);
        await options.workspaceFs.createDirectory(directory);
      }
      await options.workspaceFs.writeFile(
        options.joinUri(directory, segments[segments.length - 1]!),
        file.bytes.slice(),
      );
    }
    for (const file of previous.files) {
      if (kept.has(file.path)) continue;
      await options.workspaceFs.delete(memberUri(file.path), {
        recursive: false,
        useTrash: false,
      });
    }
  };

  const isFile = async (uri: TUri): Promise<boolean> => {
    try {
      return (await options.workspaceFs.stat(uri)).type === FILE_TYPE;
    } catch {
      return false;
    }
  };

  const removeFile = async (uri: TUri): Promise<void> => options.workspaceFs.delete(uri, {
    recursive: false,
    useTrash: false,
  });

  // Roll a decided-but-incomplete commit forward. Idempotent: it rewrites exactly the members the
  // interrupted commit was writing, republishes the same revision, and only then drops the marker.
  const completePendingCommit = async (): Promise<void> => {
    if (!await isFile(commitIntentUri)) return;
    const intent = decodeCommitIntent(
      parseJson(await options.workspaceFs.readFile(commitIntentUri)),
    );
    const stageUri = options.joinUri(stagesUri, stageFileName(intent.id));
    if (!await isFile(stageUri)) {
      // The staged candidate is already gone, so the manifest write it was deleted after must have
      // landed. Anything else is a folder this port cannot repair, and must not be read as settled.
      if (await publishedRevision() !== intent.nextRevision) {
        throw new Error('unrepairable-partial-commit');
      }
      await removeFile(commitIntentUri);
      return;
    }
    const record = await decodeStage(
      parseJson(await options.workspaceFs.readFile(stageUri)),
      digest,
    );
    if (record.candidate.snapshot.revision !== intent.nextRevision) {
      throw new Error('unrepairable-partial-commit');
    }
    const opened = await reader.open({ root: options.root, lastValid: options.loaded });
    if (!opened.ok) throw new Error('workspace-published-read-failed');
    await writeCanonicalMembers(opened.active, record.candidate);
    await options.workspaceFs.writeFile(
      manifestUri,
      encodeJson(serializeManifest(intent.nextRevision)),
    );
    await removeFile(stageUri);
    await removeFile(commitIntentUri);
  };

  const inspect = async () => {
    await completePendingCommit();
    // AC-1: re-read the authoritative published revision AND every canonical member.
    const revision = await publishedRevision();
    const opened = await reader.open({ root: options.root, lastValid: options.loaded });
    if (!opened.ok) throw new Error('workspace-published-read-failed');
    const published = profileFolderWorkspaceAtRevision(opened.active, revision);
    const staging: ProfileFolderStagingRecord[] = [];
    let hasStages = false;
    try {
      hasStages = (await options.workspaceFs.stat(stagesUri)).type === 2;
    } catch {
      hasStages = false;
    }
    if (!hasStages) return Object.freeze({ published, staging: Object.freeze(staging) });
    const entries = await options.workspaceFs.readDirectory(stagesUri);
    // ⛔ A FOREIGN ENTRY MUST NOT PIN THE SESSION — see the browser port: an uninspectable folder
    // has no action that can clear it. Entries not named like a stage file are ignored; a file
    // that IS named like one still fails closed when it cannot be decoded.
    const admitted = entries.flatMap(([name, type]) => {
      const id = stageIdFromFileName(name);
      if (type !== FILE_TYPE || id === null) return [];
      return [Object.freeze({ id, name })];
    }).sort((left, right) => compareProfileFolderPaths(left.id, right.id));
    for (const entry of admitted) {
      const uri = options.joinUri(stagesUri, entry.name);
      const record = await decodeStage(parseJson(await options.workspaceFs.readFile(uri)), digest);
      if (record.id !== entry.id) throw new Error('invalid-stage-id');
      staging.push(record);
    }
    return Object.freeze({ published, staging: Object.freeze(staging) });
  };

  return Object.freeze({
    inspect,
    stage: async (input: ProfileFolderStagingRecord) => {
      const current = await inspect();
      if (current.staging.some(record => record.id === input.id)) throw new Error('stage-exists');
      await options.workspaceFs.createDirectory(privateUri);
      await options.workspaceFs.createDirectory(stagesUri);
      await options.workspaceFs.writeFile(
        options.joinUri(stagesUri, stageFileName(input.id)),
        encodeJson(serializeStage(input)),
      );
    },
    commit: async (input: CommitInput) => {
      const current = await inspect();
      if (!snapshotsEqual(current.published.snapshot, input.expected)) throw new Error('stale');
      const stage = current.staging.find(record => record.id === input.id);
      if (stage === undefined || !snapshotsEqual(stage.expected, input.expected)) {
        throw new Error('missing-stage');
      }
      if (stage.candidate.snapshot.revision !== input.nextRevision) throw new Error('revision-mismatch');
      await options.workspaceFs.createDirectory(privateUri);
      await options.workspaceFs.writeFile(
        commitIntentUri,
        encodeJson(serializeCommitIntent(input.id, input.nextRevision)),
      );
      await writeCanonicalMembers(current.published, stage.candidate);
      await options.workspaceFs.writeFile(
        manifestUri,
        encodeJson(serializeManifest(input.nextRevision)),
      );
      try {
        await removeFile(options.joinUri(stagesUri, stageFileName(input.id)));
      } catch {
        // Publication already committed; cleanup remains best effort.
      }
      try {
        await removeFile(commitIntentUri);
      } catch {
        // Publication already committed; a surviving marker only replays an idempotent repair.
      }
      return stage.candidate;
    },
    discard: async (id: string) => options.workspaceFs.delete(
      options.joinUri(stagesUri, stageFileName(id)),
      { recursive: false, useTrash: false },
    ),
  });
};
