import {
  computeInitialLayout,
  type InitialLayoutRequest,
  type InitialLayoutResult,
} from './initialLayout.js';
import {
  type WorkflowPresentationCapabilities,
  type WorkflowPresentationState,
} from './presentationEditing.js';
import {
  WorkflowDesignValidationError,
  defineWorkflowDesign,
  defineInternalWorkflowDesign,
  type EdgeDesign,
  type NestedWorkflowDesign,
  type NodeDesign,
  type WorkflowDesign,
} from './workflowDesign.js';
import {
  deriveWorkflowInteractionAvailability,
  type WorkflowInteractionAvailability,
} from './workflowInteractionAvailability.js';
import {
  defineWorkflowInteractionHandlers,
  type WorkflowInteractionHandlers,
} from './workflowInteractions.js';
import {
  computeWorkflowNavigation,
  type WorkflowNavigationIdentity,
  type WorkflowNavigationRequest,
  type WorkflowNavigationResult,
} from './workflowNavigation.js';

export interface WorkflowDesignTopology {
  readonly nodes: readonly Pick<NodeDesign, 'workflowPath' | 'nodeId'>[];
  readonly edges: readonly Pick<EdgeDesign, 'workflowPath' | 'edgeId'>[];
  readonly workflows: readonly Pick<NestedWorkflowDesign, 'workflowPath' | 'workflowId'>[];
}

export interface ApplyDesignDiagnostic {
  readonly code: 'WORKFLOW_DESIGN_STALE_IDENTITY';
  readonly kind: 'node' | 'edge' | 'workflow';
  readonly workflowPath: readonly string[];
  readonly identity: string;
  readonly path: string;
}

export interface ApplyDesignCounts {
  readonly nodes: number;
  readonly edges: number;
  readonly workflows: number;
}

export interface ApplyDesignResult {
  readonly design: WorkflowDesign;
  readonly applied: ApplyDesignCounts;
  readonly ignored: ApplyDesignCounts;
  readonly diagnostics: readonly ApplyDesignDiagnostic[];
}

export type WorkflowDesignerLayoutRequestFactory = (
  currentDesign: WorkflowDesign,
) => InitialLayoutRequest;

export type WorkflowDesignerNavigationRequestFactory = (
  currentDesign: WorkflowDesign,
) => WorkflowNavigationRequest;

export type WorkflowDesignerNavigation = NonNullable<
  WorkflowNavigationRequest['navigation']
>;

export interface WorkflowDesignerFacadeOptions {
  readonly initialDesign: WorkflowDesign;
  readonly topology: WorkflowDesignTopology;
  readonly layoutRequest: InitialLayoutRequest | WorkflowDesignerLayoutRequestFactory;
  readonly navigationRequest: WorkflowNavigationRequest | WorkflowDesignerNavigationRequestFactory;
  readonly handlers: WorkflowInteractionHandlers;
  readonly capabilities: WorkflowPresentationCapabilities;
}

export interface WorkflowDesignerFacade {
  readonly getCurrentDesign: () => WorkflowDesign;
  readonly applyDesign: (design: unknown) => ApplyDesignResult;
  readonly resetDesign: () => WorkflowDesign;
  readonly relayout: () => InitialLayoutResult;
  readonly focus: (target: WorkflowNavigationIdentity) => WorkflowNavigationResult;
  readonly navigate: (navigation: WorkflowDesignerNavigation) => WorkflowNavigationResult;
  readonly getInteractionAvailability: () => WorkflowInteractionAvailability;
  readonly dispose: () => void;
}

export class WorkflowDesignerDisposedError extends Error {
  constructor() {
    super('Workflow designer facade has been disposed.');
    this.name = 'WorkflowDesignerDisposedError';
  }
}

const rendererDesignCommits = new WeakMap<
  WorkflowDesignerFacade['applyDesign'],
  WorkflowDesignerFacade['applyDesign']
>();

/** Private renderer entry point; unregistered methods retain their public dispatch semantics. */
export const applyRendererWorkflowDesign = (
  designer: WorkflowDesignerFacade,
  input: unknown,
): ApplyDesignResult => {
  const applyDesign = designer.applyDesign;
  const commit = rendererDesignCommits.get(applyDesign);
  return commit === undefined
    ? Reflect.apply(applyDesign, designer, [input])
    : commit(input);
};

const CAPABILITY_KEYS = Object.freeze([
  'moveNode',
  'resizeNode',
  'editWaypoints',
  'editNodeStyle',
  'editEdgeStyle',
  'collapseWorkflow',
] as const satisfies readonly (keyof WorkflowPresentationCapabilities)[]);

