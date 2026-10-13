import { describe, expect, it } from 'vitest';
import {
  deriveWorkflowRouting,
  resolveWorkflowEntries,
  resolveWorkflowIdentities,
} from '@beehexa/workflow-designer-model';

import { adaptVnextWorkflowDefinition } from '../hexasync.js';
import { WORKFLOWS_AUTOMATION_ROUTING_MISMATCH } from './fixtures/workflowsAutomationRoutingMismatch.js';
import { identityBindings } from './sourceBindings.fixture.js';

const metadata = [
  { providerId: 'start', stepKind: 'start' },
  { providerId: 'task', stepKind: 'task' },
  { providerId: 'if', stepKind: 'decision', routeKeys: ['true', 'false'] },
  { providerId: 'switch', stepKind: 'decision' },
] as const;

describe('hexasync.workflows current-workflow adapter', () => {
  it('uses registry semantics for entry and decisions while preserving exact sources', () => {
    const start = { key: 'START', provider: 'start', next: 'DECIDE' };
    const decision = { key: 'DECIDE', provider: 'if', true: 'YES', false: 'NO' };
    const source = { name: 'registry-workflow', steps: [start, decision, { key: 'YES', provider: 'task' }, { key: 'NO', provider: 'task' }] };
    const adapted = adaptVnextWorkflowDefinition({ workflow: source, metadata, bindings: identityBindings });
    const identities = resolveWorkflowIdentities(adapted.workflow);

    expect(adapted.workflow.steps[0]).toBe(start);
    expect(adapted.workflow.steps[1]).toBe(decision);
    expect(identities.ok).toBe(true);
    if (!identities.ok) throw new Error('Expected vNext identities to resolve.');
    const entries = resolveWorkflowEntries(identities.value, adapted.routingOptions);
    const routing = deriveWorkflowRouting(entries, adapted.routingOptions);
    expect(entries.entryStepIdentity).toBe('START');
    expect(routing.routes.filter(route => route.sourceStep === decision).map(route => route.role)).toEqual(['true', 'false']);
  });

  it('keeps first registry semantics and id-before-key identity for conflicting duplicate providers', () => {
    const start = { id: 'START_ID', key: 'START_KEY', provider: 'start', next: 'DECIDE_ID' };
    const decision = { id: 'DECIDE_ID', key: 'DECIDE_KEY', provider: 'if', true: 'YES', false: 'NO' };
    const duplicateMetadata = [
      { providerId: 'start', stepKind: 'start' },
      { providerId: 'start', stepKind: 'task' },
      { providerId: 'if', stepKind: 'decision', routeKeys: ['true', 'false'] },
      { providerId: 'if', stepKind: 'task' },
      { providerId: 'task', stepKind: 'task' },
    ] as const;
    const adapted = adaptVnextWorkflowDefinition({
      bindings: identityBindings,
      workflow: {
        name: 'duplicates',
        steps: [start, decision, { id: 'YES', provider: 'task' }, { id: 'NO', provider: 'task' }],
      },
      metadata: duplicateMetadata,
    });
    const identities = resolveWorkflowIdentities(adapted.workflow);
    expect(identities.ok).toBe(true);
    if (!identities.ok) throw new Error('Expected duplicate-provider identities to resolve.');
    const entries = resolveWorkflowEntries(identities.value, adapted.routingOptions);
    const routing = deriveWorkflowRouting(entries, adapted.routingOptions);

    expect(adapted.diagnostics.filter(diagnostic =>
      diagnostic.code === 'VNEXT_DUPLICATE_PROVIDER_COMPATIBILITY')).toHaveLength(2);
    expect(entries.entryStepIdentity).toBe('START_ID');
    expect(routing.routes.filter(route => route.sourceStep === decision).map(route => route.role))
      .toEqual(['true', 'false']);
  });

  it('retains the captured producer routing mismatch as an explicit compatibility diagnostic', () => {
    const adapted = adaptVnextWorkflowDefinition({
      bindings: identityBindings,
      workflow: WORKFLOWS_AUTOMATION_ROUTING_MISMATCH.document,
      metadata,
    });
    expect(adapted.diagnostics).toContainEqual(expect.objectContaining({
      code: 'VNEXT_ROUTING_FIELD_UNSUPPORTED',
      sourcePath: ['routing'],
    }));
  });
});
