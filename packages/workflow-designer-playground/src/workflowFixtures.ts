/**
 * The real-workflow fixture corpus and its deterministic runner. The runner projects every fixture into
 * all three renderers, so it carries React and Vue and is published from `.` only, never from a
 * per-framework subpath.
 */
import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  CONTENT_RESOLUTION_PRECEDENCE,
  CONTENT_RESOLUTION_SCHEMA_VERSION,
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  compile,
  compileDesignerProfile,
  computeEdgeReadability,
  computeEdgeRouting,
  computeInitialLayout,
  createWorkflowDesignerFacade,
  createWorkflowInteractionContext,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  deriveWorkflowInteractionAvailability,
  deriveWorkflowRouting,
  dispatchWorkflowInteraction,
  encodeWorkflowDesignStorageKey,
  resolveWorkflowEntries,
  resolveWorkflowIdentities,
  type ApplyDesignDiagnostic,
  type DesignerDiagnostic,
  type DesignerProfileJsonObject,
  type DesignerProfileJsonValue,
  type DesignStore,
  type EdgeReadabilityResult,
  type EdgeRoutingResult,
  type EntryResolvedWorkflow,
  type InitialLayoutRequest,
  type RoutedEdge,
  type InitialLayoutResult,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionAvailability,
  type WorkflowInteractionHandlers,
  type WorkflowRendererScene,
  type ResolvedDesignerTheme,
  type WorkflowRoutingOptions,
  type WorkflowRoutingResult,
} from '@beehexa/workflow-designer-core';
import {
  projectWorkflowSceneToReactFlow,
} from '@beehexa/workflow-designer-react';
import {
  projectWorkflowSceneToVanilla,
} from '@beehexa/workflow-designer-vanilla';
import {
  projectWorkflowSceneToVueFlow,
} from '@beehexa/workflow-designer-vue';
import type {
  PlaygroundParityComparable,
  PlaygroundParityCorpusCase,
} from './playgroundSession.js';

type Row = Readonly<Record<string, unknown>>;

type FixtureId = 'legacy-worker' | 'dashboard-frontend' | 'hexasync-workflows' | 'nested-workflows';
type Dialect = 'legacy-worker' | 'dashboard-frontend' | 'hexasync-workflows';
type Collection = 'pullers' | 'pushers' | 'connectors' | 'templates';

export interface WorkflowSourceFixture {
  readonly id: string;
  readonly dialect: string;
  readonly collection?: string;
  readonly metadata?: readonly Row[];
  readonly source: Row;
  readonly parityExpected: PlaygroundParityComparable;
}

export interface RealWorkflowFixture extends WorkflowSourceFixture {
  readonly id: FixtureId;
  readonly dialect: Dialect;
  readonly collection?: Collection;
}

export interface WorkflowSourceAdapterResult {
  readonly workflow: WorkflowDefinition;
  readonly routingOptions: WorkflowRoutingOptions;
  readonly diagnostics: readonly PlaygroundDiagnosticSource[];
}

export type WorkflowSourceAdapter = (
  fixture: WorkflowSourceFixture,
) => WorkflowSourceAdapterResult;

export interface WorkflowFixtureInteractionRequest {
  readonly kind: 'nodeClick' | 'edgeClick';
  readonly identity: Readonly<{
    readonly kind: 'node' | 'route';
    readonly workflowPath: readonly string[];
    readonly id: string;
  }>;
}

export interface RunWorkflowFixtureOptions {
  readonly theme: ResolvedDesignerTheme;
  readonly sourceAdapter?: WorkflowSourceAdapter;
  readonly design?: unknown;
  readonly interactions?: Readonly<{
    readonly handlers: WorkflowInteractionHandlers;
    readonly requests: readonly WorkflowFixtureInteractionRequest[];
  }>;
  readonly stores?: Readonly<{
    readonly memory?: DesignStore;
    readonly host?: DesignStore;
  }>;
}

export interface WorkflowFixtureRendererProjection {
  readonly theme: ResolvedDesignerTheme;
  readonly nodes: readonly Row[];
  readonly routes: readonly Row[];
  readonly selection: Row;
  readonly diagnostics: readonly Row[];
  readonly availability: Row;
}

export interface WorkflowFixtureRunResult {
  readonly fixtureId: string;
  readonly dialect: string;
  readonly workflow: WorkflowDefinition;
  readonly routing: WorkflowRoutingResult;
  readonly layout: InitialLayoutResult;
  readonly design: WorkflowDesign;
  readonly scene: WorkflowRendererScene;
  readonly renderers: Readonly<{
    readonly vue: WorkflowFixtureRendererProjection;
    readonly react: WorkflowFixtureRendererProjection;
    readonly vanilla: WorkflowFixtureRendererProjection;
  }>;
  readonly parity: PlaygroundParityCorpusCase;
  readonly roundTrip: Readonly<{
    readonly serialized: string;
    readonly design: WorkflowDesign;
    readonly diagnostics: readonly ApplyDesignDiagnostic[];
  }>;
  readonly stores: Readonly<Record<string, Row>>;
  readonly interactions: Readonly<{
    readonly availability: WorkflowInteractionAvailability;
    readonly results: readonly Row[];
  }>;
  readonly diagnostics: readonly object[];
}

const freezeDeep = <T>(root: T): T => {
  const pending = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    for (const child of Object.values(value)) {
      if (child !== null && typeof child === 'object') pending.push(child);
    }
    Object.freeze(value);
  }
  return root;
};

