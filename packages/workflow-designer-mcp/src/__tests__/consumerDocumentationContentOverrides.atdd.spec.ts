import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  bootstrapVisualResourceRegistry,
  type WorkflowDesign,
} from '@beehexa/workflow-designer-model';
import { DESIGNER_PROFILE_JSON_SCHEMA } from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';


const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'content-overrides-spec', version: '0.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return { client, server };
};

describe('Story 6.15 content overrides public authority (ATDD)', () => {
  ;

  test('[P1] separates absent Profile stages from real host instance styling', () => {
    const properties = DESIGNER_PROFILE_JSON_SCHEMA.properties as Readonly<Record<string, unknown>>;
    expect(properties).not.toHaveProperty('style');
    expect(properties).not.toHaveProperty('presentationRules');
    expect(properties).not.toHaveProperty('contentRegions');

    const design: WorkflowDesign = {
      schemaVersion: 1,
      workflowPath: [],
      nodes: { step: { workflowPath: [], nodeId: 'step', style: { opacity: 0.5 } } },
      edges: {},
    };
    expect(design.nodes.step?.style).toEqual({ opacity: 0.5 });
  });

  test('[P1] exercises deny-by-default visual resources with accessible fallback', () => {
    const registry = bootstrapVisualResourceRegistry({
      registrations: [],
      fallback: {
        id: 'fallback.icon',
        kind: 'icon',
        contribution: 'fallback',
        accessibleLabel: 'Default workflow icon',
      },
    });
    const candidates = [
      'https://untrusted.example/icon.svg',
      'data:image/svg+xml,<svg/>',
      'file:///etc/passwd',
      'command:workbench.action.openSettings',
      'node:fs',
      '../../module',
      '<svg><script>alert(1)</script></svg>',
    ];

    for (const candidate of candidates) {
      const resolved = registry.resolve(candidate);
      if (resolved.status !== 'fallback') {
        throw new Error(`Unsafe visual candidate resolved: ${candidate}`);
      }
      expect(resolved.accessibleLabel).toBe('Default workflow icon');
      expect(resolved.diagnostic.code).toBe('INVALID_VISUAL_RESOURCE_CANDIDATE');
    }
  });

  ;

  test('[P1] serves exact stable chapter, topic, and glossary bytes through MCP', async () => {
    const { client, server } = await connectClient();
    try {
      for (const uri of [
        'bwd://docs/styles-and-content-overrides',
        'bwd://topic/inline-content',
        'bwd://docs/glossary',
      ]) {
        const expected = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.find(document => document.uri === uri)?.text;
        expect(expected).toBeDefined();
        const response = await client.readResource({ uri });
        expect(response.contents).toEqual([{ uri, mimeType: 'text/markdown', text: expected }]);
      }
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
