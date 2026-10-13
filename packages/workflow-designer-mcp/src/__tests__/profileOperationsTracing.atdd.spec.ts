import {
  DESIGNER_PROFILE_LIMITS,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
} from '@beehexa/workflow-designer-profile';
import {
  compile,
  createDesignerConnectivityTraceTargetNotFoundDiagnostic,
  createDesignerNodeTraceTargetNotFoundDiagnostic,
} from '@beehexa/workflow-designer-core';
import { afterEach, describe, expect, test } from 'vitest';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';

type Row = Readonly<Record<string, unknown>>;
type JsonRpcResponse = Readonly<{
  jsonrpc: '2.0';
  id: number | null;
  result?: Row;
  error?: Readonly<{ code: number; message: string; data?: unknown }>;
}>;
type McpTool = Readonly<{ name: string; description: string; inputSchema: Row }>;
type Story34Contract = Readonly<{
  tools: readonly McpTool[];
  resources: readonly Readonly<{ uri: string }> [];
  prompts: readonly Readonly<{ name: string }> [];
  canonicalOperations: Readonly<{
    prepareProfileImport: typeof prepareDesignerProfileYamlImport;
    exportProfileYaml: typeof exportDesignerProfileYaml;
    compile: typeof compile;
  }>;
  limits: Readonly<{
    maxTextArgumentBytes: number;
    maxProfileYamlBytes: number;
    maxDiagnostics: number;
    closeTransportAboveBytes: number;
  }>;
}>;
type McpPublicApi = Readonly<{
  workflowDesignerMcpContract: Story34Contract;
  resolveWorkflowDesignerMcpStdioEntrypoint: () => string;
}>;
type DocsPublicApi = Readonly<{
  canonicalTopicDocuments: readonly Readonly<{ id: string; version: string }> [];
  canonicalDiagnosticCatalog: readonly Readonly<{ code: string; topicId: string }> [];
}>;
type SceneNode = Readonly<{
  id: string;
  workflowPath: readonly string[];
  sourceStep: Row;
  classification: Row;
  classificationTrace?: Row;
}>;
type SceneRoute = Readonly<{
  id: string;
  workflowPath: readonly string[];
  source: Readonly<{ id: string }>;
  target: Readonly<{ id: string }>;
  connectionAppearance: Row;
  connectionTrace: Row;
}>;
type CompileResult = Readonly<{
  ok: boolean;
  scene?: Readonly<{ nodes: readonly SceneNode[]; routes: readonly SceneRoute[] }>;
  diagnostics: readonly Row[];
}>;
type PublicCompile = (input: Readonly<{
  profile: Row;
  workflow: Row;
  design: Row;
  registrations: readonly Row[];
}>) => Promise<CompileResult>;

const MCP_SPECIFIER = '@beehexa/workflow-designer-mcp';
const DOCS_SPECIFIER = '@beehexa/workflow-designer-docs';
const MISSING_PUBLIC_CONTRACT =
  'Missing public Story 3.4 contract: profile validation, migration, and tracing';
const STORY_TOOLS = Object.freeze([
  'bwd_migrate_profile',
  'bwd_trace_connectivity',
  'bwd_trace_node_rule',
  'bwd_validate_profile',
]);
const EXPECTED_TOOL_NAMES = Object.freeze([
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
const EXPECTED_RESOURCE_URIS = Object.freeze([
  'bwd://catalog/diagnostics',
  'bwd://catalog/documentation',
  'bwd://examples/profiles',
  'bwd://guidelines',
  // The generated self-describing catalogue (`tools/bundle-designer-knowledge.mjs`).
  'bwd://index',
  'bwd://schema/designer-profile',
  'bwd://status/version',
]);
const profileYamlSchema = Object.freeze({
  type: 'string',
  minLength: 1,
  description: 'Designer Profile YAML measured as UTF-8 bytes by DesignerLimits/v1.',
});
const traceIdentitySchema = Object.freeze({
  type: 'string',
  minLength: 1,
  maxLength: DESIGNER_PROFILE_LIMITS.maxStringLength,
});
const pathSchema = Object.freeze({
  type: 'array',
  items: traceIdentitySchema,
  minItems: 1,
  maxItems: DESIGNER_PROFILE_LIMITS.maxDepth,
});
const EXPECTED_STORY_SCHEMAS = Object.freeze({
  bwd_migrate_profile: {
    type: 'object',
    properties: { profileYaml: profileYamlSchema },
    required: ['profileYaml'],
    additionalProperties: false,
  },
  bwd_trace_connectivity: {
    type: 'object',
    properties: {
      profileYaml: profileYamlSchema,
      workflow: { type: 'object' },
      connection: {
        type: 'object',
        properties: {
          workflowPath: pathSchema,
          sourceStepIdentity: traceIdentitySchema,
          targetStepIdentity: traceIdentitySchema,
          routeId: traceIdentitySchema,
        },
        required: ['workflowPath', 'sourceStepIdentity', 'targetStepIdentity'],
        additionalProperties: false,
      },
    },
    required: ['profileYaml', 'workflow', 'connection'],
    additionalProperties: false,
  },
  bwd_trace_node_rule: {
    type: 'object',
    properties: {
      profileYaml: profileYamlSchema,
      workflow: { type: 'object' },
      step: {
        type: 'object',
        properties: {
          workflowPath: pathSchema,
          stepIdentity: traceIdentitySchema,
        },
        required: ['workflowPath', 'stepIdentity'],
        additionalProperties: false,
      },
    },
    required: ['profileYaml', 'workflow', 'step'],
    additionalProperties: false,
  },
  bwd_validate_profile: {
    type: 'object',
    properties: { profileYaml: profileYamlSchema },
    required: ['profileYaml'],
    additionalProperties: false,
  },
} satisfies Readonly<Record<string, Row>>);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const compilePublic = compile as unknown as PublicCompile;

const loadMcpPublicApi = async (): Promise<McpPublicApi> =>
  (await import(/* @vite-ignore */ MCP_SPECIFIER)) as unknown as McpPublicApi;
const loadDocsPublicApi = async (): Promise<DocsPublicApi> =>
  (await import(/* @vite-ignore */ DOCS_SPECIFIER)) as unknown as DocsPublicApi;

const requireStory34 = async (): Promise<Readonly<{ mcp: McpPublicApi; docs: DocsPublicApi }>> => {
  const mcp = await loadMcpPublicApi();
  const docs = await loadDocsPublicApi();
  const contract = mcp.workflowDesignerMcpContract;
  const names = contract?.tools?.map(tool => tool.name) ?? [];
  const complete = STORY_TOOLS.every(name => names.includes(name))
    && contract?.limits?.maxProfileYamlBytes === DESIGNER_PROFILE_LIMITS.maxYamlBytes;
  if (!complete) throw new Error(MISSING_PUBLIC_CONTRACT);
  return { mcp, docs };
};

const expectDeeplyFrozen = (value: unknown, seen = new Set<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value as Record<string, unknown>)) {
    expectDeeplyFrozen(nested, seen);
  }
};

