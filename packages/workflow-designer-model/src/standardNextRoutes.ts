import {
  appendPath, pathFrom, conditionsFrom, containsObject,
  type PathLink, type ConditionLink, type ObjectLink,
} from './routeProvenance.js';
import type {
  DerivedStandardNextRoute,
  ResolvedStep,
  ResolvedWorkflow,
  WorkflowStep,
} from './workflowDefinition.js';
import {
  readOwnDataProperty,
  type WorkflowCompileOptions,
  type WorkflowReadScope,
} from './workflowInputError.js';

type BranchRole = 'true' | 'false';

interface RouteWork {
  readonly value: unknown;
  readonly sourcePath: PathLink;
  readonly role: 'next' | BranchRole;
  readonly conditionTail?: ConditionLink;
  readonly ancestorTail?: ObjectLink;
}

interface SelectedArm {
  readonly value: unknown;
  readonly field: 'then' | 'success' | 'else' | 'failed';
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const looksLikeTemplate = (value: string): boolean =>
  /\{%[\s\S]*?%\}/.test(value) || /\{\{[\s\S]*?\}\}/.test(value);

const selectArm = (
  branch: Readonly<Record<string, unknown>>,
  canonical: 'then' | 'else',
  alias: 'success' | 'failed',
): SelectedArm => {
  const canonicalValue = branch[canonical];
  return canonicalValue === null || canonicalValue === undefined
    ? { value: branch[alias], field: alias }
    : { value: canonicalValue, field: canonical };
};

const routeId = (
  workflow: ResolvedWorkflow,
  step: ResolvedStep,
  sourcePath: readonly string[],
  targetOrExpression: string,
): string => JSON.stringify([
  workflow.path,
  step.identity,
  'next',
  sourcePath,
  targetOrExpression,
]);

const routeRole = (role: RouteWork['role']):
  | { readonly role: 'next'; readonly label?: never }
  | { readonly role: 'true'; readonly label: 'YES' }
  | { readonly role: 'false'; readonly label: 'NO' } => {
  if (role === 'next') return { role };
  return role === 'true' ? { role, label: 'YES' } : { role, label: 'NO' };
};

const deriveStepRoutes = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  step: ResolvedStep<TStep>,
  next: unknown,
  routes: DerivedStandardNextRoute<TStep>[],
): void => {
  const pending: RouteWork[] = [{
    value: next,
    sourcePath: { segment: 'next' },
    role: 'next',
  }];

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) continue;

    if (typeof current.value === 'string') {
      if (current.value.trim().length === 0) continue;

      const sourcePath = pathFrom(current.sourcePath);
      const conditions = conditionsFrom(current.conditionTail);
      const common = {
        id: routeId(workflow, step, sourcePath, current.value),
        workflowPath: workflow.path,
        sourceStep: step.source,
        sourceStepIdentity: step.identity,
        routeFamily: 'next' as const,
        ...routeRole(current.role),
        sourcePath,
        conditions,
      };
      routes.push(Object.freeze(looksLikeTemplate(current.value)
        ? { ...common, expression: current.value }
        : { ...common, targetIdentity: current.value }));
      continue;
    }

    if (!isRecord(current.value)) continue;
    if (containsObject(current.ancestorTail, current.value)) continue;

    const expression = current.value.if;
    const trueArm = selectArm(current.value, 'then', 'success');
    const falseArm = selectArm(current.value, 'else', 'failed');

    const conditionPath = appendPath(current.sourcePath, 'if');
    const ancestorTail: ObjectLink = { source: current.value, previous: current.ancestorTail };
    const condition = (
      outcome: boolean,
      label: 'YES' | 'NO',
    ): ConditionLink => ({
      source: current.value as Readonly<Record<string, unknown>>,
      expression,
      outcome,
      label,
      sourcePath: conditionPath,
      previous: current.conditionTail,
    });

    pending.push({
      value: falseArm.value,
      sourcePath: appendPath(current.sourcePath, falseArm.field),
      role: 'false',
      conditionTail: condition(false, 'NO'),
      ancestorTail,
    });
    pending.push({
      value: trueArm.value,
      sourcePath: appendPath(current.sourcePath, trueArm.field),
      role: 'true',
      conditionTail: condition(true, 'YES'),
      ancestorTail,
    });
  }
};

/** Derive every ordinary and nested conditional `next` leaf without evaluating expressions. */
export const deriveStandardNextRoutes = <TStep extends WorkflowStep>(
  resolvedWorkflow: ResolvedWorkflow<TStep>,
  options: WorkflowCompileOptions = {},
): readonly DerivedStandardNextRoute<TStep>[] => {
  const routes: DerivedStandardNextRoute<TStep>[] = [];
  const pending: Array<Readonly<{
    workflow: ResolvedWorkflow<TStep>;
    sourcePath: string;
  }>> = [{ workflow: resolvedWorkflow, sourcePath: '$' }];
  /**
   * ⛔ THE CYCLE GUARD ALL THREE SIBLING READERS HAVE, AND THIS ONE DID NOT.
   *
   * `hexasyncWorkflowsRoutes.ts`, `dashboardFrontendRoutes.ts` and `legacyWorkerControlRoutes.ts` each
   * carry this exact `entered` WeakSet, and each has a spec that pins a cyclic `subWorkflows` graph.
   * This reader shipped without it, so a `subWorkflows` edge reaching an ancestor grew `pending`
   * without bound — a hang, then an OOM, on host-supplied input. Its own spec exercises only a LINEAR
   * 20 000-deep chain, which is why nothing caught the missing adoption.
   */
  const entered = new WeakSet<object>();

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || entered.has(current.workflow)) continue;
    const { workflow, sourcePath } = current;
    entered.add(workflow);

    for (let index = 0; index < workflow.steps.length; index += 1) {
      const step = workflow.steps[index];
      if (step === undefined) continue;
      const scope: WorkflowReadScope = {
        workflowPath: workflow.path,
        workflowIdentity: workflow.identity,
        sourcePath: `${sourcePath}.steps[${index}]`,
        collectionIndex: index,
        stepIdentity: step.identity,
        options,
      };
      const next = readOwnDataProperty(step.source, 'next', scope).value;
      deriveStepRoutes(workflow, step, next, routes);
    }
    for (let index = workflow.subWorkflows.length - 1; index >= 0; index -= 1) {
      const child = workflow.subWorkflows[index];
      if (child !== undefined) {
        pending.push({
          workflow: child,
          sourcePath: `${sourcePath}.subWorkflows[${index}]`,
        });
      }
    }
  }

  return Object.freeze(routes);
};
