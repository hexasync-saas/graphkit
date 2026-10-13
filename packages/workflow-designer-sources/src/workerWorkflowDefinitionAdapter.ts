import type {
  WorkflowDefinition,
  WorkflowRoutingDiagnostic,
  WorkflowStep,
} from '@beehexa/workflow-designer-model';

export interface WorkerStageCatalogBindings {
  readonly stagesPresent: (collection: string, component: Record<string, unknown>) => readonly {
    readonly key: string; readonly label: string;
  }[];
}

type SourceRow = Readonly<Record<string, unknown>>;

export interface WorkerWorkflowDefinitionAdapterInput {
  readonly collection: string;
  readonly bindings: WorkerStageCatalogBindings;
  readonly component: SourceRow;
  readonly componentId?: string;
}

export interface WorkerWorkflowDefinitionAdapterResult {
  readonly workflows: readonly WorkflowDefinition<WorkflowStep>[];
  readonly diagnostics: readonly WorkflowRoutingDiagnostic[];
}

const identityOf = (step: SourceRow): string | undefined => {
  const value = step.id ?? step.key;
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
};

const isEntry = (step: SourceRow): boolean =>
  step.rootStep === true || step.rootStep === 'true' || step.root === true || step.root === 'true';

/**
 * Projects every real worker stage into the current workflow contract while
 * retaining each authored step object as the exact source step.
 */
export const adaptWorkerWorkflowDefinitions = (
  input: WorkerWorkflowDefinitionAdapterInput,
): WorkerWorkflowDefinitionAdapterResult => {
  const componentIdentity = typeof input.componentId === 'string' && input.componentId.trim().length > 0
    ? input.componentId
    : typeof input.component.id === 'string' && input.component.id.trim().length > 0
      ? input.component.id
      : input.collection;
  const workflows: WorkflowDefinition<WorkflowStep>[] = [];
  const diagnostics: WorkflowRoutingDiagnostic[] = [];

  for (const stage of input.bindings.stagesPresent(input.collection, input.component as Record<string, unknown>)) {
    const sourceSteps = input.component[stage.key] as readonly unknown[];
    const steps = sourceSteps.filter((candidate): candidate is SourceRow =>
      candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate));
    const entryCandidates = steps.filter(isEntry).map(identityOf).filter((value): value is string => value !== undefined);
    const fallback = steps.map(identityOf).find((value): value is string => value !== undefined);
    const entryStepIdentity = entryCandidates[0] ?? fallback;
    const workflowPath = [componentIdentity, stage.key];

    if (entryCandidates.length > 1) {
      diagnostics.push({
        id: JSON.stringify(['WORKER_MULTIPLE_ENTRIES_COMPATIBILITY', workflowPath]),
        code: 'WORKER_MULTIPLE_ENTRIES_COMPATIBILITY',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: 'Worker stage declares multiple entry steps; the first authored entry is used by the single-entry workflow contract.',
        safeDetails: { entryCount: entryCandidates.length },
      });
    } else if (entryCandidates.length === 0 && entryStepIdentity !== undefined) {
      diagnostics.push({
        id: JSON.stringify(['WORKER_ENTRY_FALLBACK', workflowPath]),
        code: 'WORKER_ENTRY_FALLBACK',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: 'Worker stage has no authored entry marker; the first identified step is used.',
      });
    }

    workflows.push({
      id: `${componentIdentity}:${stage.key}`,
      name: `${componentIdentity} ${stage.label}`,
      routingFamily: 'legacy-worker',
      steps: steps as readonly WorkflowStep[],
      ...(entryStepIdentity === undefined ? {} : { entryStepIdentity }),
    });
  }

  return Object.freeze({
    workflows: Object.freeze(workflows),
    diagnostics: Object.freeze(diagnostics.map(diagnostic => Object.freeze(diagnostic))),
  });
};
