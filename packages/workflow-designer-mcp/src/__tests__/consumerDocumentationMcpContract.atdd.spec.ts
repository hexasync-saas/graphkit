import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  canonicalProfileExamples,
  consumerDocumentationBundle,
  consumerDocumentationIndex,
  consumerDocumentationManifest,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import {
  resolveWorkflowDesignerMcpConfigCliEntrypoint,
  resolveWorkflowDesignerMcpStdioEntrypoint,
  workflowDesignerMcpContract,
} from '../index.js';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import {
  negotiateWorkflowDesignerMcpProtocolVersion,
  WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS,
} from '../protocolVersion.js';
import { createWorkflowDesignerMcpServer } from '../server.js';
import { WorkflowDesignerStdioTransport } from '../stdioTransport.js';

const DOCUMENT_ID = 'mcp-contract-surface';
const DOCUMENT_URI = `bwd://docs/${DOCUMENT_ID}`;
const INDEX_URI = 'bwd://index';

const FR75_BASE_RESOURCES = Object.freeze([
  { uri: 'bwd://catalog/diagnostics', mimeType: 'application/json' },
  { uri: 'bwd://catalog/documentation', mimeType: 'application/json' },
  { uri: 'bwd://examples/profiles', mimeType: 'application/json' },
  { uri: 'bwd://guidelines', mimeType: 'text/markdown' },
  { uri: 'bwd://index', mimeType: 'text/markdown' },
  { uri: 'bwd://schema/designer-profile', mimeType: 'application/schema+json' },
  { uri: 'bwd://status/version', mimeType: 'application/json' },
] as const);

const PROTOCOL_REQUEST_POLICY = Object.freeze([
  {
    'Request kind': 'recognized revision string',
    Outcome: 'echo',
    'Returned revision or error': 'requested revision',
  },
  {
    'Request kind': 'schema-valid unrecognized revision string',
    Outcome: 'fallback',
    'Returned revision or error': WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  },
  {
    'Request kind': 'malformed initialize request',
    Outcome: 'reject',
    'Returned revision or error': '-32602 InvalidParams',
  },
]);

const packageManifest = JSON.parse(readFileSync(
  new URL('../../package.json', import.meta.url),
  'utf8',
)) as Readonly<{
  name: string;
  version: string;
  bin: Readonly<Record<string, string>>;
}>;

type MarkdownRow = Readonly<Record<string, string>>;
type DocumentedSurface = Readonly<{
  identities: readonly MarkdownRow[];
  baseResources: readonly MarkdownRow[];
  documentResources: readonly MarkdownRow[];
  tools: readonly MarkdownRow[];
  prompts: readonly MarkdownRow[];
  examples: readonly MarkdownRow[];
  protocols: readonly MarkdownRow[];
  executables: readonly MarkdownRow[];
  protocolPolicy: readonly MarkdownRow[];
}>;
type SurfaceAuthorities = Readonly<{
  baseResources: readonly Readonly<{ uri: string; mimeType: string }>[];
  actualBaseResources: readonly Readonly<{ uri: string; mimeType: string }>[];
  unexpectedNonDocumentResources: readonly Readonly<{ uri: string; mimeType: string }>[];
  documentResources: readonly Readonly<{ uri: string; mimeType: string }>[];
  tools: readonly string[];
  prompts: readonly string[];
  examples: readonly string[];
}>;

