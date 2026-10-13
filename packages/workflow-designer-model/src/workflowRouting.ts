import { deriveDashboardFrontendRoutes } from './dashboardFrontendRoutes.js';
import { deriveHexasyncWorkflowsRoutes } from './hexasyncWorkflowsRoutes.js';
import { deriveLegacyWorkerControlRoutes } from './legacyWorkerControlRoutes.js';
import { deriveStandardNextRoutes } from './standardNextRoutes.js';
import {
  detectBuiltInRoutingReaders,
  detectBuiltInStepRoutingReaders,
  resolveWorkflowEntries,
} from './workflowEntry.js';
import type {
  BuiltInRoutingReaderId,
  EntryResolvedWorkflow,
  ResolvedWorkflow,
  RoutingReader,
  RoutingReaderRoute,
  WorkflowRoutingDiagnostic,
  WorkflowRoutingDiagnosticCode,
  WorkflowRoutingOptions,
  WorkflowRoutingReaderSelection,
  WorkflowRoutingResult,
  WorkflowRoutingRoute,
  WorkflowStep,
} from './workflowDefinition.js';
import {
  readOwnDataProperty,
  type OwnDataProperty,
  type WorkflowReadScope,
} from './workflowInputError.js';

const BUILT_IN_READER_IDS = Object.freeze([
  'legacy-worker',
  'dashboard-frontend',
  'hexasync-workflows',
] as const);

const hasOwn = (source: object, field: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(source, field);

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isTarget = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const frozenPath = (path: readonly string[]): readonly string[] => Object.freeze([...path]);

const localWorkflow = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
): ResolvedWorkflow<TStep> => workflow.subWorkflows.length === 0
  ? workflow
  : Object.freeze({ ...workflow, subWorkflows: Object.freeze([]) });

const normalizeRoute = <TStep extends WorkflowStep>(
  route: WorkflowRoutingRoute<TStep>,
): WorkflowRoutingRoute<TStep> => Object.freeze({
  ...route,
  workflowPath: frozenPath(route.workflowPath),
  sourcePath: frozenPath(route.sourcePath),
});

const normalizeDiagnostic = (
  diagnostic: WorkflowRoutingDiagnostic,
): WorkflowRoutingDiagnostic => Object.freeze({
  ...diagnostic,
  workflowPath: frozenPath(diagnostic.workflowPath),
  ...(diagnostic.sourcePath === undefined
    ? {}
    : { sourcePath: frozenPath(diagnostic.sourcePath) }),
  ...(diagnostic.safeDetails === undefined
    ? {}
    : { safeDetails: cloneAndFreeze(diagnostic.safeDetails) }),
});

const cloneAndFreeze = <T>(value: T): T => {
  const clones = new WeakMap<object, object>();
  const clone = (current: unknown): unknown => {
    if (current === null || typeof current !== 'object') return current;
    const existing = clones.get(current);
    if (existing !== undefined) return existing;
    if (Array.isArray(current)) {
      const result: unknown[] = [];
      clones.set(current, result);
      for (const item of current) result.push(clone(item));
      return Object.freeze(result);
    }
    const result: Record<string, unknown> = {};
    clones.set(current, result);
    for (const key of Object.keys(current)) {
      result[key] = clone((current as Readonly<Record<string, unknown>>)[key]);
    }
    return Object.freeze(result);
  };
  return clone(value) as T;
};

const diagnosticId = (
  code: WorkflowRoutingDiagnosticCode,
  workflowPath: readonly string[],
  sourceStepIdentity?: string,
  sourcePath?: readonly string[],
  routeId?: string,
  targetIdentity?: string,
  readerId?: string,
): string => JSON.stringify([
  code,
  workflowPath,
  sourceStepIdentity ?? null,
  sourcePath ?? null,
  routeId ?? null,
  targetIdentity ?? null,
  readerId ?? null,
]);

const structuralDiagnostic = (
  code: WorkflowRoutingDiagnosticCode,
  workflowPath: readonly string[],
  fields: Readonly<{
    sourceStepIdentity?: string;
    sourcePath?: readonly string[];
    routeId?: string;
    targetIdentity?: string;
    readerId?: string;
  }> = {},
): WorkflowRoutingDiagnostic => normalizeDiagnostic({
  id: diagnosticId(
    code,
    workflowPath,
    fields.sourceStepIdentity,
    fields.sourcePath,
    fields.routeId,
    fields.targetIdentity,
    fields.readerId,
  ),
  code,
  workflowPath,
  ...fields,
});
interface RoutingDiagnosticCollector {
  readonly diagnostics: WorkflowRoutingDiagnostic[];
  readonly limit: number;
}

