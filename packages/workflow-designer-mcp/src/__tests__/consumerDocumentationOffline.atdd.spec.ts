import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as documentation from '@beehexa/workflow-designer-docs';
import {
  createPackedArtifactFixture,
  workflowDesignerRepositoryRoot,
  writeOfflineDenialPreload,
  type PackedArtifactFixture,
} from '../../../../test/fixtures/workflowDesignerDocumentationOffline.mjs';

const MCP_ARTIFACT = '@beehexa/workflow-designer-mcp';
const DOCS_ARTIFACT = '@beehexa/workflow-designer-docs';
const INDEX_URI = 'bwd://index';
const EXAMPLES_URI = 'bwd://examples/profiles';
const REQUEST_TIMEOUT_MS = 10_000;

type ConsumerDocumentationIndexEntry = Readonly<{
  id: string;
  documentClass:
    | 'chapter'
    | 'generated-reference'
    | 'package-readme'
    | 'example-document'
    | 'best-practice'
    | 'use-case';
  title: string;
  owningArtifact: string | null;
  locatorKind: 'mcp-uri' | 'artifact-relative';
  locator: string;
}>;

type PackedDocumentationApi = Readonly<{
  consumerDocumentationManifest: readonly Readonly<{ id: string; uri: string }>[];
  consumerDocumentationBundle: readonly Readonly<{
    id: string;
    uri: string;
    mediaType: 'text/markdown';
    content: string;
  }>[];
  consumerDocumentationIndex: readonly ConsumerDocumentationIndexEntry[];
  canonicalProfileExamples: readonly unknown[];
}>;

type JsonRpcResponse = Readonly<{
  jsonrpc: '2.0';
  id: number;
  result?: unknown;
  error?: unknown;
}>;

type ShutdownReport = Readonly<{
  code: number | null;
  signal: NodeJS.Signals | null;
  stderr: string;
  nonProtocolStdout: readonly string[];
}>;

class PackedStdioClient {
  readonly child: ChildProcessWithoutNullStreams;
  readonly #pending = new Map<number, Readonly<{
    resolve(response: JsonRpcResponse): void;
    reject(error: Error): void;
    timer: NodeJS.Timeout;
  }>>();
  readonly #exit: Promise<ShutdownReport>;
  readonly #spawned: Promise<void>;
  #buffer = '';
  #nextId = 1;
  #stderr = '';
  #nonProtocolStdout: string[] = [];
  #closed = false;

  constructor(entrypoint: string, preload: string, cwd: string, attemptsPath: string, home: string) {
    this.child = spawn(process.execPath, ['--require', preload, entrypoint], {
      cwd,
      env: {
        HOME: home,
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        TMPDIR: home,
        WORKFLOW_DESIGNER_OFFLINE_ATTEMPTS: attemptsPath,
        WORKFLOW_DESIGNER_REPOSITORY_ROOT: workflowDesignerRepositoryRoot,
      },
      stdio: 'pipe',
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.#acceptStdout(String(chunk)));
    this.child.stderr.on('data', chunk => {
      this.#stderr += String(chunk);
    });
    const spawned = Promise.withResolvers<void>();
    this.#spawned = spawned.promise;
    this.child.once('spawn', () => spawned.resolve());
    const exited = Promise.withResolvers<ShutdownReport>();
    this.#exit = exited.promise;
    this.child.once('error', error => {
      spawned.reject(error);
      exited.reject(error);
    });
    this.child.once('exit', (code, signal) => {
      const error = new Error(`Packed MCP process exited before completing ${this.#pending.size} request(s).`);
      for (const pending of this.#pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(error);
      }
      this.#pending.clear();
      exited.resolve(Object.freeze({
        code,
        signal,
        stderr: this.#stderr,
        nonProtocolStdout: Object.freeze([...this.#nonProtocolStdout]),
      }));
    });
  }

  async initialize(): Promise<void> {
    await this.#spawned;
    await this.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'story-6-26-packed-offline-atdd', version: '1.0.0' },
    });
    this.notify('notifications/initialized');
  }

  request(method: string, params: Readonly<Record<string, unknown>> = {}): Promise<unknown> {
    const id = this.#nextId;
    this.#nextId += 1;
    const response = Promise.withResolvers<JsonRpcResponse>();
    const timer = setTimeout(() => {
      this.#pending.delete(id);
      response.reject(new Error(`Packed MCP ${method} request ${id} timed out after ${REQUEST_TIMEOUT_MS} ms.`));
    }, REQUEST_TIMEOUT_MS);
    this.#pending.set(id, { resolve: response.resolve, reject: response.reject, timer });
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return response.promise.then(message => {
      if (message.error !== undefined) {
        throw new Error(`Packed MCP ${method} failed: ${JSON.stringify(message.error)}`);
      }
      return message.result;
    });
  }

  notify(method: string, params: Readonly<Record<string, unknown>> = {}): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async close(): Promise<ShutdownReport> {
    if (!this.#closed) {
      this.#closed = true;
      this.child.stdin.end();
    }
    const timeout = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      this.child.kill('SIGKILL');
      timeout.reject(new Error('Packed MCP process did not exit after stdin closed.'));
    }, REQUEST_TIMEOUT_MS);
    timer.unref();
    try {
      return await Promise.race([this.#exit, timeout.promise]);
    } finally {
      clearTimeout(timer);
    }
  }

  #acceptStdout(chunk: string): void {
    this.#buffer += chunk;
    let newline = this.#buffer.indexOf('\n');
    while (newline >= 0) {
      const line = this.#buffer.slice(0, newline);
      this.#buffer = this.#buffer.slice(newline + 1);
      if (line.length > 0) this.#acceptLine(line);
      newline = this.#buffer.indexOf('\n');
    }
  }

  #acceptLine(line: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.#nonProtocolStdout.push(line);
      return;
    }
    if (parsed === null || typeof parsed !== 'object') {
      this.#nonProtocolStdout.push(line);
      return;
    }
    const response = parsed as Partial<JsonRpcResponse>;
    if (typeof response.id !== 'number') return;
    const pending = this.#pending.get(response.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(response.id);
    pending.resolve(parsed as JsonRpcResponse);
  }
}

