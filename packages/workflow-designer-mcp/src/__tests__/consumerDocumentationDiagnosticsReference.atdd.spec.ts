import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  canonicalTopicDocuments,
  consumerDocumentationBundle,
  consumerDocumentationManifest,
  createConsumerDiagnosticReferenceRepresentation,
  renderDiagnosticReferenceContent,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';

const uri = 'bwd://docs/diagnostics-reference';
const manifestEntry = consumerDocumentationManifest
  .find(candidate => candidate.id === 'diagnostics-reference');
if (manifestEntry === undefined) throw new Error('The diagnostics reference manifest entry is missing.');
const document = consumerDocumentationBundle.find(candidate => candidate.id === 'diagnostics-reference');
if (document === undefined) throw new Error('The generated diagnostics reference is missing.');
const reference = createConsumerDiagnosticReferenceRepresentation(canonicalTopicDocuments);
const releaseBytes = readFileSync(fileURLToPath(new URL(
  '../../../workflow-designer-docs/release/diagnostic-reference.md', import.meta.url,
)), 'utf8');

const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'diagnostics-reference-spec', version: '1.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

describe('Story 6.23 diagnostics reference through MCP', () => {
  test('equals the real MCP diagnostic catalogue semantically in declaration order', async () => {
    const { client, server } = await connectClient();
    try {
      const response = await client.readResource({ uri: 'bwd://catalog/diagnostics' });
      const content = response.contents[0];
      if (content === undefined || !('text' in content)) {
        throw new Error('Diagnostic catalogue did not return text.');
      }
      const catalogue = JSON.parse(content.text) as {
        diagnosticCatalogVersion: string;
        diagnostics: readonly { code: string; topicId: string }[];
      };
      expect(catalogue.diagnosticCatalogVersion).toBe(reference.catalogueVersion);
      expect(catalogue.diagnostics).toEqual(
        reference.entries.map(({ code, topicId }) => ({ code, topicId })),
      );
    } finally {
      await client.close();
      await server.close();
    }
  });

  test('serves exact renderer bytes from release, consumer, knowledge, and MCP', async () => {
    const rendered = renderDiagnosticReferenceContent(reference);
    expect(releaseBytes).toBe(rendered);
    expect(document.content).toBe(rendered);
    expect(renderDiagnosticReferenceContent(
      createConsumerDiagnosticReferenceRepresentation(canonicalTopicDocuments),
    )).toBe(rendered);
    expect(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.find(candidate => candidate.uri === uri)?.text)
      .toBe(rendered);

    const { client, server } = await connectClient();
    try {
      const response = await client.readResource({ uri });
      expect(response.contents).toEqual([{ uri, mimeType: 'text/markdown', text: rendered }]);
    } finally {
      await client.close();
      await server.close();
    }
  });

  test('retains public identities and advertises fragments only as document navigation', async () => {
    ;
    const canonicalTopicIds = canonicalTopicDocuments.map(topic => topic.id);
    expect(manifestEntry).toMatchObject({
      id: 'diagnostics-reference',
      kind: 'generated-reference',
      title: 'Diagnostics reference',
      uri,
      relatedTopicIds: canonicalTopicIds,
    });
    const diagnosticReferenceKnowledge = WORKFLOW_DESIGNER_KNOWLEDGE_BASE
      .find(candidate => candidate.uri === uri);
    expect(diagnosticReferenceKnowledge?.outboundLinks)
      .toEqual([
        'bwd://docs/troubleshooting',
        'bwd://guidelines',
        'bwd://index',
      ]);
    expect(reference.topics.map(topic => topic.topicUri).sort())
      .toEqual(canonicalTopicIds.map(topicId => `bwd://topic/${topicId}`).sort());
    expect(reference.entries.every(entry => entry.directLink.startsWith(`${uri}#`))).toBe(true);

    const { client, server } = await connectClient();
    try {
      const resources = (await client.listResources()).resources;
      expect(resources.filter(resource => resource.uri === uri)).toHaveLength(1);
      expect(resources.some(resource => resource.uri.includes('#'))).toBe(false);
      const resourceUris = new Set(resources.map(resource => resource.uri));
      expect(diagnosticReferenceKnowledge?.outboundLinks.every(link => resourceUris.has(link)))
        .toBe(true);
      for (const topic of reference.topics) {
        const response = await client.readResource({ uri: topic.topicUri });
        expect(response.contents).toEqual([
          expect.objectContaining({ uri: topic.topicUri, mimeType: 'text/markdown' }),
        ]);
      }
      await expect(client.readResource({ uri: reference.entries[0]!.directLink }))
        .rejects.toThrow(/Unknown resource URI/u);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
