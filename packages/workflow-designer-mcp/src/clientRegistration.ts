import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import {
  access,
  lstat,
  open,
  readFile,
  realpath,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { isDeepStrictEqual, TextDecoder } from 'node:util';
import { delimiter, dirname, isAbsolute, join, parse as parsePath, resolve } from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { prepareDesignerProfileYamlImport } from '@beehexa/workflow-designer-profile';
import {
  CANONICAL_PROFILE_EXAMPLE_IDS,
  canonicalProfileExamples,
} from '@beehexa/workflow-designer-docs';
import { workflowDesignerMcpClientEvidence } from './clientMatrixEvidence.js';
import { WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION } from './packageVersion.js';
import { WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION, WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS } from './protocolVersion.js';
import { workflowDesignerMcpPromptContracts } from './promptRecipes.js';
import { deferred } from './deferred.js';

export const WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS = Object.freeze({
  maxClientConfigBytes: 2_097_152,
  maxClientConfigDepth: 32,
  maxClientConfigItems: 50_000,
} as const);

export type WorkflowDesignerMcpClientId =
  | 'vscode-copilot'
  | 'cursor'
  | 'claude-code'
  | 'claude-desktop'
  | 'codex'
  | 'windsurf'
  | 'antigravity'
  | 'qwencode'
  | 'gemini-compatible'
  | 'generic-stdio';

export type WorkflowDesignerMcpClientFormat =
  | 'json-servers'
  | 'json-mcp-servers'
  | 'toml-mcp-servers'
  | 'stdio-descriptor';

export interface WorkflowDesignerMcpClientEvidence {
  readonly clientVersion: string;
  readonly evidenceId: string;
  readonly platform: NodeJS.Platform;
}

export interface WorkflowDesignerMcpClientProfile {
  readonly id: WorkflowDesignerMcpClientId;
  readonly displayName: string;
  readonly support: 'supported' | 'manual' | 'unsupported';
  readonly format: WorkflowDesignerMcpClientFormat;
  readonly evidence: readonly WorkflowDesignerMcpClientEvidence[];
  readonly configLocations: readonly string[];
}

export interface WorkflowDesignerMcpLaunchDescriptor {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
}

export type WorkflowDesignerMcpDiagnostic = Readonly<{
  readonly schemaVersion: 1;
  readonly id: string;
  readonly code: string;
  readonly severity: 'error' | 'warning' | 'info';
  readonly phase: 'compatibility';
  readonly workflowPath: readonly string[];
  readonly safeMessage: string;
  readonly safeDetails: Readonly<Record<string, string | number | boolean | null>>;
  readonly topicId: 'onboarding' | 'host-integration';
}>;

export type GenerateWorkflowDesignerMcpRegistrationInput = Readonly<{
  readonly clientId: string;
  readonly clientVersion: string;
  readonly scope: 'workspace' | 'user';
  readonly platform: NodeJS.Platform;
  readonly launch: WorkflowDesignerMcpLaunchDescriptor;
}>;

export type WorkflowDesignerMcpRegistrationResult = Readonly<{
  readonly status: 'supported' | 'manual' | 'unsupported';
  readonly clientId: string;
  readonly clientVersion: string;
  readonly serverName: 'beehexa-workflow-designer';
  readonly packageVersion: string;
  readonly protocolVersion: '2025-06-18';
  readonly scope: 'workspace' | 'user';
  readonly platform: NodeJS.Platform;
  readonly format?: WorkflowDesignerMcpClientFormat;
  readonly evidenceId?: string;
  readonly configText?: string;
  readonly launch?: WorkflowDesignerMcpLaunchDescriptor;
  readonly diagnostics: readonly WorkflowDesignerMcpDiagnostic[];
}>;

export type InstallWorkflowDesignerMcpRegistrationInput = Readonly<{
  readonly registration: WorkflowDesignerMcpRegistrationResult;
  readonly targetPath: string;
  readonly expectedTargetSha256: string | 'absent';
}>;

export type WorkflowDesignerMcpRegistrationInstallResult = Readonly<{
  readonly status: 'installed' | 'rejected';
  readonly action?: 'created' | 'updated';
  readonly targetPath: string;
  readonly clientId?: string;
  readonly clientVersion?: string;
  readonly evidenceId?: string;
  readonly previousSha256?: string;
  readonly nextSha256?: string;
  readonly diagnostics: readonly WorkflowDesignerMcpDiagnostic[];
}>;

export type WorkflowDesignerMcpDoctorCheck = Readonly<{
  readonly id: string;
  readonly status: 'pass' | 'fail' | 'could-not-measure';
  readonly diagnostics: readonly WorkflowDesignerMcpDiagnostic[];
  readonly observed?: Readonly<Record<string, unknown>>;
}>;

const DOCTOR_CHECK_IDS = Object.freeze([
  'client-compatibility', 'config-registration', 'executable-resolution', 'version-cohort',
  'protocol-negotiation', 'docs-resources', 'prompt-recipes', 'example-catalog',
  'profile-validation', 'trace-baseline', 'workspace-access', 'baseline-tool-call', 'clean-shutdown',
]);

export type WorkflowDesignerMcpDoctorReport = Readonly<{
  readonly status: 'healthy' | 'unhealthy' | 'could-not-measure';
  readonly clientId: string;
  readonly clientVersion: string;
  readonly checks: readonly WorkflowDesignerMcpDoctorCheck[];
  readonly diagnostics: readonly WorkflowDesignerMcpDiagnostic[];
}>;

export type RunWorkflowDesignerMcpDoctorInput = Readonly<{
  readonly registration: WorkflowDesignerMcpRegistrationResult;
  readonly targetPath: string;
  readonly workspacePath: string;
}>;

/**
 * ⛔ ONE SOURCE for each version, and neither is re-derived here.
 *
 * This module used to read `../package.json` with a TOP-LEVEL AWAIT and declare its own
 * `PROTOCOL_VERSION` literal, beside the two generated modules — `packageVersion.ts` and
 * `protocolVersion.ts` — that exist precisely so web-safe code can read the same numbers. Two
 * sources of one truth have exactly one failure mode and it is silent: `installWorkflowDesignerMcpRegistration`
 * compares the registration against THESE, so the moment the generator moved one and the manifest
 * or the literal did not, every registration was rejected with the opaque
 * `registration-not-installable` and nothing named the disagreement. The generated constants are
 * the authority; `protocolConformance.atdd.spec.ts` already asserts the manifest agrees with them.
 */
const packageVersion = WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION as string;
const SERVER_NAME = 'beehexa-workflow-designer' as const;
const PROTOCOL_VERSION = WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION;
const own = Object.prototype.hasOwnProperty;

export const deepFreezeMcpValue = <T>(value: T, seen = new Set<object>()): T => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
    if ('value' in descriptor) deepFreezeMcpValue(descriptor.value, seen);
  }
  return Object.freeze(value);
};


/**
 * The ONE client matrix, and every row is what this host could actually prove.
 *
 * ⛔ `support: 'supported'` requires at least one evidence row, and the rows are IMPORTED from
 * `./clientMatrixEvidence.ts` — generated by `scripts/collect-client-evidence.mjs` from real
 * artefacts on a real machine, never inlined here. THREE clients earn it: `vscode-copilot` (five
 * installed serve-web builds, each with its own `product.json` version and commit directory),
 * `claude-code` (`claude --version`, beside a live project `.mcp.json` stdio entry) and — NEWLY —
 * `codex` (`codex --version` → `codex-cli 0.160.0`, beside a live `~/.codex/config.toml` carrying
 * real `[mcp_servers.*]` tables).
 *
 * ⛔ `codex` WAS `manual`, and two separate facts had to change before it could be promoted; neither
 * was a relaxation of this rule.
 *   1. `scripts/collect-client-evidence.mjs` did not interrogate the binary for `codex`, so no
 *      `clientVersion` ever existed to admit. It now does, and `codex` is in that script's
 *      `MUST_PROVE` set, so a host without Codex cannot regenerate a `supported` row here.
 *   2. The server HARD-REJECTED protocol `2024-11-05` with `-32602`, which would have made an
 *      "installed" Codex session fail at `initialize` on any client not already on `2025-06-18`.
 *      `protocolVersion.ts` now negotiates a closed list instead, per the MCP lifecycle spec.
 * Promoting it without (2) would have been a matrix claiming an install that could not open a
 * session.
 *
 * Manual also covers an unmeasured version/platform of a measured client. It carries safe
 * generated configuration without claiming compatibility evidence; automatic installation
 * remains restricted to exact measured pairs.
 *
 * ⛔ `unsupported` is a LABEL, not an omission. `gemini-compatible` is added precisely because
 * epics.md names it: a matrix that silently left it out could not satisfy "unsupported clients are
 * labeled unsupported", since absence is not a label. `~/.gemini/settings.json` does not exist here,
 * so `unsupported` is the honest answer and the AC's labelling clause is still discharged.
 *
 * ⚠️ `cursor` is RETAINED with no epic text behind it: it already ships in the public
 * `WorkflowDesignerMcpClientId` union, its config file is verified here, and VS Code 1.139.1+
 * discovers `.cursor/mcp.json` natively — so removing it would be a breaking contract change for no
 * requirement.
 */
export const workflowDesignerMcpClientProfiles: readonly WorkflowDesignerMcpClientProfile[] =
  deepFreezeMcpValue([
    {
      id: 'vscode-copilot', displayName: 'VS Code with GitHub Copilot', support: 'supported',
      format: 'json-servers',
      configLocations: ['<user-data>/User/mcp.json', '.vscode/mcp.json', 'explicit-user-target'],
      evidence: workflowDesignerMcpClientEvidence('vscode-copilot'),
    },
    {
      id: 'cursor', displayName: 'Cursor', support: 'manual',
      format: 'json-mcp-servers', configLocations: ['.cursor/mcp.json', 'explicit-user-target'],
      evidence: [],
    },
    {
      id: 'claude-code', displayName: 'Claude Code', support: 'supported',
      format: 'json-mcp-servers', configLocations: ['explicit-project-target', 'explicit-user-target'],
      evidence: workflowDesignerMcpClientEvidence('claude-code'),
    },
    {
      id: 'claude-desktop', displayName: 'Claude Desktop', support: 'unsupported',
      format: 'json-mcp-servers', configLocations: ['explicit-platform-target'],
      evidence: [],
    },
    {
      id: 'codex', displayName: 'Codex CLI', support: 'supported',
      format: 'toml-mcp-servers', configLocations: ['explicit-project-config.toml', 'explicit-user-config.toml'],
      evidence: workflowDesignerMcpClientEvidence('codex'),
    },
    {
      id: 'windsurf', displayName: 'Windsurf', support: 'manual',
      format: 'json-mcp-servers', configLocations: ['explicit-current-target', 'explicit-retained-legacy-target'],
      evidence: [],
    },
    {
      id: 'antigravity', displayName: 'Google Antigravity', support: 'unsupported',
      format: 'json-mcp-servers', configLocations: ['explicit-project-target', 'explicit-global-target'],
      evidence: [],
    },
    {
      id: 'qwencode', displayName: 'QwenCode', support: 'manual',
      format: 'json-mcp-servers',
      configLocations: ['explicit-user-settings-target', 'explicit-project-target'],
      evidence: [],
    },
    {
      id: 'gemini-compatible', displayName: 'Gemini-compatible client', support: 'unsupported',
      format: 'json-mcp-servers', configLocations: ['explicit-user-settings-target'],
      evidence: [],
    },
    {
      id: 'generic-stdio', displayName: 'Generic stdio client', support: 'manual',
      format: 'stdio-descriptor', configLocations: [], evidence: [],
    },
  ]);

