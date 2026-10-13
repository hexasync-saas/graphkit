import type { RegistrationScope } from '../../types.js';
import {
  STANDALONE_DIALECTS, STANDALONE_SERVER_NAME, planStandaloneRegistration, standaloneLaunch,
  type StandaloneClientId, type StandaloneHost, type StandaloneLaunch,
} from '../../node/standalone.js';
import { WORKFLOW_DESIGNER_EXTENSION_PREFIX, skillsDir, vscodeExtensionRoots } from './clients.js';

export type ToolkitCommand = 'install' | 'uninstall' | 'update';

/** Everything the planner reads from the machine; the CLI supplies Node implementations, tests supply fakes. */
export interface InstallPorts {
  readonly host: StandaloneHost;
  readonly readText: (path: string) => Promise<string | null>;
  readonly listDir: (path: string) => Promise<string[]>;
  readonly which: (executable: string) => Promise<string | null>;
}
export interface InstallOptions {
  readonly command: ToolkitCommand;
  readonly clients: readonly StandaloneClientId[];
  readonly scope: RegistrationScope;
  readonly skills: boolean;
  readonly mcp: boolean;
  /** Prefer the Client's own CLI (claude, openclaw) when it is on PATH. */
  readonly useCli: boolean;
  /** Directory holding the packaged skills, one folder per skill. */
  readonly skillsSource: string;
  readonly skillNames: readonly string[];
  readonly mcpPackage?: string;
  readonly mcpCommand?: string;
  readonly vscodeExtension?: boolean;
}

export type InstallAction =
  | { readonly kind: 'copy-skills'; readonly target: string; readonly skills: readonly string[] }
  | { readonly kind: 'remove-skills'; readonly target: string; readonly skills: readonly string[] }
  | { readonly kind: 'write-config'; readonly path: string; readonly before: string | null; readonly after: string;
      readonly operation: 'add' | 'update' | 'remove'; readonly summary: string }
  | { readonly kind: 'run'; readonly executable: string; readonly argv: readonly string[]; readonly allowFailure: boolean }
  | { readonly kind: 'note'; readonly message: string }
  | { readonly kind: 'warn'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };
export interface ClientPlan { readonly clientId: StandaloneClientId; readonly displayName: string; readonly actions: readonly InstallAction[] }
export interface InstallPlan { readonly options: InstallOptions; readonly launch: StandaloneLaunch; readonly clients: readonly ClientPlan[] }

/**
 * A Workflow Designer extension VS Code actually loads. Leftover folders are not installs: VS Code keeps an uninstalled or
 * superseded version on disk until restart and lists it in `.obsolete`, and only `extensions.json` (when present)
 * says what is registered.
 */
async function extensionInstalled(ports: InstallPorts): Promise<string | null> {
  for (const root of vscodeExtensionRoots(ports.host)) {
    let obsolete: Record<string, unknown> = {};
    try { obsolete = JSON.parse((await ports.readText(`${root}/.obsolete`)) ?? '{}') as Record<string, unknown>; } catch { /* unreadable: none */ }
    let registered: Set<string> | null = null;
    try {
      const index = await ports.readText(`${root}/extensions.json`);
      if (index !== null) {
        registered = new Set((JSON.parse(index) as Array<{ relativeLocation?: string }>)
          .map(entry => (entry.relativeLocation ?? '').toLowerCase()));
      }
    } catch { /* unreadable index: fall back to folders */ }
    const match = (await ports.listDir(root)).find(name => name.toLowerCase().startsWith(WORKFLOW_DESIGNER_EXTENSION_PREFIX)
      && obsolete[name] !== true
      && (registered === null || registered.has(name.toLowerCase())));
    if (match) return `${root}/${match}`;
  }
  return null;
}

