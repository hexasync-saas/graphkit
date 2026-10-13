import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  compile,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type DesignerRegistration,
  type NodeDesign,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowNavigationIdentity,
  type WorkflowNavigationSelection,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundCanonicalState,
  PlaygroundResolvedSnapshot,
} from './playgroundSession.js';
import {
  MAX_OWNED_VALUE_COUNT,
  cloneOwned,
  defineOwnedData,
  isObject,
} from './ownedData.js';
import { registerCompositionWorkspaceControls } from './workspaceSessionCoordination.js';

/** The `next.routeKey` that marks a connection table the composition session authored and may edit. */
export const PLAYGROUND_SAMPLE_ROUTE_KEY = '$playground.sample-route';
const EMPTY_SELECTION: WorkflowNavigationSelection = Object.freeze({
  nodes: Object.freeze([]),
  routes: Object.freeze([]),
});

export interface PlaygroundSampleStep extends WorkflowStep {
  readonly id: string;
  readonly name: string;
  readonly rootStep?: boolean;
  readonly provider?: string;
  readonly subWorkflowId?: string;
}

export interface PlaygroundCompositionNodeAddress {
  readonly workflowPath: readonly string[];
  readonly nodeId: string;
}

export type PlaygroundSampleWorkflowEdit<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> =
  | Readonly<{
      readonly kind: 'addNode';
      readonly workflowPath: readonly string[];
      readonly step: TStep;
      readonly index?: number;
    }>
  | Readonly<{
      readonly kind: 'changeNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
      readonly step: TStep;
    }>
  | Readonly<{
      readonly kind: 'moveNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
      readonly position: Readonly<{ readonly x: number; readonly y: number }>;
    }>
  | Readonly<{
      readonly kind: 'resizeNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
      readonly size: Readonly<{ readonly width: number; readonly height: number }>;
    }>
  | Readonly<{
      readonly kind: 'removeNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
    }>
  | Readonly<{
      readonly kind: 'addConnection';
      readonly workflowPath: readonly string[];
      readonly sourceNodeId: string;
      readonly targetNodeId: string;
      readonly semanticLabel: string;
    }>
  | Readonly<{
      readonly kind: 'changeConnection';
      readonly workflowPath: readonly string[];
      readonly sourceNodeId: string;
      readonly semanticLabel: string;
      readonly nextTargetNodeId: string;
      readonly nextSemanticLabel: string;
    }>
  | Readonly<{
      readonly kind: 'removeConnection';
      readonly workflowPath: readonly string[];
      readonly sourceNodeId: string;
      readonly semanticLabel: string;
    }>
  /**
   * Story 9.5 atomic authoring edits: each changes the workflow AND its design in one compiled candidate, so a
   * user command that touches several records is still one transactional edit and one history entry.
   */
  | Readonly<{
      /**
       * Inserts a copy after the source without `next`/`rootStep`; an owner's child workflow is copied too. The
       * copy keeps the source's design (size, style, ports) but not its position: layout places it, because a
       * copy pinned onto the source would overlap it and the router refuses overlapping nodes.
       */
      readonly kind: 'duplicateNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
      readonly newNodeId: string;
      readonly name: string;
      /** Required exactly when the source owns a subworkflow: the identity of the copied child workflow. */
      readonly childWorkflowId?: string;
    }>
  | Readonly<{
      /** Removes the step, its outgoing and inbound sample routes (and inbound plain `next`), its design and owned child. */
      readonly kind: 'deleteNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
    }>
  | Readonly<{
      /** Moves the steps into a new child workflow owned by a new step placed where the first one was. */
      readonly kind: 'nestNodes';
      readonly workflowPath: readonly string[];
      readonly nodeIds: readonly string[];
      readonly ownerNodeId: string;
      readonly childWorkflowId: string;
      readonly name: string;
    }>
  | Readonly<{
      /** The inverse of `nestNodes`: splices the owned child's steps in place of the owner. */
      readonly kind: 'unnestNode';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
    }>
  | Readonly<{
      readonly kind: 'moveNodes';
      readonly workflowPath: readonly string[];
      readonly moves: readonly Readonly<{
        readonly nodeId: string;
        readonly position: Readonly<{ readonly x: number; readonly y: number }>;
      }>[];
    }>
  | Readonly<{
      /** Replaces `WorkflowDesign.viewport`, the viewport every renderer reads. */
      readonly kind: 'setViewport';
      readonly workflowPath: readonly string[];
      readonly viewport: Readonly<{
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
        readonly scale: number;
      }>;
    }>;

export interface PlaygroundCompositionBreadcrumb {
  readonly workflowIdentity: string;
  readonly workflowPath: readonly string[];
  readonly label: string;
}

export type PlaygroundCompositionControl =
  | Readonly<{
      readonly id: string;
      readonly kind: 'add-node';
      readonly workflowPath: readonly string[];
    }>
  | Readonly<{
      readonly id: string;
      readonly kind: 'edge-label-pill';
      readonly workflowPath: readonly string[];
      readonly semanticLabel: string;
    }>;

export interface PlaygroundCompositionDraft<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
}

export interface PlaygroundCompositionView<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly revision: number;
  readonly draft: PlaygroundCompositionDraft<TStep>;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly activeWorkflowPath: readonly string[];
  readonly breadcrumbs: readonly PlaygroundCompositionBreadcrumb[];
  readonly selection: WorkflowNavigationSelection;
  readonly interactionControls: readonly PlaygroundCompositionControl[];
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export type PlaygroundCompositionTransitionResult<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> =
  | Readonly<{ readonly ok: true; readonly view: PlaygroundCompositionView<TStep> }>
  | Readonly<{
      readonly ok: false;
      readonly view: PlaygroundCompositionView<TStep> | null;
      readonly diagnostics: readonly DesignerDiagnostic[];
    }>;

export interface CreateSampleWorkflowCompositionSessionOptions<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly profile: CompiledDesignerProfile;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
  readonly registrations: readonly DesignerRegistration[];
}

export interface SampleWorkflowCompositionSession<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly open: () => Promise<PlaygroundCompositionTransitionResult<TStep>>;
  readonly getView: () => PlaygroundCompositionView<TStep> | null;
  readonly apply: (
    edit: PlaygroundSampleWorkflowEdit<TStep>,
  ) => Promise<PlaygroundCompositionTransitionResult<TStep>>;
  readonly setSelection: (
    selection: WorkflowNavigationSelection,
  ) => PlaygroundCompositionView<TStep>;
  readonly enterSubworkflow: (
    owner: PlaygroundCompositionNodeAddress,
  ) => PlaygroundCompositionView<TStep>;
  readonly leaveSubworkflow: () => PlaygroundCompositionView<TStep>;
  readonly exportWorkflow: () => WorkflowDefinition<TStep>;
}

type SampleRouteTable = Readonly<{
  readonly routeKey: typeof PLAYGROUND_SAMPLE_ROUTE_KEY;
  readonly routes: Readonly<Record<string, string>>;
}>;

type Candidate<TStep extends PlaygroundSampleStep> = Readonly<{
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
  readonly removedNodes: readonly PlaygroundCompositionNodeAddress[];
}>;



const freezePath = (path: readonly string[]): readonly string[] => Object.freeze([...path]);
const pathKey = (path: readonly string[]): string => JSON.stringify(path);
const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