const unquoteCode = (value: string): string => {
  const match = /^`([^`]*)`$/u.exec(value.trim());
  return match?.[1] ?? value.trim();
};

const cells = (line: string): readonly string[] => line
  .trim()
  .replace(/^\||\|$/gu, '')
  .split('|')
  .map(cell => unquoteCode(cell));

const tableUnder = (
  content: string,
  heading: string,
  requiredColumns: readonly string[],
): readonly MarkdownRow[] => {
  const lines = content.split('\n');
  const headingIndex = lines.findIndex(line => line.trim() === heading);
  if (headingIndex < 0) throw new Error(`Missing MCP contract chapter heading: ${heading}`);
  const headerIndex = lines.findIndex((line, index) => index > headingIndex && line.trim().startsWith('|'));
  if (headerIndex < 0 || !/^\|(?:\s*:?-+:?\s*\|)+$/u.test(lines[headerIndex + 1]?.trim() ?? '')) {
    throw new Error(`Missing Markdown table beneath ${heading}`);
  }
  const headers = cells(lines[headerIndex]!);
  for (const column of requiredColumns) {
    if (!headers.includes(column)) throw new Error(`Table beneath ${heading} lacks ${column}`);
  }
  const rows: MarkdownRow[] = [];
  for (let index = headerIndex + 2; index < lines.length && lines[index]!.trim().startsWith('|'); index += 1) {
    const values = cells(lines[index]!);
    rows.push(Object.freeze(Object.fromEntries(headers.map((header, cellIndex) => [header, values[cellIndex] ?? '']))));
  }
  return rows;
};

const parseSurface = (content: string): DocumentedSurface => Object.freeze({
  identities: tableUnder(content, '## Server and package identity', ['Identity', 'Value']),
  baseResources: tableUnder(content, '### FR75 base resources', ['URI', 'MIME type']),
  documentResources: tableUnder(content, '### Consumer-document resources', ['URI', 'MIME type']),
  tools: tableUnder(content, '## Tools', ['Name']),
  prompts: tableUnder(content, '## Prompts', ['Name']),
  examples: tableUnder(content, '## Validated examples', ['ID']),
  protocols: tableUnder(
    content,
    '## Protocol negotiation',
    ['Revision', 'Preferred', 'Fallback', 'Recognized', 'On request'],
  ),
  protocolPolicy: tableUnder(
    content,
    '### Request policy',
    ['Request kind', 'Outcome', 'Returned revision or error'],
  ),
  executables: tableUnder(content, '## Packaged executables', ['Alias', 'Package target']),
});

const publishedDocumentRows = (
  indexText: string,
): readonly Readonly<{ category: 'Published consumer documents'; uri: string; mimeType: string }>[] => {
  const lines = indexText.split('\n');
  const surfaceStart = lines.findIndex(line => /^## Complete addressable surface \(\d+\)$/u.test(line));
  if (surfaceStart < 0) throw new Error('bwd://index lacks the complete addressable surface.');
  const surfaceEndOffset = lines.slice(surfaceStart + 1).findIndex(line => /^## /u.test(line));
  const surfaceEnd = surfaceEndOffset < 0 ? lines.length : surfaceStart + 1 + surfaceEndOffset;
  const surfaceLines = lines.slice(surfaceStart + 1, surfaceEnd);
  const categoryStart = surfaceLines.findIndex(
    line => /^### Published consumer documents \(\d+\)$/u.test(line),
  );
  if (categoryStart < 0) throw new Error('bwd://index lacks the published consumer documents table.');
  const categoryEndOffset = surfaceLines.slice(categoryStart + 1)
    .findIndex(line => /^### /u.test(line));
  const categoryEnd = categoryEndOffset < 0
    ? surfaceLines.length
    : categoryStart + 1 + categoryEndOffset;
  const block = surfaceLines.slice(categoryStart + 1, categoryEnd);
  const headerIndex = block.findIndex(line => {
    if (!line.startsWith('|')) return false;
    const headers = cells(line).map(cell => cell.replace(/[\s_-]/gu, '').toLowerCase());
    return headers.includes('uri') && headers.includes('mimetype');
  });
  if (headerIndex < 0) throw new Error('Published consumer documents table lacks URI and MIME type.');
  const headers = cells(block[headerIndex]!)
    .map(cell => cell.replace(/[\s_-]/gu, '').toLowerCase());
  const uriIndex = headers.indexOf('uri');
  const mimeTypeIndex = headers.indexOf('mimetype');
  const rows: Array<Readonly<{
    category: 'Published consumer documents';
    uri: string;
    mimeType: string;
  }>> = [];
  for (const line of block.slice(headerIndex + 2)) {
    if (!line.startsWith('|')) break;
    const values = cells(line);
    rows.push({
      category: 'Published consumer documents',
      uri: values[uriIndex] ?? '',
      mimeType: values[mimeTypeIndex] ?? '',
    });
  }
  return rows;
};

const currentAuthorities = (): SurfaceAuthorities => {
  const documentUris = new Set(consumerDocumentationManifest.map(entry => entry.uri));
  const baseUris: Readonly<Record<string, true>> = Object.freeze(
    Object.fromEntries(FR75_BASE_RESOURCES.map(resource => [resource.uri, true] as const)),
  );
  return Object.freeze({
    baseResources: FR75_BASE_RESOURCES,
    actualBaseResources: workflowDesignerMcpContract.resources
      .filter(resource => Object.hasOwn(baseUris, resource.uri))
      .map(({ uri, mimeType }) => ({ uri, mimeType })),
    unexpectedNonDocumentResources: workflowDesignerMcpContract.resources
      .filter(resource => !documentUris.has(resource.uri)
        && !Object.hasOwn(baseUris, resource.uri))
      .map(({ uri, mimeType }) => ({ uri, mimeType })),
    documentResources: workflowDesignerMcpContract.resources
      .filter(resource => documentUris.has(resource.uri))
      .map(({ uri, mimeType }) => ({ uri, mimeType })),
    tools: workflowDesignerMcpContract.tools.map(tool => tool.name),
    prompts: workflowDesignerMcpContract.prompts.map(prompt => prompt.name),
    examples: canonicalProfileExamples.map(example => example.id),
  });
};


const assertSurfaceEqualsAuthorities = (
  surface: DocumentedSurface,
  authorities: SurfaceAuthorities,
): void => {
  expect(surface.identities.map(row => [row.Identity, row.Value])).toEqual([
    ['machine-name', workflowDesignerMcpContract.server.machineId],
    ['display-name', workflowDesignerMcpContract.server.displayName],
    ['package', `${packageManifest.name}@${packageManifest.version}`],
  ]);
  expect(authorities.actualBaseResources).toEqual(authorities.baseResources);
  expect(authorities.unexpectedNonDocumentResources).toEqual([]);
  expect(surface.baseResources.map(row => ({ uri: row.URI, mimeType: row['MIME type'] })))
    .toEqual(authorities.baseResources);
  expect(surface.documentResources.map(row => ({ uri: row.URI, mimeType: row['MIME type'] })))
    .toEqual(authorities.documentResources);
  expect(surface.tools.map(row => row.Name)).toEqual(authorities.tools);
  expect(surface.prompts.map(row => row.Name)).toEqual(authorities.prompts);
  expect(surface.examples.map(row => row.ID)).toEqual(authorities.examples);
  expect(surface.protocols).toEqual(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS.map(revision => ({
    Revision: revision,
    Preferred: revision === WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION ? 'yes' : 'no',
    Fallback: revision === WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION ? 'yes' : 'no',
    Recognized: 'yes',
    'On request': 'echo',
  })));
  expect(surface.protocolPolicy).toEqual(PROTOCOL_REQUEST_POLICY);
  expect(surface.executables.map(row => [row.Alias, row['Package target']]))
    .toEqual(Object.entries(packageManifest.bin));
};

const chapterContent = (): string => {
  const chapter = consumerDocumentationBundle.find(document => document.id === DOCUMENT_ID);
  expect(chapter, `Missing authored chapter ${DOCUMENT_URI}`).toBeDefined();
  return chapter?.content ?? '';
};

const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'mcp-contract-surface-atdd', version: '1.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

const initializeThroughStdioTransport = async (
  requested: string | undefined,
): Promise<Readonly<{
  forwarded: readonly Readonly<Record<string, unknown>>[];
  negotiated: string | undefined;
  responses: readonly Readonly<Record<string, unknown>>[];
}>> => {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  let output = '';
  stdout.setEncoding('utf8');
  stdout.on('data', chunk => { output += String(chunk); });
  const transport = new WorkflowDesignerStdioTransport(stdin, stdout, 1_048_576);
  const forwarded: Array<Readonly<Record<string, unknown>>> = [];
  transport.onmessage = message => {
    forwarded.push(message as unknown as Readonly<Record<string, unknown>>);
  };
  await transport.start();
  stdin.write(`${JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      ...(requested === undefined ? {} : { protocolVersion: requested }),
      capabilities: {},
      clientInfo: { name: 'story-7-6-contract', version: '1.0.0' },
    },
  })}\n`);
  await new Promise<void>(resolve => { setImmediate(resolve); });
  const negotiated = transport.negotiatedProtocolVersion;
  await transport.close();
  return {
    forwarded,
    negotiated,
    responses: output.trim().length === 0
      ? []
      : output.trim().split('\n').map(line => JSON.parse(line) as Readonly<Record<string, unknown>>),
  };
};

describe('Story 7.6 current MCP contract surface (ATDD)', () => {
  test('[P0] derives every current identity exactly once from product authorities', () => {

    const surface = parseSurface(chapterContent());
    const authorities = currentAuthorities();
    assertSurfaceEqualsAuthorities(surface, authorities);
  });

  test('[P0] documents and enforces preferred fallback, malformed rejection, and packaged aliases', async () => {
    const surface = parseSurface(chapterContent());
    assertSurfaceEqualsAuthorities(surface, currentAuthorities());

    expect(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS).toHaveLength(3);
    for (const revision of WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS) {
      expect(negotiateWorkflowDesignerMcpProtocolVersion(revision)).toBe(revision);
    }
    expect(negotiateWorkflowDesignerMcpProtocolVersion('2099-12-31'))
      .toBe(WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION);

    const recognized = await initializeThroughStdioTransport('2024-11-05');
    expect(recognized.negotiated).toBe('2024-11-05');
    expect((recognized.forwarded[0]?.params as Readonly<Record<string, unknown>>)?.protocolVersion)
      .toBe('2024-11-05');

    const unrecognized = await initializeThroughStdioTransport('2099-12-31');
    expect(unrecognized.negotiated).toBe(WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION);
    expect((unrecognized.forwarded[0]?.params as Readonly<Record<string, unknown>>)?.protocolVersion)
      .toBe(WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION);

    const malformed = await initializeThroughStdioTransport(undefined);
    expect(malformed.negotiated).toBeUndefined();
    expect(malformed.forwarded).toEqual([]);
    expect(malformed.responses).toEqual([{
      jsonrpc: '2.0',
      id: 1,
      error: { code: -32602, message: 'Invalid initialize parameters.' },
    }]);

    expect(Object.keys(packageManifest.bin)).toHaveLength(3);
    expect(new Set(Object.values(packageManifest.bin)).size).toBe(2);
    expect(resolveWorkflowDesignerMcpStdioEntrypoint().replaceAll('\\', '/'))
      .toMatch(/\/dist\/stdio\.js$/u);
    expect(resolveWorkflowDesignerMcpConfigCliEntrypoint().replaceAll('\\', '/'))
      .toMatch(/\/dist\/configCli\.js$/u);
  });

  test('[P0] publishes one generated Markdown document through resources/read and both indexes', async () => {
    const content = chapterContent();
    const generated = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === DOCUMENT_URI);
    ;
    expect(generated).toHaveLength(1);
    expect(generated[0]?.text).toBe(content);
    expect(consumerDocumentationIndex.filter(row => row.locator === DOCUMENT_URI)).toHaveLength(1);

    const { client, server } = await connectClient();
    try {
      const resources = (await client.listResources()).resources;
      expect(resources).toHaveLength(28);
      expect(resources.filter(resource => resource.uri === DOCUMENT_URI)).toEqual([
        expect.objectContaining({ uri: DOCUMENT_URI, mimeType: 'text/markdown' }),
      ]);
      expect((await client.readResource({ uri: DOCUMENT_URI })).contents).toEqual([{
        uri: DOCUMENT_URI,
        mimeType: 'text/markdown',
        text: content,
      }]);
      const indexRead = await client.readResource({ uri: INDEX_URI });
      expect(indexRead.contents).toHaveLength(1);
      const indexPart = indexRead.contents[0]!;
      expect(indexPart).toMatchObject({ uri: INDEX_URI, mimeType: 'text/markdown' });
      if (!('text' in indexPart)) throw new Error('bwd://index was not returned as text.');
      expect(publishedDocumentRows(indexPart.text).filter(row => row.uri === DOCUMENT_URI)).toEqual([{
        category: 'Published consumer documents',
        uri: DOCUMENT_URI,
        mimeType: 'text/markdown',
      }]);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });

  test('[P0] detects authority additions, removals, renames, and non-document extras', () => {
    const surface = parseSurface(chapterContent());
    const authorities = currentAuthorities();
    expect(() => assertSurfaceEqualsAuthorities(surface, {
      ...authorities,
      tools: [...authorities.tools, 'bwd_future_tool'],
    })).toThrow();
    expect(() => assertSurfaceEqualsAuthorities(surface, {
      ...authorities,
      baseResources: authorities.baseResources.slice(1),
    })).toThrow();
    expect(() => assertSurfaceEqualsAuthorities(surface, {
      ...authorities,
      examples: authorities.examples.map((id, index) => index === 0 ? `${id}-renamed` : id),
    })).toThrow();
    expect(() => assertSurfaceEqualsAuthorities(surface, {
      ...authorities,
      unexpectedNonDocumentResources: [{
        uri: 'bwd://future/non-document-resource',
        mimeType: 'application/json',
      }],
    })).toThrow();
  });

  test('[P0] rejects a duplicated documented identifier deterministically', () => {
    const duplicated = chapterContent().replace(
      '| `bwd_explain` |',
      '| `bwd_doctor` |\n| `bwd_explain` |',
    );
    const surface = parseSurface(duplicated);
    expect(surface.tools.filter(row => row.Name === 'bwd_doctor')).toHaveLength(2);
    expect(() => assertSurfaceEqualsAuthorities(surface, currentAuthorities())).toThrow();
  });
});
