import { describe, expect, test } from 'vitest';
import {
  createBrowserProfileFolderAtomicPublicationPort,
  createWorkspaceFsProfileFolderAtomicPublicationPort,
  type LoadedProfileFolderWorkspace,
  type PlaygroundBrowserDirectoryHandle,
  type PlaygroundBrowserFileHandle,
  type ProfileFolderAtomicWorkspaceFs,
} from '../index.js';

const encoder = new TextEncoder();
const baselineBytes = encoder.encode('schemaVersion: designer-profile/v1\nid: atomic-host\ntheme: day\n');
const candidateBytes = encoder.encode('schemaVersion: designer-profile/v1\nid: atomic-host\ntheme: night\n');
const baselineHash = 'sha256:cfcc24a8c554379c6e1aed574ae70e5df731640f3de69c58de55697d5c090997' as const;
const candidateHash = 'sha256:423f1840854d7c0d68e27b6f055be2b1d27c14a1c6e740413c7a525afdba3046' as const;
const workspace = (
  revision: number,
  bytes: Uint8Array,
  hash: `sha256:${string}`,
): LoadedProfileFolderWorkspace => Object.freeze({
  files: Object.freeze([Object.freeze({ path: 'designer.yaml', bytes, hash })]),
  snapshot: Object.freeze({
    revision,
    files: Object.freeze({ 'designer.yaml': Object.freeze({ hash }) }),
  }),
});

const externalBytes = encoder.encode('schemaVersion: designer-profile/v1\nid: atomic-host\ntheme: EXTERNAL\n');
const BASELINE = workspace(7, baselineBytes, baselineHash);
const CANDIDATE = workspace(8, candidateBytes, candidateHash);
const digest = async (_algorithm: 'SHA-256', bytes: Uint8Array): Promise<ArrayBuffer> => (
  globalThis.crypto.subtle.digest('SHA-256', bytes.slice())
);
const stage = Object.freeze({ id: 'host-stage', expected: BASELINE.snapshot, candidate: CANDIDATE });

type OpaqueUri = Readonly<{ segments: readonly string[]; readonly fsPath: never }>;

const workspaceFsHost = () => {
  const files = new Map<string, Uint8Array>();
  const directories = new Set<string>(['root']);
  files.set('root/designer.yaml', baselineBytes.slice());
  const trace: string[] = [];
  const key = (uri: OpaqueUri): string => uri.segments.join('/');
  const uri = (...segments: readonly string[]): OpaqueUri => Object.freeze({
    segments: Object.freeze([...segments]),
    get fsPath(): never { throw new Error('fsPath must remain opaque'); },
  });
  const joinUri = (root: OpaqueUri, ...segments: readonly string[]): OpaqueUri => uri(
    ...root.segments,
    ...segments,
  );
  const fs: ProfileFolderAtomicWorkspaceFs<OpaqueUri> = Object.freeze({
    stat: async (value: OpaqueUri) => {
      if (directories.has(key(value))) {
        return Object.freeze({ type: 2, size: 0 });
      }
      const valueBytes = files.get(key(value));
      if (valueBytes === undefined) throw new Error('missing-entry');
      return Object.freeze({ type: 1, size: valueBytes.byteLength });
    },
    readDirectory: async (value: OpaqueUri) => {
      const prefix = `${key(value)}/`;
      if (!directories.has(key(value))) throw new Error('missing-directory');
      const names = new Map<string, number>();
      for (const directory of directories) {
        if (directory.startsWith(prefix)) {
          const name = directory.slice(prefix.length).split('/')[0];
          if (name) names.set(name, 2);
        }
      }
      for (const file of files.keys()) {
        if (file.startsWith(prefix)) {
          const remainder = file.slice(prefix.length);
          const name = remainder.split('/')[0];
          if (name) names.set(name, remainder.includes('/') ? 2 : 1);
        }
      }
      return Object.freeze([...names.entries()].map(entry => Object.freeze(entry)));
    },
    readFile: async (value: OpaqueUri) => {
      trace.push(`read:${key(value)}`);
      const valueBytes = files.get(key(value));
      if (valueBytes === undefined) throw new Error('missing-file');
      return valueBytes.slice();
    },
    createDirectory: async (value: OpaqueUri) => {
      trace.push(`mkdir:${key(value)}`);
      directories.add(key(value));
    },
    writeFile: async (value: OpaqueUri, content: Uint8Array) => {
      trace.push(`write:${key(value)}`);
      files.set(key(value), content.slice());
    },
    delete: async (value: OpaqueUri) => {
      trace.push(`delete:${key(value)}`);
      if (!files.delete(key(value))) throw new Error('missing-file');
    },
  });
  return { fs, root: uri('root'), joinUri, trace, files };
};

