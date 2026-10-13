import { DESIGNER_PROFILE_JSON_SCHEMA } from '@beehexa/workflow-designer-profile';
import { afterEach, describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

type JsonRpcId = number;
type JsonRpcResponse = Readonly<{
  jsonrpc: '2.0';
  id: JsonRpcId | null;
  result?: Readonly<Record<string, unknown>>;
  error?: Readonly<{ code: number; message: string; data?: unknown }>;
}>;

type McpTool = Readonly<{
  name: string;
  description: string;
  inputSchema: Readonly<Record<string, unknown>>;
}>;
type McpResource = Readonly<{
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}>;
type McpPrompt = Readonly<{
  name: string;
  description: string;
  arguments?: readonly Readonly<{ name: string; description: string; required?: boolean }>[];
}>;
type TopicDocument = Readonly<{
  id: string;
  version: string;
  relatedDiagnosticCodes: readonly string[];
}>;

type WorkflowDesignerMcpContract = Readonly<{
  server: Readonly<{
    machineId: 'beehexa-workflow-designer';
    displayName: 'Beehexa Workflow Designer';
    version: string;
    protocolVersion: string;
  }>;
  capabilities: Readonly<{
    tools: Readonly<Record<string, unknown>>;
    resources: Readonly<Record<string, unknown>>;
    prompts: Readonly<Record<string, unknown>>;
  }>;
  tools: readonly McpTool[];
  resources: readonly McpResource[];
  prompts: readonly McpPrompt[];
  canonicalDocumentation: Readonly<{
    topicDocuments: readonly TopicDocument[];
    canonicalHash: string;
    diagnosticCatalogVersion: number;
  }>;
  limits: Readonly<{
    maxTextArgumentBytes: number;
    maxDiagnostics: number;
    closeTransportAboveBytes: number;
  }>;
}>;

type McpPublicApi = Readonly<{
  WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION: string;
  workflowDesignerMcpContract: WorkflowDesignerMcpContract;
  resolveWorkflowDesignerMcpStdioEntrypoint: () => string;
}>;
type DocsPublicApi = Readonly<{
  canonicalTopicDocuments: readonly TopicDocument[];
  canonicalGuidelines: Readonly<{ canonicalHash: string }>;
  canonicalDiagnosticCatalogVersion: number;
  canonicalTopicNotFoundDiagnostic: Readonly<Record<string, unknown>>;
  CANONICAL_PROFILE_EXAMPLE_IDS: readonly string[];
  canonicalProfileExamples: readonly Readonly<{
    id: string;
    schemaPaths: readonly string[];
    relatedDiagnosticCodes: readonly string[];
    relatedTopicIds: readonly string[];
    topicIds: readonly string[];
  }>[];
}>;

const MCP_SPECIFIER: string = '@beehexa/workflow-designer-mcp';
const DOCS_SPECIFIER: string = '@beehexa/workflow-designer-docs';
const MISSING_PUBLIC_CONTRACT =
  'Missing public Story 3.2 contract: @beehexa/workflow-designer-mcp';
const REQUIRED_BASELINE_TOOLS = Object.freeze([
  'bwd_onboarding',
  'bwd_guidelines',
  'bwd_version_status',
]);

/** The eight advertised prompts, in the sorted order `prompts/list` must answer with. */
const EXPECTED_PROMPT_NAMES = Object.freeze([
  'bwd_onboarding',
  'bwd_recipe_connectivity',
  'bwd_recipe_content_template',
  'bwd_recipe_diagnostic_fix',
  'bwd_recipe_layout',
  'bwd_recipe_node_template',
  'bwd_recipe_semantic_tokens',
  'bwd_recipe_theme',
]);

const loadMcpPublicApi = async (): Promise<McpPublicApi> => {
  try {
    return (await import(/* @vite-ignore */ MCP_SPECIFIER)) as unknown as McpPublicApi;
  } catch {
    throw new Error(MISSING_PUBLIC_CONTRACT);
  }
};

const loadDocsPublicApi = async (): Promise<DocsPublicApi> =>
  (await import(/* @vite-ignore */ DOCS_SPECIFIER)) as unknown as DocsPublicApi;

const requirePublicApi = async (): Promise<McpPublicApi> => {
  const api = await loadMcpPublicApi();
  expect(api.workflowDesignerMcpContract, 'public MCP conformance contract').toBeTypeOf('object');
  expect(
    api.resolveWorkflowDesignerMcpStdioEntrypoint,
    'package-owned stdio executable resolver',
  ).toBeTypeOf('function');
  return api;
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
  readonly stderr: string[] = [];
  private nextId = 1;
  private stdoutBuffer = '';
  private readonly pending = new Map<JsonRpcId, (response: JsonRpcResponse) => void>();

  constructor(entrypoint: string) {
    this.child = spawn(process.execPath, [entrypoint], {
      cwd: process.cwd(),
      env: { ...process.env },
      stdio: 'pipe',
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.acceptStdout(String(chunk)));
    this.child.stderr.on('data', chunk => this.stderr.push(String(chunk)));
  }

  beginRequest(
    method: string,
    params: Readonly<Record<string, unknown>> = {},
  ): Readonly<{ id: JsonRpcId; response: Promise<JsonRpcResponse> }> {
    const id = this.nextId++;
    const response = new Promise<JsonRpcResponse>(resolve => this.pending.set(id, resolve));
    this.write({ jsonrpc: '2.0', id, method, params });
    return { id, response };
  }

  beginCancelledRequest(
    method: string,
    params: Readonly<Record<string, unknown>>,
  ): Readonly<{ id: JsonRpcId; response: Promise<JsonRpcResponse> }> {
    const id = this.nextId++;
    const response = new Promise<JsonRpcResponse>(resolve => this.pending.set(id, resolve));
    const request = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    const cancellation = JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: id, reason: 'ATDD in-flight cancellation probe' },
    });
    this.child.stdin.write(`${request}\n${cancellation}\n`);
    return { id, response };
  }

  request(method: string, params: Readonly<Record<string, unknown>> = {}): Promise<JsonRpcResponse> {
    return this.beginRequest(method, params).response;
  }

  notify(method: string, params: Readonly<Record<string, unknown>> = {}): void {
    this.write({ jsonrpc: '2.0', method, params });
  }

  writeRaw(line: string): void {
    this.child.stdin.write(`${line}\n`);
  }

  writeBytes(bytes: Uint8Array): void {
    this.child.stdin.write(bytes);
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

  private write(message: Readonly<Record<string, unknown>>): void {
    this.writeRaw(JSON.stringify(message));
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
const startServer = async (): Promise<RawStdioClient> => {
  const api = await requirePublicApi();
  const client = new RawStdioClient(api.resolveWorkflowDesignerMcpStdioEntrypoint());
  liveClients.add(client);
  return client;
};

const initialize = async (client: RawStdioClient): Promise<JsonRpcResponse> => {
  const response = await client.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'story-3-2-atdd', version: '1.0.0' },
  });
  client.notify('notifications/initialized');
  return response;
};