const snapshotCapabilities = (
  input: WorkflowPresentationCapabilities,
): WorkflowPresentationCapabilities => {
  if (typeof input !== 'object' || input === null) {
    throw new TypeError('Workflow designer capabilities must be an object.');
  }

  const snapshot = Object.create(null) as Record<
    keyof WorkflowPresentationCapabilities,
    boolean
  >;
  for (const key of CAPABILITY_KEYS) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(input, key);
    } catch (cause) {
      throw new TypeError(`Workflow designer capability "${key}" could not be inspected.`, {
        cause,
      });
    }
    if (descriptor === undefined || !('value' in descriptor)) {
      throw new TypeError(`Workflow designer capability "${key}" must be an own data property.`);
    }
    if (typeof descriptor.value !== 'boolean') {
      throw new TypeError(`Workflow designer capability "${key}" must be a boolean.`);
    }
    snapshot[key] = descriptor.value;
  }
  return Object.freeze(snapshot);
};

const presentationIdentityKey = (
  workflowPath: readonly string[],
  id: string,
): string => JSON.stringify([workflowPath, id]);

type PropertyOverride = readonly [key: PropertyKey, value: unknown];

const isObjectValue = (value: unknown): value is object => (
  (typeof value === 'object' && value !== null) || typeof value === 'function'
);

const ownDataValue = (
  source: unknown,
  key: PropertyKey,
): { readonly found: true; readonly value: unknown } | { readonly found: false } => {
  if (!isObjectValue(source)) return { found: false };
  const descriptor = Object.getOwnPropertyDescriptor(source, key);
  return descriptor !== undefined && 'value' in descriptor
    ? { found: true, value: descriptor.value }
    : { found: false };
};

const composeOwnProperties = <T>(
  source: T,
  overrides: readonly PropertyOverride[],
  omitted: readonly PropertyKey[] = [],
): T => {
  if (!isObjectValue(source)) return source;
  const overrideKeys = new Set(overrides.map(([key]) => key));
  const omittedKeys = new Set(omitted);
  const array = Array.isArray(source);
  const target = array ? [] : Object.create(Object.getPrototypeOf(source));
  let lengthDescriptor: PropertyDescriptor | undefined;

  for (const key of Reflect.ownKeys(source)) {
    if (overrideKeys.has(key) || omittedKeys.has(key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor === undefined) {
      throw new TypeError('Workflow designer request changed during composition.');
    }
    if (array && key === 'length') {
      lengthDescriptor = descriptor;
      continue;
    }
    Object.defineProperty(target, key, descriptor);
  }
  for (const [key, value] of overrides) {
    Object.defineProperty(target, key, {
      configurable: false,
      enumerable: true,
      value,
      writable: false,
    });
  }
  if (lengthDescriptor !== undefined && !overrideKeys.has('length') && !omittedKeys.has('length')) {
    Object.defineProperty(target, 'length', lengthDescriptor);
  }
  return target as T;
};

const identityKeyFromUnknown = (
  workflowPath: unknown,
  id: unknown,
): string | undefined => {
  if (typeof id !== 'string' || !Array.isArray(workflowPath)) return undefined;
  const lengthDescriptor = Object.getOwnPropertyDescriptor(workflowPath, 'length');
  const length = lengthDescriptor?.value;
  if (
    typeof length !== 'number'
    || !Number.isSafeInteger(length)
    || length < 0
    || length > 128
  ) {
    return undefined;
  }
  const path = new Array<string>(length);
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(workflowPath, String(index));
    if (descriptor === undefined || !('value' in descriptor) || typeof descriptor.value !== 'string') {
      return undefined;
    }
    path[index] = descriptor.value;
  }
  return presentationIdentityKey(path, id);
};

type TopologySnapshot = Readonly<{
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
  workflows: ReadonlySet<string>;
}>;

const topologyError = (message: string, cause?: unknown): never => {
  throw new TypeError(message, cause === undefined ? undefined : { cause });
};

const reflectTopology = <T>(operation: () => T, message: string): T => {
  try {
    return operation();
  } catch (cause) {
    return topologyError(message, cause);
  }
};

const topologyDataValue = (
  source: object,
  key: PropertyKey,
  message: string,
  enumerable = true,
): unknown => {
  const descriptor = reflectTopology(
    () => Object.getOwnPropertyDescriptor(source, key),
    message,
  );
  if (
    descriptor === undefined
    || !('value' in descriptor)
    || (enumerable && descriptor.enumerable !== true)
  ) {
    return topologyError(message);
  }
  return descriptor.value;
};

const snapshotTopologyPath = (input: unknown, label: string): readonly string[] => {
  if (!reflectTopology(() => Array.isArray(input), `${label} could not be inspected.`)) {
    return topologyError(`${label} must be an array.`);
  }
  const source = input as unknown[];
  const length = topologyDataValue(source, 'length', `${label} length is invalid.`, false);
  if (
    typeof length !== 'number'
    || !Number.isSafeInteger(length)
    || length < 1
    || length > 128
  ) {
    return topologyError(`${label} must contain between 1 and 128 path segments.`);
  }
  const result = new Array<string>(length);
  for (let index = 0; index < length; index += 1) {
    const segment = topologyDataValue(
      source,
      String(index),
      `${label}[${index}] must be an own data property.`,
    );
    if (typeof segment !== 'string' || segment.trim().length === 0) {
      return topologyError(`${label}[${index}] must be a non-blank string.`);
    }
    result[index] = segment;
  }
  return Object.freeze(result);
};