const appendStructuralDiagnostic = (
  collector: RoutingDiagnosticCollector,
  code: WorkflowRoutingDiagnosticCode,
  workflowPath: readonly string[],
  fields: Readonly<{
    sourceStepIdentity?: string;
    sourcePath?: readonly string[];
    routeId?: string;
    targetIdentity?: string;
    readerId?: string;
  }> = {},
): void => {
  if (collector.diagnostics.length >= collector.limit) return;
  collector.diagnostics.push(structuralDiagnostic(code, workflowPath, fields));
};

const appendCustomDiagnostic = (
  collector: RoutingDiagnosticCollector,
  diagnostic: WorkflowRoutingDiagnostic,
): boolean => {
  if (collector.diagnostics.length >= collector.limit) return false;
  collector.diagnostics.push(normalizeDiagnostic(diagnostic));
  return collector.diagnostics.length < collector.limit;
};


const validateReaders = <TStep extends WorkflowStep>(
  readers: readonly RoutingReader<TStep>[] | undefined,
): ReadonlyMap<string, RoutingReader<TStep>> => {
  if (readers === undefined) return new Map();
  if (!Array.isArray(readers)) throw new TypeError('Routing readers must be an array.');

  const registered = new Map<string, RoutingReader<TStep>>();
  for (const reader of readers) {
    let id: unknown;
    let read: unknown;
    try {
      id = reader?.id;
      read = reader?.read;
    } catch {
      throw new TypeError('Routing reader registration is invalid.');
    }
    if (!isTarget(id) || typeof read !== 'function') {
      throw new TypeError('Routing reader registration requires a non-blank id and read function.');
    }
    if ((BUILT_IN_READER_IDS as readonly string[]).includes(id)) {
      throw new TypeError(`Routing reader "${id}" cannot shadow a built-in reader.`);
    }
    if (registered.has(id)) {
      throw new TypeError(`Routing reader "${id}" is registered more than once.`);
    }
    registered.set(id, reader);
  }
  return registered;
};

interface RoutingStepSnapshot {
  readonly provider: unknown;
  readonly displayType: unknown;
  readonly type: unknown;
  readonly next: unknown;
  readonly data: OwnDataProperty;
  readonly input: unknown;
  readonly metadata: unknown;
  readonly trueRoute: unknown;
  readonly falseRoute: unknown;
  readonly cases: unknown;
  readonly onFailure: OwnDataProperty;
  readonly onCancelled: OwnDataProperty;
}

const snapshotStep = (
  step: object,
  scope: WorkflowReadScope,
): RoutingStepSnapshot => {
  const cache = new Map<PropertyKey, OwnDataProperty>();
  const property = (field: PropertyKey): OwnDataProperty => {
    const cached = cache.get(field);
    if (cached !== undefined) return cached;
    const value = readOwnDataProperty(step, field, scope);
    cache.set(field, value);
    return value;
  };
  return {
    get provider() { return property('provider').value; },
    get displayType() { return property('displayType').value; },
    get type() { return property('type').value; },
    get next() { return property('next').value; },
    get data() { return property('data'); },
    get input() { return property('input').value; },
    get metadata() { return property('metadata').value; },
    get trueRoute() { return property('true').value; },
    get falseRoute() { return property('false').value; },
    get cases() { return property('cases').value; },
    get onFailure() { return property('onFailure'); },
    get onCancelled() { return property('onCancelled'); },
  };
};

const legacyDiscriminator = (step: RoutingStepSnapshot): unknown =>
  step.provider ?? step.displayType;

const hasLegacyEvidence = (step: RoutingStepSnapshot): boolean => {
  const discriminator = legacyDiscriminator(step);
  return discriminator === 'IF' || discriminator === 'SWITCH';
};

const hasFrontendEvidence = (step: RoutingStepSnapshot): boolean =>
  step.type === 'IF' || step.type === 'SWITCH' || step.onCancelled.present;

const hasWorkflowsEvidence = (step: RoutingStepSnapshot): boolean =>
  step.provider === 'hexasync.flow.if.v1'
  || step.provider === 'hexasync.flow.switch.v1'
  || step.onFailure.present
  || (isRecord(step.next) && (hasOwn(step.next, 'routeKey') || hasOwn(step.next, 'routes')));


interface ObjectLink {
  readonly value: object;
  readonly previous?: ObjectLink;
}

