#!/usr/bin/env node
import process from 'node:process';
import { lstat, readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { TextDecoder } from 'node:util';
import { parse as parseToml } from 'smol-toml';
import {
  generateWorkflowDesignerMcpRegistration,
  installWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  runWorkflowDesignerMcpDoctor,
  WORKFLOW_DESIGNER_MCP_LAUNCH_MODES,
  workflowDesignerMcpClientProfiles,
  workflowDesignerMcpConfigCliInvalidDiagnostic,
  WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS,
  type WorkflowDesignerMcpLaunchDescriptor,
  type WorkflowDesignerMcpLaunchMode,
} from './clientRegistration.js';

type ParsedArguments = Readonly<{
  command: string;
  values: Readonly<Record<string, readonly string[]>>;
}>;

const allowedFlags: Readonly<Record<string, Readonly<Record<string, true>>>> = Object.freeze({
  generate: { client: true, 'client-version': true, scope: true, command: true, arg: true, cwd: true, env: true, 'launch-mode': true, package: true },
  install: { client: true, 'client-version': true, scope: true, command: true, arg: true, cwd: true, env: true, config: true, 'expected-sha256': true, 'launch-mode': true, package: true },
  doctor: { client: true, 'client-version': true, config: true, workspace: true },
});

const parseArguments = (argv: readonly string[]): ParsedArguments => {
  const command = argv[0] ?? '';
  const allowed = allowedFlags[command];
  if (allowed === undefined) throw new TypeError('invalid-cli-request');
  const values: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (let index = 1; index < argv.length; index += 1) {
    const flag = argv[index]!;
    const name = flag.startsWith('--') ? flag.slice(2) : '';
    if (allowed[name] !== true || index + 1 >= argv.length) throw new TypeError('invalid-cli-request');
    const value = argv[index + 1]!;
    (values[name] ??= []).push(value);
    index += 1;
  }
  return { command, values };
};

const required = (args: ParsedArguments, name: string): string => {
  const values = args.values[name];
  if (values?.length !== 1 || values[0]!.length === 0) throw new TypeError('invalid-cli-request');
  return values[0]!;
};

const optional = (args: ParsedArguments, name: string): string | undefined => {
  const values = args.values[name];
  if (values === undefined) return undefined;
  if (values.length !== 1) throw new TypeError('invalid-cli-request');
  return values[0];
};

/** A named mode cannot be mixed with command/argument/environment overrides. */
const launchModeFromArguments = (args: ParsedArguments): WorkflowDesignerMcpLaunchMode | undefined => {
  const value = optional(args, 'launch-mode');
  if (value === undefined) return undefined;
  if (!WORKFLOW_DESIGNER_MCP_LAUNCH_MODES.includes(value as WorkflowDesignerMcpLaunchMode)) {
    throw new TypeError('invalid-cli-request');
  }
  if (args.values.command !== undefined || args.values.arg !== undefined || args.values.env !== undefined) {
    throw new TypeError('invalid-cli-request');
  }
  return value as WorkflowDesignerMcpLaunchMode;
};

const launchFromArguments = (args: ParsedArguments): WorkflowDesignerMcpLaunchDescriptor => {
  const mode = launchModeFromArguments(args);
  const packageArchive = optional(args, 'package');
  if (packageArchive !== undefined && mode !== 'local-package') throw new TypeError('invalid-cli-request');
  if (mode !== undefined) {
    const cwdForMode = optional(args, 'cwd');
    const descriptor = resolveWorkflowDesignerMcpLaunchDescriptor(mode, packageArchive);
    return cwdForMode === undefined ? descriptor : { ...descriptor, cwd: cwdForMode };
  }
  const envValues = args.values.env ?? [];
  const env: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const item of envValues) {
    const separator = item.indexOf('=');
    if (separator <= 0) throw new TypeError('invalid-cli-request');
    env[item.slice(0, separator)] = item.slice(separator + 1);
  }
  const cwd = optional(args, 'cwd');
  return {
    command: required(args, 'command'),
    args: args.values.arg ?? [],
    ...(cwd === undefined ? {} : { cwd }),
    ...(envValues.length === 0 ? {} : { env }),
  };
};

const generationInput = (args: ParsedArguments, launch: WorkflowDesignerMcpLaunchDescriptor) => {
  const scope = optional(args, 'scope') ?? 'workspace';
  if (scope !== 'workspace' && scope !== 'user') throw new TypeError('invalid-cli-request');
  return {
    clientId: required(args, 'client'),
    clientVersion: required(args, 'client-version'),
    scope,
    platform: process.platform,
    launch,
  } as const;
};

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
const configDecoder = new TextDecoder('utf-8', { fatal: true });

