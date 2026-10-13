import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, utimesSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';

const installer = resolve('scripts/install-designer-extension.mjs');
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function fixture({ host = '1.141.0', installed = [], wrongDir = false }: { host?: string; installed?: string[]; wrongDir?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'designer-install-atdd-')); roots.push(root);
  const pkg = join(root, 'package'); const bin = join(root, 'bin'); const extensions = join(root, 'extensions');
  for (const dir of [pkg, bin, extensions, join(pkg, 'vsix-staging')]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@beehexa/workflow-designer-vscode', publisher: 'beehexa-corp', version: '2608.20.17', engines: { vscode: '^1.90.0' } }));
  const id = 'beehexa-corp.workflow-designer-vscode';
  writeFileSync(join(extensions, 'extensions.json'), JSON.stringify([{ identifier: { id: 'other.extension' }, version: '1.0.0' }, ...installed.map(version => ({ identifier: { id }, version }))]));
  const cli = join(bin, 'code-server');
  writeFileSync(cli, `#!${process.execPath}\nconst fs=require('fs'),path=require('path');const a=process.argv.slice(2);if(a.includes('--version')){console.log(${JSON.stringify(host)});process.exit(0)}const d=a[a.indexOf('--extensions-dir')+1];const p=path.join(d,'extensions.json');const rows=fs.existsSync(p)?JSON.parse(fs.readFileSync(p)):[];if(rows.some(x=>x.identifier.id===${JSON.stringify(id)} && x.version==='2608.20.18')){console.log('A newer version is already installed');process.exit(0)}if(!${wrongDir}){fs.mkdirSync(d,{recursive:true});fs.writeFileSync(p,JSON.stringify([...rows.filter(x=>x.identifier.id!==${JSON.stringify(id)}),{identifier:{id:${JSON.stringify(id)}},version:'2608.20.17'}]))}\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'yarn'), `#!${process.execPath}\nconst fs=require('fs');fs.appendFileSync(${JSON.stringify(join(root, 'packaging.log'))},process.argv.slice(2).join(' ')+'\\n');const a=process.argv.slice(2);if(a.includes('--out'))fs.writeFileSync(a[a.indexOf('--out')+1],'vsix');\n`, { mode: 0o755 });
  mkdirSync(join(pkg, 'node_modules/@vscode/vsce'), { recursive: true });
  writeFileSync(join(pkg, 'node_modules/@vscode/vsce/vsce'), `const fs=require('fs');const a=process.argv.slice(2);fs.writeFileSync(a[a.indexOf('--out')+1],'vsix');`);
  const env = { ...process.env, HOME: root, PATH: bin, HEXASYNC_VSCODE_CLI: cli, HEXASYNC_VSCODE_EXTENSIONS_DIR: extensions, HEXASYNC_VSIX_OUT: join(root, 'designer.vsix') };
  const run = (target = 'server', overrides = {}) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { installDesigner } from ${JSON.stringify(new URL(`file://${installer}`).href)};try { installDesigner({ packageRoot: ${JSON.stringify(pkg)}, target: ${JSON.stringify(target)} }); } catch(e) { console.error(e.message); process.exitCode=1; }`], { env: { ...env, ...overrides }, encoding: 'utf8' });
  return { root, pkg, cli, extensions, env, run, rows: () => JSON.parse(readFileSync(join(extensions, 'extensions.json'), 'utf8')) };
}
const output = (result: SpawnSyncReturns<string>) => `${result.stdout}${result.stderr}`;
describe('Designer native-host installer acceptance', () => {
  it.each(['1.89.9', '1.90.0-beta.1', '2.0.0'])('rejects incompatible %s before any packaging', host => {
    const f = fixture({ host }); const result = f.run();
    expect(result.status).toBe(1); expect(output(result)).toContain('DESIGNER_INSTALL_HOST_ENGINE');
    expect(output(result)).toContain(host); expect(output(result)).toContain('^1.90.0');
    expect(existsSync(join(f.root, 'packaging.log'))).toBe(false);
  });
  it('honors a patch-level engine floor rather than comparing only major/minor', () => {
    const f = fixture({ host: '1.90.0' });
    const manifestPath = join(f.pkg, 'package.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); manifest.engines.vscode = '^1.90.1';
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const result = f.run();
    expect(result.status).toBe(1); expect(output(result)).toContain('DESIGNER_INSTALL_HOST_ENGINE');
    expect(output(result)).toContain('^1.90.1'); expect(existsSync(join(f.root, 'packaging.log'))).toBe(false);
  });
  it('fails by name when neither own server CLI nor PATH fallback exists', () => {
    const f = fixture(); rmSync(f.cli); const result = f.run('server', { HEXASYNC_VSCODE_CLI: '' });
    expect(result.status).toBe(1); expect(output(result)).toContain('DESIGNER_INSTALL_CLI_MISSING');
    expect(existsSync(join(f.root, 'packaging.log'))).toBe(false);
  });
  it('chooses the newest serve-web build rather than an older incompatible one', () => {
    const f = fixture(); const old = join(f.root, '.vscode/cli/serve-web/old'); const current = join(f.root, '.vscode/cli/serve-web/current');
    for (const dir of [old, current]) { mkdirSync(join(dir, 'bin'), { recursive: true }); writeFileSync(join(dir, 'product.json'), JSON.stringify({ serverDataFolderName: '.vscode-server' })); }
    writeFileSync(join(old, 'bin/code-server'), `#!${process.execPath}\nconsole.log('1.89.0')`, { mode: 0o755 });
    writeFileSync(join(current, 'bin/code-server'), readFileSync(f.cli), { mode: 0o755 });
    utimesSync(old, 100, 100); utimesSync(current, 200, 200);
    const result = f.run('server', { HEXASYNC_VSCODE_CLI: '', HEXASYNC_VSCODE_EXTENSIONS_DIR: '' });
    expect(result.status).toBe(0); expect(output(result)).toContain(join(current, 'bin/code-server'));
    const rows = JSON.parse(readFileSync(join(f.root, '.vscode-server/extensions/extensions.json'), 'utf8'));
    expect(rows).toContainEqual({ identifier: { id: 'beehexa-corp.workflow-designer-vscode' }, version: '2608.20.17' });
  });
  it('uses the PATH fallback and verifies the exact installed version without removing unrelated extensions', () => {
    const f = fixture(); const result = f.run('server', { HEXASYNC_VSCODE_CLI: '' });
    expect(result.status).toBe(0); expect(output(result)).toContain('code-server on PATH'); expect(output(result)).toContain('RELOAD THE BROWSER TAB');
    expect(f.rows()).toEqual([{ identifier: { id: 'other.extension' }, version: '1.0.0' }, { identifier: { id: 'beehexa-corp.workflow-designer-vscode' }, version: '2608.20.17' }]);
  });
  it('turns an exit-zero refusal with a newer installed version into a distinct nonzero downgrade', () => {
    const f = fixture({ installed: ['2608.20.18'] }); const result = f.run();
    expect(result.status).toBe(1); expect(output(result)).toContain('WARNING'); expect(output(result)).toContain('DESIGNER_INSTALL_DOWNGRADE_DECLINED');
    expect(output(result)).not.toContain('DESIGNER_INSTALL_WRONG_EXTENSIONS_DIR'); expect(f.rows()[1].version).toBe('2608.20.18');
  });
  it('does not call an absent version after exit-zero install a success or a downgrade', () => {
    const f = fixture({ wrongDir: true }); const result = f.run();
    expect(result.status).toBe(1); expect(output(result)).toContain('DESIGNER_INSTALL_WRONG_EXTENSIONS_DIR');
    expect(output(result)).not.toContain('DESIGNER_INSTALL_DOWNGRADE_DECLINED'); expect(output(result)).not.toContain('NEXT:');
  });
  it('accepts the exact engine floor on desktop and prints the window reload action', () => {
    const f = fixture({ host: '1.90.0' }); const result = f.run('desktop');
    expect(result.status).toBe(0); expect(output(result)).toContain('Developer: Reload Window'); expect(output(result)).not.toContain('RELOAD THE BROWSER TAB');
  });
});