const containsObject = (tail: ObjectLink | undefined, value: object): boolean => {
  for (let current = tail; current !== undefined; current = current.previous) {
    if (current.value === value) return true;
  }
  return false;
};

const conditionalShapeSupported = (value: unknown, aliases: boolean): boolean => {
  if (isTarget(value)) return true;
  if (!isRecord(value)) return false;

  const pending: Array<Readonly<{
    branch: Readonly<Record<string, unknown>>;
    ancestors?: ObjectLink;
  }>> = [{ branch: value }];
  let foundLeaf = false;
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || containsObject(current.ancestors, current.branch)) return false;
    const ancestor: ObjectLink = {
      value: current.branch,
      ...(current.ancestors === undefined ? {} : { previous: current.ancestors }),
    };
    const trueValue = aliases ? current.branch.then ?? current.branch.success : current.branch.then;
    const falseValue = aliases ? current.branch.else ?? current.branch.failed : current.branch.else;
    if (trueValue === undefined && falseValue === undefined) return false;
    for (const candidate of [trueValue, falseValue]) {
      if (candidate === undefined || candidate === null) continue;
      if (isTarget(candidate)) {
        foundLeaf = true;
        continue;
      }
      if (!isRecord(candidate)) return false;
      pending.push({ branch: candidate, ancestors: ancestor });
    }
  }
  return foundLeaf;
};

const recordTargetsSupported = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every(key => isTarget(value[key]));
};

const legacyShapeSupported = (step: RoutingStepSnapshot): boolean => {
  const discriminator = legacyDiscriminator(step);
  if (discriminator !== 'IF' && discriminator !== 'SWITCH') return true;
  const value = step.data.present ? step.data.value : step.input;
  if (discriminator === 'IF') return conditionalShapeSupported(value, false);
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every(key => isTarget(key) && isRecord(value[key]));
};

const frontendShapeSupported = (step: RoutingStepSnapshot): boolean => {
  if (step.onCancelled.present && !conditionalShapeSupported(step.onCancelled.value, true)) {
    return false;
  }
  if (step.type !== 'IF' && step.type !== 'SWITCH') return true;
  if (!isRecord(step.metadata)) return false;
  if (step.type === 'IF') {
    return [step.metadata.then, step.metadata.else]
      .filter(value => value !== undefined && value !== null)
      .every(isTarget)
      && (isTarget(step.metadata.then) || isTarget(step.metadata.else));
  }
  const casesSupported = step.metadata.cases === undefined
    || recordTargetsSupported(step.metadata.cases);
  const defaultSupported = step.metadata.default === undefined
    || isTarget(step.metadata.default);
  const hasRoute = (isRecord(step.metadata.cases) && Object.keys(step.metadata.cases).length > 0)
    || isTarget(step.metadata.default);
  return casesSupported && defaultSupported && hasRoute;
};

const workflowsShapeSupported = (step: RoutingStepSnapshot): boolean => {
  if (step.onFailure.present && !isTarget(step.onFailure.value)) return false;
  if (step.provider === 'hexasync.flow.if.v1') {
    return [step.trueRoute, step.falseRoute]
      .filter(value => value !== undefined && value !== null)
      .every(isTarget)
      && (isTarget(step.trueRoute) || isTarget(step.falseRoute));
  }
  if (step.provider === 'hexasync.flow.switch.v1') return recordTargetsSupported(step.cases);
  if (isRecord(step.next) && (hasOwn(step.next, 'routeKey') || hasOwn(step.next, 'routes'))) {
    return isTarget(step.next.routeKey) && recordTargetsSupported(step.next.routes);
  }
  return true;
};

const commonShapeSupported = (step: RoutingStepSnapshot): boolean =>
  step.next === undefined
  || (isRecord(step.next) && (hasOwn(step.next, 'routeKey') || hasOwn(step.next, 'routes')))
  || conditionalShapeSupported(step.next, true);

type ShapeValidationMode = BuiltInRoutingReaderId | 'auto' | 'common';

