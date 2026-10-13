import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { parse as parseToml } from 'smol-toml';
import { afterEach, describe, expect, test } from 'vitest';

type Row = Readonly<Record<string, unknown>>;
type JsonRpcResponse = Readonly<{
  jsonrpc: '2.0';
  id: number | null;
  result?: Row;
  error?: Readonly<{ code: number; message: string; data?: unknown }>;
}>;
type ClientId =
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
type ClientEvidence = Readonly<{
  clientVersion: string;
  evidenceId: string;
  /**
   * ⛔ Part of the CONTRACT this spec restates, not an extra. Admission is per `(clientVersion,
   * platform)` pair — `generateWorkflowDesignerMcpRegistration` and the Doctor's `version-cohort`
   * check both match on both — so a declaration that named only the version described a cohort key
   * narrower than the one the implementation uses.
   */
  platform: string;
}>;
type ClientProfile = Readonly<{
  id: ClientId;
  displayName: string;
  support: 'supported' | 'manual' | 'unsupported';
  format: 'json-servers' | 'json-mcp-servers' | 'toml-mcp-servers' | 'stdio-descriptor';
  evidence: readonly ClientEvidence[];
  configLocations: readonly string[];
}>;
type GeneratedRegistration = Readonly<{
  status: 'supported' | 'manual' | 'unsupported';
  clientId: string;
  clientVersion: string;
  serverName: 'beehexa-workflow-designer';
  format?: ClientProfile['format'];
  evidenceId?: string;
  configText?: string;
  launch?: Readonly<{
    command: string;
    args: readonly string[];
    cwd?: string;
    env?: Readonly<Record<string, string>>;
  }>;
  diagnostics: readonly Row[];
}>;
type InstallResult = Readonly<{
  status: 'installed' | 'rejected';
  action?: 'created' | 'updated';
  targetPath: string;
  previousSha256?: string;
  nextSha256?: string;
  diagnostics: readonly Row[];
}>;
type DoctorCheck = Readonly<{
  id: string;
  status: 'pass' | 'fail' | 'could-not-measure';
  diagnostics: readonly Row[];
  observed?: Row;
}>;
type DoctorReport = Readonly<{
  status: 'healthy' | 'unhealthy' | 'could-not-measure';
  clientId: string;
  clientVersion: string;
  checks: readonly DoctorCheck[];
  diagnostics: readonly Row[];
}>;
type Story35Contract = Readonly<{
  tools: readonly Readonly<{ name: string; inputSchema: Row }>[];
  resources: readonly Readonly<{ uri: string }>[];
  prompts: readonly Readonly<{ name: string }>[];
  clientProfiles: readonly ClientProfile[];
  limits: Readonly<{
    maxClientConfigBytes: number;
    maxClientConfigDepth: number;
    maxClientConfigItems: number;
  }>;
}>;
type Story35Api = Readonly<{
  workflowDesignerMcpContract: Story35Contract;
  workflowDesignerMcpClientProfiles: readonly ClientProfile[];
  generateWorkflowDesignerMcpRegistration: (input: Readonly<{
    clientId: string;
    clientVersion: string;
    scope: 'workspace' | 'user';
    platform: NodeJS.Platform;
    launch: Readonly<{
      command: string;
      args: readonly string[];
      cwd?: string;
      env?: Readonly<Record<string, string>>;
    }>;
  }>) => GeneratedRegistration;
  installWorkflowDesignerMcpRegistration: (input: Readonly<{
    registration: GeneratedRegistration;
    targetPath: string;
    expectedTargetSha256: string | 'absent';
  }>) => Promise<InstallResult>;
  runWorkflowDesignerMcpDoctor: (input: Readonly<{
    registration: GeneratedRegistration;
    targetPath: string;
    workspacePath: string;
  }>) => Promise<DoctorReport>;
  resolveWorkflowDesignerMcpStdioEntrypoint: () => string;
  resolveWorkflowDesignerMcpConfigCliEntrypoint: () => string;
  resolveWorkflowDesignerMcpLaunchDescriptor: () => Readonly<{
    command: string;
    args: readonly string[];
    cwd?: string;
    env?: Readonly<Record<string, string>>;
  }>;
}>;

/**
 * The launch descriptor as THIS SPEC'S OWN `Story35Api` declares it — derived, never restated, so the
 * fixtures below cannot drift from the contract they are testing against.
 */
type LaunchDescriptor = ReturnType<Story35Api['resolveWorkflowDesignerMcpLaunchDescriptor']>;

const MCP_SPECIFIER = '@beehexa/workflow-designer-mcp';
const SERVER_NAME = 'beehexa-workflow-designer' as const;
const PROTOCOL_VERSION = '2025-06-18';
const MISSING_PUBLIC_CONTRACT =
  'Missing public Story 3.5 contract: MCP client registration and Doctor';
const EXPECTED_CLIENTS = Object.freeze([
  'vscode-copilot',
  'cursor',
  'claude-code',
  'claude-desktop',
  'codex',
  'windsurf',
  'antigravity',
  'qwencode',
  'gemini-compatible',
  'generic-stdio',
] satisfies readonly ClientId[]);
/**
 * ⛔ THE REAL SUPPORTED SET, and it is no longer empty (Story 4.6) — nor is it two (Story 4.7).
 *
 * `vscode-copilot`, `claude-code` and — NEWLY — `codex` are the three clients this machine could
 * prove with a probed exact version from a real artefact: `product.json` per installed serve-web
 * build, `claude --version` beside a live project `.mcp.json`, and `codex --version`
 * (`codex-cli 0.160.0`) beside a live `~/.codex/config.toml` carrying real `[mcp_servers.*]` tables.
 * Everything else is `manual` (verified config FORMAT, no probeable version) or `unsupported`
 * (nothing probeable at all). Widening this list without widening `evidence/client-matrix.json`
 * fails `clientMatrixEvidence.spec.ts`, which recomputes every `evidenceId` from the checked-in
 * fixture bytes.
 *
 * ⛔ `codex` MOVED, and this spec asserts the move rather than tolerating it. It previously encoded
 * the hole — `support: 'manual', evidence: []`, and an install that could only ever be REJECTED —
 * so each of those expectations is inverted below and tightened, never dropped: the probed evidence
 * shape is asserted field by field (`EXPECTED_SUPPORTED_EVIDENCE`), the generated registration must
 * carry an `evidenceId` that is one of the profile's own rows, the install must now SUCCEED while
 * still leaving unrelated TOML keys byte-identical, and the still-`manual` clients keep the
 * never-installable assertion that `codex` used to carry.
 */
const SUPPORTED_CLIENTS: readonly ClientId[] = Object.freeze([
  'vscode-copilot', 'claude-code', 'codex',
]);
const MANUAL_CLIENTS: readonly ClientId[] = Object.freeze([
  'cursor', 'windsurf', 'qwencode', 'generic-stdio',
]);
/**
 * Exact portable identities admitted by the reviewed seven-row matrix.
 * The private audit corpus owns source locations; this public shape deliberately does not.
 */
