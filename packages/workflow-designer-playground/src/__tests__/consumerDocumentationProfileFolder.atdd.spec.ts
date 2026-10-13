import {
  canonicalizeProfileFolderWorkspaceFiles,
  createWorkspaceFsProfileFolderAdapter,
  type LoadedProfileFolderWorkspace,
  type ProfileFolderWorkspaceFs,
} from '../profileFolderSession.js';
import { describe, expect, test } from 'vitest';
const encoder = new TextEncoder();
const digest = async (): Promise<ArrayBuffer> => new Uint8Array(32).buffer;
const bytes = (text: string): Uint8Array => encoder.encode(text);
type Uri = Readonly<{ path: string }>;

const workspaceFixture = (includeArbitraryRoot = false): Readonly<{
  fs: ProfileFolderWorkspaceFs<Uri>;
  reads: readonly string[];
}> => {
  const listings: Record<string, readonly (readonly [string, number])[]> = {
    '/profile': [
      ['designer.yaml', 1], ['rules', 2], ['samples', 2], ['themes', 2],
      ['.hexasync-profile-workspace', 2],
      ...(includeArbitraryRoot ? [['other', 2] as const] : []),
    ],
    '/profile/rules': [['nested', 2]],
    '/profile/rules/nested': [['rule.any', 1]],
    '/profile/samples': [['nested', 2]],
    '/profile/samples/nested': [['example.yaml', 1]],
    '/profile/themes': [['nested', 2]],
    '/profile/themes/nested': [['theme.any', 1]],
    '/profile/.hexasync-profile-workspace': [['manifest.json', 1], ['commit.json', 1], ['stages', 2]],
    '/profile/.hexasync-profile-workspace/stages': [['stage-commit-1.json', 1]],
    '/profile/other': [['foreign.txt', 1]],
  };
  const files: Record<string, Uint8Array> = {
    '/profile/designer.yaml': bytes('profile'),
    '/profile/rules/nested/rule.any': bytes('rule'),
    '/profile/samples/nested/example.yaml': bytes('sample'),
    '/profile/themes/nested/theme.any': bytes('theme'),
    '/profile/.hexasync-profile-workspace/manifest.json': bytes('{"schemaVersion":1,"revision":null}'),
    '/profile/.hexasync-profile-workspace/commit.json': bytes('{"schemaVersion":1,"id":"commit-1","nextRevision":1}'),
    '/profile/.hexasync-profile-workspace/stages/stage-commit-1.json': bytes('{}'),
    '/profile/other/foreign.txt': bytes('foreign'),
  };
  const reads: string[] = [];
  return {
    reads,
    fs: {
      stat: async uri => ({ type: listings[uri.path] === undefined ? 1 : 2, size: files[uri.path]?.byteLength ?? 0 }),
      readDirectory: async uri => listings[uri.path] ?? [],
      readFile: async uri => {
        reads.push(uri.path);
        const value = files[uri.path];
        if (value === undefined) throw new Error('missing fixture file');
        return value;
      },
    },
  };
};
const emptyWorkspace = async (): Promise<LoadedProfileFolderWorkspace> =>
  canonicalizeProfileFolderWorkspaceFiles([{ path: 'designer.yaml', bytes: bytes('last-valid') }], digest);

describe('Story 6.20 profile folder contract documentation (ATDD)', () => {
  test('[P0] observes the complete workspace vocabulary and private-tree exclusion through the real adapter', async () => {
    const fixture = workspaceFixture();
    const adapter = createWorkspaceFsProfileFolderAdapter({
      workspaceFs: fixture.fs,
      joinUri: (root, ...segments) => ({ path: [root.path, ...segments].join('/') }),
      digest,
    });
    const opened = await adapter.open({ root: { path: '/profile' }, lastValid: await emptyWorkspace() });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.active.files.map(file => file.path)).toEqual([
      'designer.yaml', 'rules/nested/rule.any', 'samples/nested/example.yaml', 'themes/nested/theme.any',
    ]);
    expect(fixture.reads).not.toEqual(expect.arrayContaining([
      '/profile/.hexasync-profile-workspace/manifest.json',
      '/profile/.hexasync-profile-workspace/commit.json',
      '/profile/.hexasync-profile-workspace/stages/stage-commit-1.json',
    ]));

    const foreign = workspaceFixture(true);
    const rejectingAdapter = createWorkspaceFsProfileFolderAdapter({
      workspaceFs: foreign.fs,
      joinUri: (root, ...segments) => ({ path: [root.path, ...segments].join('/') }),
      digest,
    });
    const rejected = await rejectingAdapter.open({ root: { path: '/profile' }, lastValid: opened.active });
    expect(rejected.ok).toBe(false);
    expect(rejected.diagnostics.map(diagnostic => diagnostic.code)).toContain('DESIGNER_PROFILE_FOLDER_MEMBER_INVALID');
  });

});
