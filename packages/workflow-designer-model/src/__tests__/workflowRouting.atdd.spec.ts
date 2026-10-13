import { describe, expect, it, vi } from 'vitest';

import * as publicApi from '../index.js';
import {
  resolveWorkflowIdentities,
  type ResolvedStep,
  type ResolvedWorkflow,
  type WorkflowDefinition as WorkflowDefinitionContract,
  type WorkflowStep as WorkflowStepContract,
} from '../index.js';
type WorkflowStep = WorkflowStepContract & Readonly<Record<string, unknown>>;
type WorkflowDefinition<TStep extends WorkflowStepContract = WorkflowStep> = WorkflowDefinitionContract<TStep>;

type RoutingRoute = Readonly<{
  id: string;
  workflowPath: readonly string[];
  sourceStep: WorkflowStep;
  sourceStepIdentity: string;
  sourcePath: readonly string[];
  routeFamily: string;
  role: string;
  label?: string;
  targetIdentity?: string;
  expression?: unknown;
}>;

type RoutingDiagnostic = Readonly<{
  id: string;
  code: string;
  workflowPath: readonly string[];
  sourceStepIdentity?: string;
  sourcePath?: readonly string[];
  routeId?: string;
  targetIdentity?: string;
  readerId?: string;
  safeMessage?: string;
  safeDetails?: Readonly<Record<string, unknown>>;
}>;

type ReaderSelection = Readonly<{
  workflowPath: readonly string[];
  readerId: string;
}>;

type RoutingReaderResult = Readonly<{
  routes: readonly RoutingRoute[];
  diagnostics: readonly RoutingDiagnostic[];
}>;

type RoutingReader = Readonly<{
  id: string;
  read: (workflow: ResolvedWorkflow) => RoutingReaderResult;
}>;

type WorkflowRoutingResult = Readonly<{
  routes: readonly RoutingRoute[];
  diagnostics: readonly RoutingDiagnostic[];
  readerSelections: readonly ReaderSelection[];
}>;

type RoutingOptions = Readonly<{
  readers?: readonly RoutingReader[];
  maxDiagnostics?: number;
}>;
type DeriveWorkflowRouting = (
  workflow: ResolvedWorkflow,
  options?: RoutingOptions,
) => WorkflowRoutingResult;

const api = publicApi as unknown as Readonly<{
  deriveWorkflowRouting?: DeriveWorkflowRouting;
}>;

const requireDeriveWorkflowRouting = (): DeriveWorkflowRouting => {
  const candidate = api.deriveWorkflowRouting;
  expect(candidate, 'public deriveWorkflowRouting contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public deriveWorkflowRouting');
  }
  return candidate;
};

const withExplicitEntries = (source: WorkflowDefinition): WorkflowDefinition => ({
  ...source,
  steps: [...source.steps, {
    id: `__entry__:${source.id ?? source.key ?? 'workflow'}`,
    rootStep: true,
  }],
  ...(source.subWorkflows === undefined
    ? {}
    : { subWorkflows: source.subWorkflows.map(withExplicitEntries) }),
});

const markExplicitEntries = (workflow: ResolvedWorkflow): ResolvedWorkflow => {
  const entry = workflow.steps[workflow.steps.length - 1];
  if (entry === undefined) throw new Error('Routing fixture entry must resolve');
  return Object.freeze({
    ...workflow,
    entryStepIdentity: entry.identity,
    subWorkflows: Object.freeze(workflow.subWorkflows.map(markExplicitEntries)),
  });
};

const resolveWorkflow = (
  source: WorkflowDefinition,
): ResolvedWorkflow => {
  const result = resolveWorkflowIdentities(withExplicitEntries(source));
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('Fixture identities must resolve');
  return markExplicitEntries(result.value);
};

const derive = (
  source: WorkflowDefinition,
  options?: RoutingOptions,
): WorkflowRoutingResult => requireDeriveWorkflowRouting()(resolveWorkflow(source), options);

const diagnosticCodes = (result: WorkflowRoutingResult): readonly string[] =>
  result.diagnostics.map(diagnostic => diagnostic.code);

