import { describe, expect, it } from 'vitest';
import { resolveWorkflowEntries, resolveWorkflowIdentities } from '@beehexa/workflow-designer-model';

import { adaptFrontendWorkflowDefinitions } from '../hexasync.js';
import { frontendBindings } from './sourceBindings.fixture.js';

describe('Dashboard/frontend current-workflow adapter', () => {
  it('diagnoses string and multiple roots without cloning source steps', () => {
    const first = { key: 'CALLBACK', root: 'true', next: 'REGISTER' };
    const second = { key: 'REGISTER', root: true };
    const source = { id: 'oauth', authorizationCallbackSteps: [first, second] };
    const adapted = adaptFrontendWorkflowDefinitions({ surface: 'connector', document: source, bindings: frontendBindings });
    const workflow = adapted.workflows[0]!;
    const identities = resolveWorkflowIdentities(workflow);

    expect(workflow.steps[0]).toBe(first);
    expect(workflow.steps[1]).toBe(second);
    expect(workflow.entryStepIdentity).toBe('CALLBACK');
    expect(adapted.diagnostics.map(diagnostic => diagnostic.code)).toEqual([
      'FRONTEND_STRING_ROOT_COMPATIBILITY',
      'FRONTEND_MULTIPLE_ROOTS_COMPATIBILITY',
    ]);
    expect(identities.ok).toBe(true);
    if (!identities.ok) throw new Error('Expected frontend identities to resolve.');
    expect(resolveWorkflowEntries(identities.value).entryStepIdentity).toBe('CALLBACK');
  });
});
