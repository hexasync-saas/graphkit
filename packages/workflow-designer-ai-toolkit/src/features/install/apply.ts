import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, extname, join } from 'node:path';
import type { InstallAction, InstallPlan, InstallPorts } from './plan.js';

export function nodeInstallPorts(): InstallPorts {
  return {
    host: { platform: process.platform, home: homedir(), cwd: process.cwd(), env: process.env },
    readText: async path => {
      try { return await readFile(path, 'utf8'); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    listDir: async path => {
      try { return await readdir(path); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
    },
    which: async executable => {
      const extensions = process.platform === 'win32' ? (process.env['PATHEXT'] ?? '.EXE;.CMD;.BAT').split(';') : [''];
      for (const directory of (process.env['PATH'] ?? '').split(delimiter).filter(Boolean)) {
        for (const extension of extensions) {
          const candidate = join(directory, executable + extension.toLowerCase());
          try { await access(candidate, process.platform === 'win32' ? constants.F_OK : constants.X_OK); return candidate; } catch { /* next */ }
        }
      }
      return null;
    },
  };
}

export interface ActionResult { readonly action: InstallAction; readonly ok: boolean; readonly detail?: string }

const timestamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

async function sameDirectory(source: string, target: string): Promise<boolean> {
  try {
    const entries = (await readdir(source, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    const other = (await readdir(target)).sort();
    if (entries.length !== other.length || entries.some((entry, index) => entry.name !== other[index])) return false;
    for (const entry of entries) {
      const left = join(source, entry.name), right = join(target, entry.name);
      if (entry.isDirectory()) {
        if (!await sameDirectory(left, right)) return false;
      } else if (!(await readFile(left)).equals(await readFile(right))) return false;
    }
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/** Windows CLIs are usually `.cmd` shims, which only a shell can start; quote each argument for cmd.exe. */
function runCommand(executable: string, argv: readonly string[]): Promise<{ code: number | null; output: string }> {
  const shim = process.platform === 'win32' && ['.cmd', '.bat'].includes(extname(executable).toLowerCase());
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const child = shim
    ? spawn(`${quote(executable)} ${argv.map(quote).join(' ')}`, { shell: true, windowsHide: true })
    : spawn(executable, [...argv], { windowsHide: true });
  return new Promise(resolve => {
    let output = '';
    child.stdout?.on('data', chunk => { output += chunk; });
    child.stderr?.on('data', chunk => { output += chunk; });
    child.once('error', error => resolve({ code: null, output: error.message }));
    child.once('close', code => resolve({ code, output: output.trim() }));
  });
}

/** Execute a plan. Config writes re-check the before-image, back up the old file and replace atomically. */
export async function applyInstallPlan(plan: InstallPlan): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  for (const client of plan.clients) {
    for (const action of client.actions) {
      try {
        switch (action.kind) {
          case 'copy-skills':
            await mkdir(action.target, { recursive: true });
            for (const skill of action.skills) {
              if (await sameDirectory(join(plan.options.skillsSource, skill), join(action.target, skill))) continue;
              await rm(join(action.target, skill), { recursive: true, force: true });
              await cp(join(plan.options.skillsSource, skill), join(action.target, skill), { recursive: true });
            }
            results.push({ action, ok: true });
            break;
          case 'remove-skills':
            for (const skill of action.skills) await rm(join(action.target, skill), { recursive: true, force: true });
            results.push({ action, ok: true });
            break;
          case 'write-config': {
            let current: string | null = null;
            try { current = await readFile(action.path, 'utf8'); } catch { /* absent */ }
            if (current !== action.before) {
              results.push({ action, ok: false, detail: 'the file changed after planning; nothing was written — run the command again' });
              break;
            }
            await mkdir(dirname(action.path), { recursive: true });
            let backup: string | undefined;
            if (action.before !== null) {
              backup = `${action.path}.workflow-designer-backup-${timestamp()}-${process.pid}-${results.length}`;
              await writeFile(backup, action.before, { flag: 'wx' });
            }
            const temporary = `${action.path}.${process.pid}.tmp`;
            await writeFile(temporary, action.after);
            await rename(temporary, action.path);
            results.push({ action, ok: true, ...(backup ? { detail: `backup ${backup}` } : {}) });
            break;
          }
          case 'run': {
            const { code, output } = await runCommand(action.executable, action.argv);
            results.push({ action, ok: code === 0 || action.allowFailure, ...(code === 0 ? {} : { detail: output || `exit ${code}` }) });
            break;
          }
          case 'error':
            results.push({ action, ok: false });
            break;
          default:
            results.push({ action, ok: true });
        }
      } catch (error) {
        results.push({ action, ok: false, detail: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  return results;
}
