import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type Classification = Readonly<{
  readonly shapeId: string;
  readonly contentKey?: string;
  readonly styleKey?: string;
  readonly connectivityKey?: string;
  readonly semanticRole?: string;
}>;
type RuleProvenance = Readonly<{
  readonly ruleId: string;
  readonly matcherKind: 'simple';
  readonly priority: number;
  readonly specificity: number;
  readonly declarationIndex: number;
  readonly outcome: 'matched';
}>;
type Diagnostic = Readonly<{
  readonly schemaVersion: number;
  readonly id: string;
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly phase: string;
  readonly workflowPath: readonly string[];
  readonly sourceStepIdentity?: string;
  readonly sourcePath?: readonly string[];
  readonly safeMessage: string;
  readonly safeDetails: Row;
}>;
type ResolvedShape = Readonly<{
  readonly id: string;
  readonly kind: string;
}>;
type SceneNode = Readonly<{
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly sourceStep: Row;
  readonly classification: Classification;
  readonly shape?: ResolvedShape;
}>;
type CompileResult = Readonly<{
  readonly ok: boolean;
  readonly scene?: Readonly<{ readonly nodes: readonly SceneNode[] }>;
  readonly diagnostics: readonly Diagnostic[];
}>;
type Compile = (input: Readonly<{
  readonly profile: Row;
  readonly workflow: Row;
  readonly design: Row;
  readonly registrations: readonly Row[];
}>) => Promise<CompileResult>;
type Api = Readonly<{
  readonly compile?: Compile;
}>;

const api = publicApi as unknown as Api;

const requireCompile = (): Compile => {
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public profile-to-scene compiler');
  return api.compile;
};

const shape = (geometry: 'rectangle' | 'hexagon'): Row => ({
  geometry,
  sizing: { mode: 'fixed', width: 260, height: 76 },
});

