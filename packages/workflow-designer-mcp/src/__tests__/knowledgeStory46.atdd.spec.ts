import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult, ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, test } from 'vitest';
import { createWorkflowDesignerMcpServer } from '../server.js';
import { canonicalProfileExamples } from '@beehexa/workflow-designer-docs';
import { WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES } from '../promptRecipes.js';

// Epic AC4 requires recipes in resource/tool answers, not only in prompts/list.
// Check the existing recipe name without prescribing a new response field.
describe('Story 4.6 — discover canonical recipes from knowledge answers', () => {
  test.each(['resource', 'tool'] as const)(
    '[P1] AC4 %s answer exposes the canonical theme recipe',
    async surface => {
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'story-4-6-knowledge-atdd', version: '0.0.0' });
      const server = createWorkflowDesignerMcpServer();
      try {
        await Promise.all([
          server.connect(serverTransport),
          client.connect(clientTransport),
        ]);
        const response = surface === 'resource'
          ? await client.readResource({ uri: 'bwd://examples/profiles' })
          : await client.callTool({
            name: 'bwd_generate_example',
            arguments: { exampleId: 'theme' },
          });

        expect(
          JSON.stringify(response),
          `${surface} answer must let a theme designer discover its existing canonical prompt recipe`,
        ).toContain('bwd_recipe_theme');
        const content = surface === 'resource'
          ? (response as ReadResourceResult).contents[0]!
          : (response as CallToolResult).content[0]!;
        if (!('text' in content)) throw new Error('Expected a text knowledge response');
        const payload = JSON.parse(content.text);
        expect(payload.promptRecipes.bwd_recipe_theme)
          .toEqual(WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES.bwd_recipe_theme);
        if (surface === 'resource') {
          expect(payload.examples).toEqual(canonicalProfileExamples);
          expect(payload.promptRecipes).toEqual(WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES);
        } else {
          expect(payload.data).toEqual(canonicalProfileExamples.find(example => example.id === 'theme'));
          expect(Object.keys(payload.promptRecipes)).toEqual(['bwd_recipe_theme']);
        }
      } finally {
        await Promise.all([client.close(), server.close()]);
      }
    },
  );
  test.each([
    ['node-rules', 'bwd_recipe_node_template'],
    ['tokens-and-shape', 'bwd_recipe_semantic_tokens'],
  ] as const)('secondary example %s discovers only its applicable recipe', async (exampleId, recipeName) => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'story-4-6-secondary-example', version: '0.0.0' });
    const server = createWorkflowDesignerMcpServer();
    try {
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const response = await client.callTool({ name: 'bwd_generate_example', arguments: { exampleId } });
      const content = (response as CallToolResult).content[0]!;
      if (!('text' in content)) throw new Error('Expected a text example response');
      const payload = JSON.parse(content.text);
      expect(payload.data).toEqual(canonicalProfileExamples.find(example => example.id === exampleId));
      expect(payload.promptRecipes).toEqual({ [recipeName]: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES[recipeName] });
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
