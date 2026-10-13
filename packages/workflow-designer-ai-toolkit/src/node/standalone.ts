import { posix, win32 } from 'node:path';
import { planJsonServerEntry, type JsonValue } from '../config/json.js';
import { planTomlServerTable } from '../config/toml.js';
import type { RegistrationScope } from '../types.js';

/**
 * Standalone (extension-less) MCP registration dialects: one npx launch of the published server package,
 * written into each Client's own configuration file with that Client's map and entry shape.
 * The VS Code extension keeps its own provider; this module is for hosts that run without it.
 */
export const STANDALONE_SERVER_NAME = 'beehexa-workflow-designer';
export const STANDALONE_MCP_PACKAGE = '@beehexa/workflow-designer-mcp';
export const STANDALONE_CLIENT_IDS = ['claude', 'codex', 'cursor', 'antigravity', 'pi', 'openclaw', 'vscode'] as const;
export type StandaloneClientId = typeof STANDALONE_CLIENT_IDS[number];

export interface StandaloneHost {
  readonly platform: NodeJS.Platform;
  readonly home: string;
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}
export interface StandaloneLaunch { readonly command: string; readonly args: readonly string[] }

/** `npx` is a `.cmd` shim on Windows, which stdio Clients cannot spawn without a shell. */
export function standaloneLaunch(platform: NodeJS.Platform, packageSpec = `${STANDALONE_MCP_PACKAGE}@latest`): StandaloneLaunch {
  return platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'npx', '--yes', `--package=${packageSpec}`, 'workflow-designer-mcp'] }
    : { command: 'npx', args: ['--yes', `--package=${packageSpec}`, 'workflow-designer-mcp'] };
}

export interface StandaloneCli {
  readonly executable: string;
  readonly add: (scope: RegistrationScope, launch: StandaloneLaunch) => readonly string[];
  readonly remove: (scope: RegistrationScope) => readonly string[];
  /** Commands run before `add` whose failure is expected when nothing is registered yet. */
  readonly beforeAdd?: (scope: RegistrationScope) => readonly string[];
}
export interface StandaloneDialect {
  readonly id: StandaloneClientId;
  readonly displayName: string;
  readonly format: 'json' | 'jsonc' | 'toml';
  readonly mapPath: readonly [string, ...string[]];
  /** Absolute configuration file, or null when the Client has no file for that scope. */
  readonly configPath: (scope: RegistrationScope, host: StandaloneHost) => string | null;
  readonly entry: (launch: StandaloneLaunch) => Readonly<Record<string, JsonValue>>;
  /** Preferred when the Client's own CLI is on PATH: it owns its configuration format and location. */
  readonly cli?: StandaloneCli;
}

const pathFor = (host: StandaloneHost) => host.platform === 'win32' ? win32 : posix;
const envPath = (host: StandaloneHost, name: string): string | undefined => host.env[name]?.trim() || undefined;
function vscodeUserDir(host: StandaloneHost): string {
  const path = pathFor(host);
  if (host.platform === 'win32') return path.join(envPath(host, 'APPDATA') ?? path.join(host.home, 'AppData', 'Roaming'), 'Code', 'User');
  if (host.platform === 'darwin') return path.join(host.home, 'Library', 'Application Support', 'Code', 'User');
  return path.join(envPath(host, 'XDG_CONFIG_HOME') ?? path.join(host.home, '.config'), 'Code', 'User');
}

