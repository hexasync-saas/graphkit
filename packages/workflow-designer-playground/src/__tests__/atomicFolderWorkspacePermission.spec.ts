import { describe, expect, test } from 'vitest';
import {
  createBrowserProfileFolderAtomicSaveSession,
  type LoadedProfileFolderWorkspace,
  type ProfileFolderAtomicPublicationPort,
  type ProfileFolderStagingRecord,
  type ProfileFolderWorkspaceFile,
} from '../index.js';

const bytes = new TextEncoder().encode('schemaVersion: designer-profile/v1\nid: permission\n');
const hash = 'sha256:6d833b09d7f5947775ccaaf26f92a631bfb896e7d139bd9d11fbe982784d821c' as const;
const file: ProfileFolderWorkspaceFile = Object.freeze({
  path: 'designer.yaml',
  bytes,
  hash,
});
const loaded: LoadedProfileFolderWorkspace = Object.freeze({
  files: Object.freeze([file]),
  snapshot: Object.freeze({
    revision: 4,
    files: Object.freeze({ 'designer.yaml': Object.freeze({ hash }) }),
  }),
});
const digest = async (_algorithm: 'SHA-256', value: Uint8Array): Promise<ArrayBuffer> => (
  globalThis.crypto.subtle.digest('SHA-256', value.slice())
);

const publication = (
  calls: string[],
  staging: readonly ProfileFolderStagingRecord[] = Object.freeze([]),
): ProfileFolderAtomicPublicationPort => Object.freeze({
  inspect: async () => {
    calls.push('inspect');
    return Object.freeze({ published: loaded, staging });
  },
  stage: async () => {
    calls.push('stage');
    throw new Error('stop after the permission boundary');
  },
  commit: async () => {
    calls.push('commit');
    throw new Error('commit must not run');
  },
  discard: async () => {
    calls.push('discard');
  },
});

describe('browser profile-folder write permission', () => {
  test('stops before save-time comparison when readwrite permission is denied', async () => {
    const calls: string[] = [];
    const permissionCalls: string[] = [];
    const session = await createBrowserProfileFolderAtomicSaveSession({
      loaded,
      publication: publication(calls),
      digest,
      handle: Object.freeze({
        queryPermission: async (options: Readonly<{ mode: 'read' | 'readwrite' }>) => {
          permissionCalls.push(`query:${options.mode}`);
          return 'denied' as const;
        },
        requestPermission: async (options: Readonly<{ mode: 'read' | 'readwrite' }>) => {
          permissionCalls.push(`request:${options.mode}`);
          return 'denied' as const;
        },
      }),
    });
    calls.length = 0;

    const result = await session.save([file]);

    expect(permissionCalls).toEqual(['query:readwrite']);
    expect(calls).toEqual([]);
    expect(result.active).toBe(loaded);
    expect(result.diagnostics.map(value => value.code)).toEqual([
      'DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED',
    ]);
  });

  test('requests readwrite only after a prompt and then enters the authoritative save path', async () => {
    const calls: string[] = [];
    const permissionCalls: string[] = [];
    const session = await createBrowserProfileFolderAtomicSaveSession({
      loaded,
      publication: publication(calls),
      digest,
      createStageId: () => 'permission-stage',
      handle: Object.freeze({
        queryPermission: async (options: Readonly<{ mode: 'read' | 'readwrite' }>) => {
          permissionCalls.push(`query:${options.mode}`);
          return 'prompt' as const;
        },
        requestPermission: async (options: Readonly<{ mode: 'read' | 'readwrite' }>) => {
          permissionCalls.push(`request:${options.mode}`);
          return 'granted' as const;
        },
      }),
    });
    calls.length = 0;

    const result = await session.save([file]);

    expect(permissionCalls).toEqual(['query:readwrite', 'request:readwrite']);
    expect(calls).toEqual(['inspect', 'stage']);
    expect(result.diagnostics.map(value => value.code)).toEqual([
      'DESIGNER_PROFILE_FOLDER_STAGE_FAILED',
    ]);
  });

  test('permission denial preserves an existing recovery decision', async () => {
    const calls: string[] = [];
    const abandoned = Object.freeze({
      id: 'permission-recovery-stage',
      expected: loaded.snapshot,
      candidate: loaded,
    });
    const session = await createBrowserProfileFolderAtomicSaveSession({
      loaded,
      publication: publication(calls, Object.freeze([abandoned])),
      digest,
      handle: Object.freeze({
        queryPermission: async (_options: Readonly<{ mode: 'read' | 'readwrite' }>) => (
          'denied' as const
        ),
        requestPermission: async (_options: Readonly<{ mode: 'read' | 'readwrite' }>) => (
          'denied' as const
        ),
      }),
    });
    expect(session.getView().status).toBe('recovery');
    calls.length = 0;

    const denied = await session.save([file]);

    expect(denied.status).toBe('recovery');
    expect(denied.actions).toEqual(expect.arrayContaining(['recover', 'discard']));
    expect(denied.diagnostics.map(value => value.code)).toEqual([
      'DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED',
    ]);
    expect(calls).toEqual([]);
  });
});