class RawStdioClient {
  readonly child: ChildProcessWithoutNullStreams;
  readonly stdoutMessages: unknown[] = [];
  readonly nonProtocolStdout: string[] = [];
  private nextId = 1;
  private stdoutBuffer = '';
  private readonly pending = new Map<number, (response: JsonRpcResponse) => void>();

  constructor(entrypoint: string) {
    this.child = spawn(process.execPath, [entrypoint], {
      cwd: process.cwd(),
      env: { ...process.env },
      stdio: 'pipe',
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.acceptStdout(String(chunk)));
  }

  request(method: string, params: Row = {}): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    const response = new Promise<JsonRpcResponse>(resolve => this.pending.set(id, resolve));
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return response;
  }

  notify(method: string, params: Row = {}): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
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
    const resolve = this.pending.get(response.id);
    if (resolve === undefined) return;
    this.pending.delete(response.id);
    resolve(response);
  }
}

const liveClients = new Set<RawStdioClient>();
const startInitializedServer = async (): Promise<Readonly<{
  client: RawStdioClient;
  mcp: McpPublicApi;
  docs: DocsPublicApi;
}>> => {
  const { mcp, docs } = await requireStory34();
  const client = new RawStdioClient(mcp.resolveWorkflowDesignerMcpStdioEntrypoint());
  liveClients.add(client);
  const initialized = await client.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'story-3-4-atdd', version: '1.0.0' },
  });
  expect(initialized.error).toBeUndefined();
  client.notify('notifications/initialized');
  return { client, mcp, docs };
};

const resultOf = (response: JsonRpcResponse): Row => response.result ?? {};
const inspectTextResult = (response: JsonRpcResponse): Readonly<{ result: Row; text: string }> => {
  const result = resultOf(response);
  const content = (result.content ?? []) as readonly Readonly<{ type: string; text?: string }>[];
  expect(response.error).toBeUndefined();
  expect(content).toEqual([{ type: 'text', text: expect.any(String) }]);
  expect(result).not.toHaveProperty('structuredContent');
  expect(result.isError).toBe(false);
  return { result, text: content[0]!.text! };
};
const parseEnvelope = (text: string): Row => JSON.parse(text) as Row;
const inspectDomainError = (response: JsonRpcResponse): Row => {
  const result = resultOf(response);
  const content = result.content as readonly Readonly<{ type: string; text: string }>[];
  expect(response.error).toBeUndefined();
  expect(content).toEqual([{ type: 'text', text: expect.any(String) }]);
  expect(result.isError).toBe(true);
  expect(result).not.toHaveProperty('structuredContent');
  return parseEnvelope(content[0]!.text);
};
const callTool = (client: RawStdioClient, name: string, arguments_: Row): Promise<JsonRpcResponse> =>
  client.request('tools/call', { name, arguments: arguments_ });
const successfulData = (response: JsonRpcResponse, kind: string): Readonly<{ text: string; data: Row }> => {
  const inspected = inspectTextResult(response);
  const envelope = parseEnvelope(inspected.text);
  expect(envelope).toMatchObject({ schemaVersion: 1, ok: true, kind });
  return { text: inspected.text, data: envelope.data as Row };
};

