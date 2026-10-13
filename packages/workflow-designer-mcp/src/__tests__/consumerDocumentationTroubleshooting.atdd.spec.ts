import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  canonicalDiagnosticCatalog,
  canonicalDiagnosticCatalogVersion,
  canonicalTopicDocuments,
  consumerDocumentationBundle,
  consumerDocumentationManifest,
} from '@beehexa/workflow-designer-docs';
import * as documentationApi from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';

type TroubleshootingRepresentation = Readonly<{
  documentId: 'troubleshooting';
  documentUri: 'bwd://docs/troubleshooting';
  catalogueVersion: string;
  catalogueTotal: number;
  entries: readonly Readonly<{
    id: string;
    kind: 'catalogue' | 'non-code' | 'extension-local';
    code: string | null;
    topicId: string;
    anchor: string;
    directLink: string;
  }>[];
}>;
type Story624Api = Readonly<{
  createConsumerTroubleshootingRepresentation?: (
    topicDocuments: typeof canonicalTopicDocuments,
  ) => TroubleshootingRepresentation;
  renderTroubleshootingContent?: (value: TroubleshootingRepresentation) => string;
}>;

const api = documentationApi as unknown as Story624Api;
const uri = 'bwd://docs/troubleshooting';
const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'troubleshooting-spec', version: '1.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};
const createTroubleshooting = () => {
  expect(api.createConsumerTroubleshootingRepresentation).toBeTypeOf('function');
  expect(api.renderTroubleshootingContent).toBeTypeOf('function');
  if (!api.createConsumerTroubleshootingRepresentation || !api.renderTroubleshootingContent) {
    throw new Error('Story 6.24 troubleshooting semantic projection is not implemented.');
  }
  const representation = api.createConsumerTroubleshootingRepresentation(canonicalTopicDocuments);
  return { representation, rendered: api.renderTroubleshootingContent(representation) };
};

describe('Story 6.24 troubleshooting through MCP (ATDD)', () => {
  test('[P0] serves exact authored, generated-knowledge, and MCP base-resource bytes', async () => {
    const { rendered } = createTroubleshooting();
    const document = consumerDocumentationBundle.find(candidate => candidate.id === 'troubleshooting');
    const knowledge = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.find(candidate => candidate.uri === uri);
    expect(document).toMatchObject({ id: 'troubleshooting', uri, mediaType: 'text/markdown' });
    expect(document!.content).toBe(rendered);
    expect(knowledge?.text).toBe(rendered);

    const { client, server } = await connectClient();
    try {
      await expect(client.readResource({ uri })).resolves.toEqual({
        contents: [{ uri, mimeType: 'text/markdown', text: rendered }],
      });
    } finally {
      await client.close();
      await server.close();
    }
  });

  test('[P0] publishes only the base URI and refuses every troubleshooting fragment', async () => {
    const { representation } = createTroubleshooting();
    expect(representation.entries.length).toBeGreaterThan(269);
    expect(representation.entries.every(entry => entry.directLink === `${uri}#${entry.anchor}`)).toBe(true);

    const { client, server } = await connectClient();
    try {
      const resources = (await client.listResources()).resources;
      expect(resources.filter(resource => resource.uri === uri)).toHaveLength(1);
      expect(resources.some(resource => resource.uri.startsWith(`${uri}#`))).toBe(false);
      for (const entry of [
        representation.entries.find(candidate => candidate.kind === 'catalogue')!,
        representation.entries.find(candidate => candidate.kind === 'non-code')!,
        representation.entries.find(candidate => candidate.kind === 'extension-local')!,
      ]) {
        await expect(client.readResource({ uri: entry.directLink })).rejects.toThrow(/Unknown resource URI/u);
      }
    } finally {
      await client.close();
      await server.close();
    }
  });

  test('[P0] closes outbound links over base resources', async () => {
    const knowledge = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.find(candidate => candidate.uri === uri)!;
    const manifestEntry = consumerDocumentationManifest.find(candidate => candidate.id === 'troubleshooting');
    expect(manifestEntry).toMatchObject({
      id: 'troubleshooting',
      uri,
      relatedTopicIds: canonicalTopicDocuments.map(topic => topic.id),
    });
    expect(knowledge.outboundLinks).toEqual([
      'bwd://docs/diagnostics-reference',
      'bwd://guidelines',
      'bwd://index',
    ]);
    expect(knowledge.outboundLinks.every(link => !link.includes('#'))).toBe(true);

    const { client, server } = await connectClient();
    try {
      const resources = (await client.listResources()).resources;
      const resourceUris = new Set(resources.map(resource => resource.uri));
      expect(knowledge.outboundLinks.every(link => resourceUris.has(link))).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  });

  test('[P0] retains diagnostic catalogue version, order, membership, and topic ownership', () => {
    const { representation } = createTroubleshooting();
    const projected = representation.entries.filter(entry => entry.kind === 'catalogue')
      .map(entry => ({ code: entry.code, topicId: entry.topicId }));
    expect(representation.catalogueVersion).toBe(canonicalDiagnosticCatalogVersion);
    expect(projected).toEqual(canonicalDiagnosticCatalog);
    expect(representation.entries.filter(entry => entry.kind !== 'catalogue')
      .every(entry => !canonicalDiagnosticCatalog.some(catalogue => catalogue.code === entry.code)))
      .toBe(true);
  });
});