const EXPECTED_SUPPORTED_EVIDENCE = Object.freeze({
  'vscode-copilot': Object.freeze([
    Object.freeze({ clientVersion: '1.137.0', evidenceId: '730ce7b86354ac24de4089979c97c2bf486ea2eb19faa2094dcc68d3f9b4083f', platform: 'linux' }),
    Object.freeze({ clientVersion: '1.138.0', evidenceId: '85e11fad74ee7f497a5a0d2e685c86e5d057afe246fe6d7537129570250e89cb', platform: 'linux' }),
    Object.freeze({ clientVersion: '1.139.0', evidenceId: 'e43ae5ed0fe0c93430c96c61b95d76467e8bc4155fccac90dfc4b19b18b2951a', platform: 'linux' }),
    Object.freeze({ clientVersion: '1.139.1', evidenceId: 'ebc5ec6ad5e3f86cf4384175294c57525b7864af1956f3eb6129f0664620c8ad', platform: 'linux' }),
    Object.freeze({ clientVersion: '1.140.0', evidenceId: 'ebcfc32496d26dd6935be091f949ed04051265b66b3ed0bd062b9e008fdd0624', platform: 'linux' }),
  ]),
  'claude-code': Object.freeze([
    Object.freeze({ clientVersion: '2.1.289', evidenceId: '7186a97758c64ae1cc09809d36324b3611912210aece5e743bf4c6ed1cd1b0f2', platform: 'linux' }),
  ]),
  codex: Object.freeze([
    Object.freeze({ clientVersion: '0.160.0', evidenceId: 'a647305151a79a3179c1daaf22034ae8ad643759e25b5b221164cfbfa1274c0a', platform: 'linux' }),
  ]),
});
/** The 13 Doctor checks, in order, asserted on BOTH the healthy and the not-trusted path. */
const EXPECTED_DOCTOR_CHECK_IDS = Object.freeze([
  'client-compatibility',
  'config-registration',
  'executable-resolution',
  'version-cohort',
  'protocol-negotiation',
  'docs-resources',
  'prompt-recipes',
  'example-catalog',
  'profile-validation',
  'trace-baseline',
  'workspace-access',
  'baseline-tool-call',
  'clean-shutdown',
]);
const EXPECTED_FORMATS = Object.freeze({
  'vscode-copilot': 'json-servers',
  cursor: 'json-mcp-servers',
  'claude-code': 'json-mcp-servers',
  'claude-desktop': 'json-mcp-servers',
  codex: 'toml-mcp-servers',
  windsurf: 'json-mcp-servers',
  antigravity: 'json-mcp-servers',
  qwencode: 'json-mcp-servers',
  'gemini-compatible': 'json-mcp-servers',
  'generic-stdio': 'stdio-descriptor',
} satisfies Readonly<Record<ClientId, ClientProfile['format']>>);
const encoder = new TextEncoder();

// ATDD exception: the future Story 3.5 exports do not exist before implementation,
// so runtime loading lets the skipped scaffold collect and fail through the focused guard.
const loadApi = async (): Promise<Story35Api> =>
  (await import(/* @vite-ignore */ MCP_SPECIFIER)) as unknown as Story35Api;

const requireStory35 = async (): Promise<Story35Api> => {
  const api = await loadApi();
  const contract = api.workflowDesignerMcpContract;
  const toolNames = contract?.tools?.map(tool => tool.name) ?? [];
  const complete = Array.isArray(api.workflowDesignerMcpClientProfiles)
    && api.workflowDesignerMcpClientProfiles.length === EXPECTED_CLIENTS.length
    && contract?.clientProfiles === api.workflowDesignerMcpClientProfiles
    && toolNames.includes('bwd_doctor')
    && typeof api.generateWorkflowDesignerMcpRegistration === 'function'
    && typeof api.installWorkflowDesignerMcpRegistration === 'function'
    && typeof api.runWorkflowDesignerMcpDoctor === 'function'
    && typeof api.resolveWorkflowDesignerMcpConfigCliEntrypoint === 'function';
  if (!complete) throw new Error(MISSING_PUBLIC_CONTRACT);
  return api;
};

const sha256 = (value: string | Uint8Array): string =>
  createHash('sha256').update(value).digest('hex');

const expectDeeplyFrozen = (value: unknown, seen = new Set<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value as Record<string, unknown>)) {
    expectDeeplyFrozen(nested, seen);
  }
};

const profileFor = (api: Story35Api, clientId: ClientId): ClientProfile => {
  const profile = api.workflowDesignerMcpClientProfiles.find(candidate => candidate.id === clientId);
  expect(profile).toBeDefined();
  return profile!;
};


const registrationFor = (
  api: Story35Api,
  clientId: ClientId,
  entrypoint: string,
  workspacePath?: string,
): GeneratedRegistration => {
  const profile = profileFor(api, clientId);
  const clientVersion = profile.evidence[0]?.clientVersion ?? 'generic-stdio/v1';
  return api.generateWorkflowDesignerMcpRegistration({
    clientId,
    clientVersion,
    scope: 'workspace',
    platform: process.platform,
    launch: {
      command: process.execPath,
      args: [entrypoint],
      env: { ...PACKAGE_OWNED_ENV },
      ...(workspacePath === undefined ? {} : { cwd: workspacePath }),
    },
  });
};

/**
 * ⛔ THE CANONICAL LAUNCH ENVIRONMENT, SPELLED OUT RATHER THAN IMPORTED, on purpose: these are the
 * ATDD tests for the gate, so restating the literal is what makes a silent change to
 * `WORKFLOW_DESIGNER_MCP_LAUNCH_ENV` fail here instead of agreeing with itself.
 *
 * On a VS Code desktop extension host `process.execPath` is the ELECTRON binary; without this
 * variable the client spawns an editor window instead of the stdio server.
 */
const PACKAGE_OWNED_ENV = Object.freeze({ ELECTRON_RUN_AS_NODE: '1' });

class RawStdioClient {
  readonly child: ChildProcessWithoutNullStreams;
  readonly stdoutMessages: unknown[] = [];
  readonly nonProtocolStdout: string[] = [];
  private nextId = 1;
  private stdoutBuffer = '';
  private readonly pending = new Map<number, (response: JsonRpcResponse) => void>();

  constructor(
    command: string,
    args: readonly string[],
    cwd?: string,
    env?: Readonly<Record<string, string | undefined>>,
  ) {
    this.child = spawn(command, args, {
      cwd,
      env: { ...(env ?? process.env) },
      stdio: 'pipe',
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.acceptStdout(String(chunk)));
  }

  request(method: string, params: Row = {}): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    const response = new Promise<JsonRpcResponse>(resolveResponse => {
      this.pending.set(id, resolveResponse);
    });
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return response;
  }