/**
 * ⛔ WHICH DUPLICATES ARE ACTUALLY IMPOSSIBLE, PER KIND — this must mirror `defineWorkflowDesign`.
 *
 * `workflowDesign.ts` scopes NODE identity by `[workflowPath, nodeId]` and edge/nested-workflow
 * identity by the bare id. So one `nodeId` MAY legitimately appear in two different nested workflow
 * paths, while one `edgeId` or `workflowId` may not. A single flat uniqueness check over all three
 * kinds was over-strict for nodes: it rejected topologies whose corresponding design
 * `defineWorkflowDesign` accepts, and it made the structured check below unreachable for them.
 */
const TOPOLOGY_IDENTITY_IS_PATH_SCOPED: Readonly<Record<'node' | 'edge' | 'workflow', boolean>> =
  Object.freeze({ node: true, edge: false, workflow: false });

const snapshotTopologyCollection = (
  input: unknown,
  kind: 'node' | 'edge' | 'workflow',
  identityField: 'nodeId' | 'edgeId' | 'workflowId',
): ReadonlySet<string> => {
  const label = `Workflow designer ${kind} topology`;
  if (!reflectTopology(() => Array.isArray(input), `${label} could not be inspected.`)) {
    return topologyError(`${label} must be an array.`);
  }
  const source = input as unknown[];
  const length = topologyDataValue(source, 'length', `${label} length is invalid.`, false);
  if (
    typeof length !== 'number'
    || !Number.isSafeInteger(length)
    || length < 0
    || length > 20_000
  ) {
    return topologyError(`${label} has an invalid length.`);
  }
  const result = new Set<string>();
  const recordIdentities = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    const entry = topologyDataValue(
      source,
      String(index),
      `${label}[${index}] must be an own data property.`,
    );
    if (entry === null || typeof entry !== 'object') {
      return topologyError(`${label}[${index}] must be an object.`);
    }
    const workflowPath = snapshotTopologyPath(
      topologyDataValue(
        entry,
        'workflowPath',
        `${label}[${index}].workflowPath must be an own data property.`,
      ),
      `${label}[${index}].workflowPath`,
    );
    const identity = topologyDataValue(
      entry,
      identityField,
      `${label}[${index}].${identityField} must be an own data property.`,
    );
    if (typeof identity !== 'string' || identity.trim().length === 0) {
      return topologyError(`${label}[${index}].${identityField} must be a non-blank string.`);
    }
    if (!TOPOLOGY_IDENTITY_IS_PATH_SCOPED[kind]) {
      if (recordIdentities.has(identity)) {
        return topologyError(
          `${label} contains an identity that cannot be represented twice in one workflow design.`,
        );
      }
      recordIdentities.add(identity);
    }
    const key = presentationIdentityKey(workflowPath, identity);
    if (result.has(key)) {
      return topologyError(`${label} contains a duplicate structured identity.`);
    }
    result.add(key);
  }
  return result;
};

const snapshotTopology = (input: WorkflowDesignTopology): TopologySnapshot => {
  if (input === null || typeof input !== 'object') {
    return topologyError('Workflow designer topology must be an object.');
  }
  return Object.freeze({
    nodes: snapshotTopologyCollection(
      topologyDataValue(input, 'nodes', 'Workflow designer topology.nodes is invalid.'),
      'node',
      'nodeId',
    ),
    edges: snapshotTopologyCollection(
      topologyDataValue(input, 'edges', 'Workflow designer topology.edges is invalid.'),
      'edge',
      'edgeId',
    ),
    workflows: snapshotTopologyCollection(
      topologyDataValue(input, 'workflows', 'Workflow designer topology.workflows is invalid.'),
      'workflow',
      'workflowId',
    ),
  });
};

const sameWorkflowPath = (
  left: readonly string[],
  right: readonly string[],
): boolean => (
  left.length === right.length
  && left.every((segment, index) => segment === right[index])
);

const designAsPresentation = (design: WorkflowDesign): WorkflowPresentationState => Object.freeze({
  nodes: Object.freeze(Object.values(design.nodes)),
  edges: Object.freeze(Object.values(design.edges)),
  workflows: Object.freeze(Object.values(design.workflows ?? {})),
});

const compareCodeUnits = (left: string, right: string): number => (
  left < right ? -1 : left > right ? 1 : 0
);

const freezeSortedRecord = <T>(entries: Iterable<readonly [string, T]>): Readonly<Record<string, T>> => {
  const sorted = [...entries].sort(([left], [right]) => compareCodeUnits(left, right));
  return Object.freeze(Object.fromEntries(sorted)) as Readonly<Record<string, T>>;
};