const resultRecord = (value: unknown): Readonly<Record<string, unknown>> => {
  if (value === null || typeof value !== 'object') {
    throw new Error(`Packed MCP returned a non-object result: ${JSON.stringify(value)}.`);
  }
  return value as Readonly<Record<string, unknown>>;
};

const resourceContents = (value: unknown): readonly Readonly<{
  uri: string;
  mimeType?: string;
  text?: string;
}>[] => {
  const result = resultRecord(value);
  if (!Array.isArray(result.contents)) {
    throw new Error(`Packed MCP returned no resource contents: ${JSON.stringify(result)}.`);
  }
  return result.contents as readonly Readonly<{
    uri: string;
    mimeType?: string;
    text?: string;
  }>[];
};

const packageArtifacts = documentation.consumerDocumentationIndex
  .filter(row => row.documentClass === 'package-readme')
  .map(row => row.owningArtifact)
  .filter((artifact): artifact is string => artifact !== null);

let packed: PackedArtifactFixture;

beforeAll(async () => {
  packed = await createPackedArtifactFixture(packageArtifacts);
}, 300_000);

afterAll(async () => {
  await packed?.dispose();
});

describe('Story 6.26 packed MCP documentation reads (ATDD)', () => {
  test('[P0] serves the packed docs bytes and ten-example aggregate offline from an unrelated cwd', async () => {
    const packedDocs = await packed.readDocumentationApi(DOCS_ARTIFACT) as PackedDocumentationApi;
    const installedMcpRoot = join(
      packed.installRoot,
      'node_modules',
      '@beehexa',
      'workflow-designer-mcp',
    );
    const packedMcpManifest = JSON.parse(
      await readFile(join(installedMcpRoot, 'package.json'), 'utf8'),
    ) as Readonly<{ bin: Readonly<Record<string, string>> }>;
    const packedBin = packedMcpManifest.bin['beehexa-workflow-designer-mcp'];
    expect(packedBin).toBe('./dist/stdio.js');
    const entrypoint = join(installedMcpRoot, packedBin);
    const unrelatedCwd = join(packed.root, 'unrelated-cwd');
    const isolatedHome = join(packed.root, 'isolated-home');
    await Promise.all([
      mkdir(unrelatedCwd, { recursive: true }),
      mkdir(isolatedHome, { recursive: true }),
    ]);
    await writeFile(join(unrelatedCwd, 'README.md'), 'UNRELATED_CWD_SENTINEL\n');
    const denial = await writeOfflineDenialPreload(packed.root);
    const client = new PackedStdioClient(
      entrypoint,
      denial.preload,
      unrelatedCwd,
      denial.attempts,
      isolatedHome,
    );

    const reads = new Map<string, readonly Readonly<{
      uri: string;
      mimeType?: string;
      text?: string;
    }>[] >();
    let shutdown: ShutdownReport | undefined;
    try {
      await client.initialize();
      const listed = resultRecord(await client.request('resources/list'));
      const resources = listed.resources as readonly Readonly<{ uri: string }>[];
      expect(resources.map(resource => resource.uri)).toContain(INDEX_URI);

      reads.set(INDEX_URI, resourceContents(await client.request('resources/read', { uri: INDEX_URI })));
      const mcpRows = packedDocs.consumerDocumentationIndex.filter(row => row.locatorKind === 'mcp-uri');
      expect(mcpRows).toHaveLength(packedDocs.consumerDocumentationManifest.length + 1);
      expect(mcpRows.map(row => row.locator)).toEqual([
        ...packedDocs.consumerDocumentationManifest.map(row => row.uri),
        EXAMPLES_URI,
      ]);
      for (const row of mcpRows) {
        reads.set(
          row.locator,
          resourceContents(await client.request('resources/read', { uri: row.locator })),
        );
      }
    } finally {
      shutdown = await client.close();
    }

    const indexContents = reads.get(INDEX_URI);
    expect(indexContents).toHaveLength(1);
    expect(indexContents?.[0]).toMatchObject({ uri: INDEX_URI, mimeType: 'text/markdown' });
    expect(indexContents?.[0]?.text).toMatch(/\S/);
    for (const row of packedDocs.consumerDocumentationIndex.filter(row => row.locatorKind === 'mcp-uri')) {
      expect(indexContents?.[0]?.text, row.id).toContain(row.locator);
    }

    const packedDocumentsByUri = new Map(
      packedDocs.consumerDocumentationBundle.map(document => [document.uri, document]),
    );
    for (const row of packedDocs.consumerDocumentationManifest) {
      const contents = reads.get(row.uri);
      expect(contents, row.id).toHaveLength(1);
      expect(contents?.[0], row.id).toEqual({
        uri: row.uri,
        mimeType: 'text/markdown',
        text: packedDocumentsByUri.get(row.uri)?.content,
      });
      expect(contents?.[0]?.text, row.id).toMatch(/\S/);
    }

    const examples = reads.get(EXAMPLES_URI);
    expect(examples).toHaveLength(1);
    expect(examples?.[0]).toMatchObject({ uri: EXAMPLES_URI, mimeType: 'application/json' });
    const aggregate = JSON.parse(examples?.[0]?.text ?? 'null') as Readonly<{ examples: readonly unknown[] }>;
    expect(aggregate.examples).toHaveLength(10);
    expect(packedDocs.canonicalProfileExamples).toHaveLength(10);

    expect(await readFile(denial.attempts, 'utf8')).toBe('');
    expect(shutdown).toEqual({ code: 0, signal: null, stderr: '', nonProtocolStdout: [] });
  }, 120_000);

  test('[P0] preserves packed corpus identities without per-example resources', async () => {
    const packedDocs = await packed.readDocumentationApi(DOCS_ARTIFACT) as PackedDocumentationApi;
    const packedMcp = await packed.importModule(MCP_ARTIFACT) as Readonly<{
      workflowDesignerMcpContract: Readonly<{ resources: readonly Readonly<{ uri: string }>[] }>;
    }>;
    const packedKnowledge = await packed.importModule(
      MCP_ARTIFACT,
      'dist/knowledgeBase.generated.js',
    ) as Readonly<{
      WORKFLOW_DESIGNER_KNOWLEDGE_BASE: readonly Readonly<{ uri: string }>[];
    }>;

    expect(packedDocs.consumerDocumentationManifest)
      .toHaveLength(documentation.consumerDocumentationManifest.length);
    expect(packedDocs.consumerDocumentationIndex)
      .toHaveLength(documentation.consumerDocumentationIndex.length);
    expect(packedDocs.consumerDocumentationIndex).toEqual(documentation.consumerDocumentationIndex);
    const resourceUris = packedMcp.workflowDesignerMcpContract.resources.map(resource => resource.uri);
    expect(new Set(resourceUris).size).toBe(resourceUris.length);
    expect(resourceUris).toEqual(expect.arrayContaining(
      packedDocs.consumerDocumentationManifest.map(document => document.uri),
    ));
    const knowledgeUris = packedKnowledge.WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => document.uri);
    expect(new Set(knowledgeUris).size).toBe(knowledgeUris.length);
    expect(packedDocs.canonicalProfileExamples).toHaveLength(10);
    expect(
      packedMcp.workflowDesignerMcpContract.resources.some(
        resource => resource.uri.startsWith('bwd://example/'),
      ),
    ).toBe(false);
  });
});