const assertDeepFrozenSource = (root: unknown): void => {
  const pending = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    if (!Object.isFrozen(value)) {
      throw new TypeError('Real workflow fixture sources must be deeply frozen before they are run.');
    }
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !('value' in descriptor)) {
        throw new TypeError('Real workflow fixture sources must contain only own data properties.');
      }
      const child = descriptor.value;
      if (child !== null && typeof child === 'object') pending.push(child);
    }
  }
};

const WORKER_SOURCE = {
  id: 'orders-puller',
  pullSteps: [
    { key: 'BEGIN', displayType: 'Begin', rootStep: true, next: 'LOAD' },
    { key: 'LOAD', displayType: 'HTTP_REQUEST', next: 'DECIDE', customRenderer: { kind: 'http-trace', compact: true } },
    { key: 'DECIDE', provider: 'IF', data: { if: '{{ response.ok }}', then: 'CLASSIFY', else: 'FAIL' } },
    { key: 'CLASSIFY', displayType: 'SWITCH', data: { DONE: { if: '{{ response.status == 200 }}', description: 'success' }, FAIL: { if: '{{ response.status >= 400 }}' } } },
    { key: 'DONE', displayType: 'END' },
    { key: 'FAIL', displayType: 'END' },
  ],
} as const;

const FRONTEND_SOURCE = {
  id: 'oauth-connector',
  authorizationSteps: [
    { key: 'OPEN', root: 'true', type: 'FORM', next: 'CHECK' },
    { key: 'CHECK', root: true, type: 'IF', metadata: { then: 'CHOOSE', else: 'CANCELLED' } },
    { key: 'CHOOSE', type: 'SWITCH', metadata: { expression: '{{ region }}', cases: { eu: 'DONE', us: 'DONE' }, default: 'CANCELLED' } },
    { key: 'DONE', type: 'END' },
    { key: 'CANCELLED', type: 'END' },
  ],
  setupSteps: [
    { key: 'SETUP', root: true, type: 'FORM', next: 'SAVE', customRenderer: { kind: 'profile-form' } },
    { key: 'SAVE', type: 'SUBMIT', onCancelled: 'SETUP' },
  ],
} as const;

const VNEXT_METADATA = [
  { providerId: 'start', stepKind: 'start', routeKeys: null, providerType: 'built-in' },
  { providerId: 'task', stepKind: 'task', routeKeys: null, providerType: 'built-in' },
  { providerId: 'if', stepKind: 'decision', routeKeys: ['true', 'false'], providerType: 'built-in' },
  { providerId: 'switch', stepKind: 'decision', routeKeys: null, providerType: 'built-in' },
  { providerId: 'subprocess', stepKind: 'subprocess', routeKeys: null, isSubProcess: true, providerType: 'built-in' },
] as const;

const VNEXT_SOURCE = {
  name: 'order-routing',
  steps: [
    { key: 'START', provider: 'start', next: 'PREPARE' },
    { key: 'PREPARE', provider: 'task', next: { routeKey: '= lower(result.channel)', routes: { api: 'DECIDE', default: 'RECOVER' } }, onFailure: 'RECOVER' },
    { key: 'DECIDE', provider: 'if', true: 'CLASSIFY', false: 'RECOVER' },
    { key: 'CLASSIFY', provider: 'switch', cases: { wholesale: 'DONE', default: 'RECOVER' } },
    { key: 'RECOVER', provider: 'task', routing: { retry: 'PREPARE' }, customRenderer: { kind: 'recovery-panel' }, next: 'DONE' },
    { key: 'DONE', provider: 'task' },
  ],
} as const;

const NESTED_SOURCE = {
  name: 'nested-orders',
  steps: [
    { key: 'START', provider: 'start', next: 'PROCESS_A' },
    { key: 'PROCESS_A', provider: 'subprocess', next: 'PROCESS_B', steps: [
      { key: 'INNER_START_A', provider: 'start', next: 'DUPLICATE' },
      { key: 'DUPLICATE', provider: 'task', customRenderer: { kind: 'nested-card', scope: 'a' }, next: { routeKey: '= result', routes: { first: 'END', second: 'END' } } },
      { key: 'END', provider: 'task' },
    ] },
    { key: 'PROCESS_B', provider: 'subprocess', next: 'DONE', steps: [
      { key: 'INNER_START_B', provider: 'start', next: 'DUPLICATE' },
      { key: 'DUPLICATE', provider: 'task', customRenderer: { kind: 'nested-card', scope: 'b' }, next: 'END' },
      { key: 'END', provider: 'task' },
    ] },
    { key: 'DONE', provider: 'task' },
  ],
} as const;

