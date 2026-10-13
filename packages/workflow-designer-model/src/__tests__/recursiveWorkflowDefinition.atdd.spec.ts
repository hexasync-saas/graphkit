import { describe, expect, it } from 'vitest';

import { defineWorkflow } from '../index.js';
import type { WorkflowDefinition, WorkflowStep } from '../index.js';

type Assert<T extends true> = T;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2) ? true : false;
type HostAuthoredStep = WorkflowStep & Readonly<Record<string, unknown>>;


describe('Story 1.1 — define recursive workflow input', () => {
  it('accepts a readonly workflow tree without requiring graph primitives (AC-1)', () => {
    expect(defineWorkflow, 'public defineWorkflow authoring boundary').toBeTypeOf('function');
    const source = {
      name: 'Parent workflow',
      routingFamily: 'host-reader',
      steps: [],
      subWorkflows: [
        {
          key: 'child-workflow',
          name: 'Child workflow',
          steps: [],
          subWorkflows: [
            { name: 'Grandchild workflow', steps: [] },
          ],
        },
      ],
    } as const satisfies WorkflowDefinition;

    const accepted = defineWorkflow(source);
    type ContractAssertions = readonly [
      Assert<Equal<typeof accepted, typeof source>>,
      Assert<Equal<typeof accepted.routingFamily, 'host-reader'>>,
      Assert<Equal<typeof accepted.subWorkflows[0]['subWorkflows'][0]['name'], 'Grandchild workflow'>>,
    ];
    const contractAssertions: ContractAssertions = [true, true, true];

    expect(contractAssertions).toEqual([true, true, true]);
    expect(accepted).toBe(source);
    for (const graphField of [
      'nodes',
      'edges',
      'ports',
      'groups',
      'revision',
      'aliases',
      'provenance',
      'diagnostics',
    ]) {
      expect(graphField in accepted, graphField).toBe(false);
    }
  });

  it('preserves common source fields and narrow arbitrary host fields recursively (AC-2)', () => {
    const rootStep = {
      id: 'root-step',
      key: 'root-fallback',
      name: 'Root step',
      type: 'conditional',
      displayType: 'diamond',
      provider: 'host.provider',
      next: { if: '{{ approved }}', then: 'complete', else: 'failed' },
      data: { threshold: 7 },
      input: { source: 'legacy-input' },
      inputs: [{ source: 'compatibility-inputs' }],
      metadata: { expression: 'approved' },
      true: 'complete',
      false: 'failed',
      cases: { approved: 'complete', rejected: 'failed' },
      onFailure: 'failed',
      onCancelled: 'cancelled',
      events: ['completed', 'failed'],
      customRenderer: { component: 'host-card', accent: '#f0f' },
    } as const satisfies HostAuthoredStep;
    const nestedStep = {
      key: 'nested-step',
      name: 'Nested step',
      hostOnly: { mode: 'nested', revision: 3 },
    } as const satisfies HostAuthoredStep;
    const nestedWorkflow = {
      key: 'nested-workflow',
      name: 'Nested workflow',
      steps: [nestedStep],
    } as const satisfies WorkflowDefinition<HostAuthoredStep>;
    const source = {
      id: 'root-workflow',
      name: 'Root workflow',
      steps: [rootStep],
      subWorkflows: [nestedWorkflow],
    } as const satisfies WorkflowDefinition<HostAuthoredStep>;

    const accepted = defineWorkflow(source);
    type InferenceAssertions = readonly [
      Assert<Equal<typeof accepted, typeof source>>,
      Assert<Equal<typeof accepted.steps[0]['data']['threshold'], 7>>,
      Assert<Equal<typeof accepted.steps[0]['customRenderer']['component'], 'host-card'>>,
      Assert<Equal<typeof accepted.subWorkflows[0]['steps'][0]['hostOnly']['mode'], 'nested'>>,
    ];
    const inferenceAssertions: InferenceAssertions = [true, true, true, true];

    expect(inferenceAssertions).toEqual([true, true, true, true]);
    expect(accepted.steps[0].customRenderer).toBe(rootStep.customRenderer);
    expect(accepted.subWorkflows[0].steps[0].hostOnly).toBe(nestedStep.hostOnly);

    interface HostStep extends WorkflowStep {
      readonly name: string;
      readonly hostOnly: { readonly mode: 'declared-interface' };
    }
    interface HostWorkflow {
      readonly name: string;
      readonly steps: readonly HostStep[];
      readonly subWorkflows: readonly HostWorkflow[];
      readonly hostConfig: { readonly layout: 'layered' };
    }
    const hostStep: HostStep = {
      name: 'Interface step',
      hostOnly: { mode: 'declared-interface' },
    };
    const hostSource: HostWorkflow = {
      name: 'Interface workflow',
      steps: [hostStep],
      subWorkflows: [],
      hostConfig: { layout: 'layered' },
    };

    const acceptedHost = defineWorkflow(hostSource);
    type HostInterfaceAssertions = readonly [
      Assert<Equal<typeof acceptedHost, HostWorkflow>>,
      Assert<Equal<typeof acceptedHost.steps[number]['hostOnly']['mode'], 'declared-interface'>>,
      Assert<Equal<typeof acceptedHost.hostConfig['layout'], 'layered'>>,
    ];
    const hostInterfaceAssertions: HostInterfaceAssertions = [true, true, true];

    expect(hostInterfaceAssertions).toEqual([true, true, true]);
    expect(acceptedHost).toBe(hostSource);
    expect(acceptedHost.steps[0]).toBe(hostStep);
  });

  it('returns every source object by reference without reading, cloning, freezing, or deriving routes (AC-3)', () => {
    const rootStep = {
      name: 'Source step',
      next: { if: 'opaque expression', then: 'target-a', else: 'target-b' },
    } as const satisfies HostAuthoredStep;
    const nestedStep: HostAuthoredStep & { readonly name: 'Nested source step' } = {
      name: 'Nested source step',
    };
    const nestedWorkflow = {
      name: 'Nested source workflow',
      steps: [nestedStep],
    } as const satisfies WorkflowDefinition<HostAuthoredStep>;
    const source = {
      name: 'Source workflow',
      steps: [rootStep],
      subWorkflows: [nestedWorkflow],
    } as const satisfies WorkflowDefinition<HostAuthoredStep>;
    const sourceKeys = Reflect.ownKeys(source);
    const stepKeys = Reflect.ownKeys(rootStep);

    const accepted = defineWorkflow(source);

    expect(accepted).toBe(source);
    expect(accepted.steps).toBe(source.steps);
    expect(accepted.steps[0]).toBe(rootStep);
    expect(accepted.steps[0].next).toBe(rootStep.next);
    expect(accepted.subWorkflows).toBe(source.subWorkflows);
    expect(accepted.subWorkflows[0]).toBe(nestedWorkflow);
    expect(accepted.subWorkflows[0].steps).toBe(nestedWorkflow.steps);
    expect(accepted.subWorkflows[0].steps[0]).toBe(nestedStep);
    expect(Reflect.ownKeys(source)).toEqual(sourceKeys);
    expect(Reflect.ownKeys(rootStep)).toEqual(stepKeys);
    expect('nodes' in accepted).toBe(false);
    expect('edges' in accepted).toBe(false);
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(rootStep)).toBe(false);

    let interactions = 0;
    const opaqueTarget = { name: 'Unread workflow', steps: [] } as const satisfies WorkflowDefinition;
    const unreadable = new Proxy(opaqueTarget, {
      get: () => {
        interactions += 1;
        throw new Error('defineWorkflow must not read source properties');
      },
      has: () => {
        interactions += 1;
        throw new Error('defineWorkflow must not inspect source properties');
      },
      ownKeys: () => {
        interactions += 1;
        throw new Error('defineWorkflow must not enumerate source properties');
      },
      getOwnPropertyDescriptor: () => {
        interactions += 1;
        throw new Error('defineWorkflow must not inspect source descriptors');
      },
      preventExtensions: () => {
        interactions += 1;
        throw new Error('defineWorkflow must not freeze source objects');
      },
    });

    const acceptedUnreadable = defineWorkflow(unreadable);
    expect(acceptedUnreadable).toBe(unreadable);
    expect(interactions).toBe(0);
    expect(Object.isFrozen(opaqueTarget)).toBe(false);
    expect(Object.isExtensible(opaqueTarget)).toBe(true);
  });
});
