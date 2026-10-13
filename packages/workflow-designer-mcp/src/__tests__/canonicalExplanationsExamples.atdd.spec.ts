import {
  DESIGNER_PROFILE_LIMITS,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
} from '@beehexa/workflow-designer-profile';
import { afterEach, describe, expect, test } from 'vitest';
import { expectedDocumentationCatalogBody } from './documentationCatalogExpectation.js';
import { once } from 'node:events';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES } from '../promptRecipes.js';

type JsonRpcResponse = Readonly<{
  jsonrpc: '2.0';
  id: number | null;
  result?: Readonly<Record<string, unknown>>;
  error?: Readonly<{ code: number; message: string; data?: unknown }>;
}>;

type TopicField = Readonly<{
  path: string;
  meaning: string;
  defaultValue: unknown;
  examples: readonly unknown[];
}>;

type TopicDocument = Readonly<{
  id: string;
  version: string;
  fields: readonly TopicField[];
  relatedDiagnosticCodes: readonly string[];
  relatedTopicIds: readonly string[];
}>;

type DiagnosticCatalogEntry = Readonly<{
  code: string;
  topicId: string;
}>;

type LookupKind = 'shape' | 'token' | 'profile-field' | 'capability' | 'diagnostic';

type DocumentationLookupEntry = Readonly<{
  kind: LookupKind;
  key: string;
  topicId: string;
  topicVersion: string;
  fieldPath?: string;
  meaning: string;
  defaultValue?: unknown;
  examples?: readonly unknown[];
  relatedDiagnosticCodes: readonly string[];
}>;

