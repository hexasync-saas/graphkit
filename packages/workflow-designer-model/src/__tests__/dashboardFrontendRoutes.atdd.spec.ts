import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  deriveDashboardFrontendRoutes,
  resolveWorkflowIdentities,
} from '../index.js';
import type {
  DerivedDashboardFrontendCancelRoute,
  DerivedDashboardFrontendIfRoute,
  DerivedDashboardFrontendRoute,
  ResolvedStep,
  ResolvedWorkflow,
  WorkflowDefinition as WorkflowDefinitionContract,
  WorkflowStep as WorkflowStepContract,
} from '../index.js';

type UnknownRecord = Readonly<Record<string, unknown>>;
type WorkflowStep = WorkflowStepContract & UnknownRecord;
type WorkflowDefinition<TStep extends WorkflowStepContract = WorkflowStep> = WorkflowDefinitionContract<TStep>;


const resolve = (source: WorkflowDefinition): ResolvedWorkflow => {
  const result = resolveWorkflowIdentities(source);
  if (!result.ok) throw new Error('Fixture identities must resolve');
  return result.value;
};

const deriveResolved = (
  resolvedWorkflow: ResolvedWorkflow,
): readonly DerivedDashboardFrontendRoute[] => deriveDashboardFrontendRoutes(resolvedWorkflow);

const derive = (source: WorkflowDefinition): readonly DerivedDashboardFrontendRoute[] =>
  deriveResolved(resolve(source));

const recordsOf = (value: unknown): readonly UnknownRecord[] =>
  value as readonly UnknownRecord[];

const resolvedStep = (source: WorkflowStep, identity: string): ResolvedStep => ({
  source,
  identity,
  identityField: 'id',
});

const resolvedFixture = (
  path: readonly string[],
  steps: readonly ResolvedStep[],
  subWorkflows: readonly ResolvedWorkflow[] = [],
): ResolvedWorkflow => {
  const identity = path[path.length - 1];
  if (identity === undefined) throw new Error('Resolved fixture requires a workflow identity');
  return {
    source: { id: identity, name: identity, steps: steps.map(step => step.source) },
    identity,
    identityField: 'id',
    path,
    pathKey: JSON.stringify(path),
    steps,
    subWorkflows,
  };
};

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
};

