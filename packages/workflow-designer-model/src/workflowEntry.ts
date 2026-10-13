import type {
  BuiltInRoutingReaderId,
  EntryResolvedWorkflow,
  ResolvedWorkflow,
  RoutingReader,
  WorkflowEntryCandidate,
  WorkflowEntryMatcher,
  WorkflowRoutingOptions,
  WorkflowProviderRegistry,
  WorkflowStep,
} from './workflowDefinition.js';
import {
  copyWorkflowSourceLocation,
  readOwnDataProperty,
  WorkflowInputError,
  type OwnDataProperty,
  type WorkflowReadScope,
} from './workflowInputError.js';

const BUILT_IN_READER_IDS = Object.freeze([
  'legacy-worker',
  'dashboard-frontend',
  'hexasync-workflows',
] as const);

interface EntryReaderEvidence {
  readonly provider: unknown;
  readonly displayType: unknown;
  readonly type: unknown;
  readonly onFailurePresent: boolean;
  readonly onCancelledPresent: boolean;
}

interface RoutingReaderEvidence {
  readonly provider: unknown;
  readonly displayType: unknown;
  readonly type: unknown;
  readonly next: unknown;
  readonly onFailure: Pick<OwnDataProperty, 'present'>;
  readonly onCancelled: Pick<OwnDataProperty, 'present'>;
}

export const detectBuiltInStepRoutingReaders = (
  step: RoutingReaderEvidence,
): readonly BuiltInRoutingReaderId[] => {
  const discriminator = step.provider ?? step.displayType;
  const evidence = new Set<BuiltInRoutingReaderId>();
  if (discriminator === 'IF' || discriminator === 'SWITCH') evidence.add('legacy-worker');
  if (step.type === 'IF' || step.type === 'SWITCH' || step.onCancelled.present) {
    evidence.add('dashboard-frontend');
  }
  if (
    step.provider === 'hexasync.flow.if.v1'
    || step.provider === 'hexasync.flow.switch.v1'
    || step.onFailure.present
    || (
      step.next !== null
      && typeof step.next === 'object'
      && !Array.isArray(step.next)
      && (
        Object.prototype.hasOwnProperty.call(step.next, 'routeKey')
        || Object.prototype.hasOwnProperty.call(step.next, 'routes')
      )
    )
  ) {
    evidence.add('hexasync-workflows');
  }
  return BUILT_IN_READER_IDS.filter(id => evidence.has(id));
};

export const detectBuiltInRoutingReaders = (
  steps: readonly RoutingReaderEvidence[],
): readonly BuiltInRoutingReaderId[] => {
  const evidence = new Set<BuiltInRoutingReaderId>();
  for (const step of steps) {
    for (const readerId of detectBuiltInStepRoutingReaders(step)) evidence.add(readerId);
  }
  return BUILT_IN_READER_IDS.filter(id => evidence.has(id));
};

const detectBuiltInEntryReaders = (
  steps: readonly EntryReaderEvidence[],
): readonly BuiltInRoutingReaderId[] => {
  const evidence = new Set<BuiltInRoutingReaderId>();
  for (const step of steps) {
    const discriminator = step.provider ?? step.displayType;
    if (discriminator === 'IF' || discriminator === 'SWITCH') {
      evidence.add('legacy-worker');
    }
    if (step.type === 'IF' || step.type === 'SWITCH' || step.onCancelledPresent) {
      evidence.add('dashboard-frontend');
    }
    if (
      step.provider === 'hexasync.flow.if.v1'
      || step.provider === 'hexasync.flow.switch.v1'
      || step.onFailurePresent
    ) {
      evidence.add('hexasync-workflows');
    }
  }
  return BUILT_IN_READER_IDS.filter(id => evidence.has(id));
};

const isNonBlankString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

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
    if (!isNonBlankString(id) || typeof read !== 'function') {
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

interface StepFields extends EntryReaderEvidence {
  readonly rootStep: unknown;
}

const readStepFields = (
  source: object,
  scope: WorkflowReadScope,
): StepFields => {
  const cache = new Map<PropertyKey, OwnDataProperty>();
  const property = (field: PropertyKey): OwnDataProperty => {
    const cached = cache.get(field);
    if (cached !== undefined) return cached;
    const value = readOwnDataProperty(source, field, scope);
    cache.set(field, value);
    return value;
  };
  return {
    get rootStep() { return property('rootStep').value; },
    get type() { return property('type').value; },
    get displayType() { return property('displayType').value; },
    get provider() { return property('provider').value; },
    get onFailurePresent() { return property('onFailure').present; },
    get onCancelledPresent() { return property('onCancelled').present; },
  };
};

interface SelectedReader<TStep extends WorkflowStep> {
  readonly id?: string;
  readonly reader?: RoutingReader<TStep>;
}

const selectReader = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  workflowScope: WorkflowReadScope,
  readers: ReadonlyMap<string, RoutingReader<TStep>>,
  fields: readonly StepFields[],
): SelectedReader<TStep> => {
  const configured = readOwnDataProperty(
    workflow.source,
    'routingFamily',
    workflowScope,
  ).value;
  if (isNonBlankString(configured)) {
    const custom = readers.get(configured);
    if (custom !== undefined) return { id: custom.id, reader: custom };
    return { id: configured };
  }
  if (!fields.some(field => field.displayType === 'Begin' || field.provider === 'Begin')) {
    return {};
  }
  const detected = detectBuiltInEntryReaders(fields);
  return detected.some(id => id !== 'legacy-worker')
    ? {}
    : { id: 'legacy-worker' };
};

