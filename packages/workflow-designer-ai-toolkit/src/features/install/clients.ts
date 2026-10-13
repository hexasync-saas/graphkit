import { posix, win32 } from 'node:path';
import type { RegistrationScope } from '../../types.js';
import type { StandaloneClientId, StandaloneHost } from '../../node/standalone.js';

/**
 * Where each Client reads Agent Skills from. Several Clients share the vendor-neutral `.agents/skills`
 * directory; the installer copies into each distinct directory once.
 */
export function skillsDir(clientId: StandaloneClientId, scope: RegistrationScope, host: StandaloneHost): string | null {
  const path = host.platform === 'win32' ? win32 : posix;
  const env = (name: string) => host.env[name]?.trim() || undefined;
  const project = path.join(host.cwd, '.agents', 'skills');
  switch (clientId) {
    case 'claude': return scope === 'project' ? path.join(host.cwd, '.claude', 'skills')
      : path.join(env('CLAUDE_CONFIG_DIR') ?? path.join(host.home, '.claude'), 'skills');
    case 'codex': return scope === 'project' ? project : path.join(host.home, '.agents', 'skills');
    case 'cursor': return scope === 'project' ? project : path.join(host.home, '.cursor', 'skills');
    case 'antigravity': return scope === 'project' ? project : path.join(host.home, '.gemini', 'antigravity', 'skills');
    case 'pi': return scope === 'project' ? project : path.join(host.home, '.agents', 'skills');
    case 'openclaw': return scope === 'project' ? path.join(host.cwd, 'skills')
      : path.join(env('OPENCLAW_STATE_DIR') ?? path.join(host.home, '.openclaw'), 'skills');
    case 'vscode': return scope === 'project' ? project : path.join(host.home, '.copilot', 'skills');
  }
}

/** Extension directories of every VS Code flavour on this host that could hold the Workflow Designer extension. */
export function vscodeExtensionRoots(host: StandaloneHost): string[] {
  const path = host.platform === 'win32' ? win32 : posix;
  return ['.vscode', '.vscode-insiders', '.vscode-server', '.vscode-server-insiders', '.vscode-oss']
    .map(folder => path.join(host.home, folder, 'extensions'));
}
export const WORKFLOW_DESIGNER_EXTENSION_PREFIX = 'beehexa-corp.workflow-designer-vscode-';
