import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  resolveDesignerTheme,
  validateDesignerThemeDeclarations,
} from '@beehexa/workflow-designer-profile';
import {
  PROJECTED_THEME_STYLE_REGIONS,
} from '@beehexa/workflow-designer-core';
import {
  canonicalProfileExamples,
  consumerDocumentationBundle,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { createWorkflowDesignerMcpServer } from '../server.js';

const chapter = (id: string): string => {
  const document = consumerDocumentationBundle.find(candidate => candidate.id === id);
  expect(document, `missing ${id}`).toBeDefined();
  return document?.content ?? '';
};

const tableRows = (content: string): readonly (readonly string[])[] =>
  content.split('\n')
    .filter(line => /^\| `[^`]+` \| (?:projecting|non-projecting) \|/.test(line))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));

describe('Story 6.11 styling semantics (ATDD)', () => {
  ;

  test('[P1] reconstructs every public region disposition exactly once', () => {
    const content = chapter('global-styling');
    const rows = tableRows(content);
    const rowRegions = rows.map(row => row[0]!.slice(1, -1));
    expect(rowRegions).toEqual(DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.map(row => row.region));
    expect(new Set(rowRegions).size).toBe(rows.length);
    expect(PROJECTED_THEME_STYLE_REGIONS).toEqual(
      DESIGNER_THEME_STYLE_REGION_DISPOSITIONS
        .filter(row => row.disposition === 'projecting')
        .map(row => row.region),
    );
    for (const [index, disposition] of DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.entries()) {
      const row = rows[index];
      expect(row?.[1]).toBe(disposition.disposition);
      if (disposition.disposition === 'projecting') {
        expect(row?.[2]).toBe(disposition.properties === 'all'
          ? 'all 22 (subject to target semantics)'
          : disposition.properties.map(property => `\`${property}\``).join(', '));
        expect(row?.slice(3, 6)).toEqual([
          `\`${disposition.targets.vanilla}\``,
          `\`${disposition.targets.react}\``,
          `\`${disposition.targets.vue}\``,
        ]);
      } else {
        expect(row?.[6]).toBe(disposition.reason);
        expect(row?.[7]).toBe(disposition.revisitTrigger);
      }
    }
    expect(content).toContain('severity-warning `DESIGNER_THEME_STYLE_NOT_PROJECTED`');
    expect(content).toContain('declaration path, region, and product-owned reason');
    expect(content).toContain('warning names the property');
    expect(content).toContain('profile remains usable');
  });

  test('[P1] documents and executes root-to-leaf token and per-property style inheritance', () => {
    const declarations = validateDesignerThemeDeclarations({
      base: {
        parentId: 'dark', tokens: { 'node.radius': 8 },
        styles: { node: { borderColor: '#334155', borderWidth: 1 } },
      },
      operations: {
        parentId: 'base', tokens: { 'node.radius': 12 },
        styles: { node: { borderWidth: 3 }, nodeTitle: { color: '#e2e8f0' } },
      },
    });
    const resolved = resolveDesignerTheme('operations', declarations);
    expect(resolved.id).toBe('operations');
    expect(resolved.tokens['node.radius']).toBe(12);
    expect(resolved.styles.node).toEqual({ borderColor: '#334155', borderWidth: 3 });
    expect(resolved.styles.nodeTitle).toEqual({ color: '#e2e8f0' });
    expect(Object.keys(resolved)).toEqual(['id', 'tokens', 'styles']);
    expect(Object.isFrozen(resolved) && Object.isFrozen(resolved.tokens) && Object.isFrozen(resolved.styles)).toBe(true);
    const content = chapter('global-styling');
    expect(content).toContain('recursively frozen `{ id, tokens, styles }`');
    expect(content).toContain('Resolution walks root to leaf');
    expect(content).toContain('styles merge independently by region and property');
    for (const code of [
      'DESIGNER_PROFILE_THEME_UNSUPPORTED', 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
      'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE', 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
      'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED', 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      'DESIGNER_PROFILE_INVALID_INPUT', 'DESIGNER_PROFILE_MISSING_FIELD',
    ]) expect(content).toContain(code);
    const semanticTokens = canonicalProfileExamples.find(example => example.id === 'semantic-tokens');
    expect(semanticTokens).toBeDefined();
    expect(Object.keys(semanticTokens?.profile.tokens ?? {})).toHaveLength(0);
    expect(semanticTokens?.profile.themes?.operations?.tokens).toBeDefined();
    expect(semanticTokens?.sources.some(source =>
      source.fieldPath === '$.themes.<themeId>.tokens')).toBe(true);
  });

  ;

  ;

  test('[P1] serves both stable styling resources once through in-memory MCP', async () => {
    const server = createWorkflowDesignerMcpServer();
    const client = new Client({ name: 'styling-semantics-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const listed = await client.listResources();
      for (const id of ['global-styling', 'styles-and-content-overrides']) {
        const uri = `bwd://docs/${id}`;
        expect(listed.resources.filter(resource => resource.uri === uri)).toHaveLength(1);
        const read = await client.readResource({ uri });
        expect(read.contents).toEqual([expect.objectContaining({ uri, text: chapter(id) })]);
      }
    } finally {
      await client.close();
      await server.close();
    }
  });
});