type ProfileExample = Readonly<{
  id: string;
  title: string;
  explanation: string;
  topicIds: readonly string[];
  sources: readonly Readonly<{
    topicId: string;
    topicVersion: string;
    fieldPath: string;
    exampleIndex: number;
  }>[];
  profile: unknown;
  canonicalYaml: string;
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

type Story33McpContract = Readonly<{
  tools: readonly McpTool[];
  resources: readonly McpResource[];
  canonicalDocumentation: Readonly<{
    topicDocuments: readonly TopicDocument[];
    canonicalHash: string;
    diagnosticCatalogVersion: string | number;
    lookupEntries: readonly DocumentationLookupEntry[];
    profileExamples: readonly ProfileExample[];
  }>;
  limits: Readonly<{
    maxTextArgumentBytes: number;
  }>;
}>;

type McpPublicApi = Readonly<{
  workflowDesignerMcpContract: Story33McpContract;
  resolveWorkflowDesignerMcpStdioEntrypoint: () => string;
}>;

type DocsPublicApi = Readonly<{
  canonicalTopicDocuments: readonly TopicDocument[];
  canonicalGuidelines: Readonly<{ canonicalHash: string }>;
  canonicalDiagnosticCatalog: readonly DiagnosticCatalogEntry[];
  canonicalDiagnosticCatalogVersion: string | number;
  canonicalDocumentationIndex: readonly DocumentationLookupEntry[];
  canonicalProfileExamples: readonly ProfileExample[];
  canonicalTopicNotFoundDiagnostic: Readonly<Record<string, unknown>>;
  canonicalDocumentationLookupNotFoundDiagnostic: Readonly<Record<string, unknown>>;
  lookupDocumentationIndex: (
    index: readonly DocumentationLookupEntry[],
    input: Readonly<{ kind: LookupKind; query: string }>,
  ) => readonly DocumentationLookupEntry[];
  renderCanonicalExplanation: (input: Readonly<{
    topicId: string;
    fieldPath?: string;
  }>) => string;
}>;

const MCP_SPECIFIER: string = '@beehexa/workflow-designer-mcp';
const DOCS_SPECIFIER: string = '@beehexa/workflow-designer-docs';
const MISSING_PUBLIC_CONTRACT =
  'Missing public Story 3.3 contract: canonical explanations and deterministic examples';
const REQUIRED_STORY_TOOLS = Object.freeze([
  'bwd_explain',
  'bwd_generate_example',
  'bwd_lookup',
]);
const REQUIRED_STORY_RESOURCES = Object.freeze([
  'bwd://catalog/diagnostics',
  'bwd://catalog/documentation',
  'bwd://examples/profiles',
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
const EXPECTED_RESOURCE_CATALOG = Object.freeze([
  { uri: 'bwd://catalog/diagnostics', mimeType: 'application/json' },
  { uri: 'bwd://catalog/documentation', mimeType: 'application/json' },
  { uri: 'bwd://examples/profiles', mimeType: 'application/json' },
  { uri: 'bwd://guidelines', mimeType: 'text/markdown' },
  // The generated self-describing catalogue (`tools/bundle-designer-knowledge.mjs`). It is an
  // EXHAUSTIVE list on purpose, so a resource cannot be added without this roster agreeing.
  { uri: 'bwd://index', mimeType: 'text/markdown' },
  { uri: 'bwd://schema/designer-profile', mimeType: 'application/schema+json' },
  { uri: 'bwd://status/version', mimeType: 'application/json' },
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
const workflowPathSchema = Object.freeze({
  type: 'array',
  items: traceIdentitySchema,
  minItems: 1,
  maxItems: DESIGNER_PROFILE_LIMITS.maxDepth,
});
const EXPECTED_INPUT_SCHEMAS = Object.freeze({
  bwd_doctor: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  bwd_explain: {
    type: 'object',
    properties: {
      topicId: { type: 'string', minLength: 1, maxLength: 1048576 },
      fieldPath: { type: 'string', minLength: 1, maxLength: 1048576 },
    },
    required: ['topicId'],
    additionalProperties: false,
  },
  bwd_generate_example: {
    type: 'object',
    properties: {
      exampleId: { type: 'string', minLength: 1, maxLength: 1048576 },
    },
    required: ['exampleId'],
    additionalProperties: false,
  },
  bwd_guidelines: {
    type: 'object',
    properties: {
      topicId: {
        type: 'string',
        minLength: 1,
        maxLength: 1048576,
        description: 'Optional canonical TopicDocument identifier.',
      },
    },
    additionalProperties: false,
  },
  bwd_lookup: {
    type: 'object',
    properties: {
      kind: {
        type: 'string',
        enum: ['shape', 'token', 'profile-field', 'capability', 'diagnostic'],
      },
      query: { type: 'string', minLength: 1, maxLength: 1048576 },
    },
    required: ['kind', 'query'],
    additionalProperties: false,
  },
  bwd_migrate_profile: {
    type: 'object',
    properties: { profileYaml: profileYamlSchema },
    required: ['profileYaml'],
    additionalProperties: false,
  },
  bwd_onboarding: {
    type: 'object',
    properties: {
      context: {
        type: 'string',
        maxLength: 1048576,
        description: 'Optional client context, limited to 1 MiB of UTF-8 text.',
      },
    },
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
          workflowPath: workflowPathSchema,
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
          workflowPath: workflowPathSchema,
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
  bwd_version_status: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
} satisfies Readonly<Record<string, Readonly<Record<string, unknown>>>>);

// ATDD exception: runtime imports let this skipped scaffold collect before the future
// Story 3.3 exports exist; activated scenarios fail through requireStory33 instead.
const loadMcpPublicApi = async (): Promise<McpPublicApi> =>
  (await import(/* @vite-ignore */ MCP_SPECIFIER)) as unknown as McpPublicApi;

const loadDocsPublicApi = async (): Promise<DocsPublicApi> =>
  (await import(/* @vite-ignore */ DOCS_SPECIFIER)) as unknown as DocsPublicApi;

const requireStory33 = async (): Promise<Readonly<{
  mcp: McpPublicApi;
  docs: DocsPublicApi;
}>> => {
  const mcp = await loadMcpPublicApi();
  const docs = await loadDocsPublicApi();
  const contract = mcp.workflowDesignerMcpContract;
  const toolNames = contract?.tools?.map(tool => tool.name) ?? [];
  const resourceUris = contract?.resources?.map(resource => resource.uri) ?? [];
  const complete = REQUIRED_STORY_TOOLS.every(name => toolNames.includes(name))
    && REQUIRED_STORY_RESOURCES.every(uri => resourceUris.includes(uri))
    && Array.isArray(contract?.canonicalDocumentation?.lookupEntries)
    && Array.isArray(contract?.canonicalDocumentation?.profileExamples)
    && Array.isArray(docs.canonicalDocumentationIndex)
    && Array.isArray(docs.canonicalProfileExamples)
    && typeof docs.renderCanonicalExplanation === 'function';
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

  request(
    method: string,
    params: Readonly<Record<string, unknown>> = {},
  ): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    const response = new Promise<JsonRpcResponse>(resolve => this.pending.set(id, resolve));
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return response;
  }

  notify(method: string, params: Readonly<Record<string, unknown>> = {}): void {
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
  const { mcp, docs } = await requireStory33();
  const client = new RawStdioClient(mcp.resolveWorkflowDesignerMcpStdioEntrypoint());
  liveClients.add(client);
  const initialized = await client.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'story-3-3-atdd', version: '1.0.0' },
  });
  expect(initialized.error).toBeUndefined();
  client.notify('notifications/initialized');
  return { client, mcp, docs };
};

const resultOf = (response: JsonRpcResponse): Readonly<Record<string, unknown>> =>
  response.result ?? {};

const inspectTextResult = (response: JsonRpcResponse): Readonly<{
  result: Readonly<Record<string, unknown>>;
  text: string;
}> => {
  const result = resultOf(response);
  const content = (result.content ?? []) as readonly Readonly<{ type: string; text?: string }>[];
  expect(response.error).toBeUndefined();
  expect(content).toEqual([{ type: 'text', text: expect.any(String) }]);
  expect(result).not.toHaveProperty('structuredContent');
  expect(result.isError).toBe(false);
  return { result, text: content[0]!.text! };
};

const parseEnvelope = (text: string): Readonly<Record<string, unknown>> =>
  JSON.parse(text) as Readonly<Record<string, unknown>>;

const inspectDomainError = (response: JsonRpcResponse): Readonly<Record<string, unknown>> => {
  const result = resultOf(response);
  const content = result.content as readonly Readonly<{ type: string; text: string }>[];
  expect(response.error).toBeUndefined();
  expect(content).toEqual([{ type: 'text', text: expect.any(String) }]);
  expect(result.isError).toBe(true);
  expect(result).not.toHaveProperty('structuredContent');
  return parseEnvelope(content[0]!.text);
};

const readJsonResource = async (
  client: RawStdioClient,
  uri: string,
): Promise<Readonly<Record<string, unknown>>> => {
  const response = await client.request('resources/read', { uri });
  expect(response.error).toBeUndefined();
  const contents = resultOf(response).contents as readonly Readonly<{
    uri: string;
    mimeType: string;
    text: string;
  }>[];
  expect(contents).toEqual([{ uri, mimeType: 'application/json', text: expect.any(String) }]);
  return JSON.parse(contents[0]!.text) as Readonly<Record<string, unknown>>;
};

afterEach(async () => {
  await Promise.all(Array.from(liveClients, client => client.dispose()));
  liveClients.clear();
});

describe('Story 3.3 — canonical explanations and deterministic examples (ATDD)', () => {
  // RED activation: enable when the public Story 3.3 catalog and canonical docs projections exist.
  test('[P1] 3.3-API-001 retains the canonical Story 3.3 tools and resources', async () => {
    // Given the completed Story 3.1 docs and Story 3.2 MCP contract
    const { mcp, docs } = await requireStory33();
    const contract = mcp.workflowDesignerMcpContract;
    // When a public consumer inspects the extended catalog
    const toolNames = contract.tools.map(tool => tool.name);
    const resourceUris = contract.resources.map(resource => resource.uri);
    // Then the cumulative catalog retains the Story 3.3 contracts while later stories may add resources.
    expect(toolNames).toEqual(EXPECTED_TOOL_NAMES);
    const expectedResourceUris = new Set(EXPECTED_RESOURCE_CATALOG.map(resource => resource.uri));
    expect(contract.resources
      .filter(resource => expectedResourceUris.has(resource.uri))
      .map(({ uri, mimeType }) => ({ uri, mimeType })))
      .toEqual(EXPECTED_RESOURCE_CATALOG);
    expect(Object.fromEntries(contract.tools.map(tool => [tool.name, tool.inputSchema])))
      .toEqual(EXPECTED_INPUT_SCHEMAS);
    expect(new Set(toolNames).size).toBe(toolNames.length);
    expect(new Set(resourceUris).size).toBe(resourceUris.length);
    expect(contract.canonicalDocumentation.lookupEntries).toBe(docs.canonicalDocumentationIndex);
    expect(contract.canonicalDocumentation.profileExamples).toBe(docs.canonicalProfileExamples);
    expect(contract.canonicalDocumentation.topicDocuments).toBe(docs.canonicalTopicDocuments);
    expect(contract.canonicalDocumentation.canonicalHash).toBe(docs.canonicalGuidelines.canonicalHash);
    expectDeeplyFrozen(contract);
  });

  // RED activation: enable when the docs package derives one canonical searchable index.
  test('[P1] 3.3-API-002 indexes fields and diagnostics without copying TopicDocument semantics', async () => {
    // Given one canonical TopicDocument collection and diagnostic catalog
    const { docs } = await requireStory33();
    const entries = docs.canonicalDocumentationIndex;
    // When every source field and diagnostic is projected into the public index
    for (const topic of docs.canonicalTopicDocuments) {
      for (const field of topic.fields) {
        const indexed = entries.find(entry => entry.kind === 'profile-field'
          && entry.topicId === topic.id
          && entry.key === field.path);
        expect(indexed).toEqual(expect.objectContaining({
          topicId: topic.id,
          topicVersion: topic.version,
          fieldPath: field.path,
          meaning: field.meaning,
          defaultValue: field.defaultValue,
          examples: field.examples,
          relatedDiagnosticCodes: topic.relatedDiagnosticCodes,
        }));
      }
    }
    for (const diagnostic of docs.canonicalDiagnosticCatalog) {
      const topic = docs.canonicalTopicDocuments.find(candidate => candidate.id === diagnostic.topicId)!;
      expect(entries).toContainEqual(expect.objectContaining({
        kind: 'diagnostic',
        key: diagnostic.code,
        topicId: diagnostic.topicId,
        topicVersion: topic.version,
        relatedDiagnosticCodes: expect.arrayContaining([diagnostic.code]),
      }));
    }
    // Then named shape, token, and capability examples remain discoverable with deterministic ordering
    expect(entries).toContainEqual(expect.objectContaining({ kind: 'shape', key: 'action' }));
    expect(entries).toContainEqual(expect.objectContaining({ kind: 'token', key: 'node.radius' }));
    const compareText = (left: string, right: string): number =>
      left < right ? -1 : left > right ? 1 : 0;
    expect(entries).toEqual(entries.slice().sort((left, right) =>
      compareText(left.kind, right.kind)
      || compareText(left.key, right.key)
      || compareText(left.topicId, right.topicId)
      || compareText(left.fieldPath ?? '', right.fieldPath ?? '')));
    expectDeeplyFrozen(entries);
    const tupleFirst: DocumentationLookupEntry = {
      kind: 'shape',
      key: 'a',
      topicId: 'b:c',
      topicVersion: '1.0.0',
      meaning: 'Needle semantic match',
      relatedDiagnosticCodes: [],
    };
    const tupleSecond: DocumentationLookupEntry = {
      kind: 'shape',
      key: 'a:b',
      topicId: 'c',
      topicVersion: '1.0.0',
      meaning: 'Needle semantic match',
      relatedDiagnosticCodes: [],
    };
    expect(docs.lookupDocumentationIndex(
      [tupleSecond, tupleFirst],
      { kind: 'shape', query: 'NEEDLE' },
    )).toEqual([tupleFirst, tupleSecond]);
  });

  // RED activation: enable when bwd_explain renders canonical TopicDocument fields over raw stdio.
  test('[P1] 3.3-CLI-003 explains a field as canonical deterministic Markdown', async () => {
    // Given an initialized raw stdio client and a canonical field
    const { client, docs } = await startInitializedServer();
    const input = { topicId: 'customization', fieldPath: '$.tokens' } as const;
    const expected = docs.renderCanonicalExplanation(input);
    // When the same explanation is requested twice
    const first = inspectTextResult(await client.request('tools/call', {
      name: 'bwd_explain',
      arguments: input,
    }));
    const second = inspectTextResult(await client.request('tools/call', {
      name: 'bwd_explain',
      arguments: input,
    }));
    // Then the sole text part is byte-identical canonical Markdown with version and links
    expect(first.text).toBe(expected);
    expect(second.text).toBe(expected);
    expect(first.text).toContain('`$.tokens`');
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable when bwd_lookup searches every canonical query kind.
  test('[P1] 3.3-CLI-004 returns stable canonical results for every lookup kind', async () => {
    // Given representative canonical shape, token, field, capability, and diagnostic queries
    const { client, docs } = await startInitializedServer();
    const queries = [
      { kind: 'shape', query: 'action' },
      { kind: 'token', query: 'node.radius' },
      { kind: 'profile-field', query: '$.tokens' },
      { kind: 'capability', query: docs.canonicalDocumentationIndex.find(entry => entry.kind === 'capability')!.key },
      { kind: 'diagnostic', query: 'DESIGNER_PROFILE_THEME_UNSUPPORTED' },
    ] as const;
    // When each lookup is repeated over raw stdio
    for (const query of queries) {
      const first = inspectTextResult(await client.request('tools/call', {
        name: 'bwd_lookup',
        arguments: query,
      }));
      const second = inspectTextResult(await client.request('tools/call', {
        name: 'bwd_lookup',
        arguments: query,
      }));
      const envelope = parseEnvelope(first.text);
      // Then it returns the same versioned text envelope and canonical linked matches
      expect(second.text).toBe(first.text);
      expect(envelope).toMatchObject({ schemaVersion: 1, ok: true, kind: 'lookup' });
      const data = envelope.data as Readonly<Record<string, unknown>>;
      expect(data.query).toEqual(query);
      expect(data.matches).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: query.kind,
          key: query.query,
          topicId: expect.any(String),
          topicVersion: expect.any(String),
          relatedDiagnosticCodes: expect.any(Array),
        }),
      ]));
    }
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable when lookup misses are domain errors and malformed arguments stay protocol errors.
  test('[P1] 3.3-CLI-005 separates canonical lookup misses from invalid MCP arguments', async () => {
    // Given one initialized raw stdio session
    const { client, docs, mcp } = await startInitializedServer();
    const domainCases = [
      {
        name: 'bwd_lookup',
        arguments: { kind: 'token', query: 'not-a-canonical-token' },
        diagnostic: docs.canonicalDocumentationLookupNotFoundDiagnostic,
      },
      {
        name: 'bwd_explain',
        arguments: { topicId: 'not-a-canonical-topic' },
        diagnostic: docs.canonicalTopicNotFoundDiagnostic,
      },
      {
        name: 'bwd_explain',
        arguments: { topicId: 'customization', fieldPath: '$.not-a-canonical-field' },
        diagnostic: docs.canonicalDocumentationLookupNotFoundDiagnostic,
      },
    ] as const;
    // When valid requests miss canonical domain records
    for (const domainCase of domainCases) {
      const envelope = inspectDomainError(await client.request('tools/call', {
        name: domainCase.name,
        arguments: domainCase.arguments,
      }));
      // Then exact canonical diagnostics stay inside normal one-text tool results
      expect(envelope).toEqual({
        schemaVersion: 1,
        ok: false,
        kind: 'domain-error',
        diagnostics: [domainCase.diagnostic],
      });
    }

    const overLimit = 'x'.repeat(mcp.workflowDesignerMcpContract.limits.maxTextArgumentBytes + 1);
    const unpairedSurrogate = '\ud800';
    const invalidCalls: readonly Readonly<{
      name: string;
      arguments: Readonly<Record<string, unknown>>;
    }>[] = [
      { name: 'bwd_explain', arguments: {} },
      { name: 'bwd_explain', arguments: { topicId: '' } },
      { name: 'bwd_explain', arguments: { topicId: 'customization', fieldPath: '' } },
      { name: 'bwd_explain', arguments: { topicId: 'customization', extra: true } },
      { name: 'bwd_explain', arguments: { topicId: overLimit } },
      { name: 'bwd_explain', arguments: { topicId: 'customization', fieldPath: overLimit } },
      { name: 'bwd_explain', arguments: { topicId: unpairedSurrogate } },
      {
        name: 'bwd_explain',
        arguments: { topicId: 'customization', fieldPath: unpairedSurrogate },
      },
      { name: 'bwd_lookup', arguments: { query: 'action' } },
      { name: 'bwd_lookup', arguments: { kind: 'shape' } },
      { name: 'bwd_lookup', arguments: { kind: '', query: 'action' } },
      { name: 'bwd_lookup', arguments: { kind: 'shape', query: '' } },
      { name: 'bwd_lookup', arguments: { kind: 'shape', query: 'action', extra: true } },
      { name: 'bwd_lookup', arguments: { kind: overLimit, query: 'action' } },
      { name: 'bwd_lookup', arguments: { kind: 'shape', query: overLimit } },
      { name: 'bwd_lookup', arguments: { kind: unpairedSurrogate, query: 'action' } },
      { name: 'bwd_lookup', arguments: { kind: 'shape', query: unpairedSurrogate } },
      { name: 'bwd_generate_example', arguments: {} },
      { name: 'bwd_generate_example', arguments: { exampleId: '' } },
      { name: 'bwd_generate_example', arguments: { exampleId: 'starter-profile', extra: true } },
      { name: 'bwd_generate_example', arguments: { exampleId: overLimit } },
      { name: 'bwd_generate_example', arguments: { exampleId: unpairedSurrogate } },
    ];
    // And malformed fields across all three tools remain JSON-RPC invalid params
    for (const invalidCall of invalidCalls) {
      const response = await client.request('tools/call', invalidCall);
      expect(response.result).toBeUndefined();
      expect(response.error).toEqual(expect.objectContaining({ code: -32602 }));
    }

    // And the session remains healthy after every domain and protocol failure
    const healthy = inspectTextResult(await client.request('tools/call', {
      name: 'bwd_version_status',
      arguments: {},
    }));
    expect(parseEnvelope(healthy.text)).toMatchObject({ kind: 'version-status', ok: true });
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable when canonical profile examples are generated and validated from TopicDocument IR.
  test('[P1] 3.3-API-006 publishes deterministic validator-clean canonical profile examples', async () => {
    // Given the canonical docs-owned profile example projection and executable-only host adapters
    const { docs } = await requireStory33();
    const examples = docs.canonicalProfileExamples;
    const adapterField = docs.canonicalTopicDocuments
      .find(topic => topic.id === 'host-integration')!
      .fields.find(field => field.path === '$.registrationAdapters')!;
    const executableAdapterValues = adapterField.examples.flatMap(value =>
      Array.isArray(value) ? value.filter(candidate => typeof candidate === 'string') : []);
    for (const example of examples) {
      const expectedYaml = new TextDecoder().decode(exportDesignerProfileYaml(example.profile));
      const validation = prepareDesignerProfileYamlImport(new TextEncoder().encode(example.canonicalYaml));
      expect(example.canonicalYaml, example.id).toBe(expectedYaml);
      expect(validation.ok, example.id).toBe(true);
      expect(validation.diagnostics, example.id).toEqual([]);
      expect(example.profile, example.id).not.toHaveProperty('registrationAdapters');
      for (const adapter of executableAdapterValues) {
        expect(JSON.stringify(example.profile), example.id).not.toContain(JSON.stringify(adapter));
        expect(example.canonicalYaml, example.id).not.toContain(adapter);
      }
    }
    expectDeeplyFrozen(examples);
  });

  // RED activation: enable when bwd_generate_example returns the canonical docs-owned artifact.
  test('[P1] 3.3-CLI-007 generates byte-identical validated examples through one text envelope', async () => {
    // Given a canonical example id and initialized raw stdio client
    const { client, docs } = await startInitializedServer();
    const canonical = docs.canonicalProfileExamples.find(example => example.id === 'node-rules')!;
    // When the same example is generated repeatedly
    const first = inspectTextResult(await client.request('tools/call', {
      name: 'bwd_generate_example',
      arguments: { exampleId: canonical.id },
    }));
    const second = inspectTextResult(await client.request('tools/call', {
      name: 'bwd_generate_example',
      arguments: { exampleId: canonical.id },
    }));
    const envelope = parseEnvelope(first.text);
    // Then canonical YAML, explanation, source links, and bytes are unchanged and validator-clean
    expect(second.text).toBe(first.text);
    expect(envelope).toMatchObject({
      schemaVersion: 1,
      ok: true,
      kind: 'profile-example',
      data: canonical,
    });
    expect(prepareDesignerProfileYamlImport(
      new TextEncoder().encode(canonical.canonicalYaml),
    ).ok).toBe(true);
    expect(client.nonProtocolStdout).toEqual([]);
  });

  // RED activation: enable when example resources mirror tools and unknown ids use canonical domain errors.
  test('[P1] 3.3-CLI-008 keeps example resources, tools, and error boundaries in parity', async () => {
    // Given an initialized raw stdio session
    const { client, docs } = await startInitializedServer();
    // When the example and documentation resources are read
    const examples = await readJsonResource(client, 'bwd://examples/profiles');
    const documentation = await readJsonResource(client, 'bwd://catalog/documentation');
    const diagnostics = await readJsonResource(client, 'bwd://catalog/diagnostics');
    // Then resources expose the exact canonical projections and hashes without a semantic copy
    expect(examples).toEqual({
      schemaVersion: 1,
      canonicalHash: docs.canonicalGuidelines.canonicalHash,
      examples: docs.canonicalProfileExamples,
      promptRecipes: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
    });
    expect(documentation).toEqual(JSON.parse(expectedDocumentationCatalogBody()));
    expect(diagnostics).toEqual({
      schemaVersion: 1,
      diagnosticCatalogVersion: docs.canonicalDiagnosticCatalogVersion,
      diagnostics: docs.canonicalDiagnosticCatalog,
    });
    const missing = await client.request('tools/call', {
      name: 'bwd_generate_example',
      arguments: { exampleId: 'not-a-canonical-example' },
    });
    const missingResult = resultOf(missing);
    const missingContent = missingResult.content as readonly Readonly<{ type: string; text: string }>[];
    expect(missing.error).toBeUndefined();
    expect(missingResult.isError).toBe(true);
    expect(parseEnvelope(missingContent[0]!.text)).toMatchObject({
      schemaVersion: 1,
      ok: false,
      kind: 'domain-error',
      diagnostics: [expect.objectContaining({ code: 'DESIGNER_PROFILE_EXAMPLE_NOT_FOUND' })],
    });
    expect(docs.canonicalDiagnosticCatalog).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_PROFILE_EXAMPLE_NOT_FOUND',
    }));
    const invalid = await client.request('tools/call', {
      name: 'bwd_generate_example',
      arguments: { exampleId: 42 },
    });
    expect(invalid.error).toEqual(expect.objectContaining({ code: -32602 }));
    const exitCode = await client.closeInputAndWait();
    expect(exitCode).toBe(0);
    expect(client.nonProtocolStdout).toEqual([]);
  });
});
