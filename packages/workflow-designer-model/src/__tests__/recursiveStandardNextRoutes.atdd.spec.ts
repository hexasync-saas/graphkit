import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  deriveStandardNextRoutes,
  resolveWorkflowIdentities,
  type DerivedStandardNextRoute,
  type ResolvedStep,
  type ResolvedWorkflow,
  type WorkflowDefinition as WorkflowDefinitionContract,
  type WorkflowStep as WorkflowStepContract,
} from '../index.js';
type WorkflowStep = WorkflowStepContract & Readonly<Record<string, unknown>>;
type WorkflowDefinition<TStep extends WorkflowStepContract = WorkflowStep> = WorkflowDefinitionContract<TStep>;


const resolve = <TStep extends WorkflowStepContract>(
  workflow: WorkflowDefinition<TStep>,
): ResolvedWorkflow<TStep> => {
  const result = resolveWorkflowIdentities(workflow);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('The route fixture must have valid identities');
  return result.value;
};

const derive = <TStep extends WorkflowStepContract>(
  workflow: WorkflowDefinition<TStep>,
): readonly DerivedStandardNextRoute<TStep>[] => deriveStandardNextRoutes(resolve(workflow));

const requireRoute = <TStep extends WorkflowStepContract>(
  routes: readonly DerivedStandardNextRoute<TStep>[],
  index: number,
): DerivedStandardNextRoute<TStep> => {
  const route = routes[index];
  expect(route, 'route at index ' + String(index)).toBeDefined();
  if (route === undefined) throw new Error('Missing route at index ' + String(index));
  return route;
};

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
};

const resolvedStep = <TStep extends WorkflowStepContract>(
  source: TStep,
  identity: string,
): ResolvedStep<TStep> => ({ source, identity, identityField: 'id' });

