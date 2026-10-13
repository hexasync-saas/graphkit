import { describe, expect, test, vi } from 'vitest';

import * as publicApi from '../index.js';
import {
  resolveWorkflowIdentities,
  type ResolvedStep,
  type ResolvedWorkflow,
  type RoutingReader,
  type WorkflowCompileOptions,
  type WorkflowDefinition,
  type WorkflowRoutingResult,
  type WorkflowStep,
} from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;

type EntryMatcher = Readonly<{
  kind: 'rootStep' | 'reader' | 'provider-registry';
  field?: 'rootStep' | 'type' | 'displayType' | 'provider';
  value?: unknown;
  readerId?: string;
  provider?: string;
  stepKind?: string;
}>;

type EntryCandidate = Readonly<{
  stepIdentity: string;
  sourceStep: WorkflowStep;
  matchers: readonly EntryMatcher[];
}>;

type EntryResolvedWorkflow = Omit<ResolvedWorkflow, 'subWorkflows'> & Readonly<{
  entryStepIdentity: string;
  subWorkflows: readonly EntryResolvedWorkflow[];
}>;

type EntryReader = RoutingReader & Readonly<{
  entryMatchers?: readonly Readonly<{
    field: 'type' | 'displayType';
    value: string;
  }>[];
}>;

type EntryResolutionOptions = WorkflowCompileOptions & Readonly<{
  readers?: readonly EntryReader[];
  providerRegistry?: Readonly<Record<string, Readonly<{ stepKind?: string }>>>;
}>;

type ResolveWorkflowEntries = (
  workflow: ResolvedWorkflow,
  options?: EntryResolutionOptions,
) => EntryResolvedWorkflow;

type DeriveWorkflowRouting = (
  workflow: EntryResolvedWorkflow,
  options?: EntryResolutionOptions,
) => WorkflowRoutingResult;

type ComputeInitialLayout = (request: Row) => Row;

type EntryError = Error & Readonly<{
  code: string;
  context: Row & Readonly<{
    workflowPath: readonly string[];
    propertyPath: string;
    entryCandidates?: readonly EntryCandidate[];
  }>;
  cause?: unknown;
}>;

const api = publicApi as unknown as Readonly<{
  resolveWorkflowEntries?: ResolveWorkflowEntries;
  deriveWorkflowRouting?: DeriveWorkflowRouting;
  computeInitialLayout?: ComputeInitialLayout;
  WorkflowInputError?: typeof Error;
}>;

const asRow = (value: unknown): Row => value as Row;
const asRows = (value: unknown): readonly Row[] => value as readonly Row[];

const requireEntryResolver = (): ResolveWorkflowEntries => {
  const candidate = api.resolveWorkflowEntries;
  expect(candidate, 'public resolveWorkflowEntries contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public resolveWorkflowEntries');
  return candidate;
};

const requireRouting = (): DeriveWorkflowRouting => {
  const candidate = api.deriveWorkflowRouting;
  expect(candidate, 'public deriveWorkflowRouting contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public deriveWorkflowRouting');
  return candidate;
};

const requireLayout = (): ComputeInitialLayout => {
  const candidate = api.computeInitialLayout;
  expect(candidate, 'public computeInitialLayout contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public computeInitialLayout');
  return candidate;
};

const resolveIdentities = (source: WorkflowDefinition): ResolvedWorkflow => {
  const result = resolveWorkflowIdentities(source);
  expect(result.ok, 'entry fixture identities').toBe(true);
  if (!result.ok) throw new Error('Entry fixture identities must resolve');
  return result.value;
};

const resolveEntries = (
  source: WorkflowDefinition,
  options?: EntryResolutionOptions,
): EntryResolvedWorkflow => requireEntryResolver()(resolveIdentities(source), options);

interface MutableResolvedEntryWorkflow
  extends Omit<ResolvedWorkflow, 'steps' | 'subWorkflows'> {
  steps: ResolvedStep[];
  subWorkflows: ResolvedWorkflow[];
}

