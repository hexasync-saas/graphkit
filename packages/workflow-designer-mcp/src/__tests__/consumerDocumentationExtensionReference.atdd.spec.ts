import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  consumerDocumentationBundle,
  consumerDocumentationIndex,
  consumerDocumentationManifest,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';

const chapter = consumerDocumentationBundle.find(document => document.id === 'vscode-intellisense-mcp');
if (chapter === undefined) throw new Error('The vscode-intellisense-mcp document is missing.');
const manifestEntry = consumerDocumentationManifest.find(document => document.id === 'vscode-intellisense-mcp');
if (manifestEntry === undefined) throw new Error('The vscode-intellisense-mcp manifest entry is missing.');
const uri = 'bwd://docs/vscode-intellisense-mcp';
const generated = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === uri);

const connectClient = async (
  identity = { name: 'extension-reference-docs-spec', version: '0.0.0' },
) => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client(identity);
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

describe('Story 6.21 extension reference offline delivery (ATDD)', () => {
  test('[P0] retains stable identity and navigation', () => {
    expect(generated).toHaveLength(1);
    expect(manifestEntry.uri).toBe(uri);
    expect(manifestEntry.relatedTopicIds).toEqual(['host-integration', 'onboarding']);
    expect(generated[0]!.outboundLinks).toEqual(expect.arrayContaining([
      'bwd://topic/host-integration', 'bwd://topic/onboarding',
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

describe('Story 6.30 configured-client knowledge-index read (ATDD)', () => {
  test('[P0] Claude Code 2.1.289 reads one non-empty Markdown bwd://index from the real server', async () => {
    const indexUri = 'bwd://index';
    const { client, server } = await connectClient({ name: 'claude-code', version: '2.1.289' });
    try {
      const response = await client.readResource({ uri: indexUri });
      expect(response.contents).toHaveLength(1);
      const content = response.contents[0]!;
      expect(content).toMatchObject({ uri: indexUri, mimeType: 'text/markdown' });
      expect('text' in content).toBe(true);
      if (!('text' in content)) throw new Error('bwd://index was not returned as text.');
      expect(content.text.trim()).not.toHaveLength(0);
      for (const row of consumerDocumentationIndex.filter(row => row.locatorKind === 'mcp-uri')) {
        expect(content.text, row.id).toContain(row.locator);
      }

      const advertised = (await client.listResources()).resources;
      expect(advertised.filter(resource => resource.uri === indexUri)).toHaveLength(1);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
