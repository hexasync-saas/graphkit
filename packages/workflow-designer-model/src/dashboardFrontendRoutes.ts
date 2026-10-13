import {
  appendPath, pathFrom, conditionsFrom, containsObject,
  type PathLink, type ConditionLink, type ObjectLink,
} from './routeProvenance.js';
import type {
  DerivedDashboardFrontendCancelRoute,
  DerivedDashboardFrontendIfRoute,
  DerivedDashboardFrontendRoute,
  DerivedDashboardFrontendSwitchCaseRoute,
  DerivedDashboardFrontendSwitchDefaultRoute,
  ResolvedStep,
  ResolvedWorkflow,
  WorkflowPath,
  WorkflowStep,
} from './workflowDefinition.js';
import {
  readOwnDataProperty,
  type WorkflowCompileOptions,
  type WorkflowReadScope,
} from './workflowInputError.js';

type BranchRole = 'true' | 'false';
type BranchLabel = ConditionLink['label'];
type FrontendRouteFamily = DerivedDashboardFrontendRoute['routeFamily'];

interface CancellationWork {
  readonly value: unknown;
  readonly sourcePath: PathLink;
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
  value.startsWith('jsonata::')
  || /\{%[\s\S]*?%\}/.test(value)
  || /\{\{[\s\S]*?\}\}/.test(value);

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
  workflowPath: WorkflowPath,
  step: ResolvedStep,
  routeFamily: FrontendRouteFamily,
  sourcePath: readonly string[],
  targetOrExpression: string,
): string => JSON.stringify([
  workflowPath,
  step.identity,
  routeFamily,
  sourcePath,
  targetOrExpression,
]);

const ifRole = (role: BranchRole):
  | { readonly role: 'true'; readonly label: 'YES' }
  | { readonly role: 'false'; readonly label: 'NO' } => role === 'true'
    ? { role, label: 'YES' }
    : { role, label: 'NO' };

const deriveCancellationRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  cancellation: unknown,
  routes: DerivedDashboardFrontendRoute<TStep>[],
): void => {
  const pending: CancellationWork[] = [{
    value: cancellation,
    sourcePath: { segment: 'onCancelled' },
  }];

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) continue;

    if (typeof current.value === 'string') {
      if (current.value.trim().length === 0) continue;

      const sourcePath = pathFrom(current.sourcePath);
      const common = {
        id: routeId(workflowPath, step, 'frontend-cancel', sourcePath, current.value),
        workflowPath,
        sourceStep: step.source,
        sourceStepIdentity: step.identity,
        sourcePath,
        routeFamily: 'frontend-cancel' as const,
        role: 'cancel' as const,
        label: 'Cancel' as const,
        conditions: conditionsFrom(current.conditionTail),
      };
      routes.push(Object.freeze(looksLikeTemplate(current.value)
        ? { ...common, expression: current.value }
        : { ...common, targetIdentity: current.value }) as DerivedDashboardFrontendCancelRoute<TStep>);
      continue;
    }

    if (!isRecord(current.value) || containsObject(current.ancestorTail, current.value)) continue;

    const branch = current.value;
    const ancestorTail: ObjectLink = {
      source: branch,
      ...(current.ancestorTail === undefined ? {} : { previous: current.ancestorTail }),
    };
    const conditionPath = appendPath(current.sourcePath, 'if');
    const expression = branch.if;
    const trueArm = selectArm(branch, 'then', 'success');
    const falseArm = selectArm(branch, 'else', 'failed');
    const condition = (
      outcome: boolean,
      label: BranchLabel,
    ): ConditionLink => ({
      source: branch,
      expression,
      outcome,
      label,
      sourcePath: conditionPath,
      ...(current.conditionTail === undefined ? {} : { previous: current.conditionTail }),
    });

    pending.push({
      value: falseArm.value,
      sourcePath: appendPath(current.sourcePath, falseArm.field),
      conditionTail: condition(false, 'NO'),
      ancestorTail,
    });
    pending.push({
      value: trueArm.value,
      sourcePath: appendPath(current.sourcePath, trueArm.field),
      conditionTail: condition(true, 'YES'),
      ancestorTail,
    });
  }
};

const deriveIfRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  metadata: Readonly<Record<string, unknown>>,
  routes: DerivedDashboardFrontendRoute<TStep>[],
): void => {
  const expression = metadata.condition;
  const conditionPath = Object.freeze(['metadata', 'condition']);
  const candidates = [
    { role: 'true' as const, field: 'then' as const, value: metadata.then },
    { role: 'false' as const, field: 'else' as const, value: metadata.else },
  ];

  for (const candidate of candidates) {
    if (typeof candidate.value !== 'string' || candidate.value.trim().length === 0) continue;

    const sourcePath = Object.freeze(['metadata', candidate.field]);
    const condition = Object.freeze({
      source: metadata,
      expression,
      outcome: candidate.role === 'true',
      label: candidate.role === 'true' ? 'YES' as const : 'NO' as const,
      sourcePath: conditionPath,
    });
    const route: DerivedDashboardFrontendIfRoute<TStep> = {
      id: routeId(workflowPath, step, 'frontend-if', sourcePath, candidate.value),
      workflowPath,
      sourceStep: step.source,
      sourceStepIdentity: step.identity,
      sourcePath,
      routeFamily: 'frontend-if',
      sourceMetadata: metadata,
      ...ifRole(candidate.role),
      targetIdentity: candidate.value,
      conditions: Object.freeze([condition]),
    };
    routes.push(Object.freeze(route));
  }
};

const deriveSwitchRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  metadata: Readonly<Record<string, unknown>>,
  routes: DerivedDashboardFrontendRoute<TStep>[],
): void => {
  const expression = metadata.expression;
  const cases = metadata.cases;

  if (isRecord(cases)) {
    for (const label of Object.keys(cases)) {
      const targetIdentity = cases[label];
      if (typeof targetIdentity !== 'string' || targetIdentity.trim().length === 0) continue;

      const sourcePath = Object.freeze(['metadata', 'cases', label]);
      const route: DerivedDashboardFrontendSwitchCaseRoute<TStep> = {
        id: routeId(workflowPath, step, 'frontend-switch', sourcePath, targetIdentity),
        workflowPath,
        sourceStep: step.source,
        sourceStepIdentity: step.identity,
        sourcePath,
        routeFamily: 'frontend-switch',
        role: 'case',
        label,
        targetIdentity,
        sourceMetadata: metadata,
        sourceCases: cases,
        expression,
      };
      routes.push(Object.freeze(route));
    }
  }

  const targetIdentity = metadata.default;
  if (typeof targetIdentity !== 'string' || targetIdentity.trim().length === 0) return;

  const sourcePath = Object.freeze(['metadata', 'default']);
  const route: DerivedDashboardFrontendSwitchDefaultRoute<TStep> = {
    id: routeId(workflowPath, step, 'frontend-switch', sourcePath, targetIdentity),
    workflowPath,
    sourceStep: step.source,
    sourceStepIdentity: step.identity,
    sourcePath,
    routeFamily: 'frontend-switch',
    role: 'default',
    label: 'default',
    targetIdentity,
    sourceMetadata: metadata,
    expression,
  };
  routes.push(Object.freeze(route));
};

/** Derive Dashboard cancellation and metadata decision routes without executing source values. */
export const deriveDashboardFrontendRoutes = <TStep extends WorkflowStep>(
  resolvedWorkflow: ResolvedWorkflow<TStep>,
  options: WorkflowCompileOptions = {},
): readonly DerivedDashboardFrontendRoute<TStep>[] => {
  const routes: DerivedDashboardFrontendRoute<TStep>[] = [];
  const pending: Array<Readonly<{
    workflow: ResolvedWorkflow<TStep>;
    sourcePath: string;
  }>> = [{ workflow: resolvedWorkflow, sourcePath: '$' }];
  const entered = new WeakSet<object>();

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || entered.has(current.workflow)) continue;
    const { workflow, sourcePath } = current;
    entered.add(workflow);

    const workflowPath = Object.freeze([...workflow.path]);
    for (let index = 0; index < workflow.steps.length; index += 1) {
      const step = workflow.steps[index];
      if (step === undefined) continue;
      const scope: WorkflowReadScope = {
        workflowPath,
        workflowIdentity: workflow.identity,
        sourcePath: `${sourcePath}.steps[${index}]`,
        collectionIndex: index,
        stepIdentity: step.identity,
        options,
      };
      const cancellation = readOwnDataProperty(step.source, 'onCancelled', scope).value;
      deriveCancellationRoutes(workflowPath, step, cancellation, routes);

      const discriminator = readOwnDataProperty(step.source, 'type', scope).value;
      if (discriminator !== 'IF' && discriminator !== 'SWITCH') continue;

      const metadata = readOwnDataProperty(step.source, 'metadata', scope).value;
      if (!isRecord(metadata)) continue;

      if (discriminator === 'IF') {
        deriveIfRoutes(workflowPath, step, metadata, routes);
      } else {
        deriveSwitchRoutes(workflowPath, step, metadata, routes);
      }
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