describe('Story 1.5 — derive Dashboard frontend IF, SWITCH, and cancellation routes', () => {
  it('selects metadata decisions only from exact uppercase type (AC-1)', () => {
    expect(deriveDashboardFrontendRoutes).toBeTypeOf('function');

    const routes = derive({
      id: 'selection',
      name: 'Selection',
      steps: [
        {
          id: 'selected-if', name: 'Selected IF', type: 'IF', provider: 'OTHER',
          displayType: 'OTHER', data: { then: 'WRONG_DATA' }, input: { then: 'WRONG_INPUT' },
          inputs: { then: 'WRONG_INPUTS' }, metadata: { condition: 'if-condition', then: 'IF_YES', else: 'IF_NO' },
        },
        {
          id: 'selected-switch', name: 'Selected SWITCH', type: 'SWITCH',
          metadata: { expression: 'switch-expression', cases: { selected: 'SWITCH_TARGET' } },
        },
        {
          id: 'provider-only', name: 'Provider only', provider: 'IF',
          metadata: { condition: 'wrong', then: 'WRONG_PROVIDER', else: 'WRONG_PROVIDER' },
        },
        {
          id: 'display-only', name: 'Display only', displayType: 'SWITCH',
          metadata: { expression: 'wrong', cases: { wrong: 'WRONG_DISPLAY' } },
        },
        {
          id: 'wrong-case', name: 'Wrong case', type: 'if',
          metadata: { condition: 'wrong', then: 'WRONG_CASE', else: 'WRONG_CASE' },
        },
        {
          id: 'worker-only', name: 'Worker only', type: 'IF',
          data: { if: 'wrong', then: 'WRONG_DATA', else: 'WRONG_DATA' },
          input: { if: 'wrong', then: 'WRONG_INPUT', else: 'WRONG_INPUT' },
          inputs: { if: 'wrong', then: 'WRONG_INPUTS', else: 'WRONG_INPUTS' },
        },
      ],
    });

    expect(routes.map(route => [route.sourceStepIdentity, route.role, route.targetIdentity]))
      .toEqual([
        ['selected-if', 'true', 'IF_YES'],
        ['selected-if', 'false', 'IF_NO'],
        ['selected-switch', 'case', 'SWITCH_TARGET'],
      ]);
  });

  it('emits metadata IF arms in authored order with exact inert provenance (AC-2)', () => {
    expect(deriveDashboardFrontendRoutes).toBeTypeOf('function');

    const condition = { liquid: '{{ ready }}' };
    const metadata = {
      condition,
      then: '  YES_TARGET  ',
      else: 'NO_TARGET',
      success: 'WRONG_SUCCESS',
      failed: 'WRONG_FAILED',
    };
    const sourceStep: WorkflowStep = {
      id: 'decision',
      name: 'Decision',
      type: 'IF',
      next: 'WRONG_NEXT',
      metadata,
    };

    const routes = derive({ id: 'if-workflow', name: 'IF workflow', steps: [sourceStep] });
    const ifRoutes = routes.filter(
      (route): route is DerivedDashboardFrontendIfRoute => route.routeFamily === 'frontend-if',
    );

    expect(routes).toHaveLength(2);
    expect(routes.map(route => ({
      role: route.role,
      label: route.label,
      targetIdentity: route.targetIdentity,
      sourcePath: route.sourcePath,
    }))).toEqual([
      { role: 'true', label: 'YES', targetIdentity: '  YES_TARGET  ', sourcePath: ['metadata', 'then'] },
      { role: 'false', label: 'NO', targetIdentity: 'NO_TARGET', sourcePath: ['metadata', 'else'] },
    ]);
    expect(routes.map(route => route.workflowPath)).toEqual([['if-workflow'], ['if-workflow']]);
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);
    expect(routes.every(route => Object.values(route).includes(metadata))).toBe(true);
    expect(ifRoutes.map(route => recordsOf(route.conditions)[0])).toEqual([
      expect.objectContaining({ source: metadata, expression: condition, outcome: true, label: 'YES', sourcePath: ['metadata', 'condition'] }),
      expect.objectContaining({ source: metadata, expression: condition, outcome: false, label: 'NO', sourcePath: ['metadata', 'condition'] }),
    ]);
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_NEXT');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_SUCCESS');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_FAILED');
  });

  it('emits own SWITCH cases in property order followed by default (AC-3)', () => {
    expect(deriveDashboardFrontendRoutes).toBeTypeOf('function');

    const expression = { jsonata: '$tier' };
    const inheritedCases = { inherited: 'WRONG_INHERITED' };
    const cases = Object.assign(Object.create(inheritedCases) as Record<string, unknown>, {
      'premium.tier': '  PRO  ',
      blank: '   ',
      invalid: 42,
      basic: 'FREE',
    });
    const metadata = { expression, cases, default: 'FALLBACK' };
    const sourceStep = {
      key: 'switch', name: 'Switch', type: 'SWITCH', metadata,
    } as unknown as WorkflowStep;

    const routes = derive({ key: 'switch-workflow', name: 'Switch workflow', steps: [sourceStep] });

    expect(routes.map(route => ({
      role: route.role,
      label: route.label,
      targetIdentity: route.targetIdentity,
      sourcePath: route.sourcePath,
    }))).toEqual([
      { role: 'case', label: 'premium.tier', targetIdentity: '  PRO  ', sourcePath: ['metadata', 'cases', 'premium.tier'] },
      { role: 'case', label: 'basic', targetIdentity: 'FREE', sourcePath: ['metadata', 'cases', 'basic'] },
      { role: 'default', label: 'default', targetIdentity: 'FALLBACK', sourcePath: ['metadata', 'default'] },
    ]);
    expect(routes.map(route => route.expression)).toEqual([expression, expression, expression]);
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);
    expect(routes.every(route => Object.values(route).includes(metadata))).toBe(true);
    expect(routes.slice(0, 2).every(route => Object.values(route).includes(cases))).toBe(true);
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_INHERITED');
  });

  it('emits direct cancellation before and alongside decision routes for any step (AC-4)', () => {
    expect(deriveDashboardFrontendRoutes).toBeTypeOf('function');

    const routes = derive({
      id: 'direct-cancel',
      name: 'Direct cancellation',
      steps: [
        { id: 'plain', name: 'Plain', type: 'FORM', onCancelled: 'PLAIN_CANCEL' },
        {
          id: 'if', name: 'IF', type: 'IF', onCancelled: 'IF_CANCEL',
          metadata: { condition: 'ready', then: 'IF_YES', else: 'IF_NO' },
        },
        {
          id: 'switch', name: 'SWITCH', type: 'SWITCH', onCancelled: 'SWITCH_CANCEL',
          metadata: { expression: 'tier', cases: { paid: 'PRO' }, default: 'FREE' },
        },
        { id: 'blank', name: 'Blank', onCancelled: '   ' },
        { id: 'invalid', name: 'Invalid', onCancelled: 42 } as unknown as WorkflowStep,
        { id: 'liquid', name: 'Liquid', onCancelled: '{{ outputs.cancel }}' },
        { id: 'statement', name: 'Statement', onCancelled: '{% if failed %}RECOVER{% endif %}' },
        { id: 'jsonata', name: 'JSONata', onCancelled: 'jsonata::$cancelTarget' },
      ],
    });

    expect(routes.map(route => [route.sourceStepIdentity, route.role, route.label, route.targetIdentity]))
      .toEqual([
        ['plain', 'cancel', 'Cancel', 'PLAIN_CANCEL'],
        ['if', 'cancel', 'Cancel', 'IF_CANCEL'],
        ['if', 'true', 'YES', 'IF_YES'],
        ['if', 'false', 'NO', 'IF_NO'],
        ['switch', 'cancel', 'Cancel', 'SWITCH_CANCEL'],
        ['switch', 'case', 'paid', 'PRO'],
        ['switch', 'default', 'default', 'FREE'],
        ['liquid', 'cancel', 'Cancel', undefined],
        ['statement', 'cancel', 'Cancel', undefined],
        ['jsonata', 'cancel', 'Cancel', undefined],
      ]);
    expect(routes.filter(route => route.role === 'cancel').map(route => route.sourcePath))
      .toEqual([
        ['onCancelled'],
        ['onCancelled'],
        ['onCancelled'],
        ['onCancelled'],
        ['onCancelled'],
        ['onCancelled'],
      ]);
    expect(routes.filter(
      (route): route is DerivedDashboardFrontendCancelRoute =>
        route.routeFamily === 'frontend-cancel' && 'expression' in route,
    ).map(route => route.expression)).toEqual([
      '{{ outputs.cancel }}',
      '{% if failed %}RECOVER{% endif %}',
      'jsonata::$cancelTarget',
    ]);
    const cancelFamilies: Set<string> = new Set(
      routes.filter(route => route.role === 'cancel').map(route => route.routeFamily),
    );
    const decisionFamilies: Set<string> = new Set(
      routes.filter(route => route.role !== 'cancel').map(route => route.routeFamily),
    );
    expect(cancelFamilies.size).toBe(1);
    expect(decisionFamilies.has([...cancelFamilies][0])).toBe(false);
  });

  it('flattens conditional cancellation with nullish aliases and bounds cycles (AC-4, AC-5)', () => {
    expect(deriveDashboardFrontendRoutes).toBeTypeOf('function');

    const outerExpression = { liquid: 'outer' };
    const innerExpression = { liquid: 'inner' };
    const cycleExpression = { liquid: 'cycle' };
    const inner = { if: innerExpression, then: 'SUCCESS', else: 'FAILURE' };
    const cycle: Record<string, unknown> = { if: cycleExpression, else: 'CYCLE_EXIT' };
    cycle.then = cycle;
    const onCancelled = {
      if: outerExpression,
      then: null,
      success: inner,
      else: null,
      failed: cycle,
    };
    const sourceStep = {
      id: 'conditional-cancel', name: 'Conditional cancel', onCancelled,
    } as unknown as WorkflowStep;

    const routes = derive({ id: 'cancel-workflow', name: 'Cancel workflow', steps: [sourceStep] });
    const cancelRoutes = routes.filter(
      (route): route is DerivedDashboardFrontendCancelRoute => route.routeFamily === 'frontend-cancel',
    );

    expect(routes.map(route => route.targetIdentity)).toEqual(['SUCCESS', 'FAILURE', 'CYCLE_EXIT']);
    expect(routes.map(route => route.sourcePath)).toEqual([
      ['onCancelled', 'success', 'then'],
      ['onCancelled', 'success', 'else'],
      ['onCancelled', 'failed', 'else'],
    ]);
    expect(routes.every(route => route.role === 'cancel')).toBe(true);
    expect(recordsOf(cancelRoutes[0]?.conditions)).toEqual([
      expect.objectContaining({ source: onCancelled, expression: outerExpression, outcome: true, label: 'YES', sourcePath: ['onCancelled', 'if'] }),
      expect.objectContaining({ source: inner, expression: innerExpression, outcome: true, label: 'YES', sourcePath: ['onCancelled', 'success', 'if'] }),
    ]);
    expect(recordsOf(cancelRoutes[1]?.conditions)[1]).toEqual(expect.objectContaining({
      source: inner, expression: innerExpression, outcome: false, label: 'NO', sourcePath: ['onCancelled', 'success', 'if'],
    }));
    expect(recordsOf(cancelRoutes[2]?.conditions)).toEqual([
      expect.objectContaining({ source: onCancelled, expression: outerExpression, outcome: false, label: 'NO', sourcePath: ['onCancelled', 'if'] }),
      expect.objectContaining({ source: cycle, expression: cycleExpression, outcome: false, label: 'NO', sourcePath: ['onCancelled', 'failed', 'if'] }),
    ]);
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);
    expect(cycle.then).toBe(cycle);
    for (const callerOwned of [onCancelled, inner, cycle]) {
      expect(Object.isFrozen(callerOwned)).toBe(false);
      expect(Object.isExtensible(callerOwned)).toBe(true);
    }

    const canonical = {
      if: 'canonical',
      then: 'CANONICAL_TRUE',
      success: 'WRONG_ALIAS_TRUE',
      else: 'CANONICAL_FALSE',
      failed: 'WRONG_ALIAS_FALSE',
    };
    const canonicalRoutes = derive({
      id: 'canonical-cancel',
      name: 'Canonical cancel',
      steps: [{ id: 'source', name: 'Source', onCancelled: canonical }],
    });
    expect(canonicalRoutes.map(route => [route.targetIdentity, route.sourcePath])).toEqual([
      ['CANONICAL_TRUE', ['onCancelled', 'then']],
      ['CANONICAL_FALSE', ['onCancelled', 'else']],
    ]);
  });

  it('stays deterministic, collision-safe, readonly, source-preserving, and iterative (AC-5)', () => {
    expect(deriveDashboardFrontendRoutes).toBeTypeOf('function');

    const mutableMetadata = { condition: 'root-condition', then: 'SAME', else: 'SAME' };
    const mutableStep: WorkflowStep = {
      id: 'shared', name: 'Root shared', type: 'IF', onCancelled: 'SAME', metadata: mutableMetadata,
    };
    const mutableSteps: WorkflowStep[] = [mutableStep];
    const frozenCases = deepFreeze({ nested: 'NESTED_TARGET' } as const);
    const frozenMetadata = deepFreeze({ expression: 'nested-expression', cases: frozenCases } as const);
    const frozenStep = deepFreeze({
      id: 'shared', name: 'Nested shared', type: 'SWITCH', metadata: frozenMetadata,
    } as const satisfies WorkflowStep);
    const mutableSource: WorkflowDefinition = {
      id: 'root', name: 'Root', steps: mutableSteps,
      subWorkflows: [{ id: 'child', name: 'Child', steps: [frozenStep] }],
    };
    const before = JSON.stringify(mutableSource);

    const first = derive(mutableSource);
    const second = derive(mutableSource);

    expect(first.map(route => [route.workflowPath, route.sourceStepIdentity, route.targetIdentity]))
      .toEqual([
        [['root'], 'shared', 'SAME'],
        [['root'], 'shared', 'SAME'],
        [['root'], 'shared', 'SAME'],
        [['root', 'child'], 'shared', 'NESTED_TARGET'],
      ]);
    expect(second.map(route => route.id)).toEqual(first.map(route => route.id));
    expect(new Set(first.map(route => route.id)).size).toBe(first.length);
    expect(first.filter(route => route.sourceStepIdentity === 'shared').map(route => route.sourceStep))
      .toEqual([mutableStep, mutableStep, mutableStep, frozenStep]);
    expect(Object.isFrozen(first)).toBe(true);
    for (const route of first) {
      expect(Object.isFrozen(route)).toBe(true);
      expect(Object.isFrozen(route.workflowPath)).toBe(true);
      expect(Object.isFrozen(route.sourcePath)).toBe(true);
      if ('conditions' in route) expect(Object.isFrozen(route.conditions)).toBe(true);
      for (const condition of recordsOf('conditions' in route ? route.conditions : [])) {
        expect(Object.isFrozen(condition)).toBe(true);
        expect(Object.isFrozen(condition.sourcePath)).toBe(true);
      }
    }
    expect(JSON.stringify(mutableSource)).toBe(before);
    for (const callerOwned of [mutableSource, mutableSteps, mutableStep, mutableMetadata]) {
      expect(Object.isFrozen(callerOwned)).toBe(false);
      expect(Object.isExtensible(callerOwned)).toBe(true);
    }
    expect(Object.isFrozen(frozenStep)).toBe(true);
    expect(Object.isFrozen(frozenMetadata)).toBe(true);
    expect(Object.isFrozen(frozenCases)).toBe(true);

    const routeFrom = (
      path: readonly string[],
      stepIdentity: string,
      targetIdentity: string,
    ): UnknownRecord => {
      const step: WorkflowStep = {
        id: stepIdentity, name: stepIdentity, type: 'IF',
        metadata: { condition: 'condition', then: targetIdentity, else: null },
      };
      const route = deriveResolved(resolvedFixture(path, [resolvedStep(step, stepIdentity)]))[0];
      return route as unknown as UnknownRecord;
    };
    const collisionVectors = [
      routeFrom(['a|b', 'c'], 'source', 'TARGET'),
      routeFrom(['a', 'b|c'], 'source', 'TARGET'),
      routeFrom(['root'], 'a|b', 'c'),
      routeFrom(['root'], 'a', 'b|c'),
    ];
    expect(new Set(collisionVectors.map(route => route.id)).size).toBe(collisionVectors.length);

    const routedStep = (identity: string): ResolvedStep => resolvedStep({
      id: identity,
      name: identity,
      onCancelled: `${identity}-target`,
    }, identity);
    const ordered = resolvedFixture(['ordered-root'], [routedStep('root-a'), routedStep('root-b')], [
      resolvedFixture(['ordered-root', 'child-a'], [routedStep('child-a')], [
        resolvedFixture(['ordered-root', 'child-a', 'grandchild'], [routedStep('grandchild')]),
      ]),
      resolvedFixture(['ordered-root', 'child-b'], [routedStep('child-b')]),
    ]);
    expect(deriveResolved(ordered).map(route => [route.workflowPath.join('/'), route.sourceStepIdentity]))
      .toEqual([
        ['ordered-root', 'root-a'],
        ['ordered-root', 'root-b'],
        ['ordered-root/child-a', 'child-a'],
        ['ordered-root/child-a/grandchild', 'grandchild'],
        ['ordered-root/child-b', 'child-b'],
      ]);

    const conditionalDepth = 3_000;
    let cancellation: unknown = 'DEEP_CANCEL';
    for (let index = conditionalDepth - 1; index >= 0; index -= 1) {
      cancellation = { if: index, then: cancellation, else: null };
    }
    const conditionalRoutes = derive({
      id: 'deep-cancel',
      name: 'Deep cancel',
      steps: [{ id: 'source', name: 'Source', onCancelled: cancellation }],
    });
    const conditionalRoute = conditionalRoutes[0];
    expect(conditionalRoute?.targetIdentity).toBe('DEEP_CANCEL');
    expect(conditionalRoute?.sourcePath).toHaveLength(conditionalDepth + 1);
    expect(
      conditionalRoute !== undefined && 'conditions' in conditionalRoute
        ? conditionalRoute.conditions
        : [],
    ).toHaveLength(conditionalDepth);

    const leafStep: WorkflowStep = {
      id: 'leaf-step', name: 'Leaf', onCancelled: 'LEAF_TARGET',
    };
    let deep = resolvedFixture(['leaf'], [resolvedStep(leafStep, 'leaf-step')]);
    const workflowDepth = 10_000;
    for (let index = workflowDepth - 1; index >= 0; index -= 1) {
      deep = resolvedFixture([`level-${String(index)}`], [], [deep]);
    }
    const deepRoutes = deriveResolved(deep);
    expect(deepRoutes).toHaveLength(1);
    expect(deepRoutes[0]?.targetIdentity).toBe('LEAF_TARGET');

    const cyclicStep = resolvedStep({
      id: 'cycle-step',
      name: 'Cycle step',
      onCancelled: 'CYCLE_TARGET',
    }, 'cycle-step');
    const cyclic = resolvedFixture(['cycle-workflow'], [cyclicStep]);
    (cyclic as unknown as { subWorkflows: ResolvedWorkflow[] }).subWorkflows = [cyclic];
    expect(deriveResolved(cyclic).map(route => route.targetIdentity)).toEqual(['CYCLE_TARGET']);

    interface HostStep extends WorkflowStepContract {
      readonly name: string;
      readonly hostOnly: { readonly enabled: boolean };
      readonly onCancelled: string;
    }
    const hostSource: WorkflowDefinition<HostStep> = {
      id: 'host-workflow',
      name: 'Host workflow',
      steps: [{
        id: 'host-step',
        name: 'Host step',
        hostOnly: { enabled: true },
        onCancelled: 'HOST_TARGET',
      }],
    };
    const resolvedHost = resolveWorkflowIdentities(hostSource);
    if (!resolvedHost.ok) throw new Error('Host fixture identities must resolve');
    const hostRoutes = deriveDashboardFrontendRoutes(resolvedHost.value);
    expectTypeOf(hostRoutes[0]!.sourceStep.hostOnly)
      .toEqualTypeOf<{ readonly enabled: boolean }>();
  });
});
