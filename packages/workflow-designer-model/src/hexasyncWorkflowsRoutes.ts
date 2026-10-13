import type {
  DerivedHexasyncWorkflowsFailureRoute,
  DerivedHexasyncWorkflowsIfRoute,
  DerivedHexasyncWorkflowsInlineDefaultRoute,
  DerivedHexasyncWorkflowsInlineRoute,
  DerivedHexasyncWorkflowsRoute,
  DerivedHexasyncWorkflowsStaticNextRoute,
  DerivedHexasyncWorkflowsSwitchCaseRoute,
  DerivedHexasyncWorkflowsSwitchDefaultRoute,
  ResolvedStep,
  ResolvedWorkflow,
  WorkflowPath,
  WorkflowRoutingOptions,
  WorkflowProviderRegistry,
  WorkflowStep,
} from './workflowDefinition.js';
import {
  readOwnDataProperty,
  type WorkflowReadScope,
} from './workflowInputError.js';

type RouteFamily = DerivedHexasyncWorkflowsRoute['routeFamily'];
type RouteRole = DerivedHexasyncWorkflowsRoute['role'];

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isTarget = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const registryStepKind = (
  provider: unknown,
  options: Readonly<{ readonly providerRegistry?: WorkflowProviderRegistry }>,
): string | undefined => {
  if (typeof provider !== 'string' || options.providerRegistry === undefined) return undefined;
  const metadata = Object.prototype.hasOwnProperty.call(options.providerRegistry, provider)
    ? options.providerRegistry[provider]
    : undefined;
  return typeof metadata?.stepKind === 'string' ? metadata.stepKind : undefined;
};

const frozenPath = (...segments: string[]): readonly string[] => Object.freeze(segments);

const routeId = (
  workflowPath: WorkflowPath,
  step: ResolvedStep,
  routeFamily: RouteFamily,
  sourcePath: readonly string[],
  role: RouteRole,
  label: string | undefined,
  targetIdentity: string,
): string => JSON.stringify([
  workflowPath,
  step.identity,
  routeFamily,
  sourcePath,
  role,
  label ?? null,
  targetIdentity,
]);

const deriveFailureRoute = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  targetIdentity: unknown,
  routes: DerivedHexasyncWorkflowsRoute<TStep>[],
): void => {
  if (!isTarget(targetIdentity)) return;

  const sourcePath = frozenPath('onFailure');
  const route: DerivedHexasyncWorkflowsFailureRoute<TStep> = {
    id: routeId(
      workflowPath,
      step,
      'hexasync-failure',
      sourcePath,
      'failure',
      'Failure',
      targetIdentity,
    ),
    workflowPath,
    sourceStep: step.source,
    sourceStepIdentity: step.identity,
    sourcePath,
    routeFamily: 'hexasync-failure',
    role: 'failure',
    label: 'Failure',
    targetIdentity,
  };
  routes.push(Object.freeze(route));
};

const deriveStaticNextRoute = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  targetIdentity: string,
  routes: DerivedHexasyncWorkflowsRoute<TStep>[],
): void => {
  const sourcePath = frozenPath('next');
  const route: DerivedHexasyncWorkflowsStaticNextRoute<TStep> = {
    id: routeId(workflowPath, step, 'hexasync-next', sourcePath, 'next', undefined, targetIdentity),
    workflowPath,
    sourceStep: step.source,
    sourceStepIdentity: step.identity,
    sourcePath,
    routeFamily: 'hexasync-next',
    role: 'next',
    targetIdentity,
  };
  routes.push(Object.freeze(route));
};

const deriveInlineNextRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  sourceNext: Readonly<Record<string, unknown>>,
  routes: DerivedHexasyncWorkflowsRoute<TStep>[],
): void => {
  const expression = sourceNext.routeKey;
  const sourceRoutes = sourceNext.routes;
  if (!isTarget(expression) || !isRecord(sourceRoutes)) return;

  for (const label of Object.keys(sourceRoutes)) {
    const targetIdentity = sourceRoutes[label];
    if (!isTarget(targetIdentity)) continue;

    const sourcePath = frozenPath('next', 'routes', label);
    const common = {
      id: routeId(
        workflowPath,
        step,
        'hexasync-next',
        sourcePath,
        label === 'default' ? 'default' : 'route',
        label,
        targetIdentity,
      ),
      workflowPath,
      sourceStep: step.source,
      sourceStepIdentity: step.identity,
      sourcePath,
      routeFamily: 'hexasync-next' as const,
      label,
      targetIdentity,
      expression,
      sourceNext,
      sourceRoutes,
    };
    routes.push(Object.freeze(label === 'default'
      ? { ...common, role: 'default' as const, label: 'default' as const }
      : { ...common, role: 'route' as const }) as
      | DerivedHexasyncWorkflowsInlineDefaultRoute<TStep>
      | DerivedHexasyncWorkflowsInlineRoute<TStep>);
  }
};

const deriveOrdinaryNextRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  next: unknown,
  routes: DerivedHexasyncWorkflowsRoute<TStep>[],
): void => {
  if (isTarget(next)) {
    deriveStaticNextRoute(workflowPath, step, next, routes);
  } else if (isRecord(next)) {
    deriveInlineNextRoutes(workflowPath, step, next, routes);
  }
};

const deriveIfRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  trueRoute: unknown,
  falseRoute: unknown,
  routes: DerivedHexasyncWorkflowsRoute<TStep>[],
): void => {
  const candidates = [
    { role: 'true' as const, label: 'YES' as const, field: 'true' as const, value: trueRoute },
    { role: 'false' as const, label: 'NO' as const, field: 'false' as const, value: falseRoute },
  ];

  for (const candidate of candidates) {
    const targetIdentity = candidate.value;
    if (!isTarget(targetIdentity)) continue;

    const sourcePath = frozenPath(candidate.field);
    const common = {
      id: routeId(
        workflowPath,
        step,
        'hexasync-if',
        sourcePath,
        candidate.role,
        candidate.label,
        targetIdentity,
      ),
      workflowPath,
      sourceStep: step.source,
      sourceStepIdentity: step.identity,
      sourcePath,
      routeFamily: 'hexasync-if',
      targetIdentity,
    };
    routes.push(Object.freeze(candidate.role === 'true'
      ? { ...common, role: 'true' as const, label: 'YES' as const }
      : { ...common, role: 'false' as const, label: 'NO' as const }) as
      DerivedHexasyncWorkflowsIfRoute<TStep>);
  }
};

const deriveSwitchRoutes = <TStep extends WorkflowStep>(
  workflowPath: WorkflowPath,
  step: ResolvedStep<TStep>,
  cases: unknown,
  routes: DerivedHexasyncWorkflowsRoute<TStep>[],
): void => {
  if (!isRecord(cases)) return;
  const sourceCases = cases;

  for (const label of Object.keys(sourceCases)) {
    const targetIdentity = sourceCases[label];
    if (!isTarget(targetIdentity)) continue;

    const sourcePath = frozenPath('cases', label);
    const common = {
      id: routeId(
        workflowPath,
        step,
        'hexasync-switch',
        sourcePath,
        label === 'default' ? 'default' : 'case',
        label,
        targetIdentity,
      ),
      workflowPath,
      sourceStep: step.source,
      sourceStepIdentity: step.identity,
      sourcePath,
      routeFamily: 'hexasync-switch' as const,
      label,
      targetIdentity,
      sourceCases,
    };
    routes.push(Object.freeze(label === 'default'
      ? { ...common, role: 'default' as const, label: 'default' as const }
      : { ...common, role: 'case' as const }) as
      | DerivedHexasyncWorkflowsSwitchCaseRoute<TStep>
      | DerivedHexasyncWorkflowsSwitchDefaultRoute<TStep>);
  }
};

/** Derive vNext workflow routes without evaluating any source expressions. */
export const deriveHexasyncWorkflowsRoutes = <TStep extends WorkflowStep>(
  resolvedWorkflow: ResolvedWorkflow<TStep>,
  options: WorkflowRoutingOptions<TStep> = {},
): readonly DerivedHexasyncWorkflowsRoute<TStep>[] => {
  const routes: DerivedHexasyncWorkflowsRoute<TStep>[] = [];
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
      const onFailure = readOwnDataProperty(step.source, 'onFailure', scope).value;
      deriveFailureRoute(workflowPath, step, onFailure, routes);

      const stepKind = registryStepKind(provider, options);
      if (provider === 'hexasync.flow.if.v1' || stepKind === 'if') {
        deriveIfRoutes(
          workflowPath,
          step,
          readOwnDataProperty(step.source, 'true', scope).value,
          readOwnDataProperty(step.source, 'false', scope).value,
          routes,
        );
      } else if (provider === 'hexasync.flow.switch.v1' || stepKind === 'switch') {
        deriveSwitchRoutes(
          workflowPath,
          step,
          readOwnDataProperty(step.source, 'cases', scope).value,
          routes,
        );
      } else {
        deriveOrdinaryNextRoutes(
          workflowPath,
          step,
          readOwnDataProperty(step.source, 'next', scope).value,
          routes,
        );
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
