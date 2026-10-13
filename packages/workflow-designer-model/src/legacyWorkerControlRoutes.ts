import {
  appendPath, pathFrom, conditionsFrom, containsObject,
  type PathLink, type ConditionLink, type ObjectLink,
} from './routeProvenance.js';
import type {
  DerivedLegacyWorkerControlRoute,
  DerivedLegacyWorkerIfRoute,
  DerivedLegacyWorkerSwitchRoute,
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
type StepDataField = 'data' | 'input';

interface IfRouteWork {
  readonly value: unknown;
  readonly sourcePath: PathLink;
  readonly role: BranchRole;
  readonly conditionTail: ConditionLink;
  readonly ancestorTail: ObjectLink;
}

interface SelectedStepData {
  readonly field: StepDataField;
  readonly value: unknown;
}

const hasOwn = (source: object, field: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(source, field);

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const looksLikeTemplate = (value: string): boolean =>
  /\{%[\s\S]*?%\}/.test(value) || /\{\{[\s\S]*?\}\}/.test(value);

const routeId = (
  workflow: ResolvedWorkflow,
  step: ResolvedStep,
  routeFamily: 'legacy-worker-if' | 'legacy-worker-switch',
  sourcePath: readonly string[],
  targetOrExpression: string,
): string => JSON.stringify([
  workflow.path,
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

const deriveIfRoutes = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  selected: SelectedStepData,
  routes: DerivedLegacyWorkerControlRoute<TStep>[],
): void => {
  if (!isRecord(selected.value)) return;

  const root = selected.value;
  const rootPath: PathLink = { segment: selected.field };
  const rootConditionPath = appendPath(rootPath, 'if');
  const rootAncestor: ObjectLink = { source: root };
  const rootExpression = root.if;
  const pending: IfRouteWork[] = [];
  const pushBranch = (
    value: unknown,
    field: 'then' | 'else',
    role: BranchRole,
    conditionTail: ConditionLink,
    ancestorTail: ObjectLink,
    parentPath: PathLink,
  ): void => {
    pending.push({
      value,
      sourcePath: appendPath(parentPath, field),
      role,
      conditionTail,
      ancestorTail,
    });
  };
  const rootCondition = (
    outcome: boolean,
    label: BranchLabel,
  ): ConditionLink => ({
    source: root,
    expression: rootExpression,
    outcome,
    label,
    sourcePath: rootConditionPath,
  });

  pushBranch(root.else, 'else', 'false', rootCondition(false, 'NO'), rootAncestor, rootPath);
  pushBranch(root.then, 'then', 'true', rootCondition(true, 'YES'), rootAncestor, rootPath);

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) continue;

    if (typeof current.value === 'string') {
      if (current.value.trim().length === 0) continue;

      const sourcePath = pathFrom(current.sourcePath);
      const common = {
        id: routeId(workflow, step, 'legacy-worker-if', sourcePath, current.value),
        workflowPath,
        sourceStep: step.source,
        sourceStepIdentity: step.identity,
        sourceField: selected.field,
        sourcePath,
        routeFamily: 'legacy-worker-if' as const,
        ...ifRole(current.role),
        conditions: conditionsFrom(current.conditionTail),
      };
      routes.push(Object.freeze(looksLikeTemplate(current.value)
        ? { ...common, expression: current.value }
        : { ...common, targetIdentity: current.value }) as DerivedLegacyWorkerIfRoute<TStep>);
      continue;
    }

    if (!isRecord(current.value) || containsObject(current.ancestorTail, current.value)) continue;

    const branch = current.value;
    const ancestorTail: ObjectLink = { source: branch, previous: current.ancestorTail };
    const conditionPath = appendPath(current.sourcePath, 'if');
    const expression = branch.if;
    const condition = (
      outcome: boolean,
      label: BranchLabel,
    ): ConditionLink => ({
      source: branch,
      expression,
      outcome,
      label,
      sourcePath: conditionPath,
      previous: current.conditionTail,
    });

    pushBranch(
      branch.else,
      'else',
      'false',
      condition(false, 'NO'),
      ancestorTail,
      current.sourcePath,
    );
    pushBranch(
      branch.then,
      'then',
      'true',
      condition(true, 'YES'),
      ancestorTail,
      current.sourcePath,
    );
  }
};

const deriveSwitchRoutes = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  selected: SelectedStepData,
  routes: DerivedLegacyWorkerControlRoute<TStep>[],
): void => {
  if (!isRecord(selected.value)) return;

  for (const targetIdentity of Object.keys(selected.value)) {
    const caseSource = selected.value[targetIdentity];
    if (!isRecord(caseSource)) continue;

    const sourcePath = Object.freeze([selected.field, targetIdentity]);
    const rawPredicate = caseSource.if;
    const description = hasOwn(caseSource, 'description')
      ? { description: caseSource.description }
      : {};
    const route: DerivedLegacyWorkerSwitchRoute<TStep> = {
      id: routeId(
        workflow,
        step,
        'legacy-worker-switch',
        sourcePath,
        targetIdentity,
      ),
      workflowPath,
      sourceStep: step.source,
      sourceStepIdentity: step.identity,
      sourceField: selected.field,
      sourcePath,
      routeFamily: 'legacy-worker-switch',
      role: 'case',
      label: targetIdentity,
      targetIdentity,
      caseSource,
      rawPredicate,
      ...description,
      selectionConstraint: 'at-most-one-runtime-match',
    };
    routes.push(Object.freeze(route));
  }
};

/** Derive legacy IF and SWITCH possibilities without executing their predicates. */
export const deriveLegacyWorkerControlRoutes = <TStep extends WorkflowStep>(
  resolvedWorkflow: ResolvedWorkflow<TStep>,
  options: WorkflowCompileOptions = {},
): readonly DerivedLegacyWorkerControlRoute<TStep>[] => {
  const routes: DerivedLegacyWorkerControlRoute<TStep>[] = [];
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
      const provider = readOwnDataProperty(step.source, 'provider', scope).value;
      const discriminator = provider
        ?? readOwnDataProperty(step.source, 'displayType', scope).value;
      if (discriminator !== 'IF' && discriminator !== 'SWITCH') continue;

      const data = readOwnDataProperty(step.source, 'data', scope);
      const selected: SelectedStepData = data.present
        ? { field: 'data', value: data.value }
        : {
          field: 'input',
          value: readOwnDataProperty(step.source, 'input', scope).value,
        };
      if (discriminator === 'IF') {
        deriveIfRoutes(workflow, workflowPath, step, selected, routes);
      } else {
        deriveSwitchRoutes(workflow, workflowPath, step, selected, routes);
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