const profileById = Object.freeze(Object.fromEntries(
  workflowDesignerMcpClientProfiles.map(profile => [profile.id, profile]),
) as Record<WorkflowDesignerMcpClientId, WorkflowDesignerMcpClientProfile>);


const diagnostic = (
  code: string,
  safeMessage: string,
  topicId: 'onboarding' | 'host-integration' = 'host-integration',
  safeDetails: Record<string, string | number | boolean | null> = {},
  severity: 'error' | 'warning' | 'info' = 'error',
): WorkflowDesignerMcpDiagnostic => deepFreezeMcpValue({
  schemaVersion: 1,
  id: `designer:mcp:${code.toLowerCase().replaceAll('_', '-')}`,
  code,
  severity,
  phase: 'compatibility',
  workflowPath: [],
  safeMessage,
  safeDetails,
  topicId,
});

const unsupportedDiagnostic = (clientId: string): WorkflowDesignerMcpDiagnostic => diagnostic(
  'DESIGNER_MCP_CLIENT_UNSUPPORTED',
  'The requested name is not an evidence-backed MCP host.',
  'onboarding',
  { clientId },
);
const untestedDiagnostic = (clientId: string, clientVersion: string, platform: NodeJS.Platform, severity: 'error' | 'info' = 'error'): WorkflowDesignerMcpDiagnostic => diagnostic(
  'DESIGNER_MCP_CLIENT_VERSION_UNTESTED',
  'This client version/platform is unmeasured; compatibility is not certified.',
  'onboarding',
  { clientId, clientVersion, platform },
  severity,
);
/**
 * ⛔ The `manual` label's own diagnostic — AC-1's "manual configuration guidance", carried as DATA.
 *
 * It is `info`, not `error`: a manual client is not a failure, it is a client whose config format is
 * verified here but whose exact version could not be probed. The config text is still generated, and
 * `installWorkflowDesignerMcpRegistration` still refuses to write it.
 */
const manualGuidanceDiagnostic = (
  clientId: string,
  configLocations: readonly string[],
): WorkflowDesignerMcpDiagnostic => diagnostic(
  'DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED',
  'The generated registration must be applied by hand; this host has no admitted exact-version evidence.',
  'host-integration',
  { clientId, configLocations: configLocations.join(', ') },
  'info',
);
const invalidConfigDiagnostic = (reason: string): WorkflowDesignerMcpDiagnostic => diagnostic(
  'DESIGNER_MCP_CLIENT_CONFIG_INVALID',
  'The selected MCP client configuration is invalid or unsafe.',
  'host-integration',
  { reason },
);
/**
 * The config CLI's own top-level failure, as a FULL diagnostic.
 *
 * ⛔ `configCli.ts` hand-rolled this object in its catch and emitted `{ schemaVersion, code,
 * safeMessage }` alone — no `id`, `severity`, `phase`, `workflowPath`, `safeDetails` or `topicId`,
 * which every other diagnostic on the wire carries. A consumer parsing the CLI's JSON therefore
 * met one record of a different shape at exactly the moment something had gone wrong. Built here,
 * through the same `diagnostic` helper as the rest, so the shape cannot drift again.
 */
export const workflowDesignerMcpConfigCliInvalidDiagnostic = (): WorkflowDesignerMcpDiagnostic =>
  invalidConfigDiagnostic('config-cli-request-invalid');
const staleConfigDiagnostic = (): WorkflowDesignerMcpDiagnostic => diagnostic(
  'DESIGNER_MCP_CLIENT_CONFIG_STALE',
  'The selected MCP client configuration changed after review.',
);
const writeFailedDiagnostic = (): WorkflowDesignerMcpDiagnostic => diagnostic(
  'DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED',
  'The MCP client configuration could not be atomically published.',
);

const hasUnpairedSurrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
};

const assertSafeText: (value: unknown, allowEmpty?: boolean) => asserts value is string =
  (value, allowEmpty = true) => {
  if (
    typeof value !== 'string'
    || (!allowEmpty && value.length === 0)
    || value.includes('\0')
    || hasUnpairedSurrogate(value)
    || Buffer.byteLength(value, 'utf8') > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes
  ) throw new TypeError('launch text is invalid or exceeds its public bound');
  };

const credentialNamePattern = /(?:^|[_-])(?:api[_-]?key|auth|credential|password|secret|token)(?:$|[_-])/iu;
const credentialValuePattern = /(?:^bearer\s+|^sk-[a-z0-9]|^gh[pousr]_|private\s+key|api[_-]?key\s*[=:])/iu;

const cloneLaunch = (launch: WorkflowDesignerMcpLaunchDescriptor): WorkflowDesignerMcpLaunchDescriptor => {
  assertSafeText(launch.command, false);
  if (!Array.isArray(launch.args) || launch.args.length > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigItems) {
    throw new TypeError('launch.args exceeds its public item bound');
  }
  for (const value of launch.args) assertSafeText(value);
  const result: {
    command: string;
    args: readonly string[];
    cwd?: string;
    env?: Readonly<Record<string, string>>;
  } = { command: launch.command, args: [...launch.args] };
  if (launch.cwd !== undefined) {
    assertSafeText(launch.cwd, false);
    result.cwd = launch.cwd;
  }
  if (launch.env !== undefined) {
    const descriptors = Object.getOwnPropertyDescriptors(launch.env);
    if (Object.keys(descriptors).length + launch.args.length > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigItems) {
      throw new TypeError('launch data exceeds its public item bound');
    }
    const copied = Object.create(null) as Record<string, string>;
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (!('value' in descriptor)) throw new TypeError('launch.env accessors are unsafe');
      assertSafeText(key, false);
      assertSafeText(descriptor.value);
      if (credentialNamePattern.test(key) || credentialValuePattern.test(descriptor.value)) {
        throw new TypeError('launch.env must not contain credential-shaped names or values');
      }
      copied[key] = descriptor.value;
    }
    result.env = copied;
  }
  if (Buffer.byteLength(JSON.stringify(result), 'utf8') > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes) {
    throw new TypeError('launch data exceeds its public byte bound');
  }
  return deepFreezeMcpValue(result);
};

const entryFor = (
  clientId: WorkflowDesignerMcpClientId,
  launch: WorkflowDesignerMcpLaunchDescriptor,
): Readonly<Record<string, unknown>> => {
  const withType = clientId === 'vscode-copilot' || clientId === 'cursor';
  return {
    ...(withType ? { type: 'stdio' } : {}),
    command: launch.command,
    args: [...launch.args],
    ...(launch.cwd === undefined ? {} : { cwd: launch.cwd }),
    ...(launch.env === undefined ? {} : { env: { ...launch.env } }),
  };
};

/**
 * A TOML basic string — NOT `JSON.stringify`.
 *
 * ⛔ The two escape sets are not the same. TOML forbids every unescaped control character in a
 * basic string, and that set includes **U+007F DEL**, which JSON passes through raw. So a `cwd`,
 * an arg or an env value containing DEL rendered a config `smol-toml` then REFUSES to parse — and
 * the only place that surfaces is the install's read-back verification, as a generic
 * "configuration is invalid or unsafe", about bytes this function wrote itself. Everything else
 * JSON escapes (`"`, `\`, and U+0000–U+001F) is already legal TOML in the same spelling, so the
 * JSON form is kept and only the gap is closed: DEL, plus any other C1/control code point, is
 * emitted as the `\uXXXX` escape TOML defines.
 */
const tomlString = (value: string): string => JSON.stringify(value).replaceAll(
  /[\u007F-\u009F]/gu,
  character => `\\u${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`,
);
const renderTomlRegistration = (launch: WorkflowDesignerMcpLaunchDescriptor): string => {
  const lines = [
    `[mcp_servers.${SERVER_NAME}]`,
    `command = ${tomlString(launch.command)}`,
    `args = [${launch.args.map(tomlString).join(', ')}]`,
  ];
  if (launch.cwd !== undefined) lines.push(`cwd = ${tomlString(launch.cwd)}`);
  if (launch.env !== undefined && Object.keys(launch.env).length > 0) {
    lines.push('', `[mcp_servers.${SERVER_NAME}.env]`);
    for (const key of Object.keys(launch.env).sort()) {
      lines.push(`${tomlString(key)} = ${tomlString(launch.env[key]!)}`);
    }
  }
  return `${lines.join('\n')}\n`;
};

/**
 * ONE renderer for both the `supported` and the `manual` branch.
 *
 * ⛔ It was inlined in the `supported` branch alone, which is why a `manual` client produced no
 * config text at all — a verified-format host had nothing to show the user, and AC-1's "installs
 * **or generates**" had no generate half. Extracting it is what makes the two branches provably the
 * same bytes rather than two implementations that happen to agree today.
 */
const renderClientConfigText = (
  profile: WorkflowDesignerMcpClientProfile,
  launch: WorkflowDesignerMcpLaunchDescriptor,
): string => {
  if (profile.format === 'toml-mcp-servers') return renderTomlRegistration(launch);
  if (profile.format === 'stdio-descriptor') {
    // No config file format exists for a generic stdio client, so the descriptor IS the artefact.
    return `${JSON.stringify({
      serverName: SERVER_NAME,
      transport: 'stdio',
      protocolVersion: PROTOCOL_VERSION,
      command: launch.command,
      args: [...launch.args],
      ...(launch.cwd === undefined ? {} : { cwd: launch.cwd }),
      ...(launch.env === undefined ? {} : { env: { ...launch.env } }),
    }, null, 2)}\n`;
  }
  return `${JSON.stringify({
    [profile.format === 'json-servers' ? 'servers' : 'mcpServers']: {
      [SERVER_NAME]: entryFor(profile.id, launch),
    },
  }, null, 2)}\n`;
};

export const generateWorkflowDesignerMcpRegistration = (
  input: GenerateWorkflowDesignerMcpRegistrationInput,
): WorkflowDesignerMcpRegistrationResult => {
  const metadataSafe = (
    typeof input.clientId === 'string'
    && typeof input.clientVersion === 'string'
    && !input.clientId.includes('\0')
    && !input.clientVersion.includes('\0')
    && !hasUnpairedSurrogate(input.clientId)
    && !hasUnpairedSurrogate(input.clientVersion)
    && Buffer.byteLength(input.clientId, 'utf8') <= 4_096
    && Buffer.byteLength(input.clientVersion, 'utf8') <= 4_096
  );
  const safeClientId = metadataSafe ? input.clientId : '<invalid-client-metadata>';
  const safeClientVersion = metadataSafe ? input.clientVersion : '<invalid-client-metadata>';
  const base = {
    clientId: safeClientId,
    clientVersion: safeClientVersion,
    serverName: SERVER_NAME,
    packageVersion,
    protocolVersion: PROTOCOL_VERSION,
    scope: input.scope,
    platform: input.platform,
  } as const;
  let launch: WorkflowDesignerMcpLaunchDescriptor;
  try {
    if (!metadataSafe) throw new TypeError('client metadata is invalid or over limit');
    launch = cloneLaunch(input.launch);
  } catch {
    return deepFreezeMcpValue({
      ...base,
      status: 'unsupported' as const,
      diagnostics: [invalidConfigDiagnostic('launch-or-client-metadata-invalid-or-over-limit')],
    });
  }
  const profile = own.call(profileById, safeClientId)
    ? profileById[safeClientId as WorkflowDesignerMcpClientId]
    : undefined;
  if (profile === undefined || profile.support === 'unsupported') {
    return deepFreezeMcpValue({ ...base, status: 'unsupported' as const, diagnostics: [unsupportedDiagnostic(safeClientId)] });
  }
  if (!isPackageOwnedLaunch(launch)) {
    return deepFreezeMcpValue({
      ...base,
      status: 'unsupported' as const,
      diagnostics: [invalidConfigDiagnostic('launch-not-package-entrypoint')],
    });
  }
  const admitted = profile.support === 'supported'
    ? profile.evidence.find(item => item.clientVersion === input.clientVersion && item.platform === input.platform)
    : undefined;
  const manualConfigText = renderClientConfigText(profile, launch);
  if (Buffer.byteLength(manualConfigText, 'utf8') > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes) {
    return deepFreezeMcpValue({
      ...base,
      status: 'unsupported' as const,
      diagnostics: [invalidConfigDiagnostic('generated-config-over-limit')],
    });
  }
  if (admitted !== undefined) {
    return deepFreezeMcpValue({
      ...base,
      status: 'supported' as const,
      format: profile.format,
      evidenceId: admitted.evidenceId,
      configText: manualConfigText,
      launch,
      diagnostics: [],
    });
  }
  // ⛔ NO `evidenceId`: a manual registration carries generated text and guidance, never an
  // admission. `installWorkflowDesignerMcpRegistration` rejects it as not installable.
  return deepFreezeMcpValue({
    ...base,
    status: 'manual' as const,
    format: profile.format,
    configText: manualConfigText,
    launch,
    diagnostics: profile.support === 'supported'
      ? [
        untestedDiagnostic(profile.id, input.clientVersion, input.platform, 'info'),
        manualGuidanceDiagnostic(profile.id, profile.configLocations),
      ]
      : [manualGuidanceDiagnostic(profile.id, profile.configLocations)],
  });
};

