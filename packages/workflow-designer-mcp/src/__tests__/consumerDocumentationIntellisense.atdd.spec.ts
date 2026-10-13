import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  consumerDocumentationBundle,
  consumerDocumentationManifest,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';

const uri = 'bwd://docs/vscode-intellisense-mcp';
const chapter = consumerDocumentationBundle.find(({ id }) => id === 'vscode-intellisense-mcp');
if (chapter === undefined) throw new Error('The vscode-intellisense-mcp document is missing.');
const manifestEntry = consumerDocumentationManifest.find(({ id }) => id === chapter.id);
if (manifestEntry === undefined) throw new Error('The vscode-intellisense-mcp manifest entry is missing.');
const generated = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === uri);

const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'intellisense-docs-spec', version: '0.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

describe('Story 6.22 IntelliSense documentation offline delivery (ATDD)', () => {
  test('[P0] preserves stable public identity and navigation', () => {
    expect(manifestEntry).toMatchObject({
      uri,
      relatedTopicIds: ['host-integration', 'onboarding'],
    });
    expect(generated).toHaveLength(1);
    expect(generated[0]!.outboundLinks).toEqual(expect.arrayContaining([
      'bwd://topic/host-integration',
      'bwd://topic/onboarding',
    ]));
  });

  test('[P0] keeps authored, generated, and in-memory resource bytes exact', async () => {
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
