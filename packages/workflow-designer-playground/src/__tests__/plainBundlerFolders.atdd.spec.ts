import { webcrypto } from 'node:crypto';
import { expect, test } from 'vitest';
import { prepareDesignerYamlDocumentImport } from '@beehexa/workflow-designer-core';
import {
  createBrowserProfileFolderAdapter,
  createBrowserProfileFolderAtomicSaveSession,
  canonicalizeProfileFolderWorkspaceFiles,
  type PlaygroundBrowserDirectoryHandle,
} from '../profileFolderSession.js';

const encoder = new TextEncoder();
const baseline = () => canonicalizeProfileFolderWorkspaceFiles([
  { path: 'designer.yaml', bytes: encoder.encode('schemaVersion: 1\n') },
], (algorithm, bytes) => webcrypto.subtle.digest(algorithm, bytes.slice()));

test('the shared YAML document parser admits handwritten sample data and refuses ambiguous keys', () => {
  const loaded = prepareDesignerYamlDocumentImport(encoder.encode('id: order-sync\nworkflow:\n  steps:\n    - id: start\n      rootStep: true\ndesign: {}\n'));
  expect(loaded).toMatchObject({ ok: true, value: { id: 'order-sync', workflow: { steps: [{ id: 'start', rootStep: true }] }, design: {} } });
  const duplicate = prepareDesignerYamlDocumentImport(encoder.encode('id: first\nid: second\n'));
  expect(duplicate.ok).toBe(false);
  expect(duplicate.diagnostics[0]?.safeDetails).toMatchObject({ parserCode: 'DUPLICATE_KEY' });
});

test.each([
  [new Uint8Array([0xc3, 0x28]), 'DESIGNER_PROFILE_YAML_MALFORMED'],
  [encoder.encode('id: &identity order-sync\ncopy: *identity\n'), 'DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN'],
  [encoder.encode(`value: ${'['.repeat(100)}null${']'.repeat(100)}\n`), 'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED'],
])('shared sample parsing refuses unsafe bytes or trees with %s', (bytes, code) => {
  const result = prepareDesignerYamlDocumentImport(bytes);
  expect(result.ok).toBe(false);
  expect(result.diagnostics.map(item => item.code)).toContain(code);
});

test.each([
  [false, 'DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT'],
  [true, 'DESIGNER_PROFILE_FOLDER_UNSUPPORTED'],
])('a browser without folder capabilities refuses and retains the last valid folder (%s)', async (isSecureContext, code) => {
  const loaded = await baseline();
  const adapter = createBrowserProfileFolderAdapter({ isSecureContext });
  expect(adapter.getCapabilities().folderOpen).toBe(false);
  const result = await adapter.open({ lastValid: loaded });
  expect(result.ok).toBe(false);
  expect(result.active).toBe(loaded);
  expect(result.diagnostics.map(item => item.code)).toEqual([code]);
});

test.each(['getFileHandle', 'getDirectoryHandle', 'removeEntry'] as const)('missing %s refuses before invoking remaining writable methods', async (missingMethod) => {
  const loaded = await baseline();
  const writes: string[] = [];
  const handle: PlaygroundBrowserDirectoryHandle = {
    kind: 'directory', name: 'read-only',
    queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    ...(missingMethod === 'getFileHandle' ? {} : {
      getFileHandle: async () => { writes.push('getFileHandle'); throw new Error('Must refuse before file creation'); },
    }),
    ...(missingMethod === 'getDirectoryHandle' ? {} : {
      getDirectoryHandle: async (_name, options) => {
        if (options?.create) writes.push('getDirectoryHandle');
        throw new Error('No staging directory exists');
      },
    }),
    ...(missingMethod === 'removeEntry' ? {} : {
      removeEntry: async () => { writes.push('removeEntry'); throw new Error('Must refuse before deletion'); },
    }),
    entries: async function* () {
      yield ['designer.yaml', { kind: 'file', name: 'designer.yaml', getFile: async () => ({ size: loaded.files[0]!.bytes.byteLength, arrayBuffer: async () => loaded.files[0]!.bytes.slice().buffer }) }];
    },
  };
  const browser = await createBrowserProfileFolderAtomicSaveSession({
    loaded, handle, digest: (algorithm, bytes) => webcrypto.subtle.digest(algorithm, bytes.slice()),
  });
  const result = await browser.save(loaded.files);
  expect(result.diagnostics.map(item => item.code)).toEqual(['DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED']);
  expect(result.active.files).toEqual(loaded.files);
  expect(result.active.snapshot).toEqual(loaded.snapshot);
  expect(writes).toEqual([]);
  browser.dispose();
});