const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');

/**
 * ⛔ `ELECTRON_RUN_AS_NODE=1` IS PART OF THE DESCRIPTOR, NOT AN AMBIENT FACT.
 *
 * In a VS Code DESKTOP extension host `process.execPath` is the ELECTRON binary
 * (`…/vscode-linux-x64-<v>/code`, `…/Code.app/Contents/MacOS/Electron`, `Code.exe`), not a node
 * binary — VS Code's own `extensionHostProcess.js` proves it by assigning
 * `process.env.ELECTRON_RUN_AS_NODE = '1'` into the extension host's environment precisely so that
 * extensions which spawn `process.execPath` get Node rather than a second editor window. That
 * assignment is INHERITED by children this process spawns, which is why the Doctor's own
 * `DoctorChild` (`env: { ...process.env, ...launch.env }`) has always worked in-host and hid the
 * problem. It does NOT travel: the descriptor is written into a THIRD-PARTY client's config file
 * and spawned later, by that client, in that client's environment — often after VS Code has exited.
 * Measured on `code` 1.140.0 with no `ELECTRON_RUN_AS_NODE`: the stdio entrypoint never ran, a full
 * VS Code GUI started instead and answered nothing on stdout. With the variable set, the same
 * command answered a well-formed `initialize` result.
 *
 * ⚠️ `process.execPath` IS STILL THE COMMAND, deliberately. The alternatives are worse for a
 * descriptor a third party spawns: a bare `node` is a bet on the CLIENT's `PATH` (VS Code users
 * frequently have no node at all), and a node absolute path resolved at registration time is a bet
 * on a runtime this package does not own. `process.execPath` is the runtime the user demonstrably
 * already has, and on a remote / serve-web extension host it is a PLAIN node binary
 * (`…/serve-web/<commit>/node`, v24.x, `process.versions.electron === undefined`), where
 * `ELECTRON_RUN_AS_NODE` is simply ignored. One descriptor shape is therefore correct on both hosts.
 */
export const WORKFLOW_DESIGNER_MCP_LAUNCH_ENV: Readonly<Record<string, string>> = Object.freeze({
  ELECTRON_RUN_AS_NODE: '1',
});

/**
 * THE npm name this package is published under — the ONE spelling an `npx` descriptor may name.
 *
 * Restated as a literal rather than read from `../package.json`, for the same reason
 * `packageVersion.ts` and `protocolVersion.ts` exist: `clientRegistration.ts` must stay importable
 * without a top-level `await` and without a JSON read, and `protocolConformance.atdd.spec.ts`
 * asserts the manifest agrees with this constant.
 */
export const WORKFLOW_DESIGNER_MCP_PACKAGE_NAME = '@beehexa/workflow-designer-mcp' as const;

/**
 * The bin name npm auto-resolves for a bare `npx @beehexa/workflow-designer-mcp`.
 *
 * ⛔ IT MUST EQUAL THE PACKAGE NAME'S LAST PATH SEGMENT. npm picks a bin without being told only
 * when the package declares exactly one, or when one bin's name matches that segment. This package
 * declares three, so the segment match is the ONLY thing that makes the headline one-liner work —
 * measured against the published sibling `@beehexa/hexasync-template-ide-mcp@2610.4.7`, whose two
 * bins (`hexasync-template-ide`, `hexasync-template-ide-mcp-release-gate`) match neither its own
 * segment nor each other, and which therefore answers
 * `npm error could not determine executable to run`.
 * `npxBinResolution.spec.ts` asserts the equality against the real manifest.
 */
export const WORKFLOW_DESIGNER_MCP_BIN_NAME = 'workflow-designer-mcp' as const;

/** Launch routes for the extension, installed binaries, registry packages and explicit local archives. */
export type WorkflowDesignerMcpLaunchMode = 'extension-owned' | 'published-npx' | 'global-bin' | 'local-package';

export const WORKFLOW_DESIGNER_MCP_LAUNCH_MODES: readonly WorkflowDesignerMcpLaunchMode[] =
  Object.freeze(['extension-owned', 'published-npx', 'global-bin', 'local-package'] as const);

const isLocalArchivePath = (archive: string): boolean =>
  archive.endsWith('.tgz') && !archive.includes('\0') && isAbsolute(archive) && resolve(archive) === archive;

/** Local archives are explicit caller-selected code, passed as one argv element rather than a shell command. */
export const resolveWorkflowDesignerMcpLaunchDescriptor = (
  mode: WorkflowDesignerMcpLaunchMode = 'extension-owned',
  packageArchive?: string,
): WorkflowDesignerMcpLaunchDescriptor => {
  if (mode === 'local-package') {
    if (packageArchive === undefined || !isLocalArchivePath(packageArchive)) {
      throw new TypeError('local-package requires a canonical absolute .tgz archive path');
    }
    return deepFreezeMcpValue({
      command: 'npx',
      args: ['--yes', `--package=${packageArchive}`, WORKFLOW_DESIGNER_MCP_BIN_NAME],
    });
  }
  if (packageArchive !== undefined) throw new TypeError('package archive is only valid for local-package');
  if (mode === 'published-npx') {
    return deepFreezeMcpValue({
      command: 'npx',
      args: ['-y', WORKFLOW_DESIGNER_MCP_PACKAGE_NAME],
    });
  }
  if (mode === 'global-bin') {
    return deepFreezeMcpValue({ command: WORKFLOW_DESIGNER_MCP_BIN_NAME, args: [] });
  }
  return deepFreezeMcpValue({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/stdio.js', import.meta.url))],
    env: { ...WORKFLOW_DESIGNER_MCP_LAUNCH_ENV },
  });
};

/** Fixed package/bin routes; the explicit local archive route is checked separately. */
const recognisedLaunchShapes = (): readonly WorkflowDesignerMcpLaunchDescriptor[] => [
  resolveWorkflowDesignerMcpLaunchDescriptor('extension-owned'),
  resolveWorkflowDesignerMcpLaunchDescriptor('published-npx'),
  resolveWorkflowDesignerMcpLaunchDescriptor('global-bin'),
  deepFreezeMcpValue({
    command: 'npx',
    args: ['-y', `${WORKFLOW_DESIGNER_MCP_PACKAGE_NAME}@${packageVersion}`],
  }),
];

/** Compare all command, argument and environment fields; cwd is separately bounded by cloneLaunch. */
const matchesLaunchShape = (
  launch: WorkflowDesignerMcpLaunchDescriptor,
  expected: WorkflowDesignerMcpLaunchDescriptor,
): boolean => {
  if (launch.command !== expected.command) return false;
  if (launch.args.length !== expected.args.length) return false;
  const pathCompared = expected.command === process.execPath;
  const argsMatch = launch.args.every((value, index) => (
    pathCompared
      ? resolve(value) === resolve(expected.args[index]!)
      : value === expected.args[index]
  ));
  if (!argsMatch) return false;
  const expectedEnv = expected.env ?? {};
  const expectedKeys = Object.keys(expectedEnv);
  if (expectedKeys.length === 0) {
    // ⛔ Absent OR empty, never "some other environment".
    return launch.env === undefined || Object.keys(launch.env).length === 0;
  }
  const env = launch.env;
  if (env === undefined) return false;
  return Object.keys(env).length === expectedKeys.length
    && expectedKeys.every(key => env[key] === expectedEnv[key]);
};

const isLocalPackageLaunch = (launch: WorkflowDesignerMcpLaunchDescriptor): boolean => {
  if (launch.command !== 'npx' || launch.args.length !== 3
    || launch.args[0] !== '--yes' || launch.args[2] !== WORKFLOW_DESIGNER_MCP_BIN_NAME
    || (launch.env !== undefined && Object.keys(launch.env).length !== 0)) return false;
  const packageArgument = launch.args[1]!;
  return packageArgument.startsWith('--package=') && isLocalArchivePath(packageArgument.slice('--package='.length));
};

const isPackageOwnedLaunch = (
  launch: WorkflowDesignerMcpLaunchDescriptor | undefined,
): boolean => launch !== undefined
  && (isLocalPackageLaunch(launch)
    || recognisedLaunchShapes().some(expected => matchesLaunchShape(launch, expected)));

/**
 * The ONE-COMMAND installs, DERIVED from the `published-npx` descriptor rather than written beside it.
 *
 * ⛔ These strings are not documentation. They are built by splatting the same descriptor
 * `generateWorkflowDesignerMcpRegistration` renders into a config file, so the command a user types
 * and the bytes we claim it produces cannot disagree — the failure mode this replaces is a README
 * one-liner that drifts from the renderer and silently stops matching what the guard will admit.
 * `npxInstallCommands.spec.ts` asserts both the exact command strings AND that running each through
 * the generator yields byte-identical config text.
 *
 * Measured on this host: `claude` 2.1.289 (`claude mcp add <name> [-s scope] -- <command> [args...]`)
 * and `codex-cli` 0.160.0 (`codex mcp add <name> -- <command>...`, writing `~/.codex/config.toml`).
 */
export const WORKFLOW_DESIGNER_MCP_INSTALL_COMMANDS: Readonly<Record<'claudeCode' | 'codex' | 'npx', string>> =
  (() => {
    const npx = resolveWorkflowDesignerMcpLaunchDescriptor('published-npx');
    const invocation = [npx.command, ...npx.args].join(' ');
    return Object.freeze({
      // ⛔ `--scope user` so one install serves every project, which is what a stranger wants; the
      // default `local` scope writes a per-directory entry they would have to repeat.
      claudeCode: `claude mcp add ${SERVER_NAME} --scope user -- ${invocation}`,
      codex: `codex mcp add ${SERVER_NAME} -- ${invocation}`,
      npx: `npx ${WORKFLOW_DESIGNER_MCP_PACKAGE_NAME}`,
    });
  })();

