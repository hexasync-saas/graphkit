import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { runInNewContext } from 'node:vm';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import type { BuildOptions, BuildResult, Metafile } from 'esbuild';
import { afterEach, describe, expect, it } from 'vitest';
import { inspectModuleOwnership } from '../qa/designer-profile-pipeline/moduleOwnership.mjs';
import type { ModuleOwnershipInspection } from '../qa/designer-profile-pipeline/moduleOwnership.mjs';

const prefix = '@beehexa/workflow-designer-';
const temporaryRoots: string[] = [];
const hash = (bytes: Uint8Array) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

interface Fixture {
  root: string;
  entry: string;
  put(path: string, content: string): Promise<void>;
  pkg(name: string, files: Record<string, string>, manifest?: Record<string, unknown>, location?: string): Promise<string>;
  bundle(source: string, options?: BuildOptions, stdin?: boolean): Promise<BuildResult & { metafile: Metafile }>;
  inspect(result: BuildResult & { metafile: Metafile }, options?: Partial<Parameters<typeof inspectModuleOwnership>[0]>): Promise<ModuleOwnershipInspection>;
}

async function fixture(dependencies: Record<string, string>): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), 'designer-module-ownership-'));
  temporaryRoots.push(root);
  const entry = join(root, 'retained-consumer/consumer.mjs');
  const put = async (path: string, content: string) => {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  };
  await put('package.json', JSON.stringify({ name: 'fixture-owning-application', version: '1.0.0', type: 'module', dependencies }));
  return {
    root, entry, put,
    async pkg(name, files, manifest = {}, location = `node_modules/${name}`) {
      await put(`${location}/package.json`, JSON.stringify({ name, version: '1.0.0', type: 'module', exports: { '.': './dist/index.js' }, ...manifest }));
      for (const [path, content] of Object.entries(files)) await put(`${location}/${path}`, content);
      return join(root, location);
    },
    async bundle(source, options = {}, stdin = false) {
      await put('retained-consumer/consumer.mjs', source);
      const result = await build({
        absWorkingDir: root, bundle: true, write: false, metafile: true, platform: 'node', format: 'cjs',
        outfile: join(root, 'emitted/consumer.js'), logLevel: 'silent', ...options,
        ...(stdin ? { stdin: { contents: source, sourcefile: 'virtual-consumer.mjs', resolveDir: dirname(entry), loader: 'js' } } : { entryPoints: [entry] }),
      });
      if (!result.metafile) throw new Error('Fixture build did not retain its actual esbuild input graph');
      return { ...result, metafile: result.metafile };
    },
    async inspect(result, options = {}) {
      return inspectModuleOwnership({ metafile: result.metafile, workingDirectory: root, entry, mode: 'library', ...options });
    },
  };
}