const appendShapeDiagnostics = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  snapshots: readonly RoutingStepSnapshot[],
  collector: RoutingDiagnosticCollector,
  mode: ShapeValidationMode,
): void => {
  for (let index = 0; index < workflow.steps.length; index += 1) {
    if (collector.diagnostics.length >= collector.limit) return;
    const step = workflow.steps[index];
    const snapshot = snapshots[index];
    if (step === undefined || snapshot === undefined) continue;
    const supported = mode === 'legacy-worker'
      ? (exactLegacyDecision(snapshot) || commonShapeSupported(snapshot))
        && legacyShapeSupported(snapshot)
      : mode === 'dashboard-frontend'
        ? (exactFrontendDecision(snapshot) || commonShapeSupported(snapshot))
          && frontendShapeSupported(snapshot)
        : mode === 'hexasync-workflows'
          // ⛔ `commonShapeSupported` belongs here too. Both sibling families conjoin it, and so does
          // `auto` below. Without it this arm was fail-open: `workflowsShapeSupported` returns true for
          // any `next` that is not a routeKey/routes record, and the vNext reader then drops a malformed
          // `next` (a number, an array) without deriving a route — so the step lost its outgoing edge
          // with NO ROUTING_SHAPE_UNSUPPORTED and nothing to tell the author why. The family's own
          // malformed-`next` spec loop iterates only ['legacy-worker', 'dashboard-frontend'].
          ? commonShapeSupported(snapshot) && workflowsShapeSupported(snapshot)
          : mode === 'common'
            ? commonShapeSupported(snapshot)
            : commonShapeSupported(snapshot)
              && (!hasLegacyEvidence(snapshot) || legacyShapeSupported(snapshot))
              && (!hasFrontendEvidence(snapshot) || frontendShapeSupported(snapshot))
              && (!hasWorkflowsEvidence(snapshot) || workflowsShapeSupported(snapshot));
    if (supported) continue;
    const checkFrontendPaths = mode === 'auto' || mode === 'dashboard-frontend';
    const frontendSwitchPaths: readonly (readonly string[])[] =
      checkFrontendPaths && snapshot.type === 'SWITCH' && isRecord(snapshot.metadata)
        ? [
          ...(snapshot.metadata.cases !== undefined
            && !recordTargetsSupported(snapshot.metadata.cases)
            ? [Object.freeze(['metadata', 'cases'])]
            : []),
          ...(snapshot.metadata.default !== undefined && !isTarget(snapshot.metadata.default)
            ? [Object.freeze(['metadata', 'default'])]
            : []),
        ]
        : [];
    const sourcePaths = frontendSwitchPaths.length > 0 ? frontendSwitchPaths : [undefined];
    for (const sourcePath of sourcePaths) {
      appendStructuralDiagnostic(
        collector,
        'ROUTING_SHAPE_UNSUPPORTED',
        workflow.path,
        {
          sourceStepIdentity: step.identity,
          ...(sourcePath === undefined ? {} : { sourcePath }),
        },
      );
      if (collector.diagnostics.length >= collector.limit) return;
    }
  }
};

const appendMixedStepDiagnostics = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  snapshots: readonly RoutingStepSnapshot[],
  collector: RoutingDiagnosticCollector,
): void => {
  for (let index = 0; index < workflow.steps.length; index += 1) {
    if (collector.diagnostics.length >= collector.limit) return;
    const step = workflow.steps[index];
    const snapshot = snapshots[index];
    if (step === undefined || snapshot === undefined) continue;
    if (detectBuiltInStepRoutingReaders(snapshot).length < 2) continue;
    appendStructuralDiagnostic(collector, 'ROUTING_SYNTAX_MIXED', workflow.path, {
      sourceStepIdentity: step.identity,
    });
  }
};

const exactLegacyDecision = (step: RoutingStepSnapshot): boolean => hasLegacyEvidence(step);
const exactFrontendDecision = (step: RoutingStepSnapshot): boolean =>
  step.type === 'IF' || step.type === 'SWITCH';

const groupBySource = <TStep extends WorkflowStep>(
  routes: readonly WorkflowRoutingRoute<TStep>[],
): ReadonlyMap<TStep, readonly WorkflowRoutingRoute<TStep>[]> => {
  const grouped = new Map<TStep, WorkflowRoutingRoute<TStep>[]>();
  for (const route of routes) {
    const existing = grouped.get(route.sourceStep);
    if (existing === undefined) grouped.set(route.sourceStep, [route]);
    else existing.push(route);
  }
  return grouped;
};

