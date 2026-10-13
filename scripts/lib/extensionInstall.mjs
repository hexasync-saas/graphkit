import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Windows code/yarn launchers are .cmd files; quote shell arguments only on Windows. */
export function launchable(command, args) {
  if (process.platform !== 'win32') return { command, args, options: {} };
  const quote = value => /[\s&|<>^()]/.test(value) && !value.startsWith('"') ? `"${value}"` : value;
  return { command: quote(command), args: args.map(quote), options: { shell: true } };
}

export function versionOf(cli, env = process.env) {
  const spawn = launchable(cli, ['--version']);
  try {
    return execFileSync(spawn.command, spawn.args, { encoding: 'utf8', env, ...spawn.options }).trim().split('\n')[0].trim();
  } catch {
    return undefined;
  }
}

/** serve-web build-directory mtime tracks the most recently fetched host, not lexical commit order. */
export function serverCli() {
  if (process.env.HEXASYNC_VSCODE_CLI) return { cli: process.env.HEXASYNC_VSCODE_CLI, how: 'HEXASYNC_VSCODE_CLI' };
  const root = join(homedir(), '.vscode', 'cli', 'serve-web');
  const candidates = existsSync(root) ? readdirSync(root)
    .map(hash => join(root, hash))
    .filter(dir => existsSync(join(dir, 'bin', 'code-server')))
    .map(dir => ({ dir, at: statSync(dir).mtimeMs }))
    .sort((a, b) => b.at - a.at || a.dir.localeCompare(b.dir)) : [];
  if (candidates.length) return { cli: join(candidates[0].dir, 'bin', 'code-server'), how: `newest serve-web build (${candidates.length} present)` };
  if (versionOf('code-server')) return { cli: 'code-server', how: 'code-server on PATH' };
  return undefined;
}