const errorMessage = (operation: () => unknown): string => {
  try {
    operation();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('Expected operation to reject invalid reader registration');
};

interface MutableResolvedWorkflow {
  source: WorkflowDefinition;
  identity: string;
  identityField: 'id';
  path: string[];
  pathKey: string;
  steps: ResolvedStep[];
  subWorkflows: ResolvedWorkflow[];
  entryStepIdentity: string;
}

const mutableResolvedWorkflow = (
  path: string[],
  sourceSteps: WorkflowStep[],
): MutableResolvedWorkflow => {
  const identity = path[path.length - 1];
  if (identity === undefined) throw new Error('Resolved fixture requires an identity');
  const entryIdentity = `__entry__:${identity}`;
  const entrySource: WorkflowStep = { id: entryIdentity, rootStep: true };
  const allSteps = [entrySource, ...sourceSteps];
  return {
    source: {
      id: identity,
      name: identity,
      routingFamily: 'hexasync-workflows',
      steps: allSteps,
    },
    identity,
    identityField: 'id',
    path,
    pathKey: JSON.stringify(path),
    steps: allSteps.map(source => ({
      source,
      identity: typeof source.id === 'string'
        ? source.id
        : typeof source.key === 'string' ? source.key : '',
      identityField: 'id',
    })),
    entryStepIdentity: entryIdentity,
    subWorkflows: [],
  };
};

describe('Story 1.7 — surface missing and ambiguous routes', () => {
  it('1.7-UNIT-001 gives an exact built-in override precedence and diagnoses an unknown override (AC-1, AC-4)', () => {
    const explicitDecision = {
      id: 'decision',
      name: 'Decision',
      provider: 'IF',
      type: 'IF',
      data: { if: '{{ ready }}', then: 'yes', else: 'no' },
      metadata: { condition: '{{ wrong_family }}', then: 'wrong', else: 'wrong' },
    } as const;
    const explicit = derive({
      id: 'explicit',
      name: 'Explicit legacy workflow',
      routingFamily: 'legacy-worker',
      steps: [
        explicitDecision,
        { id: 'yes', name: 'Yes' },
        { id: 'no', name: 'No' },
      ],
    });

    expect(explicit.readerSelections).toEqual([
      expect.objectContaining({ workflowPath: ['explicit'], readerId: 'legacy-worker' }),
    ]);
    expect(explicit.routes.map(route => [route.routeFamily, route.targetIdentity])).toEqual([
      ['legacy-worker-if', 'yes'],
      ['legacy-worker-if', 'no'],
    ]);
    expect(explicit.routes.every(route => route.sourceStep === explicitDecision)).toBe(true);
    expect(diagnosticCodes(explicit)).not.toContain('ROUTING_READER_AMBIGUOUS');

    const ordinaryStep = { id: 'source', name: 'Source', next: 'target' } as const;
    const unknown = derive({
      id: 'unknown',
      name: 'Unknown override',
      routingFamily: 'not-registered',
      steps: [ordinaryStep, { id: 'target', name: 'Target' }],
    });

    expect(unknown.routes).toEqual([
      expect.objectContaining({
        sourceStep: ordinaryStep,
        sourceStepIdentity: 'source',
        routeFamily: 'next',
        targetIdentity: 'target',
      }),
    ]);
    expect(unknown.readerSelections).toEqual([]);
    expect(unknown.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTING_READER_UNKNOWN',
      workflowPath: ['unknown'],
      readerId: 'not-registered',
    }));
    const unknownDiagnostic = unknown.diagnostics.find(
      diagnostic => diagnostic.code === 'ROUTING_READER_UNKNOWN',
    );
    expect(JSON.parse(unknownDiagnostic?.id ?? 'null')).toContain('not-registered');

    const blankOverride = derive({
      id: 'blank-override',
      name: 'Blank override',
      routingFamily: '   ',
      steps: [
        { id: 'if', name: 'IF', provider: 'IF', data: { if: 'ready', then: 'target' } },
        { id: 'target', name: 'Target' },
      ],
    });
    expect(blankOverride.readerSelections).toEqual([
      expect.objectContaining({ readerId: 'legacy-worker' }),
    ]);
    expect(diagnosticCodes(blankOverride)).not.toContain('ROUTING_READER_UNKNOWN');
  });

  it('reads only the selected built-in dialect and preserves provider/data precedence', () => {
    const hostile = <T extends object>(source: T, fields: readonly PropertyKey[]): T =>
      new Proxy(source, {
        getOwnPropertyDescriptor: (target, property) => {
          if (fields.includes(property)) {
            throw new Error(`Irrelevant field ${String(property)} was inspected`);
          }
          return Reflect.getOwnPropertyDescriptor(target, property);
        },
      });
    const fixtures: readonly WorkflowDefinition[] = [
      {
        id: 'legacy-explicit',
        name: 'Legacy explicit',
        routingFamily: 'legacy-worker',
        steps: [
          hostile({
            id: 'source',
            name: 'Source',
            provider: 'IF',
            data: { if: 'ready', then: 'target' },
          }, ['input', 'type', 'metadata', 'onCancelled', 'onFailure']),
          { id: 'target', name: 'Target' },
        ],
      },
      {
        id: 'dashboard-explicit',
        name: 'Dashboard explicit',
        routingFamily: 'dashboard-frontend',
        steps: [
          hostile({
            id: 'source',
            name: 'Source',
            type: 'IF',
            metadata: { condition: 'ready', then: 'target' },
          }, ['provider', 'displayType', 'data', 'input', 'onFailure', 'cases']),
          { id: 'target', name: 'Target' },
        ],
      },
      {
        id: 'hexasync-explicit',
        name: 'Hexasync explicit',
        routingFamily: 'hexasync-workflows',
        steps: [
          hostile({
            id: 'source',
            name: 'Source',
            provider: 'hexasync.flow.if.v1',
            true: 'target',
          }, ['displayType', 'type', 'data', 'input', 'metadata', 'onCancelled']),
          { id: 'target', name: 'Target' },
        ],
      },
      {
        id: 'legacy-auto',
        name: 'Legacy auto',
        steps: [
          hostile({
            id: 'source',
            name: 'Source',
            provider: 'IF',
            data: { if: 'ready', then: 'target' },
          }, ['input']),
          { id: 'target', name: 'Target' },
        ],
      },
    ];

    for (const fixture of fixtures) {
      const result = derive(fixture);
      expect(result.routes).toContainEqual(expect.objectContaining({
        sourceStepIdentity: 'source',
        targetIdentity: 'target',
      }));
    }
  });

  it('1.7-UNIT-002 detects each exact built-in and refuses competing family evidence (AC-1, AC-2, AC-4)', () => {
    const fixtures: readonly [WorkflowDefinition, string, string][] = [
      [{
        id: 'legacy',
        name: 'Legacy',
        steps: [
          { id: 'if', name: 'IF', provider: 'IF', data: { if: 'ready', then: 'target' } },
          { id: 'target', name: 'Target' },
        ],
      }, 'legacy-worker', 'legacy-worker-if'],
      [{
        id: 'frontend',
        name: 'Frontend',
        steps: [
          { id: 'if', name: 'IF', type: 'IF', metadata: { condition: 'ready', then: 'target' } },
          { id: 'target', name: 'Target' },
        ],
      }, 'dashboard-frontend', 'frontend-if'],
      [{
        id: 'workflows',
        name: 'Workflows',
        steps: [
          { id: 'if', name: 'IF', provider: 'hexasync.flow.if.v1', true: 'target' },
          { id: 'target', name: 'Target' },
        ],
      }, 'hexasync-workflows', 'hexasync-if'],
    ];

    for (const [source, readerId, routeFamily] of fixtures) {
      const result = derive(source);
      expect(result.readerSelections).toEqual([
        expect.objectContaining({ workflowPath: [source.id], readerId }),
      ]);
      expect(result.routes).toContainEqual(expect.objectContaining({ routeFamily }));
    }

    const commonStep = { id: 'common', name: 'Common', next: 'target' } as const;
    const mixedStep = {
      id: 'mixed',
      name: 'Mixed',
      provider: 'IF',
      type: 'IF',
      data: { if: 'legacy', then: 'legacy-target' },
      metadata: { condition: 'frontend', then: 'frontend-target' },
    } as const;
    const ambiguous = derive({
      id: 'ambiguous',
      name: 'Ambiguous',
      steps: [
        commonStep,
        mixedStep,
        { id: 'target', name: 'Target' },
        { id: 'legacy-target', name: 'Legacy target' },
        { id: 'frontend-target', name: 'Frontend target' },
      ],
    });

    expect(ambiguous.routes).toEqual([
      expect.objectContaining({
        sourceStep: commonStep,
        routeFamily: 'next',
        targetIdentity: 'target',
      }),
    ]);
    expect(ambiguous.routes.some(route => route.sourceStep === mixedStep)).toBe(false);
    expect(ambiguous.readerSelections).toEqual([]);
    expect(diagnosticCodes(ambiguous)).toEqual(expect.arrayContaining([
      'ROUTING_READER_AMBIGUOUS',
      'ROUTING_SYNTAX_MIXED',
    ]));
    expect(ambiguous.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTING_SYNTAX_MIXED',
      sourceStepIdentity: 'mixed',
    }));

    const separateEvidence = derive({
      id: 'separate-evidence',
      name: 'Separate evidence',
      steps: [
        { id: 'legacy', name: 'Legacy', provider: 'IF', data: { then: 'target' } },
        { id: 'frontend', name: 'Frontend', type: 'IF', metadata: { then: 'target' } },
        { id: 'target', name: 'Target' },
      ],
    });
    expect(diagnosticCodes(separateEvidence)).toContain('ROUTING_READER_AMBIGUOUS');
    expect(diagnosticCodes(separateEvidence)).not.toContain('ROUTING_SYNTAX_MIXED');
  });

  it('1.7-UNIT-003 retains valid routes in root-first authored order beside unsupported steps (AC-2, AC-4)', () => {
    const decision = {
      id: 'decision',
      name: 'Decision',
      provider: 'IF',
      data: { if: '{{ ready }}', then: 'yes', else: 'no' },
    } as const;
    const malformed = {
      id: 'malformed',
      name: 'Malformed switch',
      provider: 'SWITCH',
      data: ['not', 'a', 'route-map'],
    } as const;
    const common = { id: 'common', name: 'Common', next: 'yes' } as const;
    const childSource = { id: 'child-source', name: 'Child source', next: 'child-target' } as const;

    const result = derive({
      id: 'root',
      name: 'Root',
      routingFamily: 'legacy-worker',
      steps: [
        decision,
        { id: 'yes', name: 'Yes' },
        malformed,
        common,
        { id: 'no', name: 'No' },
      ],
      subWorkflows: [{
        id: 'child',
        name: 'Child',
        routingFamily: 'legacy-worker',
        steps: [childSource, { id: 'child-target', name: 'Child target' }],
      }],
    });

    expect(result.routes.map(route => [route.sourceStepIdentity, route.targetIdentity])).toEqual([
      ['decision', 'yes'],
      ['decision', 'no'],
      ['common', 'yes'],
      ['child-source', 'child-target'],
    ]);
    expect(result.routes[0]).toMatchObject({
      sourceStep: decision,
      workflowPath: ['root'],
      targetIdentity: 'yes',
      role: 'true',
      label: 'YES',
      sourcePath: ['data', 'then'],
    });
    expect(result.routes[2]).toMatchObject({
      sourceStep: common,
      workflowPath: ['root'],
      routeFamily: 'next',
      role: 'next',
      sourcePath: ['next'],
    });
    expect(result.routes[3]).toMatchObject({
      sourceStep: childSource,
      workflowPath: ['root', 'child'],
    });
    expect(result.routes.some(route => route.sourceStep === malformed)).toBe(false);
    expect(result.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTING_SHAPE_UNSUPPORTED',
      workflowPath: ['root'],
      sourceStepIdentity: 'malformed',
    }));
  });

  it('1.7-UNIT-004 retains and diagnoses every static missing target in only its owning workflow (AC-2, AC-3)', () => {
    const rootSource = { id: 'root-source', name: 'Root source', next: 'shared' } as const;
    const childNext = { id: 'child-next', name: 'Child next', next: 'shared' } as const;
    const childCancel = {
      id: 'child-cancel',
      name: 'Child cancel',
      type: 'FORM',
      onCancelled: { if: 'cancel-kind', then: 'shared', else: 'shared' },
    } as const;
    const expressionOnly = {
      id: 'expression', name: 'Expression only', next: '{{ choose_target }}',
    } as const;
    const result = derive({
      id: 'root',
      name: 'Root',
      routingFamily: 'dashboard-frontend',
      steps: [rootSource, { id: 'shared', name: 'Root shared target' }],
      subWorkflows: [
        {
          id: 'child',
          name: 'Child',
          routingFamily: 'dashboard-frontend',
          steps: [childNext, childCancel, expressionOnly],
        },
        {
          id: 'sibling',
          name: 'Sibling',
          routingFamily: 'dashboard-frontend',
          steps: [{ id: 'shared', name: 'Sibling shared target' }],
        },
      ],
    });

    const missing = result.diagnostics.filter(
      diagnostic => diagnostic.code === 'ROUTE_TARGET_MISSING',
    );
    expect(missing).toHaveLength(3);
    expect(missing).toEqual(expect.arrayContaining([
      expect.objectContaining({
        routeId: result.routes.find(route => route.sourceStep === childNext)?.id,
        sourceStepIdentity: 'child-next',
        targetIdentity: 'shared',
        workflowPath: ['root', 'child'],
        sourcePath: ['next'],
      }),
      expect.objectContaining({
        sourceStepIdentity: 'child-cancel',
        targetIdentity: 'shared',
        workflowPath: ['root', 'child'],
        sourcePath: ['onCancelled', 'then'],
      }),
      expect.objectContaining({
        sourceStepIdentity: 'child-cancel',
        targetIdentity: 'shared',
        workflowPath: ['root', 'child'],
        sourcePath: ['onCancelled', 'else'],
      }),
    ]));
    expect(result.routes.filter(route => route.targetIdentity === 'shared')).toHaveLength(4);
    expect(result.routes).toContainEqual(expect.objectContaining({
      sourceStep: expressionOnly,
      expression: '{{ choose_target }}',
    }));
    expect(missing.some(diagnostic => diagnostic.sourceStepIdentity === 'expression')).toBe(false);
    expect(new Set(missing.map(diagnostic => diagnostic.routeId)).size).toBe(3);
    const cancelMissing = missing.filter(diagnostic =>
      diagnostic.sourceStepIdentity === 'child-cancel');
    expect(cancelMissing.map(diagnostic => diagnostic.routeId)).toEqual(
      result.routes
        .filter(route => route.sourceStep === childCancel)
        .map(route => route.id),
    );
    expect(cancelMissing.map(diagnostic => JSON.parse(diagnostic.id))).toEqual([
      expect.arrayContaining([['onCancelled', 'then']]),
      expect.arrayContaining([['onCancelled', 'else']]),
    ]);
    expect(cancelMissing[0]?.id).not.toBe(cancelMissing[1]?.id);
  });

  it('1.7-UNIT-005 emits source-safe mixed and unsupported diagnostics without evaluating expressions (AC-4)', () => {
    const evaluate = vi.fn(() => 'must-not-run');
    const hostilePayload = {
      secret: 'HOST-SECRET-DO-NOT-COPY',
      evaluate,
    };
    const expression = { evaluate, payload: hostilePayload };
    const mixed = {
      id: 'mixed',
      name: 'Mixed',
      provider: 'IF',
      type: 'IF',
      data: { if: expression, then: 'legacy-target' },
      metadata: { condition: expression, then: 'frontend-target' },
      hostPayload: hostilePayload,
    } as unknown as WorkflowStep;
    const malformed = {
      id: 'malformed',
      name: 'Malformed next',
      next: { if: expression, then: { target: 'unsupported' } },
      hostPayload: hostilePayload,
    } as unknown as WorkflowStep;
    const unsupportedDecision = {
      id: 'unsupported-decision',
      name: 'Unsupported decision',
      provider: 'hexasync.flow.if.v1',
      true: 42,
      false: { hostPayload: hostilePayload },
    } as unknown as WorkflowStep;

    const result = derive({
      id: 'unsafe-shapes',
      name: 'Unsafe shapes',
      steps: [mixed, malformed, unsupportedDecision],
    });

    expect(diagnosticCodes(result)).toEqual(expect.arrayContaining([
      'ROUTING_READER_AMBIGUOUS',
      'ROUTING_SYNTAX_MIXED',
      'ROUTING_SHAPE_UNSUPPORTED',
    ]));
    expect(evaluate).not.toHaveBeenCalled();
    expect(JSON.stringify(result.diagnostics)).not.toContain('HOST-SECRET-DO-NOT-COPY');
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.id).toEqual(expect.any(String));
      expect(diagnostic.id).not.toBe('');
      expect(diagnostic.workflowPath).toEqual(['unsafe-shapes']);
    }

    const malformedDashboard = derive({
      id: 'malformed-dashboard',
      name: 'Malformed Dashboard',
      routingFamily: 'dashboard-frontend',
      steps: [{
        id: 'switch',
        name: 'Switch',
        type: 'SWITCH',
        metadata: { cases: { valid: 'target', invalid: 42 }, default: { invalid: true } },
      } as unknown as WorkflowStep, { id: 'target', name: 'Target' }],
    });
    expect(malformedDashboard.routes).toEqual([
      expect.objectContaining({ sourceStepIdentity: 'switch', label: 'valid', targetIdentity: 'target' }),
    ]);
    expect(malformedDashboard.diagnostics.filter(
      diagnostic => diagnostic.code === 'ROUTING_SHAPE_UNSUPPORTED',
    )).toEqual([
      expect.objectContaining({
        workflowPath: ['malformed-dashboard'],
        sourceStepIdentity: 'switch',
        sourcePath: ['metadata', 'cases'],
      }),
      expect.objectContaining({
        workflowPath: ['malformed-dashboard'],
        sourceStepIdentity: 'switch',
        sourcePath: ['metadata', 'default'],
      }),
    ]);

    const cyclicData: Record<string, unknown> = { else: 'target' };
    cyclicData.then = cyclicData;
    const malformedLegacy = derive({
      id: 'malformed-legacy',
      name: 'Malformed Legacy',
      routingFamily: 'legacy-worker',
      steps: [
        { id: 'alias', name: 'Alias', provider: 'IF', data: { success: 'target' } },
        { id: 'cycle', name: 'Cycle', provider: 'IF', data: cyclicData },
        { id: 'empty', name: 'Empty', provider: 'SWITCH', data: {} },
        { id: 'blank', name: 'Blank', provider: 'SWITCH', data: { '   ': { if: true } } },
        { id: 'target', name: 'Target' },
      ],
    });
    expect(malformedLegacy.routes).toEqual([
      expect.objectContaining({ sourceStepIdentity: 'cycle', targetIdentity: 'target' }),
    ]);
    expect(malformedLegacy.diagnostics.filter(
      diagnostic => diagnostic.code === 'ROUTING_SHAPE_UNSUPPORTED',
    ).map(diagnostic => diagnostic.sourceStepIdentity)).toEqual([
      'alias', 'cycle', 'empty', 'blank',
    ]);

    const emptyInline = derive({
      id: 'empty-inline',
      name: 'Empty inline',
      routingFamily: 'hexasync-workflows',
      steps: [{ id: 'inline', name: 'Inline', next: { routeKey: 'key', routes: {} } }],
    });
    expect(emptyInline.routes).toEqual([]);
    expect(emptyInline.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTING_SHAPE_UNSUPPORTED', sourceStepIdentity: 'inline',
    }));

    for (const routingFamily of ['legacy-worker', 'dashboard-frontend'] as const) {
      const malformedCommon = derive({
        id: `malformed-common-${routingFamily}`,
        name: 'Malformed common route',
        routingFamily,
        steps: [
          { id: 'ordinary', name: 'Ordinary', next: 42 } as unknown as WorkflowStep,
        ],
      });
      expect(malformedCommon.routes).toEqual([]);
      expect(malformedCommon.diagnostics).toContainEqual(expect.objectContaining({
        code: 'ROUTING_SHAPE_UNSUPPORTED',
        sourceStepIdentity: 'ordinary',
      }));
    }

    const suppressedDecision = derive({
      id: 'suppressed-decision-next',
      name: 'Suppressed decision next',
      routingFamily: 'dashboard-frontend',
      steps: [
        {
          id: 'decision',
          name: 'Decision',
          type: 'IF',
          metadata: { then: 'target' },
          next: 42,
        } as unknown as WorkflowStep,
        { id: 'target', name: 'Target' },
      ],
    });
    expect(suppressedDecision.routes).toEqual([
      expect.objectContaining({ sourceStepIdentity: 'decision', targetIdentity: 'target' }),
    ]);
    expect(suppressedDecision.diagnostics).not.toContainEqual(expect.objectContaining({
      code: 'ROUTING_SHAPE_UNSUPPORTED',
      sourceStepIdentity: 'decision',
    }));
  });

  it('1.7-CONTRACT-006 invokes an exact custom override and rejects invalid reader registries (AC-5)', () => {
    const sourceStep = {
      id: 'custom-source',
      name: 'Custom source',
      hostBusinessObject: { kind: 'opaque', token: Symbol('host-owned') },
    } as unknown as WorkflowStep;
    let builtInAccessorCalls = 0;
    const customCompiledStep = {
      ...sourceStep,
      provider: 'IF',
      type: 'IF',
      data: [],
      metadata: [],
      get next(): unknown {
        builtInAccessorCalls += 1;
        throw new Error('A custom reader must bypass built-in field inspection');
      },
    } as unknown as WorkflowStep;
    const source: WorkflowDefinition = {
      id: 'custom-workflow',
      name: 'Custom workflow',
      routingFamily: 'host.custom',
      steps: [customCompiledStep],
      subWorkflows: [{ id: 'child', name: 'Child', steps: [] }],
    };
    const resolved = resolveWorkflow(source);
    const mutableWorkflowPath = ['custom-workflow'];
    const mutableSourcePath = ['customTarget'];
    const mutableDetails = { nested: { tags: ['retained'] } };
    const customRoute: RoutingRoute = {
      id: JSON.stringify([resolved.path, 'custom-source', 'host.custom', ['customTarget']]),
      workflowPath: mutableWorkflowPath,
      sourceStep,
      sourceStepIdentity: 'custom-source',
      sourcePath: mutableSourcePath,
      routeFamily: 'host.custom',
      role: 'custom',
      label: 'Custom',
      targetIdentity: 'custom-source',
    };
    const customDiagnostic: RoutingDiagnostic = {
      id: JSON.stringify(['CUSTOM_ROUTE_NOTE', resolved.path, 'custom-source']),
      code: 'CUSTOM_ROUTE_NOTE',
      workflowPath: mutableWorkflowPath,
      sourceStepIdentity: 'custom-source',
      sourcePath: mutableSourcePath,
      safeMessage: 'Custom route retained',
      safeDetails: mutableDetails,
    };
    const read = vi.fn((_workflow: ResolvedWorkflow): RoutingReaderResult => ({
      routes: [customRoute],
      diagnostics: [customDiagnostic],
    }));
    const reader: RoutingReader = { id: 'host.custom', read };
    const deriveWorkflowRouting = requireDeriveWorkflowRouting();

    const result = deriveWorkflowRouting(resolved, { readers: [reader] });

    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(expect.objectContaining({ subWorkflows: [] }));
    expect(read.mock.calls[0]?.[0]).not.toBe(resolved);
    expect(builtInAccessorCalls).toBe(0);
    expect(result.readerSelections).toEqual([
      expect.objectContaining({ workflowPath: ['custom-workflow'], readerId: 'host.custom' }),
    ]);
    expect(result.routes).toEqual([expect.objectContaining({
      sourceStep,
      routeFamily: 'host.custom',
      targetIdentity: 'custom-source',
    })]);
    expect(result.diagnostics).toEqual([expect.objectContaining({ code: 'CUSTOM_ROUTE_NOTE' })]);
    expect(result.routes[0]).not.toBe(customRoute);
    expect(result.diagnostics[0]).not.toBe(customDiagnostic);
    expect(Object.isFrozen(result.routes[0])).toBe(true);
    expect(Object.isFrozen(result.diagnostics[0])).toBe(true);
    expect(Object.isFrozen(result.routes[0]?.workflowPath)).toBe(true);
    expect(Object.isFrozen(result.routes[0]?.sourcePath)).toBe(true);
    expect(Object.isFrozen(result.readerSelections[0]?.workflowPath)).toBe(true);
    expect(Object.isFrozen(result.diagnostics[0]?.safeDetails)).toBe(true);
    expect(Object.isFrozen(
      (result.diagnostics[0]?.safeDetails?.nested as Readonly<Record<string, unknown>>)?.tags,
    )).toBe(true);
    mutableWorkflowPath.push('changed');
    mutableSourcePath.push('changed');
    mutableDetails.nested.tags.push('changed');
    expect(result.routes[0]?.workflowPath).toEqual(['custom-workflow']);
    expect(result.routes[0]?.sourcePath).toEqual(['customTarget']);
    expect(result.diagnostics[0]?.safeDetails).toEqual({ nested: { tags: ['retained'] } });
    expect(() => (result.routes[0]?.sourcePath as string[]).push('rejected')).toThrow(TypeError);
    expect(() => (result.readerSelections[0]?.workflowPath as string[]).push('rejected'))
      .toThrow(TypeError);
    expect(() => (
      (result.diagnostics[0]?.safeDetails?.nested as { tags: string[] }).tags
    ).push('rejected')).toThrow(TypeError);

    const duplicate = { ...reader, read: vi.fn(reader.read) };
    const duplicateFirst = errorMessage(() => deriveWorkflowRouting(
      resolved,
      { readers: [reader, duplicate] },
    ));
    const duplicateSecond = errorMessage(() => deriveWorkflowRouting(
      resolved,
      { readers: [reader, duplicate] },
    ));
    expect(duplicateFirst).toBe(duplicateSecond);
    expect(duplicateFirst).toContain('host.custom');

    const builtInShadow = errorMessage(() => deriveWorkflowRouting(resolved, {
      readers: [{ ...reader, id: 'legacy-worker' }],
    }));
    expect(builtInShadow).toContain('legacy-worker');

    const blankId = errorMessage(() => deriveWorkflowRouting(resolved, {
      readers: [{ ...reader, id: '   ' }],
    }));
    expect(blankId).toContain('reader');

    const invalidOutputs: readonly RoutingReaderResult[] = [
      { routes: [{ ...customRoute, id: ' ' }], diagnostics: [] },
      { routes: [{ ...customRoute, id: 'same' }, { ...customRoute, id: 'same' }], diagnostics: [] },
      { routes: [{ ...customRoute, id: 'collision' }], diagnostics: [{ ...customDiagnostic, id: 'collision' }] },
      { routes: [customRoute], diagnostics: [{ ...customDiagnostic, id: ' ' }] },
      { routes: [customRoute], diagnostics: [
        { ...customDiagnostic, id: 'same-diagnostic' },
        { ...customDiagnostic, id: 'same-diagnostic' },
      ] },
      { routes: [{ ...customRoute, targetIdentity: undefined }], diagnostics: [] },
      { routes: [{ ...customRoute, expression: 'also-present' }], diagnostics: [] },
    ];
    for (const invalidOutput of invalidOutputs) {
      expect(() => deriveWorkflowRouting(resolved, {
        readers: [{ id: 'host.custom', read: () => invalidOutput }],
      })).toThrow(TypeError);
    }
    expect((sourceStep as unknown as Readonly<Record<string, unknown>>).hostBusinessObject)
      .toEqual(expect.objectContaining({ kind: 'opaque' }));
  });

  it('caps custom routing diagnostics before reading or normalizing the next item', () => {
    const resolved = resolveWorkflow({
      id: 'bounded-custom-diagnostics',
      name: 'Bounded custom diagnostics',
      routingFamily: 'host.custom',
      steps: [],
    });
    const diagnostics: RoutingDiagnostic[] = [
      {
        id: 'custom-diagnostic-1',
        code: 'CUSTOM_NOTE',
        workflowPath: resolved.path,
      },
      {
        id: 'custom-diagnostic-2',
        code: 'CUSTOM_NOTE',
        workflowPath: resolved.path,
      },
    ];
    let overflowReads = 0;
    Object.defineProperty(diagnostics, '2', {
      enumerable: true,
      get: () => {
        overflowReads += 1;
        throw new Error('diagnostic collection exceeded its limit');
      },
    });
    const reader: RoutingReader = {
      id: 'host.custom',
      read: () => ({ routes: [], diagnostics }),
    };

    const result = requireDeriveWorkflowRouting()(resolved, {
      readers: [reader],
      maxDiagnostics: 2,
    });

    expect(result.diagnostics.map(diagnostic => diagnostic.id)).toEqual([
      'custom-diagnostic-1',
      'custom-diagnostic-2',
    ]);
    expect(overflowReads).toBe(0);
  });

  it('treats inherited and accessor routing fields as absent without invoking accessors', () => {
    let accessorCalls = 0;
    const inheritedRouting = {
      provider: 'hexasync.flow.if.v1',
      next: 'inherited-target',
      true: 'inherited-true',
    };
    const step = Object.assign(Object.create(inheritedRouting) as Record<string, unknown>, {
      id: 'source',
      name: 'Source',
    });
    Object.defineProperty(step, 'onFailure', {
      configurable: true,
      get: () => {
        accessorCalls += 1;
        return 'accessor-target';
      },
    });
    const resolved = resolveWorkflow({
      id: 'root',
      name: 'Root',
      steps: [step],
    });

    const result = requireDeriveWorkflowRouting()(resolved);

    expect(result.routes).toEqual([]);
    expect(result.readerSelections).toEqual([]);
    expect(accessorCalls).toBe(0);
  });

  it('1.7-UNIT-007 stays bounded, collision-safe, readonly, and deterministic without touching caller data (AC-6)', () => {
    const rootSwitch: WorkflowStep = {
      id: 'root-step',
      name: 'Root switch',
      provider: 'hexasync.flow.switch.v1',
      cases: { first: 'root-step', second: 'root-step', missing: 'absent-root' },
    };
    const root = mutableResolvedWorkflow(['root'], [rootSwitch]);
    let tail = root;
    for (let depth = 0; depth < 256; depth += 1) {
      const identity = `deep-${String(depth)}`;
      const step: WorkflowStep = { id: 'local', name: 'Local', next: 'local' };
      const child = mutableResolvedWorkflow([...tail.path, identity], [step]);
      tail.subWorkflows.push(child as ResolvedWorkflow);
      tail = child;
    }
    tail.subWorkflows.push(root as ResolvedWorkflow);

    const collisionLeafA = mutableResolvedWorkflow(
      ['root', 'a:b', 'c'],
      [{ id: 'same', name: 'Same', next: 'missing' }],
    );
    const collisionParentA = mutableResolvedWorkflow(['root', 'a:b'], []);
    collisionParentA.subWorkflows.push(collisionLeafA as ResolvedWorkflow);
    const collisionLeafB = mutableResolvedWorkflow(
      ['root', 'a', 'b:c'],
      [{ id: 'same', name: 'Same', next: 'missing' }],
    );
    const collisionParentB = mutableResolvedWorkflow(['root', 'a'], []);
    collisionParentB.subWorkflows.push(collisionLeafB as ResolvedWorkflow);
    root.subWorkflows.push(
      collisionParentA as ResolvedWorkflow,
      collisionParentB as ResolvedWorkflow,
    );
    const before = JSON.stringify({
      rootPath: root.path,
      rootStep: rootSwitch,
      collisionPaths: [collisionLeafA.path, collisionLeafB.path],
    });
    const deriveWorkflowRouting = requireDeriveWorkflowRouting();

    const first = deriveWorkflowRouting(root as ResolvedWorkflow);
    const second = deriveWorkflowRouting(root as ResolvedWorkflow);

    expect(second.routes.map(route => route.id)).toEqual(first.routes.map(route => route.id));
    expect(second.diagnostics.map(diagnostic => diagnostic.id))
      .toEqual(first.diagnostics.map(diagnostic => diagnostic.id));
    expect(new Set(first.routes.map(route => route.id)).size).toBe(first.routes.length);
    expect(new Set(first.diagnostics.map(diagnostic => diagnostic.id)).size)
      .toBe(first.diagnostics.length);
    expect(first.routes.filter(route => route.sourceStep === rootSwitch)).toEqual([
      expect.objectContaining({ role: 'case', label: 'first', targetIdentity: 'root-step' }),
      expect.objectContaining({ role: 'case', label: 'second', targetIdentity: 'root-step' }),
      expect.objectContaining({ role: 'case', label: 'missing', targetIdentity: 'absent-root' }),
    ]);
    const collisionDiagnostics = first.diagnostics.filter(diagnostic =>
      diagnostic.code === 'ROUTE_TARGET_MISSING'
      && diagnostic.sourceStepIdentity === 'same');
    expect(collisionDiagnostics).toHaveLength(2);
    expect(collisionDiagnostics.map(diagnostic => diagnostic.workflowPath)).toEqual([
      ['root', 'a:b', 'c'],
      ['root', 'a', 'b:c'],
    ]);
    for (const diagnostic of collisionDiagnostics) {
      expect(Array.isArray(JSON.parse(diagnostic.id))).toBe(true);
    }
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.routes)).toBe(true);
    expect(Object.isFrozen(first.diagnostics)).toBe(true);
    expect(Object.isFrozen(first.readerSelections)).toBe(true);
    expect(first.routes.every(route => Object.isFrozen(route))).toBe(true);
    expect(first.diagnostics.every(diagnostic => Object.isFrozen(diagnostic))).toBe(true);
    expect(first.readerSelections.every(selection => Object.isFrozen(selection))).toBe(true);
    expect(JSON.stringify({
      rootPath: root.path,
      rootStep: rootSwitch,
      collisionPaths: [collisionLeafA.path, collisionLeafB.path],
    })).toBe(before);
    expect(Object.isFrozen(root)).toBe(false);
    expect(Object.isFrozen(root.path)).toBe(false);
    expect(Object.isFrozen(root.steps)).toBe(false);
    expect(Object.isFrozen(rootSwitch)).toBe(false);

    const frozen = resolveWorkflow({
      id: 'frozen',
      name: 'Frozen',
      routingFamily: 'hexasync-workflows',
      steps: [Object.freeze({ id: 'step', name: 'Step', next: 'step' })],
    });
    expect(Object.isFrozen(frozen)).toBe(true);
    expect(() => deriveWorkflowRouting(frozen)).not.toThrow();
    expect(Object.isFrozen(frozen.steps[0]?.source)).toBe(true);
  });
});