const profile = (nodeRules: readonly Row[]): Row => ({
  schemaVersion: 1,
  metadata: { id: 'simple-classification', name: 'Simple classification' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: shape('rectangle'),
    unknown: shape('rectangle'),
    action: shape('hexagon'),
    alternate: shape('rectangle'),
  },
  nodeRules,
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const rule = (
  id: string,
  priority: number,
  matcher: Row,
  result: Classification,
): Row => ({
  id,
  enabled: true,
  priority,
  matcher,
  result,
  description: `ATDD rule ${id}`,
});

const compilerInput = (designerProfile: Row, sourceStep: Row) => ({
  profile: designerProfile,
  workflow: {
    id: 'classification-preview',
    name: 'Classification preview',
    steps: [sourceStep],
  },
  design: {
    schemaVersion: 1,
    workflowPath: ['classification-preview'],
    nodes: {},
    edges: {},
  },
  registrations: [{
    hostId: 'classification-atdd',
    routeId: 'classification-preview',
    protocolVersion: 1,
    adapter: { id: 'classification-adapter', protocolVersion: 1, capabilities: [] },
  }],
});

const snapshotWorkflow = {
  id: 'classification-preview',
  key: 'preview-key',
  name: 'Classification preview',
  routingFamily: 'hexasync',
  entryStepIdentity: 'start',
  steps: [],
} satisfies publicApi.WorkflowDefinition;

const snapshotScope: publicApi.RuleInputSnapshotWorkflowScope = {
  source: snapshotWorkflow,
  sourceIdentity: 'classification-preview',
  path: ['classification-preview'],
};

const requireSingleNode = (result: CompileResult): SceneNode => {
  expect(result.ok).toBe(true);
  expect(result.scene?.nodes).toHaveLength(1);
  const node = result.scene?.nodes[0];
  if (node === undefined) throw new Error('Expected one classified scene node');
  return node;
};

const requireClassification = (node: SceneNode): Classification => {
  expect(node.classification).toBeDefined();
  if (node.classification === undefined) throw new Error('Expected resolved node classification');
  return node.classification;
};

const expectedWinner: RuleProvenance = { ruleId: 'zeta-declaration-winner', matcherKind: 'simple', priority: 50, specificity: 2, declarationIndex: 0, outcome: 'matched' };

describe('Story 1.6 — simple deterministic step classification', () => {
  it('[P0] returns all five inert keys from an exact declared-field match without mutating the source step', async () => { const sourceStep: MutableRow = {
    id: 'start',
    type: 'TASK',
    displayType: 'Task',
    provider: 'hexasync',
    rootStep: true,
    extensionPayload: { tenant: 'customer-a', count: 3 },
  };
  const beforeDescriptors = Object.getOwnPropertyDescriptors(sourceStep);
  const before = JSON.stringify(sourceStep);
  const expected: Classification = {
    shapeId: 'action',
    contentKey: 'task-card',
    styleKey: 'task-emphasis',
    connectivityKey: 'task-flow',
    semanticRole: 'action',
  };
  const result = await requireCompile()(compilerInput(profile([
    rule('exact-task', 10, { type: 'TASK', provider: 'hexasync' }, expected),
  ]), sourceStep));
  
  const node = requireSingleNode(result);
  const classification = requireClassification(node);
  
  expect(result.diagnostics).toEqual([]);
  expect(classification).toEqual(expected);
  expect(node.shape).toMatchObject({ id: 'action', kind: 'hexagon' });
  expect(node.sourceStep).toBe(sourceStep);
  expect(JSON.stringify(sourceStep)).toBe(before);
  expect(Object.getOwnPropertyDescriptors(sourceStep)).toEqual(beforeDescriptors);
  expect(Object.isFrozen(sourceStep)).toBe(false);
  expect(Object.isFrozen(sourceStep.extensionPayload)).toBe(false);
  expect(Object.isFrozen(classification)).toBe(true);
  expect(classification).not.toBe(expected); });

  it('[P0] resolves every multi-match by the precedence tuple and reports ordered matches plus winner provenance', async () => { const sourceStep: Row = {
    id: 'start',
    type: 'TASK',
    displayType: 'Task',
    provider: 'hexasync',
    rootStep: true,
  };
  const designerProfile = profile([
    rule('zeta-declaration-winner', 50, { type: 'TASK', provider: 'hexasync' }, {
      shapeId: 'action',
      contentKey: 'winning-content',
      styleKey: 'winning-style',
      connectivityKey: 'winning-connectivity',
      semanticRole: 'winner',
    }),
    rule('lower-priority', 49, {
      type: 'TASK',
      displayType: 'Task',
      provider: 'hexasync',
      rootStep: true,
    }, { shapeId: 'alternate', semanticRole: 'priority-loser' }),
    rule('lower-specificity', 50, { type: 'TASK' }, {
      shapeId: 'alternate',
      semanticRole: 'specificity-loser',
    }),
    rule('alpha-later-declaration', 50, { type: 'TASK', provider: 'hexasync' }, {
      shapeId: 'alternate',
      semanticRole: 'declaration-loser',
    }),
  ]);
  
  const first = await requireCompile()(compilerInput(designerProfile, sourceStep));
  const second = await requireCompile()(compilerInput(profile([
    rule('zeta-declaration-winner', 50, { type: 'TASK', provider: 'hexasync' }, {
      shapeId: 'action',
      contentKey: 'winning-content',
      styleKey: 'winning-style',
      connectivityKey: 'winning-connectivity',
      semanticRole: 'winner',
    }),
    rule('lower-priority', 49, {
      type: 'TASK',
      displayType: 'Task',
      provider: 'hexasync',
      rootStep: true,
    }, { shapeId: 'alternate', semanticRole: 'priority-loser' }),
    rule('lower-specificity', 50, { type: 'TASK' }, {
      shapeId: 'alternate',
      semanticRole: 'specificity-loser',
    }),
    rule('alpha-later-declaration', 50, { type: 'TASK', provider: 'hexasync' }, {
      shapeId: 'alternate',
      semanticRole: 'declaration-loser',
    }),
  ]), { ...sourceStep }));
  
  const firstNode = requireSingleNode(first);
  requireSingleNode(second);
  const expectedMatches: readonly RuleProvenance[] = [
    expectedWinner,
    { ruleId: 'alpha-later-declaration', matcherKind: 'simple', priority: 50, specificity: 2, declarationIndex: 3, outcome: 'matched' },
    { ruleId: 'lower-specificity', matcherKind: 'simple', priority: 50, specificity: 1, declarationIndex: 2, outcome: 'matched' },
    { ruleId: 'lower-priority', matcherKind: 'simple', priority: 49, specificity: 4, declarationIndex: 1, outcome: 'matched' },
  ];
  const expectedDiagnostic: Diagnostic = {
    schemaVersion: 1,
    id: first.diagnostics[0]!.id,
    code: 'DESIGNER_NODE_RULE_MULTI_MATCH',
    severity: 'warning',
    phase: 'workflow',
    workflowPath: ['classification-preview'],
    sourceStepIdentity: 'start',
    sourcePath: ['$["nodeRules"]'],
    safeMessage: 'Several enabled node rules matched; deterministic precedence selected one winner.',
    safeDetails: {
      precedence: [
        'priority:desc',
        'specificity:desc',
        'declarationIndex:asc',
        'ruleId:asc',
      ],
      matches: expectedMatches,
      winner: expectedWinner,
    },
  };
  
  expect(requireClassification(firstNode)).toEqual({
    shapeId: 'action',
    contentKey: 'winning-content',
    styleKey: 'winning-style',
    connectivityKey: 'winning-connectivity',
    semanticRole: 'winner',
  });
  expect(firstNode.shape).toMatchObject({ id: 'action', kind: 'hexagon' });
  expect(first.diagnostics).toEqual([expectedDiagnostic]);
  expect(second.diagnostics).toEqual([expectedDiagnostic]);
  expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  expect(expectedDiagnostic.id).toMatch(
    /^designer:workflow:DESIGNER_NODE_RULE_MULTI_MATCH:[0-9a-f]{16}$/,
  ); });

  it('[P0] falls back to the unknown rectangle with exact provenance for unknown fields and non-exact matcher values', async () => { const sourceStep: Row = {
    id: 'start',
    type: 'TASK',
    provider: 'hexasync',
    rootStep: true,
  };
  const cases = [
    {
      matcher: { metadata: 'customer' },
      ruleId: 'unknown-field',
      code: 'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
      sourcePath: '$["nodeRules"][0]["matcher"]["metadata"]',
      safeMessage: 'Simple node rule "unknown-field" references unsupported declared field "metadata".',
      safeDetails: {
        ruleId: 'unknown-field',
        declarationIndex: 0,
        field: 'metadata',
        fallbackShapeId: 'unknown',
      },
    },
    {
      matcher: { type: { regex: '^TASK$' } },
      ruleId: 'non-exact-value',
      code: 'DESIGNER_NODE_RULE_MATCHER_INVALID',
      sourcePath: '$["nodeRules"][0]["matcher"]["type"]',
      safeMessage: 'Simple node rule "non-exact-value" requires an exact declared value for field "type".',
      safeDetails: {
        ruleId: 'non-exact-value',
        declarationIndex: 0,
        field: 'type',
        actualValueKind: 'record',
        fallbackShapeId: 'unknown',
      },
    },
  ] as const;
  
  for (const scenario of cases) {
    const result = await requireCompile()(compilerInput(profile([
      rule(scenario.ruleId, 100, scenario.matcher, {
        shapeId: 'action',
        contentKey: 'must-not-be-selected',
        styleKey: 'must-not-be-selected',
        connectivityKey: 'must-not-be-selected',
        semanticRole: 'must-not-be-selected',
      }),
    ]), sourceStep));
    const node = requireSingleNode(result);
  
    expect(requireClassification(node), scenario.ruleId).toEqual({ shapeId: 'unknown' });
    expect(node.shape, scenario.ruleId).toMatchObject({ id: 'unknown', kind: 'rectangle' });
    expect(node.sourceStep, scenario.ruleId).toBe(sourceStep);
    expect(result.diagnostics, scenario.ruleId).toEqual([{
      schemaVersion: 1,
      id: result.diagnostics[0]!.id,
      code: scenario.code,
      severity: 'warning',
      phase: 'profile',
      workflowPath: ['classification-preview'],
      sourceStepIdentity: 'start',
      sourcePath: [scenario.sourcePath],
      safeMessage: scenario.safeMessage,
      safeDetails: scenario.safeDetails,
    }]);
    expect(result.diagnostics[0]?.id).toMatch(
      new RegExp(`^designer:profile:${scenario.code}:[0-9a-f]{16}$`),
    );
  } });

  it('uses the declared default after disabled-invalid, absent, inherited, and accessor predicates do not match', async () => { let getterReads = 0;
  const inheritedStep = Object.assign(
    Object.create({ key: 'inherited-key' }) as MutableRow,
    { id: 'start', rootStep: true, next: 'accessor-step' },
  );
  const accessorStep: MutableRow = { id: 'accessor-step' };
  Object.defineProperties(accessorStep, {
    key: {
      enumerable: true,
      get: () => {
        getterReads += 1;
        return 'accessor-key';
      },
    },
    extensionPayload: {
      enumerable: true,
      get: () => {
        getterReads += 1;
        return { metadata: 'must-not-be-read' };
      },
    },
  });
  const designerProfile = profile([
    { ...rule('disabled-invalid', 100, { metadata: 'customer' }, {
      shapeId: 'alternate',
    }), enabled: false },
    rule('inherited', 90, { key: 'inherited-key' }, { shapeId: 'alternate' }),
    rule('accessor', 80, { key: 'accessor-key' }, { shapeId: 'alternate' }),
    rule('absent', 70, { type: 'TASK' }, { shapeId: 'alternate' }),
  ]);
  const input = compilerInput(designerProfile, inheritedStep);
  const result = await requireCompile()({
    ...input,
    workflow: {
      id: 'classification-preview',
      name: 'Classification preview',
      steps: [inheritedStep, accessorStep],
    },
  });
  
  expect(result.ok).toBe(true);
  expect(result.scene?.nodes.map(node => node.classification)).toEqual([
    { shapeId: 'default' },
    { shapeId: 'default' },
  ]);
  expect(result.scene?.nodes.map(node => node.shape)).toEqual([
    expect.objectContaining({ id: 'default', kind: 'rectangle' }),
    expect.objectContaining({ id: 'default', kind: 'rectangle' }),
  ]);
  expect(result.scene?.nodes[0]?.sourceStep).toBe(inheritedStep);
  expect(result.scene?.nodes[1]?.sourceStep).toBe(accessorStep);
  expect(result.diagnostics).toEqual([]);
  expect(getterReads).toBe(0); });

  it('matches each approved own-data field exactly and rejects a different scalar', async () => { const sourceStep = {
    id: 'start',
    key: 'start-key',
    type: 'TASK',
    displayType: 'Task',
    provider: 'hexasync',
    next: null,
    rootStep: true,
  };
  const cases = [
    ['id', 'start', 'other'],
    ['key', 'start-key', 'other'],
    ['type', 'TASK', 'OTHER'],
    ['displayType', 'Task', 'Other'],
    ['provider', 'hexasync', 'other'],
    ['next', null, 'other'],
    ['rootStep', true, false],
  ] as const;
  
  for (const [field, matchingValue, differentValue] of cases) {
    const matching = await requireCompile()(compilerInput(profile([
      rule(`match-${field}`, 1, { [field]: matchingValue }, { shapeId: 'action' }),
    ]), sourceStep));
    const different = await requireCompile()(compilerInput(profile([
      rule(`miss-${field}`, 1, { [field]: differentValue }, { shapeId: 'action' }),
    ]), sourceStep));
  
    expect(requireSingleNode(matching).classification, field).toEqual({ shapeId: 'action' });
    expect(requireSingleNode(different).classification, field).toEqual({ shapeId: 'default' });
  } });

  it('classifies all 2,048 simultaneous matches in precedence order from one snapshot', async () => { const count = publicApi.DESIGNER_PROFILE_LIMITS.maxNodeRules;
  const rules = Array.from({ length: count }, (_, index) => rule(
    `rule-${index}`,
    index,
    { type: 'TASK' },
    { shapeId: index === count - 1 ? 'action' : 'alternate' },
  ));
  let metadataDescriptorReads = 0;
  const sourceStep = new Proxy({
    id: 'start',
    type: 'TASK',
    rootStep: true,
    metadata: { tenant: 'snapshot-once' },
  }, {
    getOwnPropertyDescriptor: (target, key) => {
      if (key === 'metadata') metadataDescriptorReads += 1;
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  const result = await requireCompile()(compilerInput(profile(rules), sourceStep));
  
  expect(result.ok).toBe(true);
  expect(requireSingleNode(result).classification).toEqual({ shapeId: 'action' });
  expect(result.diagnostics).toHaveLength(1);
  expect(result.diagnostics[0]?.code).toBe('DESIGNER_NODE_RULE_MULTI_MATCH');
  const details = result.diagnostics[0]?.safeDetails as unknown as {
    readonly matches: readonly RuleProvenance[];
    readonly winner: RuleProvenance;
  };
  expect(details.matches).toHaveLength(count);
  expect(details.matches[0]).toEqual({ ruleId: `rule-${count - 1}`, matcherKind: 'simple', priority: count - 1, specificity: 1, declarationIndex: count - 1, outcome: 'matched' });
  expect(details.matches[count - 1]).toEqual({ ruleId: 'rule-0', matcherKind: 'simple', priority: 0, specificity: 1, declarationIndex: 0, outcome: 'matched' });
  expect(details.winner).toBe(details.matches[0]);
  expect(metadataDescriptorReads).toBe(1); });

  it('isolates duplicate local step identities by complete workflow path', async () => { const rootStep = { id: 'same', type: 'ROOT', rootStep: true };
  const childStep = { id: 'same', type: 'CHILD', rootStep: true };
  const input = compilerInput(profile([
    rule('root', 1, { type: 'ROOT' }, { shapeId: 'action', semanticRole: 'root' }),
    rule('child', 1, { type: 'CHILD' }, { shapeId: 'alternate', semanticRole: 'child' }),
  ]), rootStep);
  const result = await requireCompile()({
    ...input,
    workflow: {
      id: 'classification-preview',
      name: 'Classification preview',
      steps: [rootStep],
      subWorkflows: [{
        id: 'child-workflow',
        name: 'Child workflow',
        steps: [childStep],
      }],
    },
  });
  
  expect(result.ok).toBe(true);
  expect(result.scene?.nodes.map(node => ({
    workflowPath: node.workflowPath,
    id: node.id,
    classification: node.classification,
  }))).toEqual([
    {
      workflowPath: ['classification-preview'],
      id: 'same',
      classification: { shapeId: 'action', semanticRole: 'root' },
    },
    {
      workflowPath: ['classification-preview', 'child-workflow'],
      id: 'same',
      classification: { shapeId: 'alternate', semanticRole: 'child' },
    },
  ]); });

  it('applies an invalid rule only where every valid predicate matches', async () => { const task = {
    id: 'task',
    type: 'TASK',
    rootStep: true,
    next: 'event',
  };
  const event = { id: 'event', type: 'EVENT' };
  const input = compilerInput(profile([
    rule('task-invalid', 100, { type: 'TASK', metadata: 'customer' }, {
      shapeId: 'action',
      contentKey: 'must-not-escape',
    }),
  ]), task);
  const result = await requireCompile()({
    ...input,
    workflow: {
      id: 'classification-preview',
      name: 'Classification preview',
      steps: [task, event],
    },
  });
  
  expect(result.ok).toBe(true);
  expect(result.scene?.nodes.map(node => node.classification)).toEqual([
    { shapeId: 'unknown' },
    { shapeId: 'default' },
  ]);
  expect(result.diagnostics).toHaveLength(1);
  expect(result.diagnostics[0]).toMatchObject({
    code: 'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
    sourceStepIdentity: 'task',
    safeDetails: { ruleId: 'task-invalid', field: 'metadata', fallbackShapeId: 'unknown' },
  }); });

  it('preserves full admitted rule and matcher provenance while bounding only display prose', async () => { const longRuleId = `rule-${'r'.repeat(5_000)}`;
  const longField = `field-${'f'.repeat(5_000)}`;
  const sourceStep = { id: 'start', type: 'TASK', rootStep: true };
  const result = await requireCompile()(compilerInput(profile([
    rule(longRuleId, 1, { type: 'TASK', [longField]: 'value' }, { shapeId: 'action' }),
  ]), sourceStep));
  const diagnostic = result.diagnostics[0]!;
  
  expect(result.ok).toBe(true);
  expect(requireSingleNode(result).classification).toEqual({ shapeId: 'unknown' });
  expect(diagnostic.sourceStepIdentity).toBe('start');
  expect(diagnostic.sourcePath).toEqual([
    `$["nodeRules"][0]["matcher"][${JSON.stringify(longField)}]`,
  ]);
  expect(diagnostic.safeDetails).toMatchObject({
    ruleId: longRuleId,
    field: longField,
    declarationIndex: 0,
    fallbackShapeId: 'unknown',
  });
  expect(diagnostic.safeMessage.length).toBeLessThanOrEqual(4_096); });

  it('surfaces descriptor reflection failures at the snapshot and public workflow boundaries', async () => { const reflectionCause = new Error('descriptor trap failed');
  const sourceStep = new Proxy({
    id: 'start',
    type: 'TASK',
    displayType: 'Task',
    rootStep: true,
  }, {
    getOwnPropertyDescriptor: (target, key) => {
      if (key === 'displayType') throw reflectionCause;
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  const snapshot = publicApi.createRuleInputSnapshot(sourceStep, 'start', snapshotScope);
  expect(snapshot.ok).toBe(false);
  if (snapshot.ok) throw new Error('Expected a structured reflection failure');
  expect(snapshot.failure).toMatchObject({
    code: 'DESIGNER_RULE_INPUT_REFLECTION_FAILED',
    field: 'displayType',
    sourcePath: '$["step"]["displayType"]',
    cause: reflectionCause,
  });
  
  const result = await requireCompile()(compilerInput(profile([
    rule('task', 1, { type: 'TASK' }, { shapeId: 'action' }),
  ]), sourceStep));
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toEqual([{
    schemaVersion: 1,
    id: 'designer:workflow:[[],"DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED",0]',
    code: 'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
    severity: 'error',
    phase: 'workflow',
    workflowPath: [],
    sourcePath: ['$.steps[0]["displayType"]'],
    safeMessage: 'Workflow routing input could not be inspected.',
    safeDetails: {},
  }]); });

  it('uses the unknown fallback when snapshot-only metadata reflection fails', async () => { const reflectionCause = new Error('metadata ownKeys trap failed');
  const metadata = new Proxy({}, {
    ownKeys: () => {
      throw reflectionCause;
    },
  });
  const sourceStep = {
    id: 'start',
    type: 'TASK',
    rootStep: true,
    metadata,
  };
  const result = await requireCompile()(compilerInput(profile([
    rule('task', 1, { type: 'TASK' }, { shapeId: 'action' }),
  ]), sourceStep));
  
  expect(result.ok).toBe(true);
  expect(requireSingleNode(result).classification).toEqual({ shapeId: 'unknown' });
  expect(result.diagnostics).toEqual([expect.objectContaining({
    code: 'DESIGNER_RULE_INPUT_REFLECTION_FAILED',
    phase: 'workflow',
    workflowPath: ['classification-preview'],
    sourceStepIdentity: 'start',
    sourcePath: ['$["step"]["metadata"]'],
    safeDetails: { field: 'metadata', fallbackShapeId: 'unknown' },
  })]); });

  it('returns the default classification without inspecting snapshots for an empty enabled cohort', async () => { let metadataDescriptorReads = 0;
  const sourceStep = new Proxy({
    id: 'start',
    type: 'TASK',
    rootStep: true,
    metadata: { tenant: 'must-not-inspect' },
  }, {
    getOwnPropertyDescriptor: (target, key) => {
      if (key === 'metadata') {
        metadataDescriptorReads += 1;
        throw new Error('disabled rules must not trigger snapshot reflection');
      }
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  const disabledRule = {
    ...rule('disabled-task', 1, { type: 'TASK' }, { shapeId: 'action' }),
    enabled: false,
  };
  const result = await requireCompile()(compilerInput(profile([disabledRule]), sourceStep));
  
  expect(result.ok).toBe(true);
  expect(requireSingleNode(result).classification).toEqual({ shapeId: 'default' });
  expect(result.diagnostics).toEqual([]);
  expect(metadataDescriptorReads).toBe(0); });

  it('publishes one frozen complete snapshot with explicit states and exact shared limits', async () => { const limits = publicApi.DESIGNER_PROFILE_LIMITS;
  expect(limits).toMatchObject({
    schemaVersion: 1,
    maxYamlBytes: 2 * 1024 * 1024,
    maxDepth: 32,
    maxItems: 50_000,
    maxThemes: 64,
    maxShapes: 256,
    maxNodeRules: 2_048,
    maxConnectivityRules: 2_048,
    maxJsonataRules: 256,
    maxExpressionBytes: 16 * 1024,
    maxTotalExpressionBytes: 256 * 1024,
    maxRuleInputSnapshotBytes: 256 * 1024,
    maxRuleInputSnapshotDepth: 16,
    maxRuleInputSnapshotItems: 4_096,
    maxClassificationOperations: 65_536,
    maxClassificationAllocations: 65_536,
    maxConnectivityOperations: 65_536,
    maxConnectivityTraceAllocations: 32_768,
    maxDiagnosticDetailReferences: 16_384,
    maxDiagnostics: 4_096,
  });
  const createSnapshot = (
    step: publicApi.WorkflowStep,
  ): publicApi.RuleInputSnapshotResult =>
    publicApi.createRuleInputSnapshot(step, 'start', snapshotScope);
  let accessorReads = 0;
  const stateSource: MutableRow = { id: 'start', metadata: { tenant: 'a' } };
  Object.defineProperty(stateSource, 'type', {
    enumerable: true,
    get: () => {
      accessorReads += 1;
      return 'TASK';
    },
  });
  const states = createSnapshot(stateSource as publicApi.WorkflowStep);
  expect(states.ok).toBe(true);
  if (!states.ok) throw new Error('Expected a complete rule input snapshot');
  expect(states.snapshot.schemaVersion).toBe(1);
  expect(states.snapshot.workflowPath).toEqual(['classification-preview']);
  expect(states.snapshot.workflowSourceIdentity).toBe('classification-preview');
  expect(states.snapshot.workflowFields).toEqual({
    id: { state: 'present', value: 'classification-preview' },
    key: { state: 'present', value: 'preview-key' },
    name: { state: 'present', value: 'Classification preview' },
    routingFamily: { state: 'present', value: 'hexasync' },
    entryStepIdentity: { state: 'present', value: 'start' },
  });
  expect(states.snapshot.sourceIdentity).toBe('start');
  expect(states.snapshot.fields.id).toEqual({ state: 'present', value: 'start' });
  expect(states.snapshot.fields.type).toEqual({ state: 'rejected', reason: 'accessor' });
  expect(states.snapshot.fields.provider).toEqual({ state: 'absent' });
  expect(states.snapshot.extensions.metadata).toEqual({
    state: 'present',
    value: { tenant: 'a' },
  });
  expect(accessorReads).toBe(0);
  expect(Object.isFrozen(states.snapshot)).toBe(true);
  expect(Object.isFrozen(states.snapshot.workflowPath)).toBe(true);
  expect(Object.isFrozen(states.snapshot.workflowFields)).toBe(true);
  expect(Object.isFrozen(states.snapshot.fields)).toBe(true);
  expect(Object.isFrozen(states.snapshot.extensions.metadata)).toBe(true);
  let nestedAccessorReads = 0;
  const nestedAccessor = {};
  Object.defineProperty(nestedAccessor, 'secret', {
    enumerable: true,
    get: () => {
      nestedAccessorReads += 1;
      return 'must-not-run';
    },
  });
  const nestedAccessorSnapshot = createSnapshot({
    id: 'start',
    metadata: { nestedAccessor },
  } as publicApi.WorkflowStep);
  expect(nestedAccessorSnapshot.ok).toBe(true);
  expect(nestedAccessorSnapshot.ok && nestedAccessorSnapshot.snapshot.extensions.metadata)
    .toEqual({ state: 'rejected', reason: 'non-json' });
  expect(nestedAccessorReads).toBe(0);
  const longSourceIdentity = `source-${'s'.repeat(5_000)}`;
  const longIdentitySnapshot = publicApi.createRuleInputSnapshot(
    { id: 'start' },
    longSourceIdentity,
    snapshotScope,
  );
  expect(longIdentitySnapshot.ok).toBe(true);
  if (!longIdentitySnapshot.ok) throw new Error('Expected admitted full source identity');
  expect(longIdentitySnapshot.snapshot.sourceIdentity).toBe(longSourceIdentity);
  expect(new TextEncoder().encode(JSON.stringify(longIdentitySnapshot.snapshot)).byteLength)
    .toBeLessThanOrEqual(limits.maxRuleInputSnapshotBytes);
  
  const pathItemCount = snapshotScope.path.length;
  const firstItemCount = Math.floor(
    (limits.maxRuleInputSnapshotItems - pathItemCount) / 2,
  );
  const secondItemCount =
    limits.maxRuleInputSnapshotItems - pathItemCount - firstItemCount;
  const exactItems = createSnapshot({
    id: 'start',
    data: Array.from({ length: firstItemCount }, () => null),
    metadata: Array.from({ length: secondItemCount }, () => null),
  } as publicApi.WorkflowStep);
  const overItems = createSnapshot({
    id: 'start',
    data: Array.from({ length: firstItemCount }, () => null),
    metadata: Array.from({ length: secondItemCount + 1 }, () => null),
  } as publicApi.WorkflowStep);
  expect(exactItems.ok && exactItems.snapshot.extensions.data.state).toBe('present');
  expect(exactItems.ok && exactItems.snapshot.extensions.metadata.state).toBe('present');
  expect(overItems.ok && overItems.snapshot.extensions.data.state).toBe('present');
  expect(overItems.ok && overItems.snapshot.extensions.metadata).toEqual({
    state: 'over-limit',
    limit: 'items',
  });
  
  const nested = (depth: number): Row => {
    let value: unknown = null;
    for (let index = 1; index < depth; index += 1) value = { value };
    return value as Row;
  };
  const exactDepth = createSnapshot({
    id: 'start',
    metadata: nested(limits.maxRuleInputSnapshotDepth),
  } as publicApi.WorkflowStep);
  const overDepth = createSnapshot({
    id: 'start',
    metadata: nested(limits.maxRuleInputSnapshotDepth + 1),
  } as publicApi.WorkflowStep);
  expect(exactDepth.ok && exactDepth.snapshot.extensions.metadata.state).toBe('present');
  expect(overDepth.ok && overDepth.snapshot.extensions.metadata).toEqual({
    state: 'over-limit',
    limit: 'depth',
  });
  
  const emptyBytes = createSnapshot({
    id: 'start',
    data: '',
    metadata: '',
  } as publicApi.WorkflowStep);
  if (!emptyBytes.ok) throw new Error('Expected byte-limit baseline snapshot');
  const baselineBytes = new TextEncoder().encode(JSON.stringify(emptyBytes.snapshot)).byteLength;
  const exactStringLength = limits.maxRuleInputSnapshotBytes - baselineBytes;
  const firstStringLength = Math.floor(exactStringLength / 2);
  const secondStringLength = exactStringLength - firstStringLength;
  const exactBytes = createSnapshot({
    id: 'start',
    data: 'x'.repeat(firstStringLength),
    metadata: 'y'.repeat(secondStringLength),
  } as publicApi.WorkflowStep);
  const overBytes = createSnapshot({
    id: 'start',
    data: 'x'.repeat(firstStringLength),
    metadata: 'y'.repeat(secondStringLength + 1),
  } as publicApi.WorkflowStep);
  expect(exactBytes.ok).toBe(true);
  if (!exactBytes.ok) throw new Error('Expected exact shared byte-limit snapshot');
  expect(exactBytes.snapshot.extensions.data.state).toBe('present');
  expect(exactBytes.snapshot.extensions.metadata.state).toBe('present');
  expect(new TextEncoder().encode(JSON.stringify(exactBytes.snapshot)).byteLength)
    .toBe(limits.maxRuleInputSnapshotBytes);
  expect(overBytes.ok && overBytes.snapshot.extensions.data.state).toBe('present');
  expect(overBytes.ok && overBytes.snapshot.extensions.metadata).toEqual({
    state: 'over-limit',
    limit: 'serialized-bytes',
  });
  if (!overBytes.ok) throw new Error('Expected bounded over-limit snapshot');
  expect(new TextEncoder().encode(JSON.stringify(overBytes.snapshot)).byteLength)
    .toBeLessThanOrEqual(limits.maxRuleInputSnapshotBytes);
  const escapedOverBytes = createSnapshot({
    id: 'start',
    metadata: '\0'.repeat(limits.maxRuleInputSnapshotBytes),
  } as publicApi.WorkflowStep);
  expect(escapedOverBytes.ok && escapedOverBytes.snapshot.extensions.metadata).toEqual({
    state: 'over-limit',
    limit: 'serialized-bytes',
  });
  const escapedPrefix = '"\\\0é€😀\ud800';
  const escapedPrefixBytes = new TextEncoder().encode(
    JSON.stringify(escapedPrefix),
  ).byteLength;
  const exactEscapedBytes = createSnapshot({
    id: 'start',
    data: '',
    metadata: `${escapedPrefix}${'z'.repeat(
      exactStringLength - (escapedPrefixBytes - 2),
    )}`,
  } as publicApi.WorkflowStep);
  expect(exactEscapedBytes.ok).toBe(true);
  if (!exactEscapedBytes.ok) throw new Error('Expected exact escaped byte-limit snapshot');
  expect(new TextEncoder().encode(JSON.stringify(exactEscapedBytes.snapshot)).byteLength)
    .toBe(limits.maxRuleInputSnapshotBytes); });

  it('captures every bounded extension and keeps identical local steps distinct by exact workflow scope', async () => { const sourceStep = {
    id: 'same',
    name: 'Name',
    data: { value: 1 },
    input: 'input',
    inputs: ['a'],
    metadata: { tenant: 'a' },
    true: 'yes',
    false: 'no',
    cases: [{ when: true }],
    onFailure: 'failed',
    onCancelled: 'cancelled',
  };
  const leftScope: publicApi.RuleInputSnapshotWorkflowScope = {
    source: { id: 'left', name: 'Left', routingFamily: 'left-family', steps: [] },
    sourceIdentity: 'left',
    path: ['root', 'left'],
  };
  const rightScope: publicApi.RuleInputSnapshotWorkflowScope = {
    source: { id: 'right', name: 'Right', routingFamily: 'right-family', steps: [] },
    sourceIdentity: 'right',
    path: ['root', 'right'],
  };
  const left = publicApi.createRuleInputSnapshot(sourceStep, 'same', leftScope);
  const right = publicApi.createRuleInputSnapshot(sourceStep, 'same', rightScope);
  expect(left.ok).toBe(true);
  expect(right.ok).toBe(true);
  if (!left.ok || !right.ok) throw new Error('Expected scoped snapshots');
  
  expect(publicApi.RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS).toEqual([
    'name', 'data', 'input', 'inputs', 'metadata',
    'true', 'false', 'cases', 'onFailure', 'onCancelled',
  ]);
  for (const field of publicApi.RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS) {
    expect(left.snapshot.extensions[field].state, field).toBe('present');
  }
  expect(left.snapshot.sourceIdentity).toBe(right.snapshot.sourceIdentity);
  expect(left.snapshot.fields).toEqual(right.snapshot.fields);
  expect(left.snapshot.workflowPath).toEqual(['root', 'left']);
  expect(right.snapshot.workflowPath).toEqual(['root', 'right']);
  expect(left.snapshot.workflowSourceIdentity).toBe('left');
  expect(right.snapshot.workflowSourceIdentity).toBe('right');
  expect(left.snapshot.workflowFields.routingFamily).toEqual({
    state: 'present',
    value: 'left-family',
  });
  expect(right.snapshot.workflowFields.routingFamily).toEqual({
    state: 'present',
    value: 'right-family',
  });
  let workflowAccessorReads = 0;
  const accessorWorkflow: MutableRow = { id: 'accessor', name: 'Accessor', steps: [] };
  Object.defineProperty(accessorWorkflow, 'routingFamily', {
    enumerable: true,
    get: () => {
      workflowAccessorReads += 1;
      return 'must-not-run';
    },
  });
  const accessorContext = publicApi.createRuleInputSnapshot(sourceStep, 'same', {
    source: accessorWorkflow as unknown as publicApi.WorkflowDefinition,
    sourceIdentity: 'accessor',
    path: ['root', 'accessor'],
  });
  expect(accessorContext.ok && accessorContext.snapshot.workflowFields.routingFamily).toEqual({
    state: 'rejected',
    reason: 'accessor',
  });
  expect(workflowAccessorReads).toBe(0);
  expect(left.snapshot).not.toEqual(right.snapshot); });

  it('stops streaming enumerable extension keys at the shared item ceiling', async () => { let descriptorReads = 0;
  const keyCount = publicApi.DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotItems + 50_000;
  const metadata = new Proxy({}, {
    ownKeys: () => Array.from({ length: keyCount }, (_, index) => `key-${index}`),
    getOwnPropertyDescriptor: (_target, key) => {
      descriptorReads += 1;
      return {
        configurable: true,
        enumerable: true,
        writable: true,
        value: String(key),
      };
    },
  });
  const snapshot = publicApi.createRuleInputSnapshot(
    { id: 'start', metadata } as publicApi.WorkflowStep,
    'start',
    snapshotScope,
  );
  
  expect(snapshot.ok).toBe(true);
  expect(snapshot.ok && snapshot.snapshot.extensions.metadata).toEqual({
    state: 'over-limit',
    limit: 'items',
  });
  expect(descriptorReads)
    .toBeLessThanOrEqual(publicApi.DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotItems * 2 + 2); });
  it('keeps diagnostic IDs distinct when complete coordinates differ after a 4 KiB prefix', async () => { const leaf = (suffix: string): Row => ({
    id: `leaf-${suffix}`,
    name: `Leaf ${suffix}`,
    steps: [{ id: 'target', type: 'TARGET', rootStep: true }],
  });
  const commonPathSegments = Array.from(
    { length: 28 },
    (_, index) => `common-${String(index).padStart(3, '0')}-${'x'.repeat(160)}`,
  );
  let nested: Row = {
    id: 'common-parent',
    name: 'Common parent',
    steps: [{ id: 'container-parent', type: 'CONTAINER', rootStep: true }],
    subWorkflows: [leaf('a'), leaf('b')],
  };
  for (let index = 27; index >= 0; index -= 1) {
    const identity = commonPathSegments[index]!;
    nested = {
      id: identity,
      name: identity,
      steps: [{ id: `container-${index}`, type: 'CONTAINER', rootStep: true }],
      subWorkflows: [nested],
    };
  }
  const rootStep = { id: 'root', type: 'CONTAINER', rootStep: true };
  const input = compilerInput(profile([
    rule('target-invalid', 10, { type: 'TARGET', metadata: 'customer' }, {
      shapeId: 'action',
    }),
  ]), rootStep);
  const result = await requireCompile()({
    ...input,
    workflow: {
      id: 'classification-preview',
      name: 'Classification preview',
      steps: [rootStep],
      subWorkflows: [nested],
    },
  });
  
  expect(result.ok).toBe(true);
  expect(result.diagnostics).toHaveLength(2);
  expect(result.diagnostics.map(diagnostic => diagnostic.code)).toEqual([
    'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
    'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
  ]);
  expect(result.diagnostics[0]?.sourceStepIdentity)
    .toBe(result.diagnostics[1]?.sourceStepIdentity);
  expect(JSON.stringify(result.diagnostics[0]?.workflowPath).slice(0, 4_096))
    .toBe(JSON.stringify(result.diagnostics[1]?.workflowPath).slice(0, 4_096));
  const expectedWorkflowPaths = [
    ['classification-preview', ...commonPathSegments, 'common-parent', 'leaf-a'],
    ['classification-preview', ...commonPathSegments, 'common-parent', 'leaf-b'],
  ];
  expect(result.diagnostics.map(diagnostic => diagnostic.workflowPath))
    .toEqual(expect.arrayContaining(expectedWorkflowPaths));
  expect(result.diagnostics.every(diagnostic =>
    diagnostic.sourceStepIdentity === 'target'
    && JSON.stringify(diagnostic.workflowPath).length > 4_096)).toBe(true);
  expect(result.diagnostics[0]?.id).not.toBe(result.diagnostics[1]?.id);
  expect(result.diagnostics.every(diagnostic => diagnostic.id.length < 256)).toBe(true); });

  it('emits one collision-safe source-scoped multi-match warning per node', async () => { const first: Row = {
    id: 'start',
    type: 'TASK',
    provider: 'hexasync',
    rootStep: true,
    next: 'second',
  };
  const second: Row = {
    id: 'second',
    type: 'TASK',
    provider: 'hexasync',
  };
  const designerProfile = profile([
    rule('winner', 10, { type: 'TASK', provider: 'hexasync' }, { shapeId: 'action' }),
    rule('competitor', 5, { type: 'TASK' }, { shapeId: 'alternate' }),
  ]);
  const input = compilerInput(designerProfile, first);
  const result = await requireCompile()({
    ...input,
    workflow: {
      id: 'classification-preview',
      name: 'Classification preview',
      steps: [first, second],
    },
  });
  
  expect(result.ok).toBe(true);
  expect(result.scene?.nodes.map(node => node.classification)).toEqual([
    { shapeId: 'action' },
    { shapeId: 'action' },
  ]);
  expect(result.scene?.nodes[0]?.classification)
    .not.toBe(result.scene?.nodes[1]?.classification);
  expect(result.diagnostics.map(diagnostic => ({
    code: diagnostic.code,
    workflowPath: diagnostic.workflowPath,
    sourceStepIdentity: diagnostic.sourceStepIdentity,
  }))).toEqual(expect.arrayContaining([
    {
      code: 'DESIGNER_NODE_RULE_MULTI_MATCH',
      workflowPath: ['classification-preview'],
      sourceStepIdentity: 'start',
    },
    {
      code: 'DESIGNER_NODE_RULE_MULTI_MATCH',
      workflowPath: ['classification-preview'],
      sourceStepIdentity: 'second',
    },
  ]));
  const diagnosticDetails = result.diagnostics.map(diagnostic =>
    diagnostic.safeDetails as unknown as {
      readonly matches: readonly RuleProvenance[];
      readonly winner: RuleProvenance;
    });
  expect(diagnosticDetails[0]?.matches[0]).toBe(diagnosticDetails[1]?.matches[0]);
  expect(diagnosticDetails[0]?.matches[1]).toBe(diagnosticDetails[1]?.matches[1]);
  expect(diagnosticDetails[0]?.winner).toBe(diagnosticDetails[1]?.winner);
  expect(diagnosticDetails[0]?.matches).toBe(diagnosticDetails[1]?.matches);
  expect(Object.isFrozen(diagnosticDetails[0]?.winner)).toBe(true);
  const ids = result.diagnostics.map(diagnostic => diagnostic.id);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
  expect(ids.every(id =>
    /^designer:workflow:DESIGNER_NODE_RULE_MULTI_MATCH:[0-9a-f]{16}$/.test(id))).toBe(true); });

  it('rejects a fixed non-rectangle unknown shape before reading workflow data', async () => { let workflowReads = 0;
  const workflow = new Proxy({
    id: 'classification-preview',
    name: 'Classification preview',
    steps: [{ id: 'start', type: 'TASK', rootStep: true }],
  }, {
    getOwnPropertyDescriptor: (target, key) => {
      workflowReads += 1;
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  const invalidProfile = {
    ...profile([
      rule('task', 1, { type: 'TASK' }, { shapeId: 'action' }),
    ]),
    shapes: {
      default: shape('rectangle'),
      unknown: shape('hexagon'),
      action: shape('hexagon'),
    },
  };
  const input = compilerInput(invalidProfile, { id: 'start', rootStep: true });
  
  await expect(requireCompile()({ ...input, workflow })).rejects.toThrow();
  expect(workflowReads).toBe(0); });


  it('refuses aggregate classification work atomically before publishing a partial scene', async () => {
    const operationRules = Array.from({ length: publicApi.DESIGNER_PROFILE_LIMITS.maxNodeRules }, (_, index) =>
      rule(`non-match-${index}`, index, { provider: `missing-${index}` }, { shapeId: 'action' }));
    const steps = Array.from({ length: 40 }, (_, index) => ({
      id: `step-${index}`, type: 'TASK', ...(index === 0 ? { rootStep: true } : {}),
    }));
    const input = compilerInput(profile(operationRules), steps[0]!);
    const result = await requireCompile()({ ...input, workflow: {
      id: 'classification-preview', name: 'Classification preview', steps,
    } });
    expect(result).toMatchObject({ ok: false, diagnostics: [{
      code: 'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED',
      safeDetails: { limit: 'operations', maximum: publicApi.DESIGNER_PROFILE_LIMITS.maxClassificationOperations },
    }] });
    expect(result).not.toHaveProperty('scene');
  });

  it('refuses aggregate snapshot allocations without publishing a partial classified scene', async () => {
    const steps = Array.from({ length: 2_000 }, (_, index) => ({
      id: `step-${index}`, type: 'TASK', ...(index === 0 ? { rootStep: true } : {}),
      ...Object.fromEntries(publicApi.RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS.map(field => [field, {}])),
    }));
    const input = compilerInput(profile([rule('task', 1, { type: 'TASK' }, { shapeId: 'action' })]), steps[0]!);
    const result = await requireCompile()({ ...input, workflow: {
      id: 'classification-preview', name: 'Classification preview', steps,
    } });
    expect(result).toMatchObject({ ok: false, diagnostics: [{
      code: 'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED',
      safeDetails: { limit: 'allocations', maximum: publicApi.DESIGNER_PROFILE_LIMITS.maxClassificationAllocations },
    }] });
    expect(result).not.toHaveProperty('scene');
  });

  it('accepts the exact aggregate diagnostic detail budget and rejects plus one', async () => { const rules = Array.from(
    { length: publicApi.DESIGNER_PROFILE_LIMITS.maxNodeRules },
    (_, index) => rule(`match-${index}`, index, { type: 'TASK' }, {
      shapeId: index === publicApi.DESIGNER_PROFILE_LIMITS.maxNodeRules - 1
        ? 'action'
        : 'alternate',
    }),
  );
  const steps = Array.from({ length: 8 }, (_, index) => ({
    id: `step-${index}`,
    type: 'TASK',
    ...(index === 0 ? { rootStep: true } : {}),
  }));
  const input = compilerInput(profile(rules), steps[0]!);
  const compileSteps = async (values: readonly Row[]): Promise<CompileResult> => requireCompile()({
    ...input,
    workflow: {
      id: 'classification-preview',
      name: 'Classification preview',
      steps: values,
    },
  });
  
  const exact = await compileSteps(steps);
  const plusOne = await compileSteps([...steps, { id: 'detail-plus-one', type: 'TASK' }]);
  expect(exact.ok).toBe(true);
  expect(exact.diagnostics).toHaveLength(8);
  expect((exact.diagnostics[0]?.safeDetails as Row).matches).toBe(
    (exact.diagnostics[1]?.safeDetails as Row).matches,
  );
  expect(plusOne).toMatchObject({
    ok: false,
    diagnostics: [{
      code: 'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED',
      safeDetails: {
        limit: 'diagnostic-details',
        maximum: publicApi.DESIGNER_PROFILE_LIMITS.maxDiagnosticDetailReferences,
      },
    }],
  }); });

});