const nonblank = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${label} must be a nonblank string.`);
  }
  return value;
};

const workflowIdentity = (workflow: WorkflowDefinition): string => {
  if (typeof workflow.id === 'string' && workflow.id.trim().length > 0) return workflow.id;
  return nonblank(workflow.key, 'Workflow identity');
};

const sampleStepIdentity = (step: PlaygroundSampleStep): string =>
  nonblank(step.id, 'Sample step id');

const scopeAtPath = <TStep extends PlaygroundSampleStep>(
  root: WorkflowDefinition<TStep>,
  path: readonly string[],
): WorkflowDefinition<TStep> => {
  if (path.length === 0 || workflowIdentity(root) !== path[0]) {
    throw new TypeError('Workflow path does not identify the composition root.');
  }
  let scope = root;
  for (let index = 1; index < path.length; index += 1) {
    const identity = path[index]!;
    const matches = (scope.subWorkflows ?? []).filter(child => workflowIdentity(child) === identity);
    if (matches.length !== 1) {
      throw new TypeError('Workflow path does not resolve one exact child workflow.');
    }
    scope = matches[0]!;
  }
  return scope;
};
const rebaseWorkflowPath = <TStep extends PlaygroundSampleStep>(
  root: WorkflowDefinition<TStep>,
  currentPath: readonly string[],
): readonly string[] => {
  const rootIdentity = workflowIdentity(root);
  const rebased = [rootIdentity];
  if (currentPath[0] !== rootIdentity) return Object.freeze(rebased);
  let scope = root;
  for (let index = 1; index < currentPath.length; index += 1) {
    const identity = currentPath[index]!;
    const matches = (scope.subWorkflows ?? []).filter(child =>
      workflowIdentity(child) === identity);
    if (matches.length !== 1) break;
    rebased.push(identity);
    scope = matches[0]!;
  }
  return Object.freeze(rebased);
};

const replaceScopeAtPath = <TStep extends PlaygroundSampleStep>(
  root: WorkflowDefinition<TStep>,
  path: readonly string[],
  replace: (scope: WorkflowDefinition<TStep>) => WorkflowDefinition<TStep>,
): WorkflowDefinition<TStep> => {
  if (path.length === 1) return replace(root);
  const parentPath = path.slice(0, -1);
  const childIdentity = path[path.length - 1]!;
  return replaceScopeAtPath(root, parentPath, parent => {
    let replaced = false;
    const subWorkflows = (parent.subWorkflows ?? []).map(child => {
      if (workflowIdentity(child) !== childIdentity) return child;
      if (replaced) throw new TypeError('Workflow path is ambiguous.');
      replaced = true;
      return replace(child);
    });
    if (!replaced) throw new TypeError('Workflow path does not exist.');
    return Object.freeze({ ...parent, subWorkflows: Object.freeze(subWorkflows) });
  });
};

const findStepIndex = <TStep extends PlaygroundSampleStep>(
  scope: WorkflowDefinition<TStep>,
  nodeId: string,
): number => scope.steps.findIndex(step => sampleStepIdentity(step) === nodeId);

const stepAt = <TStep extends PlaygroundSampleStep>(
  scope: WorkflowDefinition<TStep>,
  nodeId: string,
): TStep => {
  const index = findStepIndex(scope, nodeId);
  if (index < 0) throw new TypeError(`Sample node ${nodeId} does not exist in the addressed workflow.`);
  return scope.steps[index]!;
};

const routeTable = (step: PlaygroundSampleStep): SampleRouteTable | null => {
  if (step.next === undefined) return null;
  if (!isObject(step.next) || Array.isArray(step.next)) {
    throw new TypeError('Connection edits cannot replace another authored next shape.');
  }
  const keys = Object.keys(step.next);
  const routeKeyDescriptor = Object.getOwnPropertyDescriptor(step.next, 'routeKey');
  const routesDescriptor = Object.getOwnPropertyDescriptor(step.next, 'routes');
  if (
    keys.length !== 2
    || routeKeyDescriptor === undefined
    || !('value' in routeKeyDescriptor)
    || routeKeyDescriptor.value !== PLAYGROUND_SAMPLE_ROUTE_KEY
    || routesDescriptor === undefined
    || !('value' in routesDescriptor)
    || !isObject(routesDescriptor.value)
    || Array.isArray(routesDescriptor.value)
  ) {
    throw new TypeError('Connection edits cannot replace another authored next shape.');
  }
  const routes: Record<string, string> = {};
  for (const label of Object.keys(routesDescriptor.value)) {
    const descriptor = Object.getOwnPropertyDescriptor(routesDescriptor.value, label);
    if (descriptor === undefined || !('value' in descriptor)) {
      throw new TypeError('Sample route entries must be own data values.');
    }
    defineOwnedData(
      routes,
      nonblank(label, 'Semantic connection label'),
      nonblank(descriptor.value, 'Semantic connection target'),
    );
  }
  return Object.freeze({
    routeKey: PLAYGROUND_SAMPLE_ROUTE_KEY,
    routes: Object.freeze(routes),
  });
};

const withRouteTable = <TStep extends PlaygroundSampleStep>(
  step: TStep,
  routes: Readonly<Record<string, string>>,
): TStep => Object.freeze({
  ...step,
  next: Object.freeze({ routeKey: PLAYGROUND_SAMPLE_ROUTE_KEY, routes: Object.freeze({ ...routes }) }),
}) as TStep;

const withoutNext = <TStep extends PlaygroundSampleStep>(step: TStep): TStep => {
  const { next: _next, ...remaining } = step;
  return Object.freeze(remaining) as TStep;
};

const finitePoint = (value: Readonly<{ x: number; y: number }>): Readonly<{ x: number; y: number }> => {
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) {
    throw new TypeError('Node position coordinates must be finite.');
  }
  return Object.freeze({ x: value.x, y: value.y });
};

const finiteSize = (
  value: Readonly<{ width: number; height: number }>,
): Readonly<{ width: number; height: number }> => {
  if (!Number.isFinite(value.width) || !Number.isFinite(value.height)
    || value.width <= 0 || value.height <= 0) {
    throw new TypeError('Node size must contain finite positive dimensions.');
  }
  return Object.freeze({ width: value.width, height: value.height });
};

const designEntryKey = (path: readonly string[], nodeId: string): string =>
  JSON.stringify(['node', path, nodeId]);

const updateNodeDesign = (
  design: WorkflowDesign,
  path: readonly string[],
  nodeId: string,
  update: (current: NodeDesign) => NodeDesign,
): WorkflowDesign => {
  const entries = Object.entries(design.nodes);
  const matching = entries.filter(([, node]) =>
    node.nodeId === nodeId && pathsEqual(node.workflowPath, path));
  if (matching.length > 1) throw new TypeError('WorkflowDesign contains duplicate scoped node records.');
  const current = matching[0]?.[1] ?? Object.freeze({ workflowPath: freezePath(path), nodeId });
  const key = matching[0]?.[0] ?? designEntryKey(path, nodeId);
  if (matching.length === 0 && Object.hasOwn(design.nodes, key)) {
    throw new TypeError('WorkflowDesign node record key collides with another scoped node.');
  }
  return Object.freeze({
    ...design,
    nodes: Object.freeze({ ...design.nodes, [key]: Object.freeze(update(current)) }),
  });
};

const removeNodeDesign = (
  design: WorkflowDesign,
  path: readonly string[],
  nodeId: string,
): WorkflowDesign => {
  const nodes: Record<string, NodeDesign> = {};
  for (const [key, node] of Object.entries(design.nodes)) {
    if (node.nodeId === nodeId && pathsEqual(node.workflowPath, path)) continue;
    defineOwnedData(nodes, key, node);
  }
  return Object.freeze({ ...design, nodes: Object.freeze(nodes) });
};

const editWorkflowScope = <TStep extends PlaygroundSampleStep>(
  workflow: WorkflowDefinition<TStep>,
  path: readonly string[],
  edit: PlaygroundSampleWorkflowEdit<TStep>,
): WorkflowDefinition<TStep> => replaceScopeAtPath(workflow, path, scope => {
  const steps = [...scope.steps];
  switch (edit.kind) {
    case 'addNode': {
      const step = cloneOwned(edit.step);
      const id = sampleStepIdentity(step);
      if (findStepIndex(scope, id) >= 0) throw new TypeError(`Sample node ${id} already exists.`);
      const index = edit.index ?? steps.length;
      if (!Number.isInteger(index) || index < 0 || index > steps.length) {
        throw new TypeError('Sample node insertion index is out of bounds.');
      }
      steps.splice(index, 0, step);
      break;
    }
    case 'changeNode': {
      const index = findStepIndex(scope, edit.nodeId);
      if (index < 0) throw new TypeError(`Sample node ${edit.nodeId} does not exist.`);
      const step = cloneOwned(edit.step);
      if (sampleStepIdentity(step) !== edit.nodeId) {
        throw new TypeError('changeNode cannot rename a sample node identity.');
      }
      steps[index] = step;
      break;
    }
    case 'removeNode': {
      const index = findStepIndex(scope, edit.nodeId);
      if (index < 0) throw new TypeError(`Sample node ${edit.nodeId} does not exist.`);
      if (steps[index]!.next !== undefined) {
        throw new TypeError('Remove every outgoing semantic connection before removing its source node.');
      }
      steps.splice(index, 1);
      break;
    }
    case 'addConnection': {
      const index = findStepIndex(scope, edit.sourceNodeId);
      const source = stepAt(scope, edit.sourceNodeId);
      const label = nonblank(edit.semanticLabel, 'Semantic connection label');
      const target = nonblank(edit.targetNodeId, 'Semantic connection target');
      const current = routeTable(source);
      if (current !== null && Object.hasOwn(current.routes, label)) {
        throw new TypeError(`Semantic connection ${label} already exists on the source node.`);
      }
      steps[index] = withRouteTable(source, { ...(current?.routes ?? {}), [label]: target });
      break;
    }
    case 'changeConnection': {
      const index = findStepIndex(scope, edit.sourceNodeId);
      const source = stepAt(scope, edit.sourceNodeId);
      const current = routeTable(source);
      const oldLabel = nonblank(edit.semanticLabel, 'Semantic connection label');
      const nextLabel = nonblank(edit.nextSemanticLabel, 'Next semantic connection label');
      const target = nonblank(edit.nextTargetNodeId, 'Next semantic connection target');
      if (current === null || !Object.hasOwn(current.routes, oldLabel)) {
        throw new TypeError(`Semantic connection ${oldLabel} does not exist on the source node.`);
      }
      if (nextLabel !== oldLabel && Object.hasOwn(current.routes, nextLabel)) {
        throw new TypeError(`Semantic connection ${nextLabel} already exists on the source node.`);
      }
      const routes: Record<string, string> = {};
      for (const [label, existingTarget] of Object.entries(current.routes)) {
        defineOwnedData(
          routes,
          label === oldLabel ? nextLabel : label,
          label === oldLabel ? target : existingTarget,
        );
      }
      steps[index] = withRouteTable(source, routes);
      break;
    }
    case 'removeConnection': {
      const index = findStepIndex(scope, edit.sourceNodeId);
      const source = stepAt(scope, edit.sourceNodeId);
      const current = routeTable(source);
      const label = nonblank(edit.semanticLabel, 'Semantic connection label');
      if (current === null || !Object.hasOwn(current.routes, label)) {
        throw new TypeError(`Semantic connection ${label} does not exist on the source node.`);
      }
      const routes = Object.fromEntries(
        Object.entries(current.routes).filter(([candidate]) => candidate !== label),
      );
      steps[index] = Object.keys(routes).length === 0
        ? withoutNext(source)
        : withRouteTable(source, routes);
      break;
    }
    case 'moveNode':
    case 'resizeNode':
      stepAt(scope, edit.nodeId);
      break;
  }
  return Object.freeze({ ...scope, steps: Object.freeze(steps) });
});

const pathStartsWith = (path: readonly string[], prefix: readonly string[]): boolean =>
  prefix.length <= path.length && prefix.every((segment, index) => path[index] === segment);

type EdgeRecord = WorkflowDesign['edges'][string];
type NestedWorkflowRecord = NonNullable<WorkflowDesign['workflows']>[string];

type DesignRecordKind = 'node' | 'edge' | 'workflow';

/**
 * Rewrites the containing workflow path of every design record in one pass. The mapper returns the record's
 * new path, the same array to keep it, or `null` to drop it. A moved node record is re-keyed by its scoped
 * identity; edge and nested-workflow keys are their own identities and never change.
 */
const remapDesign = (
  design: WorkflowDesign,
  remapPath: (path: readonly string[], identity: string, kind: DesignRecordKind) => readonly string[] | null,
): WorkflowDesign => {
  const nodes: Record<string, NodeDesign> = {};
  for (const [key, node] of Object.entries(design.nodes)) {
    const path = remapPath(node.workflowPath, node.nodeId, 'node');
    if (path === null) continue;
    const moved = path !== node.workflowPath;
    const nextKey = moved ? designEntryKey(path, node.nodeId) : key;
    if (Object.hasOwn(nodes, nextKey)) {
      throw new TypeError('WorkflowDesign node record key collides with another scoped node.');
    }
    defineOwnedData(nodes, nextKey, moved ? Object.freeze({ ...node, workflowPath: freezePath(path) }) : node);
  }
  const edges: Record<string, EdgeRecord> = {};
  for (const [key, edge] of Object.entries(design.edges)) {
    const path = remapPath(edge.workflowPath, edge.edgeId, 'edge');
    if (path === null) continue;
    defineOwnedData(edges, key, path === edge.workflowPath
      ? edge
      : Object.freeze({ ...edge, workflowPath: freezePath(path) }));
  }
  let workflows: Record<string, NestedWorkflowRecord> | undefined;
  if (design.workflows !== undefined) {
    workflows = {};
    for (const [key, nested] of Object.entries(design.workflows)) {
      const path = remapPath(nested.workflowPath, nested.workflowId, 'workflow');
      if (path === null) continue;
      defineOwnedData(workflows, key, path === nested.workflowPath
        ? nested
        : Object.freeze({ ...nested, workflowPath: freezePath(path) }));
    }
  }
  return Object.freeze({
    ...design,
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    ...(workflows === undefined ? {} : { workflows: Object.freeze(workflows) }),
  });
};

/** Retargets every plain-string `next` and sample route; `null` removes the reference. Other shapes are kept. */
const retargetReferences = <TStep extends PlaygroundSampleStep>(
  step: TStep,
  retarget: (target: string) => string | null,
): TStep => {
  if (step.next === undefined) return step;
  if (typeof step.next === 'string') {
    const target = retarget(step.next);
    if (target === step.next) return step;
    return target === null ? withoutNext(step) : Object.freeze({ ...step, next: target }) as TStep;
  }
  let table: SampleRouteTable | null;
  try {
    table = routeTable(step);
  } catch {
    return step;
  }
  if (table === null) return step;
  const routes: Record<string, string> = {};
  let changed = false;
  for (const [label, target] of Object.entries(table.routes)) {
    const nextTarget = retarget(target);
    if (nextTarget !== target) changed = true;
    if (nextTarget !== null) defineOwnedData(routes, label, nextTarget);
  }
  if (!changed) return step;
  return Object.keys(routes).length === 0 ? withoutNext(step) : withRouteTable(step, routes);
};

const withoutRootStep = <TStep extends PlaygroundSampleStep>(step: TStep): TStep => {
  if (!Object.hasOwn(step, 'rootStep')) return step;
  const { rootStep: _rootStep, ...remaining } = step;
  return Object.freeze(remaining) as TStep;
};

const withSubWorkflows = <TStep extends PlaygroundSampleStep>(
  scope: WorkflowDefinition<TStep>,
  steps: readonly TStep[],
  subWorkflows: readonly WorkflowDefinition<TStep>[],
): WorkflowDefinition<TStep> => {
  const { subWorkflows: _previous, ...remaining } = scope;
  return Object.freeze({
    ...remaining,
    steps: Object.freeze([...steps]),
    ...(subWorkflows.length === 0 ? {} : { subWorkflows: Object.freeze([...subWorkflows]) }),
  });
};

const ownedChild = <TStep extends PlaygroundSampleStep>(
  scope: WorkflowDefinition<TStep>,
  owner: TStep,
): WorkflowDefinition<TStep> => {
  const childIdentity = nonblank(owner.subWorkflowId, 'Owner subWorkflowId');
  const matches = (scope.subWorkflows ?? []).filter(child => workflowIdentity(child) === childIdentity);
  if (matches.length !== 1) throw new TypeError('The owner does not resolve one direct child workflow.');
  return matches[0]!;
};

const duplicateNode = <TStep extends PlaygroundSampleStep>(
  draft: PlaygroundCompositionDraft<TStep>,
  path: readonly string[],
  edit: Extract<PlaygroundSampleWorkflowEdit<TStep>, { kind: 'duplicateNode' }>,
): Candidate<TStep> => {
  const scope = scopeAtPath(draft.workflow, path);
  const source = stepAt(scope, edit.nodeId);
  const newNodeId = nonblank(edit.newNodeId, 'Duplicate node id');
  if (findStepIndex(scope, newNodeId) >= 0) throw new TypeError(`Sample node ${newNodeId} already exists.`);
  const sourceChild = source.subWorkflowId === undefined ? null : ownedChild(scope, source);
  const childWorkflowId = sourceChild === null ? undefined : nonblank(edit.childWorkflowId, 'Copied child workflow id');
  if (sourceChild === null && edit.childWorkflowId !== undefined) {
    throw new TypeError('Only a subworkflow owner duplicates a child workflow.');
  }
  if (childWorkflowId !== undefined
    && (scope.subWorkflows ?? []).some(child => workflowIdentity(child) === childWorkflowId)) {
    throw new TypeError(`Child workflow ${childWorkflowId} already exists.`);
  }
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key === 'next' || key === 'rootStep') continue;
    defineOwnedData(copy, key, key === 'id'
      ? newNodeId
      : key === 'name'
        ? nonblank(edit.name, 'Duplicate node name')
        : key === 'subWorkflowId' ? childWorkflowId : cloneOwned(value));
  }
  const steps = [...scope.steps];
  steps.splice(findStepIndex(scope, edit.nodeId) + 1, 0, Object.freeze(copy) as TStep);
  const subWorkflows = [...(scope.subWorkflows ?? [])];
  if (sourceChild !== null && childWorkflowId !== undefined) {
    const { key: _key, ...childRemaining } = cloneOwned(sourceChild);
    subWorkflows.push(Object.freeze({ ...childRemaining, id: childWorkflowId }) as WorkflowDefinition<TStep>);
  }
  const workflow = replaceScopeAtPath(draft.workflow, path, current =>
    withSubWorkflows(current, steps, subWorkflows));

  let design = draft.design;
  const sourceDesign = Object.values(design.nodes).find(node =>
    node.nodeId === edit.nodeId && pathsEqual(node.workflowPath, path));
  if (sourceDesign !== undefined) {
    const { position: _position, ...copiedDesign } = cloneOwned(sourceDesign);
    design = updateNodeDesign(design, path, newNodeId, () => ({
      ...copiedDesign,
      workflowPath: freezePath(path),
      nodeId: newNodeId,
    }));
  }
  if (sourceChild !== null && childWorkflowId !== undefined) {
    const sourcePrefix = [...path, workflowIdentity(sourceChild)];
    const copyPrefix = [...path, childWorkflowId];
    const copies: Record<string, NodeDesign> = { ...design.nodes };
    for (const node of Object.values(design.nodes)) {
      if (!pathStartsWith(node.workflowPath, sourcePrefix)) continue;
      const copiedPath = freezePath([...copyPrefix, ...node.workflowPath.slice(sourcePrefix.length)]);
      const key = designEntryKey(copiedPath, node.nodeId);
      if (Object.hasOwn(copies, key)) throw new TypeError('WorkflowDesign node record key collides with another scoped node.');
      defineOwnedData(copies, key, Object.freeze({ ...cloneOwned(node), workflowPath: copiedPath }));
    }
    design = Object.freeze({ ...design, nodes: Object.freeze(copies) });
  }
  return Object.freeze({ workflow, design, removedNodes: Object.freeze([]) });
};

const deleteNode = <TStep extends PlaygroundSampleStep>(
  draft: PlaygroundCompositionDraft<TStep>,
  path: readonly string[],
  nodeId: string,
): Candidate<TStep> => {
  const scope = scopeAtPath(draft.workflow, path);
  const removed = stepAt(scope, nodeId);
  const child = removed.subWorkflowId === undefined ? null : ownedChild(scope, removed);
  const steps = scope.steps
    .filter(step => sampleStepIdentity(step) !== nodeId)
    .map(step => retargetReferences(step, target => target === nodeId ? null : target));
  const subWorkflows = (scope.subWorkflows ?? []).filter(candidate => candidate !== child);
  const workflow = replaceScopeAtPath(draft.workflow, path, current =>
    withSubWorkflows(current, steps, subWorkflows));
  const childIdentity = child === null ? null : workflowIdentity(child);
  const childPath = childIdentity === null ? null : [...path, childIdentity];
  const design = remapDesign(draft.design, (recordPath, identity, kind) =>
    (kind === 'node' && pathsEqual(recordPath, path) && identity === nodeId)
    || (kind === 'workflow' && pathsEqual(recordPath, path) && identity === childIdentity)
    || (childPath !== null && pathStartsWith(recordPath, childPath))
      ? null
      : recordPath);
  return Object.freeze({
    workflow,
    design,
    removedNodes: Object.freeze([Object.freeze({ workflowPath: freezePath(path), nodeId })]),
  });
};

const nestNodes = <TStep extends PlaygroundSampleStep>(
  draft: PlaygroundCompositionDraft<TStep>,
  path: readonly string[],
  edit: Extract<PlaygroundSampleWorkflowEdit<TStep>, { kind: 'nestNodes' }>,
): Candidate<TStep> => {
  const scope = scopeAtPath(draft.workflow, path);
  const nested = new Set(edit.nodeIds.map(nodeId => nonblank(nodeId, 'Nested node id')));
  if (nested.size === 0 || nested.size !== edit.nodeIds.length) {
    throw new TypeError('Nesting needs one or more distinct steps.');
  }
  for (const nodeId of nested) stepAt(scope, nodeId);
  const ownerNodeId = nonblank(edit.ownerNodeId, 'Owner node id');
  const childWorkflowId = nonblank(edit.childWorkflowId, 'Child workflow id');
  const name = nonblank(edit.name, 'Subworkflow name');
  if (scope.steps.some(step => !nested.has(sampleStepIdentity(step)) && sampleStepIdentity(step) === ownerNodeId)) {
    throw new TypeError(`Sample node ${ownerNodeId} already exists.`);
  }
  if ((scope.subWorkflows ?? []).some(child => workflowIdentity(child) === childWorkflowId)) {
    throw new TypeError(`Child workflow ${childWorkflowId} already exists.`);
  }

  const exits: Record<string, string> = {};
  let ownerIsEntry = false;
  const movedChildren = new Set<string>();
  const childSteps: TStep[] = [];
  for (const step of scope.steps) {
    if (!nested.has(sampleStepIdentity(step))) continue;
    if (step.rootStep === true) ownerIsEntry = true;
    if (step.subWorkflowId !== undefined) movedChildren.add(workflowIdentity(ownedChild(scope, step)));
    if (typeof step.next === 'string') {
      if (!nested.has(step.next)) {
        throw new TypeError(`Step ${sampleStepIdentity(step)} has an authored connection that leaves the group.`);
      }
      childSteps.push(step);
      continue;
    }
    const table = routeTable(step);
    if (table === null) {
      childSteps.push(step);
      continue;
    }
    const inside: Record<string, string> = {};
    for (const [label, target] of Object.entries(table.routes)) {
      if (nested.has(target)) {
        defineOwnedData(inside, label, target);
      } else {
        if (Object.hasOwn(exits, label)) {
          throw new TypeError(`Two nested steps leave the group through the same connection ${label}.`);
        }
        defineOwnedData(exits, label, target);
      }
    }
    childSteps.push(Object.keys(inside).length === 0 ? withoutNext(step) : withRouteTable(step, inside));
  }
  if (!childSteps.some(step => step.rootStep === true)) {
    childSteps[0] = Object.freeze({ ...childSteps[0]!, rootStep: true }) as TStep;
  }
  const owner = Object.freeze({
    id: ownerNodeId,
    name,
    ...(ownerIsEntry ? { rootStep: true } : {}),
    subWorkflowId: childWorkflowId,
    ...(Object.keys(exits).length === 0 ? {} : { next: Object.freeze({ routeKey: PLAYGROUND_SAMPLE_ROUTE_KEY, routes: Object.freeze(exits) }) }),
  }) as unknown as TStep;
  const ownerIndex = scope.steps.findIndex(step => nested.has(sampleStepIdentity(step)));
  const steps: TStep[] = [];
  scope.steps.forEach((step, index) => {
    if (index === ownerIndex) steps.push(owner);
    if (nested.has(sampleStepIdentity(step))) return;
    steps.push(retargetReferences(step, target => nested.has(target) ? ownerNodeId : target));
  });
  const grandchildren = (scope.subWorkflows ?? []).filter(child => movedChildren.has(workflowIdentity(child)));
  const child = withSubWorkflows(
    Object.freeze({ id: childWorkflowId, name, steps: Object.freeze([]) }) as WorkflowDefinition<TStep>,
    childSteps,
    grandchildren,
  );
  const subWorkflows = [
    ...(scope.subWorkflows ?? []).filter(candidate => !movedChildren.has(workflowIdentity(candidate))),
    child,
  ];
  const workflow = replaceScopeAtPath(draft.workflow, path, current =>
    withSubWorkflows(current, steps, subWorkflows));

  const childPath = freezePath([...path, childWorkflowId]);
  const ownerSource = Object.values(draft.design.nodes).find(node =>
    pathsEqual(node.workflowPath, path) && node.nodeId === sampleStepIdentity(scope.steps[ownerIndex]!));
  let design = remapDesign(draft.design, (recordPath, identity, kind) => {
    if (pathsEqual(recordPath, path)) {
      if ((kind === 'node' && nested.has(identity)) || (kind === 'workflow' && movedChildren.has(identity))) {
        return childPath;
      }
      return recordPath;
    }
    const grandchild = recordPath[path.length];
    if (pathStartsWith(recordPath, path) && grandchild !== undefined && movedChildren.has(grandchild)) {
      return [...childPath, ...recordPath.slice(path.length)];
    }
    return recordPath;
  });
  if (ownerSource?.position !== undefined) {
    const position = ownerSource.position;
    design = updateNodeDesign(design, path, ownerNodeId, current => ({ ...current, position: finitePoint(position) }));
  }
  return Object.freeze({
    workflow,
    design,
    removedNodes: Object.freeze([...nested].map(nodeId =>
      Object.freeze({ workflowPath: freezePath(path), nodeId }))),
  });
};

const unnestNode = <TStep extends PlaygroundSampleStep>(
  draft: PlaygroundCompositionDraft<TStep>,
  path: readonly string[],
  nodeId: string,
): Candidate<TStep> => {
  const scope = scopeAtPath(draft.workflow, path);
  const owner = stepAt(scope, nodeId);
  const child = ownedChild(scope, owner);
  const childIdentity = workflowIdentity(child);
  const remainingIds = new Set(scope.steps.map(sampleStepIdentity).filter(id => id !== nodeId));
  for (const step of child.steps) {
    if (remainingIds.has(sampleStepIdentity(step))) {
      throw new TypeError(`Un-nesting would duplicate step ${sampleStepIdentity(step)} in the parent workflow.`);
    }
  }
  const siblings = (scope.subWorkflows ?? []).filter(candidate => candidate !== child);
  const siblingIds = new Set(siblings.map(workflowIdentity));
  for (const grandchild of child.subWorkflows ?? []) {
    if (siblingIds.has(workflowIdentity(grandchild))) {
      throw new TypeError(`Un-nesting would duplicate child workflow ${workflowIdentity(grandchild)}.`);
    }
  }
  let exit: string | SampleRouteTable | null = null;
  if (typeof owner.next === 'string') exit = owner.next;
  else exit = routeTable(owner);
  const entry = child.steps.find(step => step.rootStep === true) ?? child.steps[0];
  if (entry === undefined) throw new TypeError('The owned child workflow has no steps to un-nest.');
  const entryId = sampleStepIdentity(entry);
  const lifted = child.steps.map(step => {
    let next = owner.rootStep === true ? step : withoutRootStep(step);
    if (next.next === undefined && exit !== null) {
      next = typeof exit === 'string'
        ? Object.freeze({ ...next, next: exit }) as TStep
        : withRouteTable(next, exit.routes);
    }
    return next;
  });
  const steps: TStep[] = [];
  for (const step of scope.steps) {
    if (sampleStepIdentity(step) === nodeId) {
      steps.push(...lifted);
      continue;
    }
    steps.push(retargetReferences(step, target => target === nodeId ? entryId : target));
  }
  const workflow = replaceScopeAtPath(draft.workflow, path, current =>
    withSubWorkflows(current, steps, [...siblings, ...(child.subWorkflows ?? [])]));
  const childPath = [...path, childIdentity];
  const design = remapDesign(draft.design, (recordPath, identity, kind) => {
    if (pathsEqual(recordPath, path)) {
      return (kind === 'node' && identity === nodeId) || (kind === 'workflow' && identity === childIdentity)
        ? null
        : recordPath;
    }
    if (pathStartsWith(recordPath, childPath)) return [...path, ...recordPath.slice(childPath.length)];
    return recordPath;
  });
  return Object.freeze({
    workflow,
    design,
    removedNodes: Object.freeze([Object.freeze({ workflowPath: freezePath(path), nodeId })]),
  });
};

const applyEdit = <TStep extends PlaygroundSampleStep>(
  draft: PlaygroundCompositionDraft<TStep>,
  edit: PlaygroundSampleWorkflowEdit<TStep>,
  activePath: readonly string[],
): Candidate<TStep> => {
  if (!pathsEqual(edit.workflowPath, activePath)) {
    throw new TypeError('Every composition edit must address the active resolved workflow path.');
  }
  scopeAtPath(draft.workflow, edit.workflowPath);
  const unchangedSelection = Object.freeze([]) as readonly PlaygroundCompositionNodeAddress[];
  switch (edit.kind) {
    case 'moveNode':
      stepAt(scopeAtPath(draft.workflow, activePath), edit.nodeId);
      return Object.freeze({
        workflow: draft.workflow,
        design: updateNodeDesign(draft.design, activePath, edit.nodeId, current => ({
          ...current,
          position: finitePoint(edit.position),
        })),
        removedNodes: unchangedSelection,
      });
    case 'resizeNode':
      stepAt(scopeAtPath(draft.workflow, activePath), edit.nodeId);
      return Object.freeze({
        workflow: draft.workflow,
        design: updateNodeDesign(draft.design, activePath, edit.nodeId, current => ({
          ...current,
          size: finiteSize(edit.size),
        })),
        removedNodes: unchangedSelection,
      });
    case 'moveNodes': {
      const scope = scopeAtPath(draft.workflow, activePath);
      if (edit.moves.length === 0) throw new TypeError('moveNodes needs one or more moves.');
      if (new Set(edit.moves.map(move => move.nodeId)).size !== edit.moves.length) {
        throw new TypeError('moveNodes addresses each node once.');
      }
      let design = draft.design;
      for (const move of edit.moves) {
        stepAt(scope, move.nodeId);
        design = updateNodeDesign(design, activePath, move.nodeId, current => ({
          ...current,
          position: finitePoint(move.position),
        }));
      }
      return Object.freeze({ workflow: draft.workflow, design, removedNodes: unchangedSelection });
    }
    case 'setViewport': {
      const { x, y, width, height, scale } = edit.viewport;
      if (![x, y, width, height, scale].every(Number.isFinite) || width <= 0 || height <= 0 || scale <= 0) {
        throw new TypeError('A viewport needs finite coordinates and positive dimensions and scale.');
      }
      return Object.freeze({
        workflow: draft.workflow,
        design: Object.freeze({ ...draft.design, viewport: Object.freeze({ x, y, width, height, scale }) }),
        removedNodes: unchangedSelection,
      });
    }
    case 'duplicateNode':
      return duplicateNode(draft, activePath, edit);
    case 'deleteNode':
      return deleteNode(draft, activePath, edit.nodeId);
    case 'nestNodes':
      return nestNodes(draft, activePath, edit);
    case 'unnestNode':
      return unnestNode(draft, activePath, edit.nodeId);
    case 'removeNode':
      return Object.freeze({
        workflow: editWorkflowScope(draft.workflow, activePath, edit),
        design: removeNodeDesign(draft.design, activePath, edit.nodeId),
        removedNodes: Object.freeze([Object.freeze({ workflowPath: freezePath(activePath), nodeId: edit.nodeId })]),
      });
    default:
      return Object.freeze({
        workflow: editWorkflowScope(draft.workflow, activePath, edit),
        design: draft.design,
        removedNodes: unchangedSelection,
      });
  }
};

const diagnosticId = (
  code: string,
  workflowPath: readonly string[],
  sourceStepIdentity?: string,
  sourcePath?: readonly string[],
  targetIdentity?: string,
): string => JSON.stringify([
  code,
  workflowPath,
  sourceStepIdentity ?? null,
  sourcePath ?? null,
  targetIdentity ?? null,
]);

const compositionDiagnostic = (
  code: string,
  workflowPath: readonly string[],
  safeMessage: string,
  sourceStepIdentity?: string,
  sourcePath?: readonly string[],
  targetIdentity?: string,
): DesignerDiagnostic => Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: diagnosticId(code, workflowPath, sourceStepIdentity, sourcePath, targetIdentity),
  code,
  severity: 'error',
  phase: 'workflow',
  workflowPath: freezePath(workflowPath),
  ...(sourceStepIdentity === undefined ? {} : { sourceStepIdentity }),
  ...(sourcePath === undefined ? {} : { sourcePath: freezePath(sourcePath) }),
  ...(targetIdentity === undefined ? {} : { targetIdentity }),
  safeMessage,
  safeDetails: Object.freeze({
    ...(sourceStepIdentity === undefined ? {} : { ownerIdentity: sourceStepIdentity }),
    ...(targetIdentity === undefined ? {} : { childIdentity: targetIdentity }),
  }),
});

export const validatePlaygroundSampleWorkflowOwnership = <TStep extends PlaygroundSampleStep>(
  root: WorkflowDefinition<TStep>,
): readonly DesignerDiagnostic[] => {
  const pending: Array<Readonly<{
    workflow: WorkflowDefinition<TStep>;
    path: readonly string[];
  }>> = [{ workflow: root, path: Object.freeze([workflowIdentity(root)]) }];
  for (let cursor = 0; cursor < pending.length; cursor += 1) {
    if (pending.length > MAX_OWNED_VALUE_COUNT) {
      return Object.freeze([compositionDiagnostic(
        'DESIGNER_PLAYGROUND_COMPOSITION_LIMIT_EXCEEDED',
        pending[cursor]!.path,
        'Nested workflow ownership exceeds the composition limit.',
      )]);
    }
    const { workflow, path } = pending[cursor]!;
    const localIds = new Set<string>();
    const children = new Map<string, WorkflowDefinition<TStep>[]>();
    for (const child of workflow.subWorkflows ?? []) {
      const identity = workflowIdentity(child);
      const matches = children.get(identity) ?? [];
      matches.push(child);
      children.set(identity, matches);
      pending.push({ workflow: child, path: Object.freeze([...path, identity]) });
    }
    const owners = new Map<string, string>();
    for (const step of workflow.steps) {
      const ownerIdentity = sampleStepIdentity(step);
      if (localIds.has(ownerIdentity)) {
        return Object.freeze([compositionDiagnostic(
          'DESIGNER_PLAYGROUND_SAMPLE_NODE_IDENTITY_DUPLICATE',
          path,
          'Sample node identities must be unique within one workflow.',
          ownerIdentity,
          Object.freeze(['id']),
          ownerIdentity,
        )]);
      }
      localIds.add(ownerIdentity);
      if (step.subWorkflowId === undefined) continue;
      const childIdentity = nonblank(step.subWorkflowId, 'subWorkflowId');
      if ((children.get(childIdentity)?.length ?? 0) !== 1) {
        return Object.freeze([compositionDiagnostic(
          'DESIGNER_PLAYGROUND_NESTED_OWNER_UNRESOLVED',
          path,
          'A nested workflow owner must identify exactly one direct child workflow.',
          ownerIdentity,
          Object.freeze(['subWorkflowId']),
          childIdentity,
        )]);
      }
      const priorOwner = owners.get(childIdentity);
      if (priorOwner !== undefined) {
        return Object.freeze([compositionDiagnostic(
          'DESIGNER_PLAYGROUND_NESTED_OWNER_AMBIGUOUS',
          path,
          'A direct child workflow cannot have more than one owner step.',
          ownerIdentity,
          Object.freeze(['subWorkflowId']),
          childIdentity,
        )]);
      }
      owners.set(childIdentity, ownerIdentity);
    }
  }
  return Object.freeze([]);
};

const errorDiagnostic = (workflowPath: readonly string[]): DesignerDiagnostic =>
  compositionDiagnostic(
    'DESIGNER_PLAYGROUND_COMPOSITION_INVALID',
    workflowPath,
    'The sample workflow composition candidate is invalid.',
  );

const selectionForPath = (
  selection: WorkflowNavigationSelection,
  activePath: readonly string[],
): WorkflowNavigationSelection => {
  const identities: readonly WorkflowNavigationIdentity[] = [
    ...selection.nodes,
    ...selection.routes,
    ...(selection.focus === undefined ? [] : [selection.focus]),
  ];
  if (identities.some(identity => !pathsEqual(identity.workflowPath, activePath))) {
    throw new TypeError('Selection identities must carry the active workflow path.');
  }
  return cloneOwned(selection);
};

const removeSelectionNode = (
  selection: WorkflowNavigationSelection,
  address: PlaygroundCompositionNodeAddress,
): WorkflowNavigationSelection => {
  const matches = (identity: WorkflowNavigationIdentity): boolean =>
    identity.kind === 'node'
    && identity.id === address.nodeId
    && pathsEqual(identity.workflowPath, address.workflowPath);
  return cloneOwned({
    nodes: selection.nodes.filter(identity => !matches(identity)),
    routes: selection.routes,
    ...(selection.focus === undefined || matches(selection.focus) ? {} : { focus: selection.focus }),
  });
};

const sceneWithSelection = <TStep extends PlaygroundSampleStep>(
  scene: WorkflowRendererScene<TStep>,
  selection: WorkflowNavigationSelection,
): WorkflowRendererScene<TStep> => Object.freeze({ ...scene, selection });

const snapshotFrom = <TStep extends PlaygroundSampleStep>(
  profile: CompiledDesignerProfile,
  draft: PlaygroundCompositionDraft<TStep>,
  scene: WorkflowRendererScene<TStep>,
  selection: WorkflowNavigationSelection,
): PlaygroundResolvedSnapshot<TStep> => {
  const selectedScene = scene.selection === selection ? scene : sceneWithSelection(scene, selection);
  const state: PlaygroundCanonicalState<TStep> = Object.freeze({
    profile,
    workflow: draft.workflow,
    design: draft.design,
    selection,
    viewportTarget: draft.design.viewport ?? null,
    diagnostics: selectedScene.diagnostics,
  });
  return Object.freeze({ state, scene: selectedScene });
};

const breadcrumbsFor = <TStep extends PlaygroundSampleStep>(
  workflow: WorkflowDefinition<TStep>,
  activePath: readonly string[],
): readonly PlaygroundCompositionBreadcrumb[] => {
  const breadcrumbs: PlaygroundCompositionBreadcrumb[] = [];
  let scope = workflow;
  for (let index = 0; index < activePath.length; index += 1) {
    const workflowPath = Object.freeze(activePath.slice(0, index + 1));
    const identity = workflowIdentity(scope);
    breadcrumbs.push(Object.freeze({
      workflowIdentity: identity,
      workflowPath,
      label: scope.name,
    }));
    if (index + 1 < activePath.length) {
      scope = scopeAtPath(workflow, activePath.slice(0, index + 2));
    }
  }
  return Object.freeze(breadcrumbs);
};

const controlsFor = <TStep extends PlaygroundSampleStep>(
  workflow: WorkflowDefinition<TStep>,
  activePath: readonly string[],
): readonly PlaygroundCompositionControl[] => {
  const path = freezePath(activePath);
  const controls: PlaygroundCompositionControl[] = [Object.freeze({
    id: JSON.stringify(['add-node', activePath]),
    kind: 'add-node',
    workflowPath: path,
  })];
  for (const step of scopeAtPath(workflow, activePath).steps) {
    let table: SampleRouteTable | null;
    try {
      table = routeTable(step);
    } catch {
      continue;
    }
    if (table === null) continue;
    for (const label of Object.keys(table.routes)) {
      controls.push(Object.freeze({
        id: JSON.stringify(['edge-label-pill', activePath, step.id, label]),
        kind: 'edge-label-pill',
        workflowPath: path,
        semanticLabel: label,
      }));
    }
  }
  return Object.freeze(controls);
};

export const createSampleWorkflowCompositionSession = <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  options: CreateSampleWorkflowCompositionSessionOptions<TStep>,
): SampleWorkflowCompositionSession<TStep> => {
  let profileProvider: () => CompiledDesignerProfile = () => options.profile;
  const listeners = new Set<(snapshot: PlaygroundResolvedSnapshot<TStep>) => void>();
  const registrations = cloneOwned(options.registrations);
  const initialWorkflow = cloneOwned(options.workflow);
  const initialDesign = cloneOwned(options.design);
  const rootPath = Object.freeze([workflowIdentity(initialWorkflow)]);
  let draft: PlaygroundCompositionDraft<TStep> = Object.freeze({
    workflow: initialWorkflow,
    design: initialDesign,
  });
  let activeWorkflowPath = rootPath;
  let revision = 0;
  let snapshot: PlaygroundResolvedSnapshot<TStep> | null = null;
  let view: PlaygroundCompositionView<TStep> | null = null;
  const selections = new Map<string, WorkflowNavigationSelection>([[pathKey(rootPath), EMPTY_SELECTION]]);
  let transitionQueue: Promise<void> = Promise.resolve();

  let openPromise: Promise<PlaygroundCompositionTransitionResult<TStep>> | null = null;
  let workflowWriter: SampleWorkflowCompositionSession<TStep>['apply'] | null = null;
  const activeSelection = (): WorkflowNavigationSelection =>
    selections.get(pathKey(activeWorkflowPath)) ?? EMPTY_SELECTION;

  const publishView = (): PlaygroundCompositionView<TStep> => {
    if (snapshot === null) throw new TypeError('The composition session is not open.');
    view = Object.freeze({
      revision,
      draft,
      snapshot,
      activeWorkflowPath,
      breadcrumbs: breadcrumbsFor(draft.workflow, activeWorkflowPath),
      selection: activeSelection(),
      interactionControls: controlsFor(draft.workflow, activeWorkflowPath),
      diagnostics: snapshot.scene.diagnostics,
    });
    if (workflowWriter === null) for (const listener of listeners) listener(snapshot);
    return view;
  };

  const failure = (
    diagnostics: readonly DesignerDiagnostic[],
  ): PlaygroundCompositionTransitionResult<TStep> => Object.freeze({
    ok: false,
    view,
    diagnostics,
  });

  const compileDraft = async (
    candidate: PlaygroundCompositionDraft<TStep>,
    selection: WorkflowNavigationSelection,
    diagnosticPath: readonly string[],
  ): Promise<PlaygroundResolvedSnapshot<TStep> | readonly DesignerDiagnostic[]> => {
    try {
      const ownershipDiagnostics = validatePlaygroundSampleWorkflowOwnership(candidate.workflow);
      if (ownershipDiagnostics.length > 0) return ownershipDiagnostics;
      const activeProfile = profileProvider();
      const result = await compile({
        profile: activeProfile,
        workflow: candidate.workflow,
        design: candidate.design,
        registrations,
      });
      if (!result.ok) return result.diagnostics;
      return snapshotFrom(activeProfile, candidate, result.scene, selection);
    } catch {
      return Object.freeze([errorDiagnostic(diagnosticPath)]);
    }
  };

  const openOne = async (): Promise<PlaygroundCompositionTransitionResult<TStep>> => {
    const compiled = await compileDraft(draft, activeSelection(), rootPath);
    if (Array.isArray(compiled)) return failure(compiled as readonly DesignerDiagnostic[]);
    snapshot = compiled as PlaygroundResolvedSnapshot<TStep>;
    return Object.freeze({ ok: true, view: publishView() });
  };

  const open = (): Promise<PlaygroundCompositionTransitionResult<TStep>> => {
    if (openPromise !== null) return openPromise;
    const task = transitionQueue.then(openOne);
    transitionQueue = task.then(() => undefined, () => undefined);
    openPromise = task;
    return task;
  };

  const applyOne = async (
    edit: PlaygroundSampleWorkflowEdit<TStep>,
    editPath: readonly string[],
    publish = true,
  ): Promise<PlaygroundCompositionTransitionResult<TStep>> => {
    if (snapshot === null) {
      return failure(Object.freeze([compositionDiagnostic(
        'DESIGNER_PLAYGROUND_COMPOSITION_NOT_OPEN',
        editPath,
        'Open the sample workflow composition before applying edits.',
      )]));
    }
    let candidate: Candidate<TStep>;
    try {
      candidate = applyEdit(draft, edit, editPath);
    } catch {
      return failure(Object.freeze([errorDiagnostic(editPath)]));
    }
    const withoutRemoved = (selection: WorkflowNavigationSelection): WorkflowNavigationSelection =>
      candidate.removedNodes.reduce(removeSelectionNode, selection);
    const candidateSelection = withoutRemoved(selections.get(pathKey(editPath)) ?? EMPTY_SELECTION);
    const candidateDraft: PlaygroundCompositionDraft<TStep> = Object.freeze({
      workflow: candidate.workflow,
      design: candidate.design,
    });
    const compiled = await compileDraft(candidateDraft, candidateSelection, editPath);
    if (Array.isArray(compiled)) {
      return failure(compiled as readonly DesignerDiagnostic[]);
    }
    if (!publish) {
      const preparedSnapshot = compiled as PlaygroundResolvedSnapshot<TStep>;
      const path = rebaseWorkflowPath(candidateDraft.workflow, activeWorkflowPath);
      const selection = withoutRemoved(selections.get(pathKey(path)) ?? EMPTY_SELECTION);
      const candidateSnapshot = snapshotFrom(
        preparedSnapshot.state.profile, candidateDraft, preparedSnapshot.scene, selection,
      );
      return Object.freeze({ ok: true, view: Object.freeze({
        revision: revision + 1,
        draft: candidateDraft,
        snapshot: candidateSnapshot,
        activeWorkflowPath: path,
        breadcrumbs: breadcrumbsFor(candidateDraft.workflow, path),
        selection,
        interactionControls: controlsFor(candidateDraft.workflow, path),
        diagnostics: candidateSnapshot.scene.diagnostics,
      }) });
    }
    draft = candidateDraft;
    if (candidate.removedNodes.length > 0) {
      selections.set(pathKey(editPath), withoutRemoved(selections.get(pathKey(editPath)) ?? EMPTY_SELECTION));
    }
    const compiledSnapshot = compiled as PlaygroundResolvedSnapshot<TStep>;
    snapshot = snapshotFrom(
      compiledSnapshot.state.profile,
      draft,
      compiledSnapshot.scene,
      activeSelection(),
    );
    revision += 1;
    return Object.freeze({ ok: true, view: publishView() });
  };

  const apply = (
    edit: PlaygroundSampleWorkflowEdit<TStep>,
  ): Promise<PlaygroundCompositionTransitionResult<TStep>> => {
    if (workflowWriter !== null) return workflowWriter(edit);
    const editPath = freezePath(activeWorkflowPath);
    let admission:
      | Readonly<{ readonly ok: true; readonly edit: PlaygroundSampleWorkflowEdit<TStep> }>
      | Readonly<{ readonly ok: false; readonly diagnostics: readonly DesignerDiagnostic[] }>;
    try {
      admission = Object.freeze({ ok: true, edit: cloneOwned(edit) });
    } catch {
      admission = Object.freeze({
        ok: false,
        diagnostics: Object.freeze([errorDiagnostic(editPath)]),
      });
    }
    const task = transitionQueue.then(() => admission.ok
      ? applyOne(admission.edit, editPath)
      : failure(admission.diagnostics));
    transitionQueue = task.then(() => undefined, () => undefined);
    return task;
  };
  const setSelection = (selection: WorkflowNavigationSelection): PlaygroundCompositionView<TStep> => {
    if (snapshot === null) throw new TypeError('The composition session is not open.');
    const admitted = selectionForPath(selection, activeWorkflowPath);
    selections.set(pathKey(activeWorkflowPath), admitted);
    snapshot = snapshotFrom(snapshot.state.profile, draft, snapshot.scene, admitted);
    return publishView();
  };

  const enterSubworkflow = (
    owner: PlaygroundCompositionNodeAddress,
  ): PlaygroundCompositionView<TStep> => {
    if (snapshot === null) throw new TypeError('The composition session is not open.');
    if (!pathsEqual(owner.workflowPath, activeWorkflowPath)) {
      throw new TypeError('A subworkflow owner must be addressed in the active workflow.');
    }
    const parent = scopeAtPath(draft.workflow, activeWorkflowPath);
    const ownerStep = stepAt(parent, nonblank(owner.nodeId, 'Owner node id'));
    const childIdentity = nonblank(ownerStep.subWorkflowId, 'Owner subWorkflowId');
    const matches = (parent.subWorkflows ?? []).filter(child =>
      workflowIdentity(child) === childIdentity);
    const ownerCount = parent.steps.filter(step => step.subWorkflowId === childIdentity).length;
    if (matches.length !== 1 || ownerCount !== 1) {
      throw new TypeError('The addressed owner does not resolve one uniquely owned direct child workflow.');
    }
    activeWorkflowPath = Object.freeze([...activeWorkflowPath, childIdentity]);
    const selection = selections.get(pathKey(activeWorkflowPath)) ?? EMPTY_SELECTION;
    selections.set(pathKey(activeWorkflowPath), selection);
    if (snapshot.state.selection !== selection) {
      snapshot = snapshotFrom(snapshot.state.profile, draft, snapshot.scene, selection);
    }
    return publishView();
  };

  const leaveSubworkflow = (): PlaygroundCompositionView<TStep> => {
    if (snapshot === null) throw new TypeError('The composition session is not open.');
    if (activeWorkflowPath.length === 1) {
      throw new TypeError('The root sample workflow cannot be left.');
    }
    activeWorkflowPath = Object.freeze(activeWorkflowPath.slice(0, -1));
    const selection = selections.get(pathKey(activeWorkflowPath)) ?? EMPTY_SELECTION;
    if (snapshot.state.selection !== selection) {
      snapshot = snapshotFrom(snapshot.state.profile, draft, snapshot.scene, selection);
    }
    return publishView();
  };

  const prepareSnapshotAdoption = (
    nextSnapshot: PlaygroundResolvedSnapshot<TStep>,
    nextRevision = revision,
  ): (() => void) => {
    if (snapshot === null) {
      throw new TypeError('The composition session is not open.');
    }
    const nextDraft: PlaygroundCompositionDraft<TStep> = Object.freeze({
      workflow: nextSnapshot.state.workflow,
      design: nextSnapshot.state.design,
    });
    const nextActiveWorkflowPath = rebaseWorkflowPath(
      nextDraft.workflow,
      activeWorkflowPath,
    );
    const nextBreadcrumbs = breadcrumbsFor(nextDraft.workflow, nextActiveWorkflowPath);
    const nextControls = controlsFor(nextDraft.workflow, nextActiveWorkflowPath);
    const nextSelection = nextSnapshot.state.selection;
    const nextView: PlaygroundCompositionView<TStep> = Object.freeze({
      revision: nextRevision,
      draft: nextDraft,
      snapshot: nextSnapshot,
      activeWorkflowPath: nextActiveWorkflowPath,
      breadcrumbs: nextBreadcrumbs,
      selection: nextSelection,
      interactionControls: nextControls,
      diagnostics: nextSnapshot.scene.diagnostics,
    });
    return () => {
      revision = nextRevision;
      draft = nextDraft;
      activeWorkflowPath = nextActiveWorkflowPath;
      selections.set(pathKey(nextActiveWorkflowPath), nextSelection);
      snapshot = nextSnapshot;
      view = nextView;
    };
  };

  const session: SampleWorkflowCompositionSession<TStep> = Object.freeze({
    open,
    getView: () => view,
    apply,
    setSelection,
    enterSubworkflow,
    leaveSubworkflow,
    exportWorkflow: () => cloneOwned(draft.workflow),
  });
  registerCompositionWorkspaceControls(session, Object.freeze({
    prepareWorkflow: (edit: PlaygroundSampleWorkflowEdit<TStep>) =>
      applyOne(edit, freezePath(activeWorkflowPath), false),
    bindWorkflowWriter: (writer: SampleWorkflowCompositionSession<TStep>['apply']): void => {
      if (workflowWriter !== null) throw new TypeError('The composition session already has a transaction owner.');
      workflowWriter = writer;
    },
    notify: (): void => {
      if (snapshot !== null) for (const listener of listeners) listener(snapshot);
    },
    setProfileProvider: (provider: () => CompiledDesignerProfile): void => {
      profileProvider = provider;
    },
    prepareSnapshotAdoption,
    subscribe: (
      listener: (snapshot: PlaygroundResolvedSnapshot<TStep>) => void,
    ): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  }));
  return session;
};