const builtInRoutes = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  readerId: BuiltInRoutingReaderId | undefined,
  snapshots: readonly RoutingStepSnapshot[],
  options: WorkflowRoutingOptions<TStep>,
): readonly WorkflowRoutingRoute<TStep>[] => {
  const local = localWorkflow(workflow);
  if (readerId === undefined) return deriveStandardNextRoutes(local, options);
  if (readerId === 'hexasync-workflows') {
    return deriveHexasyncWorkflowsRoutes(local, options)
      .filter(route => isTarget(route.targetIdentity));
  }

  const commonSteps = Object.freeze(workflow.steps.map((step, index) => {
    const snapshot = snapshots[index];
    if (snapshot === undefined) return step;
    const suppress = readerId === 'legacy-worker'
      ? exactLegacyDecision(snapshot)
      : exactFrontendDecision(snapshot);
    return suppress ? undefined : step;
  })) as unknown as typeof local.steps;
  const common = deriveStandardNextRoutes(Object.freeze({
    ...local,
    steps: commonSteps,
  }), options);
  const family = readerId === 'legacy-worker'
    ? deriveLegacyWorkerControlRoutes(local, options)
    : deriveDashboardFrontendRoutes(local, options);
  const commonBySource = groupBySource(common);
  const familyBySource = groupBySource(
    family.filter(route => route.targetIdentity === undefined || isTarget(route.targetIdentity)),
  );
  const routes: WorkflowRoutingRoute<TStep>[] = [];
  for (const step of workflow.steps) {
    routes.push(...(commonBySource.get(step.source) ?? []));
    routes.push(...(familyBySource.get(step.source) ?? []));
  }
  return routes;
};

const validateCustomRoute = <TStep extends WorkflowStep>(
  route: RoutingReaderRoute<TStep>,
): void => {
  const hasTarget = hasOwn(route, 'targetIdentity');
  const hasExpression = hasOwn(route, 'expression');
  if (hasTarget === hasExpression || (hasTarget && !isTarget(route.targetIdentity))) {
    throw new TypeError('Routing reader routes require exactly one non-blank target or expression.');
  }
};

const validateOutputIds = <TStep extends WorkflowStep>(
  routes: readonly WorkflowRoutingRoute<TStep>[],
  diagnostics: readonly WorkflowRoutingDiagnostic[],
): void => {
  const ids = new Set<string>();
  for (const route of routes) {
    if (!isTarget(route.id)) throw new TypeError('Routing output ids must be non-blank.');
    if (ids.has(route.id)) throw new TypeError(`Routing output id "${route.id}" is duplicated.`);
    ids.add(route.id);
  }
  for (const diagnostic of diagnostics) {
    if (!isTarget(diagnostic.id)) throw new TypeError('Routing output ids must be non-blank.');
    if (ids.has(diagnostic.id)) {
      throw new TypeError(`Routing output id "${diagnostic.id}" is duplicated.`);
    }
    ids.add(diagnostic.id);
  }
};

const appendMissingTargets = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  routes: readonly WorkflowRoutingRoute<TStep>[],
  collector: RoutingDiagnosticCollector,
): void => {
  if (collector.diagnostics.length >= collector.limit) return;
  const localTargets = new Set(workflow.steps.map(step => step.identity));
  for (const route of routes) {
    if (collector.diagnostics.length >= collector.limit) return;
    if (route.targetIdentity === undefined || localTargets.has(route.targetIdentity)) continue;
    appendStructuralDiagnostic(collector, 'ROUTE_TARGET_MISSING', workflow.path, {
      routeId: route.id,
      sourceStepIdentity: route.sourceStepIdentity,
      sourcePath: route.sourcePath,
      targetIdentity: route.targetIdentity,
    });
  }
};

