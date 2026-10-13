import type * as vnextFlow from './hexasyncBindings.js';
export type * from './hexasyncBindings.js';
import {
  WORKFLOW_INPUT_SCHEMA_VERSION,
  type WorkflowDefinition,
  type WorkflowEdge,
  type WorkflowElementKind,
  type WorkflowGroup,
  type WorkflowInput,
  type WorkflowInputDiagnostic,
  type WorkflowNode,
  type WorkflowProviderRegistry,
  type WorkflowRef,
  type WorkflowRevision,
  type WorkflowRoutingDiagnostic,
  type WorkflowRoutingOptions,
  type WorkflowStep,
} from '@beehexa/workflow-designer-model';

export {
  adaptWorkerWorkflowDefinitions,
  type WorkerWorkflowDefinitionAdapterInput,
  type WorkerWorkflowDefinitionAdapterResult,
} from './workerWorkflowDefinitionAdapter.js';
export {
  adaptFrontendWorkflowDefinitions,
  type FrontendWorkflowDefinitionAdapterInput,
  type FrontendWorkflowDefinitionAdapterResult,
} from './frontendWorkflowDefinitionAdapter.js';

export interface VnextWorkflowDefinitionAdapterInput {
  readonly bindings: vnextFlow.HexasyncIdentityBindings;
  readonly workflow: Readonly<Record<string, unknown>>;
  readonly metadata: readonly vnextFlow.VnextStepMetadata[];
}
export interface VnextWorkflowDefinitionAdapterResult {
  readonly workflow: WorkflowDefinition<WorkflowStep>;
  readonly routingOptions: WorkflowRoutingOptions<WorkflowStep>;
  readonly diagnostics: readonly WorkflowRoutingDiagnostic[];
}
export interface ProjectVnextWorkflowInputInput {
  readonly bindings: vnextFlow.HexasyncCompilerBindings;
  readonly workflowRef: WorkflowRef;
  readonly revision: WorkflowRevision;
  readonly workflow: Readonly<Record<string, unknown>>;
  readonly registrySnapshot: vnextFlow.VnextRegistrySnapshot;
}
export interface VnextNeutralElementData {
  readonly source: RecordValue;
  readonly registration?: vnextFlow.VnextRegistryEntry;
}
export interface VnextNeutralEdgeData {
  readonly route: vnextFlow.VnextCanonicalRoute;
}

type RecordValue = Readonly<Record<string, unknown>>;
type VnextCanonicalRoute = vnextFlow.VnextCanonicalRoute;
type VnextRegistryEntry = vnextFlow.VnextRegistryEntry;
type VnextStepMetadata = vnextFlow.VnextStepMetadata;
type VnextGraphDiagnostic = vnextFlow.VnextWorkflowGraph['diagnostics'][number];

const recordOf = (value: unknown): RecordValue | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as RecordValue : undefined;
const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;
const boundIdentityOf = (value: unknown, bindings: vnextFlow.HexasyncIdentityBindings): string | undefined => {
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : textOf(value);
  if (text === undefined) return undefined;
  const segment = bindings.identitySegment(text, 'key');
  return segment && 'value' in segment ? segment.value : undefined;
};
const lengthPrefixed = (value: string): string => `${value.length}:${value}`;
const projectedId = (kind: 'node' | 'group', identities: readonly string[]): string =>
  `vnext-${kind}|${identities.map(lengthPrefixed).join('|')}`;
const projectedPortId = (ownerId: string, direction: 'input' | 'output'): string =>
  `${ownerId}|port|${direction}`;
const projectedRouteId = (
  sourceNodeId: string,
  targetNodeId: string,
  route: VnextCanonicalRoute,
): string => [
  'vnext-route',
  lengthPrefixed(sourceNodeId),
  lengthPrefixed(route.kind),
  lengthPrefixed(route.sourceFamily),
  lengthPrefixed(route.role ?? ''),
  lengthPrefixed(route.label ?? ''),
  lengthPrefixed(targetNodeId),
].join('|');
const rebasePath = (scopePath: string, localPath: string): string =>
  scopePath === '$' ? localPath : `${scopePath}${localPath.slice(1)}`;
const registrySnapshotPath = (localPath: string): string =>
  localPath === '$.metadata'
    ? '$.registrySnapshot.entries'
    : `$.registrySnapshot${localPath.slice(1)}`;
