// @vitest-environment jsdom
/// <reference lib="dom" />

import {
  defineWorkflowInteractionHandlers,
  resolveBuiltInDesignerTheme,
  type WorkflowDefinition,
  type WorkflowNodeClickInteractionContext,
  type WorkflowRoutingOptions,
} from '@beehexa/workflow-designer-core';
import { describe, expect, it } from 'vitest';
import {
  REAL_WORKFLOW_FIXTURES,
  runWorkflowFixture,
  type RealWorkflowFixture,
  type RunWorkflowFixtureOptions,
  type WorkflowFixtureRunResult,
} from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type SourceFixture = Omit<RealWorkflowFixture, 'id' | 'dialect' | 'source'> & Readonly<{
  id: string;
  dialect: string;
  source: Row;
}>;

type SourceAdapterDiagnostic = Readonly<{
  id: string;
  code: string;
  workflowPath: readonly string[];
  sourceStepIdentity?: string;
  sourcePath?: readonly string[];
  safeMessage: string;
  safeDetails?: Readonly<Record<string, unknown>>;
}>;

type OptionalSourceAdapterResult = Readonly<{
  workflow: WorkflowDefinition;
  routingOptions: WorkflowRoutingOptions;
  diagnostics: readonly SourceAdapterDiagnostic[];
}>;

type OptionalSourceAdapter = (
  fixture: SourceFixture,
) => OptionalSourceAdapterResult;

type OptionalSourceAdapterRunOptions = Readonly<{
  theme: typeof theme;
  sourceAdapter?: OptionalSourceAdapter;
  interactions?: RunWorkflowFixtureOptions['interactions'];
}>;

type RunWorkflowSource = (
  fixture: SourceFixture,
  options: OptionalSourceAdapterRunOptions,
) => Promise<WorkflowFixtureRunResult>;

const theme = resolveBuiltInDesignerTheme('light');
const pluginStart = Object.freeze({
  id: 'PLUGIN_START',
  type: 'start',
  rootStep: true,
  next: 'PLUGIN_TASK',
});
const pluginTask = Object.freeze({
  id: 'PLUGIN_TASK',
  type: 'task',
});
const pluginWorkflow: WorkflowDefinition = Object.freeze({
  name: 'caller-owned-plugin-workflow',
  steps: Object.freeze([pluginStart, pluginTask]),
});
const pluginDiagnostic = Object.freeze({
  id: 'caller-owned-adapter-notice',
  code: 'CALLER_OWNED_ADAPTER_NOTICE',
  workflowPath: Object.freeze(['caller-owned-plugin-workflow']),
  sourceStepIdentity: 'PLUGIN_START',
  sourcePath: Object.freeze(['steps', '0']),
  safeMessage: 'The caller-owned source adapter projected this workflow.',
  safeDetails: Object.freeze({
    adapter: 'caller-owned',
    context: Object.freeze({
      attempt: 1,
      tags: Object.freeze(['opt-in']),
    }),
  }),
});
const genericFixture: SourceFixture = Object.freeze({
  id: 'caller-generic',
  dialect: 'generic',
  source: pluginWorkflow as unknown as Row,
  parityExpected: Object.freeze({
    nodes: Object.freeze([]),
    routes: Object.freeze([]),
  }),
});
const unsupportedFixture: SourceFixture = Object.freeze({
  ...genericFixture,
  id: 'partner-workflow',
  dialect: 'partner-v2',
});
const runWorkflowSource = runWorkflowFixture as unknown as RunWorkflowSource;

const fixture = (id: RealWorkflowFixture['id']): RealWorkflowFixture => {
  const value = REAL_WORKFLOW_FIXTURES.find(candidate => candidate.id === id);
  if (value === undefined) throw new TypeError(`Missing real workflow fixture '${id}'.`);
  return value;
};