/** Plan every change without touching the machine. Running the plan is `applyInstallPlan`. */
export async function planInstall(options: InstallOptions, ports: InstallPorts): Promise<InstallPlan> {
  const launch = options.mcpCommand
    ? { command: 'node', args: [options.mcpCommand] }
    : standaloneLaunch(ports.host.platform, options.mcpPackage);
  const copiedTo = new Map<string, string>();
  const clients: ClientPlan[] = [];
  for (const clientId of options.clients) {
    const dialect = STANDALONE_DIALECTS[clientId];
    const actions: InstallAction[] = [];
    const configPath = dialect.configPath(options.scope, ports.host);
    const before = configPath === null ? null : await ports.readText(configPath);
    const registered = before !== null && planStandaloneRegistration(clientId, before, { operation: 'remove', launch }).status === 'Planned';
    const target = skillsDir(clientId, options.scope, ports.host);
    const present = target === null ? [] : (await ports.listDir(target)).filter(name => options.skillNames.includes(name));

    if (options.command === 'update' && !registered && present.length === 0) {
      clients.push({ clientId, displayName: dialect.displayName, actions: [{ kind: 'note', message: `nothing installed at ${options.scope} scope; run \`install\` to add it` }] });
      continue;
    }
    const removing = options.command === 'uninstall';

    if (options.skills && target !== null && (options.command !== 'update' || present.length > 0)) {
      const shared = copiedTo.get(target);
      if (shared) actions.push({ kind: 'note', message: `skills: shared directory ${target} (handled with ${shared})` });
      else if (removing) {
        copiedTo.set(target, dialect.displayName);
        actions.push(present.length ? { kind: 'remove-skills', target, skills: present } : { kind: 'note', message: `skills: none installed in ${target}` });
      } else {
        copiedTo.set(target, dialect.displayName);
        actions.push({ kind: 'copy-skills', target, skills: options.skillNames });
      }
    }

    if (options.mcp && (options.command !== 'update' || registered)) {
      const extension = !removing && clientId === 'vscode'
        ? options.vscodeExtension ? 'active Workflow Designer extension' : await extensionInstalled(ports) : null;
      const cli = options.useCli && dialect.cli ? await ports.which(dialect.cli.executable) : null;
      if (extension) {
        actions.push({ kind: 'warn', message: `mcp: skipped — the Workflow Designer extension (${extension}) already provides this server in VS Code; a second registration would duplicate every tool` });
      } else if (configPath === null) {
        actions.push({ kind: 'warn', message: `mcp: ${dialect.displayName} has no ${options.scope}-scope MCP configuration; use --scope user` });
      } else if (cli && dialect.cli) {
        if (removing) actions.push({ kind: 'run', executable: cli, argv: dialect.cli.remove(options.scope), allowFailure: !registered });
        else if (before !== null && planStandaloneRegistration(clientId, before, { operation: 'add', launch }).status === 'NoOp') {
          actions.push({ kind: 'note', message: 'mcp: current registration already installed' });
        } else {
          const prepare = dialect.cli.beforeAdd?.(options.scope);
          if (prepare) actions.push({ kind: 'run', executable: cli, argv: prepare, allowFailure: true });
          actions.push({ kind: 'run', executable: cli, argv: dialect.cli.add(options.scope, launch), allowFailure: false });
        }
      } else {
        const planned = planStandaloneRegistration(clientId, before, { operation: removing ? 'remove' : 'add', launch });
        const mapLabel = `${dialect.mapPath.join('.')}.${STANDALONE_SERVER_NAME}`;
        if (planned.status === 'Planned' && planned.afterImage !== null) {
          actions.push({ kind: 'write-config', path: configPath, before, after: planned.afterImage, operation: planned.operation,
            summary: `${planned.operation} ${mapLabel}` });
        } else if (planned.status === 'NoOp') {
          actions.push({ kind: 'note', message: `mcp: ${configPath} already ${removing ? 'has no' : 'has the current'} ${mapLabel}` });
        } else {
          actions.push({ kind: 'error', message: `mcp: ${configPath} left unchanged — ${planned.reason ?? planned.status}` });
        }
      }
    }
    clients.push({ clientId, displayName: dialect.displayName, actions });
  }
  return { options, launch, clients };
}
