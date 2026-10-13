import { describe, expect, expectTypeOf, it } from 'vitest';

import * as publicApi from '../index.js';
import type {
  ContentContext as PublicContentContext,
  ContentDelivery as PublicContentDelivery,
  ContentResolution as PublicContentResolution,
  WorkflowRendererNode as PublicWorkflowRendererNode,
} from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type ContentSource = 'inline' | 'custom' | 'shape' | 'global';
type TraceEntry = Readonly<{
  source: ContentSource;
  key: string | null;
  outcome: 'absent' | 'selected' | 'shadowed';
}>;
type ContentTrace = Readonly<{
  precedence: readonly ContentSource[];
  candidates: readonly TraceEntry[];
  selectedSource: ContentSource | null;
  selectedKey: string | null;
}>;
type Diagnostic = Readonly<{
  id: string;
  code: string;
  workflowPath: readonly string[];
  sourceStepIdentity?: string;
  phase?: string;
  routeId?: string;
}>;
type ContentContext = Readonly<{
  schemaVersion: 1;
  sourceStep: Row;
  classification: Row;
  shape: Row;
  presentation: Readonly<{
    bounds: Row;
    contentSafeArea: Row;
    accessibleName: string;
    visualLabel: string;
    style?: Row;
  }>;
  designState?: Row;
  workflowPath: readonly string[];
  diagnostics: readonly Diagnostic[];
}>;
type ContentDelivery = Readonly<{
  schemaVersion: 1;
  key: string;
  source: ContentSource;
  region: 'full-content';
  context: ContentContext;
}>;
type ContentResolution = Readonly<{
  schemaVersion: 1;
  trace: ContentTrace;
  delivery: ContentDelivery | null;
}>;
type SceneNode = Readonly<{
  id: string;
  workflowPath: readonly string[];
  sourceStep: Row;
  classification: Row;
  designState?: Row;
  bounds: Row;
  shape?: Row;
  ports: readonly Row[];
  accessibleName: string;
  visualLabel: string;
  style?: Row;
  content: ContentResolution;
}>;
type Scene = Readonly<{
  nodes: readonly SceneNode[];
  routes: readonly Row[];
  diagnosticMarkers: readonly Row[];
  selection: Row;
  diagnostics: readonly Diagnostic[];
}>;
type CompileResult = Readonly<{
  ok: boolean;
  scene?: Scene;
  diagnostics: readonly Diagnostic[];
}>;
type CompileInput = Readonly<{
  profile: Row;
  workflow: Row;
  design: Row;
  registrations: readonly Row[];
}>;
type Compile = (input: CompileInput) => Promise<CompileResult>;
type Api = Readonly<{
  compile?: Compile;
  CONTENT_RESOLUTION_PRECEDENCE?: readonly ContentSource[];
}>;

const api = publicApi as unknown as Api;
const precedence = ['inline', 'custom', 'shape', 'global'] as const;

const requireCompile = (): Compile => {
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public profile-to-scene compiler');
  return api.compile;
};

const requireScene = (result: CompileResult): Scene => {
  expect(result.ok).toBe(true);
  expect(result.scene).toBeDefined();
  if (result.scene === undefined) throw new Error('Expected compiled scene');
  return result.scene;
};

const nodeBySourceId = (scene: Scene, sourceId: string): SceneNode => {
  const node = scene.nodes.find(candidate => candidate.sourceStep.id === sourceId);
  expect(node, `scene node for ${sourceId}`).toBeDefined();
  if (node === undefined) throw new Error(`Missing scene node for ${sourceId}`);
  return node;
};

const nodeByScope = (
  scene: Scene,
  workflowPath: readonly string[],
  sourceId: string,
): SceneNode => {
  const node = scene.nodes.find(candidate =>
    candidate.sourceStep.id === sourceId
    && candidate.workflowPath.length === workflowPath.length
    && candidate.workflowPath.every((segment, index) => segment === workflowPath[index]));
  expect(node, `scene node for ${workflowPath.join('/')}:${sourceId}`).toBeDefined();
  if (node === undefined) throw new Error(`Missing scene node for ${workflowPath.join('/')}:${sourceId}`);
  return node;
};

const requireDelivery = (node: SceneNode): ContentDelivery => {
  expect(node.content.delivery).not.toBeNull();
  if (node.content.delivery === null) throw new Error('Expected content delivery');
  return node.content.delivery;
};

