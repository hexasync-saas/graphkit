#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import semver from 'semver';
import { launchable, serverCli, versionOf } from './lib/extensionInstall.mjs';

const defaultPackageRoot = fileURLToPath(new URL('../packages/workflow-designer-vscode/', import.meta.url));
const fail = (code, message) => { throw new Error(`${code}: ${message}`); };

function extensionsDirectory(target, host) {
  if (process.env.HEXASYNC_VSCODE_EXTENSIONS_DIR) return resolve(process.env.HEXASYNC_VSCODE_EXTENSIONS_DIR);
  if (process.env.VSCODE_EXTENSIONS) return resolve(process.env.VSCODE_EXTENSIONS);
  const executable = isAbsolute(host.cli) ? host.cli : (process.env.PATH || '').split(delimiter)
    .flatMap(dir => process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').map(ext => join(dir, host.cli + ext.toLowerCase()))
      : [join(dir, host.cli)])
    .find(path => existsSync(path));
  const cliRoot = executable ? dirname(dirname(realpathSync(executable))) : undefined;
  const productFile = cliRoot && (target === 'desktop'
    ? join(cliRoot, 'resources', 'app', 'product.json')
    : join(cliRoot, 'product.json'));
  const product = productFile && existsSync(productFile) ? JSON.parse(readFileSync(productFile, 'utf8')) : undefined;
  if (target === 'desktop') {
    return process.env.VSCODE_PORTABLE
      ? join(process.env.VSCODE_PORTABLE, 'extensions')
      : join(homedir(), product?.dataFolderName || '.vscode', 'extensions');
  }
  // Microsoft's native server uses product.serverDataFolderName, never an arbitrary existing folder.
  if (product?.serverDataFolderName) return join(process.env.VSCODE_AGENT_FOLDER || join(homedir(), product.serverDataFolderName), 'extensions');
  return join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'code-server', 'extensions');
}

function installedVersions(extensionsDir, id) {
  const registry = join(extensionsDir, 'extensions.json');
  if (!existsSync(registry)) return [];
  let entries;
  try { entries = JSON.parse(readFileSync(registry, 'utf8')); }
  catch (error) { fail('DESIGNER_INSTALL_REGISTRY_INVALID', `${registry}: ${error.message}`); }
  if (!Array.isArray(entries)) fail('DESIGNER_INSTALL_REGISTRY_INVALID', `${registry} is not an extension inventory array`);
  return entries.filter(entry => entry?.identifier?.id?.toLowerCase() === id.toLowerCase()).map(entry => entry.version);
}