const mutableResolvedEntryWorkflow = (identity: string): MutableResolvedEntryWorkflow => {
  const entry: WorkflowStep = { id: `${identity}-entry`, rootStep: true };
  const source: WorkflowDefinition = {
    id: identity,
    name: identity,
    steps: [entry],
  };
  return {
    source,
    identity,
    identityField: 'id',
    path: [identity],
    pathKey: JSON.stringify([identity]),
    steps: [{ source: entry, identity: `${identity}-entry`, identityField: 'id' }],
    subWorkflows: [],
  };
};

const captureThrown = (action: () => unknown): unknown => {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected public contract to reject the structural input');
};

const layoutOptions = (maxOperations = 100_000): Row => ({
  direction: 'right',
  horizontalGap: 80,
  verticalGap: 40,
  workflowPadding: 24,
  groupPadding: 16,
  maxOperations,
});

const endpoint = (workflowPath: readonly string[], id: string): Row => ({ workflowPath, id });
const layoutNode = (id: string, workflowPath: readonly string[]): Row => ({
  id,
  workflowPath,
  size: { width: 100, height: 50 },
});
const layoutRoute = (
  id: string,
  sourceId: string,
  targetId: string,
  workflowPath: readonly string[],
): Row => ({
  id,
  workflowPath,
  source: endpoint(workflowPath, sourceId),
  target: endpoint(workflowPath, targetId),
});

const layoutProjection = (result: Row): Row => ({
  status: result.status,
  workflows: result.workflows,
  groups: result.groups,
  nodes: result.nodes,
  diagnostics: result.diagnostics,
});

const readingOrder = (result: Row, workflowPath: readonly string[]): readonly string[] => (
  asRows(result.nodes)
    .filter(item => JSON.stringify(item.workflowPath) === JSON.stringify(workflowPath))
    .slice()
    .sort((left, right) => {
      const leftBounds = asRow(left.localBounds);
      const rightBounds = asRow(right.localBounds);
      return Number(leftBounds.x) - Number(rightBounds.x)
        || Number(leftBounds.y) - Number(rightBounds.y)
        || String(left.id).localeCompare(String(right.id));
    })
    .map(item => String(item.id))
);

const localBounds = (result: Row, workflowPath: readonly string[], id: string): Row => {
  const item = asRows(result.nodes).find(candidate => (
    candidate.id === id
    && JSON.stringify(candidate.workflowPath) === JSON.stringify(workflowPath)
  ));
  if (!item) throw new Error(`Missing layout node ${JSON.stringify([workflowPath, id])}`);
  return asRow(item.localBounds);
};

