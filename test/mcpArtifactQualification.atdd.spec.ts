import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  assertPortableMcpDocument, indexedMcpDocuments, proveMcpRuntimeFilesystem,
  qualifyMcpLaunchOrigin, validateMcpDocumentResponse,
} from '../qa/designer-profile-pipeline/consumerQualification.mjs';

const directories: string[] = [];
afterEach(() => { for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true }); });
const directory = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'designer-mcp-boundary-')));
  directories.push(root);
  return root;
};
const index = (rows: readonly string[], count = rows.length) => [
  '# Workflow Designer MCP', `## Complete addressable surface (${count})`,
  '| uri | mimeType | access path | identity | description |',
  '| --- | --- | --- | --- | --- |',
  ...rows.map(uri => `| \`${uri}\` | \`text/markdown\` | \`resources/read\` | \`document\` | A consumer document |`),
  '## Reading path',
].join('\n');
const response = (uri: string, text: string) => ({ result: { contents: [{ uri, text, mimeType: 'text/markdown' }] } });

describe('Installed MCP index and document boundaries', () => {
  it('rejects an index link whose target is missing from its addressable surface', () => {
    const text = index(['bwd://index', 'bwd://tool/bwd_trace_node_rule']) + '\n[Missing](bwd://docs/not-shipped)';
    expect(() => indexedMcpDocuments(text)).toThrow('bwd://docs/not-shipped');
  });
  it.each([
    index(['bwd://index', 'bwd://docs/chapter'], 3),
    index(['bwd://index', 'bwd://docs/chapter']).replace('resources/read', 'tools/call'),
    index(['bwd://index', 'bwd://docs/chapter']).replace('bwd://docs/chapter', 'bwd://docs/../chapter'),
    index(['bwd://index', 'bwd://index']),
  ])('refuses malformed or incomplete installed index metadata', text => {
    expect(() => indexedMcpDocuments(text)).toThrow(/bwd:\/\/index/);
  });
  it.each([
    { error: { code: -32602, message: 'Unknown URI' } },
    { result: { contents: [] } },
    response('bwd://docs/another', '# Valid body, wrong identity'),
    response('bwd://docs/chapter', ' \n '),
    { result: { contents: [{ uri: 'bwd://docs/chapter', mimeType: 'text/markdown', blob: 'abc' }] } },
  ])('fails closed on an unreadable or mismatched indexed response', value => {
    expect(() => validateMcpDocumentResponse('bwd://docs/chapter', value)).toThrow('bwd://docs/chapter');
  });
  it.each([
    '/config/feats/project/dist/stdio.js',
    '/home/alice/build/private.md',
    'C:\\Users\\alice\\project\\README.md',
    'D:\\checkout\\project\\README.md',
    'file:///tmp/build/document.md',
    '\\\\build-host\\private-share\\document.md',
  ])('rejects machine-owned document path %s with the URI attached', path => {
    expect(() => validateMcpDocumentResponse('bwd://docs/chapter', response('bwd://docs/chapter', `Artifact: \`${path}\``)))
      .toThrow(/Machine-local path in bwd:\/\/docs\/chapter/);
  });
  it('rejects a physical build directory even outside conventional machine path prefixes', () => {
    expect(() => assertPortableMcpDocument('bwd://index', 'Built at /srv/build-846/docs', ['/srv/build-846']))
      .toThrow('/srv/build-846');
  });
});

describe('Physical MCP server origin', () => {
  it('rejects checkout entries, outside installations and linked entrypoints', async () => {
    const root = directory();
    const checkout = join(root, 'checkout'); const install = join(root, 'install'); const global = join(root, 'global');
    for (const path of [checkout, install, global]) mkdirSync(path);
    const sourceEntry = join(checkout, 'stdio.js'); const globalEntry = join(global, 'stdio.js');
    writeFileSync(sourceEntry, 'source'); writeFileSync(globalEntry, 'global');
    await expect(qualifyMcpLaunchOrigin({ entry: sourceEntry, installationRoot: install, checkoutRoot: checkout })).rejects.toThrow('cached-checkout');
    await expect(qualifyMcpLaunchOrigin({ entry: globalEntry, installationRoot: install, checkoutRoot: checkout })).rejects.toThrow('global-install');
    const linked = join(install, 'stdio.js'); symlinkSync(sourceEntry, linked);
    await expect(qualifyMcpLaunchOrigin({ entry: linked, installationRoot: install, checkoutRoot: checkout })).rejects.toThrow('workspace-link');
  });
});

describe('Actual Node runtime filesystem admission', () => {
  const controls = () => {
    const root = directory(); const work = join(root, 'artifact'); const checkout = join(root, 'checkout');
    mkdirSync(work); mkdirSync(checkout);
    const positiveFile = join(work, 'positive.txt'); writeFileSync(positiveFile, 'artifact-directory-read-control');
    const forbiddenFiles = (['source', 'bmad', 'sibling'] as const).map(scope => {
      const path = join(checkout, `${scope}.txt`); writeFileSync(path, `existing ${scope} data`);
      return { scope, path };
    });
    // Confirm the controller sees real files; ENOENT cannot qualify as isolation.
    for (const control of forbiddenFiles) readFileSync(control.path);
    const run = (extra: readonly string[] = []) => spawnSync(process.execPath, [
      '--permission', `--allow-fs-read=${work}`, '--allow-worker', ...extra,
      '-e', `console.log(JSON.stringify((${proveMcpRuntimeFilesystem.toString()})(${JSON.stringify({ positiveFile, checkoutRoot: checkout, forbiddenFiles })})))`,
    ], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' } });
    return { root, checkout, positiveFile, forbiddenFiles, run };
  };
  it('reads the admitted directory while denying existing source, BMAD and sibling files', () => {
    const f = controls(); const result = f.run();
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      positiveRead: true, childProcessAllowed: false,
      denied: f.forbiddenFiles.map(control => ({ ...control, code: 'ERR_ACCESS_DENIED' })),
    });
  });
  it('fails when a forbidden file is accidentally readable even though its parent is not admitted', () => {
    const f = controls(); const forbidden = f.forbiddenFiles[1]!;
    const result = f.run([`--allow-fs-read=${forbidden.path}`]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`Forbidden runtime read succeeded: ${forbidden.path}`);
  });
  it('fails when an overly broad ancestor read permission admits the checkout', () => {
    const f = controls(); const result = f.run([`--allow-fs-read=${f.root}`]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('admission missing or overbroad');
  });
  it('does not substitute a wrong positive-control body for a successful clean-directory read', () => {
    const f = controls(); writeFileSync(f.positiveFile, 'wrong data');
    const result = f.run();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Positive artifact-directory read control failed');
  });
});
