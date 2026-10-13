import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  deriveLegacyWorkerControlRoutes,
  resolveWorkflowIdentities,
} from '../index.js';
import type {
  DerivedLegacyWorkerControlRoute,
  ResolvedWorkflow,
  WorkflowDefinition,
  WorkflowStep as WorkflowStepContract,
} from '../index.js';
type WorkflowStep = WorkflowStepContract & Readonly<Record<string, unknown>>;


type LegacyRoute<TStep extends WorkflowStepContract = WorkflowStepContract> =
  DerivedLegacyWorkerControlRoute<TStep>;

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
): readonly LegacyRoute<TStep>[] => deriveLegacyWorkerControlRoutes(resolve(source));

const requireRoute = <TStep extends WorkflowStepContract>(
  routes: readonly LegacyRoute<TStep>[],
  index: number,
): LegacyRoute<TStep> => {
  const route = routes[index];
  expect(route, `route at index ${String(index)}`).toBeDefined();
  if (route === undefined) throw new Error(`Missing route ${String(index)}`);
  return route;
};

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
};

describe('Story 1.4 — derive legacy worker IF and SWITCH routes', () => {
  it('uses exact provider ?? displayType runtime discrimination (AC-1)', () => {
    const selectedIf = {
      id: 'selected-if', name: 'Selected IF', provider: 'IF', displayType: 'OTHER', type: 'OTHER',
      data: { if: '{{ ready }}', then: 'IF_TARGET', else: null },
    } as const;
    const selectedSwitch = {
      id: 'selected-switch', name: 'Selected SWITCH', displayType: 'SWITCH', type: 'OTHER',
      data: { SWITCH_TARGET: { if: '{{ switch_ready }}' } },
    } as const;
    const nullProvider = {
      id: 'null-provider', name: 'Null provider', provider: null, displayType: 'IF',
      data: { if: '{{ null_provider }}', then: 'NULL_PROVIDER_TARGET', else: null },
    } as unknown as WorkflowStep;
    const shadowedDisplay = {
      id: 'shadowed-display', name: 'Shadowed', provider: 'OTHER', displayType: 'IF',
      data: { if: 'ignored', then: 'WRONG_SHADOWED', else: null },
    } as const;
    const emptyProvider = {
      id: 'empty-provider', name: 'Empty provider', provider: '', displayType: 'SWITCH',
      data: { WRONG_EMPTY: { if: 'ignored' } },
    } as const;
    const typeOnly = {
      id: 'type-only', name: 'Type only', type: 'IF',
      data: { if: 'ignored', then: 'WRONG_TYPE', else: null },
    } as const;
    const wrongCase = {
      id: 'wrong-case', name: 'Wrong case', provider: 'if',
      data: { if: 'ignored', then: 'WRONG_CASE', else: null },
    } as const;

    const routes = derive({
      id: 'selection', name: 'Selection',
      steps: [
        selectedIf,
        selectedSwitch,
        nullProvider,
        shadowedDisplay,
        emptyProvider,
        typeOnly,
        wrongCase,
      ],
    });

    expect(routes.map(route => [route.sourceStepIdentity, route.routeFamily, route.targetIdentity]))
      .toEqual([
        ['selected-if', 'legacy-worker-if', 'IF_TARGET'],
        ['selected-switch', 'legacy-worker-switch', 'SWITCH_TARGET'],
        ['null-provider', 'legacy-worker-if', 'NULL_PROVIDER_TARGET'],
      ]);
    expect(requireRoute(routes, 0).sourceStep).toBe(selectedIf);
    expect(requireRoute(routes, 1).sourceStep).toBe(selectedSwitch);
    expect(requireRoute(routes, 2).sourceStep).toBe(nullProvider);
  });

  it('does not inspect displayType or input after provider and data select the route dialect', () => {
    let displayTypeReads = 0;
    let inputReads = 0;
    const step = {
      id: 'precedence',
      name: 'Precedence',
      provider: 'IF',
      data: { if: 'ready', then: 'target', else: null },
      get displayType(): string {
        displayTypeReads += 1;
        throw new Error('displayType must not be inspected');
      },
      get input(): unknown {
        inputReads += 1;
        throw new Error('input must not be inspected');
      },
    };

    const routes = derive({
      id: 'root',
      name: 'Root',
      steps: [step, { id: 'target', name: 'Target' }],
    });

    expect(routes).toEqual([
      expect.objectContaining({ sourceStepIdentity: 'precedence', targetIdentity: 'target' }),
    ]);
    expect(displayTypeReads).toBe(0);
    expect(inputReads).toBe(0);
  });

  it('flattens recursive IF data with exact provenance and inert expression leaves (AC-2)', () => {
    const expressionLeaf = '  {{ dynamic_target }}  ';
    const nested = {
      if: '{{ inner_condition }}', description: 'inner', then: 'TARGET_B', else: expressionLeaf,
    } as const;
    const outer = {
      if: '{{ outer_condition }}', description: 'outer', then: 'TARGET_A', else: nested,
    } as const;
    const sourceStep = {
      id: 'decision', name: 'Decision', provider: 'IF', data: outer,
    } as const;

    const routes = derive({ id: 'recursive-if', name: 'Recursive IF', steps: [sourceStep] });

    expect(routes.map(route => route.sourcePath)).toEqual([
      ['data', 'then'],
      ['data', 'else', 'then'],
      ['data', 'else', 'else'],
    ]);
    expect(routes.map(route => [route.role, route.label])).toEqual([
      ['true', 'YES'], ['true', 'YES'], ['false', 'NO'],
    ]);
    const first = requireRoute(routes, 0);
    const second = requireRoute(routes, 1);
    const third = requireRoute(routes, 2);
    expect(first).toMatchObject({ sourceField: 'data', targetIdentity: 'TARGET_A' });
    expect(second).toMatchObject({ sourceField: 'data', targetIdentity: 'TARGET_B' });
    expect(third).toMatchObject({ sourceField: 'data', expression: expressionLeaf });
    expect(third).not.toHaveProperty('targetIdentity');
    if (first.routeFamily !== 'legacy-worker-if'
      || second.routeFamily !== 'legacy-worker-if'
      || third.routeFamily !== 'legacy-worker-if') throw new Error('Expected IF routes');
    if (first.role !== 'true' || third.role !== 'false') throw new Error('Expected IF roles');
    expectTypeOf(first.label).toEqualTypeOf<'YES'>();
    expectTypeOf(third.label).toEqualTypeOf<'NO'>();
    if (first.targetIdentity === undefined || third.expression === undefined) {
      throw new Error('Expected static and expression IF leaves');
    }
    expectTypeOf(first.targetIdentity).toEqualTypeOf<string>();
    expectTypeOf(first.expression).toEqualTypeOf<undefined>();
    expectTypeOf(third.expression).toEqualTypeOf<string>();
    expectTypeOf(third.targetIdentity).toEqualTypeOf<undefined>();
    expect(first.conditions).toEqual([
      expect.objectContaining({
        source: outer, expression: outer.if, outcome: true, label: 'YES', sourcePath: ['data', 'if'],
      }),
    ]);
    expect(second.conditions).toEqual([
      expect.objectContaining({
        source: outer, expression: outer.if, outcome: false, label: 'NO', sourcePath: ['data', 'if'],
      }),
      expect.objectContaining({
        source: nested, expression: nested.if, outcome: true, label: 'YES',
        sourcePath: ['data', 'else', 'if'],
      }),
    ]);
    expect(third.conditions[1]).toMatchObject({
      source: nested, expression: nested.if, outcome: false, label: 'NO',
      sourcePath: ['data', 'else', 'if'],
    });
    expect(routes.every(route => route.sourceStep === sourceStep)).toBe(true);

    let conditionReads = 0;
    const accessorBranch = {
      get if(): string {
        conditionReads += 1;
        return '{{ accessor_condition }}';
      },
      then: 'ACCESSOR_YES',
      else: 'ACCESSOR_NO',
    };
    const accessorRoutes = derive({
      id: 'accessor-if', name: 'Accessor IF',
      steps: [{ id: 'accessor', name: 'Accessor', provider: 'IF', data: accessorBranch }],
    });
    expect(conditionReads).toBe(1);
    expect(accessorRoutes.flatMap(route => route.routeFamily === 'legacy-worker-if'
      ? route.conditions.map(condition => condition.expression)
      : [])).toEqual(['{{ accessor_condition }}', '{{ accessor_condition }}']);

    const statementLeaf = '  {% if ready %}TARGET{% else %}OTHER{% endif %}  ';
    const statementStep = {
      id: 'statement-if', name: 'Statement IF', provider: 'IF',
      data: { if: '{{ choose_target }}', then: statementLeaf, else: '   ' },
    } as const;

    const statementRoutes = derive({
      id: 'statement-workflow', name: 'Statement', steps: [statementStep],
    });

    expect(statementRoutes).toHaveLength(1);
    const route = requireRoute(statementRoutes, 0);
    expect(route).toMatchObject({
      routeFamily: 'legacy-worker-if',
      role: 'true',
      label: 'YES',
      expression: statementLeaf,
      sourcePath: ['data', 'then'],
    });
    expect(route).not.toHaveProperty('targetIdentity');
    expect(route.sourceStep).toBe(statementStep);
  });

  it('falls back to input only when data is absent and ignores aliases and inputs (AC-2, AC-4)', () => {
    const inputBranch = { if: '{{ from_input }}', then: 'INPUT_YES', else: 'INPUT_NO' } as const;
    const inputStep = {
      id: 'input-fallback', name: 'Input fallback', displayType: 'IF', input: inputBranch,
    } as const;
    const nullShadow = {
      id: 'null-shadow', name: 'Null shadows', provider: 'IF', data: null,
      input: { if: 'wrong', then: 'WRONG_NULL', else: 'WRONG_NULL' },
    } as const;
    const undefinedShadow = {
      id: 'undefined-shadow', name: 'Undefined shadows', provider: 'IF', data: undefined,
      input: { if: 'wrong', then: 'WRONG_UNDEFINED', else: 'WRONG_UNDEFINED' },
    } as const;
    const aliases = {
      id: 'aliases', name: 'Aliases', provider: 'IF',
      data: { if: 'ignored', success: 'WRONG_SUCCESS', failed: 'WRONG_FAILED' },
    } as const;
    const inputsOnly = {
      id: 'inputs-only', name: 'Inputs only', provider: 'IF',
      inputs: { if: 'wrong', then: 'WRONG_INPUTS', else: 'WRONG_INPUTS' },
    } as const;

    const routes = derive({
      id: 'if-step-data', name: 'IF StepData',
      steps: [inputStep, nullShadow, undefinedShadow, aliases, inputsOnly],
    });

    expect(routes.map(route => route.targetIdentity)).toEqual(['INPUT_YES', 'INPUT_NO']);
    expect(routes.map(route => route.sourceField)).toEqual(['input', 'input']);
    expect(routes.map(route => route.sourcePath)).toEqual([['input', 'then'], ['input', 'else']]);
    expect(routes.every(route => route.sourceStep === inputStep)).toBe(true);
    expect(routes.flatMap(route => route.routeFamily === 'legacy-worker-if'
      ? route.conditions.map(condition => condition.source)
      : [])).toEqual([inputBranch, inputBranch]);
  });

  it('emits destination-keyed SWITCH cases with raw predicate provenance (AC-3)', () => {
    const nestedPredicate = { template: '{{ first_ready }}' };
    const nestedDescription = { text: 'First' };
    const retained = { host: true };
    const firstCase = { if: nestedPredicate, description: nestedDescription, retained } as const;
    const secondCase = { if: '{% if second_ready %}true{% else %}false{% endif %}' } as const;
    const thirdCase = { if: false, description: null } as const;
    const sourceStep = {
      key: 'switch', name: 'Switch', provider: 'SWITCH',
      data: { DESTINATION_A: firstCase, DESTINATION_B: secondCase, DESTINATION_C: thirdCase },
    } as const;

    const routes = derive({ key: 'switch-workflow', name: 'Switch workflow', steps: [sourceStep] });

    expect(routes.map(route => route.targetIdentity)).toEqual([
      'DESTINATION_A', 'DESTINATION_B', 'DESTINATION_C',
    ]);
    expect(routes.map(route => route.label)).toEqual([
      'DESTINATION_A', 'DESTINATION_B', 'DESTINATION_C',
    ]);
    expect(routes.map(route => route.sourcePath)).toEqual([
      ['data', 'DESTINATION_A'], ['data', 'DESTINATION_B'], ['data', 'DESTINATION_C'],
    ]);
    const first = requireRoute(routes, 0);
    const second = requireRoute(routes, 1);
    const third = requireRoute(routes, 2);
    for (const route of [first, second, third]) {
      expect(route).toMatchObject({
        routeFamily: 'legacy-worker-switch', role: 'case', sourceField: 'data',
        sourceStep, sourceStepIdentity: 'switch', workflowPath: ['switch-workflow'],
        selectionConstraint: 'at-most-one-runtime-match',
      });
    }
    if (first.routeFamily !== 'legacy-worker-switch'
      || second.routeFamily !== 'legacy-worker-switch'
      || third.routeFamily !== 'legacy-worker-switch') throw new Error('Expected SWITCH routes');
    expect(first.caseSource).toBe(firstCase);
    expect(first.rawPredicate).toBe(nestedPredicate);
    expect(first.description).toBe(nestedDescription);
    expect(second.caseSource).toBe(secondCase);
    expect(second.rawPredicate).toBe(secondCase.if);
    expect(third.caseSource).toBe(thirdCase);
    expect(third.rawPredicate).toBe(thirdCase.if);
    expect(third.description).toBeNull();
    expect(firstCase).toEqual({
      if: { template: '{{ first_ready }}' },
      description: { text: 'First' },
      retained: { host: true },
    });
    expect(secondCase).toEqual({
      if: '{% if second_ready %}true{% else %}false{% endif %}',
    });
    expect(thirdCase).toEqual({ if: false, description: null });
    expect(retained).toEqual({ host: true });
    expect(nestedPredicate).toEqual({ template: '{{ first_ready }}' });
    expect(nestedDescription).toEqual({ text: 'First' });
    expect(firstCase.if).toBe(nestedPredicate);
    expect(firstCase.description).toBe(nestedDescription);
    expect(firstCase.retained).toBe(retained);
    for (const mutable of [
      firstCase,
      secondCase,
      thirdCase,
      nestedPredicate,
      nestedDescription,
      retained,
    ]) {
      expect(Object.isFrozen(mutable)).toBe(false);
      expect(Object.isExtensible(mutable)).toBe(true);
    }
  });

  it('applies SWITCH input fallback while inputs and null-shadowed input stay inert (AC-3, AC-4)', () => {
    const inputCaseA = { if: '{{ a }}', description: 'A' } as const;
    const inputCaseB = { if: '{{ b }}', description: 'B' } as const;
    const inputSwitch = {
      id: 'input-switch', name: 'Input switch', displayType: 'SWITCH',
      input: { INPUT_A: inputCaseA, INPUT_B: inputCaseB },
    } as const;
    const nullShadow = {
      id: 'null-switch', name: 'Null shadow', provider: 'SWITCH', data: null,
      input: { WRONG_NULL: { if: 'true' } },
    } as const;
    const undefinedShadow = {
      id: 'undefined-switch', name: 'Undefined shadow', provider: 'SWITCH', data: undefined,
      input: { WRONG_UNDEFINED: { if: 'true' } },
    } as const;
    const inputsOnly = {
      id: 'inputs-switch', name: 'Inputs only', provider: 'SWITCH',
      inputs: { WRONG_INPUTS: { if: 'true' } },
    } as const;

    const routes = derive({
      id: 'switch-step-data', name: 'Switch StepData',
      steps: [inputSwitch, nullShadow, undefinedShadow, inputsOnly],
    });

    expect(routes.map(route => route.targetIdentity)).toEqual(['INPUT_A', 'INPUT_B']);
    expect(routes.map(route => route.sourceField)).toEqual(['input', 'input']);
    expect(routes.map(route => route.sourcePath)).toEqual([['input', 'INPUT_A'], ['input', 'INPUT_B']]);
    expect(routes.every(route => route.sourceStep === inputSwitch)).toBe(true);
    expect(routes.map(route => route.routeFamily === 'legacy-worker-switch'
      ? route.caseSource
      : undefined)).toEqual([inputCaseA, inputCaseB]);
  });

  it('is deterministic and bounded across nested workflows and cyclic IF data (AC-4)', () => {
    const cycle: Record<string, unknown> = { if: '{{ cycle }}', else: 'MISSING_TARGET' };
    cycle.then = cycle;
    const cyclicStep: WorkflowStep = { id: 'cyclic', name: 'Cyclic', provider: 'IF', data: cycle };
    const rootBranch = { if: '{{ root }}', then: 'shared', else: 'cycle-peer' };
    const rootStep: WorkflowStep = { id: 'shared', name: 'Root', provider: 'IF', data: rootBranch };
    const childBranch = { if: '{{ child }}', then: 'shared', else: 'MISSING_TARGET' };
    const childStep: WorkflowStep = { id: 'shared', name: 'Child', displayType: 'IF', input: childBranch };
    const frozenCase = deepFreeze({ if: '{{ frozen }}', description: 'Frozen case' } as const);
    const frozenStep = deepFreeze({
      id: 'frozen-switch', name: 'Frozen switch', provider: 'SWITCH',
      data: { 'cycle-peer': frozenCase },
    } as const satisfies WorkflowStep);
    const frozenGrandchild = deepFreeze({
      id: 'grandchild', name: 'Grandchild', steps: [frozenStep],
    } as const satisfies WorkflowDefinition);
    const mutableChild: WorkflowDefinition = {
      id: 'child', name: 'Child', steps: [childStep], subWorkflows: [frozenGrandchild],
    };
    const siblingStep: WorkflowStep = {
      id: 'sibling-step', name: 'Sibling', provider: 'IF',
      data: { if: '{{ sibling }}', then: 'SIBLING_TARGET', else: null },
    };
    const mutableSibling: WorkflowDefinition = {
      id: 'sibling', name: 'Sibling', steps: [siblingStep],
    };
    const source: WorkflowDefinition = {
      id: 'root', name: 'Root', steps: [cyclicStep, rootStep],
      subWorkflows: [mutableChild, mutableSibling],
    };

    const first = derive(source);
    const second = derive(source);
    const leafOf = (route: LegacyRoute): string | undefined => route.routeFamily === 'legacy-worker-if'
      ? route.targetIdentity ?? route.expression
      : route.targetIdentity;

    expect(first.map(route => [
      route.workflowPath.join('/'), route.sourceStepIdentity, leafOf(route),
    ])).toEqual([
      ['root', 'cyclic', 'MISSING_TARGET'],
      ['root', 'shared', 'shared'],
      ['root', 'shared', 'cycle-peer'],
      ['root/child', 'shared', 'shared'],
      ['root/child', 'shared', 'MISSING_TARGET'],
      ['root/child/grandchild', 'frozen-switch', 'cycle-peer'],
      ['root/sibling', 'sibling-step', 'SIBLING_TARGET'],
    ]);
    expect(second.map(route => route.id)).toEqual(first.map(route => route.id));
    expect(new Set(first.map(route => route.id)).size).toBe(first.length);
    expect(Object.isFrozen(first)).toBe(true);
    for (const route of first) {
      expect(Object.isFrozen(route)).toBe(true);
      expect(Object.isFrozen(route.workflowPath)).toBe(true);
      expect(Object.isFrozen(route.sourcePath)).toBe(true);
      if (route.routeFamily === 'legacy-worker-if') {
        expect(Object.isFrozen(route.conditions)).toBe(true);
        for (const condition of route.conditions) {
          expect(Object.isFrozen(condition)).toBe(true);
          expect(Object.isFrozen(condition.sourcePath)).toBe(true);
        }
      }
    }
    expect(first[0]?.sourceStep).toBe(cyclicStep);
    expect(first[1]?.sourceStep).toBe(rootStep);
    expect(first[3]?.sourceStep).toBe(childStep);
    expect(first[5]?.sourceStep).toBe(frozenStep);
    expect(first[6]?.sourceStep).toBe(siblingStep);
    const frozenRoute = requireRoute(first, 5);
    if (frozenRoute.routeFamily !== 'legacy-worker-switch') throw new Error('Expected frozen SWITCH');
    expect(frozenRoute.caseSource).toBe(frozenCase);
    expect(cycle.then).toBe(cycle);
    for (const mutable of [
      source,
      source.steps,
      cyclicStep,
      cycle,
      rootStep,
      rootBranch,
      mutableChild,
      childStep,
      childBranch,
      mutableSibling,
      siblingStep,
    ]) {
      expect(Object.isFrozen(mutable)).toBe(false);
      expect(Object.isExtensible(mutable)).toBe(true);
    }

    const leafStep = {
      id: 'deep-if', name: 'Deep IF', provider: 'IF',
      data: { if: 'deep', then: 'DEEP_TARGET', else: null },
    } as const;
    let deep: ResolvedWorkflow = {
      source: { id: 'leaf', name: 'Leaf', steps: [leafStep] },
      identity: 'leaf', identityField: 'id', path: ['leaf'], pathKey: '["leaf"]',
      steps: [{ source: leafStep, identity: 'deep-if', identityField: 'id' }], subWorkflows: [],
    };
    for (let index = 9_999; index >= 0; index -= 1) {
      deep = {
        source: { id: `level-${String(index)}`, name: 'Level', steps: [] },
        identity: `level-${String(index)}`, identityField: 'id',
        path: [`level-${String(index)}`], pathKey: `["level-${String(index)}"]`,
        steps: [], subWorkflows: [deep],
      };
    }
    const deepRoutes = deriveLegacyWorkerControlRoutes(deep);
    expect(deepRoutes).toHaveLength(1);
    expect(leafOf(requireRoute(deepRoutes, 0))).toBe('DEEP_TARGET');

    const routeFrom = (
      path: readonly string[],
      stepIdentity: string,
      targetIdentity: string,
    ): LegacyRoute => {
      const step: WorkflowStep = {
        id: stepIdentity,
        name: stepIdentity,
        provider: 'IF',
        data: { if: 'condition', then: targetIdentity, else: null },
      };
      const identity = path[path.length - 1];
      if (identity === undefined) throw new Error('Route fixture requires a workflow identity');
      const workflow: ResolvedWorkflow = {
        source: { id: identity, name: identity, steps: [step] },
        identity,
        identityField: 'id',
        path,
        pathKey: JSON.stringify(path),
        steps: [{ source: step, identity: stepIdentity, identityField: 'id' }],
        subWorkflows: [],
      };
      return requireRoute(deriveLegacyWorkerControlRoutes(workflow), 0);
    };

    const base = routeFrom(['root'], 'source', 'TARGET');
    const repeated = routeFrom(['root'], 'source', 'TARGET');
    const variants = [
      base,
      routeFrom(['a|b', 'c'], 'source', 'TARGET'),
      routeFrom(['a', 'b|c'], 'source', 'TARGET'),
      routeFrom(['root'], 'a|b', 'c'),
      routeFrom(['root'], 'a', 'b|c'),
    ];

    expect(repeated.id).toBe(base.id);
    expect(new Set(variants.map(route => route.id)).size).toBe(variants.length);

    const sameTargetRoutes = derive({
      id: 'source-path-identity', name: 'Source path identity',
      steps: [{
        id: 'same-target', name: 'Same target', provider: 'IF',
        data: { if: 'condition', then: 'SAME_TARGET', else: 'SAME_TARGET' },
      }],
    });
    expect(sameTargetRoutes.map(route => route.sourcePath)).toEqual([
      ['data', 'then'],
      ['data', 'else'],
    ]);
    expect(new Set(sameTargetRoutes.map(route => route.id)).size).toBe(2);

    const familyIfStep: WorkflowStep = {
      id: 'if-source', name: 'IF source', provider: 'IF',
      data: { if: 'condition', then: 'then', else: null },
    };
    const familySwitchStep: WorkflowStep = {
      id: 'switch-source', name: 'SWITCH source', provider: 'SWITCH',
      data: { then: { if: 'condition' } },
    };
    const familyWorkflow: ResolvedWorkflow = {
      source: { id: 'family', name: 'Family', steps: [familyIfStep, familySwitchStep] },
      identity: 'family',
      identityField: 'id',
      path: ['family'],
      pathKey: '["family"]',
      steps: [
        { source: familyIfStep, identity: 'source', identityField: 'id' },
        { source: familySwitchStep, identity: 'source', identityField: 'id' },
      ],
      subWorkflows: [],
    };
    const familyRoutes = deriveLegacyWorkerControlRoutes(familyWorkflow);
    expect(familyRoutes.map(route => [
      route.routeFamily,
      route.sourcePath,
      route.targetIdentity,
    ])).toEqual([
      ['legacy-worker-if', ['data', 'then'], 'then'],
      ['legacy-worker-switch', ['data', 'then'], 'then'],
    ]);
    expect(new Set(familyRoutes.map(route => route.id)).size).toBe(2);
  });
});
