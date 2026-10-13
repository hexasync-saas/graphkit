import { readdir, readFile, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { RegistrationScope } from '../types.js';
import {
  STANDALONE_CLIENT_IDS, STANDALONE_DIALECTS, planStandaloneRegistration,
  type StandaloneClientId,
} from '../node/standalone.js';
import { skillsDir } from '../features/install/clients.js';
import { applyInstallPlan } from '../features/install/apply.js';
import { planInstall, type InstallAction, type InstallPlan, type InstallPorts, type ToolkitCommand } from '../features/install/plan.js';

export const USAGE = `Usage: workflow-designer-ai-toolkit <command> [options]

Commands:
  install     Copy the Workflow Designer skills and register the Workflow Designer MCP server
  update      Refresh skills and the MCP registration wherever they are already installed
  uninstall   Remove the Workflow Designer skills and the MCP registration
  list        Show the packaged skills and what is installed for each client

Options:
  --client <id>    ${STANDALONE_CLIENT_IDS.join('|')}|all (repeatable or comma-separated; default all)
  --scope <scope>  user|project (default user; project uses the current directory)
  --skills-only    Only copy/remove skills
  --mcp-only       Only register/remove the MCP server
  --dry-run        Print the planned changes without writing anything
  --no-cli         Edit config files even when the client's own CLI (claude, openclaw) is on PATH
  --mcp-package <spec>  npm package spec or absolute self-contained MCP archive
  --mcp-command <file> Absolute bundled MCP JavaScript entry (launches with node on PATH)
  --vscode-extension   VS Code already provides this MCP server; only install its skills
  -h, --help       Show this help
  -v, --version    Print the toolkit version`;

export interface CliEnvironment {
  readonly ports: InstallPorts;
  readonly packageRoot: string;
  readonly write: (text: string) => void;
}
interface ParsedArgs {
  readonly command: ToolkitCommand | 'list' | 'help' | 'version';
  readonly clients: StandaloneClientId[];
  readonly scope: RegistrationScope;
  readonly skills: boolean;
  readonly mcp: boolean;
  readonly dryRun: boolean;
  readonly useCli: boolean;
  readonly mcpPackage?: string;
  readonly mcpCommand?: string;
  readonly vscodeExtension: boolean;
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  let command: ParsedArgs['command'] | undefined;
  const clients = new Set<StandaloneClientId>();
  let scope: RegistrationScope = 'user';
  let skillsOnly = false, mcpOnly = false, dryRun = false, useCli = true;
  let mcpPackage: string | undefined, mcpCommand: string | undefined;
  let vscodeExtension = false;
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]!;
    const [flag, inline] = argument.startsWith('--') && argument.includes('=') ? [argument.slice(0, argument.indexOf('=')), argument.slice(argument.indexOf('=') + 1)] : [argument, undefined];
    const value = () => {
      const next = inline ?? argv[++index];
      if (next === undefined || next.startsWith('-')) throw new Error(`${flag} needs a value.`);
      return next;
    };
    switch (flag) {
      case '-h': case '--help': command = 'help'; break;
      case '-v': case '--version': command = 'version'; break;
      case '--client':
        for (const id of value().split(',').map(part => part.trim().toLowerCase()).filter(Boolean)) {
          if (id === 'all') STANDALONE_CLIENT_IDS.forEach(client => clients.add(client));
          else if ((STANDALONE_CLIENT_IDS as readonly string[]).includes(id)) clients.add(id as StandaloneClientId);
          else throw new Error(`Unknown client "${id}". Use one of: ${STANDALONE_CLIENT_IDS.join(', ')}, all.`);
        }
        break;
      case '--scope': {
        const selected = value();
        if (selected !== 'user' && selected !== 'project') throw new Error('--scope must be user or project.');
        scope = selected;
        break;
      }
      case '--skills-only': skillsOnly = true; break;
      case '--mcp-only': mcpOnly = true; break;
      case '--dry-run': dryRun = true; break;
      case '--no-cli': useCli = false; break;
      case '--mcp-package': mcpPackage = value(); break;
      case '--mcp-command':
        mcpCommand = value();
        if (!isAbsolute(mcpCommand)) throw new Error('--mcp-command must be an absolute path.');
        break;
      case '--vscode-extension': vscodeExtension = true; break;
      default:
        if (command === undefined && ['install', 'uninstall', 'update', 'list', 'help'].includes(argument)) command = argument as ParsedArgs['command'];
        else throw new Error(`Unknown argument "${argument}".`);
    }
  }
  if (skillsOnly && mcpOnly) throw new Error('--skills-only and --mcp-only exclude each other.');
  if (mcpPackage && mcpCommand) throw new Error('--mcp-package and --mcp-command exclude each other.');
  return { command: command ?? 'help', clients: clients.size ? [...clients] : [...STANDALONE_CLIENT_IDS], scope,
    skills: !mcpOnly, mcp: !skillsOnly, dryRun, useCli, mcpPackage, mcpCommand, vscodeExtension };
}