const withoutNestedSteps = (steps: readonly unknown[]): readonly unknown[] => steps.map((raw) => {
  const step = recordOf(raw);
  if (step === undefined) return raw;
  const { steps: nested, ...shallow } = step;
  void nested;
  return shallow;
});
const entryFor = (
  entries: readonly VnextRegistryEntry[],
  provider: string | undefined,
): VnextRegistryEntry | undefined => provider === undefined
  ? undefined
  : entries.find(entry => entry.providerId === provider);
const scopeAllows = (entry: VnextRegistryEntry, ownerProvider: string | undefined): boolean =>
  entry.forSubprocess === undefined || entry.forSubprocess === ownerProvider;

interface ProjectionScope {
  readonly steps: readonly unknown[];
  readonly path: string;
  readonly identities: readonly string[];
  readonly parentGroupId?: string;
  readonly ownerProvider?: string;
  readonly topLevel: boolean;
  readonly ancestry: CollectionAncestry;
}
interface CollectionAncestry {
  readonly collection: readonly unknown[];
  readonly parent?: CollectionAncestry;
}
interface GroupDraft {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly parentId?: string;
  readonly memberIds: string[];
  readonly ports: readonly [
    { readonly id: string; readonly direction: 'input'; readonly kind: string },
    { readonly id: string; readonly direction: 'output'; readonly kind: string },
  ];
  readonly data: VnextNeutralElementData;
}
interface PendingDiagnostic {
  readonly code: string;
  readonly severity: 'info' | 'warning' | 'error';
  readonly message: string;
  readonly path: string;
  readonly fallbackKind: WorkflowElementKind;
  readonly fallbackId?: string;
}
const hasAncestorCollection = (
  ancestry: CollectionAncestry,
  collection: readonly unknown[],
): boolean => {
  let current: CollectionAncestry | undefined = ancestry;
  while (current !== undefined) {
    if (current.collection === collection) return true;
    current = current.parent;
  }
  return false;
};