export const STANDALONE_DIALECTS: Readonly<Record<StandaloneClientId, StandaloneDialect>> = Object.freeze({
  claude: {
    id: 'claude', displayName: 'Claude Code', format: 'json', mapPath: ['mcpServers'],
    configPath: (scope, host) => scope === 'project' ? pathFor(host).join(host.cwd, '.mcp.json')
      : pathFor(host).join(envPath(host, 'CLAUDE_CONFIG_DIR') ?? host.home, '.claude.json'),
    entry: launch => ({ type: 'stdio', command: launch.command, args: [...launch.args] }),
    cli: {
      executable: 'claude',
      beforeAdd: scope => ['mcp', 'remove', '--scope', scope, STANDALONE_SERVER_NAME],
      add: (scope, launch) => ['mcp', 'add', '--scope', scope, '--transport', 'stdio', STANDALONE_SERVER_NAME, '--', launch.command, ...launch.args],
      remove: scope => ['mcp', 'remove', '--scope', scope, STANDALONE_SERVER_NAME],
    },
  },
  codex: {
    id: 'codex', displayName: 'Codex', format: 'toml', mapPath: ['mcp_servers'],
    configPath: (scope, host) => scope === 'project' ? pathFor(host).join(host.cwd, '.codex', 'config.toml')
      : pathFor(host).join(envPath(host, 'CODEX_HOME') ?? pathFor(host).join(host.home, '.codex'), 'config.toml'),
    // The first npx run downloads the package; Codex's 10 s default start-up budget is too short for that.
    entry: launch => ({ command: launch.command, args: [...launch.args], startup_timeout_sec: 30 }),
  },
  cursor: {
    id: 'cursor', displayName: 'Cursor', format: 'json', mapPath: ['mcpServers'],
    configPath: (scope, host) => pathFor(host).join(scope === 'project' ? host.cwd : host.home, '.cursor', 'mcp.json'),
    entry: launch => ({ type: 'stdio', command: launch.command, args: [...launch.args] }),
  },
  antigravity: {
    id: 'antigravity', displayName: 'Antigravity', format: 'json', mapPath: ['mcpServers'],
    configPath: (scope, host) => scope === 'project' ? pathFor(host).join(host.cwd, '.agents', 'mcp_config.json')
      : pathFor(host).join(host.home, '.gemini', 'config', 'mcp_config.json'),
    entry: launch => ({ command: launch.command, args: [...launch.args] }),
  },
  pi: {
    id: 'pi', displayName: 'pi', format: 'json', mapPath: ['mcpServers'],
    configPath: (scope, host) => scope === 'project' ? pathFor(host).join(host.cwd, '.pi', 'mcp.json')
      : pathFor(host).join(envPath(host, 'PI_CODING_AGENT_DIR') ?? pathFor(host).join(host.home, '.pi', 'agent'), 'mcp.json'),
    // Direct exposure registers the seven tools as first-class tools instead of behind the MCP proxy tool.
    entry: launch => ({ command: launch.command, args: [...launch.args], exposure: 'direct' }),
  },
  openclaw: {
    id: 'openclaw', displayName: 'OpenClaw', format: 'jsonc', mapPath: ['mcp', 'servers'],
    configPath: (scope, host) => scope === 'project' ? null
      : envPath(host, 'OPENCLAW_CONFIG_PATH')
        ?? pathFor(host).join(envPath(host, 'OPENCLAW_STATE_DIR') ?? pathFor(host).join(host.home, '.openclaw'), 'openclaw.json'),
    entry: launch => ({ command: launch.command, args: [...launch.args] }),
    cli: {
      executable: 'openclaw',
      add: (_scope, launch) => ['mcp', 'set', STANDALONE_SERVER_NAME, JSON.stringify({ command: launch.command, args: launch.args })],
      remove: () => ['mcp', 'unset', STANDALONE_SERVER_NAME],
    },
  },
  vscode: {
    id: 'vscode', displayName: 'VS Code', format: 'jsonc', mapPath: ['servers'],
    configPath: (scope, host) => scope === 'project' ? pathFor(host).join(host.cwd, '.vscode', 'mcp.json')
      : pathFor(host).join(vscodeUserDir(host), 'mcp.json'),
    entry: launch => ({ type: 'stdio', command: launch.command, args: [...launch.args] }),
  },
});

export interface StandaloneRegistrationOutcome {
  readonly status: 'Planned' | 'NoOp' | 'Malformed' | 'Unsupported';
  readonly afterImage: string | null;
  readonly operation: 'add' | 'update' | 'remove';
  readonly reason?: string;
}

/** Pure before-image → after-image plan for one Client file; preserves every unrelated byte. */
export function planStandaloneRegistration(
  clientId: StandaloneClientId, beforeImage: string | null,
  request: { readonly operation: 'add' | 'remove'; readonly launch: StandaloneLaunch },
): StandaloneRegistrationOutcome {
  const dialect = STANDALONE_DIALECTS[clientId];
  const entry = request.operation === 'remove' ? null : dialect.entry(request.launch);
  if (dialect.format === 'toml') {
    return planTomlServerTable(beforeImage, { tablePath: [dialect.mapPath[0], STANDALONE_SERVER_NAME],
      fields: entry as Readonly<Record<string, string | number | boolean | readonly string[]>> | null });
  }
  return planJsonServerEntry(beforeImage, { format: dialect.format, mapPath: dialect.mapPath, entryKey: STANDALONE_SERVER_NAME, entry });
}