export const REAL_WORKFLOW_FIXTURES: readonly RealWorkflowFixture[] = freezeDeep([
  {
    id: 'legacy-worker',
    dialect: 'legacy-worker',
    collection: 'pullers',
    source: WORKER_SOURCE,
    parityExpected: {
      nodes: [
        ['BEGIN', 2, true, true],
        ['LOAD', 2, false, false],
        ['DECIDE', 2, false, false],
        ['CLASSIFY', 2, false, false],
        ['DONE', 2, false, false],
        ['FAIL', 2, false, false],
      ],
      routes: [
        ['next', true, false],
        ['DONE', false, false],
        ['FAIL', false, false],
        ['NO', false, false],
        ['YES', false, false],
        ['next', false, false],
      ],
    },
  },
  {
    id: 'dashboard-frontend',
    dialect: 'dashboard-frontend',
    collection: 'connectors',
    source: FRONTEND_SOURCE,
    parityExpected: {
      nodes: [
        ['OPEN', 2, true, true],
        ['CHECK', 2, false, false],
        ['CHOOSE', 2, false, false],
        ['DONE', 2, false, false],
        ['CANCELLED', 2, false, false],
        ['SETUP', 2, false, false],
        ['SAVE', 2, false, false],
      ],
      routes: [
        ['Cancel', true, false],
        ['next', false, false],
        ['NO', false, false],
        ['YES', false, false],
        ['eu', false, false],
        ['us', false, false],
        ['default', false, false],
        ['next', false, false],
      ],
    },
  },
  {
    id: 'hexasync-workflows',
    dialect: 'hexasync-workflows',
    metadata: VNEXT_METADATA,
    source: VNEXT_SOURCE,
    parityExpected: {
      nodes: [
        ['START', 2, true, true],
        ['PREPARE', 2, false, false],
        ['DECIDE', 2, false, false],
        ['CLASSIFY', 2, false, false],
        ['RECOVER', 2, false, false],
        ['DONE', 2, false, false],
      ],
      routes: [
        ['default', true, false],
        ['wholesale', false, false],
        ['NO', false, false],
        ['YES', false, false],
        ['Failure', false, false],
        ['api', false, false],
        ['default', false, false],
        ['next', false, false],
        ['next', false, false],
      ],
    },
  },
  {
    id: 'nested-workflows',
    dialect: 'hexasync-workflows',
    metadata: VNEXT_METADATA,
    source: NESTED_SOURCE,
    parityExpected: {
      nodes: [
        ['START', 2, true, true],
        ['PROCESS_A', 2, false, false],
        ['PROCESS_B', 2, false, false],
        ['DONE', 2, false, false],
        ['INNER_START_A', 2, false, false],
        ['DUPLICATE', 2, false, false],
        ['END', 2, false, false],
        ['INNER_START_B', 2, false, false],
        ['DUPLICATE', 2, false, false],
        ['END', 2, false, false],
      ],
      routes: [
        ['first', true, false],
        ['second', false, false],
        ['next', false, false],
        ['next', false, false],
        ['next', false, false],
        ['next', false, false],
        ['next', false, false],
        ['next', false, false],
      ],
    },
  },
]);

export interface PlaygroundDiagnosticSource {
  readonly id: string;
  readonly code: string;
  readonly workflowPath: readonly string[];
  readonly sourceStepIdentity?: string;
  readonly sourcePath?: readonly string[];
  readonly routeId?: string;
  readonly targetIdentity?: string;
  readonly readerId?: string;
  readonly safeMessage?: string;
  readonly safeDetails?: Readonly<Record<string, unknown>>;
}

const invalidDiagnosticJson = (path: string, reason: string): never => {
  throw new TypeError(
    `Source adapter diagnostic ${path} must contain only JSON values: ${reason}.`,
  );
};

const captureDiagnosticJsonValue = (
  value: unknown,
  path: string,
  active: WeakSet<object>,
): DesignerProfileJsonValue => {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? value
      : invalidDiagnosticJson(path, 'numbers must be finite');
  }
  if (typeof value !== 'object') {
    return invalidDiagnosticJson(path, 'functions, symbols, bigint, and undefined are not JSON values');
  }
  if (active.has(value)) return invalidDiagnosticJson(path, 'cyclic values are not supported');
  active.add(value);
  try {
    const prototype = Object.getPrototypeOf(value);
    if (Array.isArray(value)) {
      if (prototype !== Array.prototype) {
        return invalidDiagnosticJson(path, 'expected an ordinary array');
      }
      const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      const length = lengthDescriptor !== undefined && 'value' in lengthDescriptor
        ? lengthDescriptor.value
        : undefined;
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
        return invalidDiagnosticJson(path, 'array length is invalid');
      }
      const keys = Reflect.ownKeys(value);
      for (const key of keys) {
        if (key === 'length') continue;
        if (typeof key !== 'string' || !/^(?:0|[1-9]\d*)$/u.test(key)) {
          return invalidDiagnosticJson(path, 'arrays may contain only canonical indices');
        }
        const index = Number(key);
        if (index >= length || String(index) !== key) {
          return invalidDiagnosticJson(
            `${path}[${JSON.stringify(key)}]`,
            'array index is outside its length',
          );
        }
      }
      const captured = new Array<DesignerProfileJsonValue>(length);
      for (let index = 0; index < length; index += 1) {
        const itemPath = `${path}[${index}]`;
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (descriptor === undefined || !('value' in descriptor) || descriptor.enumerable !== true) {
          return invalidDiagnosticJson(itemPath, 'arrays must be dense enumerable data arrays');
        }
        captured[index] = captureDiagnosticJsonValue(descriptor.value, itemPath, active);
      }
      return Object.freeze(captured);
    }
    if (prototype !== Object.prototype && prototype !== null) {
      return invalidDiagnosticJson(path, 'expected an ordinary record');
    }
    const captured = Object.create(null) as Record<string, DesignerProfileJsonValue>;
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') {
        return invalidDiagnosticJson(path, 'symbol keys are not JSON values');
      }
      const childPath = `${path}[${JSON.stringify(key)}]`;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !('value' in descriptor) || descriptor.enumerable !== true) {
        return invalidDiagnosticJson(childPath, 'fields must be enumerable data properties');
      }
      captured[key] = captureDiagnosticJsonValue(descriptor.value, childPath, active);
    }
    return Object.freeze(captured);
  } finally {
    active.delete(value);
  }
};