/**
 * Which mode a recognised descriptor is in, or `undefined` if it is not recognised at all.
 *
 * The Doctor needs this: `executable-resolution` means a different measurement for an absolute
 * `execPath` than for a `PATH`-resolved `npx`, and a report that cannot name the mode cannot explain
 * either outcome. It is derived from the SAME allow-list the guard uses, so the two cannot drift.
 */
export const classifyWorkflowDesignerMcpLaunch = (
  launch: WorkflowDesignerMcpLaunchDescriptor | undefined,
): WorkflowDesignerMcpLaunchMode | undefined => {
  if (launch === undefined) return undefined;
  if (isLocalPackageLaunch(launch)) return 'local-package';
  for (const mode of WORKFLOW_DESIGNER_MCP_LAUNCH_MODES) {
    if (mode === 'local-package') continue;
    if (matchesLaunchShape(launch, resolveWorkflowDesignerMcpLaunchDescriptor(mode))) return mode;
  }
  if (matchesLaunchShape(launch, deepFreezeMcpValue({
    command: 'npx',
    args: ['-y', `${WORKFLOW_DESIGNER_MCP_PACKAGE_NAME}@${packageVersion}`],
  }))) return 'published-npx';
  return undefined;
};

const compatibleRegistration = (registration: WorkflowDesignerMcpRegistrationResult): boolean => {
  const profile = own.call(profileById, registration.clientId)
    ? profileById[registration.clientId as WorkflowDesignerMcpClientId]
    : undefined;
  return registration.status === 'supported'
    && registration.serverName === SERVER_NAME
    && profile?.support === 'supported'
    && profile.format === registration.format
    && profile.evidence.some(item => (
      item.clientVersion === registration.clientVersion
      && item.platform === registration.platform
      && item.evidenceId === registration.evidenceId
    ));
};

const skipWhitespace = (source: string, start: number): number => {
  let index = start;
  while (/\s/u.test(source[index] ?? '')) index += 1;
  return index;
};

const scanJsonString = (source: string, start: number): Readonly<{ value: string; end: number }> => {
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === '\\') index += 2;
    else if (source[index] === '"') {
      const raw = source.slice(start, index + 1);
      return { value: JSON.parse(raw) as string, end: index + 1 };
    } else index += 1;
  }
  throw new SyntaxError('unterminated JSON string');
};

const assertNoDuplicateJsonKeys = (source: string): void => {
  const skipPrimitive = (start: number): number => {
    let index = start;
    while (index < source.length && !/[\s,\]}]/u.test(source[index]!)) index += 1;
    return index;
  };
  const scanValue = (start: number): number => {
    let index = skipWhitespace(source, start);
    if (source[index] === '"') return scanJsonString(source, index).end;
    if (source[index] === '[') {
      index = skipWhitespace(source, index + 1);
      if (source[index] === ']') return index + 1;
      for (;;) {
        index = skipWhitespace(source, scanValue(index));
        if (source[index] === ']') return index + 1;
        if (source[index] !== ',') throw new SyntaxError('invalid JSON array');
        index = skipWhitespace(source, index + 1);
      }
    }
    if (source[index] === '{') {
      const keys = new Set<string>();
      index = skipWhitespace(source, index + 1);
      if (source[index] === '}') return index + 1;
      for (;;) {
        if (source[index] !== '"') throw new SyntaxError('invalid JSON object key');
        const token = scanJsonString(source, index);
        if (keys.has(token.value)) throw new SyntaxError('duplicate JSON object key');
        keys.add(token.value);
        index = skipWhitespace(source, token.end);
        if (source[index] !== ':') throw new SyntaxError('invalid JSON object');
        index = skipWhitespace(source, scanValue(index + 1));
        if (source[index] === '}') return index + 1;
        if (source[index] !== ',') throw new SyntaxError('invalid JSON object');
        index = skipWhitespace(source, index + 1);
      }
    }
    return skipPrimitive(index);
  };
  const end = skipWhitespace(source, scanValue(0));
  if (end !== source.length) throw new SyntaxError('trailing JSON content');
};

type DataRecord = Record<string, unknown>;
const validateDataTree = (value: unknown): void => {
  let items = 0;
  const visit = (candidate: unknown, depth: number): void => {
    if (depth > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigDepth) {
      throw new TypeError('configuration depth limit exceeded');
    }
    if (candidate === null || typeof candidate !== 'object') {
      if (typeof candidate === 'string' && candidate.includes('\0')) throw new TypeError('configuration contains NUL');
      return;
    }
    const descriptors = Object.getOwnPropertyDescriptors(candidate);
    for (const descriptor of Object.values(descriptors)) {
      items += 1;
      if (items > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigItems) {
        throw new TypeError('configuration item limit exceeded');
      }
      if (!('value' in descriptor)) throw new TypeError('configuration accessor is unsafe');
      visit(descriptor.value, depth + 1);
    }
  };
  visit(value, 0);
};

const parseJsonConfig = (text: string): DataRecord => {
  assertNoDuplicateJsonKeys(text);
  const parsed = JSON.parse(text) as unknown;
  validateDataTree(parsed);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('configuration root is not a table');
  return parsed as DataRecord;
};

const parseTomlConfig = (text: string): DataRecord => {
  const parsed = parseToml(text) as unknown;
  validateDataTree(parsed);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('configuration root is not a table');
  return parsed as DataRecord;
};

const parseConfig = (format: WorkflowDesignerMcpClientFormat, text: string): DataRecord => {
  if (Buffer.byteLength(text, 'utf8') > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes) {
    throw new TypeError('configuration byte limit exceeded');
  }
  if (text.includes('\0')) throw new TypeError('configuration contains NUL');
  return format === 'toml-mcp-servers' ? parseTomlConfig(text) : parseJsonConfig(text);
};

const registrationTableName = (format: WorkflowDesignerMcpClientFormat): 'servers' | 'mcpServers' | 'mcp_servers' =>
  format === 'json-servers' ? 'servers' : format === 'toml-mcp-servers' ? 'mcp_servers' : 'mcpServers';

const dataRecord = (value: unknown): DataRecord | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : undefined;

const cloneRecord = (source: DataRecord): DataRecord => {
  const target = Object.create(null) as DataRecord;
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(source))) {
    if (!('value' in descriptor)) throw new TypeError('configuration accessor is unsafe');
    Object.defineProperty(target, key, { value: descriptor.value, enumerable: true, writable: true, configurable: true });
  }
  return target;
};

const intendedEntry = (registration: WorkflowDesignerMcpRegistrationResult): Readonly<Record<string, unknown>> => {
  if (registration.launch === undefined || registration.format === undefined) throw new TypeError('registration has no launch descriptor');
  return entryFor(registration.clientId as WorkflowDesignerMcpClientId, registration.launch);
};

const mergeJsonConfig = (
  registration: WorkflowDesignerMcpRegistrationResult,
  existing: DataRecord,
): Readonly<{ text: string; decoded: DataRecord }> => {
  const tableName = registrationTableName(registration.format!);
  const currentTableValue = existing[tableName];
  if (currentTableValue !== undefined && dataRecord(currentTableValue) === undefined) throw new TypeError('registration table has a type collision');
  const currentTable = dataRecord(currentTableValue) ?? Object.create(null) as DataRecord;
  if (own.call(currentTable, SERVER_NAME) && dataRecord(currentTable[SERVER_NAME]) === undefined) {
    throw new TypeError('server entry has a type collision');
  }
  const merged = cloneRecord(existing);
  const mergedTable = cloneRecord(currentTable);
  mergedTable[SERVER_NAME] = intendedEntry(registration);
  merged[tableName] = mergedTable;
  const text = `${JSON.stringify(merged, null, 2)}\n`;
  return { text, decoded: parseJsonConfig(text) };
};

const mergeTomlConfig = (
  registration: WorkflowDesignerMcpRegistrationResult,
  existing: DataRecord,
): Readonly<{ text: string; decoded: DataRecord }> => {
  const tableValue = existing.mcp_servers;
  if (tableValue !== undefined && dataRecord(tableValue) === undefined) throw new TypeError('registration table has a type collision');
  const table = dataRecord(tableValue) ?? Object.create(null) as DataRecord;
  if (own.call(table, SERVER_NAME) && dataRecord(table[SERVER_NAME]) === undefined) {
    throw new TypeError('server entry has a type collision');
  }
  const merged = cloneRecord(existing);
  const mergedTable = cloneRecord(table);
  mergedTable[SERVER_NAME] = intendedEntry(registration);
  merged.mcp_servers = mergedTable;
  const text = stringifyToml(merged, {
    maxDepth: WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigDepth,
  });
  return { text, decoded: parseTomlConfig(text) };
};

const withoutIntendedEntry = (decoded: DataRecord, format: WorkflowDesignerMcpClientFormat): DataRecord => {
  const result = cloneRecord(decoded);
  const tableName = registrationTableName(format);
  const table = dataRecord(result[tableName]);
  if (table !== undefined) {
    const copied = cloneRecord(table);
    delete copied[SERVER_NAME];
    if (Object.keys(copied).length === 0) delete result[tableName];
    else result[tableName] = copied;
  }
  return result;
};

const assertExactInstalledEntry = (
  decoded: DataRecord,
  registration: WorkflowDesignerMcpRegistrationResult,
): void => {
  const table = dataRecord(decoded[registrationTableName(registration.format!)]);
  const installed = table?.[SERVER_NAME];
  if (installed === undefined) throw new TypeError('staged registration does not contain the intended entry');
  const normalizedInstalled = JSON.parse(JSON.stringify(installed)) as unknown;
  const normalizedIntended = JSON.parse(JSON.stringify(intendedEntry(registration))) as unknown;
  if (!isDeepStrictEqual(normalizedInstalled, normalizedIntended)) {
    throw new TypeError('staged registration does not contain the exact intended entry');
  }
};

interface ExistingConfig {
  readonly text: string;
  readonly bytes: Buffer;
  readonly mode?: number;
}

const assertNoSymlinkComponents = async (targetPath: string): Promise<void> => {
  const root = parsePath(targetPath).root;
  const relativeParts = targetPath.slice(root.length).split(/[\\/]/u).filter(Boolean);
  let current = root;
  for (const part of relativeParts) {
    current = join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new TypeError('target path contains a symlink');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
  }
};

const acquireLock = async (lockPath: string): Promise<FileHandle> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      return await open(lockPath, 'wx', 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const wait = deferred<void>();
      setTimeout(wait.resolve, 10);
      await wait.promise;
    }
  }
  throw Object.assign(new Error('configuration lock remained busy'), { code: 'ESTALE' });
};

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
const readExisting = async (targetPath: string): Promise<ExistingConfig> => {
  try {
    const targetStat = await lstat(targetPath);
    if (targetStat.isSymbolicLink() || !targetStat.isFile()) throw new TypeError('target must be a regular file');
    if (targetStat.size > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes) {
      throw new TypeError('configuration byte limit exceeded');
    }
    const bytes = await readFile(targetPath);
    return {
      text: utf8Decoder.decode(bytes),
      bytes,
      mode: targetStat.mode & 0o777,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { text: '', bytes: Buffer.alloc(0) };
    }
    throw error;
  }
};

const rejectedInstall = (
  input: InstallWorkflowDesignerMcpRegistrationInput,
  diagnosticValue: WorkflowDesignerMcpDiagnostic,
): WorkflowDesignerMcpRegistrationInstallResult => deepFreezeMcpValue({
  status: 'rejected' as const,
  targetPath: input.targetPath,
  clientId: input.registration.clientId,
  clientVersion: input.registration.clientVersion,
  ...(input.registration.evidenceId === undefined ? {} : { evidenceId: input.registration.evidenceId }),
  diagnostics: [diagnosticValue],
});

