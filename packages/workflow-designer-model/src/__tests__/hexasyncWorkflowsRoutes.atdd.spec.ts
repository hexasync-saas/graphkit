import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  deriveHexasyncWorkflowsRoutes,
  resolveWorkflowIdentities,
} from '../index.js';
import type {
  DerivedHexasyncWorkflowsRoute,
  ResolvedStep,
  ResolvedWorkflow,
  WorkflowDefinition,
  WorkflowStep as WorkflowStepContract,
} from '../index.js';
type WorkflowStep = WorkflowStepContract & Readonly<Record<string, unknown>>;


interface RoutingFixtureValues {
  readonly provider?: string;
  readonly next?: unknown;
  readonly onFailure?: string;
  readonly trueRoute?: string;
  readonly falseRoute?: string;
  readonly cases?: Readonly<Record<string, string>>;
}

class RoutingStepFixture {
  readonly provider: string | undefined;
  readonly next: unknown;
  readonly onFailure: string | undefined;
  readonly true: string | undefined;
  readonly false: string | undefined;
  readonly cases: Readonly<Record<string, string>> | undefined;

  constructor(
    readonly id: string,
    readonly name: string,
    values: RoutingFixtureValues,
  ) {
    this.provider = values.provider;
    this.next = values.next;
    this.onFailure = values.onFailure;
    this.true = values.trueRoute;
    this.false = values.falseRoute;
    this.cases = values.cases;
  }
}

const deriveResolved = <TStep extends WorkflowStepContract>(
  resolvedWorkflow: ResolvedWorkflow<TStep>,
): readonly DerivedHexasyncWorkflowsRoute<TStep>[] =>
  deriveHexasyncWorkflowsRoutes(resolvedWorkflow);

const resolve = <TStep extends WorkflowStepContract>(
  source: WorkflowDefinition<TStep>,
): ResolvedWorkflow<TStep> => {
  const result = resolveWorkflowIdentities(source);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('Fixture identities must resolve');
  return result.value;
};

const derive = <TStep extends WorkflowStepContract>(
  source: WorkflowDefinition<TStep>,
): readonly DerivedHexasyncWorkflowsRoute<TStep>[] => deriveResolved(resolve(source));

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
  if (identity === undefined) throw new Error('Resolved fixture requires an identity');
  return {
    source: {
      id: identity,
      name: identity,
      steps: steps.map(step => step.source),
    },
    identity,
    identityField: 'id',
    path,
    pathKey: JSON.stringify(path),
    steps,
    subWorkflows,
  };
};