interface BrowserFileNode { bytes: Uint8Array }
interface BrowserDirectoryNode { entries: Map<string, BrowserFileNode | BrowserDirectoryNode> }
const browserHost = () => {
  const rootNode: BrowserDirectoryNode = {
    entries: new Map([['designer.yaml', { bytes: baselineBytes.slice() }]]),
  };
  const trace: string[] = [];
  const fileHandle = (name: string, node: BrowserFileNode): PlaygroundBrowserFileHandle => ({
    kind: 'file',
    name,
    getFile: async () => ({ size: node.bytes.byteLength, arrayBuffer: async () => node.bytes.slice().buffer }),
    createWritable: async () => {
      let pending = new Uint8Array();
      return {
        write: async (content) => { pending = content.slice(); },
        close: async () => {
          trace.push(`close:${name}`);
          node.bytes = pending;
        },
      };
    },
  });
  const directoryHandle = (
    name: string,
    node: BrowserDirectoryNode,
  ): PlaygroundBrowserDirectoryHandle => ({
    kind: 'directory',
    name,
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (childName, options) => {
      let child = node.entries.get(childName);
      if (child === undefined && options?.create === true) {
        child = { bytes: new Uint8Array() };
        node.entries.set(childName, child);
      }
      if (child === undefined || 'entries' in child) throw new Error('missing-file');
      return fileHandle(childName, child);
    },
    getDirectoryHandle: async (childName, options) => {
      let child = node.entries.get(childName);
      if (child === undefined && options?.create === true) {
        child = { entries: new Map() };
        node.entries.set(childName, child);
      }
      if (child === undefined || !('entries' in child)) throw new Error('missing-directory');
      return directoryHandle(childName, child);
    },
    removeEntry: async (childName) => {
      trace.push(`remove:${childName}`);
      if (!node.entries.delete(childName)) throw new Error('missing-entry');
    },
    entries: async function* () {
      for (const [childName, child] of node.entries) {
        yield [
          childName,
          'entries' in child ? directoryHandle(childName, child) : fileHandle(childName, child),
        ] as const;
      }
    },
  });
  return { handle: directoryHandle('root', rootNode), trace, rootNode };
};