const configuredLaunch = async (clientId: string, targetPath: string): Promise<WorkflowDesignerMcpLaunchDescriptor> => {
  const profile = workflowDesignerMcpClientProfiles.find(candidate => candidate.id === clientId);
  if (profile === undefined || profile.support !== 'supported' || profile.format === 'stdio-descriptor') {
    throw new TypeError('Client has no supported installable configuration format.');
  }
  if (!isAbsolute(targetPath) || targetPath.includes('\0')) throw new TypeError('--config must be an absolute path.');
  const metadata = await lstat(targetPath);
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new TypeError('--config must identify a regular file.');
  if (metadata.size > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes) {
    throw new TypeError('The selected configuration exceeds the public byte limit.');
  }
  const text = configDecoder.decode(await readFile(targetPath));
  const decoded = profile.format === 'toml-mcp-servers' ? parseToml(text) : JSON.parse(text) as unknown;
  const root = record(decoded);
  const tableName = profile.format === 'json-servers' ? 'servers' : profile.format === 'toml-mcp-servers' ? 'mcp_servers' : 'mcpServers';
  const table = record(root?.[tableName]);
  const entry = record(table?.['beehexa-workflow-designer']);
  if (entry === undefined || typeof entry.command !== 'string' || !Array.isArray(entry.args) || entry.args.some(value => typeof value !== 'string')) {
    throw new TypeError('The selected configuration has no valid Workflow Designer MCP registration.');
  }
  const cwd = typeof entry.cwd === 'string' ? entry.cwd : undefined;
  const environment = entry.env === undefined ? undefined : record(entry.env);
  if (entry.env !== undefined && (environment === undefined || Object.values(environment).some(value => typeof value !== 'string'))) {
    throw new TypeError('The configured MCP environment is invalid.');
  }
  return {
    command: entry.command,
    args: entry.args as string[],
    ...(cwd === undefined ? {} : { cwd }),
    ...(environment === undefined ? {} : { env: environment as Record<string, string> }),
  };
};

const writeResult = (value: unknown): void => {
  process.stdout.write(`${JSON.stringify(value)}\n`);
};

const main = async (): Promise<number> => {
  const args = parseArguments(process.argv.slice(2));
  if (args.command === 'generate') {
    const result = generateWorkflowDesignerMcpRegistration(generationInput(args, launchFromArguments(args)));
    writeResult(result);
    return result.status === 'unsupported' ? 2 : 0;
  }
  if (args.command === 'install') {
    const registration = generateWorkflowDesignerMcpRegistration(generationInput(args, launchFromArguments(args)));
    if (registration.status !== 'supported') {
      writeResult(registration);
      return 2;
    }
    const result = await installWorkflowDesignerMcpRegistration({
      registration,
      targetPath: required(args, 'config'),
      expectedTargetSha256: required(args, 'expected-sha256'),
    });
    writeResult(result);
    if (result.status === 'installed') return 0;
    return result.diagnostics.some(item => item.code === 'DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED') ? 1 : 2;
  }
  if (args.command === 'doctor') {
    const clientId = required(args, 'client');
    const clientVersion = required(args, 'client-version');
    const targetPath = required(args, 'config');
    const launch = await configuredLaunch(clientId, targetPath);
    const registration = generateWorkflowDesignerMcpRegistration({
      clientId,
      clientVersion,
      scope: 'workspace',
      platform: process.platform,
      launch,
    });
    const result = await runWorkflowDesignerMcpDoctor({
      registration,
      targetPath,
      workspacePath: required(args, 'workspace'),
    });
    writeResult(result);
    return result.status === 'healthy' ? 0 : 2;
  }
  throw new TypeError('Expected generate, install, or doctor command.');
};

try {
  process.exitCode = await main();
} catch (error) {
  const domainFailure = error instanceof TypeError
    || error instanceof SyntaxError
    || ['ENOENT', 'EISDIR', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
  process.stderr.write(domainFailure
    ? 'beehexa-workflow-designer-mcp-config: invalid request or configuration.\n'
    : 'beehexa-workflow-designer-mcp-config: operation failed.\n');
  writeResult({
    status: 'rejected',
    diagnostics: [workflowDesignerMcpConfigCliInvalidDiagnostic()],
  });
  process.exitCode = domainFailure ? 2 : 1;
}