const registryMatcher = (
  provider: unknown,
  registry: WorkflowProviderRegistry | undefined,
  stepScope: WorkflowReadScope,
): WorkflowEntryMatcher | undefined => {
  if (!isNonBlankString(provider) || registry === undefined) return undefined;
  const registryScope: WorkflowReadScope = {
    ...stepScope,
    sourcePath: `${stepScope.sourcePath}["providerRegistry"]`,
    propertyPathStyle: 'bracket',
  };
  const metadataProperty = readOwnDataProperty(registry, provider, registryScope);
  if (metadataProperty.kind !== 'data') return undefined;
  const metadata = metadataProperty.value;
  if (metadata === null || (typeof metadata !== 'object' && typeof metadata !== 'function')) {
    return undefined;
  }
  const stepKindProperty = readOwnDataProperty(metadata, 'stepKind', {
    ...registryScope,
    sourcePath: `${registryScope.sourcePath}[${JSON.stringify(provider)}]`,
  });
  if (stepKindProperty.kind !== 'data' || stepKindProperty.value !== 'start') {
    return undefined;
  }
  return Object.freeze({
    kind: 'provider-registry',
    field: 'provider',
    value: provider,
    provider,
    stepKind: 'start',
  });
};

const readerMatchers = <TStep extends WorkflowStep>(
  selection: SelectedReader<TStep>,
  fields: StepFields,
): readonly WorkflowEntryMatcher[] => {
  if (selection.id === 'legacy-worker') {
    const matchers: WorkflowEntryMatcher[] = [];
    if (fields.displayType === 'Begin') {
      matchers.push(Object.freeze({
        kind: 'reader',
        readerId: 'legacy-worker',
        field: 'displayType',
        value: fields.displayType,
      }));
    }
    if (fields.provider === 'Begin') {
      matchers.push(Object.freeze({
        kind: 'reader',
        readerId: 'legacy-worker',
        field: 'provider',
        value: fields.provider,
      }));
    }
    return matchers;
  }
  if (selection.reader === undefined) return [];
  const registrations = selection.reader.entryMatchers;
  if (registrations === undefined) return [];
  if (!Array.isArray(registrations)) {
    throw new TypeError('Routing reader entry matchers must be an array.');
  }
  const matchers: WorkflowEntryMatcher[] = [];
  for (const matcher of registrations) {
    if (
      (matcher.field !== 'type' && matcher.field !== 'displayType')
      || typeof matcher.value !== 'string'
    ) {
      throw new TypeError('Routing reader entry matchers require an exact type or displayType string.');
    }
    const value = matcher.field === 'type' ? fields.type : fields.displayType;
    if (value === matcher.value) {
      matchers.push(Object.freeze({
        kind: 'reader',
        readerId: selection.id!,
        field: matcher.field,
        value,
      }));
    }
  }
  return matchers;
};

const cardinalityError = <TStep extends WorkflowStep>(
  workflow: ResolvedWorkflow<TStep>,
  sourcePath: string,
  collectionIndex: number | undefined,
  options: WorkflowRoutingOptions<TStep>,
  candidates: readonly WorkflowEntryCandidate<TStep>[],
): WorkflowInputError => {
  const sourceLocation = copyWorkflowSourceLocation(workflow.source, 'steps', options);
  const context = Object.freeze({
    workflowPath: Object.freeze([...workflow.path]),
    workflowIdentity: workflow.identity,
    propertyPath: `${sourcePath}["steps"]`,
    ...(collectionIndex === undefined ? {} : { collectionIndex }),
    reason: candidates.length === 0
      ? 'The workflow scope has no entry step.'
      : 'The workflow scope has multiple distinct entry steps.',
    ...(sourceLocation === undefined ? {} : { sourceLocation }),
    entryCandidates: candidates,
  });
  return new WorkflowInputError(
    context,
    new TypeError(`Expected exactly one workflow entry step, received ${String(candidates.length)}.`),
    'WORKFLOW_ENTRY_CARDINALITY',
  );
};