/** Projects the verified vNext compiler result into the renderer-independent input boundary. */
export function projectVnextWorkflowInput(
  input: ProjectVnextWorkflowInputInput,
): WorkflowInput<VnextNeutralElementData, VnextNeutralEdgeData, VnextNeutralElementData> {
  const identityOf = (value: unknown): string | undefined => boundIdentityOf(value, input.bindings);
  const rootSteps: readonly unknown[] = Array.isArray(input.workflow.steps) ? input.workflow.steps : [];
  const rootGraph = input.bindings.compileVnextWorkflowGraph({
    workflow: input.workflow,
    metadata: input.registrySnapshot.entries,
  });
  const nodes: WorkflowNode<VnextNeutralElementData>[] = [];
  const edges: WorkflowEdge<VnextNeutralEdgeData>[] = [];
  const groupDrafts: GroupDraft[] = [];
  const groupById = new Map<string, GroupDraft>();
  const nodeIdByPath = new Map<string, string>();
  const pendingDiagnostics: PendingDiagnostic[] = [];
  const rootAncestry: CollectionAncestry = { collection: rootSteps };
  const scopes: ProjectionScope[] = [{
    steps: rootSteps,
    path: '$',
    identities: [],
    topLevel: true,
    ancestry: rootAncestry,
  }];

  const retainDiagnostic = (
    diagnostic: VnextGraphDiagnostic,
    scopePath: string,
    fallbackId?: string,
    registryDiagnostic = false,
  ): void => {
    pendingDiagnostics.push({
      code: diagnostic.code,
      severity: diagnostic.severity,
      message: diagnostic.message,
      path: registryDiagnostic
        ? registrySnapshotPath(diagnostic.source.path)
        : rebasePath(scopePath, diagnostic.source.path),
      fallbackKind: fallbackId === undefined ? 'workflow' : 'node',
      ...(fallbackId === undefined ? {} : { fallbackId }),
    });
  };

  for (const diagnostic of input.registrySnapshot.diagnostics) {
    retainDiagnostic(diagnostic, '$', undefined, true);
  }

  for (let scopeIndex = 0; scopeIndex < scopes.length; scopeIndex += 1) {
    const scope = scopes[scopeIndex]!;
    const graph = scope.topLevel
      ? rootGraph
      : input.bindings.compileVnextWorkflowGraph({
        workflow: { name: 'subprocess', steps: withoutNestedSteps(scope.steps) },
        metadata: input.registrySnapshot.entries,
      });
    const rawByIdentity = new Map<string, { readonly step: RecordValue; readonly index: number }>();
    scope.steps.forEach((raw, index) => {
      const step = recordOf(raw);
      const identity = identityOf(step?.key);
      if (step !== undefined && identity !== undefined && !rawByIdentity.has(identity)) {
        rawByIdentity.set(identity, { step, index });
      }
    });
    const neutralIdByCanonicalId = new Map<string, string>();

    for (const canonicalNode of graph.nodes) {
      const rawEntry = rawByIdentity.get(canonicalNode.sourceIdentity);
      if (rawEntry === undefined) continue;
      const stepPath = `${scope.path === '$' ? '$' : scope.path}.steps[${rawEntry.index}]`;
      const nodeId = projectedId('node', [...scope.identities, canonicalNode.sourceIdentity]);
      const provider = textOf(rawEntry.step.provider);
      const registration = entryFor(input.registrySnapshot.entries, provider);
      const ports = canonicalNode.ports.map(port => ({
        id: projectedPortId(nodeId, port.direction),
        direction: port.direction,
        kind: port.kind,
      }));
      nodes.push({
        id: nodeId,
        kind: canonicalNode.kind,
        title: canonicalNode.sourceIdentity,
        ...(scope.parentGroupId === undefined ? {} : { parentId: scope.parentGroupId }),
        ports,
        data: {
          source: rawEntry.step,
          ...(registration === undefined ? {} : { registration }),
        },
      });
      neutralIdByCanonicalId.set(canonicalNode.id, nodeId);
      nodeIdByPath.set(stepPath, nodeId);
      if (scope.parentGroupId !== undefined) groupById.get(scope.parentGroupId)?.memberIds.push(nodeId);

      if (registration !== undefined && !scopeAllows(registration, scope.ownerProvider)) {
        pendingDiagnostics.push({
          code: 'VNEXT_PROVIDER_OUT_OF_SCOPE',
          severity: 'warning',
          message: `Provider '${registration.providerId}' is not registered for this workflow scope.`,
          path: `${stepPath}.provider`,
          fallbackKind: 'node',
          fallbackId: nodeId,
        });
      }

      if (registration?.isSubProcess === true && Array.isArray(rawEntry.step.steps)) {
        const groupId = projectedId('group', [...scope.identities, canonicalNode.sourceIdentity]);
        const group: GroupDraft = {
          id: groupId,
          kind: 'subprocess',
          title: canonicalNode.sourceIdentity,
          ...(scope.parentGroupId === undefined ? {} : { parentId: scope.parentGroupId }),
          memberIds: [],
          ports: [
            { id: projectedPortId(groupId, 'input'), direction: 'input', kind: 'input' },
            { id: projectedPortId(groupId, 'output'), direction: 'output', kind: 'output' },
          ],
          data: { source: rawEntry.step, registration },
        };
        groupDrafts.push(group);
        groupById.set(groupId, group);
        if (scope.parentGroupId !== undefined) groupById.get(scope.parentGroupId)?.memberIds.push(groupId);
        const nestedSteps = rawEntry.step.steps;
        if (!hasAncestorCollection(scope.ancestry, nestedSteps)) {
          scopes.push({
            steps: nestedSteps,
            path: stepPath,
            identities: [...scope.identities, canonicalNode.sourceIdentity],
            parentGroupId: groupId,
            ownerProvider: registration.providerId,
            topLevel: false,
            ancestry: { collection: nestedSteps, parent: scope.ancestry },
          });
        }
      }
    }

    for (const diagnostic of graph.diagnostics) {
      if (!scope.topLevel && diagnostic.code === 'DUPLICATE_VNEXT_PROVIDER') continue;
      const neutralElementId = diagnostic.elementId === undefined
        ? undefined
        : neutralIdByCanonicalId.get(diagnostic.elementId);
      retainDiagnostic(
        diagnostic,
        scope.path,
        neutralElementId,
        diagnostic.source.path === '$.metadata',
      );
    }

    const routeByEdgeId = new Map<string, VnextCanonicalRoute>();
    for (const route of graph.routes) {
      for (const edge of graph.edges) {
        if (edge.id.startsWith(`${route.id}|edge|`)) routeByEdgeId.set(edge.id, route);
      }
    }
    for (const canonicalEdge of graph.edges) {
      const route = routeByEdgeId.get(canonicalEdge.id);
      if (route === undefined || (!scope.topLevel && route.sourceFamily === 'inline-routes')) continue;
      const sourceNodeId = neutralIdByCanonicalId.get(canonicalEdge.source.nodeId);
      const targetNodeId = neutralIdByCanonicalId.get(canonicalEdge.target.nodeId);
      if (sourceNodeId === undefined || targetNodeId === undefined) continue;
      const routeId = projectedRouteId(sourceNodeId, targetNodeId, route);
      const sourcePortId = projectedPortId(sourceNodeId, 'output');
      const projectedRoute: VnextCanonicalRoute = {
        ...route,
        id: routeId,
        sourceNodeId,
        sourcePortId,
        provenance: route.provenance.map(pointer => ({
          ...pointer,
          path: rebasePath(scope.path, pointer.path),
        })),
      };
      edges.push({
        id: `vnext-edge|${lengthPrefixed(routeId)}`,
        source: { nodeId: sourceNodeId, portId: sourcePortId },
        target: { nodeId: targetNodeId, portId: projectedPortId(targetNodeId, 'input') },
        kind: canonicalEdge.kind,
        ...(route.label === undefined ? {} : { label: route.label }),
        data: { route: projectedRoute },
      });
    }
  }

  const diagnostics: WorkflowInputDiagnostic[] = [];
  const diagnosticKeys = new Set<string>();
  const stepPaths = [...nodeIdByPath.keys()].sort((left, right) => right.length - left.length);
  for (const diagnostic of pendingDiagnostics) {
    const ownerPath = stepPaths.find(path =>
      diagnostic.path === path
      || diagnostic.path.startsWith(`${path}.`)
      || diagnostic.path.startsWith(`${path}[`));
    const id = ownerPath === undefined ? diagnostic.fallbackId : nodeIdByPath.get(ownerPath);
    const kind: WorkflowElementKind = id === undefined ? diagnostic.fallbackKind : 'node';
    const key = [diagnostic.code, diagnostic.message, diagnostic.path, id ?? ''].join('\u0000');
    if (diagnosticKeys.has(key)) continue;
    diagnosticKeys.add(key);
    diagnostics.push({
      code: diagnostic.code,
      severity: diagnostic.severity,
      message: diagnostic.message,
      elementRef: { kind, path: diagnostic.path, ...(id === undefined ? {} : { id }) },
    });
  }

  const groups: WorkflowGroup<VnextNeutralElementData>[] = groupDrafts.map(group => ({
    id: group.id,
    kind: group.kind,
    title: group.title,
    ...(group.parentId === undefined ? {} : { parentId: group.parentId }),
    memberIds: group.memberIds,
    ports: group.ports,
    data: group.data,
  }));
  return {
    schemaVersion: WORKFLOW_INPUT_SCHEMA_VERSION,
    workflowRef: input.workflowRef,
    revision: input.revision,
    nodes,
    edges,
    groups,
    diagnostics,
  };
}

