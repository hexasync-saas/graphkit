import type {
  WorkflowDefinition,
  WorkflowRoutingDiagnostic,
  WorkflowStep,
} from '@beehexa/workflow-designer-model';

export interface FrontendWorkflowCatalogBindings {
  readonly workflowsPresent: (document: Record<string, unknown>) => readonly string[];
  readonly FRONTEND_WORKFLOW_TITLES: Readonly<Record<string, string>>;
}

type SourceRow = Readonly<Record<string, unknown>>;

export interface FrontendWorkflowDefinitionAdapterInput {
  readonly surface: 'connector' | 'template';
  readonly bindings: FrontendWorkflowCatalogBindings;
  readonly document: SourceRow;
  readonly documentId?: string;
}

export interface FrontendWorkflowDefinitionAdapterResult {
  readonly workflows: readonly WorkflowDefinition<WorkflowStep>[];
  readonly diagnostics: readonly WorkflowRoutingDiagnostic[];
}

const identityOf = (step: SourceRow): string | undefined => {
  const value = step.id ?? step.key;
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
};

const workflowKeysFor = (
  surface: FrontendWorkflowDefinitionAdapterInput['surface'],
  document: SourceRow,
  bindings: FrontendWorkflowCatalogBindings,
): readonly string[] => bindings.workflowsPresent(
  document as Record<string, unknown>,
).filter(key => surface === 'connector' ? key !== 'creationSteps' : key === 'creationSteps');

/**
 * Adapts Dashboard/frontend workflow fields without cloning or annotating their
 * authored steps. Compatibility entry spellings are selected on the wrapper.
 */
export const adaptFrontendWorkflowDefinitions = (
  input: FrontendWorkflowDefinitionAdapterInput,
): FrontendWorkflowDefinitionAdapterResult => {
  const documentIdentity = typeof input.documentId === 'string' && input.documentId.trim().length > 0
    ? input.documentId
    : typeof input.document.id === 'string' && input.document.id.trim().length > 0
      ? input.document.id
      : input.surface;
  const workflows: WorkflowDefinition<WorkflowStep>[] = [];
  const diagnostics: WorkflowRoutingDiagnostic[] = [];

  for (const workflowKey of workflowKeysFor(input.surface, input.document, input.bindings)) {
    const sourceSteps = input.document[workflowKey] as readonly unknown[];
    const steps = sourceSteps.filter((candidate): candidate is SourceRow =>
      candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate));
    const roots = steps.filter(step => step.root === true || step.root === 'true');
    const rootIdentities = roots.map(identityOf).filter((value): value is string => value !== undefined);
    const fallback = steps.map(identityOf).find((value): value is string => value !== undefined);
    const entryStepIdentity = rootIdentities[0] ?? fallback;
    const workflowPath = [`${documentIdentity}:${workflowKey}`];

    if (roots.some(step => step.root === 'true')) {
      diagnostics.push({
        id: JSON.stringify(['FRONTEND_STRING_ROOT_COMPATIBILITY', workflowPath]),
        code: 'FRONTEND_STRING_ROOT_COMPATIBILITY',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: "Dashboard/frontend string root 'true' is accepted for compatibility.",
      });
    }
    if (rootIdentities.length > 1) {
      diagnostics.push({
        id: JSON.stringify(['FRONTEND_MULTIPLE_ROOTS_COMPATIBILITY', workflowPath]),
        code: 'FRONTEND_MULTIPLE_ROOTS_COMPATIBILITY',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: 'Dashboard/frontend workflow declares multiple direct entries; the first authored root is used by the single-entry workflow contract.',
        safeDetails: { entryCount: rootIdentities.length },
      });
    } else if (rootIdentities.length === 0 && entryStepIdentity !== undefined) {
      diagnostics.push({
        id: JSON.stringify(['FRONTEND_ENTRY_FALLBACK', workflowPath]),
        code: 'FRONTEND_ENTRY_FALLBACK',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: 'Dashboard/frontend workflow has no root marker; the first identified step is used.',
      });
    }

    workflows.push({
      id: `${documentIdentity}:${workflowKey}`,
      name: input.bindings.FRONTEND_WORKFLOW_TITLES[workflowKey],
      routingFamily: 'dashboard-frontend',
      steps: steps as readonly WorkflowStep[],
      ...(entryStepIdentity === undefined ? {} : { entryStepIdentity }),
    });
  }

  return Object.freeze({
    workflows: Object.freeze(workflows),
    diagnostics: Object.freeze(diagnostics.map(diagnostic => Object.freeze(diagnostic))),
  });
};
