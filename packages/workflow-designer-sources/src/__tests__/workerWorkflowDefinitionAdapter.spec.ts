import { describe, expect, it } from 'vitest';
import { resolveWorkflowEntries, resolveWorkflowIdentities } from '@beehexa/workflow-designer-model';

import { adaptWorkerWorkflowDefinitions } from '../hexasync.js';
import { workerBindings } from './sourceBindings.fixture.js';

describe('worker current-workflow adapter', () => {
  it('selects compatibility entries on wrappers while retaining exact authored steps', () => {
    const first = { key: 'FIRST', next: 'ENTRY' };
    const entry = { key: 'ENTRY', rootStep: 'true' };
    const source = { id: 'worker', pullSteps: [first, entry] };
    const adapted = adaptWorkerWorkflowDefinitions({ collection: 'pullers', component: source, bindings: workerBindings });
    const workflow = adapted.workflows[0]!;
    const identities = resolveWorkflowIdentities(workflow);

    expect(workflow.steps).toEqual([first, entry]);
    expect(workflow.steps[0]).toBe(first);
    expect(workflow.steps[1]).toBe(entry);
    expect(workflow.entryStepIdentity).toBe('ENTRY');
    expect(identities.ok).toBe(true);
    if (!identities.ok) throw new Error('Expected worker identities to resolve.');
    expect(resolveWorkflowEntries(identities.value).entryStepIdentity).toBe('ENTRY');
  });
});