/** Select and compose routing readers for every workflow scope without executing expressions. */
export const deriveWorkflowRouting = <TStep extends WorkflowStep>(
  resolvedWorkflow: EntryResolvedWorkflow<TStep>,
  options: WorkflowRoutingOptions<TStep> = {},
): WorkflowRoutingResult<TStep> => {
  const diagnosticLimit = options.maxDiagnostics ?? Number.MAX_SAFE_INTEGER;
  if (!Number.isSafeInteger(diagnosticLimit) || diagnosticLimit < 0) {
    throw new TypeError('Routing maxDiagnostics must be a non-negative safe integer.');
  }
  const workflowWithEntries = resolveWorkflowEntries(resolvedWorkflow, options);
  const customReaders = validateReaders(options.readers);
  const routes: WorkflowRoutingRoute<TStep>[] = [];
  const diagnostics: WorkflowRoutingDiagnostic[] = [];
  const collector: RoutingDiagnosticCollector = { diagnostics, limit: diagnosticLimit };
  const readerSelections: WorkflowRoutingReaderSelection[] = [];
  const pending: Array<Readonly<{
    workflow: ResolvedWorkflow<TStep>;
    sourcePath: string;
    collectionIndex?: number;
  }>> = [{ workflow: workflowWithEntries, sourcePath: '$' }];
  const entered = new WeakSet<object>();

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || entered.has(current.workflow)) continue;
    const { workflow, sourcePath, collectionIndex } = current;
    entered.add(workflow);
    const workflowScope: WorkflowReadScope = {
      workflowPath: workflow.path,
      workflowIdentity: workflow.identity,
      sourcePath,
      ...(collectionIndex === undefined ? {} : { collectionIndex }),
      options,
    };
    const configuredReaderId = readOwnDataProperty(
      workflow.source,
      'routingFamily',
      workflowScope,
    ).value;

    const explicitReaderId = isTarget(configuredReaderId) ? configuredReaderId : undefined;
    const exactCustom = explicitReaderId === undefined
      ? undefined
      : customReaders.get(explicitReaderId);
    let localRoutes: readonly WorkflowRoutingRoute<TStep>[];

    if (exactCustom !== undefined) {
      readerSelections.push(Object.freeze({
        workflowPath: frozenPath(workflow.path),
        readerId: exactCustom.id,
      }));
      const result = exactCustom.read(localWorkflow(workflow));
      for (const route of result.routes) validateCustomRoute(route);
      localRoutes = result.routes;
      if (collector.diagnostics.length < collector.limit) {
        for (const diagnostic of result.diagnostics) {
          if (!appendCustomDiagnostic(collector, diagnostic)) break;
        }
      }
    } else {
      const snapshots: RoutingStepSnapshot[] = [];
      for (let index = 0; index < workflow.steps.length; index += 1) {
        const step = workflow.steps[index];
        if (step === undefined) continue;
        snapshots.push(snapshotStep(step.source, {
          ...workflowScope,
          sourcePath: `${sourcePath}.steps[${index}]`,
          collectionIndex: index,
          stepIdentity: step.identity,
        }));
      }
      if (explicitReaderId !== undefined) {
        const builtIn = (BUILT_IN_READER_IDS as readonly string[]).includes(explicitReaderId)
          ? explicitReaderId as BuiltInRoutingReaderId
          : undefined;
        if (builtIn !== undefined) {
          readerSelections.push(Object.freeze({
            workflowPath: frozenPath(workflow.path),
            readerId: builtIn,
          }));
          localRoutes = builtInRoutes(workflow, builtIn, snapshots, options);
          appendShapeDiagnostics(workflow, snapshots, collector, builtIn);
        } else {
          appendStructuralDiagnostic(collector, 'ROUTING_READER_UNKNOWN', workflow.path, {
            readerId: explicitReaderId,
          });
          localRoutes = builtInRoutes(workflow, undefined, snapshots, options);
          appendShapeDiagnostics(workflow, snapshots, collector, 'common');
        }
      } else {
        const evidence = detectBuiltInRoutingReaders(snapshots);
        appendMixedStepDiagnostics(workflow, snapshots, collector);
        if (evidence.length === 1) {
          const selected = evidence[0];
          if (selected === undefined) throw new TypeError('Routing evidence selection failed.');
          readerSelections.push(Object.freeze({
            workflowPath: frozenPath(workflow.path),
            readerId: selected,
          }));
          localRoutes = builtInRoutes(workflow, selected, snapshots, options);
          appendShapeDiagnostics(workflow, snapshots, collector, selected);
        } else {
          if (evidence.length > 1) {
            appendStructuralDiagnostic(collector, 'ROUTING_READER_AMBIGUOUS', workflow.path);
          }
          localRoutes = builtInRoutes(workflow, undefined, snapshots, options);
          appendShapeDiagnostics(
            workflow,
            snapshots,
            collector,
            evidence.length === 0 ? 'common' : 'auto',
          );
        }
      }
    }
    const normalizedRoutes = localRoutes.map(normalizeRoute);
    routes.push(...normalizedRoutes);
    appendMissingTargets(workflow, normalizedRoutes, collector);

    for (let index = workflow.subWorkflows.length - 1; index >= 0; index -= 1) {
      const child = workflow.subWorkflows[index];
      if (child !== undefined) {
        pending.push({
          workflow: child,
          collectionIndex: index,
          sourcePath: `${sourcePath}.subWorkflows[${index}]`,
        });
      }
    }
  }

  validateOutputIds(routes, diagnostics);

  return Object.freeze({
    routes: Object.freeze(routes),
    diagnostics: Object.freeze(diagnostics),
    readerSelections: Object.freeze(readerSelections),
  });
};