  notify(method: string, params: Row = {}): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async initialize(clientName: string, clientVersion: string): Promise<void> {
    const response = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: clientName, version: clientVersion },
    });
    expect(response.error).toBeUndefined();
    this.notify('notifications/initialized');
  }

  async closeInputAndWait(): Promise<number | null> {
    this.child.stdin.end();
    if (this.child.exitCode !== null) return this.child.exitCode;
    const [code] = await once(this.child, 'exit', { signal: AbortSignal.timeout(5_000) });
    return code as number | null;
  }

  async dispose(): Promise<void> {
    if (this.child.exitCode !== null) return;
    this.child.stdin.end();
    try {
      await once(this.child, 'exit', { signal: AbortSignal.timeout(5_000) });
    } catch {
      this.child.kill('SIGKILL');
      await once(this.child, 'exit');
    }
  }

  private acceptStdout(chunk: string): void {
    this.stdoutBuffer += chunk;
    let newline = this.stdoutBuffer.indexOf('\n');
    while (newline >= 0) {
      const line = this.stdoutBuffer.slice(0, newline);
      this.stdoutBuffer = this.stdoutBuffer.slice(newline + 1);
      if (line.length > 0) this.acceptLine(line);
      newline = this.stdoutBuffer.indexOf('\n');
    }
  }

  private acceptLine(line: string): void {
    let message: unknown;
    try {
      message = JSON.parse(line) as unknown;
    } catch {
      this.nonProtocolStdout.push(line);
      return;
    }
    this.stdoutMessages.push(message);
    if (message === null || typeof message !== 'object') return;
    const response = message as JsonRpcResponse;
    if (typeof response.id !== 'number') return;
    const resolveResponse = this.pending.get(response.id);
    if (resolveResponse === undefined) return;
    this.pending.delete(response.id);
    resolveResponse(response);
  }
}

const liveClients = new Set<RawStdioClient>();
const tempRoots = new Set<string>();

const temporaryRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'bwd-story-3-5-'));
  tempRoots.add(root);
  return root;
};

const runCli = async (
  entrypoint: string,
  args: readonly string[],
): Promise<Readonly<{ code: number | null; stdout: string; stderr: string }>> => {
  const child = spawn(process.execPath, [entrypoint, ...args], {
    cwd: process.cwd(),
    env: { ...process.env },
    stdio: 'pipe',
  });
  child.stdin.end();
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on('data', chunk => stdout.push(Buffer.from(chunk)));
  child.stderr.on('data', chunk => stderr.push(Buffer.from(chunk)));
  const [code] = await once(child, 'exit', { signal: AbortSignal.timeout(10_000) });
  return {
    code: code as number | null,
    stdout: Buffer.concat(stdout).toString('utf8'),
    stderr: Buffer.concat(stderr).toString('utf8'),
  };
};

const resultOf = (response: JsonRpcResponse): Row => response.result ?? {};
const oneTextEnvelope = (response: JsonRpcResponse, kind: string): Row => {
  expect(response.error).toBeUndefined();
  const result = resultOf(response);
  expect(result).not.toHaveProperty('structuredContent');
  expect(result.isError).toBe(false);
  const content = result.content as readonly Readonly<{ type: string; text: string }>[];
  expect(content).toEqual([{ type: 'text', text: expect.any(String) }]);
  const envelope = JSON.parse(content[0]!.text) as Row;
  expect(envelope).toMatchObject({ schemaVersion: 1, ok: true, kind });
  return envelope;
};

afterEach(async () => {
  await Promise.all([...liveClients].map(async client => {
    await client.dispose();
    liveClients.delete(client);
  }));
  await Promise.all([...tempRoots].map(async root => {
    await chmod(root, 0o700).catch(() => undefined);
    await rm(root, { recursive: true, force: true });
    tempRoots.delete(root);
  }));
});