export const installWorkflowDesignerMcpRegistration = async (
  input: InstallWorkflowDesignerMcpRegistrationInput,
): Promise<WorkflowDesignerMcpRegistrationInstallResult> => {
  if (
    input.registration.status !== 'supported'
    || !compatibleRegistration(input.registration)
    || input.registration.packageVersion !== packageVersion
    || input.registration.protocolVersion !== PROTOCOL_VERSION
    || !isPackageOwnedLaunch(input.registration.launch)
    || input.registration.format === undefined
    || input.registration.format === 'stdio-descriptor'
    || input.registration.configText === undefined
    || input.registration.launch === undefined
  ) return rejectedInstall(input, invalidConfigDiagnostic('registration-not-installable'));
  if (!isAbsolute(input.targetPath) || input.targetPath.includes('\0')) {
    return rejectedInstall(input, invalidConfigDiagnostic('target-not-absolute'));
  }
  if (input.expectedTargetSha256 !== 'absent' && !/^[a-f0-9]{64}$/u.test(input.expectedTargetSha256)) {
    return rejectedInstall(input, invalidConfigDiagnostic('expected-hash-invalid'));
  }

  const parent = dirname(input.targetPath);
  const lockPath = join(parent, `.${parsePath(input.targetPath).base}.bwd-config.lock`);
  let lockHandle: FileHandle | undefined;
  let directoryHandle: FileHandle | undefined;
  let stagedPath: string | undefined;
  let committedResult: WorkflowDesignerMcpRegistrationInstallResult | undefined;
  try {
    await assertNoSymlinkComponents(input.targetPath);
    const canonicalParent = await realpath(parent);
    if (canonicalParent !== parent) throw new TypeError('target parent must be canonical and symlink-free');
    lockHandle = await acquireLock(lockPath);
    const before = await readExisting(input.targetPath);
    const previousHash = before.mode === undefined ? undefined : sha256(before.bytes);
    if (
      (input.expectedTargetSha256 === 'absent' && before.mode !== undefined)
      || (input.expectedTargetSha256 !== 'absent' && previousHash !== input.expectedTargetSha256)
    ) return rejectedInstall(input, staleConfigDiagnostic());

    const emptyText = input.registration.format === 'toml-mcp-servers' ? '' : '{}';
    const existingText = before.mode === undefined ? emptyText : before.text;
    let existingDecoded: DataRecord;
    try {
      existingDecoded = parseConfig(input.registration.format, existingText);
    } catch {
      return rejectedInstall(input, invalidConfigDiagnostic('malformed-or-unsafe-config'));
    }
    const merged = input.registration.format === 'toml-mcp-servers'
      ? mergeTomlConfig(input.registration, existingDecoded)
      : mergeJsonConfig(input.registration, existingDecoded);
    if (Buffer.byteLength(merged.text, 'utf8') > WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes) {
      return rejectedInstall(input, invalidConfigDiagnostic('result-byte-limit'));
    }

    stagedPath = join(parent, `.${parsePath(input.targetPath).base}.${randomUUID()}.tmp`);
    const staged = await open(stagedPath, 'wx', before.mode ?? 0o600);
    try {
      await staged.writeFile(merged.text, 'utf8');
      await staged.sync();
      if (before.mode !== undefined) await staged.chmod(before.mode);
    } finally {
      await staged.close();
    }

    const stagedText = await readFile(stagedPath, 'utf8');
    const stagedDecoded = parseConfig(input.registration.format, stagedText);
    assertExactInstalledEntry(stagedDecoded, input.registration);
    if (!isDeepStrictEqual(
      withoutIntendedEntry(existingDecoded, input.registration.format),
      withoutIntendedEntry(stagedDecoded, input.registration.format),
    )) throw new TypeError('staged configuration changed unrelated decoded values');

    const immediatelyBeforeCommit = await readExisting(input.targetPath);
    const commitHash = immediatelyBeforeCommit.mode === undefined
      ? undefined
      : sha256(immediatelyBeforeCommit.bytes);
    if (
      (input.expectedTargetSha256 === 'absent' && immediatelyBeforeCommit.mode !== undefined)
      || (input.expectedTargetSha256 !== 'absent' && commitHash !== input.expectedTargetSha256)
    ) return rejectedInstall(input, staleConfigDiagnostic());

    directoryHandle = await open(parent, 'r');
    const installedResult = deepFreezeMcpValue({
      status: 'installed' as const,
      action: before.mode === undefined ? 'created' as const : 'updated' as const,
      targetPath: input.targetPath,
      clientId: input.registration.clientId,
      clientVersion: input.registration.clientVersion,
      evidenceId: input.registration.evidenceId,
      ...(previousHash === undefined ? {} : { previousSha256: previousHash }),
      nextSha256: sha256(merged.text),
      diagnostics: [],
    });
    await rename(stagedPath, input.targetPath);
    stagedPath = undefined;
    committedResult = installedResult;
    await directoryHandle.sync().catch(() => undefined);
    return installedResult;
  } catch (error) {
    if (committedResult !== undefined) return committedResult;
    if (error instanceof TypeError) return rejectedInstall(input, invalidConfigDiagnostic('unsafe-target-or-collision'));
    if ((error as NodeJS.ErrnoException).code === 'ESTALE') return rejectedInstall(input, staleConfigDiagnostic());
    return rejectedInstall(input, writeFailedDiagnostic());
  } finally {
    if (stagedPath !== undefined) await rm(stagedPath, { force: true }).catch(() => undefined);
    if (directoryHandle !== undefined) await directoryHandle.close().catch(() => undefined);
    if (lockHandle !== undefined) {
      await lockHandle.close().catch(() => undefined);
      await rm(lockPath, { force: true }).catch(() => undefined);
    }
  }
};

const check = (
  id: string,
  statusValue: WorkflowDesignerMcpDoctorCheck['status'],
  diagnostics: readonly WorkflowDesignerMcpDiagnostic[] = [],
  observed?: Readonly<Record<string, unknown>>,
): WorkflowDesignerMcpDoctorCheck => deepFreezeMcpValue({
  id,
  status: statusValue,
  diagnostics: [...diagnostics],
  ...(observed === undefined ? {} : { observed: { ...observed } }),
});

const doctorDiagnostic = (code: string, message: string): WorkflowDesignerMcpDiagnostic => diagnostic(code, message);

const reportStatus = (checks: readonly WorkflowDesignerMcpDoctorCheck[]): WorkflowDesignerMcpDoctorReport['status'] =>
  checks.some(item => item.status === 'fail')
    ? 'unhealthy'
    : checks.some(item => item.status === 'could-not-measure') ? 'could-not-measure' : 'healthy';


const safeRegistrationFromConfig = async (
  registration: WorkflowDesignerMcpRegistrationResult,
  targetPath: string,
): Promise<WorkflowDesignerMcpLaunchDescriptor | undefined> => {
  if (registration.format === undefined || registration.launch === undefined) return undefined;
  if (!isAbsolute(targetPath) || targetPath.includes('\0')) return undefined;
  await assertNoSymlinkComponents(targetPath);
  const { text } = await readExisting(targetPath);
  const decoded = parseConfig(registration.format, text);
  const table = dataRecord(decoded[registrationTableName(registration.format)]);
  const entry = dataRecord(table?.[SERVER_NAME]);
  if (entry === undefined) return undefined;
  const normalizedEntry = JSON.parse(JSON.stringify(entry)) as unknown;
  const normalizedIntended = JSON.parse(JSON.stringify(intendedEntry(registration))) as unknown;
  if (!isDeepStrictEqual(normalizedEntry, normalizedIntended)) return undefined;
  return cloneLaunch(registration.launch);
};

const resolveExecutable = async (command: string): Promise<string | undefined> => {
  const candidates = isAbsolute(command)
    ? [command]
    : (process.env.PATH ?? '').split(delimiter).filter(Boolean).map(part => join(part, command));
  for (const candidate of candidates) {
    try {
      await access(candidate, fsConstants.X_OK);
      if ((await stat(candidate)).isFile()) return candidate;
    } catch { /* continue */ }
  }
  return undefined;
};

/**
 * The ceiling on unparsed child stdout Doctor will hold, in UTF-16 code units.
 *
 * Deliberately the same figure as the transport's own `closeTransportAboveBytes` (10 MiB,
 * `workflowDesignerMcpContract.limits`) — one number for "a single protocol line cannot be this
 * large" on both sides of the pipe. It is restated rather than imported because `index.ts` imports
 * this module and the cycle would be worse than the duplication;
 * `clientRegistrationDoctor.atdd.spec.ts` asserts the two agree.
 */
export const WORKFLOW_DESIGNER_MCP_DOCTOR_MAX_BUFFER_CHARS = 10_485_760;

type RpcResponse = Readonly<{ id?: number; result?: Record<string, unknown>; error?: unknown }>;
class DoctorChild {
  private readonly child;
  private readonly childError = deferred<void>();
  private spawnError: Error | undefined;
  private buffer = '';
  private nextId = 1;
  private readonly pending = new Map<number, (response: RpcResponse) => void>();
  readonly serverVersion = { value: undefined as string | undefined };