/**
 * `retained` supplies the scalar families — `viewport` and `extensions` — when `source` omits them.
 *
 * ⛔ WHY IT IS NOT JUST `source`. `applyDesign` MERGES `nodes`, `edges` and `workflows`: an incoming
 * design that mentions one moved node keeps every other entry. `viewport` and `extensions` used to be
 * taken wholesale from the incoming design, so the ordinary renderer round trip — push a node-move
 * delta through `applyDesign` — silently erased the user's pan/zoom and every host extension, with
 * `applied: {nodes: 1}`, `ignored: 0` and no diagnostic. Merge semantics for three families and
 * replace semantics for the other two was an asymmetry, not a policy. An incoming design that DOES
 * carry them still wins; only omission now falls back.
 */
const assembleDesign = (
  source: WorkflowDesign,
  nodes: Readonly<Record<string, NodeDesign>>,
  edges: Readonly<Record<string, EdgeDesign>>,
  workflows: Readonly<Record<string, NestedWorkflowDesign>> | undefined,
  retained: WorkflowDesign = source,
): WorkflowDesign => {
  const viewport = source.viewport ?? retained.viewport;
  const extensions = source.extensions ?? retained.extensions;
  return Object.freeze({
    schemaVersion: source.schemaVersion,
    workflowPath: source.workflowPath,
    nodes,
    edges,
    ...(workflows === undefined ? {} : { workflows }),
    ...(viewport === undefined ? {} : { viewport }),
    ...(extensions === undefined ? {} : { extensions }),
  });
};

const assertInitialTopology = (
  design: WorkflowDesign,
  topology: TopologySnapshot,
): void => {
  for (const node of Object.values(design.nodes)) {
    if (!topology.nodes.has(presentationIdentityKey(node.workflowPath, node.nodeId))) {
      throw new TypeError('Initial workflow design contains a node outside the current topology.');
    }
  }
  for (const edge of Object.values(design.edges)) {
    if (!topology.edges.has(presentationIdentityKey(edge.workflowPath, edge.edgeId))) {
      throw new TypeError('Initial workflow design contains an edge outside the current topology.');
    }
  }
  for (const workflow of Object.values(design.workflows ?? {})) {
    if (!topology.workflows.has(
      presentationIdentityKey(workflow.workflowPath, workflow.workflowId),
    )) {
      throw new TypeError('Initial workflow design contains a nested workflow outside the current topology.');
    }
  }
};

const staleDiagnostic = (
  kind: ApplyDesignDiagnostic['kind'],
  workflowPath: readonly string[],
  identity: string,
  path: string,
): ApplyDesignDiagnostic => Object.freeze({
  code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
  kind,
  workflowPath,
  identity,
  path,
});

/**
 * The record key an existing entry already occupies for one scoped identity, if any.
 *
 * ⛔ WHY MERGING BY RECORD KEY WAS WRONG. `defineWorkflowDesign` accepts TWO key forms for a node —
 * the bare `nodeId` or `JSON.stringify(['node', workflowPath, nodeId])` — and validates that no two
 * entries share the scoped identity `[workflowPath, nodeId]`. Keying the merge by the incoming record
 * key let both forms of ONE node coexist: `applyDesign` reported `applied: {nodes: 1}` with no
 * diagnostic, and the design it returned could not be re-validated at all. `getCurrentDesign()` then
 * handed the host a design that renders the node twice and that `designStore.save()` throws
 * `WORKFLOW_DESIGN_IDENTITY_COLLISION` on. Keying the merge by scoped identity is what makes
 * `applyDesign`'s own output a legal `WorkflowDesign` again.
 */
const identityIndex = <T>(
  entries: ReadonlyMap<string, T>,
  identityOf: (entry: T) => string,
): Map<string, string> => {
  const index = new Map<string, string>();
  for (const [key, entry] of entries) index.set(identityOf(entry), key);
  return index;
};

const setByIdentity = <T>(
  entries: Map<string, T>,
  index: Map<string, string>,
  identity: string,
  key: string,
  entry: T,
): void => {
  const existing = index.get(identity);
  if (existing !== undefined && existing !== key) entries.delete(existing);
  entries.set(key, entry);
  index.set(identity, key);
};