const resolvedFixture = <TStep extends WorkflowStepContract>(
  path: readonly string[],
  steps: readonly ResolvedStep<TStep>[],
  subWorkflows: readonly ResolvedWorkflow<TStep>[] = [],
): ResolvedWorkflow<TStep> => {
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

const expectDerivedOwnershipFrozen = <TStep extends WorkflowStepContract>(
  routes: readonly DerivedStandardNextRoute<TStep>[],
): void => {
  expect(Object.isFrozen(routes)).toBe(true);
  for (const route of routes) {
    expect(Object.isFrozen(route)).toBe(true);
    expect(Object.isFrozen(route.sourcePath)).toBe(true);
    expect(Object.isFrozen(route.conditions)).toBe(true);
    for (const condition of route.conditions) {
      expect(Object.isFrozen(condition)).toBe(true);
      expect(Object.isFrozen(condition.sourcePath)).toBe(true);
    }
  }
};

describe('Story 1.3 — derive standard and nested next routes', () => {
  it('derives scoped static routes recursively and treats absent, blank, or null next as terminal (AC-1)', () => {
    const rootSource = { id: 'shared-source', name: 'Root source', next: 'shared-target' } as const;
    const rootTarget = { id: 'shared-target', name: 'Root target' } as const;
    const childSource = { id: 'shared-source', name: 'Child source', next: 'shared-target' } as const;
    const childTarget = { id: 'shared-target', name: 'Child target' } as const;
    const source: WorkflowDefinition = {
      id: 'root',
      name: 'Root workflow',
      steps: [
        rootSource,
        { id: 'absent-next', name: 'Absent next' },
        { id: 'blank-next', name: 'Blank next', next: '   ' },
        { id: 'null-next', name: 'Null next', next: null },
        rootTarget,
      ],
      subWorkflows: [{
        key: 'child',
        name: 'Child workflow',
        steps: [childSource, childTarget],
      }],
    };
    const before = JSON.stringify(source);

    const first = derive(source);
    const second = derive(source);

    expect(first).toHaveLength(2);
    const rootRoute = requireRoute(first, 0);
    const childRoute = requireRoute(first, 1);
    expect(rootRoute).toMatchObject({
      workflowPath: ['root'],
      sourceStep: rootSource,
      sourceStepIdentity: 'shared-source',
      routeFamily: 'next',
      role: 'next',
      sourcePath: ['next'],
      targetIdentity: 'shared-target',
    });
    expect(childRoute).toMatchObject({
      workflowPath: ['root', 'child'],
      sourceStep: childSource,
      sourceStepIdentity: 'shared-source',
      routeFamily: 'next',
      role: 'next',
      sourcePath: ['next'],
      targetIdentity: 'shared-target',
    });
    expect(rootRoute.conditions ?? []).toEqual([]);
    expect(childRoute.conditions ?? []).toEqual([]);
    expect(rootRoute.sourceStep).toBe(rootSource);
    expect(childRoute.sourceStep).toBe(childSource);
    expect(rootRoute.id).toEqual(expect.any(String));
    expect(rootRoute.id).not.toBe('');
    expect(childRoute.id).not.toBe(rootRoute.id);
    expect(second.map(route => route.id)).toEqual(first.map(route => route.id));
    expect(JSON.stringify(source)).toBe(before);
  });

  it('flattens every nested conditional leaf in authored order with exact condition references (AC-2)', () => {
    const inner = {
      if: '{{ inner_condition }}',
      then: 'TARGET_B',
      else: 'TARGET_C',
    } as const;
    const outer = {
      if: '{{ outer_condition }}',
      then: 'TARGET_A',
      else: inner,
    } as const;
    const sourceStep = { id: 'decision', name: 'Decision', next: outer } as const;
    const source = {
      id: 'nested-routes',
      name: 'Nested routes',
      steps: [
        sourceStep,
        { id: 'TARGET_A', name: 'Target A' },
        { id: 'TARGET_B', name: 'Target B' },
        { id: 'TARGET_C', name: 'Target C' },
      ],
    } as const satisfies WorkflowDefinition;

    const routes = derive(source);

    expect(routes.map(route => route.targetIdentity)).toEqual(['TARGET_A', 'TARGET_B', 'TARGET_C']);
    expect(routes.map(route => route.sourcePath)).toEqual([
      ['next', 'then'],
      ['next', 'else', 'then'],
      ['next', 'else', 'else'],
    ]);
    expect(routes.map(route => [route.role, route.label])).toEqual([
      ['true', 'YES'],
      ['true', 'YES'],
      ['false', 'NO'],
    ]);

    const first = requireRoute(routes, 0);
    const second = requireRoute(routes, 1);
    const third = requireRoute(routes, 2);
    expect(first.conditions).toEqual([
      expect.objectContaining({
        expression: '{{ outer_condition }}',
        outcome: true,
        label: 'YES',
        sourcePath: ['next', 'if'],
      }),
    ]);
    expect(second.conditions).toEqual([
      expect.objectContaining({
        expression: '{{ outer_condition }}',
        outcome: false,
        label: 'NO',
        sourcePath: ['next', 'if'],
      }),
      expect.objectContaining({
        expression: '{{ inner_condition }}',
        outcome: true,
        label: 'YES',
        sourcePath: ['next', 'else', 'if'],
      }),
    ]);
    expect(third.conditions).toEqual([
      expect.objectContaining({
        expression: '{{ outer_condition }}',
        outcome: false,
        label: 'NO',
        sourcePath: ['next', 'if'],
      }),
      expect.objectContaining({
        expression: '{{ inner_condition }}',
        outcome: false,
        label: 'NO',
        sourcePath: ['next', 'else', 'if'],
      }),
    ]);
    expect(first.conditions[0]?.source).toBe(outer);
    expect(second.conditions[0]?.source).toBe(outer);
    expect(second.conditions[1]?.source).toBe(inner);
    expect(third.conditions[0]?.source).toBe(outer);
    expect(third.conditions[1]?.source).toBe(inner);
    expect(new Set(routes.map(route => route.id)).size).toBe(3);
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);
  });

  it('uses nullish canonical-arm fallback to nested aliases but never aliases explicit metadata (AC-3)', () => {
    const canonical = {
      if: 'canonical_condition',
      then: 'TARGET_A',
      success: 'WRONG_SUCCESS',
      else: 'TARGET_B',
      failed: 'WRONG_FAILED',
    } as const;
    const aliasInner = {
      if: 'alias_inner_condition',
      then: null,
      success: 'TARGET_C',
      else: null,
      failed: 'TARGET_D',
    } as const;
    const aliasOuter = {
      if: 'alias_outer_condition',
      then: null,
      success: aliasInner,
      else: null,
      failed: 'TARGET_E',
    } as const;
    const source = {
      id: 'alias-precedence',
      name: 'Alias precedence',
      steps: [
        { id: 'canonical', name: 'Canonical branches', next: canonical },
        { id: 'aliases', name: 'Alias branches', next: aliasOuter },
        {
          id: 'metadata-is-not-next',
          name: 'Explicit metadata aliases stay out of this reader',
          type: 'IF',
          metadata: { if: 'ignored', success: 'WRONG_METADATA', failed: 'WRONG_METADATA' },
        },
      ],
    } as const satisfies WorkflowDefinition;

    const routes = derive(source);

    expect(routes.map(route => route.targetIdentity)).toEqual([
      'TARGET_A',
      'TARGET_B',
      'TARGET_C',
      'TARGET_D',
      'TARGET_E',
    ]);
    expect(routes.map(route => route.sourcePath)).toEqual([
      ['next', 'then'],
      ['next', 'else'],
      ['next', 'success', 'success'],
      ['next', 'success', 'failed'],
      ['next', 'failed'],
    ]);
    expect(routes.some(route => route.targetIdentity === 'WRONG_SUCCESS')).toBe(false);
    expect(routes.some(route => route.targetIdentity === 'WRONG_FAILED')).toBe(false);
    expect(routes.some(route => route.targetIdentity === 'WRONG_METADATA')).toBe(false);

    const aliasTrue = requireRoute(routes, 2);
    const aliasFalse = requireRoute(routes, 3);
    const outerFalse = requireRoute(routes, 4);
    expect(aliasTrue.conditions.map(condition => condition.source)).toEqual([aliasOuter, aliasInner]);
    expect(aliasFalse.conditions.map(condition => condition.source)).toEqual([aliasOuter, aliasInner]);
    expect(outerFalse.conditions.map(condition => condition.source)).toEqual([aliasOuter]);
  });

  it('retains a template next as inert expression data without claiming a target (AC-4)', () => {
    const authored = '  {% if ready %}TARGET_A{% else %}TARGET_B{% endif %}  ';
    const sourceStep = { key: 'templated-next', name: 'Templated next', next: authored } as const;
    const source = {
      key: 'template-workflow',
      name: 'Template workflow',
      steps: [sourceStep],
    } as const satisfies WorkflowDefinition;
    const before = JSON.stringify(source);

    const routes = derive(source);

    expect(routes).toHaveLength(1);
    const route = requireRoute(routes, 0);
    expect(route).toMatchObject({
      workflowPath: ['template-workflow'],
      sourceStep,
      sourceStepIdentity: 'templated-next',
      routeFamily: 'next',
      role: 'next',
      sourcePath: ['next'],
      expression: authored,
    });
    expect(route.sourceStep).toBe(sourceStep);
    expect(route).not.toHaveProperty('targetIdentity');
    expect(route.conditions ?? []).toEqual([]);
    expect(routes).not.toHaveProperty('nodes');
    expect(routes).not.toHaveProperty('edges');
    expect(JSON.stringify(source)).toBe(before);
  });

  it('is deterministic for mutable and frozen inputs while preserving exact caller ownership (AC-1–AC-4)', () => {
    const mutableBranch = { if: 'mutable_condition', then: 'A', else: 'B' };
    const mutableData = { retained: true };
    const mutableStep: WorkflowStep = {
      id: 'mutable-step',
      name: 'Mutable step',
      next: mutableBranch,
      data: mutableData,
    };
    const mutableSteps: WorkflowStep[] = [mutableStep];
    const mutableSource: WorkflowDefinition = {
      id: 'mutable-workflow',
      name: 'Mutable workflow',
      steps: mutableSteps,
    };
    const mutableBefore = JSON.stringify(mutableSource);

    const mutableFirst = derive(mutableSource);
    const mutableSecond = derive(mutableSource);

    expectDerivedOwnershipFrozen(mutableFirst);
    expectDerivedOwnershipFrozen(mutableSecond);
    expect(mutableSecond.map(route => route.id)).toEqual(mutableFirst.map(route => route.id));
    expect(mutableFirst.every(route => route.sourceStep === mutableStep)).toBe(true);
    expect(mutableFirst.flatMap(route => route.conditions).every(
      condition => condition.source === mutableBranch,
    )).toBe(true);
    expect(JSON.stringify(mutableSource)).toBe(mutableBefore);
    for (const callerOwned of [mutableSource, mutableSteps, mutableStep, mutableBranch, mutableData]) {
      expect(Object.isFrozen(callerOwned)).toBe(false);
      expect(Object.isExtensible(callerOwned)).toBe(true);
    }

    const frozenBranch = deepFreeze({ if: 'frozen_condition', then: 'C', else: 'D' } as const);
    const frozenStep = deepFreeze({ id: 'frozen-step', name: 'Frozen step', next: frozenBranch } as const);
    const frozenSource = deepFreeze({
      id: 'frozen-workflow',
      name: 'Frozen workflow',
      steps: [frozenStep],
    } as const satisfies WorkflowDefinition);
    const frozenBefore = JSON.stringify(frozenSource);

    const frozenFirst = derive(frozenSource);
    const frozenSecond = derive(frozenSource);

    expectDerivedOwnershipFrozen(frozenFirst);
    expectDerivedOwnershipFrozen(frozenSecond);
    expect(frozenSecond.map(route => route.id)).toEqual(frozenFirst.map(route => route.id));
    expect(frozenFirst.every(route => route.sourceStep === frozenStep)).toBe(true);
    expect(frozenFirst.flatMap(route => route.conditions).every(
      condition => condition.source === frozenBranch,
    )).toBe(true);
    expect(JSON.stringify(frozenSource)).toBe(frozenBefore);
    expect(Object.isFrozen(frozenSource)).toBe(true);
    expect(Object.isFrozen(frozenStep)).toBe(true);
    expect(Object.isFrozen(frozenBranch)).toBe(true);
  });

  it('retains the exported generic step type and discriminates role and leaf variants', () => {
    interface HostStep extends WorkflowStepContract {
      readonly name: string;
      readonly hostField: { readonly code: string };
    }

    const hostField = { code: 'host-specific' };
    const hostStep: HostStep = {
      id: 'host-step',
      name: 'Host step',
      next: 'TARGET',
      hostField,
    };
    const source: WorkflowDefinition<HostStep> = {
      id: 'typed-workflow',
      name: 'Typed workflow',
      steps: [hostStep],
    };

    const routes: readonly DerivedStandardNextRoute<HostStep>[] = derive(source);
    const route = requireRoute(routes, 0);

    expectTypeOf(route.sourceStep).toEqualTypeOf<HostStep>();
    expect(route.sourceStep.hostField).toBe(hostField);
    if (route.role === 'next') {
      expectTypeOf(route.label).toEqualTypeOf<undefined>();
      expect(route).not.toHaveProperty('label');
    }
    if (route.targetIdentity !== undefined) {
      expectTypeOf(route.targetIdentity).toEqualTypeOf<string>();
      expect(route).not.toHaveProperty('expression');
    }
  });

  it('encodes every route identity tuple component without delimiter collisions', () => {
    const routeFrom = (
      path: readonly string[],
      stepIdentity: string,
      next: unknown,
    ): DerivedStandardNextRoute => {
      const step = { id: stepIdentity, name: stepIdentity, next };
      return requireRoute(deriveStandardNextRoutes(
        resolvedFixture(path, [resolvedStep(step, stepIdentity)]),
      ), 0);
    };

    const base = routeFrom(['root'], 'source', 'TARGET');
    const repeated = routeFrom(['root'], 'source', 'TARGET');
    const variants = [
      base,
      routeFrom(['other-root'], 'source', 'TARGET'),
      routeFrom(['root'], 'other-source', 'TARGET'),
      routeFrom(['root'], 'source', { if: 'condition', then: 'TARGET' }),
      routeFrom(['root'], 'source', 'OTHER_TARGET'),
      routeFrom(['root'], 'source', '{% if ready %}A{% endif %}'),
      routeFrom(['root'], 'source', '{% if ready %}B{% endif %}'),
      routeFrom(['a|b', 'c'], 'source', 'TARGET'),
      routeFrom(['a', 'b|c'], 'source', 'TARGET'),
      routeFrom(['root'], 'a|b', 'c'),
      routeFrom(['root'], 'a', 'b|c'),
    ];

    expect(repeated.id).toBe(base.id);
    expect(new Set(variants.map(route => route.id)).size).toBe(variants.length);
  });

  it('derives workflows in depth-first root-first source order', () => {
    const routedStep = (id: string): WorkflowStep => ({ id, name: id, next: `${id}-target` });
    const source: WorkflowDefinition = {
      id: 'root',
      name: 'Root',
      steps: [routedStep('root-a'), routedStep('root-b')],
      subWorkflows: [
        {
          id: 'child-a',
          name: 'Child A',
          steps: [routedStep('child-a-step')],
          subWorkflows: [{
            id: 'grandchild-a',
            name: 'Grandchild A',
            steps: [routedStep('grandchild-step')],
          }],
        },
        {
          id: 'child-b',
          name: 'Child B',
          steps: [routedStep('child-b-a'), routedStep('child-b-b')],
        },
      ],
    };

    expect(derive(source).map(route => [route.workflowPath.join('/'), route.sourceStepIdentity]))
      .toEqual([
        ['root', 'root-a'],
        ['root', 'root-b'],
        ['root/child-a', 'child-a-step'],
        ['root/child-a/grandchild-a', 'grandchild-step'],
        ['root/child-b', 'child-b-a'],
        ['root/child-b', 'child-b-b'],
      ]);
  });

  it('handles deep conditional and resolved-workflow trees iteratively', () => {
    const conditionalDepth = 3_000;
    let next: unknown = 'DEEP_TARGET';
    for (let index = conditionalDepth - 1; index >= 0; index -= 1) {
      next = { if: index, then: next, else: null };
    }
    const conditionalRoutes = derive({
      id: 'deep-condition',
      name: 'Deep condition',
      steps: [{ id: 'source', name: 'Source', next }],
    });
    const conditionalRoute = requireRoute(conditionalRoutes, 0);

    expect(conditionalRoute.targetIdentity).toBe('DEEP_TARGET');
    expect(conditionalRoute.conditions).toHaveLength(conditionalDepth);
    expect(conditionalRoute.sourcePath).toHaveLength(conditionalDepth + 1);

    const workflowDepth = 20_000;
    const leafStep = { id: 'leaf-step', name: 'Leaf step', next: 'LEAF_TARGET' };
    let resolved = resolvedFixture(
      ['workflow-leaf'],
      [resolvedStep(leafStep, 'leaf-step')],
    );
    for (let index = workflowDepth - 1; index >= 0; index -= 1) {
      resolved = resolvedFixture([`workflow-${String(index)}`], [], [resolved]);
    }

    const first = deriveStandardNextRoutes(resolved);
    const second = deriveStandardNextRoutes(resolved);
    expect(first).toHaveLength(1);
    expect(second.map(route => route.id)).toEqual(first.map(route => route.id));
  });

  /**
   * REGRESSION — the cycle guard all three sibling readers have, and this one shipped without.
   *
   * `hexasyncWorkflowsRoutes`, `dashboardFrontendRoutes` and `legacyWorkerControlRoutes` each carry an
   * `entered` WeakSet and each has a spec pinning a cyclic `subWorkflows` graph. `deriveStandardNextRoutes`
   * had neither, so a `subWorkflows` edge reaching an ancestor grew its `pending` stack without bound —
   * a hang, then an OOM, on host-supplied input. The deep-tree test above exercises only a LINEAR chain,
   * which is why the missing adoption was invisible. This is the sibling assertion, transplanted.
   */
  it('terminates on a cyclic resolved sub-workflow graph', () => {
    const cyclicStep = resolvedStep(
      { id: 'cycle-step', name: 'Cycle step', next: 'CYCLE_TARGET' },
      'cycle-step',
    );
    const cyclic = resolvedFixture(['cycle-workflow'], [cyclicStep]);
    (cyclic as unknown as { subWorkflows: ResolvedWorkflow[] }).subWorkflows = [cyclic];

    expect(deriveStandardNextRoutes(cyclic).map(route => route.targetIdentity))
      .toEqual(['CYCLE_TARGET']);

    // A two-workflow cycle, which a naive "skip self" guard would still walk forever.
    const left = resolvedFixture(['left'], [resolvedStep(
      { id: 'left-step', name: 'Left step', next: 'LEFT_TARGET' },
      'left-step',
    )]);
    const right = resolvedFixture(['right'], [resolvedStep(
      { id: 'right-step', name: 'Right step', next: 'RIGHT_TARGET' },
      'right-step',
    )]);
    (left as unknown as { subWorkflows: ResolvedWorkflow[] }).subWorkflows = [right];
    (right as unknown as { subWorkflows: ResolvedWorkflow[] }).subWorkflows = [left];

    expect([...deriveStandardNextRoutes(left).map(route => route.targetIdentity)].sort())
      .toEqual(['LEFT_TARGET', 'RIGHT_TARGET']);
  });

  it('emits missing, self, and cyclic target identities without target lookup', () => {
    const source = {
      id: 'unresolved-targets',
      name: 'Unresolved targets',
      steps: [
        { id: 'missing', name: 'Missing', next: 'DOES_NOT_EXIST' },
        { id: 'self', name: 'Self', next: 'self' },
        { id: 'cycle-a', name: 'Cycle A', next: 'cycle-b' },
        { id: 'cycle-b', name: 'Cycle B', next: 'cycle-a' },
      ],
    } as const satisfies WorkflowDefinition;

    expect(derive(source).map(route => route.targetIdentity)).toEqual([
      'DOES_NOT_EXIST',
      'self',
      'cycle-b',
      'cycle-a',
    ]);
  });

  it('falls back for absent canonical arms but not blank canonical strings', () => {
    const source = {
      id: 'alias-boundaries',
      name: 'Alias boundaries',
      steps: [
        {
          id: 'absent',
          name: 'Absent canonical arms',
          next: { if: 'absent', success: 'A', failed: 'B' },
        },
        {
          id: 'blank',
          name: 'Blank canonical true arm',
          next: { if: 'blank', then: '   ', success: 'WRONG', else: 'C' },
        },
      ],
    } as const satisfies WorkflowDefinition;

    const routes = derive(source);
    expect(routes.map(route => route.targetIdentity)).toEqual(['A', 'B', 'C']);
    expect(routes.map(route => route.sourcePath)).toEqual([
      ['next', 'success'],
      ['next', 'failed'],
      ['next', 'else'],
    ]);
  });

  it('keeps both template tag forms inert, including a conditional template leaf', () => {
    const liquid = '  {% if ready %}A{% else %}B{% endif %}  ';
    const output = '  {{ selected_target }}  ';
    const nested = '{% assign target = "C" %}{{ target }}';
    const branch = { if: 'condition', then: nested, else: null } as const;
    const source = {
      id: 'template-forms',
      name: 'Template forms',
      steps: [
        { id: 'liquid', name: 'Liquid', next: liquid },
        { id: 'output', name: 'Output', next: output },
        { id: 'nested', name: 'Nested', next: branch },
      ],
    } as const satisfies WorkflowDefinition;

    const routes = derive(source);
    expect(routes.map(route => route.expression)).toEqual([liquid, output, nested]);
    expect(routes.every(route => route.targetIdentity === undefined)).toBe(true);
    const nestedRoute = requireRoute(routes, 2);
    expect(nestedRoute.sourcePath).toEqual(['next', 'then']);
    expect(nestedRoute.conditions).toEqual([
      expect.objectContaining({
        source: branch,
        expression: 'condition',
        outcome: true,
        label: 'YES',
        sourcePath: ['next', 'if'],
      }),
    ]);
  });

  it('reads each authored condition expression once for both outcomes', () => {
    let reads = 0;
    const branch: Record<string, unknown> = { then: 'A', else: 'B' };
    Object.defineProperty(branch, 'if', {
      enumerable: true,
      get: () => {
        reads += 1;
        return `condition-${String(reads)}`;
      },
    });
    const source: WorkflowDefinition = {
      id: 'single-read',
      name: 'Single read',
      steps: [{ id: 'source', name: 'Source', next: branch }],
    };

    const routes = derive(source);
    expect(reads).toBe(1);
    expect(routes.map(route => route.conditions[0]?.expression)).toEqual([
      'condition-1',
      'condition-1',
    ]);
  });

  it('bounds a recursive conditional object while retaining its reachable sibling', () => {
    const branch: Record<string, unknown> = { if: 'cycle', else: 'EXIT' };
    branch.then = branch;
    const source: WorkflowDefinition = {
      id: 'cyclic-condition',
      name: 'Cyclic condition',
      steps: [{ id: 'source', name: 'Source', next: branch }],
    };

    const first = derive(source);
    const second = derive(source);
    expect(first).toHaveLength(1);
    expect(first[0]?.targetIdentity).toBe('EXIT');
    expect(first[0]?.sourcePath).toEqual(['next', 'else']);
    expect(second.map(route => route.id)).toEqual(first.map(route => route.id));
  });
});