describe('profile folder host atomic publication ports', () => {
  test('workspace.fs keeps URIs opaque and publishes the manifest after staging closes', async () => {
    const host = workspaceFsHost();
    const port = createWorkspaceFsProfileFolderAtomicPublicationPort({
      root: host.root,
      workspaceFs: host.fs,
      joinUri: host.joinUri,
      loaded: BASELINE,
      digest,
    });

    await port.stage(stage);
    const staged = await port.inspect();
    expect(staged.published.snapshot).toEqual(BASELINE.snapshot);
    expect(staged.staging.map(value => value.id)).toEqual(['host-stage']);
    await port.commit({ id: stage.id, expected: stage.expected, nextRevision: 8 });

    const stageWrite = host.trace.findIndex(value => (
      value.startsWith('write:') && value.endsWith('/stages/stage-host-stage.json')
    ));
    const manifestWrite = host.trace.findIndex(value => (
      value.startsWith('write:') && value.endsWith('/manifest.json')
    ));
    expect(stageWrite).toBeGreaterThanOrEqual(0);
    expect(manifestWrite).toBeGreaterThan(stageWrite);
    const reopened = await port.inspect();
    expect(reopened.published.snapshot).toEqual(CANDIDATE.snapshot);
    expect(reopened.staging).toEqual([]);
  });

  test('browser directory publication closes the inactive stage before manifest publication', async () => {
    const host = browserHost();
    const port = createBrowserProfileFolderAtomicPublicationPort({
      handle: host.handle,
      loaded: BASELINE,
      digest,
    });

    await port.stage(stage);
    expect((await port.inspect()).staging.map(value => value.id)).toEqual(['host-stage']);
    await port.commit({ id: stage.id, expected: stage.expected, nextRevision: 8 });

    // AC-2: the candidate closes in the inactive stage first, the canonical members are written
    // through, and the manifest/revision publication is still last and the only commit point. The
    // commit-intent marker brackets the member writes so an interrupted publication is repairable.
    expect(host.trace).toEqual([
      'close:stage-host-stage.json',
      'close:commit.json',
      'close:designer.yaml',
      'close:manifest.json',
      'remove:stage-host-stage.json',
      'remove:commit.json',
    ]);
    const reopened = await port.inspect();
    expect(reopened.published.snapshot).toEqual(CANDIDATE.snapshot);
    expect(reopened.staging).toEqual([]);
  });

  /**
   * ⛔ A HALF-PUBLISHED FOLDER MUST NOT READ AS SETTLED. `commit()` writes the canonical members
   * one at a time and only then the manifest revision, so an interruption anywhere in between left
   * the folder holding the NEW bytes under the OLD manifest revision, with no record that a
   * publication had been decided and no path that could finish or undo it. Every later reader —
   * including the compare-and-swap itself — then treated that mixture as the authoritative
   * revision. The commit-intent marker makes the decision durable, and the staged candidate it
   * names is still on disk, so the next inspection rolls the commit forward.
   */
  test('workspace.fs repairs a commit interrupted before the manifest landed', async () => {
    const host = workspaceFsHost();
    let failManifestWrite = true;
    const fs: ProfileFolderAtomicWorkspaceFs<OpaqueUri> = Object.freeze({
      ...host.fs,
      writeFile: async (uri: OpaqueUri, content: Uint8Array) => {
        if (failManifestWrite && uri.segments[uri.segments.length - 1] === 'manifest.json') {
          failManifestWrite = false;
          throw new Error('injected publication interruption');
        }
        return host.fs.writeFile(uri, content);
      },
    });
    const port = createWorkspaceFsProfileFolderAtomicPublicationPort({
      root: host.root,
      workspaceFs: fs,
      joinUri: host.joinUri,
      loaded: BASELINE,
      digest,
    });

    await port.stage(stage);
    await expect(
      port.commit({ id: stage.id, expected: stage.expected, nextRevision: 8 }),
    ).rejects.toThrow();

    // ⛔ The members are already through, so the folder is NOT at revision 7 any more.
    expect(host.files.get('root/designer.yaml')).toEqual(candidateBytes);

    const repaired = await port.inspect();
    expect(repaired.published.snapshot).toEqual(CANDIDATE.snapshot);
    expect(repaired.staging).toEqual([]);
    expect(host.files.has('root/.hexasync-profile-workspace/commit.json')).toBe(false);

    // The repair is settled, not replayed: a second inspection sees the same published revision.
    const reopened = await port.inspect();
    expect(reopened.published.snapshot).toEqual(CANDIDATE.snapshot);
    expect(reopened.staging).toEqual([]);
  });

  /**
   * ⛔ ONE FOREIGN FILE MUST NOT PIN A SESSION IN AN UNINSPECTABLE CONFLICT. `inspect()` threw on
   * the first entry under the stages directory that was not a decodable stage, and an
   * uninspectable folder has no action that can clear it — `discard` needs an inspection to find
   * its stage. A `.DS_Store`, an editor swapfile or a stray directory is not this protocol's
   * record, so it is ignored; an entry that IS named like a stage still fails closed, because it
   * may hold a user's unpublished work.
   */
  test('workspace.fs ignores foreign entries under the stages directory', async () => {
    const host = workspaceFsHost();
    const port = createWorkspaceFsProfileFolderAtomicPublicationPort({
      root: host.root,
      workspaceFs: host.fs,
      joinUri: host.joinUri,
      loaded: BASELINE,
      digest,
    });

    await port.stage(stage);
    host.files.set(
      'root/.hexasync-profile-workspace/stages/.DS_Store',
      encoder.encode('not a stage'),
    );

    const inspected = await port.inspect();
    expect(inspected.staging.map(value => value.id)).toEqual(['host-stage']);

    // A file named like a stage that cannot be decoded still refuses: it may carry user work.
    host.files.set(
      'root/.hexasync-profile-workspace/stages/stage-truncated.json',
      encoder.encode('{"schemaVersion":1,'),
    );
    await expect(port.inspect()).rejects.toThrow();
  });

  test('workspace.fs commit writes the canonical members through and a later external edit is still detected', async () => {
    const host = workspaceFsHost();
    const port = createWorkspaceFsProfileFolderAtomicPublicationPort({
      root: host.root,
      workspaceFs: host.fs,
      joinUri: host.joinUri,
      loaded: BASELINE,
      digest,
    });

    await port.stage(stage);
    await port.commit({ id: stage.id, expected: stage.expected, nextRevision: 8 });

    // AC-2: the published folder, not only the manifest, now holds the committed bytes.
    expect(host.files.get('root/designer.yaml')).toEqual(candidateBytes);

    // AC-1: an external edit made after publication is re-read by inspect().
    host.files.set('root/designer.yaml', externalBytes.slice());
    const reopened = await port.inspect();
    expect(reopened.published.snapshot.revision).toBe(8);
    expect(reopened.published.snapshot.files['designer.yaml']!.hash).not.toBe(candidateHash);
    expect(reopened.published.files[0]!.bytes).toEqual(externalBytes);
  });

  test('browser commit writes the canonical members through and a later external edit is still detected', async () => {
    const host = browserHost();
    const port = createBrowserProfileFolderAtomicPublicationPort({
      handle: host.handle,
      loaded: BASELINE,
      digest,
    });

    await port.stage(stage);
    await port.commit({ id: stage.id, expected: stage.expected, nextRevision: 8 });

    const member = host.rootNode.entries.get('designer.yaml') as { bytes: Uint8Array };
    expect(member.bytes).toEqual(candidateBytes);

    member.bytes = externalBytes.slice();
    const reopened = await port.inspect();
    expect(reopened.published.snapshot.revision).toBe(8);
    expect(reopened.published.snapshot.files['designer.yaml']!.hash).not.toBe(candidateHash);
    expect(reopened.published.files[0]!.bytes).toEqual(externalBytes);
  });
});