const isDiagnosticJsonRecord = (
  value: DesignerProfileJsonValue,
): value is DesignerProfileJsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const captureDiagnosticSafeDetails = (
  value: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, DesignerProfileJsonValue>> => {
  if (value === undefined) return Object.freeze({});
  const captured = captureDiagnosticJsonValue(value, 'safeDetails', new WeakSet<object>());
  if (!isDiagnosticJsonRecord(captured)) {
    return invalidDiagnosticJson('safeDetails', 'expected an ordinary record');
  }
  return captured;
};

const toDesignerDiagnostic = (
  diagnostic: PlaygroundDiagnosticSource,
  scope: string,
  index: number,
): DesignerDiagnostic => Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: `playground:${scope}:${index}:${diagnostic.id}`,
  code: diagnostic.code as DesignerDiagnostic['code'],
  severity: 'warning',
  phase: 'workflow',
  workflowPath: Object.freeze([...diagnostic.workflowPath]),
  ...(diagnostic.sourceStepIdentity === undefined
    ? {}
    : { sourceStepIdentity: diagnostic.sourceStepIdentity }),
  ...(diagnostic.sourcePath === undefined
    ? {}
    : { sourcePath: Object.freeze([...diagnostic.sourcePath]) }),
  ...(diagnostic.routeId === undefined ? {} : { routeId: diagnostic.routeId }),
  ...(diagnostic.targetIdentity === undefined
    ? {}
    : { targetIdentity: diagnostic.targetIdentity }),
  ...(diagnostic.readerId === undefined ? {} : { readerId: diagnostic.readerId }),
  safeMessage: diagnostic.safeMessage ?? 'Workflow diagnostic.',
  safeDetails: captureDiagnosticSafeDetails(diagnostic.safeDetails),
});

