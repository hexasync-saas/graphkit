import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  DESIGNER_CONNECTIVITY_STROKES,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_PROFILE_LIMITS,
  compileDesignerProfile,
} from '@beehexa/workflow-designer-profile';
import {
  CONTENT_RESOLUTION_PRECEDENCE,
  compile,
  type WorkflowDefinition,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import {
  CANONICAL_TYPE_RESOLUTION_EXAMPLE,
  canonicalTopicDocuments,
  consumerDocumentationBundle,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { createWorkflowDesignerMcpServer } from '../server.js';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2) ? true : false;
const workflowStepKeysAreExact: Equal<
  keyof WorkflowStep,
  'id' | 'key' | 'type' | 'displayType' | 'provider' | 'next' | 'rootStep'
> = true;
const emptyWorkflowStep: WorkflowStep = {};
const workflowWithSeparateEntry: WorkflowDefinition = {
  name: 'entry contract',
  entryStepIdentity: 'start',
  steps: [{ id: 'start' }],
};

const document = consumerDocumentationBundle.find(entry => entry.id === 'designer-profile-contract');
if (!document) throw new Error('The designer-profile-contract document is missing.');
const topic = canonicalTopicDocuments.find(entry => entry.id === 'node-rules');
if (!topic) throw new Error('The node-rules topic is missing.');
const chain = topic.fields.find(field => field.path === '$.typeResolutionChain');
if (!chain) throw new Error('The canonical type-resolution chain is missing.');
const jsonCodeBlocks = (markdown: string): readonly unknown[] =>
  [...markdown.matchAll(/```json\n([\s\S]*?)\n```/g)].map(match => JSON.parse(match[1]!) as unknown);
const shape = { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } } as const;
const profile = (nodeRules: readonly unknown[], connectivityRules: readonly unknown[] = []) => ({
  schemaVersion: 1,
  metadata: { id: 'type-resolution-gate', name: 'Type resolution gate' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: { default: shape, unknown: shape, action: shape, target: shape, alternate: shape, ' ': shape },
  nodeRules,
  connectivityRules,
  canvas: {},
  sampleWorkflows: [],
});
const rule = (id: string, priority: number, matcher: Readonly<Record<string, unknown>>, shapeId: string, extra = {}) => ({
  id, enabled: true, priority, matcher, result: { shapeId, ...extra },
});
const compileStep = async (nodeRules: readonly unknown[], step: Readonly<Record<string, unknown>>) => {
  const result = await compile({
    profile: profile(nodeRules),
    workflow: { id: 'gate', name: 'Gate', steps: [step] },
    design: { schemaVersion: 1, workflowPath: ['gate'], nodes: {}, edges: {} },
    registrations: [{
      hostId: 'gate', routeId: 'gate', protocolVersion: 1,
      adapter: { id: 'gate-adapter', protocolVersion: 1, capabilities: [] },
    }],
  });
  if (!result.ok) throw new Error(result.diagnostics.map(diagnostic => diagnostic.code).join(','));
  return result.scene.nodes[0]!;
};
const compileConnection = async () => {
  const result = await compile({
    profile: profile([
      rule('source', 10, { id: 'start' }, 'action'),
      rule('target', 10, { id: 'target' }, 'target'),
    ]),
    workflow: {
      id: 'connection-gate',
      name: 'Connection gate',
      steps: [{ id: 'start', rootStep: true, next: 'target' }, { id: 'target' }],
    },
    design: { schemaVersion: 1, workflowPath: ['connection-gate'], nodes: {}, edges: {} },
    registrations: [{
      hostId: 'gate', routeId: 'connection-gate', protocolVersion: 1,
      adapter: { id: 'gate-adapter', protocolVersion: 1, capabilities: [] },
    }],
  });
  if (!result.ok) throw new Error(result.diagnostics.map(diagnostic => diagnostic.code).join(','));
  return result.scene;
};

describe('Story 6.13 type-to-appearance documentation (ATDD)', () => {
  test('publishes exactly five ordered steps and exact public tuples', () => {
    const section = document.content.split('\n## Five-step type-to-appearance resolution\n')[1]?.split('\n## Validation, YAML activation')[0] ?? '';
    expect([...section.matchAll(/^### Step (\d) —/gm)].map(match => Number(match[1]))).toEqual([1, 2, 3, 4, 5]);
    expect(section).toContain(DESIGNER_NODE_RULE_PRECEDENCE.join(' → '));
    expect(section).toContain(DESIGNER_CONNECTIVITY_RULE_PRECEDENCE.join(' → '));
    expect(section).toContain('JSONata is the alternative branch');
    expect(section).toContain('specificity is zero');
    for (const field of DESIGNER_NODE_RULE_MATCH_FIELDS) expect(section).toContain(`| \`${field}\` | optional |`);
    expect(section).toContain('`WorkflowDefinition.entryStepIdentity` is separately optional');
    expect(section).toContain("only the resolved connection `color` comes from the active theme's `connection.stroke` token");
    expect(section).toContain('`edge` is `orthogonal`/`solid`');
    expect(section).toContain('`marker` is `closed-triangle`/`end`');
    expect(section).toContain('both handle forms are `circle`');
  });

  test('pins Model, Profile, and Core boundaries against public authorities', async () => {
    expect(workflowStepKeysAreExact).toBe(true);
    expect(DESIGNER_PROFILE_LIMITS.maxStringLength).toBe(16_384);
    expect(emptyWorkflowStep).toEqual({});
    expect(workflowWithSeparateEntry.entryStepIdentity).toBe('start');
    expect(DESIGNER_NODE_RULE_MATCH_FIELDS).not.toContain('entryStepIdentity');

    const invalidOnly = await compileStep([
      rule('invalid-only', 10, { unsupported: 'retained' }, 'action'),
    ], { id: 'invalid', rootStep: true });
    expect(invalidOnly.classification.shapeId).toBe('unknown');
    expect(invalidOnly.classificationTrace.fallback).toEqual({
      shapeId: 'unknown',
      reason: 'invalid-rule',
    });

    const invalidButInapplicable = await compileStep([
      rule('invalid-inapplicable', 20, { type: 'EXPECTED', unsupported: 'retained' }, 'action'),
    ], { id: 'ordinary-fallback', type: 'OTHER', rootStep: true });
    expect(invalidButInapplicable.classification.shapeId).toBe('default');
    expect(invalidButInapplicable.classificationTrace.fallback).toEqual({
      shapeId: 'default',
      reason: 'no-match',
    });

    const signedZeroMiss = await compileStep([
      rule('positive-zero', 10, { next: 0 }, 'action'),
    ], { id: 'signed-zero', next: -0, rootStep: true });
    expect(signedZeroMiss.classification.shapeId).toBe('default');

    const whitespaceResult = compileDesignerProfile(profile([
      rule('whitespace-values', 10, { type: 'SPACE' }, ' ', {
        semanticRole: ' ', styleKey: ' ', connectivityKey: ' ',
      }),
    ]));
    expect(whitespaceResult.nodeRules[0]?.result).toEqual({
      shapeId: ' ', semanticRole: ' ', styleKey: ' ', connectivityKey: ' ',
    });
    expect(() => compileDesignerProfile(profile([
      rule('blank-content', 10, { type: 'SPACE' }, 'action', { contentKey: ' ' }),
    ]))).toThrow();
    expect(() => compileDesignerProfile({
      ...profile([rule('needs-fallbacks', 10, { type: 'X' }, 'action')]),
      shapes: { action: shape },
    })).toThrow();

    const wildcard = compileDesignerProfile(profile([], [{
      id: 'source-wildcard', enabled: true, priority: 1,
      selector: { sourceShapeId: 'action' },
      appearance: CANONICAL_TYPE_RESOLUTION_EXAMPLE.resolvedAppearance,
    }]));
    expect(wildcard.connectivityRules[0]?.selector).toEqual({ sourceShapeId: 'action' });
    expect(() => compileDesignerProfile(profile([], [{
      id: 'invented-selector', enabled: true, priority: 1,
      selector: { connectivityKey: 'flow' },
      appearance: CANONICAL_TYPE_RESOLUTION_EXAMPLE.resolvedAppearance,
    }]))).toThrow();

    expect(CONTENT_RESOLUTION_PRECEDENCE).toEqual(['inline', 'custom', 'shape', 'global']);
    const carried = await compileStep([
      rule('carried-values', 10, { type: 'CARRIED' }, 'action', {
        contentKey: 'content', semanticRole: 'role', styleKey: 'style', connectivityKey: 'flow',
      }),
    ], { id: 'carried', type: 'CARRIED', rootStep: true });
    expect(carried.classification).toEqual({
      shapeId: 'action',
      contentKey: 'content',
      semanticRole: 'role',
      styleKey: 'style',
      connectivityKey: 'flow',
    });
    const fallbackScene = await compileConnection();
    expect(fallbackScene.routes).toHaveLength(1);
    expect(fallbackScene.routes[0]?.connectionAppearance).toEqual({
      color: fallbackScene.theme.tokens['connection.stroke'],
      edge: { path: 'orthogonal', stroke: 'solid' },
      marker: { form: 'closed-triangle', placement: 'end' },
      sourceHandle: { form: 'circle' },
      targetHandle: { form: 'circle' },
    });
  });

  test('shares one complete canonical example accepted by current vocabularies', () => {
    expect(topic.version).toBe('1.6.0');
    expect(chain.examples).toEqual([CANONICAL_TYPE_RESOLUTION_EXAMPLE]);
    const example = CANONICAL_TYPE_RESOLUTION_EXAMPLE;
    expect(example.winningNodeRule.result.shapeId).toBe(example.shapeId);
    expect(example.resolvedTargetShapeId).toBe(example.winningConnectivityRule.selector.targetShapeId);
    expect(example.winningConnectivityRule.appearance).toEqual(example.resolvedAppearance);
    expect(() => compileDesignerProfile(profile(
      [example.winningNodeRule],
      [example.winningConnectivityRule],
    ))).not.toThrow();
    expect(document.content).toContain(JSON.stringify(example, null, 2));
    expect(['default', 'unknown', 'action', 'target']).toEqual(expect.arrayContaining([
      example.shapeId,
      example.winningConnectivityRule.selector.targetShapeId,
    ]));
    expect(DESIGNER_CONNECTIVITY_EDGE_PATHS).toContain(example.resolvedAppearance.edge.path);
    expect(DESIGNER_CONNECTIVITY_STROKES).toContain(example.resolvedAppearance.edge.stroke);
    expect(DESIGNER_CONNECTIVITY_MARKER_FORMS).toContain(example.resolvedAppearance.marker.form);
    expect(DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS).toContain(example.resolvedAppearance.marker.placement);
    expect(DESIGNER_CONNECTIVITY_HANDLE_FORMS).toContain(example.resolvedAppearance.sourceHandle.form);
    expect(DESIGNER_CONNECTIVITY_HANDLE_FORMS).toContain(example.resolvedAppearance.targetHandle.form);
    expect(Object.keys(example.resolvedAppearance)).toEqual(['color', 'edge', 'marker', 'sourceHandle', 'targetHandle']);
    const chainDefault = chain.defaultValue as Readonly<{
      noMatchAppearance: Readonly<{
        colorSource: string;
        edge: Readonly<{ path: string; stroke: string }>;
        marker: Readonly<{ form: string; placement: string }>;
        sourceHandle: Readonly<{ form: string }>;
        targetHandle: Readonly<{ form: string }>;
      }>;
    }>;
    expect(chainDefault.noMatchAppearance).toEqual({
      colorSource: 'activeTheme.tokens.connection.stroke',
      edge: { path: 'orthogonal', stroke: 'solid' },
      marker: { form: 'closed-triangle', placement: 'end' },
      sourceHandle: { form: 'circle' },
      targetHandle: { form: 'circle' },
    });
    expect(DESIGNER_CONNECTIVITY_EDGE_PATHS).toContain(chainDefault.noMatchAppearance.edge.path);
    expect(DESIGNER_CONNECTIVITY_STROKES).toContain(chainDefault.noMatchAppearance.edge.stroke);
    expect(DESIGNER_CONNECTIVITY_MARKER_FORMS).toContain(chainDefault.noMatchAppearance.marker.form);
    expect(DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS).toContain(chainDefault.noMatchAppearance.marker.placement);
    expect(DESIGNER_CONNECTIVITY_HANDLE_FORMS).toContain(chainDefault.noMatchAppearance.sourceHandle.form);
    expect(DESIGNER_CONNECTIVITY_HANDLE_FORMS).toContain(chainDefault.noMatchAppearance.targetHandle.form);
  });

  test('serves both stable resources once without identity drift', async () => {
    const server = createWorkflowDesignerMcpServer();
    const client = new Client({ name: 'type-resolution-documentation-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const listed = await client.listResources();
      const uris = ['bwd://docs/designer-profile-contract', 'bwd://topic/node-rules'] as const;
      expect(listed.resources.filter(resource => resource.uri === uris[0])).toHaveLength(1);
      for (const uri of uris) {
        const expected = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(resource => resource.uri === uri);
        expect(expected).toHaveLength(1);
        const read = await client.readResource({ uri });
        expect(read.contents).toEqual([{
          uri,
          mimeType: 'text/markdown',
          text: expected[0]!.text,
        }]);
      }
      const renderedExample = JSON.stringify(CANONICAL_TYPE_RESOLUTION_EXAMPLE, null, 2);
      expect(document.content).toContain(renderedExample);
      expect(chain.examples).toEqual([CANONICAL_TYPE_RESOLUTION_EXAMPLE]);
      const topicText = WORKFLOW_DESIGNER_KNOWLEDGE_BASE
        .find(resource => resource.uri === 'bwd://topic/node-rules')?.text;
      expect(topicText).toBeTypeOf('string');
      expect(jsonCodeBlocks(topicText ?? '')).toContainEqual(CANONICAL_TYPE_RESOLUTION_EXAMPLE);
    } finally {
      await Promise.allSettled([client.close(), server.close()]);
    }
  });
});