const mergeDesign = (
  current: WorkflowDesign,
  incoming: WorkflowDesign,
  topology: TopologySnapshot,
): ApplyDesignResult => {
  const incomingNodes = Object.entries(incoming.nodes);
  const incomingEdges = Object.entries(incoming.edges);
  const incomingWorkflows = Object.entries(incoming.workflows ?? {});
  const nodeEntries = new Map(incomingNodes.length === 0 ? [] : Object.entries(current.nodes));
  const edgeEntries = new Map(incomingEdges.length === 0 ? [] : Object.entries(current.edges));
  const workflowEntries = new Map(incomingWorkflows.length === 0 ? [] : Object.entries(current.workflows ?? {}));
  const nodeIndex = identityIndex(
    nodeEntries,
    node => presentationIdentityKey(node.workflowPath, node.nodeId),
  );
  const edgeIndex = identityIndex(
    edgeEntries,
    edge => presentationIdentityKey(edge.workflowPath, edge.edgeId),
  );
  const workflowIndex = identityIndex(
    workflowEntries,
    workflow => presentationIdentityKey(workflow.workflowPath, workflow.workflowId),
  );
  const diagnostics: ApplyDesignDiagnostic[] = [];
  let appliedNodes = 0;
  let appliedEdges = 0;
  let appliedWorkflows = 0;
  let ignoredNodes = 0;
  let ignoredEdges = 0;
  let ignoredWorkflows = 0;

  for (const [key, node] of incomingNodes) {
    const identity = presentationIdentityKey(node.workflowPath, node.nodeId);
    if (topology.nodes.has(identity)) {
      setByIdentity(nodeEntries, nodeIndex, identity, key, node);
      appliedNodes += 1;
    } else {
      diagnostics.push(staleDiagnostic(
        'node',
        node.workflowPath,
        node.nodeId,
        `$["nodes"][${JSON.stringify(key)}]`,
      ));
      ignoredNodes += 1;
    }
  }
  for (const [key, edge] of incomingEdges) {
    const identity = presentationIdentityKey(edge.workflowPath, edge.edgeId);
    if (topology.edges.has(identity)) {
      setByIdentity(edgeEntries, edgeIndex, identity, key, edge);
      appliedEdges += 1;
    } else {
      diagnostics.push(staleDiagnostic(
        'edge',
        edge.workflowPath,
        edge.edgeId,
        `$["edges"][${JSON.stringify(key)}]`,
      ));
      ignoredEdges += 1;
    }
  }
  for (const [key, workflow] of incomingWorkflows) {
    const identity = presentationIdentityKey(workflow.workflowPath, workflow.workflowId);
    if (topology.workflows.has(identity)) {
      setByIdentity(workflowEntries, workflowIndex, identity, key, workflow);
      appliedWorkflows += 1;
    } else {
      diagnostics.push(staleDiagnostic(
        'workflow',
        workflow.workflowPath,
        workflow.workflowId,
        `$["workflows"][${JSON.stringify(key)}]`,
      ));
      ignoredWorkflows += 1;
    }
  }

  diagnostics.sort((left, right) => compareCodeUnits(
    JSON.stringify([left.kind, left.workflowPath, left.identity]),
    JSON.stringify([right.kind, right.workflowPath, right.identity]),
  ));
  const design = assembleDesign(
    incoming,
    appliedNodes === 0 ? current.nodes : freezeSortedRecord(nodeEntries),
    appliedEdges === 0 ? current.edges : freezeSortedRecord(edgeEntries),
    appliedWorkflows === 0
      ? current.workflows ?? (incoming.workflows === undefined ? undefined : Object.freeze({}))
      : freezeSortedRecord(workflowEntries),
    current,
  );
  const applied = Object.freeze({
    nodes: appliedNodes,
    edges: appliedEdges,
    workflows: appliedWorkflows,
  });
  const ignored = Object.freeze({
    nodes: ignoredNodes,
    edges: ignoredEdges,
    workflows: ignoredWorkflows,
  });
  return Object.freeze({
    design,
    applied,
    ignored,
    diagnostics: Object.freeze(diagnostics),
  });
};


const projectFixedNavigationGeometry = (
  request: WorkflowNavigationRequest,
  design: WorkflowDesign,
): WorkflowNavigationRequest => {
  const sceneProperty = ownDataValue(request, 'scene');
  if (!sceneProperty.found) return request;
  const nodesProperty = ownDataValue(sceneProperty.value, 'nodes');
  if (!nodesProperty.found || !Array.isArray(nodesProperty.value)) return request;

  const geometry = new Map<string, NodeDesign>();
  for (const node of Object.values(design.nodes)) {
    if (node.position === undefined || node.size === undefined) continue;
    geometry.set(presentationIdentityKey(node.workflowPath, node.nodeId), node);
  }

  const nodeOverrides: PropertyOverride[] = [];
  for (const key of Reflect.ownKeys(nodesProperty.value)) {
    if (typeof key !== 'string' || key === 'length') continue;
    const descriptor = Object.getOwnPropertyDescriptor(nodesProperty.value, key);
    if (descriptor === undefined || !('value' in descriptor)) continue;
    const nodeValue = descriptor.value;
    const idProperty = ownDataValue(nodeValue, 'id');
    const pathProperty = ownDataValue(nodeValue, 'workflowPath');
    if (!idProperty.found || !pathProperty.found) continue;
    const identity = identityKeyFromUnknown(pathProperty.value, idProperty.value);
    const current = identity === undefined ? undefined : geometry.get(identity);
    if (current?.position === undefined || current.size === undefined) continue;
    nodeOverrides.push([key, composeOwnProperties(nodeValue, [[
      'bounds',
      {
        x: current.position.x,
        y: current.position.y,
        width: current.size.width,
        height: current.size.height,
      },
    ]])]);
  }
  if (nodeOverrides.length === 0) return request;

  const nodes = composeOwnProperties(nodesProperty.value, nodeOverrides);
  const scene = composeOwnProperties(sceneProperty.value, [['nodes', nodes]]);
  return composeOwnProperties(request, [['scene', scene]]);
};