interface AdaptedFixture {
  readonly workflow: WorkflowDefinition;
  readonly routingOptions: WorkflowRoutingOptions;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

const adaptFixture = (
  fixture: WorkflowSourceFixture,
  sourceAdapter: WorkflowSourceAdapter | undefined,
): AdaptedFixture => {
  if (sourceAdapter !== undefined) {
    const adapted = sourceAdapter(fixture);
    return {
      workflow: adapted.workflow,
      routingOptions: adapted.routingOptions,
      diagnostics: adapted.diagnostics.map((diagnostic, index) =>
        toDesignerDiagnostic(diagnostic, 'source-adapter', index)),
    };
  }
  if (fixture.dialect === 'generic') {
    return {
      workflow: fixture.source as unknown as WorkflowDefinition,
      routingOptions: {},
      diagnostics: [],
    };
  }
  throw new TypeError(
    `Unsupported workflow source dialect '${fixture.dialect}'. Supply a sourceAdapter; `
    + 'HexaSync consumers can compose one from converters exported by @beehexa/workflow-designer-sources/hexasync.',
  );
};

const collectResolvedWorkflows = (
  root: EntryResolvedWorkflow,
): readonly EntryResolvedWorkflow[] => {
  const result: EntryResolvedWorkflow[] = [];
  const pending: EntryResolvedWorkflow[] = [root];
  while (pending.length > 0) {
    const workflow = pending.pop()!;
    result.push(workflow);
    for (let index = workflow.subWorkflows.length - 1; index >= 0; index -= 1) {
      pending.push(workflow.subWorkflows[index]!);
    }
  }
  return result;
};

const scopedIdentity = (workflowPath: readonly string[], localIdentity: string): string =>
  JSON.stringify([workflowPath, localIdentity]);

const layoutRequestFor = (
  root: EntryResolvedWorkflow,
  workflows: readonly EntryResolvedWorkflow[],
  routing: WorkflowRoutingResult,
): InitialLayoutRequest => {
  const knownNodes = new Set(workflows.flatMap(workflow =>
    workflow.steps.map(step => scopedIdentity(workflow.path, step.identity))));
  return {
    scene: {
      workflowPath: root.path,
      workflows: workflows.map(workflow => ({
        workflowPath: workflow.path,
        ...(workflow.path.length > root.path.length
          ? { parentWorkflowPath: workflow.path.slice(0, -1) }
          : {}),
        entryStepIdentity: scopedIdentity(workflow.path, workflow.entryStepIdentity),
      })),
      groups: [],
      nodes: workflows.flatMap(workflow => workflow.steps.map(step => ({
        id: scopedIdentity(workflow.path, step.identity),
        workflowPath: workflow.path,
        size: { width: 180, height: 88 },
      }))),
      routes: routing.routes
        .filter(route => typeof route.targetIdentity === 'string')
        .map(route => ({
          id: route.id,
          workflowPath: route.workflowPath,
          source: {
            workflowPath: route.workflowPath,
            id: scopedIdentity(route.workflowPath, route.sourceStepIdentity),
          },
          target: {
            workflowPath: route.workflowPath,
            id: scopedIdentity(route.workflowPath, route.targetIdentity!),
          },
        }))
        .filter(route => knownNodes.has(route.source.id) && knownNodes.has(route.target.id)),
    },
    options: {
      direction: 'right',
      horizontalGap: 96,
      verticalGap: 56,
      workflowPadding: 32,
      groupPadding: 20,
      maxOperations: 250_000,
    },
  };
};

const buildDesign = (
  root: EntryResolvedWorkflow,
  workflows: readonly EntryResolvedWorkflow[],
  layout: InitialLayoutResult,
  routed: EdgeRoutingResult,
): WorkflowDesign => {
  const nodes = Object.fromEntries(layout.nodes.map(node => {
    const portPrefix = JSON.stringify([node.workflowPath, node.id]);
    const inputPortId = `${portPrefix}:input`;
    const outputPortId = `${portPrefix}:output`;
    return [node.id, {
      workflowPath: node.workflowPath,
      nodeId: node.id,
      position: { x: node.bounds.x, y: node.bounds.y },
      size: { width: node.bounds.width, height: node.bounds.height },
      ports: {
        [inputPortId]: { portId: inputPortId, side: 'left', offset: 0.5 },
        [outputPortId]: { portId: outputPortId, side: 'right', offset: 0.5 },
      },
    }];
  }));
  const edges = Object.fromEntries(routed.routes.map(route => [route.id, {
    workflowPath: route.workflowPath,
    edgeId: route.id,
    waypoints: route.points.slice(1, -1),
  }]));
  const nested = Object.fromEntries(workflows.slice(1).map(workflow => [
    workflow.identity,
    {
      workflowPath: workflow.path.slice(0, -1),
      workflowId: workflow.identity,
      collapsed: false,
    },
  ]));
  return defineWorkflowDesign({
    schemaVersion: 1,
    workflowPath: root.path,
    nodes,
    edges,
    workflows: nested,
    viewport: { x: 0, y: 0, width: 1_600, height: 900, scale: 1 },
  });
};

const projectDesignRoutes = (
  routed: EdgeRoutingResult,
  design: WorkflowDesign,
): readonly RoutedEdge[] => {
  const nodes = new Map(Object.values(design.nodes).map(node => [node.nodeId, node]));
  return routed.routes.map(route => {
    const source = nodes.get(route.source.id);
    const target = nodes.get(route.target.id);
    const edge = design.edges[route.id];
    const sourcePoint = source?.position === undefined ? route.sourcePort.point : {
      x: source.position.x + (source.size?.width ?? 180),
      y: source.position.y + (source.size?.height ?? 88) / 2,
    };
    const targetPoint = target?.position === undefined ? route.targetPort.point : {
      x: target.position.x,
      y: target.position.y + (target.size?.height ?? 88) / 2,
    };
    const waypoints = edge?.waypoints ?? route.points.slice(1, -1);
    const authoredPoints = [sourcePoint, ...waypoints, targetPoint];
    const points = authoredPoints.reduce<{ x: number; y: number }[]>((result, point) => {
      const previous = result.at(-1);
      if (previous === undefined) return [point];
      if (previous.x !== point.x && previous.y !== point.y) {
        result.push({ x: point.x, y: previous.y });
      }
      const current = result.at(-1);
      if (current?.x !== point.x || current.y !== point.y) result.push(point);
      return result;
    }, []);
    const origin = {
      x: route.sourcePort.point.x - route.sourcePort.localPoint.x,
      y: route.sourcePort.point.y - route.sourcePort.localPoint.y,
    };
    const localPoints = points.map(point => ({
      x: point.x - origin.x,
      y: point.y - origin.y,
    }));
    return {
      ...route,
      sourcePort: {
        ...route.sourcePort,
        point: sourcePoint,
        localPoint: localPoints[0]!,
      },
      targetPort: {
        ...route.targetPort,
        point: targetPoint,
        localPoint: localPoints.at(-1)!,
      },
      points,
      localPoints,
    };
  });
};

const fixtureCompilerProfile = compileDesignerProfile({
  schemaVersion: 1,
  metadata: { id: 'real-workflow-fixture', name: 'Real workflow fixture' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 180, height: 88 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 180, height: 88 } },
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const buildScene = (
  root: EntryResolvedWorkflow,
  workflows: readonly EntryResolvedWorkflow[],
  routing: WorkflowRoutingResult,
  design: WorkflowDesign,
  compiledNodes: WorkflowRendererScene['nodes'],
  readable: EdgeReadabilityResult,
  diagnostics: readonly DesignerDiagnostic[],
  theme: ResolvedDesignerTheme,
): WorkflowRendererScene => {
  const sourceById = new Map(workflows.flatMap(workflow => workflow.steps.map(step => [
    scopedIdentity(workflow.path, step.identity),
    { workflow, step },
  ] as const)));
  const designById = new Map(Object.values(design.nodes).map(node => [node.nodeId, node]));
  const edgeDesignById = new Map(Object.values(design.edges).map(edge => [edge.edgeId, edge]));
  const routingById = new Map(routing.routes.map(route => [route.id, route]));
  const compiledNodeById = new Map(compiledNodes.map(node => [
    scopedIdentity(node.workflowPath, node.id),
    node,
  ]));
  const crossingsByRoute = new Map<string, typeof readable.crossings[number][]>();
  for (const crossing of readable.crossings) {
    for (const routeId of crossing.edgeIds) {
      const values = crossingsByRoute.get(routeId) ?? [];
      values.push(crossing);
      crossingsByRoute.set(routeId, values);
    }
  }
  const labelsByRoute = new Map(readable.labels.map(label => [
    JSON.stringify([label.workflowPath, label.edgeId]),
    label,
  ]));
  const nodes = [...sourceById.entries()].map(([id, value]) => {
    const designState = designById.get(id)!;
    const compiledNode = compiledNodeById.get(id);
    if (compiledNode === undefined) {
      throw new TypeError(`Missing canonical compiler node '${id}'.`);
    }
    const bounds = {
      x: designState.position?.x ?? 0,
      y: designState.position?.y ?? 0,
      width: designState.size?.width ?? 180,
      height: designState.size?.height ?? 88,
    };
    const portPrefix = JSON.stringify([value.workflow.path, id]);
    return {
      id,
      workflowPath: value.workflow.path,
      kind: String(value.step.source.type ?? value.step.source.displayType ?? value.step.source.provider ?? 'step'),
      bounds,
      accessibleName: String((value.step.source as Row).name ?? value.step.identity),
      visualLabel: String((value.step.source as Row).name ?? value.step.identity),
      sourceStep: value.step.source,
      classification: compiledNode.classification,
      classificationTrace: compiledNode.classificationTrace,
      ...(designState.style === undefined ? {} : { style: designState.style }),
      content: Object.freeze({
        schemaVersion: CONTENT_RESOLUTION_SCHEMA_VERSION,
        trace: Object.freeze({
          precedence: CONTENT_RESOLUTION_PRECEDENCE,
          candidates: Object.freeze(CONTENT_RESOLUTION_PRECEDENCE.map(source => Object.freeze({
            source,
            key: null,
            outcome: 'absent' as const,
          }))) as unknown as readonly [
            Readonly<{ source: 'inline'; key: null; outcome: 'absent' }>,
            Readonly<{ source: 'custom'; key: null; outcome: 'absent' }>,
            Readonly<{ source: 'shape'; key: null; outcome: 'absent' }>,
            Readonly<{ source: 'global'; key: null; outcome: 'absent' }>,
          ],
          selectedSource: null,
          selectedKey: null,
        }),
        delivery: null,
      }),
      designState,
      ports: [
        { id: `${portPrefix}:input`, nodeId: id, side: 'left' as const, offset: 0.5, point: { x: bounds.x, y: bounds.y + bounds.height / 2 }, accessibleName: `Input for ${value.step.identity}` },
        { id: `${portPrefix}:output`, nodeId: id, side: 'right' as const, offset: 0.5, point: { x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2 }, accessibleName: `Output for ${value.step.identity}` },
      ],
    };
  });
  const defaultConnectionAppearance = Object.freeze({
    color: theme.tokens['connection.stroke'],
    edge: Object.freeze({ path: 'orthogonal' as const, stroke: 'solid' as const }),
    marker: Object.freeze({ form: 'closed-triangle' as const, placement: 'end' as const }),
    sourceHandle: Object.freeze({ form: 'circle' as const }),
    targetHandle: Object.freeze({ form: 'circle' as const }),
  });
  const defaultConnectionTrace = Object.freeze({
    precedence: DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
    matches: Object.freeze([]),
    winner: null,
  });
  const routes = readable.routes.map(route => {
    const sourceRoute = routingById.get(route.id)!;
    const label = labelsByRoute.get(JSON.stringify([route.workflowPath, route.id]));
    if (label === undefined) throw new TypeError(`Missing route label instruction '${route.id}'.`);
    const designState = edgeDesignById.get(route.id);
    const sourcePortId = `${JSON.stringify([route.source.workflowPath, route.source.id])}:output`;
    const targetPortId = `${JSON.stringify([route.target.workflowPath, route.target.id])}:input`;
    return {
      ...route,
      sourceRoute,
      sourcePortId,
      targetPortId,
      accessibleName: sourceRoute.label ?? `${sourceRoute.role} route`,
      visualLabel: sourceRoute.label ?? sourceRoute.role,
      crossings: crossingsByRoute.get(route.id) ?? [],
      connectionAppearance: defaultConnectionAppearance,
      connectionTrace: defaultConnectionTrace,
      label,
      ...(designState?.style === undefined ? {} : { style: designState.style }),
    };
  });
  const firstNode = nodes[0];
  const firstRoute = routes[0];
  const selection = {
    nodes: firstNode === undefined ? [] : [{ kind: 'node' as const, workflowPath: firstNode.workflowPath, id: firstNode.id }],
    routes: firstRoute === undefined ? [] : [{ kind: 'route' as const, workflowPath: firstRoute.workflowPath, id: firstRoute.id }],
    ...(firstNode === undefined ? {} : { focus: { kind: 'node' as const, workflowPath: firstNode.workflowPath, id: firstNode.id } }),
  };
  return {
    theme,
    workflowPath: root.path,
    nodes,
    routes,
    diagnosticMarkers: [],
    selection,
    diagnostics,
    preferences: { reducedMotion: false, highContrast: false, pointer: 'fine' },
  };
};

const normalizeFrameworkProjection = (
  projection: Readonly<{
    readonly theme: ResolvedDesignerTheme;
    readonly nodes: readonly Row[];
    readonly edges: readonly Row[];
  }>,
  scene: WorkflowRendererScene,
  availability: WorkflowInteractionAvailability,
): WorkflowFixtureRendererProjection => ({
  theme: projection.theme,
  nodes: projection.nodes.map(node => {
    const data = node.data as Row;
    return {
      id: node.id,
      label: data.fallbackText,
      ports: (data.ports as readonly Row[]).map(port => ({ id: port.id })),
      selected: node.selected === true,
      focused: data.focused === true,
    };
  }),
  routes: projection.edges.map(route => {
    const data = route.data as Row;
    return {
      id: route.id,
      label: route.label,
      sourcePortId: route.sourceHandle,
      targetPortId: route.targetHandle,
      selected: route.selected === true,
      focused: data.focused === true,
    };
  }),
  selection: scene.selection as unknown as Row,
  diagnostics: scene.diagnostics as unknown as readonly Row[],
  availability: availability as unknown as Row,
});

const projectFixtureRendererComparable = (
  projection: WorkflowFixtureRendererProjection,
): PlaygroundParityComparable => ({
  nodes: projection.nodes.map(node => [
    node.label as PlaygroundParityComparable,
    Array.isArray(node.ports) ? node.ports.length : 0,
    node.selected as PlaygroundParityComparable,
    node.focused as PlaygroundParityComparable,
  ]),
  routes: projection.routes.map(route => [
    route.label as PlaygroundParityComparable,
    route.selected as PlaygroundParityComparable,
    route.focused as PlaygroundParityComparable,
  ]),
});

const projectRenderers = (
  workflow: WorkflowDefinition,
  scene: WorkflowRendererScene,
  availability: WorkflowInteractionAvailability,
): WorkflowFixtureRunResult['renderers'] => {
  const input = { workflow, scene, availability };
  const vue = projectWorkflowSceneToVueFlow(input);
  const react = projectWorkflowSceneToReactFlow(input);
  const vanilla = projectWorkflowSceneToVanilla(scene);
  const common = {
    selection: scene.selection as unknown as Row,
    diagnostics: scene.diagnostics as unknown as readonly Row[],
    availability: availability as unknown as Row,
  };
  return {
    vue: normalizeFrameworkProjection(vue as unknown as {
      theme: ResolvedDesignerTheme;
      nodes: readonly Row[];
      edges: readonly Row[];
    }, scene, availability),
    react: normalizeFrameworkProjection(react as unknown as {
      theme: ResolvedDesignerTheme;
      nodes: readonly Row[];
      edges: readonly Row[];
    }, scene, availability),
    vanilla: {
      theme: vanilla.theme,
      nodes: vanilla.nodes,
      routes: vanilla.routes,
      ...common,
    },
  };
};

const capabilities = Object.freeze({
  moveNode: true,
  resizeNode: true,
  editWaypoints: true,
  editNodeStyle: true,
  editEdgeStyle: true,
  collapseWorkflow: true,
});

const fixtureById = (id: FixtureId): RealWorkflowFixture => {
  const fixture = REAL_WORKFLOW_FIXTURES.find(candidate => candidate.id === id);
  if (fixture === undefined) throw new TypeError(`Unknown real workflow fixture '${id}'.`);
  return fixture;
};

const ownNonBlankText = (
  source: object,
  key: 'id' | 'key',
): string | undefined => {
  const descriptor = Object.getOwnPropertyDescriptor(source, key);
  if (descriptor === undefined || !('value' in descriptor)) return undefined;
  return typeof descriptor.value === 'string' && descriptor.value.trim() !== ''
    ? descriptor.value
    : undefined;
};

/** Run one immutable real workflow fixture through the public current-contract pipeline. */
export const runWorkflowFixture = async (
  requested: FixtureId | WorkflowSourceFixture,
  options: RunWorkflowFixtureOptions,
): Promise<WorkflowFixtureRunResult> => {
  const fixture = typeof requested === 'string' ? fixtureById(requested) : requested;
  assertDeepFrozenSource(fixture.source);
  const adapted = adaptFixture(fixture, options.sourceAdapter);
  const workflowForCompilation = (
    ownNonBlankText(adapted.workflow, 'id') !== undefined
    || ownNonBlankText(adapted.workflow, 'key') !== undefined
  )
    ? adapted.workflow
    : { ...adapted.workflow, id: fixture.id };
  const identity = resolveWorkflowIdentities(workflowForCompilation);
  if (!identity.ok) throw new TypeError('Workflow source identities could not be resolved.');
  const resolved = resolveWorkflowEntries(identity.value, adapted.routingOptions);
  const workflows = collectResolvedWorkflows(resolved);
  const routing = deriveWorkflowRouting(resolved, adapted.routingOptions);
  const layoutRequest = layoutRequestFor(resolved, workflows, routing);
  const layout = computeInitialLayout(layoutRequest);
  const routed = computeEdgeRouting({
    scene: {
      workflowPath: resolved.path,
      workflows: layout.workflows.map(workflow => ({
        ...workflow,
        ...(workflow.workflowPath.length > resolved.path.length
          ? { parentWorkflowPath: workflow.workflowPath.slice(0, -1) }
          : {}),
      })),
      nodes: layout.nodes.map(node => ({ ...node })),
      routes: layoutRequest.scene.routes,
    },
    options: { minimumPortSpacing: 20, obstacleClearance: 18, laneSpacing: 14, maxOperations: 500_000 },
  });
  const initialDesign = buildDesign(resolved, workflows, layout, routed);
  const interactionHandlers = options.interactions?.handlers ?? defineWorkflowInteractionHandlers({});
  const topology = {
    nodes: Object.values(initialDesign.nodes).map(node => ({ workflowPath: node.workflowPath, nodeId: node.nodeId })),
    edges: Object.values(initialDesign.edges).map(edge => ({ workflowPath: edge.workflowPath, edgeId: edge.edgeId })),
    workflows: Object.values(initialDesign.workflows ?? {}).map(workflow => ({ workflowPath: workflow.workflowPath, workflowId: workflow.workflowId })),
  };
  const navigationRequest = (current: WorkflowDesign) => ({
    scene: {
      workflowPath: current.workflowPath,
      nodes: Object.values(current.nodes).map(node => ({
        id: node.nodeId,
        workflowPath: node.workflowPath,
        kind: 'step',
        bounds: {
          x: node.position?.x ?? 0,
          y: node.position?.y ?? 0,
          width: node.size?.width ?? 180,
          height: node.size?.height ?? 88,
        },
        accessibleName: node.nodeId,
        visualLabel: node.nodeId,
      })),
      routes: [],
    },
    viewport: { x: 0, y: 0, width: 1_600, height: 900, scale: 1, overscan: 40 },
    selection: { nodes: [], routes: [] },
    diagnostics: [],
    preferences: { reducedMotion: false, highContrast: false, pointer: 'fine' as const },
    semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
    options: { maxOperations: 250_000, maxOverscan: 128 },
  });
  const facade = createWorkflowDesignerFacade({
    initialDesign,
    topology,
    layoutRequest,
    navigationRequest,
    handlers: interactionHandlers,
    capabilities,
  });
  const inputApply = options.design === undefined ? undefined : facade.applyDesign(options.design);
  const acceptedDesign = facade.getCurrentDesign();
  const serialized = JSON.stringify(acceptedDesign);
  const jsonApply = facade.applyDesign(JSON.parse(serialized));
  const design = facade.getCurrentDesign();
  const designRoutes = projectDesignRoutes(routed, design);
  const readable = computeEdgeReadability({
    routes: designRoutes,
    labels: routing.routes
      .filter(route => designRoutes.some(candidate => candidate.id === route.id))
      .map(route => ({
        workflowPath: route.workflowPath,
        edgeId: route.id,
        text: route.label ?? route.role,
        role: route.role,
        sourcePath: route.sourcePath,
      })),
    options: { crossingTreatment: 'bridge', treatmentSize: 12, maxOperations: 500_000 },
  });
  const rootIdentity = resolved.path[0]!;
  const compiled = await compile({
    profile: fixtureCompilerProfile,
    workflow: workflowForCompilation,
    design,
    registrations: [{
      hostId: 'workflow-playground-fixture',
      routeId: rootIdentity,
      protocolVersion: 1,
      adapter: {
        id: 'workflow-playground-fixture',
        protocolVersion: 1,
        capabilities: [],
      },
    }],
  });
  if (!compiled.ok) {
    throw new TypeError(
      `Real workflow fixture compiler projection failed: ${compiled.diagnostics
        .map(diagnostic => diagnostic.code)
        .join(', ')}`,
    );
  }
  const roundTripDiagnostics = [...(inputApply?.diagnostics ?? []), ...jsonApply.diagnostics];
  const sceneDiagnostics: readonly DesignerDiagnostic[] = [
    ...adapted.diagnostics,
    ...routing.diagnostics.map((diagnostic, index) =>
      toDesignerDiagnostic(diagnostic, 'routing', index)),
  ];
  const scene = buildScene(
    resolved,
    workflows,
    routing,
    design,
    compiled.scene.nodes,
    readable,
    sceneDiagnostics,
    options.theme,
  );
  const availability = deriveWorkflowInteractionAvailability(interactionHandlers, capabilities);
  const renderers = projectRenderers(workflowForCompilation, scene, availability);
  const parity: PlaygroundParityCorpusCase = {
    fixtureId: fixture.id,
    expected: fixture.parityExpected,
    renderers: {
      vue: projectFixtureRendererComparable(renderers.vue),
      react: projectFixtureRendererComparable(renderers.react),
      vanilla: projectFixtureRendererComparable(renderers.vanilla),
    },
  };

  const stores: Record<string, Row> = {};
  const storageKey = encodeWorkflowDesignStorageKey(design.workflowPath);
  if (options.stores?.memory !== undefined) {
    await options.stores.memory.save(design.workflowPath, design);
    stores.memory = { key: storageKey, saved: true };
  }
  if (options.stores?.host !== undefined) {
    await options.stores.host.save(design.workflowPath, design);
    stores.host = { key: storageKey, saved: true };
  }

  const interactionResults: Row[] = [];
  for (const request of options.interactions?.requests ?? []) {
    if ((request.kind === 'nodeClick' && request.identity.kind !== 'node')
      || (request.kind === 'edgeClick' && request.identity.kind !== 'route')) {
      interactionResults.push({ handled: false });
      continue;
    }
    if (request.kind === 'nodeClick') {
      const node = scene.nodes.find(candidate => candidate.id === request.identity.id
        && JSON.stringify(candidate.workflowPath) === JSON.stringify(request.identity.workflowPath));
      if (node === undefined) {
        interactionResults.push({ handled: false });
        continue;
      }
      const context = createWorkflowInteractionContext('nodeClick', {
        workflowPath: node.workflowPath,
        sourceWorkflow: workflowForCompilation,
        sourceStep: node.sourceStep,
      });
      interactionResults.push(await dispatchWorkflowInteraction(interactionHandlers, { kind: 'nodeClick', context }) as Row);
      continue;
    }
    const route = scene.routes.find(candidate => candidate.id === request.identity.id
      && JSON.stringify(candidate.workflowPath) === JSON.stringify(request.identity.workflowPath));
    if (route === undefined) {
      interactionResults.push({ handled: false });
      continue;
    }
    const context = createWorkflowInteractionContext('edgeClick', {
      workflowPath: route.workflowPath,
      sourceWorkflow: workflowForCompilation,
      sourceRoute: route.sourceRoute,
    });
    interactionResults.push(await dispatchWorkflowInteraction(interactionHandlers, { kind: 'edgeClick', context }) as Row);
  }

  facade.dispose();
  const allDiagnostics: object[] = [
    ...sceneDiagnostics,
    ...layout.diagnostics,
    ...routed.diagnostics,
    ...readable.diagnostics,
    ...roundTripDiagnostics,
  ];
  return freezeDeep({
    fixtureId: fixture.id,
    dialect: fixture.dialect,
    workflow: workflowForCompilation,
    routing,
    layout,
    design,
    scene,
    renderers,
    parity,
    roundTrip: { serialized, design, diagnostics: roundTripDiagnostics },
    stores,
    interactions: { availability, results: interactionResults },
    diagnostics: allDiagnostics,
  });
};
