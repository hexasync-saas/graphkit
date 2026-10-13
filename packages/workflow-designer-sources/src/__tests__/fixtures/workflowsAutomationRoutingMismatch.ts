/**
 * Frozen from workflows-automation workflowYaml.ts on 2026-09-18.
 * The serializer maps both step.routing and step.cases to top-level routing.
 * Keep this fixture immutable until a producer-side parity gate replaces it.
 */
export const WORKFLOWS_AUTOMATION_ROUTING_MISMATCH = {
  source: '/config/workspaces/workflows-automation/src/hexasync.workflows_automation.bff/ClientApp/src/lib/workflow/workflowYaml.ts',
  capturedAt: '2026-09-18',
  document: {
    name: 'wf',
    steps: [
      { key: 'SW', provider: 'switch', routing: { approved: 'END' } },
      { key: 'END', provider: 'task' },
    ],
  },
} as const;