  constructor(launch: WorkflowDesignerMcpLaunchDescriptor, workspacePath: string) {
    this.child = spawn(launch.command, [...launch.args], {
      cwd: launch.cwd ?? workspacePath,
      env: { ...process.env, ...launch.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child.once('error', error => {
      this.spawnError = error;
      this.childError.resolve();
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.accept(String(chunk)));
    this.child.stderr.resume();
  }

  async request(method: string, params: Record<string, unknown>): Promise<RpcResponse> {
    if (this.spawnError !== undefined) throw this.spawnError;
    const id = this.nextId++;
    const response = deferred<RpcResponse>();
    this.pending.set(id, response.resolve);
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    const timeout = deferred<never>();
    const timer = setTimeout(
      () => timeout.reject(new Error('MCP Doctor request timed out')),
      5_000,
    );
    const spawnFailure = this.childError.promise.then(() => {
      throw this.spawnError ?? new Error('MCP Doctor child failed to spawn');
    });
    try {
      return await Promise.race([response.promise, timeout.promise, spawnFailure]);
    } finally {
      clearTimeout(timer);
      this.pending.delete(id);
    }
  }

  notify(method: string, params: Record<string, unknown> = {}): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async initialize(clientId: string, clientVersion: string): Promise<boolean> {
    const response = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: clientId, version: clientVersion },
    });
    const serverInfo = response.result?.serverInfo;
    if (
      serverInfo !== null
      && typeof serverInfo === 'object'
      && 'version' in serverInfo
      && typeof serverInfo.version === 'string'
    ) {
      this.serverVersion.value = serverInfo.version;
    }
    if (response.error !== undefined || response.result?.protocolVersion !== PROTOCOL_VERSION) return false;
    this.notify('notifications/initialized');
    return true;
  }

  async close(): Promise<boolean> {
    this.child.stdin.end();
    if (this.child.exitCode !== null) return this.child.exitCode === 0;
    const [code] = await once(this.child, 'exit', { signal: AbortSignal.timeout(5_000) });
    return code === 0;
  }

  kill(): void { if (this.child.exitCode === null) this.child.kill('SIGKILL'); }

  private accept(chunk: string): void {
    /**
     * ⛔ BOUNDED, like every other byte path in this package.
     *
     * The child is another process's stdout: a server that never emits a newline — wedged, or
     * streaming something that is not protocol — grew this string without any ceiling, and Doctor
     * is run against a configuration the user has not yet trusted. `maximumLineBytes` bounds the
     * server's own input and `maxClientConfigBytes` bounds the config it reads; this is the same
     * limit on the same kind of risk. Over the ceiling the buffer is DROPPED rather than trimmed:
     * a partial line cannot be parsed, every pending request then fails on its own 5s timeout, and
     * the checks say `could-not-measure` — which is the honest answer about a server whose output
     * could not be read.
     */
    if (this.buffer.length + chunk.length > WORKFLOW_DESIGNER_MCP_DOCTOR_MAX_BUFFER_CHARS) {
      this.buffer = '';
      return;
    }
    this.buffer += chunk;
    for (;;) {
      const newline = this.buffer.indexOf('\n');
      if (newline < 0) return;
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      try {
        const value = JSON.parse(line) as RpcResponse;
        if (typeof value.id === 'number') {
          this.pending.get(value.id)?.(value);
          this.pending.delete(value.id);
        }
      } catch { /* non-protocol output makes the request time out */ }
    }
  }
}

const parseOneTextEnvelope = (
  response: RpcResponse,
  kind: string,
): DataRecord | undefined => {
  if (response.error !== undefined) return undefined;
  const result = dataRecord(response.result);
  if (result?.isError !== false || !Array.isArray(result.content) || result.content.length !== 1) return undefined;
  const part = dataRecord(result.content[0]);
  if (part?.type !== 'text' || typeof part.text !== 'string') return undefined;
  try {
    const envelope = dataRecord(JSON.parse(part.text) as unknown);
    return envelope?.schemaVersion === 1 && envelope.ok === true && envelope.kind === kind
      ? envelope
      : undefined;
  } catch {
    return undefined;
  }
};


/**
 * ⛔ WHAT THE FIVE CONTENT CHECKS MEASURE, derived from the published contract — never restated.
 *
 * `docs-resources`, `prompt-recipes` and `example-catalog` compare what the live child ADVERTISES
 * against this package's own declarations and the docs package's own example ids, so a server that
 * drops a resource, a prompt or an example fails Doctor instead of silently answering less.
 */
const DOCTOR_REQUIRED_RESOURCE_URIS = Object.freeze([
  'bwd://catalog/diagnostics',
  'bwd://catalog/documentation',
  'bwd://examples/profiles',
  'bwd://guidelines',
  'bwd://schema/designer-profile',
  'bwd://status/version',
]);
const DOCTOR_READ_RESOURCE_URIS = Object.freeze([
  'bwd://catalog/documentation',
  'bwd://guidelines',
]);
const DOCTOR_REQUIRED_PROMPT_NAMES = Object.freeze(
  workflowDesignerMcpPromptContracts.map(prompt => prompt.name),
);
const DOCTOR_REQUIRED_EXAMPLE_IDS = Object.freeze([...CANONICAL_PROFILE_EXAMPLE_IDS]);
const DOCTOR_EXAMPLE_FIELDS = Object.freeze([
  'source',
  'canonicalYaml',
  'schemaPaths',
  'relatedDiagnosticCodes',
  'relatedTopicIds',
]);
/**
 * The two-step workflow the `trace-baseline` check compiles — the smallest shape that produces one
 * real route, so the check measures the compiler seam rather than an empty scene.
 */
const DOCTOR_TRACE_WORKFLOW = Object.freeze({
  id: 'bwd-doctor-trace',
  name: 'Workflow Designer Doctor trace baseline',
  steps: Object.freeze([
    Object.freeze({ id: 'source', type: 'TASK', rootStep: true, next: 'target' }),
    Object.freeze({ id: 'target', type: 'TASK' }),
  ]),
});

type DoctorContentOutcome = Readonly<{
  pass: boolean;
  observed: Readonly<Record<string, unknown>>;
}>;
const contentOutcome = (
  pass: boolean,
  observed: Readonly<Record<string, unknown>> = {},
): DoctorContentOutcome => ({ pass, observed });
const unmeasuredContent = (): DoctorContentOutcome => contentOutcome(false, { measured: false });

const doctorExampleFor = (id: string) =>
  canonicalProfileExamples.find(candidate => candidate.id === id);

const resourceTexts = (response: RpcResponse): readonly string[] => {
  const result = dataRecord(response.result);
  if (response.error !== undefined || !Array.isArray(result?.contents)) return [];
  return result.contents.flatMap(part => {
    const record = dataRecord(part);
    return typeof record?.text === 'string' ? [record.text] : [];
  });
};

/**
 * All five content probes, on the SAME already-initialized child, in one pass.
 *
 * ⛔ ONE SPAWN. Doctor's cost and its `clean-shutdown` semantics both depend on there being exactly
 * one child process; six would make the report six times as expensive and would make "the server
 * exited cleanly after stdin closed" a claim about a different process than the one that answered.
 */
const probeDoctorContent = async (child: DoctorChild): Promise<Readonly<{
  docsResources: DoctorContentOutcome;
  promptRecipes: DoctorContentOutcome;
  exampleCatalog: DoctorContentOutcome;
  profileValidation: DoctorContentOutcome;
  traceBaseline: DoctorContentOutcome;
}>> => {
  // --- docs-resources -------------------------------------------------------------------------
  const listed = dataRecord((await child.request('resources/list', {})).result);
  const advertised = Array.isArray(listed?.resources)
    ? listed.resources.flatMap(item => {
      const record = dataRecord(item);
      return typeof record?.uri === 'string' ? [record.uri] : [];
    })
    : [];
  const missingResources = DOCTOR_REQUIRED_RESOURCE_URIS.filter(uri => !advertised.includes(uri));
  const unreadable: string[] = [];
  for (const uri of DOCTOR_READ_RESOURCE_URIS) {
    const texts = resourceTexts(await child.request('resources/read', { uri }));
    if (texts.length !== 1 || texts[0]!.length === 0) unreadable.push(uri);
  }
  const docsResources = contentOutcome(
    missingResources.length === 0 && unreadable.length === 0,
    { advertised: advertised.length, missing: missingResources, unreadable },
  );

  // --- prompt-recipes -------------------------------------------------------------------------
  const promptList = dataRecord((await child.request('prompts/list', {})).result);
  const promptNames = Array.isArray(promptList?.prompts)
    ? promptList.prompts.flatMap(item => {
      const record = dataRecord(item);
      return typeof record?.name === 'string' ? [record.name] : [];
    })
    : [];
  const missingPrompts = DOCTOR_REQUIRED_PROMPT_NAMES.filter(name => !promptNames.includes(name));
  const unusablePrompts: string[] = [];
  for (const name of DOCTOR_REQUIRED_PROMPT_NAMES) {
    if (missingPrompts.includes(name)) continue;
    const response = await child.request('prompts/get', { name, arguments: {} });
    const result = dataRecord(response.result);
    const messages = Array.isArray(result?.messages) ? result.messages : [];
    const first = dataRecord(messages[0]);
    const content = dataRecord(first?.content);
    if (
      response.error !== undefined
      || messages.length !== 1
      || first?.role !== 'user'
      || content?.type !== 'text'
      || typeof content.text !== 'string'
      || content.text.length === 0
    ) unusablePrompts.push(name);
  }
  const promptRecipes = contentOutcome(
    missingPrompts.length === 0 && unusablePrompts.length === 0,
    { advertised: promptNames.length, missing: missingPrompts, unusable: unusablePrompts },
  );

  // --- example-catalog ------------------------------------------------------------------------
  const exampleTexts = resourceTexts(
    await child.request('resources/read', { uri: 'bwd://examples/profiles' }),
  );
  let publishedExamples: readonly DataRecord[] = [];
  if (exampleTexts.length === 1) {
    try {
      const payload = dataRecord(JSON.parse(exampleTexts[0]!) as unknown);
      publishedExamples = Array.isArray(payload?.examples)
        ? payload.examples.flatMap(item => {
          const record = dataRecord(item);
          return record === undefined ? [] : [record];
        })
        : [];
    } catch { /* an unparseable catalog is a failure, reported below */ }
  }
  const publishedIds = publishedExamples.flatMap(example =>
    typeof example.id === 'string' ? [example.id] : []);
  const missingExamples = DOCTOR_REQUIRED_EXAMPLE_IDS.filter(id => !publishedIds.includes(id));
  const incompleteExamples = publishedExamples.flatMap(example => (
    DOCTOR_EXAMPLE_FIELDS.every(field => example[field] !== undefined)
      ? []
      : [typeof example.id === 'string' ? example.id : '<unnamed>']
  ));
  const exampleCatalog = contentOutcome(
    missingExamples.length === 0 && incompleteExamples.length === 0 && publishedIds.length > 0,
    { published: publishedIds.length, missing: missingExamples, incomplete: incompleteExamples },
  );

  // --- profile-validation ---------------------------------------------------------------------
  const starter = doctorExampleFor('starter-profile');
  let profileValidation = unmeasuredContent();
  if (starter !== undefined) {
    const envelope = parseOneTextEnvelope(
      await child.request('tools/call', {
        name: 'bwd_validate_profile',
        arguments: { profileYaml: starter.canonicalYaml },
      }),
      'profile-validation',
    );
    const data = dataRecord(envelope?.data);
    const diagnostics = Array.isArray(data?.diagnostics) ? data.diagnostics : undefined;
    profileValidation = contentOutcome(
      envelope !== undefined && diagnostics?.length === 0,
      { exampleId: starter.id, diagnostics: diagnostics?.length ?? null },
    );
  }

  // --- trace-baseline -------------------------------------------------------------------------
  const connectivity = doctorExampleFor('connectivity');
  let traceBaseline = unmeasuredContent();
  if (connectivity !== undefined) {
    const envelope = parseOneTextEnvelope(
      await child.request('tools/call', {
        name: 'bwd_trace_connectivity',
        arguments: {
          profileYaml: connectivity.canonicalYaml,
          workflow: DOCTOR_TRACE_WORKFLOW,
          connection: {
            workflowPath: [DOCTOR_TRACE_WORKFLOW.id],
            sourceStepIdentity: 'source',
            targetStepIdentity: 'target',
          },
        },
      }),
      'connectivity-trace',
    );
    const data = dataRecord(envelope?.data);
    const connections = Array.isArray(data?.connections) ? data.connections : undefined;
    traceBaseline = contentOutcome(
      envelope !== undefined && (connections?.length ?? 0) > 0,
      { exampleId: connectivity.id, connections: connections?.length ?? null },
    );
  }

  return { docsResources, promptRecipes, exampleCatalog, profileValidation, traceBaseline };
};

export const runWorkflowDesignerMcpDoctor = async (
  input: RunWorkflowDesignerMcpDoctorInput,
): Promise<WorkflowDesignerMcpDoctorReport> => {
  const checks: WorkflowDesignerMcpDoctorCheck[] = [];
  const compatible = compatibleRegistration(input.registration);
  const trusted = compatible
    && input.registration.packageVersion === packageVersion
    && input.registration.protocolVersion === PROTOCOL_VERSION
    && input.registration.format !== undefined
    && input.registration.format !== 'stdio-descriptor'
    && input.registration.configText !== undefined
    && isPackageOwnedLaunch(input.registration.launch);
  checks.push(check(
    'client-compatibility',
    compatible ? 'pass' : 'fail',
    compatible ? [] : [untestedDiagnostic(input.registration.clientId, input.registration.clientVersion, input.registration.platform)],
  ));
  if (!trusted) {
    checks.push(
      check('config-registration', 'fail', [invalidConfigDiagnostic('registration-not-trusted')]),
      check('executable-resolution', 'could-not-measure'),
      check('version-cohort', 'could-not-measure'),
      check('protocol-negotiation', 'could-not-measure'),
      // ⛔ The five content checks are listed HERE TOO. The report's contract is 13 ids in a fixed
      // order on EVERY path; omitting them on the unhealthy path would make the invariant true only
      // when the server is reachable, which is the one case it does not need to be asserted in.
      check('docs-resources', 'could-not-measure'),
      check('prompt-recipes', 'could-not-measure'),
      check('example-catalog', 'could-not-measure'),
      check('profile-validation', 'could-not-measure'),
      check('trace-baseline', 'could-not-measure'),
      check('workspace-access', 'could-not-measure'),
      check('baseline-tool-call', 'could-not-measure'),
      check('clean-shutdown', 'could-not-measure'),
    );
    return deepFreezeMcpValue({
      status: reportStatus(checks),
      clientId: input.registration.clientId,
      clientVersion: input.registration.clientVersion,
      checks,
      diagnostics: checks.flatMap(item => item.diagnostics),
    });
  }

  let launch: WorkflowDesignerMcpLaunchDescriptor | undefined;
  try {
    launch = await safeRegistrationFromConfig(input.registration, input.targetPath);
    checks.push(check('config-registration', launch === undefined ? 'fail' : 'pass', launch === undefined ? [invalidConfigDiagnostic('intended-entry-missing')] : []));
  } catch {
    checks.push(check('config-registration', 'fail', [invalidConfigDiagnostic('target-unreadable-or-mismatched')]));
  }

  /**
   * ⛔ MODE-AWARE, because "the executable resolved" is a different measurement per mode and a
   * report that cannot name the mode cannot explain either outcome. `extension-owned` names an
   * ABSOLUTE path, so resolution is an `access(X_OK)` on that one file; `published-npx` and
   * `global-bin` name a BARE command, so resolution is a `PATH` walk — which is exactly what
   * `resolveExecutable` already does for a non-absolute command, so the measurement itself needed no
   * change. What was missing was the mode in `observed`: an `npx` that is absent from the client's
   * `PATH` and a staged `dist/stdio.js` that was never built fail identically without it.
   */
  const launchMode = classifyWorkflowDesignerMcpLaunch(launch);
  const executable = launch === undefined ? undefined : await resolveExecutable(launch.command);
  checks.push(check(
    'executable-resolution',
    launch === undefined ? 'could-not-measure' : executable === undefined ? 'fail' : 'pass',
    launch !== undefined && executable === undefined ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND', 'The configured MCP executable could not be resolved.')] : [],
    executable === undefined
      ? (launchMode === undefined ? undefined : { launchMode })
      : { resolved: true, ...(launchMode === undefined ? {} : { launchMode }) },
  ));

  const effectiveCwd = launch?.cwd ?? input.workspacePath;
  let workspaceAccessible = false;
  if (launch !== undefined) {
    try {
      await access(effectiveCwd, fsConstants.R_OK | fsConstants.X_OK);
      workspaceAccessible = (await stat(effectiveCwd)).isDirectory();
    } catch {
      workspaceAccessible = false;
    }
  }

  let child: DoctorChild | undefined;
  let probeAvailable = false;
  let initialized = false;
  let versionPass = false;
  let doctorPass = false;
  let baselinePass = false;
  let clean = false;
  /**
   * ⛔ "Did not exit cleanly after stdin closed" is a claim about a shutdown that was ATTEMPTED.
   *
   * `clean` starts false, and the catch below kills the child — so any throw after the spawn
   * succeeded (a timed-out request, a malformed envelope) left `probeAvailable === true` and
   * `clean === false`, and the report asserted an unclean shutdown about a child that was SIGKILLed
   * before `stdin.end()` was ever reached. That is a false `fail` on a check the user is being
   * asked to act on. This flag separates "we closed stdin and the exit was not 0" from "we never
   * got as far as closing stdin", and only the first can be a `fail`.
   */
  let shutdownAttempted = false;
  let content: Awaited<ReturnType<typeof probeDoctorContent>> | undefined;
  if (executable !== undefined && launch !== undefined && workspaceAccessible) {
    try {
      child = new DoctorChild(launch, input.workspacePath);
      initialized = await child.initialize(input.registration.clientId, input.registration.clientVersion);
      probeAvailable = true;
      versionPass = child.serverVersion.value === input.registration.packageVersion;
      if (initialized) {
        const doctor = parseOneTextEnvelope(
          await child.request('tools/call', { name: 'bwd_doctor', arguments: {} }),
          'client-doctor',
        );
        const baseline = parseOneTextEnvelope(
          await child.request('tools/call', { name: 'bwd_version_status', arguments: {} }),
          'version-status',
        );
        const doctorData = dataRecord(doctor?.data);
        const baselineData = dataRecord(baseline?.data);
        const baselineServer = dataRecord(baselineData?.server);
        // An in-session report cannot measure its own config, trace or shutdown. Those unknowns
        // do not invalidate a successful baseline, but any measured failure still does.
        const doctorChecks = doctorData?.checks;
        doctorPass = (doctorData?.status === 'healthy' || doctorData?.status === 'could-not-measure')
          && Array.isArray(doctorChecks)
          && doctorChecks.length === DOCTOR_CHECK_IDS.length
          && doctorChecks.every((item, index) => {
            const measured = dataRecord(item);
            if (measured?.id !== DOCTOR_CHECK_IDS[index]) return false;
            return measured.status === 'pass'
              || (measured.status === 'could-not-measure'
                && (measured.id === 'config-registration'
                  || measured.id === 'trace-baseline'
                  || measured.id === 'clean-shutdown'));
          });
        baselinePass = baselineServer?.packageVersion === input.registration.packageVersion;
        // Same child, same session — five more interrogations, no second spawn.
        content = await probeDoctorContent(child);
      }
      shutdownAttempted = true;
      clean = await child.close();
    } catch {
      child?.kill();
    }
  }

  checks.push(check(
    'version-cohort',
    !probeAvailable ? 'could-not-measure' : versionPass ? 'pass' : 'fail',
    probeAvailable && !versionPass ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_VERSION_MISMATCH', 'The configured server package version does not match the registration.')] : [],
  ));
  checks.push(check(
    'protocol-negotiation',
    !probeAvailable ? 'could-not-measure' : initialized ? 'pass' : 'fail',
    probeAvailable && !initialized ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED', 'The configured server did not negotiate the required MCP protocol.')] : [],
  ));
  /**
   * The five content checks, inserted between `protocol-negotiation` and `workspace-access` so the
   * live-probe ordering reads "connect → negotiate → interrogate content → check environment →
   * baseline call → shut down".
   */
  const contentCheck = (
    id: string,
    outcome: DoctorContentOutcome | undefined,
    code: string,
    message: string,
  ): void => {
    checks.push(check(
      id,
      !probeAvailable || !initialized || outcome === undefined ? 'could-not-measure' : outcome.pass ? 'pass' : 'fail',
      outcome !== undefined && !outcome.pass ? [doctorDiagnostic(code, message)] : [],
      outcome?.observed,
    ));
  };
  contentCheck(
    'docs-resources',
    content?.docsResources,
    'DESIGNER_MCP_DOCTOR_DOCS_RESOURCES_INCOMPLETE',
    'The configured server does not advertise or serve every canonical documentation resource.',
  );
  contentCheck(
    'prompt-recipes',
    content?.promptRecipes,
    'DESIGNER_MCP_DOCTOR_PROMPT_RECIPES_INCOMPLETE',
    'The configured server does not advertise or answer every canonical prompt recipe.',
  );
  contentCheck(
    'example-catalog',
    content?.exampleCatalog,
    'DESIGNER_MCP_DOCTOR_EXAMPLE_CATALOG_INCOMPLETE',
    'The configured server does not publish every canonical profile example with its full metadata.',
  );
  contentCheck(
    'profile-validation',
    content?.profileValidation,
    'DESIGNER_MCP_DOCTOR_PROFILE_VALIDATION_FAILED',
    'The configured server did not validate the canonical starter profile cleanly.',
  );
  contentCheck(
    'trace-baseline',
    content?.traceBaseline,
    'DESIGNER_MCP_DOCTOR_TRACE_BASELINE_FAILED',
    'The configured server did not return a canonical connectivity trace for the baseline workflow.',
  );
  checks.push(check(
    'workspace-access',
    launch === undefined ? 'could-not-measure' : workspaceAccessible ? 'pass' : 'fail',
    launch !== undefined && !workspaceAccessible ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE', 'The configured effective working directory is inaccessible.')] : [],
    launch === undefined ? undefined : { accessible: workspaceAccessible },
  ));
  checks.push(check(
    'baseline-tool-call',
    !probeAvailable || !initialized ? 'could-not-measure' : doctorPass && baselinePass ? 'pass' : 'fail',
    probeAvailable && initialized && !(doctorPass && baselinePass) ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED', 'The configured server did not return valid Doctor and version-status envelopes.')] : [],
  ));
  const shutdownMeasured = probeAvailable && shutdownAttempted;
  checks.push(check(
    'clean-shutdown',
    !shutdownMeasured ? 'could-not-measure' : clean ? 'pass' : 'fail',
    shutdownMeasured && !clean ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN', 'The configured server did not exit cleanly after stdin closed.')] : [],
    shutdownMeasured ? { shutdownAttempted: true } : { shutdownAttempted, reason: 'stdin was never closed; the probe did not reach shutdown' },
  ));

  return deepFreezeMcpValue({
    status: reportStatus(checks),
    clientId: input.registration.clientId,
    clientVersion: input.registration.clientVersion,
    checks,
    diagnostics: checks.flatMap(item => item.diagnostics),
  });
};

/**
 * What the live session can tell Doctor about ITSELF.
 *
 * Every field is an observation the server makes on the session it is answering inside — not a
 * restatement of a constant this module already holds. That is the whole point: a check whose two
 * sides come from the same literal is a tautology dressed as a measurement.
 */
export type InSessionWorkflowDesignerMcpDoctorInput = Readonly<{
  /** `clientInfo.name` exactly as the client sent it at `initialize` — a DISPLAY string. */
  readonly clientName: string;
  readonly clientVersion: string;
  /** The `protocolVersion` the transport actually admitted, or `undefined` if it is not observable. */
  readonly negotiatedProtocolVersion: string | undefined;
  /** The resource URIs this server ADVERTISES, read from the published contract. */
  readonly declaredResourceUris: readonly string[];
  /** The package version this server REPORTS through `bwd_version_status`. */
  readonly advertisedPackageVersion: string;
  readonly baselineCallPassed: boolean;
}>;

/**
 * Free-form `clientInfo.name` → the matrix id, for the names hosts actually send.
 *
 * ⛔ `clientInfo.name` IS NOT A `WorkflowDesignerMcpClientId`. The spec makes it a human display
 * string, and the real ones are "Visual Studio Code", "claude-ai", "cursor-vscode" — none of which
 * is a key of `profileById`. Passing it straight into the matrix lookup missed for every genuine
 * client, so `client-compatibility` failed and EVERY in-session `bwd_doctor` came back `unhealthy`;
 * the only caller it ever worked for was the out-of-session Doctor, which deliberately sends the
 * registration's own `clientId` as the name.
 *
 * Matched case-insensitively, on the id itself first and then on these observed spellings. A name
 * that matches NEITHER is `could-not-measure`, never `fail`: an unrecognised display string is
 * absence of evidence about the host, which is not the same as evidence the host is incompatible.
 */
const CLIENT_NAME_ALIASES: Readonly<Record<string, WorkflowDesignerMcpClientId>> = Object.freeze({
  'visual studio code': 'vscode-copilot',
  'visual studio code - insiders': 'vscode-copilot',
  vscode: 'vscode-copilot',
  'vs code': 'vscode-copilot',
  copilot: 'vscode-copilot',
  'github copilot': 'vscode-copilot',
  cursor: 'cursor',
  'cursor-vscode': 'cursor',
  claude: 'claude-code',
  'claude code': 'claude-code',
  'claude-cli': 'claude-code',
  'claude-ai': 'claude-desktop',
  'claude ai': 'claude-desktop',
  'claude desktop': 'claude-desktop',
  'codex cli': 'codex',
  'codex-cli': 'codex',
  windsurf: 'windsurf',
  antigravity: 'antigravity',
  'google antigravity': 'antigravity',
  'qwen code': 'qwencode',
  'qwen-code': 'qwencode',
  gemini: 'gemini-compatible',
  'gemini cli': 'gemini-compatible',
  'gemini-cli': 'gemini-compatible',
});

export const resolveWorkflowDesignerMcpClientId = (
  reportedName: string,
): WorkflowDesignerMcpClientId | undefined => {
  if (own.call(profileById, reportedName)) return reportedName as WorkflowDesignerMcpClientId;
  const normalized = reportedName.trim().toLowerCase();
  if (own.call(profileById, normalized)) return normalized as WorkflowDesignerMcpClientId;
  return own.call(CLIENT_NAME_ALIASES, normalized) ? CLIENT_NAME_ALIASES[normalized] : undefined;
};

export const createInSessionWorkflowDesignerMcpDoctorReport = async (
  input: InSessionWorkflowDesignerMcpDoctorInput,
): Promise<WorkflowDesignerMcpDoctorReport> => {
  const { clientName: clientId, clientVersion, baselineCallPassed } = input;
  const metadataSafe = (
    !clientId.includes('\0')
    && !clientVersion.includes('\0')
    && !hasUnpairedSurrogate(clientId)
    && !hasUnpairedSurrogate(clientVersion)
    && Buffer.byteLength(clientId, 'utf8') <= 1_024
    && Buffer.byteLength(clientVersion, 'utf8') <= 1_024
  );
  const reportedClientId = metadataSafe ? clientId : '<invalid-client-metadata>';
  const reportedClientVersion = metadataSafe ? clientVersion : '<invalid-client-metadata>';
  const profileId = metadataSafe ? resolveWorkflowDesignerMcpClientId(clientId) : undefined;
  const profile = profileId === undefined ? undefined : profileById[profileId];
  const compatible = profile?.support === 'supported'
    && profile.evidence.some(item => (
      item.clientVersion === clientVersion && item.platform === process.platform
    ));
  const packageEntrypoint = fileURLToPath(new URL('../dist/stdio.js', import.meta.url));
  const executableResolved = await resolveExecutable(process.execPath) !== undefined;
  let cwdAccessible = false;
  try {
    await access(process.cwd(), fsConstants.R_OK | fsConstants.X_OK);
    cwdAccessible = (await stat(process.cwd())).isDirectory();
  } catch {
    cwdAccessible = false;
  }
  const starterExample = doctorExampleFor('starter-profile');
  const starterImport = starterExample === undefined
    ? undefined
    : prepareDesignerProfileYamlImport(new TextEncoder().encode(starterExample.canonicalYaml));
  /**
   * ⛔ Measured against what this server ADVERTISES, not against a hardcoded count.
   *
   * It used to be `DOCTOR_REQUIRED_RESOURCE_URIS.length === 6` — a literal compared to a literal,
   * which passes for as long as nobody edits two lines at once and says nothing about the server.
   * A resource dropped from `workflowDesignerMcpContract.resources` therefore kept Doctor green on
   * exactly the regression this check names. The required list is now compared against the live
   * contract the session is serving, which is the same comparison the out-of-session Doctor makes
   * against the child's `resources/list`.
   */
  const declaredResourceUris = new Set(input.declaredResourceUris);
  const missingResourceUris = DOCTOR_REQUIRED_RESOURCE_URIS
    .filter(uri => !declaredResourceUris.has(uri));
  const docsResourcesSelfCheck = missingResourceUris.length === 0;
  /**
   * `version-cohort`, measured against an INDEPENDENT source.
   *
   * It was an unconditional `'pass'`. The generated `packageVersion.ts` constant, the installed
   * `package.json` on disk and the version the server advertises through `bwd_version_status` are
   * three separately produced values that are only equal while the cohort is intact — comparing
   * them is the cheapest real cohort evidence a single process can produce. Unreadable manifest is
   * `could-not-measure`, not `fail`: not knowing is not a mismatch.
   */
  let manifestVersion: string | undefined;
  try {
    const manifest = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    ) as Readonly<{ version?: unknown }>;
    manifestVersion = typeof manifest.version === 'string' ? manifest.version : undefined;
  } catch {
    manifestVersion = undefined;
  }
  const cohortStatus = manifestVersion === undefined
    ? 'could-not-measure' as const
    : manifestVersion === packageVersion && input.advertisedPackageVersion === packageVersion
      ? 'pass' as const
      : 'fail' as const;
  const protocolStatus = input.negotiatedProtocolVersion === undefined
    ? 'could-not-measure' as const
    : WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS.includes(input.negotiatedProtocolVersion) ? 'pass' as const : 'fail' as const;
  const promptRecipesSelfCheck = DOCTOR_REQUIRED_PROMPT_NAMES.length
    === new Set(DOCTOR_REQUIRED_PROMPT_NAMES).size
    && DOCTOR_REQUIRED_PROMPT_NAMES.length > 1;
  const exampleCatalogSelfCheck = DOCTOR_REQUIRED_EXAMPLE_IDS.every(id => {
    const example = doctorExampleFor(id);
    return example !== undefined
      && DOCTOR_EXAMPLE_FIELDS.every(field => (example as unknown as Record<string, unknown>)[field] !== undefined);
  });
  const profileValidationSelfCheck = starterImport?.ok === true
    && starterImport.diagnostics.length === 0;
  const checks = [
    profileId === undefined
      ? check(
        'client-compatibility',
        'could-not-measure',
        [],
        { reportedClientName: reportedClientId, reason: 'clientInfo.name is a display string that matches no client in the compatibility matrix' },
      )
      : check(
        'client-compatibility',
        compatible ? 'pass' : profile?.support === 'unsupported' ? 'fail' : 'could-not-measure',
        compatible ? [] : profile?.support === 'unsupported'
          ? [unsupportedDiagnostic(profileId)]
          : [untestedDiagnostic(reportedClientId, reportedClientVersion, process.platform, 'info')],
        {
          reportedClientName: reportedClientId, resolvedClientId: profileId,
          supportState: compatible ? 'measured-supported' : profile?.support === 'unsupported' ? 'unsupported' : 'manual-unverified',
          protocolCompatible: protocolStatus === 'pass',
        },
      ),
    /**
     * ⛔ `config-registration` and `clean-shutdown` are EMITTED, honestly unmeasurable.
     *
     * The contract this module states for itself is "13 ids in a fixed order on EVERY path", and
     * the out-of-session untrusted branch keeps it. This path emitted 11, silently dropping the
     * two checks that only an out-of-session Doctor can perform — so a consumer indexing the
     * report by position read the wrong check, and the invariant was true only on the paths that
     * happened to honour it. They are reported the way `trace-baseline` already is: named, with a
     * reason, and claiming nothing.
     */
    check('config-registration', 'could-not-measure', [], { reason: 'in-session Doctor does not read a client configuration file' }),
    check(
      'executable-resolution',
      executableResolved ? 'pass' : 'fail',
      executableResolved ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND', 'The package-owned MCP executable could not be resolved.')],
      { packageOwned: true, entrypoint: packageEntrypoint },
    ),
    check(
      'version-cohort',
      cohortStatus,
      cohortStatus === 'fail'
        ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_VERSION_MISMATCH', 'The configured server package version does not match the registration.')]
        : [],
      {
        packageVersion,
        manifestVersion: manifestVersion ?? null,
        advertisedPackageVersion: input.advertisedPackageVersion,
        ...(manifestVersion === undefined ? { reason: 'the installed package manifest could not be read' } : {}),
      },
    ),
    check(
      'protocol-negotiation',
      protocolStatus,
      protocolStatus === 'fail'
        ? [doctorDiagnostic('DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED', 'The configured server did not negotiate the required MCP protocol.')]
        : [],
      {
        protocolVersion: PROTOCOL_VERSION,
        negotiatedProtocolVersion: input.negotiatedProtocolVersion ?? null,
        ...(input.negotiatedProtocolVersion === undefined
          ? { reason: 'the negotiated protocol version is not observable from this transport' }
          : {}),
      },
    ),
    /**
     * ⛔ THE SAME FIVE IDS, measured against what this process can actually see.
     *
     * The in-session report is produced BY the server for an already-negotiated session, so it
     * cannot speak stdio to itself. Three of the five are still real measurements — the declared
     * resource and prompt catalogs and the composed example catalog are this process's own — and
     * `profile-validation` re-imports the canonical starter YAML for real. `trace-baseline` is
     * honestly `could-not-measure`: compiling a workflow is the out-of-session Doctor's job, and a
     * `pass` here would be a claim about work that did not happen.
     */
    check(
      'docs-resources',
      docsResourcesSelfCheck ? 'pass' : 'fail',
      docsResourcesSelfCheck ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_DOCS_RESOURCES_INCOMPLETE', 'The in-session contract does not declare every canonical documentation resource.')],
      {
        required: DOCTOR_REQUIRED_RESOURCE_URIS.length,
        declared: declaredResourceUris.size,
        ...(docsResourcesSelfCheck ? {} : { missing: missingResourceUris.join(', ') }),
      },
    ),
    check(
      'prompt-recipes',
      promptRecipesSelfCheck ? 'pass' : 'fail',
      promptRecipesSelfCheck ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_PROMPT_RECIPES_INCOMPLETE', 'The in-session contract does not declare every canonical prompt recipe.')],
      { declared: DOCTOR_REQUIRED_PROMPT_NAMES.length },
    ),
    check(
      'example-catalog',
      exampleCatalogSelfCheck ? 'pass' : 'fail',
      exampleCatalogSelfCheck ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_EXAMPLE_CATALOG_INCOMPLETE', 'The in-session example catalog is missing a canonical example or its metadata.')],
      { published: canonicalProfileExamples.length },
    ),
    check(
      'profile-validation',
      profileValidationSelfCheck ? 'pass' : 'fail',
      profileValidationSelfCheck ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_PROFILE_VALIDATION_FAILED', 'The canonical starter profile did not re-import cleanly in session.')],
      { exampleId: 'starter-profile' },
    ),
    check('trace-baseline', 'could-not-measure', [], { reason: 'in-session Doctor does not compile a workflow' }),
    check(
      'workspace-access',
      cwdAccessible ? 'pass' : 'fail',
      cwdAccessible ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE', 'The current working directory is inaccessible.')],
      { cwdAccessible },
    ),
    check(
      'baseline-tool-call',
      baselineCallPassed ? 'pass' : 'fail',
      baselineCallPassed ? [] : [doctorDiagnostic('DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED', 'The in-session baseline status handler failed.')],
      { invoked: true },
    ),
    check('clean-shutdown', 'could-not-measure', [], { reason: 'in-session Doctor is answering inside the session it would have to close' }),
  ];
  return deepFreezeMcpValue({
    status: reportStatus(checks),
    clientId: reportedClientId,
    clientVersion: reportedClientVersion,
    checks,
    diagnostics: checks.flatMap(item => item.diagnostics),
  });
};