interface NavigationDescriptorSnapshot {
  readonly revision: number;
  readonly prototype: object | null;
  readonly keys: readonly string[];
  readonly values: readonly unknown[];
  readonly children: readonly (number | undefined)[];
}

interface NavigationSnapshotAdmission {
  values: WeakMap<object, number>;
  descriptors: WeakMap<object, NavigationDescriptorSnapshot>;
  nextIdentity: number;
}

// Snapshot ordinary data descriptors, never caller getters. This admission key observes
// mutable fixed requests; non-data, cyclic or oversized inputs use the public validator.
const navigationSnapshotKey = (input: unknown, admission?: NavigationSnapshotAdmission): string | undefined => {
  if (admission !== undefined && input !== null && typeof input === 'object') {
    let remaining = 200000;
    const active = new WeakSet<object>();
    const visit = (value: unknown, depth: number): number | undefined => {
      if (--remaining < 0 || depth > 64) throw new Error('Uncacheable navigation input');
      if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return undefined;
      if (typeof value === 'number' && Number.isFinite(value)) return undefined;
      if (typeof value !== 'object' || active.has(value)) throw new Error('Uncacheable navigation input');
      const admitted = admission.values.get(value);
      if (admitted !== undefined) return admitted;
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== (Array.isArray(value) ? Array.prototype : Object.prototype) && prototype !== null) throw new Error('Uncacheable navigation input');
      const keys = Reflect.ownKeys(value);
      const previous = admission.descriptors.get(value);
      let changed = previous === undefined || previous.prototype !== prototype || previous.keys.length !== keys.length;
      let values: unknown[] | undefined = changed ? [] : undefined;
      let children: (number | undefined)[] | undefined = changed ? [] : undefined;
      let frozen = Object.isFrozen(value);
      active.add(value);
      for (let index = 0; index < keys.length; index++) {
        const key = keys[index]!;
        if (typeof key !== 'string') throw new Error('Uncacheable navigation input');
        const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
        if (!('value' in descriptor)) throw new Error('Uncacheable navigation input');
        const child = visit(descriptor.value, depth + 1);
        if (descriptor.value !== null && typeof descriptor.value === 'object' && !admission.values.has(descriptor.value)) frozen = false;
        if (!changed && (key !== previous!.keys[index] || !Object.is(descriptor.value, previous!.values[index]) || child !== previous!.children[index])) {
          changed = true;
          values = previous!.values.slice(0, index);
          children = previous!.children.slice(0, index);
        }
        if (changed) { values!.push(descriptor.value); children!.push(child); }
      }
      active.delete(value);
      const revision = changed ? ++admission.nextIdentity : previous!.revision;
      if (frozen) {
        admission.values.set(value, revision);
        admission.descriptors.delete(value);
      } else if (changed) admission.descriptors.set(value, {
        revision, prototype, keys: keys as string[], values: values!, children: children!,
      });
      return revision;
    };
    try { return `revision:${visit(input, 0)}`; } catch { return undefined; }
  }
  let remaining = 200000;
  const active = new WeakSet<object>();
  const tokens: unknown[] = [];
  const copy = (value: unknown, depth: number): void => {
    if (--remaining < 0 || depth > 64) throw new Error('Uncacheable navigation input');
    if (value === null) { tokens.push('null'); return; }
    if (value === undefined) { tokens.push('undefined'); return; }
    if (typeof value === 'string' || typeof value === 'boolean') { tokens.push(typeof value, value); return; }
    if (typeof value === 'number' && Number.isFinite(value)) { tokens.push('number', value); return; }
    if (typeof value !== 'object' || active.has(value)) throw new Error('Uncacheable navigation input');
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== (array ? Array.prototype : Object.prototype) && prototype !== null) throw new Error('Uncacheable navigation input');
    active.add(value);
    tokens.push(array ? 'array' : 'record', prototype === null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') throw new Error('Uncacheable navigation input');
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
      if (!('value' in descriptor)) throw new Error('Uncacheable navigation input');
      tokens.push('key', key);
      copy(descriptor.value, depth + 1);
    }
    active.delete(value);
    tokens.push('end');
  };
  try { copy(input, 0); return JSON.stringify(tokens); } catch { return undefined; }
};