const workflowSemanticKind = (metadata: VnextStepMetadata): string => {
  const normalized = metadata.stepKind.trim().toLowerCase();
  const provider = metadata.providerId.trim().toLowerCase();
  if (normalized === 'start' || normalized === 'begin') return 'start';
  if (normalized === 'if' || provider === 'if' || provider.endsWith('.if.v1')) return 'if';
  if (normalized === 'switch' || provider === 'switch' || provider.endsWith('.switch.v1')) return 'switch';
  if (metadata.routeKeys?.length === 2
    && metadata.routeKeys.includes('true')
    && metadata.routeKeys.includes('false')) return 'if';
  return normalized;
};

/**
 * Projects real `hexasync.workflows` documents into the current workflow
 * contract. Provider registry metadata supplies entry and decision semantics;
 * authored workflow and step objects remain untouched.
 */
export function adaptVnextWorkflowDefinition(
  input: VnextWorkflowDefinitionAdapterInput,
): VnextWorkflowDefinitionAdapterResult {
  const identityOf = (value: unknown): string | undefined => boundIdentityOf(value, input.bindings);
  const metadataByProvider = new Map<string, VnextStepMetadata>();
  const diagnostics: WorkflowRoutingDiagnostic[] = [];
  for (const metadata of input.metadata) {
    if (!metadataByProvider.has(metadata.providerId)) {
      metadataByProvider.set(metadata.providerId, metadata);
      continue;
    }
    diagnostics.push({
      id: JSON.stringify(['VNEXT_DUPLICATE_PROVIDER_COMPATIBILITY', metadata.providerId]),
      code: 'VNEXT_DUPLICATE_PROVIDER_COMPATIBILITY',
      workflowPath: [],
      readerId: 'hexasync-workflows',
      safeMessage: `Provider '${metadata.providerId}' has multiple registry entries; the first entry is used.`,
    });
  }

  const providerRegistry: Record<string, { readonly stepKind: string }> = {};
  for (const metadata of metadataByProvider.values()) {
    providerRegistry[metadata.providerId] = Object.freeze({
      stepKind: workflowSemanticKind(metadata),
    });
  }

  const adapt = (
    sourceWorkflow: RecordValue,
    fallbackIdentity: string,
    parentPath: readonly string[],
  ): WorkflowDefinition<WorkflowStep> => {
    const identity = textOf(sourceWorkflow.id)
      ?? textOf(sourceWorkflow.key)
      ?? textOf(sourceWorkflow.name)
      ?? fallbackIdentity;
    const workflowPath = [...parentPath, identity];
    const rawSteps = Array.isArray(sourceWorkflow.steps) ? sourceWorkflow.steps : [];
    const steps = rawSteps.filter((candidate): candidate is RecordValue =>
      candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate));
    const entries = steps.filter(step => {
      const provider = textOf(step.provider);
      return provider !== undefined && providerRegistry[provider]?.stepKind === 'start';
    });
    const entryStepIdentity = identityOf(entries[0]?.id ?? entries[0]?.key)
      ?? identityOf(steps[0]?.id ?? steps[0]?.key);

    if (entries.length === 0 && entryStepIdentity !== undefined) {
      diagnostics.push({
        id: JSON.stringify(['VNEXT_ENTRY_FALLBACK', workflowPath]),
        code: 'VNEXT_ENTRY_FALLBACK',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: 'vNext workflow has no registered start provider; the first identified step is used.',
      });
    } else if (entries.length > 1) {
      diagnostics.push({
        id: JSON.stringify(['VNEXT_MULTIPLE_STARTS_COMPATIBILITY', workflowPath]),
        code: 'VNEXT_MULTIPLE_STARTS_COMPATIBILITY',
        workflowPath,
        sourceStepIdentity: entryStepIdentity,
        safeMessage: 'vNext workflow has multiple registered start steps; the first authored start is used.',
        safeDetails: { entryCount: entries.length },
      });
    }

    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index]!;
      const provider = textOf(step.provider);
      const stepIdentity = identityOf(step.id ?? step.key);
      if (provider !== undefined && !metadataByProvider.has(provider)) {
        diagnostics.push({
          id: JSON.stringify(['VNEXT_PROVIDER_UNREGISTERED', workflowPath, stepIdentity, provider]),
          code: 'VNEXT_PROVIDER_UNREGISTERED',
          workflowPath,
          sourceStepIdentity: stepIdentity,
          sourcePath: ['provider'],
          readerId: 'hexasync-workflows',
          safeMessage: `vNext provider '${provider}' is not registered.`,
        });
      }
      if (Object.prototype.hasOwnProperty.call(step, 'routing')) {
        diagnostics.push({
          id: JSON.stringify(['VNEXT_ROUTING_FIELD_UNSUPPORTED', workflowPath, stepIdentity]),
          code: 'VNEXT_ROUTING_FIELD_UNSUPPORTED',
          workflowPath,
          sourceStepIdentity: stepIdentity,
          sourcePath: ['routing'],
          readerId: 'hexasync-workflows',
          safeMessage: 'Captured workflows-automation routing serialization is not a supported backend route field.',
        });
      }
    }

    const subWorkflows = steps.flatMap((step, index) => {
      if (!Array.isArray(step.steps) || step.steps.length === 0) return [];
      const stepIdentity = identityOf(step.id ?? step.key) ?? `step-${index}`;
      return [adapt({
        id: `${stepIdentity}:workflow`,
        name: `${stepIdentity} nested workflow`,
        steps: step.steps,
      }, `${stepIdentity}:workflow`, workflowPath)];
    });

    return {
      id: identity,
      name: textOf(sourceWorkflow.name) ?? identity,
      routingFamily: 'hexasync-workflows',
      steps: steps as readonly WorkflowStep[],
      ...(entryStepIdentity === undefined ? {} : { entryStepIdentity }),
      ...(subWorkflows.length === 0 ? {} : { subWorkflows }),
    };
  };

  const workflow = adapt(input.workflow, 'workflow', []);
  return Object.freeze({
    workflow,
    routingOptions: Object.freeze({
      providerRegistry: Object.freeze(providerRegistry) as WorkflowProviderRegistry,
    }),
    diagnostics: Object.freeze(diagnostics.map(diagnostic => Object.freeze(diagnostic))),
  });
}