const shape = (geometry: 'rectangle' | 'hexagon' | 'diamond'): Row => ({
  geometry,
  sizing: { mode: 'fixed', width: 260, height: 76 },
});
const nodeRule = (id: string, priority: number, matcher: Row, shapeId: string): Row => ({
  id,
  enabled: true,
  priority,
  matcher,
  result: { shapeId },
  description: `Story 3.4 node rule ${id}`,
});
const jsonataRule = (id: string, priority: number, expression: string): Row => ({
  id,
  enabled: true,
  priority,
  classifier: { language: 'jsonata', expression },
  description: `Story 3.4 JSONata rule ${id}`,
});
const appearance = (color: string): Row => ({
  color,
  edge: { path: 'orthogonal', stroke: 'dash-dot' },
  marker: { form: 'closed-triangle', placement: 'end' },
  sourceHandle: { form: 'pill' },
  targetHandle: { form: 'triangle' },
});
const connectivityRule = (id: string, priority: number, selector: Row, ruleAppearance: Row): Row => ({
  id,
  enabled: true,
  priority,
  selector,
  appearance: ruleAppearance,
  description: `Story 3.4 connectivity rule ${id}`,
});
const profile = (
  nodeRules: readonly Row[] = [],
  connectivityRules: readonly Row[] = [],
): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-3-4-atdd', name: 'Story 3.4 ATDD' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: shape('rectangle'),
    unknown: shape('rectangle'),
    action: shape('hexagon'),
    alternate: shape('diamond'),
    source: shape('hexagon'),
    target: shape('diamond'),
  },
  nodeRules,
  connectivityRules,
  canvas: {},
  sampleWorkflows: [],
});
const nodeWorkflow: Row = {
  id: 'trace-preview',
  key: 'trace-preview-key',
  name: 'Trace preview',
  routingFamily: 'hexasync',
  steps: [{ id: 'start', type: 'TASK', provider: 'hexasync', rootStep: true }],
};
const nestedDelimiterWorkflow: Row = {
  id: 'trace|root,[]',
  name: 'Nested delimiter trace preview',
  steps: [{ id: 'root-step', type: 'CONTAINER', rootStep: true }],
  subWorkflows: [{
    id: 'child|workflow,[]',
    name: 'Nested child',
    steps: [{ id: 'nested|step,[]', type: 'TASK', rootStep: true }],
  }],
};
const connectionWorkflow: Row = {
  id: 'trace-preview',
  name: 'Connection trace preview',
  steps: [
    { id: 'source', type: 'TASK', rootStep: true, next: 'target' },
    { id: 'target', type: 'TASK' },
  ],
};
const duplicateConnectionWorkflow: Row = {
  id: 'trace-preview',
  name: 'Connection fallback preview',
  steps: [
    { id: 'source', type: 'TASK', rootStep: true, next: { if: '{{ accepted }}', then: 'target', else: 'target' } },
    { id: 'target', type: 'TASK' },
  ],
};
const compileInput = (designerProfile: Row, workflow: Row) => {
  const rootIdentity = typeof workflow.id === 'string'
    ? workflow.id
    : typeof workflow.key === 'string'
      ? workflow.key
      : 'trace-preview';
  return {
    profile: designerProfile,
    workflow,
    design: { schemaVersion: 1, workflowPath: [rootIdentity], nodes: {}, edges: {} },
    registrations: [{
      hostId: 'workflow-designer-mcp',
      routeId: rootIdentity,
      protocolVersion: 1,
      adapter: { id: 'workflow-designer-mcp', protocolVersion: 1, capabilities: [] },
    }],
  };
};
const canonicalYaml = (designerProfile: Row): string => decoder.decode(exportDesignerProfileYaml(designerProfile));
const requirePreparedProfile = (yaml: string): Row => {
  const prepared = prepareDesignerProfileYamlImport(encoder.encode(yaml));
  expect(prepared.ok).toBe(true);
  if (!prepared.ok) throw new Error('Expected valid prepared profile fixture');
  return prepared.preview.profile as unknown as Row;
};
const requireScene = (result: CompileResult): NonNullable<CompileResult['scene']> => {
  expect(result.ok).toBe(true);
  expect(result.scene).toBeDefined();
  if (result.scene === undefined) throw new Error('Expected compiled scene');
  return result.scene;
};
const sourceIdentity = (node: SceneNode): string | undefined => {
  const id = node.sourceStep.id;
  return typeof id === 'string' ? id : undefined;
};
const diagnosticSourceIdentity = (diagnostic: Row): string | undefined => {
  const value = diagnostic.sourceStepIdentity;
  return typeof value === 'string' ? value : undefined;
};
const diagnosticRouteId = (diagnostic: Row): string | undefined => {
  const value = diagnostic.routeId;
  return typeof value === 'string' ? value : undefined;
};
const topicRef = (docs: DocsPublicApi, id: string): Row => {
  const topic = docs.canonicalTopicDocuments.find(candidate => candidate.id === id);
  expect(topic).toBeDefined();
  if (topic === undefined) throw new Error(`Missing canonical topic ${id}`);
  return { id: topic.id, version: topic.version };
};
const padYamlToExactBytes = (yaml: string, bytes: number): string => {
  const prefix = `${yaml.trimEnd()}\n#`;
  const used = encoder.encode(prefix).byteLength;
  if (used > bytes) throw new RangeError('Fixture YAML exceeds requested byte length.');
  const padded = `${prefix}${'x'.repeat(bytes - used)}`;
  expect(encoder.encode(padded).byteLength).toBe(bytes);
  return padded;
};