/** Resolve exactly one source-preserving entry step in every workflow scope. */
export const resolveWorkflowEntries = <TStep extends WorkflowStep>(
  resolvedWorkflow: ResolvedWorkflow<TStep>,
  options: WorkflowRoutingOptions<TStep> = {},
): EntryResolvedWorkflow<TStep> => {
  const readers = validateReaders(options.readers);
  type MutableResult = Omit<EntryResolvedWorkflow<TStep>, 'subWorkflows'> & {
    subWorkflows: readonly EntryResolvedWorkflow<TStep>[];
  };
  type PendingWorkflow = Readonly<{
    phase: 'enter';
    workflow: ResolvedWorkflow<TStep>;
    sourcePath: string;
    collectionIndex?: number;
  }> | Readonly<{
    phase: 'exit';
    workflow: ResolvedWorkflow<TStep>;
  }>;

  const resolved = new WeakMap<object, MutableResult>();
  const created: MutableResult[] = [];
  const pending: PendingWorkflow[] = [{
    phase: 'enter',
    workflow: resolvedWorkflow,
    sourcePath: '$',
  }];

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) continue;
    if (current.phase === 'exit') {
      const result = resolved.get(current.workflow);
      if (result === undefined) throw new TypeError('Workflow entry traversal lost a resolved scope.');
      result.subWorkflows = Object.freeze(current.workflow.subWorkflows.map(child => {
        const resolvedChild = resolved.get(child);
        if (resolvedChild === undefined) {
          throw new TypeError('Workflow entry traversal lost a resolved child scope.');
        }
        return resolvedChild;
      }));
      continue;
    }

    const { workflow, sourcePath, collectionIndex } = current;
    if (resolved.has(workflow)) continue;
    const workflowScope: WorkflowReadScope = {
      workflowPath: workflow.path,
      workflowIdentity: workflow.identity,
      sourcePath,
      propertyPathStyle: 'bracket',
      ...(collectionIndex === undefined ? {} : { collectionIndex }),
      options,
    };
    const fields = workflow.steps.map((step, index) => readStepFields(step.source, {
      ...workflowScope,
      sourcePath: `${sourcePath}["steps"][${index}]`,
      collectionIndex: index,
      stepIdentity: step.identity,
    }));
    const selection = selectReader(workflow, workflowScope, readers, fields);
    const candidates: WorkflowEntryCandidate<TStep>[] = [];

    for (let index = 0; index < workflow.steps.length; index += 1) {
      const step = workflow.steps[index];
      const stepFields = fields[index];
      if (step === undefined || stepFields === undefined) continue;
      const matchers: WorkflowEntryMatcher[] = [];
      if (stepFields.rootStep === true) {
        matchers.push(Object.freeze({
          kind: 'rootStep',
          field: 'rootStep',
          value: true,
        }));
      }
      matchers.push(...readerMatchers(selection, stepFields));
      if (options.providerRegistry !== undefined) {
        const matcher = registryMatcher(
          stepFields.provider,
          options.providerRegistry,
          {
            ...workflowScope,
            sourcePath: `${sourcePath}["steps"][${index}]`,
            collectionIndex: index,
            stepIdentity: step.identity,
          },
        );
        if (matcher !== undefined) matchers.push(matcher);
      }
      if (matchers.length > 0) {
        candidates.push(Object.freeze({
          stepIdentity: step.identity,
          sourceStep: step.source,
          matchers: Object.freeze(matchers),
        }));
      }
    }

    const explicitEntry = readOwnDataProperty(
      workflow.source,
      'entryStepIdentity',
      workflowScope,
    ).value;
    const selectedCandidates = isNonBlankString(explicitEntry)
      ? workflow.steps
        .filter(step => step.identity === explicitEntry)
        .map(step => Object.freeze({
          stepIdentity: step.identity,
          sourceStep: step.source,
          matchers: Object.freeze([]),
        }))
      : candidates;
    const frozenCandidates = Object.freeze(selectedCandidates);
    if (frozenCandidates.length !== 1) {
      throw cardinalityError(workflow, sourcePath, collectionIndex, options, frozenCandidates);
    }
    const result: MutableResult = {
      ...workflow,
      entryStepIdentity: frozenCandidates[0]!.stepIdentity,
      subWorkflows: [],
    };
    resolved.set(workflow, result);
    created.push(result);
    pending.push({ phase: 'exit', workflow });
    for (let index = workflow.subWorkflows.length - 1; index >= 0; index -= 1) {
      const child = workflow.subWorkflows[index];
      if (child === undefined) continue;
      pending.push({
        phase: 'enter',
        workflow: child,
        sourcePath: `${sourcePath}["subWorkflows"][${index}]`,
        collectionIndex: index,
      });
    }
  }

  for (let index = created.length - 1; index >= 0; index -= 1) {
    Object.freeze(created[index]);
  }
  const result = resolved.get(resolvedWorkflow);
  if (result === undefined) throw new TypeError('Workflow entry traversal did not resolve its root.');
  return result;
};
