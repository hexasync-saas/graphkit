import { describe, expect, test } from 'vitest';
import {
  WORKFLOW_DESIGNER_COMPONENT_KEYS,
  WORKFLOW_DESIGNER_PROTOCOL_KEYS,
  evaluateWorkflowDesignerReleaseCohort,
  type WorkflowDesignerReleaseCohort,
} from '../releaseCohort.js';
import { WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC } from '../contracts.js';

const cohort = (): WorkflowDesignerReleaseCohort => ({
  components: Object.fromEntries(WORKFLOW_DESIGNER_COMPONENT_KEYS.map(key => [key, '1.0.0'])) as WorkflowDesignerReleaseCohort['components'],
  protocols: Object.fromEntries(WORKFLOW_DESIGNER_PROTOCOL_KEYS.map(key => [key, '1'])) as WorkflowDesignerReleaseCohort['protocols'],
  bomHash: 'sha256:fixture',
});

describe('extension cohort compatibility', () => {
  test('an identical cohort is compatible', () => {
    const status = evaluateWorkflowDesignerReleaseCohort({ expected: cohort(), actual: cohort() });
    expect(status.status).toBe('compatible');
    expect(status.diagnostics).toEqual([]);
  });

  test.each([...WORKFLOW_DESIGNER_COMPONENT_KEYS])('component %s drift fails closed and names the offender', key => {
    const actual = cohort();
    const status = evaluateWorkflowDesignerReleaseCohort({
      expected: cohort(), actual: { ...actual, components: { ...actual.components, [key]: 'drifted' } },
    });
    expect(status.status).toBe('incompatible');
    expect(status.diagnostics).toMatchObject([{
      code: WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC,
      safeDetails: { component: key, actualVersion: 'drifted' },
    }]);
    expect(status.diagnostics[0]!.safeDetails.protocol).toBeUndefined();
  });

  test.each([...WORKFLOW_DESIGNER_PROTOCOL_KEYS])('protocol %s drift fails closed and names the offender', key => {
    const actual = cohort();
    const status = evaluateWorkflowDesignerReleaseCohort({
      expected: cohort(), actual: { ...actual, protocols: { ...actual.protocols, [key]: 'drifted' } },
    });
    expect(status.status).toBe('incompatible');
    expect(status.diagnostics).toMatchObject([{
      code: WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC,
      safeDetails: { protocol: key, actualVersion: 'drifted' },
    }]);
    expect(status.diagnostics[0]!.safeDetails.component).toBeUndefined();
  });
});