describe('Story 3.5 — MCP client registration and Doctor ATDD', () => {
  // RED activation: remove skip only for the current implementation slice.
  test('[P1][3.5-API-001] publishes one immutable evidence-backed profile per named client and exactly one Doctor tool', async () => {
    const api = await requireStory35();
    const profiles = api.workflowDesignerMcpClientProfiles;
  
    expect(profiles.map(profile => profile.id)).toEqual(EXPECTED_CLIENTS);
    expect(profiles.map(profile => [profile.id, profile.format])).toEqual(
      EXPECTED_CLIENTS.map(clientId => [clientId, EXPECTED_FORMATS[clientId]]),
    );
    for (const profile of profiles) {
      if (profile.id === 'generic-stdio') {
        expect(profile).toMatchObject({ support: 'manual', evidence: [], configLocations: [] });
      } else if (SUPPORTED_CLIENTS.includes(profile.id)) {
        expect(profile.support).toBe('supported');
        expect(profile.evidence.length).toBeGreaterThan(0);
        const expectedEvidence = EXPECTED_SUPPORTED_EVIDENCE[
          profile.id as keyof typeof EXPECTED_SUPPORTED_EVIDENCE
        ];
        expect(expectedEvidence, profile.id).toBeDefined();
        expect(profile.evidence, profile.id).toEqual(expectedEvidence);
        expect(new Set(profile.evidence.map(row => row.evidenceId)).size)
          .toBe(profile.evidence.length);
        expect(new Set(profile.evidence.map(row => `${row.clientVersion}@${row.platform}`)).size)
          .toBe(profile.evidence.length);
        for (const row of profile.evidence) {
          expect(Object.keys(row).sort(), `${profile.id}@${row.clientVersion} public keys`)
            .toEqual(['clientVersion', 'evidenceId', 'platform']);
          expect(row, `${profile.id}@${row.clientVersion}`).not.toHaveProperty('sourceUrl');
        }
      } else if (MANUAL_CLIENTS.includes(profile.id)) {
        // A manual profile generates and guides; it never carries an admission.
        expect(profile).toMatchObject({ support: 'manual', evidence: [] });
        expect(EXPECTED_SUPPORTED_EVIDENCE).not.toHaveProperty(profile.id);
      } else {
        expect(profile).toMatchObject({ support: 'unsupported', evidence: [] });
      }
    }
    const codex = profileFor(api, 'codex');
    expect(codex.support).toBe('supported');
    expect(codex.format).toBe('toml-mcp-servers');
    expect(codex.evidence).toEqual(EXPECTED_SUPPORTED_EVIDENCE.codex);
    expect(codex.configLocations.every(location => location.endsWith('config.toml'))).toBe(true);

    expect(api.workflowDesignerMcpContract.clientProfiles).toBe(profiles);
    expect(api.workflowDesignerMcpContract.tools.map(tool => tool.name)).toEqual([
      'bwd_doctor',
      'bwd_explain',
      'bwd_generate_example',
      'bwd_guidelines',
      'bwd_lookup',
      'bwd_migrate_profile',
      'bwd_onboarding',
      'bwd_trace_connectivity',
      'bwd_trace_node_rule',
      'bwd_validate_profile',
      'bwd_version_status',
    ]);
    expect(api.workflowDesignerMcpContract.tools.find(tool => tool.name === 'bwd_doctor')?.inputSchema)
      .toEqual({ type: 'object', properties: {}, additionalProperties: false });
    expect(api.workflowDesignerMcpContract.resources.map(resource => resource.uri)).toEqual(
      expect.arrayContaining([
        'bwd://catalog/diagnostics',
        'bwd://catalog/documentation',
        'bwd://examples/profiles',
        'bwd://guidelines',
        'bwd://index',
        'bwd://schema/designer-profile',
        'bwd://status/version',
      ]),
    );
    expect(api.workflowDesignerMcpContract.prompts).toHaveLength(8);
    expect(api.workflowDesignerMcpContract.limits).toMatchObject({
      maxClientConfigBytes: 2_097_152,
      maxClientConfigDepth: 32,
      maxClientConfigItems: 50_000,
    });
    expectDeeplyFrozen(profiles);
    expectDeeplyFrozen(api.workflowDesignerMcpContract);
  });

  test('[P1][3.5-API-002] generates each tested host format from an argv launch without shell text or runtime latest', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    const workspace = resolve('/tmp/story-3-5-workspace');

    for (const clientId of EXPECTED_CLIENTS) {
      const generated = registrationFor(api, clientId, entrypoint, workspace);
      const supported = SUPPORTED_CLIENTS.includes(clientId);
      const manual = MANUAL_CLIENTS.includes(clientId);
      expect(generated).toMatchObject({
        status: supported ? 'supported' : manual ? 'manual' : 'unsupported',
        clientId,
        serverName: SERVER_NAME,
      });
      if (!supported && !manual) {
        // ⛔ An unsupported client is LABELLED, and gets nothing that could be mistaken for config.
        expect(generated).not.toHaveProperty('configText');
        expect(generated.diagnostics).toEqual([
          expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_UNSUPPORTED' }),
        ]);
        expectDeeplyFrozen(generated);
        continue;
      }
      expect(generated).toMatchObject({
        format: EXPECTED_FORMATS[clientId],
        launch: { command: process.execPath, args: [entrypoint], cwd: workspace },
      });
      if (manual) {
        // AC-1's generate half: real config text, plus guidance naming this profile's own locations.
        const profile = profileFor(api, clientId);
        expect(generated).not.toHaveProperty('evidenceId');
        expect(generated.diagnostics).toEqual([
          expect.objectContaining({
            code: 'DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED',
            severity: 'info',
            safeDetails: expect.objectContaining({
              clientId,
              configLocations: profile.configLocations.join(', '),
            }),
          }),
        ]);
      } else {
        expect(generated.diagnostics).toEqual([]);
        expect(generated.evidenceId).toMatch(/^[a-f0-9]{64}$/);
        // ⛔ Not "an id-shaped string": the admission must be one of THIS profile's probed rows, so
        // a registration can never carry provenance for a client/version pair nobody measured.
        const profile = profileFor(api, clientId);
        expect(profile.evidence.map(row => row.evidenceId)).toContain(generated.evidenceId);
        expect(profile.evidence.some(row => (
          row.evidenceId === generated.evidenceId && row.clientVersion === generated.clientVersion
        ))).toBe(true);
        expect(generated).not.toHaveProperty('sourceUrl');
        expect(Object.prototype.hasOwnProperty.call(generated, 'sourceUrl'), clientId).toBe(false);
      }
      expect(generated.configText).toBeTypeOf('string');
      expect(generated.launch?.command).not.toContain(' ');
      expect(JSON.stringify(generated)).not.toMatch(/@latest|shell|http:\/\//i);
      if (clientId === 'vscode-copilot') {
        expect(JSON.parse(generated.configText!) as Row).toEqual({
          servers: {
            [SERVER_NAME]: {
              type: 'stdio',
              command: process.execPath,
              args: [entrypoint],
              cwd: workspace,
              env: { ...PACKAGE_OWNED_ENV },
            },
          },
        });
      } else if (clientId === 'codex') {
        expect(generated.configText).toContain(`[mcp_servers.${SERVER_NAME}]`);
        expect(generated.configText).toContain(`command = ${JSON.stringify(process.execPath)}`);
        expect(generated.configText).toContain(`args = [${JSON.stringify(entrypoint)}]`);
        // The TOML renderer must emit the environment too, or a codex user gets a GUI, not a server.
        expect(generated.configText).toContain(`[mcp_servers.${SERVER_NAME}.env]`);
        expect(generated.configText).toContain('"ELECTRON_RUN_AS_NODE" = "1"');
      } else if (clientId === 'generic-stdio') {
        // No config FILE format exists for a generic stdio client, so the descriptor is the artefact.
        expect(JSON.parse(generated.configText!) as Row).toMatchObject({
          serverName: SERVER_NAME,
          transport: 'stdio',
          protocolVersion: PROTOCOL_VERSION,
          command: process.execPath,
          args: [entrypoint],
        });
      } else {
        const parsed = JSON.parse(generated.configText!) as Row;
        expect(parsed).toHaveProperty(`mcpServers.${SERVER_NAME}`);
      }
      expectDeeplyFrozen(generated);
    }
  });

  test('[P1][3.5-API-002b] the generated config text is byte-identical whether the client is supported or manual', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    // ⛔ `claude-code` (supported) and `qwencode` (manual) share `json-mcp-servers` AND take no `type`
    // key. One renderer serves
    // both branches, and this is the assertion that keeps it one rather than two that agree today.
    const supported = registrationFor(api, 'claude-code', entrypoint);
    const manual = registrationFor(api, 'qwencode', entrypoint);
    expect(supported.status).toBe('supported');
    expect(manual.status).toBe('manual');
    expect(manual.configText).toBe(supported.configText);
  });

  test('[P1][3.5-API-003] labels unknown, model-only, and untested client versions unsupported without installable output', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    const modelOnly = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'grok',
      clientVersion: 'grok-model',
      scope: 'user',
      platform: process.platform,
      launch: { command: process.execPath, args: [entrypoint], env: { ...PACKAGE_OWNED_ENV } },
    });
    const unsupportedHost = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'claude-desktop',
      clientVersion: '0.154.0',
      scope: 'user',
      platform: process.platform,
      launch: { command: process.execPath, args: [entrypoint], env: { ...PACKAGE_OWNED_ENV } },
    });
    const credentialEnv = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      scope: 'user',
      platform: process.platform,
      launch: { command: process.execPath, args: [entrypoint], env: { API_TOKEN: 'must-not-leak' } },
    });
    const malformedText = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      scope: 'user',
      platform: process.platform,
      launch: { command: process.execPath, args: [entrypoint, '\ud800'] },
    });
  
    expect(modelOnly).toMatchObject({
      status: 'unsupported',
      diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_UNSUPPORTED' })],
    });
    expect(unsupportedHost).toMatchObject({
      status: 'unsupported',
      diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_UNSUPPORTED' })],
    });
    for (const rejected of [credentialEnv, malformedText]) {
      expect(rejected).toMatchObject({
        status: 'unsupported',
        diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID' })],
      });
    }
    for (const result of [modelOnly, unsupportedHost, credentialEnv, malformedText]) {
      expect(result).not.toHaveProperty('configText');
      expect(result).not.toHaveProperty('evidenceId');
      expectDeeplyFrozen(result);
    }
  });

  /**
   * ⛔ THE DESCRIPTOR IS SPAWNED, NOT INSPECTED.
   *
   * Every other test here reads the descriptor; none of them had ever RUN one, which is exactly how
   * `{ command: process.execPath, args: [stdio.js] }` survived for a story with no `env`. On a VS
   * Code DESKTOP extension host `process.execPath` is the ELECTRON binary, and Electron given a
   * script path with no `ELECTRON_RUN_AS_NODE` starts an EDITOR WINDOW — measured on `code` 1.140.0,
   * which produced a full GUI and not one byte of JSON-RPC on stdout. The extension host happens to
   * carry `ELECTRON_RUN_AS_NODE=1` in its own environment (VS Code's `extensionHostProcess.js` sets
   * it), so anything spawned FROM the host worked and the defect stayed invisible — but the client
   * that spawns this descriptor is not a child of the extension host. It reads a config file.
   *
   * So: take the generated CONFIG TEXT, the artefact a third-party client actually consumes, parse
   * the descriptor back out of it, and spawn it in a MINIMAL environment that deliberately does NOT
   * inherit this process's `ELECTRON_RUN_AS_NODE` — only `env` as the descriptor itself declares it.
   * Then complete a real `initialize` handshake.
   *
   * ⚠️ WHAT THIS CANNOT PROVE, honestly: the vitest runner's `process.execPath` is a PLAIN node
   * binary, so this asserts the descriptor is self-sufficient, not that Electron needs the variable.
   * The Electron half is asserted structurally — the descriptor must CARRY the variable, and
   * `isPackageOwnedLaunch` must reject the same descriptor without it, so a shape that would spawn a
   * GUI can never be written to a config file in the first place. Proving the GUI behaviour itself
   * needs a real desktop host and belongs to the host smoke.
   */
  test('[P0][3.5-RUN-013] the generated descriptor, parsed back out of its own config text, spawns and completes an MCP initialize handshake with no inherited environment', async () => {
    const api = await requireStory35();
    const generated = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      scope: 'workspace',
      platform: process.platform,
      launch: api.resolveWorkflowDesignerMcpLaunchDescriptor(),
    });
    expect(generated.status).toBe('manual');

    // The descriptor as a CLIENT sees it: decoded from the published artefact, not from memory.
    const published = JSON.parse(generated.configText!) as Readonly<{
      command: string;
      args: readonly string[];
      env?: Readonly<Record<string, string>>;
    }>;
    expect(published.command).toBe(process.execPath);
    expect(published.env).toEqual(PACKAGE_OWNED_ENV);

    /**
     * ⛔ NOTHING INHERITED. `ELECTRON_RUN_AS_NODE` is removed from the base environment on purpose:
     * if the descriptor did not carry it, nothing here would put it back — which is precisely the
     * situation a third-party client is in.
     */
    const base: Record<string, string | undefined> = { ...process.env };
    delete base.ELECTRON_RUN_AS_NODE;
    const spawnEnv = { ...base, ...published.env };
    expect(spawnEnv.ELECTRON_RUN_AS_NODE).toBe('1');

    const client = new RawStdioClient(
      published.command,
      [...published.args],
      process.cwd(),
      spawnEnv,
    );
    liveClients.add(client);
    const response = await client.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'generic-stdio', version: 'generic-stdio/v1' },
    });
    const exitCode = await client.closeInputAndWait();
    liveClients.delete(client);

    expect(response.error).toBeUndefined();
    expect(resultOf(response)).toMatchObject({
      protocolVersion: PROTOCOL_VERSION,
      serverInfo: { name: SERVER_NAME },
    });
    expect(exitCode).toBe(0);
    // Not one byte of stdout that was not a protocol frame — a GUI would have written plenty.
    expect(client.nonProtocolStdout).toEqual([]);
  });

  /**
   * ⛔ THE GATE'S NEW CLAUSE, STATED AS A REJECTION. A descriptor missing the canonical environment
   * is NOT package-owned, so it can never be generated, installed, or trusted by the Doctor. This
   * is what keeps the GUI-spawning shape out of a user's config file.
   */
  test('[P0][3.5-RUN-014] a descriptor without the canonical environment is refused as not package-owned', async () => {
    const api = await requireStory35();
    const canonical = api.resolveWorkflowDesignerMcpLaunchDescriptor();
    // ⛔ ANNOTATED, so each variant is checked against the contract INDIVIDUALLY.
    //
    // Left to infer, TypeScript gives the array one best-common element type and widens `env: {}`
    // into `{ ELECTRON_RUN_AS_NODE?: undefined }` to reconcile it with its neighbours — a shape the
    // descriptor's `Readonly<Record<string, string>>` rightly refuses, reported against the `launch`
    // argument far below. The annotation makes each literal contextually typed instead, which is
    // also what the test means: four INDEPENDENT descriptors, each of which the gate must refuse.
    const variants: readonly LaunchDescriptor[] = [
      { command: canonical.command, args: [...canonical.args] },
      { command: canonical.command, args: [...canonical.args], env: {} },
      { command: canonical.command, args: [...canonical.args], env: { ELECTRON_RUN_AS_NODE: '0' } },
      {
        command: canonical.command,
        args: [...canonical.args],
        env: { ...PACKAGE_OWNED_ENV, EXTRA: 'rider' },
      },
    ];
    for (const launch of variants) {
      const result = api.generateWorkflowDesignerMcpRegistration({
        clientId: 'generic-stdio',
        clientVersion: 'generic-stdio/v1',
        scope: 'workspace',
        platform: process.platform,
        launch,
      });
      expect(result.status, JSON.stringify(launch.env)).toBe('unsupported');
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID',
          safeDetails: expect.objectContaining({ reason: 'launch-not-package-entrypoint' }),
        }),
      ]);
      expect(result).not.toHaveProperty('configText');
    }
  });

  test('[P1][3.5-CLI-004] config CLI generation is byte-equivalent to the public generator and keeps stdout machine-only', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    const expected = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      scope: 'workspace',
      platform: process.platform,
      launch: { command: process.execPath, args: [entrypoint], env: { ...PACKAGE_OWNED_ENV } },
    });
  
    const cli = await runCli(api.resolveWorkflowDesignerMcpConfigCliEntrypoint(), [
      'generate',
      '--client', 'generic-stdio',
      '--client-version', 'generic-stdio/v1',
      '--scope', 'workspace',
      '--command', process.execPath,
      '--arg', entrypoint,
      '--env', 'ELECTRON_RUN_AS_NODE=1',
    ]);
  
    expect(cli.code).toBe(0);
    expect(cli.stdout.split('\n').filter(Boolean)).toEqual([JSON.stringify(expected)]);
    expect(cli.stderr).toBe('');
  });

  test('[P0][3.5-FS-005] non-supported registrations are never installable, and the newly-supported codex installs without touching unrelated keys', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());

    /**
     * ⛔ THE REFUSAL HALF, WIDENED. This used to be asserted through `codex` alone, which made the
     * AC hostage to one client's support level — the moment `codex` was promoted, the only proof
     * that an unearned registration cannot write bytes would have vanished with it. It is now
     * asserted for EVERY client that is not `supported`, manual and unsupported alike, each against
     * its own format's target, so the guarantee survives the next promotion too.
     */
    for (const clientId of EXPECTED_CLIENTS.filter(id => !SUPPORTED_CLIENTS.includes(id))) {
      const root = await temporaryRoot();
      const profile = profileFor(api, clientId);
      const fileName = profile.format === 'toml-mcp-servers' ? 'config.toml' : 'config.json';
      const before = profile.format === 'toml-mcp-servers' ? 'model = "gpt-5"\n' : '{"other":1}\n';
      const targetPath = join(root, fileName);
      await writeFile(targetPath, before, 'utf8');

      const result = await api.installWorkflowDesignerMcpRegistration({
        registration: registrationFor(api, clientId, entrypoint, root),
        targetPath,
        expectedTargetSha256: sha256(before),
      });

      expect(result, clientId).toMatchObject({
        status: 'rejected',
        diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID' })],
      });
      expect(await readFile(targetPath, 'utf8'), clientId).toBe(before);
      expect(await readdir(root), clientId).toEqual([fileName]);
    }

    /**
     * ⛔ THE INVERTED HALF. `codex` is `supported` on probed evidence, so "never installable" is no
     * longer the truth about it and asserting it would encode the old hole. The replacement is
     * strictly stronger than the deleted rejection: the install must SUCCEED, report the probed
     * `evidenceId`, hash both sides, write exactly one new TOML table, and leave every unrelated key
     * in the operator's own `config.toml` decoding identically — a claim the rejection never made,
     * because a file nobody writes is trivially unchanged.
     */
    const root = await temporaryRoot();
    const targetPath = join(root, 'config.toml');
    const before = 'model = "gpt-5"\n\n[mcp_servers.someone-elses]\ncommand = "other"\nargs = []\n';
    await writeFile(targetPath, before, 'utf8');
    const registration = registrationFor(api, 'codex', entrypoint, root);
    expect(registration.status).toBe('supported');

    const installed = await api.installWorkflowDesignerMcpRegistration({
      registration,
      targetPath,
      expectedTargetSha256: sha256(before),
    });

    expect(installed).toMatchObject({
      status: 'installed',
      action: 'updated',
      clientId: 'codex',
      clientVersion: registration.clientVersion,
      evidenceId: registration.evidenceId,
      previousSha256: sha256(before),
      diagnostics: [],
    });
    const after = await readFile(targetPath, 'utf8');
    expect(installed.nextSha256).toBe(sha256(after));
    const decodedBefore = parseToml(before) as Row;
    const decodedAfter = parseToml(after) as Row;
    expect(decodedAfter['model']).toBe('gpt-5');
    expect((decodedAfter['mcp_servers'] as Row)['someone-elses'])
      .toEqual((decodedBefore['mcp_servers'] as Row)['someone-elses']);
    expect(Object.keys(decodedAfter['mcp_servers'] as Row).sort())
      .toEqual(['someone-elses', SERVER_NAME].sort());
    expect((decodedAfter['mcp_servers'] as Row)[SERVER_NAME]).toMatchObject({
      command: process.execPath,
      args: [entrypoint],
    });
    expect(await readdir(root)).toEqual(['config.toml']);
    for (const [label, incompatible] of [
      ['altered evidence identity', { ...registration, evidenceId: '0'.repeat(64) }],
      ['missing evidence identity', Object.fromEntries(
        Object.entries(registration).filter(([key]) => key !== 'evidenceId'),
      )],
    ] as const) {
      const rejectedPath = join(root, `${label.replaceAll(' ', '-')}.toml`);
      await writeFile(rejectedPath, before, 'utf8');
      const rejected = await api.installWorkflowDesignerMcpRegistration({
        registration: incompatible as GeneratedRegistration,
        targetPath: rejectedPath,
        expectedTargetSha256: sha256(before),
      });
      expect(rejected, label).toMatchObject({
        status: 'rejected',
        diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID' })],
      });
      expect(await readFile(rejectedPath, 'utf8'), label).toBe(before);
    }

  });

  test('[P0][3.5-FS-006] generation enforces item and UTF-8 limits before producing a manual descriptor', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    const overItems = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      scope: 'workspace',
      platform: process.platform,
      launch: {
        command: process.execPath,
        args: Array.from({ length: 50_001 }, () => entrypoint),
      },
    });
    const overBytes = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      scope: 'workspace',
      platform: process.platform,
      launch: {
        command: process.execPath,
        args: [entrypoint, 'x'.repeat(2_097_153)],
      },
    });

    for (const result of [overItems, overBytes]) {
      expect(result).toMatchObject({
        status: 'unsupported',
        diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID' })],
      });
      expect(result).not.toHaveProperty('launch');
    }
  });

  test('[P0][3.5-FS-007] config CLI rejects unknown input with fixed redacted stderr and domain exit two', async () => {
    const api = await requireStory35();
    const secret = 'must-not-appear-in-output';
    const cli = await runCli(api.resolveWorkflowDesignerMcpConfigCliEntrypoint(), [
      'generate',
      '--unknown',
      secret,
    ]);

    expect(cli.code).toBe(2);
    expect(cli.stderr).toBe('beehexa-workflow-designer-mcp-config: invalid request or configuration.\n');
    expect(`${cli.stdout}${cli.stderr}`).not.toContain(secret);
    expect(cli.stdout.split('\n').filter(Boolean)).toHaveLength(1);
    expect(JSON.parse(cli.stdout)).toMatchObject({
      status: 'rejected',
      diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID' })],
    });
  });

  test('[P0][3.5-FS-008] Doctor rejects an untrusted registration before target reads or child spawn', async () => {
    const api = await requireStory35();
    const root = await temporaryRoot();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    const registration: GeneratedRegistration = Object.freeze({
      status: 'supported',
      clientId: 'codex',
      clientVersion: '0.154.0',
      serverName: SERVER_NAME,
      packageVersion: '2608.20.17',
      protocolVersion: '2025-06-18',
      scope: 'workspace',
      platform: process.platform,
      format: 'toml-mcp-servers',
      evidenceId: 'untrusted',
      configText: '[mcp_servers.beehexa-workflow-designer]\n',
      launch: Object.freeze({ command: process.execPath, args: Object.freeze([entrypoint]), env: Object.freeze({ ...PACKAGE_OWNED_ENV }) }),
      diagnostics: Object.freeze([]),
    });

    const report = await api.runWorkflowDesignerMcpDoctor({
      registration,
      targetPath: join(root, 'does-not-exist', 'config.toml'),
      workspacePath: join(root, 'does-not-exist'),
    });

    expect(report.status).toBe('unhealthy');
    // ⛔ 13 ids on the UNHEALTHY path too. The report's shape is a contract, not a reward for being
    // reachable: `config-registration` fails and the other twelve are honestly unmeasurable.
    expect(report.checks.map(check => check.id)).toEqual(EXPECTED_DOCTOR_CHECK_IDS);
    expect(report.checks.map(check => [check.id, check.status])).toEqual([
      ['client-compatibility', 'fail'],
      ['config-registration', 'fail'],
      ...EXPECTED_DOCTOR_CHECK_IDS.slice(2).map(id => [id, 'could-not-measure']),
    ]);
    expect(await readdir(root)).toEqual([]);
  });

  test('[P1][3.5-CLI-009] config CLI Doctor rejects unsupported clients before reading a target', async () => {
    const api = await requireStory35();
    const secretPath = '/does-not-exist/must-not-leak.toml';
    const cli = await runCli(api.resolveWorkflowDesignerMcpConfigCliEntrypoint(), [
      'doctor',
      '--client', 'codex',
      '--client-version', '0.154.0',
      '--config', secretPath,
      '--workspace', '/does-not-exist',
    ]);

    expect(cli.code).toBe(2);
    expect(cli.stderr).toBe('beehexa-workflow-designer-mcp-config: invalid request or configuration.\n');
    expect(`${cli.stdout}${cli.stderr}`).not.toContain(secretPath);
  });

  test('[P1][3.5-CLI-010] unsupported named profiles stay unsupported on every requested platform', async () => {
    const api = await requireStory35();
    const entrypoint = resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint());
    for (const platform of [process.platform, process.platform === 'win32' ? 'linux' : 'win32'] as NodeJS.Platform[]) {
      const result = api.generateWorkflowDesignerMcpRegistration({
        clientId: 'claude-desktop',
        clientVersion: '0.154.0',
        scope: 'workspace',
        platform,
        launch: { command: process.execPath, args: [entrypoint], env: { ...PACKAGE_OWNED_ENV } },
      });
      expect(result).toMatchObject({
        status: 'unsupported',
        platform,
        diagnostics: [expect.objectContaining({ code: 'DESIGNER_MCP_CLIENT_UNSUPPORTED' })],
      });
      expect(result).not.toHaveProperty('configText');
    }
  });

  test('[P1][3.5-CLI-011] in-session Doctor reports exact initialized client facts in one text part and preserves stdout purity', async () => {
    const api = await requireStory35();
    const client = new RawStdioClient(process.execPath, [api.resolveWorkflowDesignerMcpStdioEntrypoint()]);
    liveClients.add(client);
    await client.initialize('generic-stdio', 'generic-stdio/v1');
  
    const first = await client.request('tools/call', { name: 'bwd_doctor', arguments: {} });
    const second = await client.request('tools/call', { name: 'bwd_doctor', arguments: {} });
    const baseline = await client.request('tools/call', { name: 'bwd_version_status', arguments: {} });
    const firstEnvelope = oneTextEnvelope(first, 'client-doctor');
    const secondEnvelope = oneTextEnvelope(second, 'client-doctor');
    oneTextEnvelope(baseline, 'version-status');
    const exitCode = await client.closeInputAndWait();
    liveClients.delete(client);
  
    expect(firstEnvelope).toEqual(secondEnvelope);
    expect(firstEnvelope.data).toMatchObject({
      clientId: 'generic-stdio',
      clientVersion: 'generic-stdio/v1',
      checks: expect.arrayContaining([
        expect.objectContaining({ id: 'client-compatibility', status: 'could-not-measure', observed: { reportedClientName: 'generic-stdio', resolvedClientId: 'generic-stdio', supportState: 'manual-unverified', protocolCompatible: true } }),
        expect.objectContaining({ id: 'protocol-negotiation', status: 'pass' }),
        expect.objectContaining({ id: 'workspace-access', status: 'pass' }),
        expect.objectContaining({ id: 'baseline-tool-call', status: 'pass' }),
      ]),
    });
    // ⛔ 13 ids in the SAME fixed order as the out-of-session report, on this path too. It emitted
    // 11, silently dropping `config-registration` and `clean-shutdown` — the two an in-session
    // Doctor genuinely cannot perform, which is a reason to report them unmeasurable, not to omit
    // them from a contract that says "on EVERY path".
    const inSessionChecks = (firstEnvelope.data as unknown as DoctorReport).checks;
    expect(inSessionChecks.map(check => check.id)).toEqual(EXPECTED_DOCTOR_CHECK_IDS);
    for (const id of ['config-registration', 'clean-shutdown', 'trace-baseline']) {
      const emitted = inSessionChecks.find(check => check.id === id)!;
      expect(emitted.status, id).toBe('could-not-measure');
      // Unmeasurable is only honest when it says WHY — the shape `trace-baseline` already used.
      expect(typeof emitted.observed?.['reason'], id).toBe('string');
      expect(emitted.diagnostics, id).toEqual([]);
    }
    // `protocol-negotiation` is the revision the transport ADMITTED, not an unconditional pass, and
    // `version-cohort` compares the generated constant, the installed manifest and the advertised
    // version — three separately produced values, rather than a constant against itself.
    expect(inSessionChecks.find(check => check.id === 'protocol-negotiation')?.observed)
      .toMatchObject({ negotiatedProtocolVersion: PROTOCOL_VERSION });
    const cohort = inSessionChecks.find(check => check.id === 'version-cohort')!;
    expect(cohort.status).toBe('pass');
    expect(cohort.observed).toMatchObject({
      packageVersion: expect.any(String),
      manifestVersion: expect.any(String),
      advertisedPackageVersion: expect.any(String),
    });
    expect(cohort.observed!['manifestVersion']).toBe(cohort.observed!['packageVersion']);
    expect(cohort.observed!['advertisedPackageVersion']).toBe(cohort.observed!['packageVersion']);
    // `docs-resources` reads the LIVE contract, so a resource dropped from it fails the check.
    expect(inSessionChecks.find(check => check.id === 'docs-resources')?.observed)
      .toMatchObject({ required: expect.any(Number), declared: expect.any(Number) });
    expect(encoder.encode(JSON.stringify(firstEnvelope)).byteLength).toBeLessThanOrEqual(1_048_576);
    expect(exitCode).toBe(0);
    expect(client.nonProtocolStdout).toEqual([]);
  });

  test('[P1][3.5-CLI-012] in-session Doctor resolves the free-form clientInfo.name real hosts send, and never FAILS on one it cannot place', async () => {
    const api = await requireStory35();
    /**
     * ⛔ `clientInfo.name` is a DISPLAY string. It was passed straight into the compatibility
     * matrix as if it were a `WorkflowDesignerMcpClientId`, so every genuine client — which sends
     * "Visual Studio Code", "claude-ai", "cursor-vscode" — missed the lookup, failed
     * `client-compatibility`, and made the whole report `unhealthy`. The only caller it worked for
     * was the out-of-session Doctor, which deliberately sends the registration's own clientId.
     */
    const cases = [
      { name: 'Visual Studio Code', resolved: 'vscode-copilot', status: 'pass' },
      { name: 'cursor-vscode', resolved: 'cursor', status: 'could-not-measure' },
      { name: 'claude-ai', resolved: 'claude-desktop', status: 'fail' },
      { name: 'Windsurf', resolved: 'windsurf', status: 'could-not-measure' },
    ] as const;
    for (const { name, resolved, status } of cases) {
      const client = new RawStdioClient(process.execPath, [api.resolveWorkflowDesignerMcpStdioEntrypoint()]);
      liveClients.add(client);
      await client.initialize(name, '1.140.0');
      const report = oneTextEnvelope(
        await client.request('tools/call', { name: 'bwd_doctor', arguments: {} }),
        'client-doctor',
      ).data as unknown as DoctorReport;
      expect(await client.closeInputAndWait()).toBe(0);
      liveClients.delete(client);

      const compatibility = report.checks.find(check => check.id === 'client-compatibility')!;
      expect(compatibility.observed, name).toMatchObject({
        reportedClientName: name,
        resolvedClientId: resolved,
      });
      expect(compatibility.status, name).toBe(status);
    }

    // A name that matches NOTHING is absence of evidence about the host, not evidence against it.
    const unknown = new RawStdioClient(process.execPath, [api.resolveWorkflowDesignerMcpStdioEntrypoint()]);
    liveClients.add(unknown);
    await unknown.initialize('Some Brand New Agent', '0.1.0');
    const unknownReport = oneTextEnvelope(
      await unknown.request('tools/call', { name: 'bwd_doctor', arguments: {} }),
      'client-doctor',
    ).data as unknown as DoctorReport;
    expect(await unknown.closeInputAndWait()).toBe(0);
    liveClients.delete(unknown);

    const unknownCheck = unknownReport.checks.find(check => check.id === 'client-compatibility')!;
    expect(unknownCheck.status).toBe('could-not-measure');
    expect(unknownCheck.diagnostics).toEqual([]);
    expect(unknownReport.status).toBe('could-not-measure');
  });

  test('[P1][3.5-CLI-013] a TOML registration carrying U+007F round-trips through the parser that reads it back', async () => {
    const api = await requireStory35();
    /**
     * ⛔ `JSON.stringify` is not a TOML basic string. TOML forbids unescaped DEL; JSON passes it
     * through raw — so the generated config was one `smol-toml` refuses to parse, and the only
     * place that surfaced was the install's read-back verification, as a generic invalid-config
     * error about bytes this package wrote itself.
     */
    /**
     * ⛔ THE VERSION IS DERIVED, NOT TYPED. It was the literal `'0.154.0'`, which was harmless only
     * while `codex` was `manual` and generation ignored the cohort. Now that `codex` is `supported`,
     * a version outside its probed evidence is correctly refused as untested — so a hard-coded
     * literal here would be asserting the DEL fix on a registration that no longer carries config
     * text at all. Reading the cohort off the profile makes this test follow the evidence.
     */
    const codexProfile = profileFor(api, 'codex');
    const codexVersion = codexProfile.evidence[0]!.clientVersion;
    expect(codexVersion).toMatch(/^\d+\.\d+\.\d+$/u);
    const registration = api.generateWorkflowDesignerMcpRegistration({
      clientId: 'codex',
      clientVersion: codexVersion,
      scope: 'workspace',
      platform: process.platform,
      launch: {
        command: process.execPath,
        args: [resolve(api.resolveWorkflowDesignerMcpStdioEntrypoint())],
        // `cwd` is the one launch field a caller may set freely — `isPackageOwnedLaunch` pins the
        // command, the args and the env, so it is also the only one that can carry a DEL here.
        cwd: 'C:\\with\u007fdel',
        env: { ...PACKAGE_OWNED_ENV },
      },
    });

    expect(registration.status).toBe('supported');
    expect(registration.evidenceId).toBe(codexProfile.evidence[0]!.evidenceId);
    expect(registration.configText).toBeTypeOf('string');
    expect(registration.configText).not.toContain('\u007f');
    const reparsed = parseToml(registration.configText!) as Row;
    const entry = (reparsed['mcp_servers'] as Row)[SERVER_NAME] as Row;
    expect(entry['cwd']).toBe('C:\\with\u007fdel');

    /**
     * ⛔ AND THROUGH THE INSTALLER, which is where the DEL bug actually surfaced: the generator's
     * own bytes failed the install's read-back verification as a generic invalid-config error. That
     * path was unreachable while `codex` was `manual` (install admits `supported` only), so this
     * test could only ever check the renderer in isolation. Now it checks the round trip that
     * reported the bug.
     */
    const root = await temporaryRoot();
    const targetPath = join(root, 'config.toml');
    const result = await api.installWorkflowDesignerMcpRegistration({
      registration,
      targetPath,
      expectedTargetSha256: 'absent',
    });
    expect(result).toMatchObject({ status: 'installed', action: 'created', diagnostics: [] });
    const written = parseToml(await readFile(targetPath, 'utf8')) as Row;
    expect(((written['mcp_servers'] as Row)[SERVER_NAME] as Row)['cwd']).toBe('C:\\with\u007fdel');
  });

  test('[P1][3.5-CLI-014] the config CLI\'s top-level failure emits a diagnostic of the SAME shape as every other one on the wire', async () => {
    const api = await requireStory35();
    // It hand-rolled `{ schemaVersion, code, safeMessage }`, so a consumer parsing the CLI's JSON
    // met a differently shaped record at exactly the moment something had gone wrong.
    const cli = await runCli(api.resolveWorkflowDesignerMcpConfigCliEntrypoint(), ['not-a-command']);

    expect(cli.code).toBe(2);
    const emitted = JSON.parse(cli.stdout) as Readonly<{ diagnostics: readonly Row[] }>;
    expect(emitted.diagnostics).toHaveLength(1);
    expect(emitted.diagnostics[0]).toEqual({
      schemaVersion: 1,
      id: 'designer:mcp:designer-mcp-client-config-invalid',
      code: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID',
      severity: 'error',
      phase: 'compatibility',
      workflowPath: [],
      safeMessage: expect.any(String),
      safeDetails: { reason: 'config-cli-request-invalid' },
      topicId: 'host-integration',
    });
  });

  test('[P1][3.5-CLI-015] the Doctor probe buffer is bounded by the same ceiling as the transport it talks to', async () => {
    const api = await requireStory35();
    // Every other byte path here is bounded (`maximumLineBytes`, `maxClientConfigBytes`); the
    // Doctor child's stdout accumulator was not, and Doctor runs against an untrusted config.
    const mcp = await import(MCP_SPECIFIER) as Readonly<{
      WORKFLOW_DESIGNER_MCP_DOCTOR_MAX_BUFFER_CHARS: number;
      workflowDesignerMcpContract: Readonly<{ limits: Readonly<{ closeTransportAboveBytes: number }> }>;
    }>;
    expect(mcp.WORKFLOW_DESIGNER_MCP_DOCTOR_MAX_BUFFER_CHARS)
      .toBe(mcp.workflowDesignerMcpContract.limits.closeTransportAboveBytes);
    expect(api.workflowDesignerMcpContract).toBeDefined();
  });
});
