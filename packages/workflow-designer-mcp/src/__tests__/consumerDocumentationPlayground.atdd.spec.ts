import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  consumerDocumentationBundle,
  consumerDocumentationManifest,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';

const chapter = consumerDocumentationBundle.find(document => document.id === 'playground');
if (chapter === undefined) throw new Error('The playground document is missing.');
const manifestEntry = consumerDocumentationManifest.find(document => document.id === 'playground');
if (manifestEntry === undefined) throw new Error('The playground manifest entry is missing.');
const generated = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.find(document => document.uri === 'bwd://docs/playground');
if (generated === undefined) throw new Error('The generated playground resource is missing.');

const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'playground-docs-spec', version: '0.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

describe('Story 6.19 playground offline delivery (ATDD)', () => {
  test('[P0] retains stable public identity and navigation', () => {
    expect(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === 'bwd://docs/playground'))
      .toHaveLength(1);
    expect(manifestEntry.uri).toBe('bwd://docs/playground');
    expect(manifestEntry.relatedTopicIds).toEqual(['playground', 'host-integration', 'storage']);
    expect(generated.outboundLinks).toEqual(expect.arrayContaining([
      'bwd://topic/playground', 'bwd://topic/host-integration', 'bwd://topic/storage',
    ]));
  });

  test('[P0] serves exact authored playground bytes from the generated resource', async () => {
    expect(generated.text).toBe(chapter.content);
    const { client, server } = await connectClient();
    try {
      const response = await client.readResource({ uri: 'bwd://docs/playground' });
      expect(response.contents).toEqual([{
        uri: 'bwd://docs/playground', mimeType: 'text/markdown', text: chapter.content,
      }]);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