describe('Story 1.6 — derive hexasync.workflows routing', () => {
  it('1.6-UNIT-001 selects only exact vNext IF and SWITCH providers (AC-1)', () => {
    const accessorIf = new RoutingStepFixture('accessor-if', 'Accessor IF', {
      provider: 'hexasync.flow.if.v1', trueRoute: 'ACCESSOR_TRUE', falseRoute: 'ACCESSOR_FALSE',
    });
    const accessorSwitch = new RoutingStepFixture('accessor-switch', 'Accessor SWITCH', {
      provider: 'hexasync.flow.switch.v1', cases: { accessor: 'ACCESSOR_SWITCH' },
    });
    const routes = derive({
      id: 'selection',
      name: 'Selection',
      steps: [
        {
          id: 'exact-if', name: 'Exact IF', provider: 'hexasync.flow.if.v1',
          type: 'OTHER', displayType: 'OTHER', true: 'IF_TRUE', false: 'IF_FALSE',
          data: { true: 'WRONG_DATA' }, input: { true: 'WRONG_INPUT' },
          metadata: { true: 'WRONG_METADATA' },
        },
        {
          id: 'exact-switch', name: 'Exact SWITCH', provider: 'hexasync.flow.switch.v1',
          cases: { selected: 'SWITCH_TARGET' },
        },
        {
          id: 'type-only', name: 'Type only', type: 'hexasync.flow.if.v1',
          true: 'WRONG_TYPE', false: 'WRONG_TYPE',
        },
        {
          id: 'display-only', name: 'Display only', displayType: 'hexasync.flow.switch.v1',
          cases: { wrong: 'WRONG_DISPLAY' },
        },
        {
          id: 'wrong-case', name: 'Wrong case', provider: 'HEXASYNC.FLOW.IF.V1',
          true: 'WRONG_CASE', false: 'WRONG_CASE',
        },
        {
          id: 'other-provider', name: 'Other', provider: 'hexasync.flow.other.v1',
          true: 'WRONG_PROVIDER', cases: { wrong: 'WRONG_PROVIDER' },
        },
        accessorIf,
        accessorSwitch,
      ],
    });

    expect(routes.map(route => [
      route.sourceStepIdentity,
      route.role,
      route.targetIdentity,
    ])).toEqual([
      ['exact-if', 'true', 'IF_TRUE'],
      ['exact-if', 'false', 'IF_FALSE'],
      ['exact-switch', 'case', 'SWITCH_TARGET'],
      ['accessor-if', 'true', 'ACCESSOR_TRUE'],
      ['accessor-if', 'false', 'ACCESSOR_FALSE'],
      ['accessor-switch', 'case', 'ACCESSOR_SWITCH'],
    ]);
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_DATA');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_INPUT');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_METADATA');
  });

  it('treats accessor and inherited routing fields as absent without invoking getters', () => {
    let getterCalls = 0;
    const accessorStep = {
      id: 'accessor',
      name: 'Accessor',
      get provider(): string {
        getterCalls += 1;
        return 'hexasync.flow.if.v1';
      },
      get next(): string {
        getterCalls += 1;
        return 'accessor-next';
      },
      get onFailure(): string {
        getterCalls += 1;
        return 'accessor-failure';
      },
    };
    const inheritedStep = Object.assign(Object.create({
      provider: 'hexasync.flow.if.v1',
      true: 'inherited-true',
      onFailure: 'inherited-failure',
      next: 'inherited-next',
    }) as Record<string, unknown>, {
      id: 'inherited',
      name: 'Inherited',
    });
    const resolved = resolve({
      id: 'root',
      name: 'Root',
      steps: [accessorStep, inheritedStep],
    });

    const routes = deriveHexasyncWorkflowsRoutes(resolved);

    expect(routes).toEqual([]);
    expect(getterCalls).toBe(0);
  });

  it('1.6-UNIT-002 preserves static and inline next provenance without evaluating routeKey (AC-2)', () => {
    const staticStep = { id: 'static', name: 'Static', next: '  STATIC_TARGET  ' } as const;
    const inheritedRoutes = { inherited: 'WRONG_INHERITED' };
    const inlineRoutes = Object.assign(Object.create(inheritedRoutes) as Record<string, unknown>, {
      alpha: 'TARGET_A',
      blank: '   ',
      invalid: 42,
      default: 'FALLBACK',
      omega: 'TARGET_Z',
    });
    const routeKey = '  = lower(_outputs.PREPARE.channel)  ';
    const inlineNext = { routeKey, routes: inlineRoutes };
    const inlineStep = {
      id: 'inline', name: 'Inline', next: inlineNext,
    } as unknown as WorkflowStep;

    const routes = derive({
      id: 'ordinary-next', name: 'Ordinary next', steps: [staticStep, inlineStep],
    });

    expect(routes.map(route => ({
      sourceStepIdentity: route.sourceStepIdentity,
      role: route.role,
      label: route.label,
      targetIdentity: route.targetIdentity,
      expression: route.expression,
      sourcePath: route.sourcePath,
    }))).toEqual([
      {
        sourceStepIdentity: 'static', role: 'next', label: undefined,
        targetIdentity: '  STATIC_TARGET  ', expression: undefined, sourcePath: ['next'],
      },
      {
        sourceStepIdentity: 'inline', role: 'route', label: 'alpha',
        targetIdentity: 'TARGET_A', expression: routeKey,
        sourcePath: ['next', 'routes', 'alpha'],
      },
      {
        sourceStepIdentity: 'inline', role: 'default', label: 'default',
        targetIdentity: 'FALLBACK', expression: routeKey,
        sourcePath: ['next', 'routes', 'default'],
      },
      {
        sourceStepIdentity: 'inline', role: 'route', label: 'omega',
        targetIdentity: 'TARGET_Z', expression: routeKey,
        sourcePath: ['next', 'routes', 'omega'],
      },
    ]);
    expect(routes[0]?.sourceStep).toBe(staticStep);
    expect(routes.slice(1).every(route => route.sourceStep === inlineStep)).toBe(true);
    const derivedInlineRoutes = routes.filter(route =>
      route.routeFamily === 'hexasync-next' && route.role !== 'next');
    expect(derivedInlineRoutes.every(route => route.sourceNext === inlineNext)).toBe(true);
    expect(derivedInlineRoutes.every(route => route.sourceRoutes === inlineRoutes)).toBe(true);
    expect(derivedInlineRoutes.every(route => !Object.isFrozen(route.sourceNext))).toBe(true);
    expect(derivedInlineRoutes.every(route => !Object.isFrozen(route.sourceRoutes))).toBe(true);
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_INHERITED');
  });

  it('1.6-UNIT-003 emits IF true then false and ignores next for the explicit decision (AC-3)', () => {
    const sourceStep = {
      key: 'if-step',
      name: 'IF step',
      provider: 'hexasync.flow.if.v1',
      next: 'WRONG_NEXT',
      true: '  TRUE_TARGET  ',
      false: 'FALSE_TARGET',
      default: 'WRONG_DEFAULT',
    } as unknown as WorkflowStep;

    const routes = derive({ key: 'if-workflow', name: 'IF workflow', steps: [sourceStep] });

    expect(routes.map(route => ({
      role: route.role,
      label: route.label,
      targetIdentity: route.targetIdentity,
      sourcePath: route.sourcePath,
    }))).toEqual([
      { role: 'true', label: 'YES', targetIdentity: '  TRUE_TARGET  ', sourcePath: ['true'] },
      { role: 'false', label: 'NO', targetIdentity: 'FALSE_TARGET', sourcePath: ['false'] },
    ]);
    expect(routes.every(route => route.workflowPath.join('/') === 'if-workflow')).toBe(true);
    expect(routes.every(route => route.routeFamily === 'hexasync-if')).toBe(true);
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_NEXT');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_DEFAULT');
  });

  it('1.6-UNIT-004 retains SWITCH default in authored case position and ignores top-level default (AC-3)', () => {
    const inheritedCases = { inherited: 'WRONG_INHERITED' };
    const cases = Object.assign(Object.create(inheritedCases) as Record<string, unknown>, {
      premium: 'PRO',
      default: 'FREE',
      blank: '   ',
      invalid: false,
      enterprise: 'ENTERPRISE',
    });
    const sourceStep = Object.assign(
      new RoutingStepFixture('switch-step', 'SWITCH step', {
        provider: 'hexasync.flow.switch.v1', next: 'WRONG_NEXT',
        cases: cases as Readonly<Record<string, string>>,
      }),
      { default: 'WRONG_TOP_LEVEL_DEFAULT' },
    );

    const routes = derive({ id: 'switch-workflow', name: 'Switch workflow', steps: [sourceStep] });

    expect(routes.map(route => ({
      role: route.role,
      label: route.label,
      targetIdentity: route.targetIdentity,
      sourcePath: route.sourcePath,
    }))).toEqual([
      { role: 'case', label: 'premium', targetIdentity: 'PRO', sourcePath: ['cases', 'premium'] },
      { role: 'default', label: 'default', targetIdentity: 'FREE', sourcePath: ['cases', 'default'] },
      { role: 'case', label: 'enterprise', targetIdentity: 'ENTERPRISE', sourcePath: ['cases', 'enterprise'] },
    ]);
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);
    const switchRoutes = routes.filter(route => route.routeFamily === 'hexasync-switch');
    expect(switchRoutes).toHaveLength(3);
    expect(switchRoutes.every(route => route.sourceCases === cases)).toBe(true);
    expect(switchRoutes.every(route => !Object.isFrozen(route.sourceCases))).toBe(true);
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_NEXT');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_TOP_LEVEL_DEFAULT');
    expect(routes.map(route => route.targetIdentity)).not.toContain('WRONG_INHERITED');
  });

  it('1.6-UNIT-005 emits onFailure first and alongside every success-route form (AC-4)', () => {
    const accessorOrdinary = new RoutingStepFixture('accessor', 'Accessor', {
      next: 'ACCESSOR_NEXT', onFailure: 'ACCESSOR_FAIL',
    });
    const routes = derive({
      id: 'failure-routing',
      name: 'Failure routing',
      steps: [
        { id: 'plain', name: 'Plain', next: 'PLAIN_NEXT', onFailure: 'PLAIN_FAIL' },
        {
          id: 'if', name: 'IF', provider: 'hexasync.flow.if.v1',
          true: 'IF_TRUE', false: 'IF_FALSE', onFailure: 'IF_FAIL',
        },
        {
          id: 'switch', name: 'Switch', provider: 'hexasync.flow.switch.v1',
          cases: { one: 'SWITCH_ONE', default: 'SWITCH_DEFAULT' }, onFailure: 'SWITCH_FAIL',
        },
        {
          id: 'inline', name: 'Inline', onFailure: 'INLINE_FAIL',
          next: { routeKey: '$result', routes: { ok: 'INLINE_OK' } },
        } as unknown as WorkflowStep,
        { id: 'blank', name: 'Blank', onFailure: '   ' },
        { id: 'invalid', name: 'Invalid', onFailure: 42 } as unknown as WorkflowStep,
        accessorOrdinary,
      ],
    });

    expect(routes.map(route => [
      route.sourceStepIdentity,
      route.routeFamily,
      route.role,
      route.label,
      route.targetIdentity,
      route.sourcePath,
    ])).toEqual([
      ['plain', 'hexasync-failure', 'failure', 'Failure', 'PLAIN_FAIL', ['onFailure']],
      ['plain', 'hexasync-next', 'next', undefined, 'PLAIN_NEXT', ['next']],
      ['if', 'hexasync-failure', 'failure', 'Failure', 'IF_FAIL', ['onFailure']],
      ['if', 'hexasync-if', 'true', 'YES', 'IF_TRUE', ['true']],
      ['if', 'hexasync-if', 'false', 'NO', 'IF_FALSE', ['false']],
      ['switch', 'hexasync-failure', 'failure', 'Failure', 'SWITCH_FAIL', ['onFailure']],
      ['switch', 'hexasync-switch', 'case', 'one', 'SWITCH_ONE', ['cases', 'one']],
      ['switch', 'hexasync-switch', 'default', 'default', 'SWITCH_DEFAULT', ['cases', 'default']],
      ['inline', 'hexasync-failure', 'failure', 'Failure', 'INLINE_FAIL', ['onFailure']],
      ['inline', 'hexasync-next', 'route', 'ok', 'INLINE_OK', ['next', 'routes', 'ok']],
      ['accessor', 'hexasync-failure', 'failure', 'Failure', 'ACCESSOR_FAIL', ['onFailure']],
      ['accessor', 'hexasync-next', 'next', undefined, 'ACCESSOR_NEXT', ['next']],
    ]);
    const failureRoutes = routes.filter(route => route.role === 'failure');
    const successRoutes = routes.filter(route => route.role !== 'failure');
    expect(new Set(failureRoutes.map(route => route.routeFamily)).size).toBe(1);
    expect(successRoutes.map(route => route.routeFamily))
      .not.toContain(failureRoutes[0]?.routeFamily);
    expect(new Set(routes.map(route => route.id)).size).toBe(routes.length);
  });

  it('1.6-UNIT-006 stays recursive, deterministic, collision-safe, readonly, and host-generic (AC-5)', () => {
    interface HostStep extends WorkflowStepContract {
      readonly name: string;
      readonly data: { readonly hostToken: string };
      readonly hostPayload: { readonly opaque: true };
    }

    const mutablePayload = { opaque: true as const };
    const mutableStep: HostStep = {
      id: 'same', name: 'Root', next: 'ROOT_TARGET',
      data: { hostToken: 'root' }, hostPayload: mutablePayload,
    };
    const leftStep: HostStep = {
      id: 'same', name: 'Left', next: 'LEFT_TARGET',
      data: { hostToken: 'left' }, hostPayload: { opaque: true },
    };
    const rightStep: HostStep = {
      id: 'same', name: 'Right', next: 'RIGHT_TARGET',
      data: { hostToken: 'right' }, hostPayload: { opaque: true },
    };
    const deepStep: HostStep = {
      id: 'same|segment', name: 'Deep', next: 'DEEP_TARGET',
      data: { hostToken: 'deep' }, hostPayload: { opaque: true },
    };

    const deepLeaf = resolvedFixture<HostStep>(
      ['root', 'left|child', 'deep,child'], [resolvedStep(deepStep, 'same|segment')],
    );
    let deepHead = deepLeaf;
    for (let index = 1_500; index >= 0; index -= 1) {
      deepHead = resolvedFixture<HostStep>(
        ['root', 'left|child', `depth:${String(index)}`], [], [deepHead],
      );
    }
    const left = resolvedFixture<HostStep>(
      ['root', 'left|child'], [resolvedStep(leftStep, 'same')], [deepHead],
    );
    const right = resolvedFixture<HostStep>(
      ['root', 'left', 'child'], [resolvedStep(rightStep, 'same')],
    );
    const root = resolvedFixture<HostStep>(
      ['root'], [resolvedStep(mutableStep, 'same')], [left, right],
    );
    (deepLeaf.subWorkflows as ResolvedWorkflow<HostStep>[]).push(root);

    const before = {
      next: mutableStep.next,
      payload: mutableStep.hostPayload,
      frozen: Object.isFrozen(mutableStep),
    };
    const first = deriveResolved(root);
    const second = deriveResolved(root);

    expect(first.map(route => route.targetIdentity)).toEqual([
      'ROOT_TARGET', 'LEFT_TARGET', 'DEEP_TARGET', 'RIGHT_TARGET',
    ]);
    expect(second.map(route => route.id)).toEqual(first.map(route => route.id));
    expect(new Set(first.map(route => route.id)).size).toBe(first.length);
    for (const route of first) expect(Array.isArray(JSON.parse(route.id))).toBe(true);
    expect(JSON.parse(first[0]?.id ?? '')).toEqual([
      ['root'], 'same', 'hexasync-next', ['next'], 'next', null, 'ROOT_TARGET',
    ]);
    expect(first.map(route => route.workflowPath)).toEqual([
      ['root'],
      ['root', 'left|child'],
      ['root', 'left|child', 'deep,child'],
      ['root', 'left', 'child'],
    ]);

    const collisionId = (
      path: readonly string[],
      identity: string,
      targetIdentity = 'SAME_TARGET',
    ): string => {
      const step = resolvedStep<HostStep>({
        id: identity,
        name: identity,
        next: targetIdentity,
        data: { hostToken: identity },
        hostPayload: { opaque: true },
      }, identity);
      const route = deriveResolved(resolvedFixture<HostStep>(path, [step]))[0];
      if (route === undefined) throw new Error('Collision fixture must derive one route');
      return route.id;
    };
    const collisionVectors = [
      collisionId(['a|b', 'c'], 'source'),
      collisionId(['a', 'b|c'], 'source'),
      collisionId(['root'], 'a|b', 'c'),
      collisionId(['root'], 'a', 'b|c'),
    ];
    expect(new Set(collisionVectors).size).toBe(collisionVectors.length);
    expect(collisionId(['root'], 'same', 'TARGET_A'))
      .not.toBe(collisionId(['root'], 'same', 'TARGET_B'));

    expect(Object.isFrozen(first)).toBe(true);
    for (const route of first) {
      expect(Object.isFrozen(route)).toBe(true);
      expect(Object.isFrozen(route.workflowPath)).toBe(true);
      expect(Object.isFrozen(route.sourcePath)).toBe(true);
    }
    expect(first[0]?.sourceStep).toBe(mutableStep);
    expect(first[0]?.sourceStep.hostPayload).toBe(mutablePayload);
    expectTypeOf(first).toEqualTypeOf<readonly DerivedHexasyncWorkflowsRoute<HostStep>[]>();
    expect(mutableStep.next).toBe(before.next);
    expect(mutableStep.hostPayload).toBe(before.payload);
    expect(Object.isFrozen(mutableStep)).toBe(before.frozen);
    expect(Object.isFrozen(mutablePayload)).toBe(false);

    const frozenRoutes = Object.freeze({ ok: 'FROZEN_TARGET' });
    const frozenNext = Object.freeze({ routeKey: '$frozen', routes: frozenRoutes });
    const frozenStep = Object.freeze({ id: 'frozen-step', name: 'Frozen', next: frozenNext });
    const frozenWorkflow = Object.freeze({
      id: 'frozen-workflow',
      name: 'Frozen workflow',
      steps: Object.freeze([frozenStep]),
    });
    const frozenResult = derive(frozenWorkflow);
    expect(frozenResult).toHaveLength(1);
    const frozenRoute = frozenResult[0];
    expect(frozenRoute?.routeFamily).toBe('hexasync-next');
    expect(frozenRoute?.role).toBe('route');
    if (frozenRoute?.role !== 'route') throw new Error('Frozen fixture must derive an inline route');
    expect(frozenRoute.sourceStep).toBe(frozenStep);
    expect(frozenRoute.sourceNext).toBe(frozenNext);
    expect(frozenRoute.sourceRoutes).toBe(frozenRoutes);
    expect(Object.isFrozen(frozenRoute.sourceNext)).toBe(true);
    expect(Object.isFrozen(frozenRoute.sourceRoutes)).toBe(true);
    expect(Object.isFrozen(frozenWorkflow)).toBe(true);
    expect(Object.isFrozen(frozenStep)).toBe(true);
  });
});
