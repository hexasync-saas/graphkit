import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import { jsonataEvaluationTier } from '../jsonataEvaluationTier.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type Classification = Readonly<{
  readonly shapeId: string;
  readonly contentKey?: string;
  readonly styleKey?: string;
  readonly connectivityKey?: string;
  readonly semanticRole?: string;
}>;
type MatchTrace = Readonly<{
  readonly ruleId: string;
  readonly matcherKind: 'simple' | 'jsonata';
  readonly priority: number;
  readonly specificity: number;
  readonly declarationIndex: number;
  readonly outcome: 'matched' | 'not-matched';
}>;
type Diagnostic = Readonly<{
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly phase: string;
  readonly workflowPath: readonly string[];
  readonly sourceStepIdentity?: string;
  readonly sourcePath?: readonly string[];
  readonly safeDetails: Row;
}>;
type SceneNode = Readonly<{
  readonly sourceStep: Row;
  readonly classification: Classification;
  readonly shape?: Readonly<{ readonly id: string; readonly kind: string }>;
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
type Api = Readonly<{ readonly compile?: Compile }>;

const api = publicApi as unknown as Api;
const encoder = new TextEncoder();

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
  metadata: { id: 'dynamic-classification', name: 'Dynamic classification' },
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

const jsonataRule = (id: string, priority: number, expression: string): Row => ({
  id,
  enabled: true,
  priority,
  classifier: { language: 'jsonata', expression },
  description: `ATDD JSONata rule ${id}`,
});

const simpleRule = (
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
  description: `ATDD simple rule ${id}`,
});

const compilerInput = (designerProfile: Row, sourceStep: Row) => ({
  profile: designerProfile,
  workflow: {
    id: 'classification-preview',
    key: 'preview-key',
    name: 'Classification preview',
    routingFamily: 'hexasync',
    steps: [sourceStep],
    // Policy/provenance assertions use a real T2 graph, independent of a loaded host's T1 startup.
    // Total-tier deadline behavior is exercised separately by the evaluator lifecycle suite.
    subWorkflows: [{ id: 'depth-2', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [
      { id: 'depth-3', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [
        { id: 'depth-4', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [
          { id: 'depth-5', steps: [{ id: 'tier-marker', rootStep: true }] },
        ] },
      ] },
    ] }],
  },
  design: {
    schemaVersion: 1,
    workflowPath: ['classification-preview'],
    nodes: {},
    edges: {},
  },
  registrations: [{
    hostId: 'dynamic-classification-atdd',
    routeId: 'classification-preview',
    protocolVersion: 1,
    adapter: { id: 'classification-adapter', protocolVersion: 1, capabilities: [] },
  }],
});

const compile = async (designerProfile: Row, sourceStep: Row): Promise<CompileResult> => (
  Promise.resolve(requireCompile()(compilerInput(designerProfile, sourceStep)))
);

const requireRootNode = (result: CompileResult): SceneNode => {
  expect(result.ok).toBe(true);
  const node = result.scene?.nodes.find(candidate => candidate.sourceStep.id === 'start');
  if (node === undefined) throw new Error('Expected the root workflow step to be classified.');
  return node;
};

const diagnosticFor = (result: CompileResult, code: string): Diagnostic => {
  const diagnostic = result.diagnostics.find(candidate => candidate.code === code
    && candidate.workflowPath.length === 1);
  expect(diagnostic, `diagnostic ${code}`).toBeDefined();
  if (diagnostic === undefined) throw new Error(`Missing diagnostic ${code}`);
  return diagnostic;
};

const expectDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && 'value' in descriptor) expectDeepFrozen(descriptor.value, seen);
  }
};

const paddedExpression = (bytes: number): string => {
  const expression = '{"shapeId":"action"}';
  const used = encoder.encode(expression).byteLength;
  if (bytes < used) throw new RangeError('Requested expression budget is too small for the fixture.');
  return `${expression}${' '.repeat(bytes - used)}`;
};