const fixedShape = (contentKey?: string): Row => ({
  geometry: 'rectangle',
  sizing: { mode: 'fixed', width: 260, height: 76 },
  ...(contentKey === undefined ? {} : { contentKey }),
});

const resizableShape = (contentKey?: string): Row => ({
  geometry: 'rectangle',
  sizing: {
    mode: 'resizable',
    initialWidth: 260,
    initialHeight: 76,
    minWidth: 180,
    minHeight: 60,
    maxWidth: 480,
    maxHeight: 220,
  },
  ...(contentKey === undefined ? {} : { contentKey }),
});

const rule = (
  id: string,
  stepId: string,
  shapeId: string,
  contentKey?: string,
  priority = 20,
): Row => ({
  id,
  enabled: true,
  priority,
  matcher: { id: stepId },
  result: {
    shapeId,
    ...(contentKey === undefined ? {} : { contentKey }),
  },
});

const profile = (overrides: MutableRow = {}): Row => ({
  schemaVersion: 1,
  metadata: { id: 'semantic-content-atdd', name: 'Semantic content ATDD' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  fallbackContentKey: 'global-card',
  shapes: {
    default: fixedShape(),
    unknown: fixedShape(),
    card: fixedShape('shape-card'),
    plain: fixedShape(),
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
  ...overrides,
});

const registration: MutableRow = {
  hostId: 'semantic-content-atdd',
  routeId: 'content-preview',
  protocolVersion: 1,
  adapter: { id: 'headless-contract', protocolVersion: 1, capabilities: [] },
};

const input = (
  designerProfile: Row,
  workflow: Row,
  design: Row,
  registrations: readonly Row[] = [registration],
): CompileInput => ({ profile: designerProfile, workflow, design, registrations });

const expectedTrace = (
  entries: readonly TraceEntry[],
  selectedSource: ContentSource,
  selectedKey: string,
): ContentTrace => ({
  precedence,
  candidates: entries,
  selectedSource,
  selectedKey,
});

const shellProjection = (scene: Scene, node: SceneNode): Row => ({
  bounds: node.bounds,
  shape: node.shape,
  ports: node.ports,
  accessibleName: node.accessibleName,
  visualLabel: node.visualLabel,
  style: node.style,
  selection: scene.selection,
  diagnostics: scene.diagnostics,
  diagnosticMarkers: scene.diagnosticMarkers,
  routes: scene.routes,
});

describe('Story 1.9 — semantic node content resolution in core', () => {
  it('[P0] exports the public versioned content context, delivery, and resolution contracts', () => {
    expectTypeOf<PublicContentContext['schemaVersion']>().toEqualTypeOf<1>();
    expectTypeOf<PublicContentDelivery['context']>().toEqualTypeOf<PublicContentContext>();
    expectTypeOf<PublicContentResolution['delivery']>()
      .toEqualTypeOf<PublicContentDelivery | null>();
    expectTypeOf<PublicWorkflowRendererNode['content']>()
      .toEqualTypeOf<PublicContentResolution>();
  });
  it('[P0] resolves inline, custom, shape, and global candidates with a complete deterministic trace', async () => {
    const steps: MutableRow[] = [
      { id: 'inline', rootStep: true, name: 'Inline', next: 'custom' },
      { id: 'custom', name: 'Custom', next: 'shape' },
      {
        id: 'shape',
        name: 'Shape',
        next: 'global',
        contentKey: 'hostile-source-shape-card',
        rendererData: { contentKey: 'hostile-source-renderer-shape-card' },
      },
      {
        id: 'global',
        name: 'Global',
        contentKey: 'hostile-source-global-card',
        rendererData: { contentKey: 'hostile-source-renderer-global-card' },
      },
    ];
    const designerProfile = profile({
      nodeRules: [
        rule('inline-rule', 'inline', 'card', 'custom-card'),
        rule('custom-rule', 'custom', 'card', 'custom-card'),
        rule('shape-rule', 'shape', 'card'),
        rule('global-rule', 'global', 'plain'),
      ],
    });
    const design: Row = {
      schemaVersion: 1,
      workflowPath: ['content-preview'],
      nodes: {
        inline: {
          workflowPath: ['content-preview'],
          nodeId: 'inline',
          contentKey: 'inline-card',
        },
        shape: {
          workflowPath: ['content-preview'],
          nodeId: 'shape',
          rendererData: { contentKey: 'hostile-design-renderer-shape-card' },
        },
        global: {
          workflowPath: ['content-preview'],
          nodeId: 'global',
          rendererData: { contentKey: 'hostile-design-renderer-global-card' },
        },
      },
      edges: {},
    };
    const compileInput = input(designerProfile, {
      id: 'content-preview',
      name: 'Content preview',
      steps,
    }, design);

    const first = requireScene(await requireCompile()(compileInput));
    const second = requireScene(await requireCompile()(compileInput));
    expect(api.CONTENT_RESOLUTION_PRECEDENCE).toEqual(precedence);

    const expectations = {
      inline: expectedTrace([
        { source: 'inline', key: 'inline-card', outcome: 'selected' },
        { source: 'custom', key: 'custom-card', outcome: 'shadowed' },
        { source: 'shape', key: 'shape-card', outcome: 'shadowed' },
        { source: 'global', key: 'global-card', outcome: 'shadowed' },
      ], 'inline', 'inline-card'),
      custom: expectedTrace([
        { source: 'inline', key: null, outcome: 'absent' },
        { source: 'custom', key: 'custom-card', outcome: 'selected' },
        { source: 'shape', key: 'shape-card', outcome: 'shadowed' },
        { source: 'global', key: 'global-card', outcome: 'shadowed' },
      ], 'custom', 'custom-card'),
      shape: expectedTrace([
        { source: 'inline', key: null, outcome: 'absent' },
        { source: 'custom', key: null, outcome: 'absent' },
        { source: 'shape', key: 'shape-card', outcome: 'selected' },
        { source: 'global', key: 'global-card', outcome: 'shadowed' },
      ], 'shape', 'shape-card'),
      global: expectedTrace([
        { source: 'inline', key: null, outcome: 'absent' },
        { source: 'custom', key: null, outcome: 'absent' },
        { source: 'shape', key: null, outcome: 'absent' },
        { source: 'global', key: 'global-card', outcome: 'selected' },
      ], 'global', 'global-card'),
    } as const;

    for (const [sourceId, trace] of Object.entries(expectations)) {
      const node = nodeBySourceId(first, sourceId);
      const delivery = requireDelivery(node);
      expect(node.content.trace).toEqual(trace);
      expect(delivery).toMatchObject({
        schemaVersion: 1,
        key: trace.selectedKey,
        source: trace.selectedSource,
        region: 'full-content',
      });
      expect(Object.isFrozen(node.content)).toBe(true);
      expect(Object.isFrozen(node.content.trace)).toBe(true);
      expect(Object.isFrozen(node.content.trace.candidates)).toBe(true);
      expect(node.content.trace.candidates.every(Object.isFrozen)).toBe(true);
    }

    expect(first.nodes.map(node => node.content.trace))
      .toEqual(second.nodes.map(node => node.content.trace));
    expect(JSON.stringify(first.nodes.map(node => node.content.trace))).not.toContain('hostile-');

    const noKeyProfile = { ...profile({ nodeRules: [] }) } as MutableRow;
    delete noKeyProfile.fallbackContentKey;
    const noKeyScene = requireScene(await requireCompile()(input(
      noKeyProfile,
      {
        id: 'content-preview',
        name: 'No content key',
        steps: [{ id: 'none', rootStep: true, name: 'None' }],
      },
      {
        schemaVersion: 1,
        workflowPath: ['content-preview'],
        nodes: {},
        edges: {},
      },
    )));
    expect(nodeBySourceId(noKeyScene, 'none').content).toEqual({
      schemaVersion: 1,
      trace: {
        precedence,
        candidates: [
          { source: 'inline', key: null, outcome: 'absent' },
          { source: 'custom', key: null, outcome: 'absent' },
          { source: 'shape', key: null, outcome: 'absent' },
          { source: 'global', key: null, outcome: 'absent' },
        ],
        selectedSource: null,
        selectedKey: null,
      },
      delivery: null,
    });
  });
  it('[P0] ignores a whitespace-only dynamic content key and selects the next valid candidate', async () => {
    const scene = requireScene(await requireCompile()(input(
      profile({
        nodeRules: [{
          id: 'dynamic-blank-content',
          enabled: true,
          priority: 20,
          classifier: {
            language: 'jsonata',
            expression: '{"shapeId":"card","contentKey":"   "}',
          },
        }],
      }),
      {
        id: 'content-preview',
        name: 'Dynamic content preview',
        steps: [{ id: 'source', rootStep: true, name: 'Source' }],
        // Content precedence is not a T1 worker-startup deadline assertion; use the existing real T2 fixture pattern.
        subWorkflows: [{ id: 'depth-2', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [
          { id: 'depth-3', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [
            { id: 'depth-4', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [
              { id: 'depth-5', steps: [{ id: 'tier-marker', rootStep: true }] },
            ] },
          ] },
        ] }],
      },
      {
        schemaVersion: 1,
        workflowPath: ['content-preview'],
        nodes: {},
        edges: {},
      },
    )));
    const node = nodeBySourceId(scene, 'source');

    expect(node.classification).toEqual({ shapeId: 'card' });
    expect(node.content.trace).toEqual(expectedTrace([
      { source: 'inline', key: null, outcome: 'absent' },
      { source: 'custom', key: null, outcome: 'absent' },
      { source: 'shape', key: 'shape-card', outcome: 'selected' },
      { source: 'global', key: 'global-card', outcome: 'shadowed' },
    ], 'shape', 'shape-card'));
    expect(requireDelivery(node)).toMatchObject({
      key: 'shape-card',
      source: 'shape',
      region: 'full-content',
    });
  });
  it('[P0] selects shape fallback when a simple rule has no custom content key', async () => {
    const scene = requireScene(await requireCompile()(input(
      profile({
        nodeRules: [rule('static-without-content', 'source', 'card')],
      }),
      {
        id: 'content-preview',
        name: 'Static content preview',
        steps: [{ id: 'source', rootStep: true, name: 'Source' }],
      },
      {
        schemaVersion: 1,
        workflowPath: ['content-preview'],
        nodes: {},
        edges: {},
      },
    )));
    const node = nodeBySourceId(scene, 'source');

    expect(node.content.trace).toEqual(expectedTrace([
      { source: 'inline', key: null, outcome: 'absent' },
      { source: 'custom', key: null, outcome: 'absent' },
      { source: 'shape', key: 'shape-card', outcome: 'selected' },
      { source: 'global', key: 'global-card', outcome: 'shadowed' },
    ], 'shape', 'shape-card'));
    expect(requireDelivery(node)).toMatchObject({
      key: 'shape-card',
      source: 'shape',
      region: 'full-content',
    });
  });
  it('[P0] delivers exact source and design references in a frozen versioned node-scoped context without caller mutation', async () => {
    const authoredStyle: MutableRow = {
      fill: '#dbeafe',
      label: { color: '#0f172a', weight: 600 },
    };
    const sourceStep: MutableRow = {
      id: 'source',
      rootStep: true,
      name: 'Source',
      next: 'other',
      extensionPayload: { tenant: 'customer-a', count: 3 },
    };
    const nestedSourceStep: MutableRow = {
      id: 'source',
      rootStep: true,
      name: 'Nested source',
    };
    const authoredDesign: MutableRow = {
      workflowPath: ['content-preview'],
      nodeId: 'source',
      contentKey: 'inline-card',
      style: authoredStyle,
      rendererData: { hostHint: 'opaque' },
    };
    const designerProfile = profile({
      nodeRules: [
        rule('source-winner', 'source', 'card', 'custom-card', 30),
        rule('source-also-matches', 'source', 'plain', 'other-card', 20),
        rule('other-winner', 'other', 'card', 'other-node-card', 30),
        rule('other-also-matches', 'other', 'plain', 'other-node-secondary', 20),
      ],
    });
    const workflow: MutableRow = {
      id: 'content-preview',
      name: 'Content preview',
      steps: [
        sourceStep,
        { id: 'other', name: 'Other', next: 'missing-target' },
      ],
      subWorkflows: [{
        id: 'nested',
        name: 'Nested',
        steps: [nestedSourceStep],
      }],
    };
    const design: MutableRow = {
      schemaVersion: 1,
      workflowPath: ['content-preview'],
      nodes: {
        source: authoredDesign,
        stale: {
          workflowPath: ['content-preview'],
          nodeId: 'stale',
          position: { x: 1, y: 2 },
        },
      },
      edges: {},
    };
    const registrations = [registration];
    const compileInput = input(designerProfile, workflow, design, registrations);
    const before = JSON.stringify(compileInput);
    const sourceDescriptors = Object.getOwnPropertyDescriptors(sourceStep);
    const designDescriptors = Object.getOwnPropertyDescriptors(authoredDesign);

    const result = await requireCompile()(compileInput);
    const scene = requireScene(result);
    const node = nodeByScope(scene, ['content-preview'], 'source');
    const nestedNode = nodeByScope(scene, ['content-preview', 'nested'], 'source');
    const otherNode = nodeByScope(scene, ['content-preview'], 'other');
    const delivery = requireDelivery(node);
    const context = delivery.context;
    const nestedContext = requireDelivery(nestedNode).context;
    const otherContext = requireDelivery(otherNode).context;
    const selectedDiagnostic = scene.diagnostics.find(diagnostic =>
      diagnostic.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
      && diagnostic.sourceStepIdentity === 'source'
      && diagnostic.workflowPath.length === 1
      && diagnostic.workflowPath[0] === 'content-preview');
    const nestedDiagnostic = scene.diagnostics.find(diagnostic =>
      diagnostic.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
      && diagnostic.sourceStepIdentity === 'source'
      && diagnostic.workflowPath.length === 2
      && diagnostic.workflowPath[0] === 'content-preview'
      && diagnostic.workflowPath[1] === 'nested');
    const otherNodeDiagnostic = scene.diagnostics.find(diagnostic =>
      diagnostic.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
      && diagnostic.sourceStepIdentity === 'other');
    const routeDiagnostic = scene.diagnostics.find(diagnostic =>
      diagnostic.code === 'ROUTE_TARGET_MISSING'
      && diagnostic.sourceStepIdentity === 'other'
      && diagnostic.routeId !== undefined);
    const globalDiagnostic = scene.diagnostics.find(diagnostic =>
      diagnostic.phase === 'layout'
      && diagnostic.sourceStepIdentity === undefined
      && diagnostic.routeId === undefined);
    expect(selectedDiagnostic).toBeDefined();
    expect(nestedDiagnostic).toBeDefined();
    expect(otherNodeDiagnostic).toBeDefined();
    expect(routeDiagnostic).toBeDefined();
    expect(globalDiagnostic).toBeDefined();
    if (
      selectedDiagnostic === undefined
      || nestedDiagnostic === undefined
      || otherNodeDiagnostic === undefined
      || routeDiagnostic === undefined
      || globalDiagnostic === undefined
    ) {
      throw new Error('Expected exact node, route, and global diagnostic fixtures');
    }

    expect(delivery).toMatchObject({
      schemaVersion: 1,
      key: 'inline-card',
      source: 'inline',
      region: 'full-content',
    });
    expect(context.schemaVersion).toBe(1);
    expect(node.sourceStep).toBe(sourceStep);
    expect(nestedNode.sourceStep).toBe(nestedSourceStep);
    expect(context.sourceStep).toBe(sourceStep);
    expect(context.designState).toBe(authoredDesign);
    expect(context.classification).toBe(node.classification);
    expect(context.shape).toBe(node.shape);
    expect(context.presentation).toEqual({
      bounds: node.bounds,
      contentSafeArea: (node.shape as Row).contentSafeArea,
      accessibleName: node.accessibleName,
      visualLabel: node.visualLabel,
      style: node.style,
    });
    expect(context.presentation.style).toBe(node.style);
    expect(context.presentation.style).not.toBe(authoredStyle);
    expect(node.style).toEqual(authoredStyle);
    expect(context.workflowPath).toEqual(['content-preview']);
    expect(context.diagnostics).toEqual([selectedDiagnostic]);
    expect(context.diagnostics[0]).toBe(selectedDiagnostic);
    expect(context.diagnostics).not.toContain(nestedDiagnostic);
    expect(context.diagnostics).not.toContain(otherNodeDiagnostic);
    expect(context.diagnostics).not.toContain(routeDiagnostic);
    expect(context.diagnostics).not.toContain(globalDiagnostic);
    expect(nestedContext.workflowPath).toEqual(['content-preview', 'nested']);
    expect(nestedContext.diagnostics).toEqual([nestedDiagnostic]);
    expect(nestedContext.diagnostics[0]).toBe(nestedDiagnostic);
    expect(nestedContext.diagnostics).not.toContain(selectedDiagnostic);
    expect(nestedContext.diagnostics).not.toContain(otherNodeDiagnostic);
    expect(nestedContext.diagnostics).not.toContain(routeDiagnostic);
    expect(nestedContext.diagnostics).not.toContain(globalDiagnostic);
    expect(otherContext.workflowPath).toEqual(['content-preview']);
    expect(otherContext.diagnostics).toEqual([otherNodeDiagnostic]);
    expect(otherContext.diagnostics[0]).toBe(otherNodeDiagnostic);
    expect(otherContext.diagnostics).not.toContain(routeDiagnostic);
    expect(otherContext.diagnostics).not.toContain(selectedDiagnostic);
    expect(otherContext.diagnostics).not.toContain(nestedDiagnostic);
    expect(otherContext.diagnostics).not.toContain(globalDiagnostic);

    expect(Object.isFrozen(node.content)).toBe(true);
    expect(Object.isFrozen(delivery)).toBe(true);
    expect(Object.isFrozen(context)).toBe(true);
    expect(Object.isFrozen(context.presentation)).toBe(true);
    expect(Object.isFrozen(context.presentation.style)).toBe(true);
    expect(Object.isFrozen((context.presentation.style as Row).label)).toBe(true);
    expect(Object.isFrozen(context.workflowPath)).toBe(true);
    expect(Object.isFrozen(context.diagnostics)).toBe(true);
    expect(context.diagnostics.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(selectedDiagnostic)).toBe(true);
    expect(Object.isFrozen(nestedDiagnostic)).toBe(true);
    expect(Object.isFrozen(otherNodeDiagnostic)).toBe(true);
    expect(Object.isFrozen(routeDiagnostic)).toBe(true);
    expect(Object.isFrozen(sourceStep)).toBe(false);
    expect(Object.isFrozen(sourceStep.extensionPayload)).toBe(false);
    expect(Object.isFrozen(authoredDesign)).toBe(false);
    expect(Object.isFrozen(authoredStyle)).toBe(false);
    expect(Object.isFrozen(authoredStyle.label)).toBe(false);
    expect(Object.isFrozen(authoredDesign.rendererData)).toBe(false);
    expect(Object.isFrozen(designerProfile)).toBe(false);
    expect(Object.isFrozen(registrations[0]!)).toBe(false);
    expect(Object.getOwnPropertyDescriptors(sourceStep)).toEqual(sourceDescriptors);
    expect(Object.getOwnPropertyDescriptors(authoredDesign)).toEqual(designDescriptors);
    expect(JSON.stringify(compileInput)).toBe(before);
  });

  it('[P0] changes only interior resolution for a full-content override while retaining the complete designer shell', async () => {
    const designerProfile = profile({
      shapes: {
        default: fixedShape(),
        unknown: fixedShape(),
        card: resizableShape('shape-card'),
      },
      nodeRules: [
        rule('source-rule', 'source', 'card', 'custom-card'),
        rule('target-rule', 'target', 'card'),
      ],
    });
    const workflow: Row = {
      id: 'content-preview',
      name: 'Content preview',
      steps: [
        { id: 'source', rootStep: true, name: 'Source', next: 'target' },
        { id: 'target', name: 'Target' },
      ],
    };
    const design = (contentKey?: string): Row => ({
      schemaVersion: 1,
      workflowPath: ['content-preview'],
      nodes: {
        source: {
          workflowPath: ['content-preview'],
          nodeId: 'source',
          position: { x: 120, y: 80 },
          size: { width: 320, height: 120 },
          ports: {
            authored: { portId: 'authored', side: 'right', offset: 0.5 },
          },
          ...(contentKey === undefined ? {} : { contentKey }),
        },
      },
      edges: {},
    });

    const fallbackScene = requireScene(await requireCompile()(
      input(designerProfile, workflow, design()),
    ));
    const overrideScene = requireScene(await requireCompile()(
      input(designerProfile, workflow, design('inline-full-content')),
    ));
    const fallbackNode = nodeBySourceId(fallbackScene, 'source');
    const overrideNode = nodeBySourceId(overrideScene, 'source');

    expect(requireDelivery(fallbackNode)).toMatchObject({
      key: 'custom-card',
      source: 'custom',
      region: 'full-content',
    });
    expect(requireDelivery(overrideNode)).toMatchObject({
      key: 'inline-full-content',
      source: 'inline',
      region: 'full-content',
    });
    expect(overrideNode.content).not.toEqual(fallbackNode.content);
    expect(shellProjection(overrideScene, overrideNode))
      .toEqual(shellProjection(fallbackScene, fallbackNode));
    expect(Object.keys(requireDelivery(overrideNode)).sort())
      .toEqual(['context', 'key', 'region', 'schemaVersion', 'source']);
  });
});
