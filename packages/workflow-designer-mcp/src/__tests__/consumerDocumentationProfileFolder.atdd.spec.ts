import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  consumerDocumentationBundle,
  consumerDocumentationManifest,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';

const chapter = consumerDocumentationBundle.find(document => document.id === 'designer-profile-contract');
if (chapter === undefined) throw new Error('The designer-profile-contract document is missing.');
const manifestEntry = consumerDocumentationManifest.find(document => document.id === 'designer-profile-contract');
if (manifestEntry === undefined) throw new Error('The designer-profile-contract manifest entry is missing.');
const uri = 'bwd://docs/designer-profile-contract';
const generated = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === uri);

const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'profile-folder-docs-spec', version: '0.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

describe('Story 6.20 profile folder offline delivery (ATDD)', () => {
  test('[P0] retains stable identity and navigation', () => {
    expect(generated).toHaveLength(1);
    expect(manifestEntry.uri).toBe(uri);
    expect(manifestEntry.relatedTopicIds).toEqual(['customization', 'storage', 'import-export']);
    expect(generated[0]!.outboundLinks).toEqual(expect.arrayContaining([
      'bwd://topic/storage', 'bwd://topic/import-export',
    ]));
  });

  test('[P0] serves the exact authored chapter bytes once through the stable resource', async () => {
    expect(generated[0]!.text).toBe(chapter.content);
    const { client, server } = await connectClient();
    try {
      const response = await client.readResource({ uri });
      expect(response.contents).toEqual([{ uri, mimeType: 'text/markdown', text: chapter.content }]);
      const resources = (await client.listResources()).resources;
      expect(resources.filter(resource => resource.uri === uri)).toHaveLength(1);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