const profileError = (candidate: Row): Readonly<{ readonly code?: string; readonly path?: string }> => {
  let thrown: unknown;
  try {
    publicApi.compileDesignerProfile(candidate);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(publicApi.DesignerProfileValidationError);
  return thrown as Readonly<{ readonly code?: string; readonly path?: string }>;
};

describe('Story 1.7 — isolated JSONata step classification', () => {
  it('[P0] returns a supported dynamic result and orders its zero-specificity trace deterministically', async () => {
    const sourceStep = {
      id: 'start',
      type: 'TASK',
      provider: 'hexasync',
      rootStep: true,
    };
    const dynamicClassification: Classification = {
      shapeId: 'action',
      contentKey: 'dynamic-card',
      styleKey: 'dynamic-emphasis',
      connectivityKey: 'dynamic-flow',
      semanticRole: 'dynamic-action',
    };
    const expression = JSON.stringify(dynamicClassification);
  
    const dynamicOnly = await compile(profile([
      jsonataRule('dynamic-only', 40, expression),
    ]), sourceStep);
    const dynamicNode = requireRootNode(dynamicOnly);
  
    expect(dynamicNode.classification).toEqual(dynamicClassification);
    expect(dynamicNode.shape).toMatchObject({ id: 'action', kind: 'hexagon' });
    expect(dynamicNode.sourceStep).toBe(sourceStep);
    expect(Object.isFrozen(dynamicNode.classification)).toBe(true);
  
    const competing = await compile(profile([
      jsonataRule('dynamic-zero-specificity', 40, expression),
      simpleRule('simple-specific-winner', 40, { type: 'TASK' }, {
        shapeId: 'alternate',
        semanticRole: 'simple-winner',
      }),
    ]), { ...sourceStep });
    const competingNode = requireRootNode(competing);
    const diagnostic = diagnosticFor(competing, 'DESIGNER_NODE_RULE_MULTI_MATCH');
    const expectedMatches: readonly MatchTrace[] = [
      {
        ruleId: 'simple-specific-winner',
        matcherKind: 'simple',
        priority: 40,
        specificity: 1,
        declarationIndex: 1,
        outcome: 'matched',
      },
      {
        ruleId: 'dynamic-zero-specificity',
        matcherKind: 'jsonata',
        priority: 40,
        specificity: 0,
        declarationIndex: 0,
        outcome: 'matched',
      },
    ];
  
    expect(competingNode.classification).toEqual({
      shapeId: 'alternate',
      semanticRole: 'simple-winner',
    });
    expect(diagnostic.safeDetails).toEqual({
      precedence: [
        'priority:desc',
        'specificity:desc',
        'declarationIndex:asc',
        'ruleId:asc',
      ],
      matches: expectedMatches,
      winner: expectedMatches[0],
    });
  });

  it('[P0] exposes only the exact deeply frozen canonical snapshot and no ambient host capabilities', async () => {
    let forbiddenDescriptorReads = 0;
    const metadata = { tenant: 'alpha', nested: { enabled: true } };
    const sourceStep: MutableRow = {
      id: 'start',
      type: 'TASK',
      provider: 'hexasync',
      rootStep: true,
      metadata,
    };
    for (const name of [
      'filesystem',
      'network',
      'process',
      'module',
      'clock',
      'random',
      'document',
      'acquireVsCodeApi',
    ]) {
      Object.defineProperty(sourceStep, name, {
        enumerable: true,
        get: () => {
          forbiddenDescriptorReads += 1;
          throw new Error(`Forbidden capability getter read: ${name}`);
        },
      });
    }
    const before = Object.getOwnPropertyDescriptors(sourceStep);
    const snapshotResult = publicApi.createRuleInputSnapshot(
      sourceStep as publicApi.WorkflowStep,
      'start',
      {
        source: {
          id: 'classification-preview',
          key: 'preview-key',
          name: 'Classification preview',
          routingFamily: 'hexasync',
          steps: [],
        },
        sourceIdentity: 'classification-preview',
        path: ['classification-preview'],
      },
    );
    expect(snapshotResult.ok).toBe(true);
    if (!snapshotResult.ok) throw new Error('Expected canonical RuleInputSnapshot');
    expectDeepFrozen(snapshotResult.snapshot);
  
    const expression = `(
      $safe := schemaVersion = 1
        and sourceIdentity = "start"
        and workflowSourceIdentity = "classification-preview"
        and fields.type.state = "present"
        and fields.type.value = "TASK"
        and extensions.metadata.value.tenant = "alpha"
        and $not($exists(filesystem))
        and $not($exists(network))
        and $not($exists(process))
        and $not($exists(module))
        and $not($exists(clock))
        and $not($exists(random))
        and $not($exists(document))
        and $not($exists(acquireVsCodeApi));
      $safe
        ? {"shapeId":"action","semanticRole":"isolated"}
        : {"shapeId":"unknown","semanticRole":"capability-leak"}
    )`;
    const result = await compile(profile([
      jsonataRule('snapshot-isolation', 100, expression),
    ]), sourceStep);
    const node = requireRootNode(result);
  
    expect(node.classification).toEqual({ shapeId: 'action', semanticRole: 'isolated' });
    expect(forbiddenDescriptorReads).toBe(0);
    expect(Object.getOwnPropertyDescriptors(sourceStep)).toEqual(before);
    expect(Object.isFrozen(sourceStep)).toBe(false);
    expect(Object.isFrozen(metadata)).toBe(false);
  });


  it('[P0] fails closed for invalid syntax, ambient functions, and the rejected $toMillis picture form', async () => {
    const sourceStep = { id: 'start', type: 'TASK', rootStep: true };
    const cases = [
      {
        id: 'syntax-invalid',
        expression: '(',
        code: 'DESIGNER_JSONATA_SYNTAX_INVALID',
        reason: 'syntax-invalid',
      },
      {
        id: 'clock-now',
        expression: '$now()',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
      {
        id: 'clock-millis',
        expression: '$millis()',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
      {
        id: 'dynamic-eval',
        expression: '$eval("{\\"shapeId\\":\\"action\\"}")',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
      {
        id: 'dynamic-eval-alias',
        expression: '($alias := $eval; $alias("{\\"shapeId\\":\\"action\\"}"))',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
      {
        id: 'clock-now-alias',
        expression: '($alias := $now; $alias())',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
      {
        id: 'to-millis-picture',
        expression: '$toMillis("2026-01-01", "[Y0001]-[M01]-[D01]")',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
      {
        id: 'to-millis-chain-picture',
        expression: '"2026-01-01" ~> $toMillis("[Y0001]-[M01]-[D01]")',
        code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
        reason: 'function-unsupported',
      },
    ] as const;
  
    for (const scenario of cases) {
      const result = await compile(profile([
        jsonataRule(scenario.id, 100, scenario.expression),
      ]), sourceStep);
      const node = requireRootNode(result);
      const diagnostic = diagnosticFor(result, scenario.code);
  
      expect(node.classification, scenario.id).toEqual({ shapeId: 'unknown' });
      expect(node.shape, scenario.id).toMatchObject({ id: 'unknown', kind: 'rectangle' });
      expect(diagnostic, scenario.id).toMatchObject({
        severity: 'warning',
        phase: 'profile',
        workflowPath: ['classification-preview'],
        sourceStepIdentity: 'start',
        safeDetails: {
          ruleId: scenario.id,
          declarationIndex: 0,
          reason: scenario.reason,
          fallbackShapeId: 'unknown',
        },
      });
    }
  });


  it('[P0] discards an oversized evaluator result before it can select partial semantics', async () => {
    const result = await compile(profile([
      jsonataRule(
        'output-overflow',
        100,
        `{"shapeId":"action","semanticRole":$join([1..65].("${'x'.repeat(4096)}"), "")}`,
      ),
    ]), { id: 'start', type: 'TASK', rootStep: true });
    const node = requireRootNode(result);
    const diagnostic = diagnosticFor(result, 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED');
  
    expect(node.classification).toEqual({ shapeId: 'unknown' });
    expect(node.shape).toMatchObject({ id: 'unknown', kind: 'rectangle' });
    expect(diagnostic).toMatchObject({
      severity: 'warning',
      phase: 'profile',
      workflowPath: ['classification-preview'],
      sourceStepIdentity: 'start',
      safeDetails: {
        ruleId: 'output-overflow',
        declarationIndex: 0,
        maximumBytes: 256 * 1024,
        fallbackShapeId: 'unknown',
      },
    });
    expect(JSON.stringify(node.classification)).not.toContain('x'.repeat(64));
  });


  it('[P0] admits every exact JSONata source boundary and rejects each maximum-plus-one declaration', () => {
    const limits = publicApi.DESIGNER_PROFILE_LIMITS;
    expect(limits).toMatchObject({
      schemaVersion: 1,
      maxJsonataRules: 256,
      maxExpressionBytes: 16 * 1024,
      maxTotalExpressionBytes: 256 * 1024,
      maxRuleInputSnapshotBytes: 256 * 1024,
      maxRuleInputSnapshotDepth: 16,
      maxRuleInputSnapshotItems: 4_096,
    });
  
    const exactRuleCount = Array.from(
      { length: limits.maxJsonataRules },
      (_, index) => jsonataRule(`rule-${index}`, index, '{"shapeId":"action"}'),
    );
    expect(publicApi.compileDesignerProfile(profile(exactRuleCount)).nodeRules)
      .toHaveLength(limits.maxJsonataRules);
    expect(profileError(profile([
      ...exactRuleCount,
      jsonataRule('one-too-many', 0, '{"shapeId":"action"}'),
    ]))).toMatchObject({
      code: 'DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED',
      path: '$["nodeRules"]',
    });
  
    expect(publicApi.compileDesignerProfile(profile([
      jsonataRule('exact-expression', 1, paddedExpression(limits.maxExpressionBytes)),
    ])).nodeRules).toHaveLength(1);
    expect(profileError(profile([
      jsonataRule('expression-overflow', 1, paddedExpression(limits.maxExpressionBytes + 1)),
    ]))).toMatchObject({
      code: 'DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED',
      path: '$["nodeRules"][0]["classifier"]["expression"]',
    });
  
    const exactTotal = Array.from(
      { length: limits.maxJsonataRules },
      (_, index) => jsonataRule(`total-${index}`, index, paddedExpression(1024)),
    );
    expect(exactTotal.reduce(
      (total, rule) => total + encoder.encode(
        ((rule.classifier as Row).expression as string),
      ).byteLength,
      0,
    )).toBe(limits.maxTotalExpressionBytes);
    expect(publicApi.compileDesignerProfile(profile(exactTotal)).nodeRules)
      .toHaveLength(limits.maxJsonataRules);
  
    const overTotal = exactTotal.map((rule, index) => index === exactTotal.length - 1
      ? jsonataRule('total-overflow', index, paddedExpression(1025))
      : rule);
    expect(profileError(profile(overTotal))).toMatchObject({
      code: 'DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED',
      path: '$["nodeRules"]',
    });
  });

  it('[P1] keeps one compile-wide batch correlated and dynamic failures node-scoped', async () => {
    const goodStep = { id: 'good', type: 'TASK', rootStep: true };
    const badStep = { id: 'bad', type: 'TASK' };
    const designerProfile = profile([
      jsonataRule(
        'node-scoped-output',
        100,
        `fields.id.value = "bad"
          ? {"shapeId":"action","semanticRole":$join([1..4].("${'x'.repeat(4096)}"), "") & "x"}
          : {"shapeId":"action","semanticRole":"valid-peer"}`,
      ),
    ]);
    const base = compilerInput(designerProfile, goodStep);
    const result = await requireCompile()({
      ...base,
      workflow: { ...base.workflow, steps: [goodStep, badStep] },
    });

    expect(result.ok).toBe(true);
    const good = result.scene?.nodes.find(node => node.sourceStep === goodStep);
    const bad = result.scene?.nodes.find(node => node.sourceStep === badStep);
    expect(good?.classification).toEqual({
      shapeId: 'action',
      semanticRole: 'valid-peer',
    });
    expect(bad?.classification).toEqual({ shapeId: 'unknown' });
    expect(result.diagnostics.filter(diagnostic => (
      diagnostic.code === 'DESIGNER_JSONATA_OUTPUT_INVALID'
    ))).toEqual([
      expect.objectContaining({
        sourceStepIdentity: 'bad',
        safeDetails: expect.objectContaining({
          ruleId: 'node-scoped-output',
          reason: 'output-invalid',
        }),
      }),
    ]);
  });

  it('[P1] scopes the long-string exception to normalized node-rule classifier expressions', () => {
    const limits = publicApi.DESIGNER_PROFILE_LIMITS;
    const unrelated = {
      ...profile([]),
      sampleWorkflows: [{
        classifier: {
          expression: 'x'.repeat(limits.maxStringLength + 1),
        },
      }],
    };

    expect(profileError(unrelated)).toMatchObject({
      code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
      path: '$["sampleWorkflows"][0]["classifier"]["expression"]',
    });
  });

  it('[P1] derives T1, T2, and T3 from the complete graph at exact boundaries', () => {
    expect(jsonataEvaluationTier({ nodes: 100, routes: 200, depth: 4 })).toBe('T1');
    expect(jsonataEvaluationTier({ nodes: 101, routes: 200, depth: 4 })).toBe('T2');
    expect(jsonataEvaluationTier({ nodes: 500, routes: 1_000, depth: 8 })).toBe('T2');
    expect(jsonataEvaluationTier({ nodes: 501, routes: 1_000, depth: 8 })).toBe('T3');
    expect(jsonataEvaluationTier({ nodes: 1, routes: 1_001, depth: 1 })).toBe('T3');
    expect(jsonataEvaluationTier({ nodes: 1, routes: 1, depth: 9 })).toBe('T3');
  });
});