const multiNodeProfile = (): Row => profile([
  nodeRule('lower-priority', 40, { id: 'start' }, 'alternate'),
  nodeRule('zeta-winner', 50, { id: 'start', type: 'TASK' }, 'action'),
  nodeRule('alpha-later', 50, { id: 'start', type: 'TASK' }, 'alternate'),
]);
const connectionProfile = (rules: readonly Row[]): Row => profile([
  nodeRule('source-shape', 10, { id: 'source' }, 'source'),
  nodeRule('target-shape', 10, { id: 'target' }, 'target'),
], rules);

const versionStatus = async (client: RawStdioClient): Promise<string> =>
  inspectTextResult(await callTool(client, 'bwd_version_status', {})).text;

afterEach(async () => {
  await Promise.all(Array.from(liveClients, client => client.dispose()));
  liveClients.clear();
});

describe('Story 3.4 — validate, migrate, and trace profiles through MCP (ATDD)', () => {
  test('[P1] 3.4-API-001 publishes exact immutable protocol schemas and limits', async () => {
    const { mcp } = await requireStory34();
    const contract = mcp.workflowDesignerMcpContract;
    expect(contract.tools.map(tool => tool.name)).toEqual(EXPECTED_TOOL_NAMES);
    expect(Object.fromEntries(
      contract.tools.filter(tool => STORY_TOOLS.includes(tool.name)).map(tool => [tool.name, tool.inputSchema]),
    )).toEqual(EXPECTED_STORY_SCHEMAS);
    expect(contract.resources.map(resource => resource.uri))
      .toEqual(expect.arrayContaining([...EXPECTED_RESOURCE_URIS]));
    // Story 4.6 grew the prompt catalog from one to eight; `bwd_onboarding` keeps its name and shape.
    expect(contract.prompts.map(prompt => prompt.name)).toContain('bwd_onboarding');
    expect(contract.prompts).toHaveLength(8);
    expect(contract.limits).toMatchObject({
      maxTextArgumentBytes: 1_048_576,
      maxProfileYamlBytes: DESIGNER_PROFILE_LIMITS.maxYamlBytes,
      maxDiagnostics: 4_096,
      closeTransportAboveBytes: 10_485_760,
    });
    expectDeeplyFrozen(contract);
  });

  // RED activation: enable when validation delegates to the canonical prepare boundary.
  test('[P1] 3.4-CLI-002 validates v1 profiles with canonical deterministic one-text output', async () => {
    const { client } = await startInitializedServer();
    const yaml = canonicalYaml(profile());
    const expected = prepareDesignerProfileYamlImport(encoder.encode(yaml));
    expect(expected.ok).toBe(true);
    if (!expected.ok) throw new Error('Expected valid v1 fixture');
    const first = successfulData(await callTool(client, 'bwd_validate_profile', { profileYaml: yaml }), 'profile-validation');
    const second = successfulData(await callTool(client, 'bwd_validate_profile', { profileYaml: yaml }), 'profile-validation');
    expect(first.data).toEqual({
      sourceSchemaVersion: expected.preview.sourceSchemaVersion,
      targetSchemaVersion: expected.preview.targetSchemaVersion,
      migrationRequired: false,
      diagnostics: expected.diagnostics,
    });
    expect(second.text).toBe(first.text);
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable when profile domain failures remain distinct from JSON-RPC invalid params.
  test('[P1] 3.4-CLI-003 preserves exact invalid profile diagnostics, invalid params, and session health', async () => {
    const { client } = await startInitializedServer();
    for (const profileYaml of ['schemaVersion: [', 'schemaVersion: 999\nmetadata: {}\n']) {
      const expected = prepareDesignerProfileYamlImport(encoder.encode(profileYaml));
      expect(expected.ok).toBe(false);
      if (expected.ok) throw new Error('Expected invalid profile fixture');
      expect(inspectDomainError(await callTool(client, 'bwd_validate_profile', { profileYaml }))).toEqual({
        schemaVersion: 1,
        ok: false,
        kind: 'domain-error',
        diagnostics: expected.diagnostics,
      });
    }
    for (const invalid of [
      {},
      { profileYaml: 42 },
      { profileYaml: '' },
      { profileYaml: 'schemaVersion: 1', extra: true },
    ]) {
      const response = await callTool(client, 'bwd_validate_profile', invalid);
      expect(response.result).toBeUndefined();
      expect(response.error).toEqual(expect.objectContaining({ code: -32602 }));
    }
    expect(parseEnvelope(await versionStatus(client))).toMatchObject({ ok: true, kind: 'version-status' });
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable when v0 migration returns canonical YAML without activation or mutation.
  test('[P1] 3.4-CLI-004 dry-runs supported v0 migration without changing server status or caller data', async () => {
    const { client } = await startInitializedServer();
    const v0Yaml = [
      'schemaVersion: 0',
      'id: legacy-story-3-4',
      'name: Legacy Story 3.4',
      'activeThemeId: light',
      'themes: {}',
      'tokens: {}',
      'shapes: {}',
      'nodeRules: []',
      'connectivityRules: []',
      'canvas: {}',
      'sampleWorkflows: []',
      '',
    ].join('\n');
    const source = { profileYaml: v0Yaml };
    const before = JSON.stringify(source);
    const expected = prepareDesignerProfileYamlImport(encoder.encode(v0Yaml));
    expect(expected.ok).toBe(true);
    if (!expected.ok) throw new Error('Expected supported v0 fixture');
    const expectedYaml = decoder.decode(exportDesignerProfileYaml(expected.preview.profile));
    const statusBefore = await versionStatus(client);
    const validation = successfulData(
      await callTool(client, 'bwd_validate_profile', source),
      'profile-validation',
    );
    expect(validation.data).toEqual({
      sourceSchemaVersion: 0,
      targetSchemaVersion: 1,
      migrationRequired: true,
      diagnostics: expected.diagnostics,
    });
    const first = successfulData(await callTool(client, 'bwd_migrate_profile', source), 'profile-migration');
    const second = successfulData(await callTool(client, 'bwd_migrate_profile', source), 'profile-migration');
    expect(first.data).toEqual({
      sourceSchemaVersion: 0,
      targetSchemaVersion: 1,
      migrated: true,
      canonicalYaml: expectedYaml,
      diagnostics: expected.diagnostics,
    });
    expect(second.text).toBe(first.text);
    expect(await versionStatus(client)).toBe(statusBefore);
    expect(JSON.stringify(source)).toBe(before);
    expect(Object.keys(source)).toEqual(['profileYaml']);
  });

  // RED activation: enable when profile YAML is bounded by canonical UTF-8 bytes, not character count.
  test('[P0] 3.4-CLI-005 admits exact maxYamlBytes and rejects maximum-plus-one canonically', async () => {
    const { client } = await startInitializedServer();
    const exact = padYamlToExactBytes(canonicalYaml(profile()), DESIGNER_PROFILE_LIMITS.maxYamlBytes);
    const exactExpected = prepareDesignerProfileYamlImport(encoder.encode(exact));
    expect(exactExpected.ok).toBe(true);
    const exactResult = successfulData(
      await callTool(client, 'bwd_validate_profile', { profileYaml: exact }),
      'profile-validation',
    );
    expect(exactResult.data.diagnostics).toEqual(exactExpected.diagnostics);

    const over = `${exact}x`;
    const overExpected = prepareDesignerProfileYamlImport(encoder.encode(over));
    expect(overExpected.ok).toBe(false);
    if (overExpected.ok) throw new Error('Expected maximum-plus-one profile failure');
    const failure = inspectDomainError(await callTool(client, 'bwd_validate_profile', { profileYaml: over }));
    expect(failure.diagnostics).toEqual(overExpected.diagnostics);
    expect((failure.diagnostics as readonly Row[]).map(diagnostic => diagnostic.code)).toEqual([
      'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
    ]);
    expect((failure.diagnostics as readonly Row[]).length).toBeLessThanOrEqual(4_096);
    expect(parseEnvelope(await versionStatus(client))).toMatchObject({ ok: true, kind: 'version-status' });
  });

  // RED activation: enable when the compiler owns complete node match/winner provenance.
  test('[P1] 3.4-CLI-006 returns exact compiler-owned node multi-match trace and topic linkage', async () => {
    const { client, docs } = await startInitializedServer();
    const yaml = canonicalYaml(multiNodeProfile());
    const compiled = await compilePublic(compileInput(requirePreparedProfile(yaml), nodeWorkflow));
    const node = requireScene(compiled).nodes.find(candidate => sourceIdentity(candidate) === 'start');
    expect(node?.classificationTrace).toBeDefined();
    if (node?.classificationTrace === undefined) throw new Error('Expected compiler-owned classification trace');
    const step = { workflowPath: ['trace-preview'], stepIdentity: 'start' };
    const response = successfulData(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: yaml,
      workflow: nodeWorkflow,
      step,
    }), 'node-rule-trace');
    expect(response.data).toEqual({
      query: step,
      classification: node.classification,
      trace: node.classificationTrace,
      diagnostics: compiled.diagnostics.filter(diagnostic => diagnosticSourceIdentity(diagnostic) === 'start'),
      topic: topicRef(docs, 'node-rules'),
    });
    expect((node.classificationTrace.matches as readonly Row[]).map(match => match.ruleId)).toEqual([
      'zeta-winner',
      'alpha-later',
      'lower-priority',
    ]);
    expect(node.classificationTrace.winner).toEqual((node.classificationTrace.matches as readonly Row[])[0]);
    expect(node.classificationTrace.fallback).toBeNull();

    const nestedYaml = canonicalYaml(profile([
      nodeRule('delimiter-child', 100, { id: 'nested|step,[]' }, 'action'),
    ]));
    const nestedCompiled = await compilePublic(
      compileInput(requirePreparedProfile(nestedYaml), nestedDelimiterWorkflow),
    );
    const nestedPath = ['trace|root,[]', 'child|workflow,[]'];
    const nestedNode = requireScene(nestedCompiled).nodes.find(candidate => (
      candidate.id === 'nested|step,[]'
      && JSON.stringify(candidate.workflowPath) === JSON.stringify(nestedPath)
    ));
    expect(nestedNode?.classificationTrace).toBeDefined();
    if (nestedNode?.classificationTrace === undefined) {
      throw new Error('Expected nested delimiter-bearing compiler trace');
    }
    const nestedResult = successfulData(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: nestedYaml,
      workflow: nestedDelimiterWorkflow,
      step: { workflowPath: nestedPath, stepIdentity: 'nested|step,[]' },
    }), 'node-rule-trace');
    expect(nestedResult.data).toEqual({
      query: { workflowPath: nestedPath, stepIdentity: 'nested|step,[]' },
      classification: nestedNode.classification,
      trace: nestedNode.classificationTrace,
      diagnostics: nestedCompiled.diagnostics.filter(diagnostic => (
        diagnosticSourceIdentity(diagnostic) === 'nested|step,[]'
      )),
      topic: topicRef(docs, 'node-rules'),
    });
  });

  // RED activation: enable when default fallback and missing node diagnostics are canonical.
  test('[P1] 3.4-CLI-007 traces node no-match fallback and exact missing-target domain errors', async () => {
    const { client, docs } = await startInitializedServer();
    const yaml = canonicalYaml(profile([nodeRule('other-only', 100, { id: 'other' }, 'action')]));
    const compiled = await compilePublic(compileInput(requirePreparedProfile(yaml), nodeWorkflow));
    const node = requireScene(compiled).nodes.find(candidate => sourceIdentity(candidate) === 'start');
    expect(node?.classificationTrace).toBeDefined();
    if (node?.classificationTrace === undefined) throw new Error('Expected compiler-owned classification trace');
    const result = successfulData(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: yaml,
      workflow: nodeWorkflow,
      step: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
    }), 'node-rule-trace');
    expect(result.data.classification).toEqual({ shapeId: 'default' });
    expect(result.data.trace).toEqual(node.classificationTrace);
    expect(node.classificationTrace).toMatchObject({
      matches: [],
      winner: null,
      fallback: { shapeId: 'default', reason: 'no-match' },
    });

    const missing = inspectDomainError(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: yaml,
      workflow: nodeWorkflow,
      step: { workflowPath: ['trace-preview'], stepIdentity: 'missing' },
    }));
    expect(missing).toMatchObject({ schemaVersion: 1, ok: false, kind: 'domain-error' });
    expect(missing.diagnostics).toEqual([
      createDesignerNodeTraceTargetNotFoundDiagnostic(['trace-preview'], 'missing'),
    ]);
    expect(docs.canonicalDiagnosticCatalog).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_NODE_TRACE_TARGET_NOT_FOUND',
      topicId: 'node-rules',
    }));
  });

  // RED activation: enable when dynamic node failure fallback is compiler-owned and unchanged.
  test('[P1] 3.4-CLI-008 returns unknown fallback with exact canonical dynamic diagnostics', async () => {
    const { client, docs } = await startInitializedServer();
    const evaluationWorkflow: Row = {
      ...nodeWorkflow,
      steps: [
        ...(nodeWorkflow.steps as readonly Row[]),
        ...Array.from({ length: 100 }, (_, index) => ({
          id: `dynamic-${index}`,
          name: `Dynamic ${index}`,
          source: { kind: 'task' },
        })),
      ],
    };
    const yaml = canonicalYaml(profile([jsonataRule('syntax-invalid', 100, '(')]));
    const compiled = await compilePublic(compileInput(requirePreparedProfile(yaml), evaluationWorkflow));
    const node = requireScene(compiled).nodes.find(candidate => sourceIdentity(candidate) === 'start');
    expect(node?.classificationTrace).toBeDefined();
    if (node?.classificationTrace === undefined) throw new Error('Expected compiler-owned classification trace');
    const result = successfulData(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: yaml,
      workflow: evaluationWorkflow,
      step: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
    }), 'node-rule-trace');
    expect(result.data).toEqual({
      query: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
      classification: node.classification,
      trace: node.classificationTrace,
      diagnostics: compiled.diagnostics.filter(diagnostic => diagnosticSourceIdentity(diagnostic) === 'start'),
      topic: topicRef(docs, 'node-rules'),
    });
    expect(result.data.classification).toEqual({ shapeId: 'unknown' });
    expect(result.data.trace).toMatchObject({
      winner: null,
      fallback: { shapeId: 'unknown', reason: 'invalid-rule' },
    });
    expect((result.data.diagnostics as readonly Row[]).map(diagnostic => diagnostic.code)).toContain(
      'DESIGNER_JSONATA_SYNTAX_INVALID',
    );

    const evaluationYaml = canonicalYaml(profile([
      jsonataRule('undeclared-shape', 100, '{"shapeId":"not-declared"}'),
    ]));
    const evaluationCompiled = await compilePublic(
      compileInput(requirePreparedProfile(evaluationYaml), evaluationWorkflow),
    );
    const evaluationNode = requireScene(evaluationCompiled).nodes.find(
      candidate => sourceIdentity(candidate) === 'start',
    );
    expect(evaluationNode?.classificationTrace).toBeDefined();
    if (evaluationNode?.classificationTrace === undefined) {
      throw new Error('Expected evaluation-failed compiler trace');
    }
    const evaluationResult = successfulData(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: evaluationYaml,
      workflow: evaluationWorkflow,
      step: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
    }), 'node-rule-trace');
    expect(evaluationResult.data).toEqual({
      query: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
      classification: evaluationNode.classification,
      trace: evaluationNode.classificationTrace,
      diagnostics: evaluationCompiled.diagnostics.filter(
        diagnostic => diagnosticSourceIdentity(diagnostic) === 'start',
      ),
      topic: topicRef(docs, 'node-rules'),
    });
    expect(evaluationResult.data.trace).toMatchObject({
      winner: null,
      fallback: { shapeId: 'unknown', reason: 'evaluation-failed' },
    });
    expect((evaluationResult.data.diagnostics as readonly Row[]).map(
      diagnostic => diagnostic.code,
    )).toContain('DESIGNER_JSONATA_OUTPUT_INVALID');
  });

  // RED activation: enable when connection tools project exact compiled route traces.
  test('[P1] 3.4-CLI-009 returns exact compiler-owned connection multi-match winner and appearance', async () => {
    const { client, docs } = await startInitializedServer();
    const designerProfile = connectionProfile([
      connectivityRule('lower-pair', 40, { sourceShapeId: 'source', targetShapeId: 'target' }, appearance('#64748b')),
      connectivityRule('source-only', 50, { sourceShapeId: 'source' }, appearance('#0f766e')),
      connectivityRule('zeta-winner', 50, { sourceShapeId: 'source', targetShapeId: 'target' }, appearance('#2563eb')),
      connectivityRule('alpha-later', 50, { sourceShapeId: 'source', targetShapeId: 'target' }, appearance('#be123c')),
    ]);
    const yaml = canonicalYaml(designerProfile);
    const compiled = await compilePublic(compileInput(requirePreparedProfile(yaml), connectionWorkflow));
    const route = requireScene(compiled).routes[0];
    expect(route).toBeDefined();
    if (route === undefined) throw new Error('Expected one compiled route');
    const connection = {
      workflowPath: ['trace-preview'],
      sourceStepIdentity: 'source',
      targetStepIdentity: 'target',
    };
    const result = successfulData(await callTool(client, 'bwd_trace_connectivity', {
      profileYaml: yaml,
      workflow: connectionWorkflow,
      connection,
    }), 'connectivity-trace');
    expect(result.data).toEqual({
      query: connection,
      connections: [{
        routeId: route.id,
        appearance: route.connectionAppearance,
        trace: route.connectionTrace,
        fallback: null,
      }],
      diagnostics: compiled.diagnostics.filter(diagnostic => (
        diagnosticRouteId(diagnostic) === route.id
        && JSON.stringify(diagnostic.workflowPath) === JSON.stringify(route.workflowPath)
      )),
      topic: topicRef(docs, 'connectivity'),
    });
    expect((route.connectionTrace.matches as readonly Row[]).map(match => match.ruleId)).toEqual([
      'zeta-winner',
      'alpha-later',
      'source-only',
      'lower-pair',
    ]);

  });

  // RED activation: enable when fallback routes and missing queries remain deterministic and canonical.
  test('[P1] 3.4-CLI-010 traces theme-default multiple routes in order and canonical missing targets', async () => {
    const { client, docs } = await startInitializedServer();
    const yaml = canonicalYaml(connectionProfile([
      connectivityRule('other-only', 100, { sourceShapeId: 'alternate' }, appearance('#dc2626')),
    ]));
    const compiled = await compilePublic(compileInput(requirePreparedProfile(yaml), duplicateConnectionWorkflow));
    const expectedRoutes = requireScene(compiled).routes.filter(route => (
      route.source.id === 'source' && route.target.id === 'target'
    ));
    expect(expectedRoutes.length).toBeGreaterThan(1);
    const connection = {
      workflowPath: ['trace-preview'],
      sourceStepIdentity: 'source',
      targetStepIdentity: 'target',
    };
    const result = successfulData(await callTool(client, 'bwd_trace_connectivity', {
      profileYaml: yaml,
      workflow: duplicateConnectionWorkflow,
      connection,
    }), 'connectivity-trace');
    expect(result.data.connections).toEqual(expectedRoutes.map(route => ({
      routeId: route.id,
      appearance: route.connectionAppearance,
      trace: route.connectionTrace,
      fallback: { source: 'theme-default', appearance: route.connectionAppearance },
    })));
    for (const route of expectedRoutes) {
      expect(route.connectionTrace).toMatchObject({ matches: [], winner: null });
    }

    const selectedRoute = expectedRoutes[1]!;
    const disambiguated = successfulData(await callTool(client, 'bwd_trace_connectivity', {
      profileYaml: yaml,
      workflow: duplicateConnectionWorkflow,
      connection: { ...connection, routeId: selectedRoute.id },
    }), 'connectivity-trace');
    expect(disambiguated.data.connections).toEqual([{
      routeId: selectedRoute.id,
      appearance: selectedRoute.connectionAppearance,
      trace: selectedRoute.connectionTrace,
      fallback: { source: 'theme-default', appearance: selectedRoute.connectionAppearance },
    }]);

    const missing = inspectDomainError(await callTool(client, 'bwd_trace_connectivity', {
      profileYaml: yaml,
      workflow: duplicateConnectionWorkflow,
      connection: { ...connection, targetStepIdentity: 'missing' },
    }));
    expect(missing.diagnostics).toEqual([
      createDesignerConnectivityTraceTargetNotFoundDiagnostic(
        ['trace-preview'],
        'source',
        'missing',
      ),
    ]);
    expect(docs.canonicalDiagnosticCatalog).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND',
      topicId: 'connectivity',
    }));
  });

  // RED activation: enable when nested schemas and canonical compile failures retain separate boundaries.
  test('[P1] 3.4-CLI-011 separates malformed trace params from canonical compile domain failures', async () => {
    const { client } = await startInitializedServer();
    const yaml = canonicalYaml(profile());
    const overUtf8Identity = 'é'.repeat(
      Math.floor(DESIGNER_PROFILE_LIMITS.maxStringLength / 2) + 1,
    );
    for (const invalidCall of [
      {
        name: 'bwd_trace_node_rule',
        arguments: { profileYaml: yaml, workflow: nodeWorkflow, step: { stepIdentity: 'start' } },
      },
      {
        name: 'bwd_trace_node_rule',
        arguments: { profileYaml: yaml, workflow: nodeWorkflow, step: { workflowPath: [], stepIdentity: 'start' } },
      },
      {
        name: 'bwd_trace_connectivity',
        arguments: {
          profileYaml: yaml,
          workflow: connectionWorkflow,
          connection: { workflowPath: ['trace-preview'], sourceStepIdentity: 'source' },
        },
      },
      {
        name: 'bwd_trace_connectivity',
        arguments: {
          profileYaml: yaml,
          workflow: connectionWorkflow,
          connection: {
            workflowPath: ['trace-preview'], sourceStepIdentity: 'source', targetStepIdentity: 'target', extra: true,
          },
        },
      },
      {
        name: 'bwd_trace_node_rule',
        arguments: {
          profileYaml: yaml,
          workflow: nodeWorkflow,
          step: {
            workflowPath: Array.from(
              { length: DESIGNER_PROFILE_LIMITS.maxDepth + 1 },
              (_, index) => `segment-${index}`,
            ),
            stepIdentity: 'start',
          },
        },
      },
      {
        name: 'bwd_trace_node_rule',
        arguments: {
          profileYaml: yaml,
          workflow: nodeWorkflow,
          step: { workflowPath: [overUtf8Identity], stepIdentity: 'start' },
        },
      },
      {
        name: 'bwd_trace_connectivity',
        arguments: {
          profileYaml: yaml,
          workflow: connectionWorkflow,
          connection: {
            workflowPath: ['trace-preview'],
            sourceStepIdentity: overUtf8Identity,
            targetStepIdentity: 'target',
          },
        },
      },
      {
        name: 'bwd_trace_connectivity',
        arguments: {
          profileYaml: yaml,
          workflow: connectionWorkflow,
          connection: {
            workflowPath: ['trace-preview'],
            sourceStepIdentity: 'source',
            targetStepIdentity: 'target',
            routeId: overUtf8Identity,
          },
        },
      },
      {
        name: 'bwd_trace_node_rule',
        arguments: {
          profileYaml: 'schemaVersion: [',
          workflow: [],
          step: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
        },
      },
    ]) {
      const response = await callTool(client, invalidCall.name, invalidCall.arguments);
      expect(response.result).toBeUndefined();
      expect(response.error).toEqual(expect.objectContaining({ code: -32602 }));
    }

    const exactIdentity = 'x'.repeat(DESIGNER_PROFILE_LIMITS.maxStringLength);
    const exactPath = [
      'trace-preview',
      ...Array.from(
        { length: DESIGNER_PROFILE_LIMITS.maxDepth - 1 },
        (_, index) => `nested-${index}`,
      ),
    ];
    expect(inspectDomainError(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: yaml,
      workflow: nodeWorkflow,
      step: { workflowPath: exactPath, stepIdentity: exactIdentity },
    })).diagnostics).toEqual([
      createDesignerNodeTraceTargetNotFoundDiagnostic(exactPath, exactIdentity),
    ]);

    const invalidWorkflow: Row = {
      id: 'trace-preview',
      name: 'Invalid duplicate identities',
      steps: [
        { id: 'duplicate', rootStep: true },
        { id: 'duplicate' },
      ],
    };
    const preparedProfile = requirePreparedProfile(yaml);
    const expected = await compilePublic(compileInput(preparedProfile, invalidWorkflow));
    expect(expected.ok).toBe(false);
    const failure = inspectDomainError(await callTool(client, 'bwd_trace_node_rule', {
      profileYaml: yaml,
      workflow: invalidWorkflow,
      step: { workflowPath: ['trace-preview'], stepIdentity: 'duplicate' },
    }));
    expect(failure.diagnostics).toEqual(expected.diagnostics);
    expect((failure.diagnostics as readonly Row[]).length).toBeLessThanOrEqual(4_096);
    expect(parseEnvelope(await versionStatus(client))).toMatchObject({ ok: true, kind: 'version-status' });
  });

  // RED activation: enable when production stdio bytes, framing, and shutdown are deterministic.
  test('[P1] 3.4-CLI-012 preserves repeated trace bytes, one-text framing, stdout purity, and clean shutdown', async () => {
    const { client } = await startInitializedServer();
    const yaml = canonicalYaml(multiNodeProfile());
    const arguments_ = {
      profileYaml: yaml,
      workflow: nodeWorkflow,
      step: { workflowPath: ['trace-preview'], stepIdentity: 'start' },
    };
    const first = inspectTextResult(await callTool(client, 'bwd_trace_node_rule', arguments_));
    const second = inspectTextResult(await callTool(client, 'bwd_trace_node_rule', arguments_));
    expect(second.text).toBe(first.text);
    expect(parseEnvelope(first.text)).toMatchObject({ schemaVersion: 1, ok: true, kind: 'node-rule-trace' });
    expect(client.stdoutMessages.every(message => (
      message !== null
      && typeof message === 'object'
      && (message as Row).jsonrpc === '2.0'
    ))).toBe(true);
    expect(client.nonProtocolStdout).toEqual([]);
    expect(await client.closeInputAndWait()).toBe(0);
    expect(client.nonProtocolStdout).toEqual([]);
  });
});
