import { describe, expect, it } from 'vitest';

import {
  deriveWorkflowRouting,
  resolveWorkflowEntries,
  resolveWorkflowIdentities,
  type WorkflowDefinition,
} from '../index.js';

describe('source-preserving dialect adapter seams', () => {
  it('honors an adapter-selected entry identity without adding fields to the source step', () => {
    const sourceStep = { key: 'ENTRY', root: 'true' };
    const workflow: WorkflowDefinition = {
      id: 'frontend',
      name: 'Frontend',
      entryStepIdentity: 'ENTRY',
      steps: [sourceStep],
    };
    const identities = resolveWorkflowIdentities(workflow);
    expect(identities.ok).toBe(true);
    if (!identities.ok) throw new Error('Expected adapter workflow identities to resolve.');

    const resolved = resolveWorkflowEntries(identities.value);
    expect(resolved.entryStepIdentity).toBe('ENTRY');
    expect(resolved.steps[0]?.source).toBe(sourceStep);
    expect(sourceStep).not.toHaveProperty('rootStep');
  });

  it('routes registry-classified vNext IF providers without rewriting their provider', () => {
    const decision = { key: 'DECIDE', provider: 'if', true: 'YES', false: 'NO' };
    const workflow: WorkflowDefinition = {
      id: 'vnext',
      name: 'vNext',
      routingFamily: 'hexasync-workflows',
      entryStepIdentity: 'DECIDE',
      steps: [decision, { key: 'YES' }, { key: 'NO' }],
    };
    const identities = resolveWorkflowIdentities(workflow);
    expect(identities.ok).toBe(true);
    if (!identities.ok) throw new Error('Expected vNext adapter identities to resolve.');
    const options = { providerRegistry: { if: { stepKind: 'if' } } };
    const resolved = resolveWorkflowEntries(identities.value, options);
    const routing = deriveWorkflowRouting(resolved, options);

    expect(routing.routes.map(route => route.role)).toEqual(['true', 'false']);
    expect(routing.routes.every(route => route.sourceStep === decision)).toBe(true);
    expect(decision.provider).toBe('if');
  });
});