describe('Story 1.9 — resolve exactly one workflow entry step', () => {
  test('[P0] 1.9-UNIT-001 resolves exactly one entry independently in every scope and deduplicates one source step matching multiple mechanisms', () => {
    const rootEntry = { id: 'root-entry', rootStep: true, displayType: 'Begin' } as const;
    const childEntry = { key: 'child-entry', rootStep: true } as const;
    const source: WorkflowDefinition = {
      id: 'root',
      name: 'Root',
      routingFamily: 'legacy-worker',
      steps: [rootEntry, { id: 'root-worker', next: 'root-entry' }],
      subWorkflows: [{
        key: 'child',
        name: 'Child',
        steps: [{ id: 'child-worker' }, childEntry],
      }],
    };

    const resolved = resolveEntries(source);

    expect(resolved.entryStepIdentity).toBe('root-entry');
    expect(resolved.subWorkflows).toHaveLength(1);
    expect(resolved.subWorkflows[0]?.entryStepIdentity).toBe('child-entry');
    expect(resolved.steps.find(step => step.identity === 'root-entry')?.source).toBe(rootEntry);
    expect(resolved.subWorkflows[0]?.steps.find(step => step.identity === 'child-entry')?.source)
      .toBe(childEntry);
    expect(resolved.source).toBe(source);
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved.subWorkflows)).toBe(true);
  });

  test('[P0] 1.9-UNIT-002 rejects distinct missing/ambiguous candidates with stable workflow context and complete matcher provenance', () => {
    const first = { id: 'alpha', rootStep: true, displayType: 'Begin' } as const;
    const second = { id: 'beta', rootStep: true } as const;
    const source: WorkflowDefinition = {
      id: 'root',
      name: 'Root',
      routingFamily: 'legacy-worker',
      steps: [first, second],
    };
    const location = { file: 'fixtures/ambiguous.yaml', line: 7, column: 3 } as const;

    const ambiguous = captureThrown(() => resolveEntries(source, {
      locateSource: (candidate, property) => candidate === source && property === 'steps'
        ? location
        : undefined,
    })) as EntryError;

    expect(api.WorkflowInputError).toBeTypeOf('function');
    expect(ambiguous).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(ambiguous.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(ambiguous.context.workflowPath).toEqual(['root']);
    expect(ambiguous.context.propertyPath).toBe('$["steps"]');
    expect(ambiguous.context.sourceLocation).toEqual(location);
    expect(ambiguous.context.entryCandidates?.map(candidate => candidate.stepIdentity))
      .toEqual(['alpha', 'beta']);
    expect(ambiguous.context.entryCandidates?.[0]?.sourceStep).toBe(first);
    expect(ambiguous.context.entryCandidates?.[0]?.matchers).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'rootStep', field: 'rootStep', value: true }),
      expect.objectContaining({
        kind: 'reader',
        readerId: 'legacy-worker',
        field: 'displayType',
        value: 'Begin',
      }),
    ]));
    expect(ambiguous.context.entryCandidates?.[1]?.matchers).toEqual([
      expect.objectContaining({ kind: 'rootStep', field: 'rootStep', value: true }),
    ]);
    expect(Object.isFrozen(ambiguous.context.entryCandidates)).toBe(true);
    expect(Object.isFrozen(ambiguous.context.entryCandidates?.[0]?.matchers)).toBe(true);

    const missingSource: WorkflowDefinition = {
      id: 'missing',
      name: 'Missing',
      steps: [{ id: 'ordinary', type: 'Task' }],
    };
    const missing = captureThrown(() => resolveEntries(missingSource)) as EntryError;
    expect(missing).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(missing.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(missing.context.workflowPath).toEqual(['missing']);
    expect(missing.context.entryCandidates).toEqual([]);
  });

  test('[P0] 1.9-UNIT-003 applies legacy Begin only when explicit or auto-selected routing semantics authorize it', () => {
    const byDisplayType = { id: 'display-entry', displayType: 'Begin' } as const;
    const displayResolved = resolveEntries({
      id: 'legacy-display',
      name: 'Legacy display',
      routingFamily: 'legacy-worker',
      steps: [{ id: 'ordinary' }, byDisplayType],
    });
    expect(displayResolved.entryStepIdentity).toBe('display-entry');
    expect(displayResolved.steps[1]?.source).toBe(byDisplayType);

    const byProvider = { id: 'provider-entry', provider: 'Begin' } as const;
    const providerResolved = resolveEntries({
      id: 'legacy-provider',
      name: 'Legacy provider',
      routingFamily: 'legacy-worker',
      steps: [byProvider, { id: 'ordinary' }],
    });
    expect(providerResolved.entryStepIdentity).toBe('provider-entry');
    expect(providerResolved.steps[0]?.source).toBe(byProvider);

    const loneBegin = { id: 'lone-begin', displayType: 'Begin' } as const;
    const loneBeginResolved = resolveEntries({
      id: 'lone-legacy',
      name: 'Lone legacy Begin',
      steps: [loneBegin, { id: 'ordinary' }],
    });
    expect(loneBeginResolved.entryStepIdentity).toBe('lone-begin');
    expect(loneBeginResolved.steps[0]?.source).toBe(loneBegin);

    const autoLegacy = resolveEntries({
      id: 'auto-legacy',
      name: 'Auto-selected legacy',
      steps: [
        { id: 'begin', displayType: 'Begin' },
        { id: 'decision', provider: 'IF', data: { then: 'target' } } as WorkflowStep,
        { id: 'target' },
      ],
    });
    expect(autoLegacy.entryStepIdentity).toBe('begin');

    const prohibited: readonly WorkflowDefinition[] = [
      { id: 'identity-begin', name: 'Identity Begin', steps: [{ id: 'Begin' }] },
      { id: 'identity-start', name: 'Identity START', steps: [{ key: 'START' }] },
      { id: 'identity-root', name: 'Identity root', steps: [{ id: 'root' }] },
      {
        id: 'case-folded',
        name: 'Case-folded legacy',
        routingFamily: 'legacy-worker',
        steps: [{ id: 'first', displayType: 'begin' }],
      },
      {
        id: 'literal-provider',
        name: 'Unregistered provider',
        routingFamily: 'hexasync-workflows',
        steps: [{ id: 'first', provider: 'hexasync.flow.start.v1' }],
      },
      {
        id: 'dashboard-begin',
        name: 'Dashboard legacy Begin',
        routingFamily: 'dashboard-frontend',
        steps: [{ id: 'first', displayType: 'Begin' }],
      },
      {
        id: 'unknown-begin',
        name: 'Unknown reader legacy Begin',
        routingFamily: 'host.unknown',
        steps: [{ id: 'first', displayType: 'Begin' }],
      },
      {
        id: 'auto-dashboard-begin',
        name: 'Auto-selected dashboard legacy Begin',
        steps: [
          { id: 'first', displayType: 'Begin' },
          { id: 'decision', type: 'IF', metadata: { then: 'target' } } as WorkflowStep,
          { id: 'target' },
        ],
      },
      {
        id: 'auto-dashboard-presence',
        name: 'Dashboard presence conflicts with legacy Begin',
        steps: [
          { id: 'first', displayType: 'Begin' },
          { id: 'dashboard-evidence', onCancelled: undefined } as WorkflowStep,
        ],
      },
      {
        id: 'auto-hexasync-presence',
        name: 'Hexasync presence conflicts with legacy Begin',
        steps: [
          { id: 'first', displayType: 'Begin' },
          { id: 'hexasync-evidence', onFailure: undefined } as WorkflowStep,
        ],
      },
    ];
    for (const candidate of prohibited) {
      const error = captureThrown(() => resolveEntries(candidate)) as EntryError;
      expect(error).toBeInstanceOf(api.WorkflowInputError as typeof Error);
      expect(error.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
      expect(error.context.workflowPath).toEqual([candidate.id]);
      expect(error.context.entryCandidates).toEqual([]);
    }
  });

  test('[P0] 1.9-UNIT-004 resolves provider entry semantics only through authoritative registry stepKind start metadata', () => {
    const task = { id: 'task', provider: 'acme.task.v1' } as const;
    const start = { id: 'launch', provider: 'acme.launch.v2' } as const;
    const source: WorkflowDefinition = {
      id: 'vnext',
      name: 'Registry workflow',
      steps: [task, start],
    };
    const registry = {
      'acme.task.v1': { stepKind: 'task' },
      'acme.launch.v2': { stepKind: 'start' },
    } as const;

    const resolved = resolveEntries(source, { providerRegistry: registry });

    expect(resolved.entryStepIdentity).toBe('launch');
    expect(resolved.steps.find(step => step.identity === 'launch')?.source).toBe(start);
    expect(resolved.source).toBe(source);
    expect(source.steps).toEqual([task, start]);

    const provenanceSource: WorkflowDefinition = {
      id: 'registry-provenance',
      name: 'Registry provenance',
      steps: [
        { id: 'explicit', rootStep: true },
        { id: 'registered', provider: 'acme.launch.v2' },
      ],
    };
    const ambiguous = captureThrown(() => resolveEntries(
      provenanceSource,
      { providerRegistry: registry },
    )) as EntryError;
    expect(ambiguous.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(ambiguous.context.entryCandidates?.[1]?.matchers).toEqual([{
      kind: 'provider-registry',
      field: 'provider',
      value: 'acme.launch.v2',
      provider: 'acme.launch.v2',
      stepKind: 'start',
    }]);
    expect(Object.isFrozen(ambiguous.context.entryCandidates?.[1]?.matchers[0])).toBe(true);

    const withoutRegistry = captureThrown(() => resolveEntries(source)) as EntryError;
    expect(withoutRegistry.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(withoutRegistry.context.entryCandidates).toEqual([]);

    const wrongKind = captureThrown(() => resolveEntries(source, {
      providerRegistry: { 'acme.launch.v2': { stepKind: 'Start' } },
    })) as EntryError;
    expect(wrongKind.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(wrongKind.context.entryCandidates).toEqual([]);
  });

  test('[P1] 1.9-UNIT-005 lets the selected custom reader classify exact type/displayType values while preserving routing output and source references', () => {
    const entry = { id: 'custom-entry', type: 'host.launch', displayType: 'Launch now', next: 'worker' } as const;
    const worker = { id: 'worker', type: 'host.task' } as const;
    const source: WorkflowDefinition = {
      id: 'custom',
      name: 'Custom',
      routingFamily: 'host.custom',
      steps: [worker, entry],
    };
    const routingRead = vi.fn((_workflow: ResolvedWorkflow) => ({
      routes: [{
        id: 'custom-route',
        workflowPath: ['custom'],
        sourceStep: entry,
        sourceStepIdentity: 'custom-entry',
        sourcePath: ['next'],
        routeFamily: 'host.custom',
        role: 'next',
        targetIdentity: 'worker',
      }],
      diagnostics: [],
    }));
    const reader = {
      id: 'host.custom',
      entryMatchers: [
        { field: 'type', value: 'host.launch' },
        { field: 'displayType', value: 'Launch now' },
      ],
      read: routingRead,
    } as unknown as EntryReader;

    const resolved = resolveEntries(source, { readers: [reader] });
    const routing = requireRouting()(resolved, { readers: [reader] });

    expect(resolved.entryStepIdentity).toBe('custom-entry');
    expect(resolved.steps.find(step => step.identity === 'custom-entry')?.source).toBe(entry);
    expect(routingRead).toHaveBeenCalledTimes(1);
    expect(asRow(routingRead.mock.calls[0]?.[0]).entryStepIdentity).toBe('custom-entry');
    expect(routing.routes).toHaveLength(1);
    expect(routing.routes[0]).toEqual(expect.objectContaining({
      sourceStep: entry,
      sourceStepIdentity: 'custom-entry',
      targetIdentity: 'worker',
    }));
    expect(routing.readerSelections).toEqual([
      expect.objectContaining({ workflowPath: ['custom'], readerId: 'host.custom' }),
    ]);
  });

  test('[P1] 1.9-UNIT-006 uses guarded own-data reads, never invokes accessors/extensions, and preserves exact sources', () => {
    let accessorCalls = 0;
    let extensionCalls = 0;
    const accessorStep: MutableRow = { id: 'accessor-step' };
    for (
      const field of [
        'rootStep',
        'type',
        'displayType',
        'provider',
        'onCancelled',
        'onFailure',
      ] as const
    ) {
      Object.defineProperty(accessorStep, field, {
        enumerable: true,
        get: () => { accessorCalls += 1; throw new Error(`${field} getter executed`); },
      });
    }
    Object.defineProperty(accessorStep, 'hostExtension', {
      enumerable: true,
      get: () => { extensionCalls += 1; throw new Error('extension getter executed'); },
    });
    const accessorError = captureThrown(() => resolveEntries({
      id: 'accessors',
      name: 'Accessors',
      steps: [accessorStep as WorkflowStep],
    })) as EntryError;
    expect(accessorError.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(accessorError.context.entryCandidates).toEqual([]);
    expect(accessorCalls).toBe(0);
    expect(extensionCalls).toBe(0);

    const inherited = Object.create({ rootStep: true }) as MutableRow;
    Object.defineProperty(inherited, 'id', { value: 'inherited-entry', enumerable: true });
    const inheritedError = captureThrown(() => resolveEntries({
      id: 'inherited',
      name: 'Inherited',
      steps: [inherited as WorkflowStep],
    })) as EntryError;
    expect(inheritedError.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(inheritedError.context.entryCandidates).toEqual([]);

    const exactEntry: MutableRow = { id: 'exact-entry', rootStep: true };
    Object.defineProperty(exactEntry, 'hostExtension', {
      enumerable: true,
      get: () => { extensionCalls += 1; throw new Error('unrelated host data read'); },
    });
    const exactSource: WorkflowDefinition = {
      id: 'exact',
      name: 'Exact source',
      steps: [exactEntry as WorkflowStep],
    };
    const exactResolved = resolveEntries(exactSource);
    expect(exactResolved.source).toBe(exactSource);
    expect(exactResolved.steps[0]?.source).toBe(exactEntry);
    expect(extensionCalls).toBe(0);

    let routingPayloadReads = 0;
    const hostileRoutingPayload = new Proxy({}, {
      getOwnPropertyDescriptor: () => {
        routingPayloadReads += 1;
        throw new Error('routing payload inspected during entry resolution');
      },
    });
    const opaqueEntry = {
      id: 'opaque-entry',
      displayType: 'Begin',
      next: hostileRoutingPayload,
    } as const;
    const legacyDecision = { id: 'opaque-decision', provider: 'IF' } as const;
    const opaqueRoutingResolved = resolveEntries({
      id: 'opaque-routing',
      name: 'Opaque routing',
      steps: [opaqueEntry, legacyDecision],
    });
    expect(opaqueRoutingResolved.entryStepIdentity).toBe('opaque-entry');
    expect(opaqueRoutingResolved.steps[0]?.source).toBe(opaqueEntry);
    expect(routingPayloadReads).toBe(0);

    const registryDescriptorCause = new Error('registry descriptor unavailable');
    const hostileRegistry = new Proxy({}, {
      getOwnPropertyDescriptor: () => {
        throw registryDescriptorCause;
      },
    });
    const registryReadError = captureThrown(() => resolveEntries({
      id: 'registry-descriptor',
      name: 'Registry descriptor',
      steps: [{ id: 'registered-entry', provider: 'acme.launch.v2' }],
    }, {
      providerRegistry: hostileRegistry as EntryResolutionOptions['providerRegistry'],
    })) as EntryError;
    expect(registryReadError).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(registryReadError.code).toBe('WORKFLOW_INPUT_READ_FAILED');
    expect(registryReadError.context.propertyPath)
      .toBe('$["steps"][0]["providerRegistry"]["acme.launch.v2"]');
    expect(registryReadError.cause).toBe(registryDescriptorCause);

    const metadataDescriptorCause = new Error('metadata descriptor unavailable');
    const hostileMetadata = new Proxy({}, {
      getOwnPropertyDescriptor: () => {
        throw metadataDescriptorCause;
      },
    });
    const metadataReadError = captureThrown(() => resolveEntries({
      id: 'metadata-descriptor',
      name: 'Metadata descriptor',
      steps: [{ id: 'metadata-entry', provider: 'acme.launch.v2' }],
    }, {
      providerRegistry: {
        'acme.launch.v2': hostileMetadata,
      } as EntryResolutionOptions['providerRegistry'],
    })) as EntryError;
    expect(metadataReadError).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(metadataReadError.code).toBe('WORKFLOW_INPUT_READ_FAILED');
    expect(metadataReadError.context.propertyPath)
      .toBe('$["steps"][0]["providerRegistry"]["acme.launch.v2"]["stepKind"]');
    expect(metadataReadError.cause).toBe(metadataDescriptorCause);

    const descriptorCause = new Error('provider descriptor unavailable');
    const descriptorFailure = new Proxy({ id: 'descriptor-step', rootStep: false }, {
      getOwnPropertyDescriptor: (target, property) => {
        if (property === 'provider') throw descriptorCause;
        return Reflect.getOwnPropertyDescriptor(target, property);
      },
    }) as WorkflowStep;
    const readError = captureThrown(() => resolveEntries({
      id: 'descriptor',
      name: 'Descriptor failure',
      routingFamily: 'hexasync-workflows',
      steps: [descriptorFailure],
    }, { providerRegistry: {} })) as EntryError;
    expect(readError).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(readError.code).toBe('WORKFLOW_INPUT_READ_FAILED');
    expect(readError.context.workflowPath).toEqual(['descriptor']);
    expect(readError.context.propertyPath).toBe('$["steps"][0]["provider"]');
    expect(readError.cause).toBe(descriptorCause);
  });

  test('[P0] 1.9-UNIT-007 anchors normal and fallback layout reading order at each entry across permutations, cycles, and disconnected nodes', () => {
    const rootPath = ['root'] as const;
    const childPath = ['root', 'child'] as const;
    const workflows = [
      { workflowPath: rootPath, entryStepIdentity: 'z-root-entry' },
      { workflowPath: childPath, parentWorkflowPath: rootPath, entryStepIdentity: 'z-child-entry' },
    ];
    const nodes = [
      layoutNode('a-root-disconnected', rootPath),
      layoutNode('root-cycle-peer', rootPath),
      layoutNode('z-root-entry', rootPath),
      layoutNode('a-child-disconnected', childPath),
      layoutNode('child-target', childPath),
      layoutNode('z-child-entry', childPath),
    ];
    const routes = [
      layoutRoute('root-forward', 'z-root-entry', 'root-cycle-peer', rootPath),
      layoutRoute('root-back', 'root-cycle-peer', 'z-root-entry', rootPath),
      layoutRoute('child-forward', 'z-child-entry', 'child-target', childPath),
    ];
    const request = (reversed: boolean, maxOperations: number): Row => ({
      scene: {
        workflowPath: rootPath,
        workflows: reversed ? [...workflows].reverse() : workflows,
        groups: [],
        nodes: reversed ? [...nodes].reverse() : nodes,
        routes: reversed ? [...routes].reverse() : routes,
      },
      options: layoutOptions(maxOperations),
    });

    const first = requireLayout()(request(false, 100_000));
    const permuted = requireLayout()(request(true, 100_000));
    expect(layoutProjection(permuted)).toEqual(layoutProjection(first));
    expect(readingOrder(first, rootPath)[0]).toBe('z-root-entry');
    expect(readingOrder(first, childPath)[0]).toBe('z-child-entry');
    expect(Number(localBounds(first, childPath, 'child-target').x))
      .toBeGreaterThan(Number(localBounds(first, childPath, 'z-child-entry').x));
    expect(asRows(first.diagnostics).map(item => item.code)).toContain('CYCLIC_LAYOUT_COMPONENT');

    const fallback = requireLayout()(request(false, 0));
    const fallbackPermuted = requireLayout()(request(true, 0));
    expect(fallback.status).toBe('fallback');
    expect(layoutProjection(fallbackPermuted)).toEqual(layoutProjection(fallback));
    expect(readingOrder(fallback, rootPath)[0]).toBe('z-root-entry');
    expect(readingOrder(fallback, childPath)[0]).toBe('z-child-entry');
  });

  test('[P0] preserves longest forward DAG layers when the entry also has a direct route to a converging target', () => {
    const workflowPath = ['converging'] as const;
    const result = requireLayout()({
      scene: {
        workflowPath,
        workflows: [{ workflowPath, entryStepIdentity: 'entry' }],
        groups: [],
        nodes: [
          layoutNode('target', workflowPath),
          layoutNode('middle', workflowPath),
          layoutNode('entry', workflowPath),
        ],
        routes: [
          layoutRoute('entry-middle', 'entry', 'middle', workflowPath),
          layoutRoute('entry-target', 'entry', 'target', workflowPath),
          layoutRoute('middle-target', 'middle', 'target', workflowPath),
        ],
      },
      options: layoutOptions(),
    });

    expect(Number(localBounds(result, workflowPath, 'entry').x))
      .toBeLessThan(Number(localBounds(result, workflowPath, 'middle').x));
    expect(Number(localBounds(result, workflowPath, 'middle').x))
      .toBeLessThan(Number(localBounds(result, workflowPath, 'target').x));
  });

  test('[P1] 1.9-UNIT-008 fails the exact nested scope structurally before routing or partial scene/layout output', () => {
    const rootEntry = { id: 'root-entry', rootStep: true } as const;
    const childTask = { id: 'child-task', type: 'host.task' } as const;
    const source: WorkflowDefinition = {
      id: 'root',
      name: 'Root',
      routingFamily: 'host.blocked',
      steps: [rootEntry],
      subWorkflows: [{
        id: 'child',
        name: 'Child',
        routingFamily: 'host.blocked',
        steps: [childTask],
      }],
    };
    const routingRead = vi.fn(() => ({ routes: [], diagnostics: [] }));
    const reader = { id: 'host.blocked', entryMatchers: [], read: routingRead } as unknown as EntryReader;
    let partial: EntryResolvedWorkflow | undefined;

    const error = captureThrown(() => {
      partial = resolveEntries(source, { readers: [reader] });
      requireRouting()(partial, { readers: [reader] });
    }) as EntryError;

    expect(error).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(error.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(error.context.workflowPath).toEqual(['root', 'child']);
    expect(error.context.propertyPath).toBe('$["subWorkflows"][0]["steps"]');
    expect(error.context.entryCandidates).toEqual([]);
    expect(partial).toBeUndefined();
    expect(routingRead).not.toHaveBeenCalled();
    expect(asRow(error).partialResult).toBeUndefined();
    expect(asRow(error).routes).toBeUndefined();
    expect(asRow(error).scene).toBeUndefined();

    const routingError = captureThrown(() => requireRouting()(
      resolveIdentities(source) as EntryResolvedWorkflow,
      { readers: [reader] },
    )) as EntryError;
    expect(routingError.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(routingError.context.workflowPath).toEqual(['root', 'child']);
    expect(routingRead).not.toHaveBeenCalled();
  });

  test('[P0] resolves arbitrarily deep shared and cyclic resolved scopes without recursion', () => {
    const depth = 12_000;
    const root = mutableResolvedEntryWorkflow('root');
    let tail = root;
    for (let index = 0; index < depth; index += 1) {
      const child = mutableResolvedEntryWorkflow(`nested-${String(index)}`);
      tail.subWorkflows.push(child);
      tail = child;
    }
    tail.subWorkflows.push(root);
    root.subWorkflows.push(tail);

    const resolved = requireEntryResolver()(root);

    expect(resolved.source).toBe(root.source);
    expect(resolved.entryStepIdentity).toBe('root-entry');
    expect(resolved.subWorkflows[0]?.source).toBe(root.subWorkflows[0]?.source);
    expect(resolved.subWorkflows[1]?.source).toBe(tail.source);
    let resolvedTail = resolved.subWorkflows[0];
    for (let index = 1; index < depth; index += 1) {
      resolvedTail = resolvedTail?.subWorkflows[0];
    }
    expect(resolvedTail?.source).toBe(tail.source);
    expect(resolvedTail?.subWorkflows[0]).toBe(resolved);
    expect(Object.isFrozen(resolvedTail?.subWorkflows)).toBe(true);
  });

  test('[P0] revalidates exact entry cardinality at the routing boundary after source mutation', () => {
    const entry: MutableRow = { id: 'entry', rootStep: true, next: 'target' };
    const target: MutableRow = { id: 'target' };
    const source: WorkflowDefinition = {
      id: 'mutable-entry',
      name: 'Mutable entry',
      steps: [entry as WorkflowStep, target as WorkflowStep],
    };
    const resolved = resolveEntries(source);
    target.rootStep = true;

    const error = captureThrown(() => requireRouting()(resolved)) as EntryError;

    expect(error).toBeInstanceOf(api.WorkflowInputError as typeof Error);
    expect(error.code).toBe('WORKFLOW_ENTRY_CARDINALITY');
    expect(error.context.entryCandidates?.map(candidate => candidate.stepIdentity))
      .toEqual(['entry', 'target']);
  });
});