function describe(action: InstallAction, plan: InstallPlan, clientId: StandaloneClientId): string[] {
  switch (action.kind) {
    case 'copy-skills': return [`+ skills  copy ${action.skills.length} skills → ${action.target}`];
    case 'remove-skills': return [`- skills  remove ${action.skills.length} skills from ${action.target}`];
    case 'write-config': {
      const dialect = STANDALONE_DIALECTS[clientId];
      const lines = [`${action.operation === 'remove' ? '-' : '+'} mcp     ${action.path}: ${action.summary}${action.before === null ? ' (new file)' : ' (backup kept)'}`];
      if (action.operation !== 'remove') lines.push(`          entry ${JSON.stringify(dialect.entry(plan.launch))}`);
      return lines;
    }
    case 'run': return [`${action.allowFailure ? '·' : '+'} mcp     $ ${[action.executable, ...action.argv].map(part => /[\s{"]/.test(part) ? `'${part}'` : part).join(' ')}`];
    case 'note': return [`· ${action.message}`];
    case 'warn': return [`! ${action.message}`];
    case 'error': return [`✗ ${action.message}`];
  }
}

async function directoryBytes(path: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(path, { withFileTypes: true })) {
    total += entry.isDirectory() ? await directoryBytes(join(path, entry.name)) : (await stat(join(path, entry.name))).size;
  }
  return total;
}

export async function packagedSkills(packageRoot: string): Promise<string[]> {
  const root = join(packageRoot, 'skills');
  try {
    return (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  } catch {
    throw new Error(`No skills found in ${root}. Build the package first (corepack yarn workspace @beehexa/workflow-designer-ai-toolkit build).`);
  }
}

/** Returns the process exit code. */
export async function runCli(argv: readonly string[], environment: CliEnvironment): Promise<number> {
  const { write, ports, packageRoot } = environment;
  let args: ParsedArgs;
  try { args = parseArgs(argv); } catch (error) {
    write(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}\n`);
    return 2;
  }
  const manifest: unknown = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  const version = manifest && typeof manifest === 'object' && 'version' in manifest && typeof manifest.version === 'string'
    ? manifest.version : 'unknown';
  if (args.command === 'help') { write(`${USAGE}\n`); return 0; }
  if (args.command === 'version') { write(`${version}\n`); return 0; }
  const skillNames = await packagedSkills(packageRoot);
  const skillsSource = join(packageRoot, 'skills');

  if (args.command === 'list') {
    write(`Workflow Designer AI toolkit ${version} — ${skillNames.length} skills (${args.scope} scope, ${ports.host.platform})\n\n`);
    for (const name of skillNames) write(`  ${name.padEnd(36)} ${(await directoryBytes(join(skillsSource, name)) / 1024).toFixed(1).padStart(7)} KiB\n`);
    write('\n');
    for (const clientId of args.clients) {
      const dialect = STANDALONE_DIALECTS[clientId];
      const target = skillsDir(clientId, args.scope, ports.host);
      const installed = target === null ? [] : (await ports.listDir(target)).filter(name => skillNames.includes(name));
      const configPath = dialect.configPath(args.scope, ports.host);
      const before = configPath === null ? null : await ports.readText(configPath);
      const registered = before !== null && planStandaloneRegistration(clientId, before, { operation: 'remove', launch: { command: 'npx', args: [] } }).status === 'Planned';
      write(`${dialect.displayName}\n  skills  ${installed.length}/${skillNames.length} in ${target ?? '(none)'}\n  mcp     ${configPath === null ? `(no ${args.scope}-scope config)` : `${registered ? 'registered' : 'not registered'} in ${configPath}`}\n`);
    }
    return 0;
  }

  const plan = await planInstall({ command: args.command, clients: args.clients, scope: args.scope, skills: args.skills,
    mcp: args.mcp, useCli: args.useCli, skillsSource, skillNames,
    mcpPackage: args.mcpPackage, mcpCommand: args.mcpCommand, vscodeExtension: args.vscodeExtension }, ports);
  write(`Workflow Designer AI toolkit ${version} — ${args.command}, ${args.scope} scope, ${ports.host.platform}${args.dryRun ? ' (dry run: nothing is written)' : ''}\n`);
  write(`MCP launch: ${[plan.launch.command, ...plan.launch.args].join(' ')}\n`);
  let failed = plan.clients.some(client => client.actions.some(action => action.kind === 'error'));
  const results = args.dryRun ? null : await applyInstallPlan(plan);
  for (const client of plan.clients) {
    write(`\n${client.displayName}\n`);
    for (const action of client.actions) {
      for (const line of describe(action, plan, client.clientId)) write(`  ${line}\n`);
      const result = results?.find(candidate => candidate.action === action);
      if (result && (!result.ok || result.detail)) write(`          ${result.ok ? '' : 'FAILED: '}${result.detail ?? ''}\n`);
      if (result && !result.ok) failed = true;
    }
  }
  if (!args.dryRun && plan.clients.some(client => client.actions.some(action => action.kind === 'write-config' || action.kind === 'run'))) {
    write('\nRestart (or reload) each client so it starts the MCP server and loads the skills.\n');
  }
  return failed ? 1 : 0;
}
