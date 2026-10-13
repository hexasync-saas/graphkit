import { existsSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as documentation from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { createWorkflowDesignerMcpServer } from '../server.js';

type ConsumerDocumentKind = 'subject' | 'glossary' | 'generated-reference';
type ReviewSourceKind =
  | 'public-source'
  | 'public-api'
  | 'schema'
  | 'manifest'
  | 'implemented-behavior';
type ConsumerDocumentManifestRow = Readonly<{
  id: string;
  kind: ConsumerDocumentKind;
  title: string;
  audience: readonly string[];
  prerequisites: readonly string[];
  summary: string;
  relatedTopicIds: readonly string[];
  uri: string;
  technicalReview: Readonly<{
    status: 'reviewed';
    reviewedRevision: string;
    sources: readonly Readonly<{ kind: ReviewSourceKind; locator: string }>[];
  }>;
  limitations: readonly string[];
}>;
type ConsumerDocument = Readonly<{
  id: string;
  uri: string;
  mediaType: 'text/markdown';
  content: string;
  authorityReferences: readonly Readonly<{ kind: ReviewSourceKind; locator: string }>[];
}>;
type ConsumerDocumentationExports = Readonly<{
  consumerDocumentationManifest?: readonly ConsumerDocumentManifestRow[];
  consumerDocumentationBundle?: readonly ConsumerDocument[];
}>;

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
type Story625DocumentationExports = Readonly<{
  consumerDocumentationIndex?: readonly ConsumerDocumentationIndexEntry[];
}>;
const story625Api = documentation as typeof documentation & Story625DocumentationExports;
const consumerIndex = (): readonly ConsumerDocumentationIndexEntry[] => {
  expect(
    story625Api.consumerDocumentationIndex,
    'Story 6.25 must publish the docs-owned consumer navigation registry',
  ).toBeDefined();
  return story625Api.consumerDocumentationIndex ?? [];
};

const FORBIDDEN_NAVIGATION_LOCATOR =
  /(?:planning-artifacts|implementation-artifacts|technicalReview|authorityReferences|(?:^|[/\\])evidence[/\\]|(?:^|[/\\])spec-[^/\\]*\.md|(?:^|[/\\])story-[^/\\]*\.md|(?:^|[/\\])packages[/\\]|(?:^|[/\\])home[/\\]|(?:^|[/\\])config[/\\]|^[A-Za-z]:[\\/]|^file:\/\/)/i;

const NAMED_SUBJECTS = Object.freeze([
  ['overview', 'What the Workflow Designer is'],
  ['rationale', 'Why it exists and what problem it solves'],
  ['install-and-distribution', 'Install and distribution'],
  ['quickstart', 'Quickstart — first workflow rendering'],
  ['designer-profile-contract', 'The Designer Profile contract'],
  ['global-styling', 'Designing global styles for nodes and arrows'],
  ['styles-and-content-overrides', 'Overriding styles and content'],
  ['embedding-vue', 'Embedding in Vue'],
  ['embedding-react', 'Embedding in React'],
  ['embedding-vanilla', 'Embedding with vanilla DOM'],
  ['playground', 'The playground'],
  ['package-selection-reference', 'Package selection and per-package reference'],
  ['vscode-intellisense-mcp', 'The VS Code extension, IntelliSense, and MCP'],
  ['mcp-contract-surface', 'Current MCP contract surface'],
  ['best-practices', 'Workflow Designer best practices'],
  ['examples', 'Workflow Designer examples'],
  ['use-cases', 'Workflow Designer use cases'],
  ['troubleshooting', 'Troubleshooting'],
] as const);
const GLOSSARY = Object.freeze([['glossary', 'Glossary']] as const);
const GENERATED_REFERENCES = Object.freeze([
  ['authoring-vocabulary-reference', 'Authoring vocabulary reference'],
  ['diagnostics-reference', 'Diagnostics reference'],
] as const);
const EXPECTED_DOCUMENTS = Object.freeze([
  ...NAMED_SUBJECTS.map(([id, title]) => ({ id, title, kind: 'subject' as const })),
  ...GLOSSARY.map(([id, title]) => ({ id, title, kind: 'glossary' as const })),
  ...GENERATED_REFERENCES.map(([id, title]) => ({ id, title, kind: 'generated-reference' as const })),
]);

const docsApi = documentation as typeof documentation & ConsumerDocumentationExports;
const manifest = (): readonly ConsumerDocumentManifestRow[] => {
  expect(
    docsApi.consumerDocumentationManifest,
    'the docs package must publish the consumer documentation manifest',
  ).toBeDefined();
  return docsApi.consumerDocumentationManifest ?? [];
};
const bundle = (): readonly ConsumerDocument[] => {
  expect(
    docsApi.consumerDocumentationBundle,
    'the docs package must publish the consumer document bundle',
  ).toBeDefined();
  return docsApi.consumerDocumentationBundle ?? [];
};

const connectClient = async (): Promise<Client> => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'consumer-documentation-manifest-atdd', version: '0.0.0' });
  await Promise.all([
    createWorkflowDesignerMcpServer().connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return client;
};

describe('Story 6.1 consumer documentation manifest (ATDD)', () => {
  ;

  test('[P1] gives every manifest entry complete stable navigation metadata', () => {
    const rows = manifest();
    const canonicalTopicIds = new Set(documentation.CANONICAL_TOPIC_IDS);

    expect(new Set(rows.map(row => row.id)).size).toBe(EXPECTED_DOCUMENTS.length);
    expect(new Set(rows.map(row => row.uri)).size).toBe(EXPECTED_DOCUMENTS.length);
    for (const row of rows) {
      expect(row.uri).toBe(`bwd://docs/${row.id}`);
      expect(row.audience).toEqual(expect.arrayContaining([expect.stringMatching(/\S/)]));
      expect(Array.isArray(row.prerequisites)).toBe(true);
      expect(row.summary).toMatch(/\S/);
      expect(row.relatedTopicIds).toEqual(expect.arrayContaining([expect.any(String)]));
      expect(row.relatedTopicIds.every(topicId => canonicalTopicIds.has(topicId as never))).toBe(true);
    }
  });

  test('[P1] keeps manifest and consumer bundle in exact two-way existence parity', () => {
    const manifestPairs = manifest()
      .map(row => [row.id, row.uri] as const)
      .sort(([left], [right]) => left.localeCompare(right));
    const bundlePairs = bundle()
      .map(document => [document.id, document.uri] as const)
      .sort(([left], [right]) => left.localeCompare(right));

    expect(bundlePairs).toEqual(manifestPairs);
    expect(new Set(bundlePairs.map(([id]) => id)).size).toBe(EXPECTED_DOCUMENTS.length);
    expect(new Set(bundlePairs.map(([, uri]) => uri)).size).toBe(EXPECTED_DOCUMENTS.length);
  });

  ;

  test('[P1] exposes every stable document URI through bwd://index and real MCP reads', async () => {
    const rows = manifest();
    const documentsByUri = new Map(bundle().map(document => [document.uri, document]));
    const client = await connectClient();
    try {
      const listed = await client.listResources();
      expect(listed.resources.map(resource => resource.uri)).toEqual(expect.arrayContaining([
        'bwd://index',
        ...rows.map(row => row.uri),
      ]));

      const indexRead = await client.readResource({ uri: 'bwd://index' });
      const indexContent = indexRead.contents[0] as Readonly<{
        uri: string;
        mimeType?: string;
        text?: string;
      }>;
      expect(indexRead.contents).toHaveLength(1);
      expect(indexContent).toMatchObject({ uri: 'bwd://index', mimeType: 'text/markdown' });
      for (const row of rows) expect(indexContent.text).toContain(row.uri);

      for (const row of rows) {
        const read = await client.readResource({ uri: row.uri });
        expect(read.contents).toEqual([{
          uri: row.uri,
          mimeType: 'text/markdown',
          text: documentsByUri.get(row.uri)?.content,
        }]);
      }
    } finally {
      await client.close();
    }
  });
});

describe('Story 6.25 consumer locators through real MCP reads (ATDD)', () => {
  test('[P0] resolves every manifest and aggregate locator through the existing resources/read handler', async () => {
    const rows = consumerIndex();
    const mcpRows = rows.filter(row => row.locatorKind === 'mcp-uri');
    ;
    expect(mcpRows.map(row => row.locator)).toEqual([
      ...manifest().map(row => row.uri),
      'bwd://examples/profiles',
    ]);
    expect(mcpRows.some(row => row.locator.startsWith('bwd://example/'))).toBe(false);

    const client = await connectClient();
    try {
      for (const row of mcpRows) {
        const read = await client.readResource({ uri: row.locator });
        expect(read.contents, row.id).toHaveLength(1);
        expect(read.contents[0], row.id).toMatchObject({ uri: row.locator });
      }
      const profileExamples = await client.readResource({ uri: 'bwd://examples/profiles' });
      const profilePayload = JSON.parse(
        (profileExamples.contents[0] as Readonly<{ text: string }>).text,
      ) as Readonly<{ examples: readonly unknown[] }>;
      expect(profilePayload.examples).toHaveLength(10);
    } finally {
      await client.close();
    }
  });

  test('[P0] resolves every package locator at its named artifact root without exposing a checkout path', () => {
    const packageRows = consumerIndex().filter(row => row.documentClass === 'package-readme');
    ;

    for (const row of packageRows) {
      expect(row.owningArtifact, row.id).toMatch(/^@beehexa\/workflow-designer-[a-z-]+$/);
      expect(row.locatorKind, row.id).toBe('artifact-relative');
      expect(row.locator, row.id).toBe('README.md');
      expect(`${row.owningArtifact ?? ''}\n${row.locator}`, row.id).not.toMatch(
        FORBIDDEN_NAVIGATION_LOCATOR,
      );
      const directory = row.owningArtifact!.slice('@beehexa/'.length);
      expect(
        existsSync(new URL(`../../../${directory}/README.md`, import.meta.url)),
        `${row.owningArtifact} must own README.md at its artifact root`,
      ).toBe(true);
    }
  });

  test('[P0] exposes only base MCP URIs or artifact-root README locators', () => {
    for (const row of consumerIndex()) {
      expect(row.locator, row.id).not.toContain('#');
      expect(row.locator, row.id).not.toMatch(FORBIDDEN_NAVIGATION_LOCATOR);
      if (row.locatorKind === 'mcp-uri') {
        expect(row.locator, row.id).toMatch(/^bwd:\/\/[^/?#]+(?:\/[^/?#]+)*$/);
        expect(row.owningArtifact, row.id).toBeNull();
      } else {
        expect(row.documentClass, row.id).toBe('package-readme');
        expect(row.locator, row.id).toBe('README.md');
      }
    }
  });
});