export function installDesigner({ packageRoot = defaultPackageRoot, target = 'server' } = {}) {
  const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  // vsce removes the npm scope in the staged manifest; the host ID is publisher + unscoped name.
  const id = `${manifest.publisher}.${manifest.name.split('/').at(-1)}`;
  const version = manifest.version;
  const required = manifest.engines.vscode;
  const host = target === 'desktop'
    ? { cli: process.env.HEXASYNC_VSCODE_CLI || 'code', how: process.env.HEXASYNC_VSCODE_CLI ? 'HEXASYNC_VSCODE_CLI' : 'code on PATH' }
    : serverCli();
  if (!host) fail('DESIGNER_INSTALL_CLI_MISSING', 'No server CLI: looked for ~/.vscode/cli/serve-web/*/bin/code-server and code-server on PATH. Set HEXASYNC_VSCODE_CLI to your running host CLI.');
  // A remote terminal's desktop `code` wrapper otherwise forwards to the remote CLI.
  const env = target === 'desktop' ? { ...process.env, VSCODE_IPC_HOOK_CLI: '' } : process.env;
  const hostVersion = versionOf(host.cli, env);
  if (!hostVersion) fail('DESIGNER_INSTALL_CLI_MISSING', `Cannot run ${host.cli} --version (${host.how}). Set HEXASYNC_VSCODE_CLI to your running host CLI.`);
  const extensionsDir = extensionsDirectory(target, host);
  console.log(`[install] target      : ${target}\n[install] cli         : ${host.cli}\n[install] resolution  : ${host.how}\n[install] cli version : ${hostVersion}\n[install] extensions  : ${extensionsDir}\n[install] extension   : ${id}@${version}`);
  // The strict AC requires this preflight BEFORE build/package, even though the initial prose lists it later.
  if (!semver.valid(hostVersion) || !semver.satisfies(hostVersion, required)) {
    fail('DESIGNER_INSTALL_HOST_ENGINE', `Host ${hostVersion} does not satisfy ${required} (required floor ${semver.minVersion(required)}). No VSIX was packaged. Upgrade the host or select its own CLI.`);
  }
  const run = (command, args, cwd, label) => {
    console.log(`\n[install] ${label}\n  $ ${command} ${args.join(' ')}`);
    const spawn = launchable(command, args);
    try { execFileSync(spawn.command, spawn.args, { cwd, env, stdio: 'inherit', ...spawn.options }); }
    catch (error) { fail('DESIGNER_INSTALL_COMMAND_FAILED', `${label} failed (${error.status ?? error.code}). Re-run the command above.`); }
  };
  const vsix = resolve(process.env.HEXASYNC_VSIX_OUT || join(packageRoot, 'evidence', 'workflow-designer-vscode.vsix'));
  run('yarn', ['run', 'build'], packageRoot, 'building Designer production bundles and staging');
  const vsce = createRequire(join(packageRoot, 'package.json')).resolve('@vscode/vsce/vsce');
  run(process.execPath, [vsce, 'package', '--no-dependencies', '--out', vsix], join(packageRoot, 'vsix-staging'), `packaging ${vsix}`);
  const before = installedVersions(extensionsDir, id);
  const higher = versions => versions.filter(each => semver.valid(each) && semver.gt(each, version));
  const blocking = higher(before);
  if (blocking.length) console.warn(`[install] WARNING: ${id} ${blocking.join(', ')} is already installed; the CLI may decline downgrade to ${version} and still exit 0. Remove the newer version first if you intend to downgrade.`);
  run(host.cli, ['--install-extension', vsix, '--extensions-dir', extensionsDir], packageRoot, `installing ${id}@${version} into ${extensionsDir}`);
  const after = installedVersions(extensionsDir, id);
  const newer = higher(after);
  if (!after.includes(version) || newer.length) {
    if (newer.length) fail('DESIGNER_INSTALL_DOWNGRADE_DECLINED', `Host registry still selects newer ${id} ${newer.join(', ')} instead of ${version}; a CLI exit 0 is not proof of installation. To intentionally downgrade, first run: ${host.cli} --uninstall-extension ${id} --extensions-dir ${extensionsDir}`);
    fail('DESIGNER_INSTALL_WRONG_EXTENSIONS_DIR', `CLI exited 0 but ${id}@${version} is absent from ${join(extensionsDir, 'extensions.json')} (listed: ${after.join(', ') || 'nothing'}). The install did not reach the directory this host reads. Check HEXASYNC_VSCODE_CLI and HEXASYNC_VSCODE_EXTENSIONS_DIR against the running host.`);
  }
  console.log(`[install] verified ${id}@${version} in ${join(extensionsDir, 'extensions.json')}`);
  console.log(target === 'desktop'
    ? '[install] NEXT: run "Developer: Reload Window" in VS Code.'
    : '[install] NEXT: RELOAD THE BROWSER TAB (or run "Developer: Reload Window").');
  if (before.includes(version)) console.log('[install] Same version replaced: hard-reload the browser tab (Ctrl+Shift+R / Cmd+Shift+R) if a cached icon or manifest remains.');
  return { target, ...host, hostVersion, extensionsDir, id, version, vsix, before, after };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    if (args.some(arg => arg !== '--desktop')) fail('DESIGNER_INSTALL_ARGUMENT', 'Usage: install-designer-extension.mjs [--desktop]');
    installDesigner({ target: args.includes('--desktop') ? 'desktop' : 'server' });
  } catch (error) { console.error(`\n[install] ${error.message}`); process.exitCode = 1; }
}