function execute(result: BuildResult): Record<string, unknown> {
  const module = { exports: {} };
  const javascript = result.outputFiles!.find(file => file.path.endsWith('.js'))!;
  runInNewContext(javascript.text, { module, exports: module.exports });
  return module.exports;
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

describe('actual consumer module ownership', () => {
  it.each(['core', 'vanilla'])('rejects a declared but forbidden %s framework edge even when external', async component => {
    const owner = `${prefix}${component}`;
    const input = await fixture({ [owner]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' });
    await input.pkg(owner, { 'dist/index.js': "export {token} from 'react';\n" }, { dependencies: { react: '1.0.0' } });
    const result = await input.bundle(`export * from '${owner}';`, { external: ['react'] });
    const report = await input.inspect(result, { entryPackages: [owner], external: ['react'] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes(owner) && failure.includes('forbidden framework') && failure.includes('react'))).toBe(true);
    const ownedInput = report.inputs.find(file => file.package?.name === owner)!;
    expect(ownedInput.imports.find(edge => edge.specifier === 'react')?.external).toBe(true);
    expect(ownedInput.ancestry[0]).toEqual(['retained-consumer/consumer.mjs', `node_modules/${owner}/dist/index.js`]);
  });

  it('rejects laundering a neutral Core framework dependency through a declared helper', async () => {
    const core = `${prefix}core`;
    const input = await fixture({ [core]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' });
    await input.pkg('@fixture/helper', { 'dist/index.js': "export {token} from 'react';\n" }, { dependencies: { react: '1.0.0' } });
    await input.pkg(core, { 'dist/index.js': "export {token} from '@fixture/helper';\n" }, { dependencies: { '@fixture/helper': '1.0.0' } });
    const result = await input.bundle(`export * from '${core}';`);
    const report = await input.inspect(result, { entryPackages: [core] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes(core) && failure.includes('owned closure') && failure.includes('@fixture/helper/dist/index.js') && failure.includes('react/dist/index.js'))).toBe(true);
  });

  it('returns all independent direct ownership failures instead of stopping at the first external edge', async () => {
    const core = `${prefix}core`;
    const input = await fixture({ [core]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' });
    await input.pkg('@fixture/helper', { 'dist/index.js': 'export const answer = 42;\n' });
    await input.pkg(core, { 'dist/index.js': "export {token} from 'react'; export {answer} from '@fixture/helper';\n" });
    const result = await input.bundle(`export * from '${core}';`, { external: ['react', '@fixture/helper'] });
    const report = await input.inspect(result, { entryPackages: [core], external: ['react', '@fixture/helper'] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes('undeclared direct runtime dependency react'))).toBe(true);
    expect(report.failures.some(failure => failure.includes('undeclared direct runtime dependency @fixture/helper'))).toBe(true);
    expect(report.failures.some(failure => failure.includes('forbidden framework edge'))).toBe(true);
  });

  it('rejects an embedded declared library peer but permits the same declared owning-application closure', async () => {
    const adapter = `${prefix}react`;
    const input = await fixture({ [adapter]: '1.0.0', react: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' });
    await input.pkg(adapter, { 'dist/index.js': "export {token} from 'react';\n" }, { peerDependencies: { react: '1.0.0' } });
    const result = await input.bundle(`export * from '${adapter}';`);
    const library = await input.inspect(result, { entryPackages: [adapter] });
    expect(library.failures.some(failure => failure.includes(adapter) && failure.includes('embedded library peer react'))).toBe(true);
    const application = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'], entryPackages: [adapter] });
    expect(application.failures).toEqual([]);
    expect(application.pass).toBe(true);
    expect(execute(result).token).toEqual({});
  });

  it.each(['emitted-file', 'source-shadow'] as const)(
    'qualifies a relative private runtime import from its actual emitted location: %s',
    async placement => {
      const input = await fixture({});
      const location = placement === 'emitted-file' ? 'emitted/ports.cjs' : 'retained-consumer/ports.cjs';
      await input.put(location, 'exports.answer = 42;\n');
      const result = await input.bundle(
        "export const load = () => import('./ports.cjs');",
        { external: ['./ports.cjs'], outfile: join(input.root, 'emitted/consumer.cjs') },
      );
      const javascript = result.outputFiles!.find(file => file.path.endsWith('consumer.cjs'))!;
      await input.put('emitted/consumer.cjs', javascript.text);
      const api = createRequire(join(input.root, 'emitted/consumer.cjs'))(join(input.root, 'emitted/consumer.cjs'));
      const load = api.load as () => Promise<{ answer: number }>;
      const report = await input.inspect(result, {
        mode: 'application', applicationPackages: ['fixture-owning-application'],
      });
      if (placement === 'emitted-file') {
        expect((await load()).answer).toBe(42);
        expect(report.failures).toEqual([]);
        expect(report.pass).toBe(true);
      } else {
        await expect(load()).rejects.toMatchObject({ code: 'ERR_MODULE_NOT_FOUND' });
        expect(report.pass).toBe(false);
        expect(report.failures.some(failure => failure.includes('ports.cjs'))).toBe(true);
      }
    },
  );

  it('does not claim peer embedding when the actual emitted consumer has tree-shaken that peer', async () => {
    const adapter = `${prefix}react`;
    const input = await fixture({ [adapter]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' }, { sideEffects: false });
    await input.pkg(adapter, { 'dist/index.js': "import {token} from 'react'; export const answer = 42;\n" }, { peerDependencies: { react: '1.0.0' } });
    const result = await input.bundle(`export {answer} from '${adapter}';`);
    expect(execute(result).answer).toBe(42);
    const report = await input.inspect(result, { entryPackages: [adapter] });
    expect(report.failures).toEqual([]);
  });

  it('accepts a declared installed peer external without granting the global external list dependency ownership', async () => {
    const adapter = `${prefix}react`;
    const input = await fixture({ [adapter]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' });
    await input.pkg(adapter, { 'dist/index.js': "export {token} from 'react';\n" }, { peerDependencies: { react: '1.0.0' } });
    const result = await input.bundle(`export * from '${adapter}';`, { external: ['react'] });
    const report = await input.inspect(result, { entryPackages: [adapter], external: ['react', 'vue'] });
    expect(report.failures).toEqual([]);
    expect(report.pass).toBe(true);
    const peer = report.inputs.find(file => file.package?.name === adapter)!.imports[0]!;
    expect(peer.package?.name).toBe('react');
    expect(peer.resolvedPaths).toEqual(['node_modules/react/dist/index.js']);
  });

  it.each([false, true])('rejects a hoisted undeclared adapter dependency (external=%s)', async external => {
    const adapter = `${prefix}react`;
    const input = await fixture({ [adapter]: '1.0.0' });
    await input.pkg('@fixture/helper', { 'dist/index.js': 'export const result = 42;\n' });
    await input.pkg(adapter, { 'dist/index.js': "export {result} from '@fixture/helper';\n" });
    const result = await input.bundle(`export * from '${adapter}';`, { external: external ? ['@fixture/helper'] : [] });
    const report = await input.inspect(result, { entryPackages: [adapter], mode: 'owned-slice', sharedPackages: ['@fixture/helper'], external: external ? ['@fixture/helper'] : [] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes(adapter) && failure.includes('undeclared direct runtime dependency @fixture/helper'))).toBe(true);
    if (!external) expect(execute(result).result).toBe(42);
  });

  it('allows only declared public shared-package edges in an owned accounting slice', async () => {
    const adapter = `${prefix}react`, core = `${prefix}core`;
    const input = await fixture({ [adapter]: '1.0.0' });
    await input.pkg(core, { 'dist/index.js': 'export const token = {};\n', 'dist/geometry.js': 'export const geometry = 7;\n' }, {
      exports: { '.': './dist/index.js', './internal/geometry': './dist/geometry.js' },
    });
    await input.pkg(adapter, { 'dist/index.js': `export {geometry} from '${core}/internal/geometry';\n` }, { dependencies: { [core]: '1.0.0' } });
    const result = await input.bundle(`export * from '${adapter}';`, { external: [core] });
    const owned = await input.inspect(result, { entryPackages: [adapter], external: [core], mode: 'owned-slice', sharedPackages: [core] });
    expect(owned.failures).toEqual([]);
    const full = await input.inspect(result, { entryPackages: [adapter], external: [core], mode: 'library', sharedPackages: [core] });
    expect(full.failures.some(failure => failure.includes('incorrectly externalized') && failure.includes(core))).toBe(true);
    await input.put(`node_modules/${adapter}/dist/index.js`, `export {geometry} from '${core}/internal/private';\n`);
    const privateResult = await input.bundle(`export * from '${adapter}';`, { external: [core] });
    const privateReport = await input.inspect(privateResult, { entryPackages: [adapter], external: [core], mode: 'owned-slice', sharedPackages: [core] });
    expect(privateReport.pass).toBe(false);
    expect(privateReport.failures.some(failure => failure.includes(`${core}/internal/private`) && failure.includes('not exported'))).toBe(true);
  });

  it('rejects externalizing the MCP-owned SDK even when requested as a shared slice exclusion', async () => {
    const mcp = `${prefix}mcp`, sdk = '@modelcontextprotocol/sdk';
    const input = await fixture({ [mcp]: '1.0.0' });
    await input.pkg(sdk, { 'dist/index.js': 'export const protocol = 1;\n' });
    await input.pkg(mcp, { 'dist/index.js': `export {protocol} from '${sdk}';\n` }, { dependencies: { [sdk]: '1.0.0' } });
    const result = await input.bundle(`export * from '${mcp}';`, { external: [sdk] });
    const report = await input.inspect(result, { entryPackages: [mcp], external: [sdk], mode: 'owned-slice', sharedPackages: [sdk] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes(mcp) && failure.includes(`owned SDK ${sdk} is incorrectly externalized`))).toBe(true);
  });

  it('accepts multiple public specifiers and a safe alias resolving one canonical built module', async () => {
    const model = `${prefix}model`;
    const input = await fixture({ [model]: '1.0.0' });
    const directory = await input.pkg(model, { 'dist/index.js': 'export const token = {};\n' }, { exports: { '.': './dist/index.js', './identity': './dist/identity.js' } });
    await symlink('index.js', join(directory, 'dist/identity.js'));
    const result = await input.bundle(`import {token as first} from '${model}'; import {token as second} from '${model}/identity'; import {token as third} from 'safe-alias'; export const same = first === second && second === third;`, { alias: { 'safe-alias': model } }, true);
    const report = await input.inspect(result, { entryPackages: [model] });
    expect(execute(result).same).toBe(true);
    expect(report.failures).toEqual([]);
    expect(report.inputs.filter(file => file.package?.name === model).map(file => file.realpath)).toEqual([join(directory, 'dist/index.js')]);
    const consumer = report.inputs.find(file => file.path === 'retained-consumer/consumer.mjs')!;
    expect(report.inputHashes.find(file => file.path === consumer.path)?.sha256).toBe(hash(await readFile(input.entry)));
  });

  it('binds virtual consumer bytes and preserves ancestry when actual lazy chunks have their own entryPoint fields', async () => {
    const name = '@fixture/lazy-runtime';
    const input = await fixture({ [name]: '1.0.0' });
    await input.pkg(name, { 'dist/index.js': 'export const answer = 42;\n' });
    // This fixture intentionally exercises dynamic module-loading and emitted lazy chunks.
    const result = await input.bundle(`export async function load() { return (await import('${name}')).answer; }`, {
      format: 'esm', splitting: true, outfile: undefined, outdir: join(input.root, 'emitted'),
    }, true);
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.failures).toEqual([]);
    const lazy = report.inputs.find(file => file.package?.name === name)!;
    expect(lazy.ancestry).toEqual([['retained-consumer/consumer.mjs', `node_modules/${name}/dist/index.js`]]);
    for (const file of result.outputFiles!) await input.put(relative(input.root, file.path), file.text);
    const consumer = report.inputs.find(file => file.realpath === input.entry)!;
    const emittedEntry = Object.entries(result.metafile.outputs).find(([, output]) => output.entryPoint !== undefined && consumer.specifiers.includes(output.entryPoint))![0];
    const url = pathToFileURL(join(input.root, emittedEntry)).href;
    expect(execFileSync(process.execPath, ['--input-type=module', '-e', `const {load} = await import(${JSON.stringify(url)}); console.log(await load());`], { encoding: 'utf8' })).toBe('42\n');
    expect(report.inputHashes.find(file => file.path === 'retained-consumer/consumer.mjs')?.sha256).toBe(hash(await readFile(input.entry)));
  });

  it('rejects library source aliases while allowing explicitly owning application source builds', async () => {
    const owner = `${prefix}vscode`;
    const input = await fixture({ [owner]: '1.0.0' });
    const directory = await input.pkg(owner, { 'dist/index.js': "export const implementation = 'built';\n", 'src/index.mjs': "export const implementation = 'owning-source';\n" });
    const result = await input.bundle(`export * from '${owner}';`, { alias: { [owner]: join(directory, 'src/index.mjs') } });
    expect(execute(result).implementation).toBe('owning-source');
    const library = await input.inspect(result, { entryPackages: [owner] });
    expect(library.pass).toBe(false);
    expect(library.failures.some(failure => failure.includes('source instead of built exports'))).toBe(true);
    const app = await input.inspect(result, { entryPackages: [owner], mode: 'application', applicationPackages: [owner] });
    expect(app.failures).toEqual([]);
    expect(app.pass).toBe(true);
  });

  it('rejects a private alternate Designer implementation even when it is JavaScript under dist', async () => {
    const model = `${prefix}model`;
    const input = await fixture({ [model]: '1.0.0' });
    const directory = await input.pkg(model, { 'dist/index.js': "export const implementation = 'public';\n", 'dist/private.js': "export const implementation = 'private';\n" });
    const result = await input.bundle(`export * from '${model}';`, { alias: { [model]: join(directory, 'dist/private.js') } });
    expect(execute(result).implementation).toBe('private');
    const report = await input.inspect(result, { entryPackages: [model] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes('private or alternate') && failure.includes(model))).toBe(true);
  });

  it('rejects redirecting a public Designer specifier to a differently owned replacement', async () => {
    const model = `${prefix}model`;
    const input = await fixture({ [model]: '1.0.0' });
    await input.pkg(model, { 'dist/index.js': "export const implementation = 'public';\n" });
    const replacement = await input.pkg('@fixture/replacement', { 'dist/index.js': "export const implementation = 'replacement';\n" });
    const result = await input.bundle(`export * from '${model}';`, { alias: { [model]: join(replacement, 'dist/index.js') } });
    expect(execute(result).implementation).toBe('replacement');
    const report = await input.inspect(result, { entryPackages: [model] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes('foreign physical owner @fixture/replacement') && failure.includes(model))).toBe(true);
  });

  it.each(['18.0.0', '19.0.0'])('rejects independently installed singleton copies even with compatible-looking versions (%s)', async nestedVersion => {
    const helper = '@fixture/uses-react';
    const input = await fixture({ react: '19.0.0', [helper]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' }, { version: '19.0.0' });
    await input.pkg(helper, { 'dist/index.js': "export {token} from 'react';\n" }, { dependencies: { react: nestedVersion } });
    await input.pkg('react', { 'dist/index.js': 'export const token = {};\n' }, { version: nestedVersion }, `node_modules/${helper}/node_modules/react`);
    const result = await input.bundle(`import {token as direct} from 'react'; import {token as indirect} from '${helper}'; export const same = direct === indirect;`);
    expect(execute(result).same).toBe(false);
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes('Incompatible physical singleton') && failure.includes('retained-consumer/consumer.mjs ->') && failure.includes(`node_modules/${helper}/node_modules/react`))).toBe(true);
    expect(new Set(report.inputs.filter(file => file.package?.name === 'react').map(file => file.package!.root))).toEqual(new Set(['node_modules/react', `node_modules/${helper}/node_modules/react`]));
  });

  it('does not collapse separately qualified consumer realms into a singleton conflict', async () => {
    const helper = '@fixture/uses-react';
    const input = await fixture({ react: '19.0.0', [helper]: '1.0.0' });
    await input.pkg('react', { 'dist/index.js': 'export const version = 19;\n' }, { version: '19.0.0' });
    await input.pkg(helper, { 'dist/index.js': "export {version} from 'react';\n" }, { dependencies: { react: '18.0.0' } });
    await input.pkg('react', { 'dist/index.js': 'export const version = 18;\n' }, { version: '18.0.0' }, `node_modules/${helper}/node_modules/react`);
    const first = await input.bundle("export {version} from 'react';");
    const firstRealm = await input.inspect(first, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(execute(first).version).toBe(19);
    expect(firstRealm.failures).toEqual([]);
    const second = await input.bundle(`export {version} from '${helper}';`);
    const secondRealm = await input.inspect(second, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(execute(second).version).toBe(18);
    expect(secondRealm.failures).toEqual([]);
    expect(firstRealm.inputs.find(file => file.package?.name === 'react')?.package?.root).toBe('node_modules/react');
    expect(secondRealm.inputs.find(file => file.package?.name === 'react')?.package?.root).toBe(`node_modules/${helper}/node_modules/react`);
  });

  it.each([false, true])('rejects independent import/require implementations, not fooled by a shared helper (helper=%s)', async sharedHelper => {
    const name = '@fixture/dual-runtime';
    const input = await fixture({ [name]: '1.0.0' });
    await input.pkg(name, {
      'dist/esm.mjs': sharedHelper ? "import {note} from './shared.mjs'; export const singleton = {note};\n" : 'export const singleton = {};\n',
      'dist/cjs.cjs': sharedHelper ? "const {note} = require('./shared.mjs'); exports.singleton = {note};\n" : 'exports.singleton = {};\n',
      'dist/shared.mjs': "export const note = 'shared utility';\n",
    }, { exports: { '.': { import: './dist/esm.mjs', require: './dist/cjs.cjs' } } });
    await input.put('retained-consumer/require.cjs', `module.exports = require('${name}').singleton;\n`);
    const result = await input.bundle(`import {singleton} from '${name}'; import required from './require.cjs'; export const same = singleton === required;`);
    expect(execute(result).same).toBe(false);
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes(`Unsafe independent import/require execution for ${name}`) && failure.includes('require.cjs') && failure.includes('esm.mjs') && failure.includes('cjs.cjs'))).toBe(true);
  });

  it('rejects executing both conditional implementations through differently named advertised public entries', async () => {
    const name = '@fixture/dual-runtime';
    const input = await fixture({ [name]: '1.0.0' });
    await input.pkg(name, {
      'dist/esm.mjs': 'export const singleton = {};\n',
      'dist/cjs.cjs': 'exports.singleton = {};\n',
    }, { exports: { '.': { import: './dist/esm.mjs', require: './dist/cjs.cjs' }, './require-entry': './dist/cjs.cjs' } });
    const result = await input.bundle(`import {singleton as first} from '${name}'; import second from '${name}/require-entry'; export const same = first === second.singleton;`);
    expect(execute(result).same).toBe(false);
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.pass).toBe(false);
    expect(report.failures.some(failure => failure.includes(`Unsafe independent import/require execution for ${name}`))).toBe(true);
  });

  it.each([false, true])('accepts forwarding wrappers sharing one implementation (CommonJS forwarding=%s)', async commonJsForwarding => {
    const name = '@fixture/dual-runtime';
    const input = await fixture({ [name]: '1.0.0' });
    await input.pkg(name, {
      'dist/esm.mjs': `import implementation from './${commonJsForwarding ? 'implementation.cjs' : 'cjs.cjs'}'; export const singleton = implementation.singleton;\n`,
      'dist/cjs.cjs': commonJsForwarding ? "module.exports = require('./implementation.cjs');\n" : 'module.exports = {singleton: {}};\n',
      'dist/implementation.cjs': 'module.exports = {singleton: {}};\n',
    }, { exports: { '.': { import: './dist/esm.mjs', require: './dist/cjs.cjs' } } });
    await input.put('retained-consumer/require.cjs', `module.exports = require('${name}').singleton;\n`);
    const result = await input.bundle(`import {singleton} from '${name}'; import required from './require.cjs'; export const same = singleton === required;`);
    expect(execute(result).same).toBe(true);
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.failures).toEqual([]);
    expect(report.pass).toBe(true);
  });

  it('binds consumed JSON, emitted assets, controlling manifests and actual consumer bytes to provenance', async () => {
    const model = `${prefix}model`;
    const input = await fixture({ [model]: '1.0.0' });
    await input.pkg(model, {
      'dist/index.js': "import schema from './schema.json'; import icon from './icon.svg'; export {schema, icon};\n",
      'dist/schema.json': '{"value":"old"}\n',
      'dist/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>\n',
      'dist/package.json': '{"type":"module"}\n',
    });
    const source = `export * from '${model}';`;
    const first = await input.bundle(source, { loader: { '.svg': 'file' } }, true);
    const before = await input.inspect(first, { entryPackages: [model] });
    expect(before.failures).toEqual([]);
    expect(execute(first).schema).toEqual({ value: 'old' });
    for (const path of [
      'package.json', 'retained-consumer/consumer.mjs', `node_modules/${model}/package.json`,
      `node_modules/${model}/dist/package.json`, `node_modules/${model}/dist/schema.json`, `node_modules/${model}/dist/icon.svg`,
    ]) expect(before.inputHashes.find(file => file.path === path)?.sha256).toBe(hash(await readFile(join(input.root, path))));
    await input.put(`node_modules/${model}/dist/schema.json`, '{"value":"new"}\n');
    const second = await input.bundle(source, { loader: { '.svg': 'file' } }, true);
    const after = await input.inspect(second, { entryPackages: [model] });
    expect(after.failures).toEqual([]);
    expect(execute(second).schema).toEqual({ value: 'new' });
    const schemaPath = `node_modules/${model}/dist/schema.json`;
    expect(after.inputHashes.find(file => file.path === schemaPath)?.sha256).not.toBe(before.inputHashes.find(file => file.path === schemaPath)?.sha256);
  });

  it('qualifies an executed dependency subpath without inventing an unused root runtime requirement', async () => {
    const name = '@fixture/subpath-runtime';
    const input = await fixture({ [name]: '1.0.0' });
    await input.pkg(name, {
      'dist/client.js': 'let sequence = 0; export function next() { return ++sequence; }\n',
    }, {
      exports: {
        '.': { import: './dist/missing-root.js', require: './dist/missing-root.cjs' },
        './client': './dist/client.js',
      },
    });
    const result = await input.bundle(`import {next} from '${name}/client'; export const observed = [next(), next()];`);
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.failures).toEqual([]);
    expect(execute(result).observed).toEqual([1, 2]);
  });

  it('distinguishes generated CommonJS intrinsics from real external require dependencies', async () => {
    const name = '@fixture/commonjs-runtime';
    const input = await fixture({ [name]: '1.0.0' });
    await input.pkg(name, { 'dist/index.js': 'let sequence = 0; module.exports = { next() { return ++sequence; } };\n' }, { type: 'commonjs' });
    const result = await input.bundle(`import state from '${name}'; export const observed = [state.next(), state.next()];`, { format: 'esm' });
    const report = await input.inspect(result, { mode: 'application', applicationPackages: ['fixture-owning-application'] });
    expect(report.failures).toEqual([]);
    for (const file of result.outputFiles!) await input.put(relative(input.root, file.path), file.text);
    const url = pathToFileURL(result.outputFiles![0].path).href;
    expect(execFileSync(process.execPath, ['--input-type=module', '-e', `import {observed} from ${JSON.stringify(url)}; console.log(JSON.stringify(observed));`], { encoding: 'utf8' })).toBe('[1,2]\n');
    await input.put(`node_modules/${name}/dist/index.js`, "module.exports = require('<runtime>');\n");
    const external = await input.bundle(`export * from '${name}';`, { external: ['<runtime>'] });
    const rejected = await input.inspect(external, { mode: 'application', applicationPackages: ['fixture-owning-application'], external: ['<runtime>'] });
    expect(rejected.pass).toBe(false);
    expect(rejected.failures.some(failure => failure.includes('<runtime>'))).toBe(true);
  });
});