describe('optional playground source adapter (Story 9.1)', () => {
  it('keeps generic workflow input usable when an explicitly supplied adapter converts an opted-in dialect', async () => {
    const legacyFixture = fixture('legacy-worker');
    const options: OptionalSourceAdapterRunOptions = {
      theme,
      sourceAdapter: () => ({
        workflow: pluginWorkflow,
        routingOptions: {},
        diagnostics: [pluginDiagnostic],
      }),
    };

    const result = await runWorkflowSource(legacyFixture, options);

    const route = result.routing.routes.find(candidate =>
      candidate.sourceStepIdentity === pluginStart.id
      && candidate.targetIdentity === pluginTask.id);
    expect(route, 'the explicit adapter output must drive routing').toEqual(expect.objectContaining({
      routeFamily: 'next',
      role: 'next',
      sourceStep: pluginStart,
      sourceStepIdentity: pluginStart.id,
      targetIdentity: pluginTask.id,
    }));
    expect(result.workflow, 'the fallback identity is part of the canonical workflow result')
      .toEqual({ ...pluginWorkflow, id: legacyFixture.id });
    expect(result.workflow).not.toBe(pluginWorkflow);

    const startNode = result.scene.nodes.find(candidate => candidate.sourceStep === pluginStart);
    const taskNode = result.scene.nodes.find(candidate => candidate.sourceStep === pluginTask);
    expect(startNode?.sourceStep, 'the scene retains the exact caller-owned entry step').toBe(pluginStart);
    expect(taskNode?.sourceStep, 'the scene retains the exact caller-owned task step').toBe(pluginTask);

    const startLayout = result.layout.nodes.find(candidate => candidate.id === startNode?.id);
    const taskLayout = result.layout.nodes.find(candidate => candidate.id === taskNode?.id);
    expect(startLayout, 'the adapter-selected entry is laid out').toBeDefined();
    expect(taskLayout, 'the adapter-selected target is laid out').toBeDefined();
    expect(startLayout!.bounds.x, 'entry-directed layout places the start before its target')
      .toBeLessThan(taskLayout!.bounds.x);

    expect(result.scene.diagnostics).toContainEqual(expect.objectContaining({
      code: pluginDiagnostic.code,
      severity: 'warning',
      phase: 'workflow',
      workflowPath: pluginDiagnostic.workflowPath,
      sourceStepIdentity: pluginDiagnostic.sourceStepIdentity,
      sourcePath: pluginDiagnostic.sourcePath,
      safeMessage: pluginDiagnostic.safeMessage,
      safeDetails: pluginDiagnostic.safeDetails,
    }));
    const projectedDetails = result.scene.diagnostics[0]?.safeDetails;
    expect(projectedDetails).not.toBe(pluginDiagnostic.safeDetails);
    expect(projectedDetails?.context).not.toBe(pluginDiagnostic.safeDetails.context);
    expect(Object.isFrozen(projectedDetails)).toBe(true);
    expect(Object.isFrozen(projectedDetails?.context)).toBe(true);
    expect(Object.isFrozen((projectedDetails?.context as Row).tags)).toBe(true);

    const nodeContexts: WorkflowNodeClickInteractionContext[] = [];
    const interactionResult = await runWorkflowSource(legacyFixture, {
      ...options,
      interactions: {
        handlers: defineWorkflowInteractionHandlers({
          nodeClick: context => {
            nodeContexts.push(context);
            return Object.freeze({ handled: true });
          },
        }),
        requests: [{
          kind: 'nodeClick',
          identity: {
            kind: 'node',
            workflowPath: startNode!.workflowPath,
            id: startNode!.id,
          },
        }],
      },
    });
    expect(nodeContexts[0]?.sourceWorkflow).toBe(interactionResult.workflow);
    expect(nodeContexts[0]?.sourceWorkflow.id).toBe(legacyFixture.id);
    expect(interactionResult.interactions.results).toEqual([{
      handled: true,
      value: { handled: true },
    }]);
  });

  it('lets an explicitly supplied adapter override the generic dialect', async () => {
    let calls = 0;
    const result = await runWorkflowSource(genericFixture, {
      theme,
      sourceAdapter: fixtureInput => {
        calls += 1;
        expect(fixtureInput).toBe(genericFixture);
        return {
          workflow: pluginWorkflow,
          routingOptions: {},
          diagnostics: [pluginDiagnostic],
        };
      },
    });

    expect(calls).toBe(1);
    expect(result.workflow.id).toBe(genericFixture.id);
    expect(result.scene.diagnostics).toContainEqual(expect.objectContaining({
      code: pluginDiagnostic.code,
    }));
  });

  it('rejects non-JSON values nested in source-adapter diagnostic safeDetails', async () => {
    const legacyFixture = fixture('legacy-worker');
    const unsafeDiagnostic = Object.freeze({
      ...pluginDiagnostic,
      safeDetails: Object.freeze({
        adapter: 'caller-owned',
        nested: Object.freeze({ callback: () => undefined }),
      }),
    });

    await expect(runWorkflowSource(legacyFixture, {
      theme,
      sourceAdapter: () => ({
        workflow: pluginWorkflow,
        routingOptions: {},
        diagnostics: [unsafeDiagnostic],
      }),
    })).rejects.toThrow(/safeDetails.*nested.*callback.*JSON/u);
  });

  it('keeps generic input generic and requires an explicit adapter for every unsupported dialect', async () => {
    const generic = await runWorkflowSource(genericFixture, { theme });
    const genericRoute = generic.routing.routes.find(candidate =>
      candidate.sourceStep === pluginStart);
    expect(genericRoute, 'generic input uses only the standard generic route reader')
      .toEqual(expect.objectContaining({
        routeFamily: 'next',
        sourceStepIdentity: pluginStart.id,
        targetIdentity: pluginTask.id,
      }));
    expect(generic.routing.readerSelections).toEqual([]);
    expect(generic.scene.nodes.find(candidate => candidate.sourceStep === pluginStart))
      .toBeDefined();

    const error = await runWorkflowSource(unsupportedFixture, { theme }).then(
      () => undefined,
      reason => reason,
    );
    expect(error, 'an unsupported dialect must not fall through to implicit HexaSync conversion')
      .toBeInstanceOf(TypeError);
    expect((error as Error).message).toContain(unsupportedFixture.dialect);
    expect((error as Error).message).toMatch(/sourceAdapter/);
    expect((error as Error).message).toContain('@beehexa/workflow-designer-sources/hexasync');
  });
});