/** Create one isolated renderer-neutral workflow designer lifecycle boundary. */
export const createWorkflowDesignerFacade = (
  options: WorkflowDesignerFacadeOptions,
): WorkflowDesignerFacade => {
  const initialDesign = defineWorkflowDesign(options.initialDesign);
  const topology = snapshotTopology(options.topology);
  assertInitialTopology(initialDesign, topology);
  let currentDesign = initialDesign;
  let disposed = false;

  const handlers = defineWorkflowInteractionHandlers(options.handlers);
  const capabilities = snapshotCapabilities(options.capabilities);
  const layoutRequest = options.layoutRequest;
  const navigationRequest = options.navigationRequest;
  const immutableNavigation: NavigationSnapshotAdmission = { values: new WeakMap(), descriptors: new WeakMap(), nextIdentity: 0 };
  let navigationGeometry: Readonly<{ key: string; requestKey: string | undefined; nodes: WorkflowDesign['nodes']; request: WorkflowNavigationRequest }> | undefined;
  let focusedNavigation: Readonly<{ key: string; result: WorkflowNavigationResult; indexes: ReadonlyMap<string, number> }> | undefined;
  const navigationBase = (design: WorkflowDesign): WorkflowNavigationRequest => {
    if (typeof navigationRequest === 'function') return navigationRequest(design);
    const key = navigationSnapshotKey(navigationRequest, immutableNavigation);
    // Geometry depends on facade-owned immutable node entries, not viewport-only commits.
    // The request key is still re-observed so mutable caller requests cannot become stale.
    if (key !== undefined && navigationGeometry?.key === key && navigationGeometry.nodes === design.nodes) return navigationGeometry.request;
    const request = projectFixedNavigationGeometry(navigationRequest, design);
    navigationGeometry = key === undefined ? undefined : { key, requestKey: navigationSnapshotKey(request, immutableNavigation), nodes: design.nodes, request };
    return request;
  };
  // Admit valid fixed navigation during lifecycle construction: mount pays the complete
  // geometry/index cost, while focus still observes mutable requests and never moves viewport.
  if (typeof navigationRequest !== 'function' && navigationSnapshotKey(navigationRequest, immutableNavigation) !== undefined) {
    try {
      const base = navigationBase(initialDesign);
      const key = navigationGeometry?.requestKey;
      if (key !== undefined) {
        const result = computeWorkflowNavigation(composeOwnProperties(base, [], ['navigation']));
        if (!result.diagnostics.some(diagnostic => diagnostic.code === 'NAVIGATION_SELECTION_FOCUS_NOT_FOUND')) {
          focusedNavigation = {
            key, result,
            indexes: new Map(result.accessibility.items.map((item, index) => [navigationSnapshotKey(item.identity)!, index])),
          };
        }
      }
    } catch {
      // Facade construction has historically left navigation validation to focus/navigate.
      // Failed admission retains that behavior; the requested operation still throws.
    }
  }

  const ensureActive = (): void => {
    if (disposed) throw new WorkflowDesignerDisposedError();
  };

  const getCurrentDesign = (): WorkflowDesign => {
    ensureActive();
    return currentDesign;
  };

  const commitDesign = (
    input: unknown,
    normalize: (input: unknown) => WorkflowDesign,
  ): ApplyDesignResult => {
    ensureActive();
    const incoming = normalize(input);
    if (!sameWorkflowPath(incoming.workflowPath, initialDesign.workflowPath)) {
      throw new WorkflowDesignValidationError(
        'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
        '$["workflowPath"]',
        'Workflow design path must exactly match the facade workflow path.',
      );
    }
    const result = mergeDesign(currentDesign, incoming, topology);
    currentDesign = result.design;
    return result;
  };

  const applyDesign = (input: unknown): ApplyDesignResult =>
    commitDesign(input, defineWorkflowDesign);
  const applyRendererDesign = (input: unknown): ApplyDesignResult =>
    commitDesign(input, defineInternalWorkflowDesign);

  const resetDesign = (): WorkflowDesign => {
    ensureActive();
    const replacement = defineWorkflowDesign(initialDesign);
    currentDesign = replacement;
    return replacement;
  };

  const relayout = (): InitialLayoutResult => {
    ensureActive();
    const prior = currentDesign;
    const baseRequest = typeof layoutRequest === 'function'
      ? layoutRequest(prior)
      : layoutRequest;
    const result = computeInitialLayout(composeOwnProperties(baseRequest, [
      ['presentation', designAsPresentation(prior)],
      ['relayout', true],
    ]));

    const geometry = new Map(
      result.nodes.map(node => [
        presentationIdentityKey(node.workflowPath, node.id),
        node.bounds,
      ]),
    );
    const nodeEntries = new Map<string, NodeDesign>();
    const placed = new Set<string>();
    for (const [key, node] of Object.entries(prior.nodes)) {
      const identity = presentationIdentityKey(node.workflowPath, node.nodeId);
      const bounds = geometry.get(identity);
      if (bounds === undefined) {
        nodeEntries.set(key, node);
        continue;
      }
      placed.add(identity);
      nodeEntries.set(key, Object.freeze({
        ...node,
        position: Object.freeze({ x: bounds.x, y: bounds.y }),
        size: Object.freeze({ width: bounds.width, height: bounds.height }),
      }));
    }
    /**
     * ⛔ A FIRST LAYOUT HAS NO DESIGN ENTRY TO WRITE BACK INTO, AND USED TO BE DISCARDED.
     *
     * The loop above is a write-back over `prior.nodes`, so a laid-out node with no existing entry had
     * nowhere to land. That is the most common path there is: the first time a workflow is opened its
     * design is `{nodes: {}, edges: {}}`. `relayout()` returned a successful `InitialLayoutResult`, the
     * host rendered the auto-layout, the user saw it — and `getCurrentDesign()` still held no geometry,
     * so the design persisted to IndexedDB was unpositioned and everything snapped back on reload.
     * Returning a success for geometry that was never recorded is the failure; these entries record it.
     * The topology gate is retained: only identities the facade was constructed with may be added.
     */
    for (const node of result.nodes) {
      const identity = presentationIdentityKey(node.workflowPath, node.id);
      if (placed.has(identity) || !topology.nodes.has(identity)) continue;
      placed.add(identity);
      nodeEntries.set(
        nodeEntries.has(node.id)
          ? JSON.stringify(['node', node.workflowPath, node.id])
          : node.id,
        Object.freeze({
          workflowPath: node.workflowPath,
          nodeId: node.id,
          position: Object.freeze({ x: node.bounds.x, y: node.bounds.y }),
          size: Object.freeze({ width: node.bounds.width, height: node.bounds.height }),
        }),
      );
    }
    const replacement = assembleDesign(
      prior,
      freezeSortedRecord(nodeEntries),
      prior.edges,
      prior.workflows,
    );
    currentDesign = replacement;
    return result;
  };

  const focus = (target: WorkflowNavigationIdentity): WorkflowNavigationResult => {
    ensureActive();
    const prior = currentDesign;
    const baseRequest = navigationBase(prior);
    const selectionProperty = ownDataValue(baseRequest, 'selection');
    const overrides: PropertyOverride[] = [];
    if (selectionProperty.found) {
      overrides.push([
        'selection',
        composeOwnProperties(selectionProperty.value, [['focus', target]]),
      ]);
    }
    const request = composeOwnProperties(baseRequest, overrides, ['navigation']);
    const targetKey = navigationSnapshotKey(target);
    // The target must match an already validated ordinary identity exactly. Malformed,
    // accessor-bearing and missing identities still take the full validation path.
    const requestKey = navigationGeometry?.request === baseRequest ? navigationGeometry.requestKey : navigationSnapshotKey(baseRequest, immutableNavigation);
    const index = targetKey === undefined ? undefined : focusedNavigation?.indexes.get(targetKey);
    if (requestKey !== undefined && focusedNavigation?.key === requestKey && index !== undefined) {
      const previous = focusedNavigation.result;
      const items = previous.accessibility.items.map((item, itemIndex) => item.focused === (itemIndex === index)
        ? item : Object.freeze({ ...item, focused: itemIndex === index }));
      const selected = items[index]!;
      const focus = Object.freeze({
        identity: selected.identity,
        accessibleName: selected.accessibleName,
        kind: selected.kind,
        position: selected.position,
        count: selected.count,
        wrapped: false as const,
      });
      const result = Object.freeze({
        ...previous,
        accessibility: Object.freeze({ ...previous.accessibility, items: Object.freeze(items) }),
        focus,
      });
      focusedNavigation = { ...focusedNavigation, result };
      return result;
    }
    const result = computeWorkflowNavigation(request);
    focusedNavigation = requestKey === undefined || result.diagnostics.some(diagnostic => diagnostic.code === 'NAVIGATION_SELECTION_FOCUS_NOT_FOUND') ? undefined : {
      key: requestKey,
      result,
      indexes: new Map(result.accessibility.items.map((item, itemIndex) => [navigationSnapshotKey(item.identity)!, itemIndex])),
    };
    return result;
  };

  const navigate = (
    navigation: WorkflowDesignerNavigation,
  ): WorkflowNavigationResult => {
    ensureActive();
    const prior = currentDesign;
    const baseRequest = navigationBase(prior);
    return computeWorkflowNavigation(
      composeOwnProperties(baseRequest, [['navigation', navigation]]),
    );
  };

  const getInteractionAvailability = (): WorkflowInteractionAvailability => {
    ensureActive();
    return deriveWorkflowInteractionAvailability(handlers, capabilities);
  };

  const dispose = (): void => {
    disposed = true;
    navigationGeometry = undefined;
    focusedNavigation = undefined;
    immutableNavigation.values = new WeakMap();
    immutableNavigation.descriptors = new WeakMap();
  };

  const facade = Object.freeze({
    getCurrentDesign,
    applyDesign,
    resetDesign,
    relayout,
    focus,
    navigate,
    getInteractionAvailability,
    dispose,
  });
  rendererDesignCommits.set(applyDesign, applyRendererDesign);
  return facade;
};