const resultOf = (response: JsonRpcResponse): Readonly<Record<string, unknown>> =>
  response.result ?? {};

const inspectTextResult = (
  response: JsonRpcResponse,
): Readonly<{
  response: JsonRpcResponse;
  result: Readonly<Record<string, unknown>>;
  content: readonly Readonly<{ type: string; text?: string }>[];
  text: string | undefined;
  envelope: Readonly<Record<string, unknown>> | undefined;
}> => {
  const result = resultOf(response);
  const content = (result.content ?? []) as readonly Readonly<{ type: string; text?: string }>[];
  const text = content[0]?.text;
  return {
    response,
    result,
    content,
    text,
    envelope: typeof text === 'string'
      ? JSON.parse(text) as Readonly<Record<string, unknown>>
      : undefined,
  };
};

afterEach(async () => {
  await Promise.all(Array.from(liveClients, client => client.dispose()));
  liveClients.clear();
});

describe('Story 3.2 — protocol-compliant local MCP server (ATDD)', () => {
  // RED activation: enable when @beehexa/workflow-designer-mcp publishes its contract.
  test('[P1] 3.2-API-001 publishes one deterministic protocol catalog backed by canonical docs', async () => {
    // Given the public MCP package and the completed Story 3.1 documentation package
    const api = await requirePublicApi();
    const docs = await loadDocsPublicApi();
    const contract = api.workflowDesignerMcpContract;
    // Then one immutable catalog advertises the baseline protocol without semantic copies

    expect(contract.server.machineId).toBe('beehexa-workflow-designer');
    expect(contract.server.displayName).toBe('Beehexa Workflow Designer');
    expect(contract.server.version).not.toHaveLength(0);
    const packageManifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    );
    expect(api.WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION).toBe(packageManifest.version);
    expect(contract.server.version).toBe(packageManifest.version);
    expect(contract.server.protocolVersion).toBe('2025-06-18');
    expect(contract.capabilities).toEqual({ tools: {}, resources: {}, prompts: {} });

    expect(contract.tools.map(tool => tool.name)).toEqual(
      contract.tools.map(tool => tool.name).slice().sort(),
    );
    expect(new Set(contract.tools.map(tool => tool.name)).size).toBe(contract.tools.length);
    for (const tool of contract.tools) {
      expect(tool.name.startsWith('bwd_'), tool.name).toBe(true);
      expect(tool.description, tool.name).not.toHaveLength(0);
      expect(tool.inputSchema, tool.name).toMatchObject({ type: 'object' });
    }
    for (const requiredTool of REQUIRED_BASELINE_TOOLS) {
      expect(contract.tools.map(tool => tool.name)).toContain(requiredTool);
    }

    expect(new Set(contract.resources.map(resource => resource.uri)).size).toBe(
      contract.resources.length,
    );
    for (const resource of contract.resources) {
      expect(resource.uri.startsWith('bwd://'), resource.uri).toBe(true);
      expect(resource.name, resource.uri).not.toHaveLength(0);
      expect(resource.description, resource.uri).not.toHaveLength(0);
      expect(resource.mimeType, resource.uri).toMatch(/^(application|text)\//);
    }
    expect(contract.resources.map(resource => resource.uri)).toContain('bwd://guidelines');
    expect(contract.resources.map(resource => resource.uri)).toContain('bwd://status/version');

    expect(new Set(contract.prompts.map(prompt => prompt.name)).size).toBe(contract.prompts.length);
    expect(contract.prompts.map(prompt => prompt.name)).toContain('bwd_onboarding');
    for (const prompt of contract.prompts) {
      expect(prompt.name.startsWith('bwd_'), prompt.name).toBe(true);
      expect(prompt.description, prompt.name).not.toHaveLength(0);
    }

    expect(contract.canonicalDocumentation.topicDocuments).toBe(docs.canonicalTopicDocuments);
    expect(contract.canonicalDocumentation.canonicalHash).toBe(
      docs.canonicalGuidelines.canonicalHash,
    );
    expect(contract.canonicalDocumentation.diagnosticCatalogVersion).toBe(
      docs.canonicalDiagnosticCatalogVersion,
    );
    expect(contract.limits.maxDiagnostics).toBe(4_096);
    expect(contract.limits.maxTextArgumentBytes).toBe(1024 * 1024);
    expect(contract.limits.closeTransportAboveBytes).toBe(10 * 1024 * 1024);
    expectDeeplyFrozen(contract);
  });

  // RED activation: enable after the package-owned stdio executable is buildable.
  test('[P1] 3.2-CLI-002 completes the raw stdio lifecycle without stdout contamination', async () => {
    // Given the package-owned executable is launched as a real child process
    const client = await startServer();
    const initializeResponse = await initialize(client);
    expect(initializeResponse.error).toBeUndefined();
    expect(initializeResponse.result).toBeTypeOf('object');
    const initialized = resultOf(initializeResponse);
    // When a raw client completes initialization and discovers every declared surface

    expect(initialized.protocolVersion).toBe('2025-06-18');
    expect(initialized.capabilities).toEqual({ tools: {}, resources: {}, prompts: {} });
    expect(initialized.serverInfo).toEqual(
      expect.objectContaining({
        name: 'beehexa-workflow-designer',
        title: 'Beehexa Workflow Designer',
        version: expect.any(String),
      }),
    );

    const toolsResponse = await client.request('tools/list');
    const resourcesResponse = await client.request('resources/list');
    const promptsResponse = await client.request('prompts/list');
    expect(toolsResponse.error).toBeUndefined();
    expect(resourcesResponse.error).toBeUndefined();
    expect(promptsResponse.error).toBeUndefined();
    const tools = resultOf(toolsResponse).tools as readonly McpTool[];
    const resources = resultOf(resourcesResponse).resources as readonly McpResource[];
    const prompts = resultOf(promptsResponse).prompts as readonly McpPrompt[];
    expect(tools.map(tool => tool.name)).toEqual(tools.map(tool => tool.name).slice().sort());
    expect(resources.map(resource => resource.uri)).toEqual(
      resources.map(resource => resource.uri).slice().sort(),
    );
    expect(prompts.map(prompt => prompt.name)).toEqual(
      prompts.map(prompt => prompt.name).slice().sort(),
    );

    const guidelinesResponse = await client.request('resources/read', { uri: 'bwd://guidelines' });
    expect(guidelinesResponse.error).toBeUndefined();
    const guidelines = resultOf(guidelinesResponse);
    expect(guidelines.contents).toEqual([
      expect.objectContaining({
        uri: 'bwd://guidelines',
        mimeType: 'text/markdown',
        text: expect.stringContaining('onboarding'),
      }),
    ]);
    const onboardingResponse = await client.request('prompts/get', {
      name: 'bwd_onboarding',
      arguments: {},
    });
    expect(onboardingResponse.error).toBeUndefined();
    const onboarding = resultOf(onboardingResponse);
    // Then reads, prompts, calls, stdin-close shutdown, and stdout framing remain protocol compliant
    expect(onboarding.messages).toEqual([
      expect.objectContaining({
        role: 'user',
        content: expect.objectContaining({ type: 'text', text: expect.any(String) }),
      }),
    ]);
    const status = inspectTextResult(
      await client.request('tools/call', { name: 'bwd_version_status', arguments: {} }),
    );
    expect(status.response.error).toBeUndefined();
    expect(status.content).toEqual([{ type: 'text', text: expect.any(String) }]);
    expect(status.result).not.toHaveProperty('structuredContent');
    expect(status.result.isError).toBe(false);
    expect(status.envelope).toEqual(
      expect.objectContaining({ schemaVersion: 1, ok: true, kind: 'version-status' }),
    );

    const exitCode = await client.closeInputAndWait();
    expect(exitCode).toBe(0);
    expect(client.nonProtocolStdout).toEqual([]);
    expect(client.stdoutMessages.length).toBeGreaterThanOrEqual(7);
  });

  // RED activation: enable after baseline tool and protocol error mapping exists.
  test('[P1] 3.2-API-003 separates one-text results, domain failures, and protocol errors', async () => {
    // Given one initialized raw stdio session
    const client = await startServer();
    const docs = await loadDocsPublicApi();
    const premature = await client.request('tools/list');
    expect(premature.error).toEqual(
      expect.objectContaining({ code: expect.any(Number), message: expect.any(String) }),
    );

    const initializeResponse = await initialize(client);
    expect(initializeResponse.error).toBeUndefined();
    // When successful, domain-failing, invalid, and cancelled messages are exchanged
    const first = inspectTextResult(
      await client.request('tools/call', { name: 'bwd_version_status', arguments: {} }),
    );
    const second = inspectTextResult(
      await client.request('tools/call', { name: 'bwd_version_status', arguments: {} }),
    );
    expect(first.response.error).toBeUndefined();
    expect(second.response.error).toBeUndefined();
    expect(first.content).toEqual([{ type: 'text', text: expect.any(String) }]);
    expect(second.content).toEqual([{ type: 'text', text: expect.any(String) }]);
    expect(first.result).not.toHaveProperty('structuredContent');
    expect(second.result).not.toHaveProperty('structuredContent');
    expect(first.result.isError).toBe(false);
    expect(first.text).toBe(second.text);
    expect(first.envelope).toEqual(
      expect.objectContaining({ schemaVersion: 1, ok: true, kind: 'version-status' }),
    );

    const domainFailure = inspectTextResult(
      await client.request('tools/call', {
        name: 'bwd_guidelines',
        arguments: { topicId: 'not-a-canonical-topic' },
      }),
    );
    expect(domainFailure.response.error).toBeUndefined();
    expect(domainFailure.content).toEqual([{ type: 'text', text: expect.any(String) }]);
    expect(domainFailure.result).not.toHaveProperty('structuredContent');
    expect(domainFailure.result.isError).toBe(true);
    expect(domainFailure.envelope).toEqual({
      schemaVersion: 1,
      ok: false,
      kind: 'domain-error',
      diagnostics: [docs.canonicalTopicNotFoundDiagnostic],
    });

    const unknownMethod = await client.request('bwd/not-a-method');
    expect(unknownMethod.error).toEqual(
      expect.objectContaining({ code: -32601, message: expect.any(String) }),
    );
    const invalidParams = await client.request('tools/call', {
      name: 'bwd_guidelines',
      arguments: { topicId: 42 },
    });
    expect(invalidParams.error).toEqual(
      expect.objectContaining({ code: -32602, message: expect.any(String) }),
    );
    const cancelled = client.beginCancelledRequest('tools/call', {
      name: 'bwd_version_status',
      arguments: {},
    });
    const healthyAfterCancellation = inspectTextResult(
      await client.request('tools/call', { name: 'bwd_version_status', arguments: {} }),
    );
    expect(healthyAfterCancellation.response.error).toBeUndefined();
    expect(healthyAfterCancellation.content).toEqual([
      { type: 'text', text: expect.any(String) },
    ]);
    expect(healthyAfterCancellation.result).not.toHaveProperty('structuredContent');
    expect(healthyAfterCancellation.result.isError).toBe(false);
    expect(client.stdoutMessages).not.toContainEqual(
      expect.objectContaining({ id: cancelled.id }),
    );
    // Then tool envelopes and JSON-RPC errors remain distinct and the session stays healthy
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable after the shared request-admission limits are wired before dispatch.
  test('[P0] 3.2-API-004 enforces max/max+1 admission and safe oversized transport close', async () => {
    // Given the published request-admission limits
    const api = await requirePublicApi();
    const maximum = api.workflowDesignerMcpContract.limits.maxTextArgumentBytes;
    const client = await startServer();
    const initializeResponse = await initialize(client);
    expect(initializeResponse.error).toBeUndefined();
    // When the exact text maximum and maximum-plus-one cross the same tool boundary

    const accepted = inspectTextResult(
      await client.request('tools/call', {
        name: 'bwd_onboarding',
        arguments: { context: 'a'.repeat(maximum) },
      }),
    );
    expect(accepted.response.error).toBeUndefined();
    expect(accepted.content).toEqual([{ type: 'text', text: expect.any(String) }]);
    expect(accepted.result).not.toHaveProperty('structuredContent');
    expect(accepted.result.isError).toBe(false);

    const rejected = await client.request('tools/call', {
      name: 'bwd_onboarding',
      arguments: { context: 'a'.repeat(maximum + 1) },
    });
    // Then the maximum succeeds, max+1 does not poison the session, and oversized transport closes safely
    expect(rejected.error).toEqual(
      expect.objectContaining({ code: -32602, message: expect.any(String) }),
    );
    const stillHealthy = inspectTextResult(
      await client.request('tools/call', { name: 'bwd_version_status', arguments: {} }),
    );
    expect(stillHealthy.response.error).toBeUndefined();
    expect(stillHealthy.content).toEqual([{ type: 'text', text: expect.any(String) }]);
    expect(stillHealthy.result).not.toHaveProperty('structuredContent');
    expect(stillHealthy.result.isError).toBe(false);

    const oversized = await startServer();
    const closeAbove = api.workflowDesignerMcpContract.limits.closeTransportAboveBytes;
    oversized.writeRaw(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"padding":"${'x'.repeat(closeAbove + 1)}"}}`);

    const exitCode = await oversized.closeInputAndWait();
    expect(exitCode).not.toBe(0);
    expect(oversized.nonProtocolStdout).toEqual([]);
    expect(oversized.stdoutMessages).toHaveLength(0);
  });
  test('[P1] review regressions preserve strict framing, lifecycle, schemas, and params', async () => {
    const client = await startServer();
    client.writeBytes(Uint8Array.from([0xff, 0x0a]));
    const ping = await client.request('ping');
    expect(ping.error).toBeUndefined();
    expect(client.stdoutMessages).toContainEqual(expect.objectContaining({
      id: null,
      error: expect.objectContaining({ code: -32700 }),
    }));

    const initializeResponse = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'story-3-2-review', version: '1.0.0' },
    });
    expect(initializeResponse.error).toBeUndefined();
    const initializedAsRequest = await client.request('notifications/initialized');
    expect(initializedAsRequest.error).toEqual(
      expect.objectContaining({ code: -32602 }),
    );
    const stillAwaitingNotification = await client.request('tools/list');
    expect(stillAwaitingNotification.error).toEqual(
      expect.objectContaining({ code: -32600 }),
    );
    client.notify('notifications/initialized');

    const malformedToolCall = await client.request('tools/call', {
      name: 42,
      arguments: {},
    });
    expect(malformedToolCall.error).toEqual(expect.objectContaining({ code: -32602 }));
    const emptyTopic = await client.request('tools/call', {
      name: 'bwd_guidelines',
      arguments: { topicId: '' },
    });
    expect(emptyTopic.error).toEqual(expect.objectContaining({ code: -32602 }));

    const schemaResponse = await client.request('resources/read', {
      uri: 'bwd://schema/designer-profile',
    });
    const contents = resultOf(schemaResponse).contents as readonly Readonly<{
      text: string;
    }>[];
    expect(JSON.parse(contents[0]!.text)).toEqual(DESIGNER_PROFILE_JSON_SCHEMA);
    expect(client.nonProtocolStdout).toEqual([]);
  });

  /**
   * ⛔ AC-4'S OUTERMOST SURFACE — the Knowledge Base answering a design question over real stdio.
   *
   * Everything a `prompts/get` message must carry is asserted against the canonical docs values, not
   * against prose: the example's own id, every one of its `schemaPaths`, every one of its
   * `relatedDiagnosticCodes` and every one of its `relatedTopicIds`. A recipe that quietly stopped
   * including one of them would pass a `text.length > 0` check and fail this one.
   */
  test('[P1] 4.6-CLI-001 answers every prompt recipe from the canonical example catalog', async () => {
    const api = await requirePublicApi();
    const docs = await loadDocsPublicApi();
    const recipes = (api as unknown as Readonly<{
      WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES: Readonly<Record<string, Readonly<{
        exampleIds: readonly string[];
        topicIds: readonly string[];
      }>>>;
    }>).WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES;

    // Given the declared contract: eight prompts, and every canonical example reachable through one.
    expect(api.workflowDesignerMcpContract.prompts.map(prompt => prompt.name))
      .toEqual(EXPECTED_PROMPT_NAMES);
    expect(Object.keys(recipes).sort()).toEqual([...EXPECTED_PROMPT_NAMES].sort());
    const covered = new Set(Object.values(recipes).flatMap(recipe => recipe.exampleIds));
    for (const exampleId of docs.CANONICAL_PROFILE_EXAMPLE_IDS) {
      expect([...covered], `${exampleId} is published but no prompt recipe can reach it`)
        .toContain(exampleId);
    }

    const client = await startServer();
    await initialize(client);
    const listed = resultOf(await client.request('prompts/list')).prompts as readonly McpPrompt[];
    expect(listed.map(prompt => prompt.name)).toEqual(EXPECTED_PROMPT_NAMES);

    for (const name of EXPECTED_PROMPT_NAMES) {
      const response = await client.request('prompts/get', { name, arguments: {} });
      expect(response.error, name).toBeUndefined();
      const messages = resultOf(response).messages as readonly Readonly<{
        role: string;
        content: Readonly<{ type: string; text: string }>;
      }>[];
      // Then exactly one `role: 'user'` text message — the Story 3.2 shape, unchanged.
      expect(messages, name).toHaveLength(1);
      expect(messages[0]!.role, name).toBe('user');
      expect(messages[0]!.content.type, name).toBe('text');
      const text = messages[0]!.content.text;
      for (const exampleId of recipes[name]!.exampleIds) {
        const example = docs.canonicalProfileExamples.find(candidate => candidate.id === exampleId)!;
        expect(text, `${name} -> ${exampleId}`).toContain(exampleId);
        for (const schemaPath of example.schemaPaths) {
          expect(text, `${name} -> ${schemaPath}`).toContain(schemaPath);
        }
        for (const code of example.relatedDiagnosticCodes) {
          expect(text, `${name} -> ${code}`).toContain(code);
        }
        for (const topicId of [...example.topicIds, ...example.relatedTopicIds]) {
          expect(text, `${name} -> ${topicId}`).toContain(topicId);
        }
      }
    }

    // And an unknown name is still a protocol error, not an empty recipe.
    const unknown = await client.request('prompts/get', {
      name: 'bwd_recipe_does_not_exist',
      arguments: {},
    });
    expect(unknown.error).toEqual(expect.objectContaining({ code: -32602 }));
    expect(client.nonProtocolStdout).toEqual([]);
  });

  test('[P1] 4.6-CLI-002 publishes every canonical example with its full metadata at bwd://examples/profiles', async () => {
    const docs = await loadDocsPublicApi();
    const client = await startServer();
    await initialize(client);
    const contents = resultOf(
      await client.request('resources/read', { uri: 'bwd://examples/profiles' }),
    ).contents as readonly Readonly<{ text: string }>[];
    const payload = JSON.parse(contents[0]!.text) as Readonly<{
      examples: readonly Readonly<Record<string, unknown>>[];
    }>;

    expect(payload.examples.map(example => example.id))
      .toEqual([...docs.canonicalProfileExamples.map(example => example.id)]);
    for (const example of payload.examples) {
      for (const field of ['source', 'canonicalYaml', 'schemaPaths', 'relatedDiagnosticCodes', 'relatedTopicIds']) {
        expect(example[field], `${String(example.id)}.${field}`).toBeDefined();
      }
    }
    expect(client.nonProtocolStdout).toEqual([]);
  });
});
