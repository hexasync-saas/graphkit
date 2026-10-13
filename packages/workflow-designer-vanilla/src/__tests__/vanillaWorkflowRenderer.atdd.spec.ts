// @vitest-environment jsdom
/// <reference lib="dom" />

import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi, type Mock } from 'vitest';

import {
  DESIGNER_NODE_RULE_PRECEDENCE,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  resolveBuiltInDesignerTheme,
  type EdgeCrossingInstruction,
  type InitialLayoutRequest,
  type RoutedEdge,
  type ResolvedDesignerTheme,
  type RoutingReaderRoute,
  type WorkflowDefinition,
  type WorkflowDesignerFacade,
  type WorkflowDesign,
  type WorkflowInteractionHandlers,
  type WorkflowNavigationNode,
  type WorkflowNavigationRequest,
  type WorkflowNavigationSelection,
  type WorkflowPresentationCapabilities,
  type DesignerDiagnostic,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';

type Row = Readonly<Record<string, unknown>>;
type VanillaRendererContext = Readonly<{
  kind: 'node' | 'route';
  document: Document;
  container: Element;
  workflowPath: readonly string[];
  sourceWorkflow: WorkflowDefinition<FixtureStep>;
  sourceStep?: FixtureStep;
  classification?: Row;
  sourceRoute?: RoutingReaderRoute<FixtureStep>;
  points?: RoutedEdge['points'];
  localPoints?: RoutedEdge['localPoints'];
  connectionAppearance?: Row;
  connectionTrace?: Row;
  crossings?: readonly EdgeCrossingInstruction[];
  label?: Row;
  style?: Row;
}>;
type VanillaRenderer = (context: VanillaRendererContext) => Node | Readonly<{ dispose: () => void }>;
type RendererOptions = Readonly<{
  container: Element;
  document?: Document;
  scene: typeof scene;
  workflow: WorkflowDefinition<FixtureStep>;
  designer: WorkflowDesignerFacade;
  handlers: WorkflowInteractionHandlers;
  callbacks?: Readonly<Record<string, (context: unknown) => unknown>>;
  renderers?: Readonly<Record<string, VanillaRenderer>>;
  readonly content?: Readonly<Record<string, unknown>>;
  readonly hostRegistration?: Readonly<{
    isActive: () => boolean;
    getBusinessActions: () => readonly Readonly<{
      id: string;
      label: string;
      requiredCapability: string;
      invoke: (context: unknown) => unknown;
    }>[];
    subscribe: (listener: () => void) => Readonly<{ dispose: () => void }>;
    dispose: () => void;
  }>;
}>;
type RendererHandle = Readonly<{
  update: (input: Omit<RendererOptions, 'container' | 'document'>) => void;
  getDesigner: () => WorkflowDesignerFacade;
  dispose: () => void;
}>;
type VanillaProjection = Readonly<{
  theme: ResolvedDesignerTheme;
  canvasStyle: Readonly<Record<string, string | number>>;
  nodes: readonly Readonly<{
    classification: Row;
    shape?: unknown;
    bounds: Row;
    style: Row;
    ports: readonly Readonly<{ id: string; form?: string; style: Row }>[];
    resizeHandleStyle: Row;
  }>[];
  routes: readonly Readonly<{
    style: Row;
    labelStyle: Row;
    labelBackgroundColor: string | number;
    pathForm: string;
    strokeForm: string;
    markerForm: string;
    markerPlacement: string;
    markerStyle: Readonly<{ fill: string; stroke: string; strokeWidth?: number; opacity?: number }>;
  }>[];
  diagnosticMarkers: readonly Row[];
}>;
type PublicApi = Readonly<{
  createVanillaWorkflowRenderer: (options: RendererOptions) => RendererHandle;
  projectWorkflowSceneToVanilla: (sceneValue: typeof scene) => VanillaProjection;
}>;
type FlowProjection = Readonly<{
  nodes: readonly Row[];
  edges: readonly Row[];
}>;

interface FixtureStep extends WorkflowStep {
  readonly rendererKey: string;
  readonly label: string;
}

const repositoryRoot = process.cwd();
const packageRoot = resolve(repositoryRoot, 'packages/workflow-designer-vanilla');
const publicEntry = resolve(packageRoot, 'src/index.ts');
const vuePublicEntry = resolve(repositoryRoot, 'packages/workflow-designer-vue/src/index.ts');
const reactPublicEntry = resolve(repositoryRoot, 'packages/workflow-designer-react/src/index.ts');

const startStep: FixtureStep = {
  id: 'step:start',
  type: 'fixture',
  rendererKey: 'trusted.start',
  label: 'Start',
};
const finishStep: FixtureStep = {
  id: 'step:finish',
  type: 'fixture',
  rendererKey: 'untrusted.<img src=x onerror=steal()>',
  label: 'Finish <script>steal()</script>',
};
const workflow: WorkflowDefinition<FixtureStep> = {
  id: 'workflow:fixture',
  name: 'Renderer fixture',
  steps: [startStep, finishStep],
};
const primaryRoute: RoutingReaderRoute<FixtureStep> = {
  id: 'route:start:finish:primary',
  workflowPath: ['workflow:fixture'],
  sourceStep: startStep,
  sourceStepIdentity: 'step:start',
  sourcePath: ['steps', '0', 'next'],
  routeFamily: 'fixture',
  role: 'primary',
  label: 'Primary',
  targetIdentity: 'step:finish',
};
const secondaryRoute: RoutingReaderRoute<FixtureStep> = {
  ...primaryRoute,
  id: 'route:start:finish:secondary',
  sourcePath: ['steps', '0', 'alternate'],
  role: 'secondary',
  label: 'Secondary',
};
const initialDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['workflow:fixture'],
  nodes: {
    'step:start': {
      workflowPath: ['workflow:fixture'],
      nodeId: 'step:start',
      position: { x: 24, y: 40 },
      size: { width: 180, height: 84 },
      ports: {
        'port:start:primary': { portId: 'port:start:primary', side: 'right', offset: 0.35 },
        'port:start:secondary': { portId: 'port:start:secondary', side: 'right', offset: 0.7 },
      },
      style: { borderColor: '#2563eb', borderWidth: 2 },
      rendererData: { componentKey: 'trusted.start' },
    },
    'step:finish': {
      workflowPath: ['workflow:fixture'],
      nodeId: 'step:finish',
      position: { x: 360, y: 40 },
      size: { width: 180, height: 84 },
      ports: {
        'port:finish:primary': { portId: 'port:finish:primary', side: 'left', offset: 0.35 },
        'port:finish:secondary': { portId: 'port:finish:secondary', side: 'left', offset: 0.7 },
      },
      style: { borderColor: '#475569' },
      rendererData: { componentKey: finishStep.rendererKey },
    },
  },
  edges: {
    [primaryRoute.id]: {
      workflowPath: ['workflow:fixture'],
      edgeId: primaryRoute.id,
      waypoints: [{ x: 240, y: 69 }],
      style: { stroke: '#2563eb' },
    },
    [secondaryRoute.id]: {
      workflowPath: ['workflow:fixture'],
      edgeId: secondaryRoute.id,
      waypoints: [{ x: 240, y: 99 }],
      style: { stroke: '#64748b', dashed: true },
    },
  },
});
const navigationNodes: readonly WorkflowNavigationNode[] = [
  {
    id: 'step:start', workflowPath: ['workflow:fixture'], kind: 'step',
    bounds: { x: 24, y: 40, width: 180, height: 84 },
    accessibleName: 'Start workflow step', visualLabel: 'Start',
  },
  {
    id: 'step:finish', workflowPath: ['workflow:fixture'], kind: 'step',
    bounds: { x: 360, y: 40, width: 180, height: 84 },
    accessibleName: 'Finish workflow step', visualLabel: 'Finish',
  },
];
const routedEdge = (
  route: RoutingReaderRoute<FixtureStep>,
  laneIndex: number,
  y: number,
): RoutedEdge => ({
  id: route.id,
  workflowPath: route.workflowPath,
  source: { workflowPath: route.workflowPath, id: 'step:start' },
  target: { workflowPath: route.workflowPath, id: 'step:finish' },
  sourcePort: {
    side: 'right', offset: laneIndex === 0 ? 0.35 : 0.7,
    point: { x: 204, y }, localPoint: { x: 204, y },
  },
  targetPort: {
    side: 'left', offset: laneIndex === 0 ? 0.35 : 0.7,
    point: { x: 360, y }, localPoint: { x: 360, y },
  },
  laneIndex,
  points: [{ x: 204, y }, { x: 240, y }, { x: 360, y }],
  localPoints: [{ x: 204, y }, { x: 240, y }, { x: 360, y }],
});
const routedPrimary = routedEdge(primaryRoute, 0, 69);
const routedSecondary = routedEdge(secondaryRoute, 1, 99);
const crossing: EdgeCrossingInstruction = {
  workflowPath: ['workflow:fixture'],
  edgeIds: [primaryRoute.id, secondaryRoute.id],
  point: { x: 240, y: 84 },
  localPoint: { x: 240, y: 84 },
  treatment: {
    mode: 'bridge', size: 8, edgeId: primaryRoute.id, segmentIndex: 1,
    axis: 'horizontal', from: { x: 236, y: 69 }, to: { x: 244, y: 69 },
    localFrom: { x: 236, y: 69 }, localTo: { x: 244, y: 69 },
  },
};
const primaryLabel = Object.freeze({
  workflowPath: Object.freeze(['workflow:fixture']),
  edgeId: primaryRoute.id,
  text: 'Primary',
  role: 'primary',
  sourcePath: Object.freeze(['next', 'primary']),
  segmentIndex: 1,
  anchor: Object.freeze({ x: 282, y: 61 }),
  localAnchor: Object.freeze({ x: 282, y: 61 }),
  orientation: 'horizontal' as const,
});
const secondaryLabel = Object.freeze({
  workflowPath: Object.freeze(['workflow:fixture']),
  edgeId: secondaryRoute.id,
  text: 'Secondary',
  role: 'secondary',
  sourcePath: Object.freeze(['next', 'secondary']),
  segmentIndex: 1,
  anchor: Object.freeze({ x: 282, y: 107 }),
  localAnchor: Object.freeze({ x: 282, y: 107 }),
  orientation: 'horizontal' as const,
});
const diagnostic: DesignerDiagnostic = {
  schemaVersion: 1,
  id: 'diagnostic:fixture',
  code: 'DESIGNER_NODE_RULE_MULTI_MATCH',
  severity: 'warning',
  phase: 'workflow',
  workflowPath: ['workflow:fixture'],
  routeId: secondaryRoute.id,
  safeMessage: 'Secondary route is shown for renderer conformance.',
  safeDetails: {},
};
const missingTargetMarker = Object.freeze({
  id: 'missing-target:fixture',
  kind: 'missing-target' as const,
  workflowPath: Object.freeze(['workflow:fixture']),
  routeId: 'route:missing',
  sourceNodeId: 'step:start',
  sourcePortId: 'port:start:primary',
  targetIdentity: 'step:absent',
  sourcePoint: Object.freeze({ x: 204, y: 69 }),
  point: Object.freeze({ x: 252, y: 69 }),
  accessibleName: 'Missing target step:absent',
  diagnosticId: diagnostic.id,
});
const selection: WorkflowNavigationSelection = {
  nodes: [{ kind: 'node', workflowPath: ['workflow:fixture'], id: 'step:start' }],
  routes: [],
  focus: { kind: 'node', workflowPath: ['workflow:fixture'], id: 'step:start' },
};
const resizableNodeShape = Object.freeze({
  id: 'default',
  kind: 'rectangle' as const,
  geometry: Object.freeze({
    kind: 'polygon' as const,
    points: Object.freeze([
      Object.freeze({ x: 0, y: 0 }),
      Object.freeze({ x: 180, y: 0 }),
      Object.freeze({ x: 180, y: 84 }),
      Object.freeze({ x: 0, y: 84 }),
    ]),
  }),
  contentSafeArea: Object.freeze({ x: 0, y: 0, width: 180, height: 84 }),
  size: Object.freeze({ width: 180, height: 84 }),
  resize: Object.freeze({ minWidth: 120, minHeight: 72, maxWidth: 240, maxHeight: 160 }),
});
const fixedNodeShape = Object.freeze({
  id: resizableNodeShape.id,
  kind: resizableNodeShape.kind,
  geometry: resizableNodeShape.geometry,
  contentSafeArea: resizableNodeShape.contentSafeArea,
  size: resizableNodeShape.size,
});
const startNodeClassification = Object.freeze({
  shapeId: 'default',
  contentKey: 'fixture-card',
  styleKey: 'fixture-style',
  connectivityKey: 'fixture-connectivity',
  semanticRole: 'start',
});
const finishNodeClassification = Object.freeze({
  shapeId: 'default',
  contentKey: 'fixture-card',
  styleKey: 'fixture-style',
  connectivityKey: 'fixture-connectivity',
  semanticRole: 'finish',
});
const unresolvedContent = Object.freeze({
  schemaVersion: 1 as const,
  trace: Object.freeze({
    precedence: Object.freeze(['inline', 'custom', 'shape', 'global'] as const),
    candidates: Object.freeze([
      Object.freeze({ source: 'inline' as const, key: null, outcome: 'absent' as const }),
      Object.freeze({ source: 'custom' as const, key: null, outcome: 'absent' as const }),
      Object.freeze({ source: 'shape' as const, key: null, outcome: 'absent' as const }),
      Object.freeze({ source: 'global' as const, key: null, outcome: 'absent' as const }),
    ] as const),
    selectedSource: null,
    selectedKey: null,
  }),
  delivery: null,
});


const primaryConnectionAppearance = Object.freeze({
  color: '#1d4ed8',
  edge: Object.freeze({ path: 'smooth-step' as const, stroke: 'dash-dot' as const }),
  marker: Object.freeze({ form: 'open-chevron' as const, placement: 'both' as const }),
  sourceHandle: Object.freeze({ form: 'pill' as const }),
  targetHandle: Object.freeze({ form: 'triangle' as const }),
});
const secondaryConnectionAppearance = Object.freeze({
  color: '#94a3b8',
  edge: Object.freeze({ path: 'orthogonal' as const, stroke: 'solid' as const }),
  marker: Object.freeze({ form: 'closed-triangle' as const, placement: 'end' as const }),
  sourceHandle: Object.freeze({ form: 'circle' as const }),
  targetHandle: Object.freeze({ form: 'circle' as const }),
});
const connectionTrace = Object.freeze({
  precedence: Object.freeze([
    'priority:desc',
    'endpointSpecificity:desc',
    'declarationIndex:asc',
    'ruleId:asc',
  ] as const),
  matches: Object.freeze([]),
  winner: null,
});
const classificationTrace = Object.freeze({
  precedence: DESIGNER_NODE_RULE_PRECEDENCE,
  matches: Object.freeze([]),
  winner: null,
  fallback: Object.freeze({
    shapeId: 'default' as const,
    reason: 'no-match' as const,
  }),
});

const scene = Object.freeze({
  theme: resolveBuiltInDesignerTheme('light'),
  workflowPath: Object.freeze(['workflow:fixture']),
  nodes: Object.freeze([
    Object.freeze({
      ...navigationNodes[0], sourceStep: startStep,
      classification: startNodeClassification,
      classificationTrace,
      designState: initialDesign.nodes['step:start'], content: unresolvedContent,
      shape: resizableNodeShape,
      ports: Object.freeze([
        Object.freeze({ id: 'port:start:primary', nodeId: 'step:start', side: 'right', offset: 0.35, point: routedPrimary.sourcePort.point, accessibleName: 'Start primary output', connectionAppearance: primaryConnectionAppearance }),
        Object.freeze({ id: 'port:start:secondary', nodeId: 'step:start', side: 'right', offset: 0.7, point: routedSecondary.sourcePort.point, accessibleName: 'Start secondary output', connectionAppearance: secondaryConnectionAppearance }),
      ]),
      style: initialDesign.nodes['step:start']?.style,
    }),
    Object.freeze({
      ...navigationNodes[1], sourceStep: finishStep,
      classification: finishNodeClassification,
      classificationTrace,
      designState: initialDesign.nodes['step:finish'], content: unresolvedContent,
      shape: fixedNodeShape,
      ports: Object.freeze([
        Object.freeze({ id: 'port:finish:primary', nodeId: 'step:finish', side: 'left', offset: 0.35, point: routedPrimary.targetPort.point, accessibleName: 'Finish primary input', connectionAppearance: primaryConnectionAppearance }),
        Object.freeze({ id: 'port:finish:secondary', nodeId: 'step:finish', side: 'left', offset: 0.7, point: routedSecondary.targetPort.point, accessibleName: 'Finish secondary input', connectionAppearance: secondaryConnectionAppearance }),
      ]),
      style: initialDesign.nodes['step:finish']?.style,
    }),
  ]),
  routes: Object.freeze([
    Object.freeze({
      ...routedPrimary, sourceRoute: primaryRoute,
      sourcePortId: 'port:start:primary', targetPortId: 'port:finish:primary',
      accessibleName: 'Primary route from Start to Finish', visualLabel: 'Primary',
      style: initialDesign.edges[primaryRoute.id]?.style, crossings: Object.freeze([crossing]),
      connectionAppearance: primaryConnectionAppearance, connectionTrace,
      label: primaryLabel,
    }),
    Object.freeze({
      ...routedSecondary, sourceRoute: secondaryRoute,
      sourcePortId: 'port:start:secondary', targetPortId: 'port:finish:secondary',
      accessibleName: 'Secondary route from Start to Finish', visualLabel: 'Secondary',
      style: initialDesign.edges[secondaryRoute.id]?.style, crossings: Object.freeze([crossing]),
      connectionAppearance: secondaryConnectionAppearance, connectionTrace,
      label: secondaryLabel,
    }),
  ]),
  diagnosticMarkers: Object.freeze([missingTargetMarker]),
  selection,
  diagnostics: Object.freeze([diagnostic]),
  preferences: Object.freeze({ reducedMotion: true, highContrast: true, pointer: 'fine' as const }),
});

const capabilities = (editable = true): WorkflowPresentationCapabilities => Object.freeze({
  moveNode: editable,
  resizeNode: editable,
  editWaypoints: editable,
  editNodeStyle: editable,
  editEdgeStyle: editable,
  collapseWorkflow: editable,
});
const layoutRequestFor = (): InitialLayoutRequest => ({
  scene: {
    workflowPath: ['workflow:fixture'],
    workflows: [{ workflowPath: ['workflow:fixture'], entryStepIdentity: 'step:start' }],
    groups: [],
    nodes: navigationNodes.map(node => ({
      id: node.id,
      workflowPath: node.workflowPath,
      size: { width: node.bounds.width, height: node.bounds.height },
    })),
    routes: [primaryRoute, secondaryRoute].map(route => ({
      id: route.id,
      workflowPath: route.workflowPath,
      source: { workflowPath: route.workflowPath, id: 'step:start' },
      target: { workflowPath: route.workflowPath, id: 'step:finish' },
    })),
  },
  options: {
    direction: 'right', horizontalGap: 80, verticalGap: 40,
    workflowPadding: 24, groupPadding: 16, maxOperations: 100_000,
  },
});
const navigationRequestFor = (): WorkflowNavigationRequest => ({
  scene: {
    workflowPath: ['workflow:fixture'],
    nodes: navigationNodes,
    routes: scene.routes.map(route => ({
      id: route.id, workflowPath: route.workflowPath, source: route.source, target: route.target,
      points: route.points, accessibleName: route.accessibleName, visualLabel: route.visualLabel,
    })),
  },
  viewport: { x: 0, y: 0, width: 1_200, height: 800, scale: 1, overscan: 40 },
  selection,
  diagnostics: [],
  preferences: scene.preferences,
  semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
  options: { maxOperations: 100_000, maxOverscan: 128 },
});
const defaultTopologyNodes = navigationNodes.map(
  ({ workflowPath, id: nodeId }) => ({ workflowPath, nodeId }),
);
const createFacade = (
  handlers: WorkflowInteractionHandlers = defineWorkflowInteractionHandlers({}),
  editable = true,
  designState: WorkflowDesign = initialDesign,
  topologyNodes: readonly Readonly<{
    readonly workflowPath: readonly string[];
    readonly nodeId: string;
  }>[] = defaultTopologyNodes,
): WorkflowDesignerFacade => createWorkflowDesignerFacade({
  initialDesign: designState,
  topology: {
    nodes: topologyNodes,
    edges: Object.values(initialDesign.edges).map(({ workflowPath, edgeId }) => ({ workflowPath, edgeId })),
    workflows: [],
  },
  layoutRequest: layoutRequestFor,
  navigationRequest: navigationRequestFor,
  handlers,
  capabilities: capabilities(editable),
});
const loadApi = async (suffix = ''): Promise<PublicApi> => {
  expect(existsSync(publicEntry), 'Story 6.4 keeps one public vanilla entrypoint').toBe(true);
  // Dynamic by design: RED ATDD must collect before the new public export exists and also probes fresh module evaluation.
  const value = await import(/* @vite-ignore */ `${pathToFileURL(publicEntry).href}${suffix}`) as unknown as Row;
  expect(value.createVanillaWorkflowRenderer).toBeTypeOf('function');
  expect(value.projectWorkflowSceneToVanilla).toBeTypeOf('function');
  return value as unknown as PublicApi;
};
const rendererOptions = (
  container: Element,
  designer: WorkflowDesignerFacade,
  handlers: WorkflowInteractionHandlers,
  extra: Partial<RendererOptions> = {},
): RendererOptions => ({
  container,
  scene,
  workflow,
  designer,
  handlers,
  renderers: {},
  ...extra,
});
const required = <T extends Element>(container: ParentNode, selector: string): T => {
  const found = container.querySelector<T>(selector);
  expect(found, `Expected ${selector}`).not.toBeNull();
  return found as T;
};
const eventDetail = (event: Event): unknown => (event as CustomEvent<unknown>).detail;
const flowSnapshot = (projection: FlowProjection): Row => ({
  nodes: projection.nodes.map(node => {
    const data = node.data as Row;
    return {
      id: node.id,
      label: node.ariaLabel,
      selected: node.selected,
      focused: data.focused,
      ports: ((data.ports ?? []) as readonly Row[]).map(port => port.id),
    };
  }),
  routes: projection.edges.map(edge => {
    const data = edge.data as Row;
    return {
      id: edge.id,
      label: edge.ariaLabel,
      selected: edge.selected,
      focused: data.focused,
      sourcePortId: edge.sourceHandle,
      targetPortId: edge.targetHandle,
    };
  }),
});
const domSnapshot = (container: ParentNode): Row => ({
  nodes: Array.from(container.querySelectorAll<HTMLElement>('[data-hexasync-node-id]')).map(node => ({
    id: node.dataset.hexasyncNodeId,
    label: node.getAttribute('aria-label'),
    selected: node.getAttribute('aria-selected') === 'true',
    focused: node.dataset.focused === 'true',
    ports: Array.from(node.querySelectorAll('[data-hexasync-port-id]')).map(port =>
      port.getAttribute('data-hexasync-port-id')),
  })),
  routes: Array.from(container.querySelectorAll<SVGElement>('[data-hexasync-route-id]')).map(route => ({
    id: route.dataset.hexasyncRouteId,
    label: route.getAttribute('aria-label'),
    selected: route.getAttribute('aria-selected') === 'true',
    focused: route.dataset.focused === 'true',
    sourcePortId: route.dataset.sourcePortId,
    targetPortId: route.dataset.targetPortId,
  })),
});

describe('Story 6.4 — public vanilla and VS Code-webview renderer contract', () => {
  it('keeps obsolete renderer and host-bridge APIs out of the public namespace (AC1)', async () => {
    const api = await loadApi();
  
    expect(api).not.toHaveProperty('createVanillaRenderer');
    expect(api).not.toHaveProperty('createVsCodeHostBridge');
  });

  it('imports without DOM globals and creates only against the supplied Document and container (AC1, AC6)', async () => {
    const suppliedDocument = document.implementation.createHTMLDocument('isolated webview');
    const container = suppliedDocument.createElement('main');
    suppliedDocument.body.append(container);
    const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    expect(Reflect.deleteProperty(globalThis, 'document')).toBe(true);
    expect(Reflect.deleteProperty(globalThis, 'window')).toBe(true);
  
    try {
      vi.resetModules();
      const api = await loadApi(`?domless=${Date.now()}`);
      const handlers = defineWorkflowInteractionHandlers({});
      const handle = api.createVanillaWorkflowRenderer(rendererOptions(
        container,
        createFacade(handlers),
        handlers,
        { document: suppliedDocument },
      ));
      const root = required(container, '[data-hexasync-workflow-renderer]');
      expect(root.ownerDocument).toBe(suppliedDocument);
      expect(suppliedDocument.body.contains(root)).toBe(true);
      handle.dispose();
    } finally {
      if (documentDescriptor !== undefined) Object.defineProperty(globalThis, 'document', documentDescriptor);
      if (windowDescriptor !== undefined) Object.defineProperty(globalThis, 'window', windowDescriptor);
    }
  });

  it('renders immediately and returns one frozen controlled update/getDesigner/dispose handle (AC2)', async () => {
    const api = await loadApi();
    const container = document.createElement('main');
    const originalNodeClick = vi.fn();
    const originalCallback = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeClick: originalNodeClick });
    const designer = createFacade(handlers);
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      designer,
      handlers,
      { callbacks: { nodeClick: originalCallback } },
    ));
  
    expect(Object.isFrozen(handle)).toBe(true);
    expect(Object.keys(handle).sort()).toEqual(['dispose', 'getDesigner', 'update']);
    expect(handle.getDesigner()).toBe(designer);
    expect(required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]').style.left).toBe('24px');
  
    const movedScene = {
      ...scene,
      nodes: scene.nodes.map(node => node.id === 'step:start'
        ? { ...node, designState: { ...node.designState, position: { x: 144, y: 180 } } }
        : node),
    } as typeof scene;
    handle.update({
      scene: movedScene, workflow, designer, handlers, renderers: {},
      callbacks: { nodeClick: originalCallback },
    });
    expect(required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]').style.left).toBe('144px');
    expect(handle.getDesigner()).toBe(designer);
    const unstyledLightScene = {
      ...scene,
      nodes: scene.nodes.map(node => ({ ...node, style: undefined })),
      routes: scene.routes.map(route => ({ ...route, style: undefined })),
    } as unknown as typeof scene;
    const darkScene = {
      ...unstyledLightScene,
      theme: resolveBuiltInDesignerTheme('dark'),
    } as unknown as typeof scene;
    handle.update({
      scene: darkScene, workflow, designer, handlers, renderers: {},
      callbacks: { nodeClick: originalCallback },
    });
    expect(required<HTMLElement>(
      container,
      '[data-hexasync-workflow-renderer]',
    ).dataset.hexasyncThemeId).toBe('dark');
    expect(required<HTMLElement>(
      container,
      '[data-hexasync-workflow-renderer]',
    ).style.backgroundColor).toBe('rgb(11, 16, 32)');
    expect(required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    ).getAttribute('stroke')).toBe('#1d4ed8');
    expect(required<SVGRectElement>(
      container,
      `[data-hexasync-route-label-background="${primaryRoute.id}"]`,
    ).getAttribute('fill')).toBe('#1b2333');
    handle.update({
      scene: unstyledLightScene, workflow, designer, handlers, renderers: {},
      callbacks: { nodeClick: originalCallback },
    });
    expect(required<HTMLElement>(
      container,
      '[data-hexasync-workflow-renderer]',
    ).dataset.hexasyncThemeId).toBe('light');
    expect(required<HTMLElement>(
      container,
      '[data-hexasync-workflow-renderer]',
    ).style.backgroundColor).toBe('rgb(247, 248, 251)');
    expect(required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    ).getAttribute('stroke')).toBe('#1d4ed8');
    expect(required<SVGRectElement>(
      container,
      `[data-hexasync-route-label-background="${primaryRoute.id}"]`,
    ).getAttribute('fill')).toBe('#ffffff');

    const replacementNodeClick = vi.fn();
    const replacementCallback = vi.fn();
    const replacementHandlers = defineWorkflowInteractionHandlers({ nodeClick: replacementNodeClick });
    const replacementDesigner = createFacade(replacementHandlers);
    handle.update({
      scene,
      workflow,
      designer: replacementDesigner,
      handlers: replacementHandlers,
      renderers: {},
      callbacks: { nodeClick: replacementCallback },
    });
    required(container, '[data-hexasync-node-id="step:start"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => expect(replacementNodeClick).toHaveBeenCalledTimes(1));
    expect(replacementCallback).toHaveBeenCalledTimes(1);
    expect(originalNodeClick).not.toHaveBeenCalled();
    expect(originalCallback).not.toHaveBeenCalled();
    expect(handle.getDesigner()).toBe(replacementDesigner);
  
    handle.dispose();
    expect(container.querySelector('[data-hexasync-workflow-renderer]')).toBeNull();
    expect(() => handle.dispose()).not.toThrow();
  });

  it('projects deterministic accessible DOM/SVG node identities, geometry, labels, selection, focus, and styles (AC3)', async () => {
    const api = await loadApi();
    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(container, createFacade(handlers), handlers));
    const root = required<HTMLElement>(container, '[data-hexasync-workflow-renderer]');
    const start = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    const finish = required<HTMLElement>(container, '[data-hexasync-node-id="step:finish"]');
  
    expect(root.getAttribute('role')).toBe('application');
    expect(root.getAttribute('aria-label')).toMatch(/renderer fixture/i);
    expect(start).toEqual(expect.objectContaining({ ownerDocument: document }));
    expect(start.getAttribute('role')).toBe('group');
    expect(start.getAttribute('aria-label')).toBe('Start workflow step');
    expect(start.getAttribute('aria-selected')).toBe('true');
    expect(start.dataset.focused).toBe('true');
    expect(start.tabIndex).toBe(0);
    expect(start.style.left).toBe('24px');
    expect(start.style.top).toBe('40px');
    expect(start.style.width).toBe('180px');
    expect(start.style.height).toBe('84px');
    expect(start.getAttribute('style')).toMatch(/border-color.*(?:#2563eb|rgb\(37, 99, 235\))/);
    expect(finish.getAttribute('aria-selected')).toBe('false');
    expect(finish.dataset.focused).toBe('false');
    expect(container.querySelectorAll('[data-hexasync-node-id]')).toHaveLength(2);
  
    const firstMarkup = root.outerHTML;
    handle.update({ scene, workflow, designer: handle.getDesigner(), handlers, renderers: {} });
    expect(required<HTMLElement>(container, '[data-hexasync-workflow-renderer]').outerHTML).toBe(firstMarkup);
  
    const collidingScene = {
      ...scene,
      nodes: [scene.nodes[0], { ...scene.nodes[1], id: 'step:start', workflowPath: ['workflow:nested'] }],
      routes: [],
      selection: { nodes: [], routes: [] },
    } as unknown as typeof scene;
    handle.update({ scene: collidingScene, workflow, designer: handle.getDesigner(), handlers, renderers: {} });
    const duplicates = container.querySelectorAll<HTMLElement>('[data-hexasync-node-id="step:start"]');
    expect(duplicates).toHaveLength(2);
    expect(duplicates[0]?.id).not.toBe('');
    expect(duplicates[1]?.id).not.toBe('');
    expect(duplicates[0]?.id).not.toBe(duplicates[1]?.id);
    handle.dispose();
  });

  it('adopts one non-default compiled connection appearance in vanilla SVG and handles', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToVanilla(scene);
    const route = projection.routes[0];
    expect(route).toEqual(expect.objectContaining({
      pathForm: 'smooth-step',
      strokeForm: 'dash-dot',
      markerForm: 'open-chevron',
      markerPlacement: 'both',
      markerStyle: { fill: '#1d4ed8', stroke: '#1d4ed8' },
      style: expect.objectContaining({
        stroke: '#1d4ed8',
        strokeDasharray: '8 4 2 4',
      }),
    }));
    expect(projection.diagnosticMarkers).toEqual([missingTargetMarker]);
    expect(projection.nodes[0]?.ports[0]).toEqual(expect.objectContaining({
      form: 'pill',
      style: expect.objectContaining({
        backgroundColor: '#1d4ed8',
        borderRadius: '999px',
        width: 16,
        height: 8,
      }),
    }));
    expect(projection.nodes[1]?.ports[0]).toEqual(expect.objectContaining({
      form: 'triangle',
      style: expect.objectContaining({
        backgroundColor: '#1d4ed8',
        clipPath: 'polygon(0 0,100% 50%,0 100%)',
      }),
    }));

    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const handle = api.createVanillaWorkflowRenderer(
      rendererOptions(container, createFacade(handlers), handlers),
    );
    const edge = required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    );
    const sourceHandle = required<HTMLElement>(
      container,
      '[data-hexasync-port-id="port:start:primary"]',
    );
    const targetHandle = required<HTMLElement>(
      container,
      '[data-hexasync-port-id="port:finish:primary"]',
    );
    expect(edge.dataset.connectionPath).toBe('smooth-step');
    expect(edge.dataset.connectionStroke).toBe('dash-dot');
    expect(edge.getAttribute('stroke')).toBe('#1d4ed8');
    expect(edge.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    expect(edge.getAttribute('marker-start')).toMatch(/^url\(#hexasync-route-marker-/);
    expect(edge.getAttribute('marker-end')).toMatch(/^url\(#hexasync-route-marker-/);
    expect(container.querySelectorAll('[data-marker-form="open-chevron"]')).toHaveLength(2);
    expect(sourceHandle.dataset.handleForm).toBe('pill');
    expect(sourceHandle.style.backgroundColor).toBe('rgb(29, 78, 216)');
    expect(targetHandle.dataset.handleForm).toBe('triangle');
    expect(targetHandle.style.clipPath).toBe('polygon(0 0,100% 50%,0 100%)');
    const secondaryEdge = required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${secondaryRoute.id}"]`,
    );
    expect(secondaryEdge.getAttribute('marker-start')).toBeNull();
    expect(secondaryEdge.getAttribute('marker-end')).toMatch(/^url\(#hexasync-route-marker-/);
    const diagnosticMarker = required<SVGGElement>(
      container,
      '[data-hexasync-diagnostic-marker="missing-target"]',
    );
    expect(diagnosticMarker.getAttribute('role')).toBe('img');
    expect(diagnosticMarker.getAttribute('aria-label')).toBe('Missing target step:absent');
    expect(diagnosticMarker.dataset.sourcePortId).toBe('port:start:primary');
    expect(diagnosticMarker.dataset.diagnosticId).toBe(diagnostic.id);
    expect(diagnosticMarker.querySelector('line')?.getAttribute('x1')).toBe('204');
    expect(diagnosticMarker.querySelector('line')?.getAttribute('x2')).toBe('252');
    handle.dispose();
  });

  it('forwards authoritative shape data and gates constrained resize affordances', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({ nodeResize: vi.fn() });
    const designer = createFacade(handlers);
    const firstNode = scene.nodes[0]!;
    const secondNode = scene.nodes[1]!;
    const equalAxisShape = Object.freeze({
      ...resizableNodeShape,
      kind: 'circle' as const,
      size: Object.freeze({ width: 160, height: 160 }),
      resize: Object.freeze({
        minWidth: 80,
        minHeight: 80,
        maxWidth: 160,
        maxHeight: 160,
        constraint: 'equal-axis' as const,
      }),
    });
    const shapedScene = {
      ...scene,
      nodes: [
        {
          ...firstNode,
          bounds: { ...firstNode.bounds, width: 160, height: 160 },
          designState: { ...firstNode.designState, size: { width: 999, height: 17 } },
          shape: equalAxisShape,
        },
        { ...secondNode, shape: fixedNodeShape },
      ],
    } as unknown as typeof scene;
    const projection = api.projectWorkflowSceneToVanilla(shapedScene);

    expect(projection.nodes[0]?.shape).toBe(equalAxisShape);
    expect(projection.nodes[0]?.bounds).toEqual(expect.objectContaining({ width: 160, height: 160 }));
    expect(projection.nodes[1]?.shape).toBe(fixedNodeShape);

    const container = document.createElement('main');
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      designer,
      handlers,
      { scene: shapedScene },
    ));
    const start = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    const finish = required<HTMLElement>(container, '[data-hexasync-node-id="step:finish"]');
    expect(start.style.width).toBe('160px');
    expect(start.style.height).toBe('160px');
    expect(finish.querySelector('[data-hexasync-resize-handle]')).toBeNull();
    const resize = required<HTMLElement>(start, '[data-hexasync-resize-handle]');
    resize.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 160, clientY: 160 }));
    resize.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 180, clientY: 220 }));
    await vi.waitFor(() => {
      expect(designer.getCurrentDesign().nodes['step:start']?.size).toEqual({
        width: 160,
        height: 160,
      });
    });
    handle.dispose();
  });

  it('creates the first node-design record when a valid resize reaches sparse design state', async () => {
    const api = await loadApi();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeResize, designChange });
    const sparseDesign = defineWorkflowDesign({
      ...initialDesign,
      nodes: {},
    });
    const designer = createFacade(handlers, true, sparseDesign);
    const sparseScene = {
      ...scene,
      nodes: scene.nodes.map((node, index) => index === 0
        ? { ...node, designState: undefined }
        : node),
    } as unknown as typeof scene;
    const container = document.createElement('main');
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      designer,
      handlers,
      { scene: sparseScene },
    ));
    const resize = required<HTMLElement>(
      container,
      '[data-hexasync-node-id="step:start"] [data-hexasync-resize-handle]',
    );

    resize.dispatchEvent(new MouseEvent('pointerdown', {
      bubbles: true,
      clientX: 180,
      clientY: 84,
    }));
    resize.dispatchEvent(new MouseEvent('pointerup', {
      bubbles: true,
      clientX: 200,
      clientY: 100,
    }));

    await vi.waitFor(() => expect(nodeResize).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']).toEqual({
      workflowPath: ['workflow:fixture'],
      nodeId: 'step:start',
      size: { width: 200, height: 100 },
    });
    expect(designChange).toHaveBeenCalledTimes(1);
    expect(nodeResize.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      designState: designer.getCurrentDesign(),
      sourceStep: startStep,
    }));
    handle.dispose();
  });

  it('refuses a sparse resize when its local design key belongs to another workflow', async () => {
    const api = await loadApi();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeResize, designChange });
    const collisionDesign = defineWorkflowDesign({
      ...initialDesign,
      nodes: {
        'step:start': {
          workflowPath: ['workflow:other'],
          nodeId: 'step:start',
          size: { width: 90, height: 90 },
        },
      },
    });
    const designer = createFacade(handlers, true, collisionDesign, [
      { workflowPath: ['workflow:other'], nodeId: 'step:start' },
    ]);
    const collisionScene = {
      ...scene,
      nodes: scene.nodes.map((node, index) => index === 0
        ? { ...node, designState: undefined }
        : node),
    } as unknown as typeof scene;
    const container = document.createElement('main');
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      designer,
      handlers,
      { scene: collisionScene },
    ));
    const resize = required<HTMLElement>(
      container,
      '[data-hexasync-node-id="step:start"] [data-hexasync-resize-handle]',
    );
    const beforeResize = designer.getCurrentDesign();

    resize.dispatchEvent(new MouseEvent('pointerdown', {
      bubbles: true,
      clientX: 180,
      clientY: 84,
    }));
    resize.dispatchEvent(new MouseEvent('pointerup', {
      bubbles: true,
      clientX: 200,
      clientY: 100,
    }));

    expect(designer.getCurrentDesign()).toBe(beforeResize);
    expect(designer.getCurrentDesign().nodes['step:start']).toEqual({
      workflowPath: ['workflow:other'],
      nodeId: 'step:start',
      size: { width: 90, height: 90 },
    });
    expect(nodeResize).not.toHaveBeenCalled();
    expect(designChange).not.toHaveBeenCalled();
    handle.dispose();
  });

  it('carries the exact scene theme and applies distinct light/dark canvas, node, route, and label styles', async () => {
    const api = await loadApi();
    const unstyledScene = {
      ...scene,
      nodes: scene.nodes.map(node => ({ ...node, style: undefined })),
      routes: scene.routes.map(route => ({ ...route, style: undefined })),
    } as unknown as typeof scene;
    const darkTheme = resolveBuiltInDesignerTheme('dark');
    const darkScene = { ...unstyledScene, theme: darkTheme } as unknown as typeof scene;
    const lightProjection = api.projectWorkflowSceneToVanilla(unstyledScene);
    const darkProjection = api.projectWorkflowSceneToVanilla(darkScene);
    expect(lightProjection.theme).toBe(scene.theme);
    expect(darkProjection.theme).toBe(darkTheme);
    expect(darkProjection.canvasStyle).not.toEqual(lightProjection.canvasStyle);
    expect(darkProjection.nodes[0]?.style).toEqual(expect.objectContaining({
      backgroundColor: '#1b2333',
      color: '#e5e7eb',
    }));
    expect(darkProjection.routes[0]?.style).toEqual(expect.objectContaining({ strokeWidth: 2 }));
    expect(darkProjection.routes[0]?.style.stroke).toBe(lightProjection.routes[0]?.style.stroke);

    const lightContainer = document.createElement('main');
    const lightHandlers = defineWorkflowInteractionHandlers({});
    const lightHandle = api.createVanillaWorkflowRenderer(rendererOptions(
      lightContainer,
      createFacade(lightHandlers),
      lightHandlers,
      { scene: unstyledScene },
    ));
    const darkContainer = document.createElement('main');
    const darkHandlers = defineWorkflowInteractionHandlers({});
    const darkHandle = api.createVanillaWorkflowRenderer(rendererOptions(
      darkContainer,
      createFacade(darkHandlers),
      darkHandlers,
      { scene: darkScene },
    ));

    const lightRoot = required<HTMLElement>(lightContainer, '[data-hexasync-workflow-renderer]');
    const darkRoot = required<HTMLElement>(darkContainer, '[data-hexasync-workflow-renderer]');
    const darkNode = required<HTMLElement>(darkContainer, '[data-hexasync-node-id="step:start"]');
    const darkRoute = required<SVGPathElement>(
      darkContainer,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    );
    const darkLabel = required<SVGTextElement>(
      darkContainer,
      `[data-hexasync-route-label="${primaryRoute.id}"]`,
    );
    const darkLabelBackground = required<SVGRectElement>(
      darkContainer,
      `[data-hexasync-route-label-background="${primaryRoute.id}"]`,
    );
    const darkMarkerDefinition = required<SVGMarkerElement>(
      darkContainer,
      '[data-hexasync-route-marker]',
    );
    const darkMarker = required<SVGPathElement>(
      darkContainer,
      '[data-hexasync-route-marker] path',
    );
    const darkPort = required<HTMLElement>(
      darkContainer,
      '[data-hexasync-node-id="step:start"] [data-hexasync-port-id="port:start:primary"]',
    );
    const darkResize = required<HTMLElement>(
      darkContainer,
      '[data-hexasync-node-id="step:start"] [data-hexasync-resize-handle]',
    );
    const darkCrossing = required<SVGPathElement>(
      darkContainer,
      '[data-hexasync-crossing="bridge"]',
    );

    expect(lightRoot.dataset.hexasyncThemeId).toBe('light');
    expect(darkRoot.dataset.hexasyncThemeId).toBe('dark');
    expect(darkProjection.canvasStyle).toEqual(expect.objectContaining({
      backgroundColor: '#0b1020',
      color: '#e5e7eb',
    }));
    expect(darkProjection.nodes[0]?.ports[0]?.style).toEqual({
      backgroundColor: '#1d4ed8',
      borderColor: '#1d4ed8',
      borderStyle: 'solid',
      borderWidth: 1,
      borderRadius: '999px',
      width: 16,
      height: 8,
    });
    expect(darkProjection.nodes[0]?.resizeHandleStyle).toEqual({
      backgroundColor: '#25304a',
      borderColor: '#94a3b8',
      borderStyle: 'solid',
      borderWidth: 1,
    });
    expect(darkProjection.routes[0]?.labelStyle).toEqual(expect.objectContaining({
      fill: '#cbd5e1',
    }));
    expect(darkProjection.routes[0]?.labelBackgroundColor).toBe('#1b2333');
    expect(darkProjection.routes[0]?.markerStyle).toEqual({ fill: '#1d4ed8', stroke: '#1d4ed8' });
    expect(darkRoot.style.backgroundColor).toBe('rgb(11, 16, 32)');
    expect(darkNode.style.backgroundColor).toBe('rgb(27, 35, 51)');
    expect(darkNode.style.borderColor).toBe('rgb(51, 65, 85)');
    expect(darkNode.style.borderStyle).toBe('solid');
    expect(darkNode.style.borderWidth).toBe('1px');
    expect(darkNode.style.borderRadius).toBe('12px');
    expect(darkRoute.getAttribute('stroke')).toBe('#1d4ed8');
    expect(darkRoute.getAttribute('stroke-width')).toBe('2');
    expect(darkRoute.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    expect(darkLabel.getAttribute('fill')).toBe('#cbd5e1');
    expect(darkLabel.getAttribute('stroke')).toBeNull();
    expect(darkLabel.getAttribute('text-anchor')).toBe('middle');
    expect(darkLabel.getAttribute('dominant-baseline')).toBe('middle');
    expect(darkLabel.getAttribute('y')).toBe('61');
    expect(darkLabel.style.fontFamily).toBe('Inter, ui-sans-serif, system-ui, sans-serif');
    expect(darkLabel.style.fontSize).toBe('14px');
    expect(darkLabel.style.fontWeight).toBe('400');
    expect(darkLabel.style.lineHeight).toBe('1.5');
    expect(darkLabelBackground.getAttribute('fill')).toBe('#1b2333');
    expect(darkLabelBackground.getAttribute('rx')).toBe('4');
    expect(darkLabelBackground.getAttribute('ry')).toBe('4');
    expect(Number(darkLabelBackground.getAttribute('width'))).toBeCloseTo(70.8);
    expect(Number(darkLabelBackground.getAttribute('height'))).toBe(29);
    expect(Number(darkLabelBackground.getAttribute('x'))).toBeCloseTo(246.6);
    expect(Number(darkLabelBackground.getAttribute('y'))).toBe(46.5);
    expect(darkMarker.getAttribute('fill')).toBe('none');
    expect(darkMarker.getAttribute('stroke')).toBe('#1d4ed8');
    expect(darkMarkerDefinition.getAttribute('viewBox')).toBe('-10 -6 10 12');
    expect(darkMarkerDefinition.getAttribute('refX')).toBe('0');
    expect(darkMarkerDefinition.getAttribute('refY')).toBe('0');
    expect(darkMarkerDefinition.getAttribute('markerWidth')).toBe('10');
    expect(darkMarkerDefinition.getAttribute('markerHeight')).toBe('12');
    expect(darkMarkerDefinition.getAttribute('orient')).toBe('auto-start-reverse');
    expect(darkMarker.getAttribute('d')).toBe('M -10 -5 L 0 0 L -10 5');
    expect(darkPort.style.backgroundColor).toBe('rgb(29, 78, 216)');
    expect(darkPort.style.borderColor).toBe('rgb(29, 78, 216)');
    expect(darkPort.style.left).toBe('180px');
    expect(darkPort.style.top).toBe('29px');
    expect(darkPort.style.width).toBe('16px');
    expect(darkPort.style.height).toBe('8px');
    expect(darkPort.style.borderRadius).toBe('999px');
    expect(darkPort.style.boxSizing).toBe('border-box');
    expect(darkPort.style.transform).toBe('translate(-50%, -50%)');
    expect(darkResize.style.backgroundColor).toBe('rgb(37, 48, 74)');
    expect(darkResize.style.borderColor).toBe('rgb(148, 163, 184)');
    expect(darkResize.style.position).toBe('absolute');
    expect(darkResize.style.right).toBe('-6px');
    expect(darkResize.style.bottom).toBe('-6px');
    expect(darkResize.style.width).toBe('12px');

    expect(darkResize.style.height).toBe('12px');
    expect(darkResize.style.padding).toBe('0px');
    expect(darkResize.style.borderRadius).toBe('2px');
    expect(darkResize.style.boxSizing).toBe('border-box');
    expect(darkCrossing.getAttribute('stroke')).toBe('#1d4ed8');
    expect(darkCrossing.getAttribute('stroke-width')).toBe('2');
    expect(darkCrossing.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    expect(darkLabel.textContent).toBe('Primary');

    lightHandle.dispose();
    darkHandle.dispose();
  });
  it('anchors labels at half routed length and sizes backgrounds from live SVG metrics with code-point fallback', async () => {
    const api = await loadApi();
    const svgPrototype = SVGElement.prototype;
    const originalGetBBox = Object.getOwnPropertyDescriptor(svgPrototype, 'getBBox');
    const originalGetComputedTextLength = Object.getOwnPropertyDescriptor(
      svgPrototype,
      'getComputedTextLength',
    );
    const measuredLabels: string[] = [];
    const fallbackLabels: string[] = [];
    Object.defineProperty(svgPrototype, 'getBBox', {
      configurable: true,
      value(this: SVGElement) {
        expect(this.parentNode).not.toBeNull();
        expect(this.style.fontSize).toBe('14px');
        expect(this.getAttribute('fill')).toBe('#334155');
        const text = this.textContent ?? '';
        if (text === 'Bent😀') {
          measuredLabels.push(text);
          return { x: 64, y: 88, width: 72, height: 18 };
        }
        throw new TypeError('No SVG box metrics for this label.');
      },
    });
    Object.defineProperty(svgPrototype, 'getComputedTextLength', {
      configurable: true,
      value(this: SVGElement) {
        const text = this.textContent ?? '';
        fallbackLabels.push(text);
        if (text === 'Length') return 40;
        throw new TypeError('No SVG text-length metrics for this label.');
      },
    });
    const measuredScene = {
      ...scene,
      selection: { nodes: [], routes: [] },
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }],
            localPoints: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }],
            visualLabel: 'Bent😀',
            label: { ...route.label, anchor: { x: 100, y: 100 }, localAnchor: { x: 100, y: 100 } },
          }
        : {
            ...route,
            points: [{ x: 0, y: 0 }, { x: 0, y: 50 }],
            localPoints: [{ x: 0, y: 0 }, { x: 0, y: 50 }],
            visualLabel: 'Length',
            label: { ...route.label, anchor: { x: 0, y: 25 }, localAnchor: { x: 0, y: 25 } },
          }),
    } as unknown as typeof scene;
    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    let dispose: (() => void) | undefined;
    try {
      const handle = api.createVanillaWorkflowRenderer(rendererOptions(
        container,
        designer,
        handlers,
        { scene: measuredScene },
      ));
      dispose = handle.dispose;
      const measuredLabel = required<SVGTextElement>(
        container,
        `[data-hexasync-route-label="${primaryRoute.id}"]`,
      );
      const measuredBackground = required<SVGRectElement>(
        container,
        `[data-hexasync-route-label-background="${primaryRoute.id}"]`,
      );
      const lengthBackground = required<SVGRectElement>(
        container,
        `[data-hexasync-route-label-background="${secondaryRoute.id}"]`,
      );
      expect(measuredLabel.getAttribute('x')).toBe('100');
      expect(measuredLabel.getAttribute('y')).toBe('100');
      expect(measuredBackground.getAttribute('x')).toBe('58');
      expect(measuredBackground.getAttribute('y')).toBe('84');
      expect(measuredBackground.getAttribute('width')).toBe('84');
      expect(measuredBackground.getAttribute('height')).toBe('26');
      expect(Number(lengthBackground.getAttribute('x'))).toBe(-26);
      expect(Number(lengthBackground.getAttribute('width'))).toBe(52);
      const fallbackScene = {
        ...measuredScene,
        routes: measuredScene.routes.map(route => route.id === secondaryRoute.id
          ? { ...route, visualLabel: '😀' }
          : route),
      } as unknown as typeof scene;
      handle.update({ scene: fallbackScene, workflow, designer, handlers, renderers: {} });
      const fallbackBackground = required<SVGRectElement>(
        container,
        `[data-hexasync-route-label-background="${secondaryRoute.id}"]`,
      );
      expect(Number(fallbackBackground.getAttribute('width'))).toBe(26);
      expect(Number(fallbackBackground.getAttribute('height'))).toBe(29);
      expect(measuredLabels).toEqual(['Bent😀', 'Bent😀']);
      expect(fallbackLabels).toEqual(['Length', '😀']);
    } finally {
      dispose?.();
      if (originalGetBBox === undefined) Reflect.deleteProperty(svgPrototype, 'getBBox');
      else Object.defineProperty(svgPrototype, 'getBBox', originalGetBBox);
      if (originalGetComputedTextLength === undefined) {
        Reflect.deleteProperty(svgPrototype, 'getComputedTextLength');
      } else {
        Object.defineProperty(
          svgPrototype,
          'getComputedTextLength',
          originalGetComputedTextLength,
        );
      }
    }
  });

  it('applies authored styles before mandatory node and route interaction treatment', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const explicitScene = {
      ...scene,
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            style: { stroke: '#123456', strokeWidth: 7, strokeDasharray: '2 3' },
          }
        : route),
    } as unknown as typeof scene;
    const explicitProjection = api.projectWorkflowSceneToVanilla(explicitScene);
    expect(explicitProjection.routes[0]?.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeWidth: 7,
      strokeDasharray: '8 4 2 4',
    }));
    const explicitContainer = document.createElement('main');
    const explicitHandle = api.createVanillaWorkflowRenderer(rendererOptions(
      explicitContainer,
      designer,
      handlers,
      { scene: explicitScene },
    ));
    const explicitRoute = required<SVGPathElement>(
      explicitContainer,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    );
    const explicitCrossing = required<SVGPathElement>(
      explicitContainer,
      '[data-hexasync-crossing="bridge"]',
    );
    expect(explicitRoute.getAttribute('stroke')).toBe('#1d4ed8');
    expect(explicitRoute.getAttribute('stroke-width')).toBe('7');
    expect(explicitRoute.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    expect(explicitCrossing.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    explicitHandle.dispose();
    const collidingScene = {
      ...scene,
      nodes: scene.nodes.map(node => node.id === 'step:start'
        ? {
            ...node,
            style: {
              ...node.style,
              outlineColor: '#000000',
              outlineStyle: 'none',
              outlineWidth: 99,
              opacity: 0,
            },
          }
        : node),
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            style: {
              ...route.style,
              stroke: '#000000',
              strokeWidth: 99,
              strokeDasharray: '1 1',
              opacity: 0,
            },
          }
        : route),
      selection: {
        nodes: selection.nodes,
        routes: [{ kind: 'route', workflowPath: ['workflow:fixture'], id: primaryRoute.id }],
        focus: { kind: 'route', workflowPath: ['workflow:fixture'], id: primaryRoute.id },
      },
    } as unknown as typeof scene;

    const container = document.createElement('main');
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      designer,
      handlers,
      { scene: collidingScene },
    ));
    const route = required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    );
    const crossingPath = required<SVGPathElement>(container, '[data-hexasync-crossing="bridge"]');
    expect(route.getAttribute('stroke')).toBe('#1d4ed8');
    expect(route.getAttribute('stroke-width')).toBe('4');
    expect(route.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    expect(route.getAttribute('opacity')).toBe('1');
    expect(crossingPath.getAttribute('stroke')).toBe('#1d4ed8');
    expect(crossingPath.getAttribute('stroke-width')).toBe('4');
    expect(crossingPath.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    expect(crossingPath.getAttribute('opacity')).toBe('1');
    handle.dispose();
  });
  it('applies the complete safe vanilla node and SVG route vocabularies with property bounds', async () => {
    const api = await loadApi();
    const styledScene = {
      ...scene,
      selection: { nodes: [], routes: [] },
      nodes: scene.nodes.map(node => node.id === 'step:start'
        ? {
            ...node,
            style: {
              backgroundColor: 'rgb(12, 34, 56)',
              borderRadius: 8,
              borderWidth: 3,
              fontSize: 16,
              fontStyle: 'italic',
              fontWeight: 'bold',
              lineHeight: 1.25,
              opacity: 0.75,
              outlineWidth: 2,
              textDecoration: 'underline',
              textTransform: 'uppercase',
            },
          }
        : {
            ...node,
            style: {
              borderRadius: -1,
              borderWidth: -1,
              fontSize: 0,
              fontWeight: 1001,
              lineHeight: 0,
              opacity: 2,
              outlineWidth: -1,
            },
          }),
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            style: {
              fill: 'transparent',
              stroke: 'hsl(210 50% 40%)',
              strokeWidth: 5,
              opacity: 0.4,
              strokeLinecap: 'round',
              strokeLinejoin: 'bevel',
              strokeDasharray: '3, 2',
            },
          }
        : {
            ...route,
            style: {
              stroke: '#123456',
              strokeWidth: -1,
              opacity: 2,
              strokeDasharray: '3,,2',
            },
          }),
    } as unknown as typeof scene;
    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      createFacade(handlers),
      handlers,
      { scene: styledScene },
    ));
    const validNode = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    const boundedNode = required<HTMLElement>(container, '[data-hexasync-node-id="step:finish"]');
    const route = required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${primaryRoute.id}"]`,
    );
    const crossingPath = required<SVGPathElement>(container, '[data-hexasync-crossing="bridge"]');
    const boundedRoute = required<SVGPathElement>(
      container,
      `[data-hexasync-route-id="${secondaryRoute.id}"]`,
    );
    expect(validNode.style.backgroundColor).toBe('rgb(12, 34, 56)');
    expect(validNode.style.borderRadius).toBe('8px');
    expect(validNode.style.borderWidth).toBe('3px');
    expect(validNode.style.fontSize).toBe('16px');
    expect(validNode.style.fontStyle).toBe('italic');
    expect(validNode.style.fontWeight).toBe('bold');
    expect(validNode.style.lineHeight).toBe('1.25');
    expect(validNode.style.opacity).toBe('0.75');
    expect(validNode.style.outlineWidth).toBe('2px');
    expect(validNode.style.textDecoration).toBe('underline');
    expect(validNode.style.textTransform).toBe('uppercase');
    expect(boundedNode.style.borderRadius).toBe('');
    expect(boundedNode.style.borderWidth).toBe('');
    expect(boundedNode.style.fontSize).toBe('');
    expect(boundedNode.style.fontWeight).toBe('');
    expect(boundedNode.style.lineHeight).toBe('');
    expect(boundedNode.style.opacity).toBe('');
    expect(boundedNode.style.outlineWidth).toBe('');
    for (const path of [route, crossingPath]) {
      expect(path.getAttribute('fill')).toBe('transparent');
      expect(path.getAttribute('stroke')).toBe('#1d4ed8');
      expect(path.getAttribute('stroke-width')).toBe('5');
      expect(path.getAttribute('opacity')).toBe('0.4');
      expect(path.getAttribute('stroke-linecap')).toBe('round');
      expect(path.getAttribute('stroke-linejoin')).toBe('bevel');
      expect(path.getAttribute('stroke-dasharray')).toBe('8 4 2 4');
    }
    expect(boundedRoute.getAttribute('stroke-width')).toBeNull();
    expect(boundedRoute.getAttribute('opacity')).toBeNull();
    expect(boundedRoute.getAttribute('stroke-dasharray')).toBeNull();
    handle.dispose();
  });


  it('renders distinct accessible ports and parallel SVG routes with exact geometry and crossing treatment (AC3)', async () => {
    const api = await loadApi();
    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(container, createFacade(handlers), handlers));
    const startPorts = container.querySelectorAll('[data-hexasync-node-id="step:start"] [data-hexasync-port-id]');
    const primary = required<SVGPathElement>(container, `[data-hexasync-route-id="${primaryRoute.id}"]`);
    const secondary = required<SVGPathElement>(container, `[data-hexasync-route-id="${secondaryRoute.id}"]`);
  
    expect(Array.from(startPorts, port => port.getAttribute('data-hexasync-port-id'))).toEqual([
      'port:start:primary',
      'port:start:secondary',
    ]);
    expect(startPorts[0]?.getAttribute('aria-label')).toBe('Start primary output');
    expect(startPorts[1]?.getAttribute('aria-label')).toBe('Start secondary output');
    expect(primary.tagName.toLowerCase()).toBe('path');
    expect(primary.getAttribute('d')?.replaceAll(',', ' ')).toMatch(/^M\s*204\s+69\s+C\s*222\s+69\s+222\s+69\s+240\s+69\s+C\s*300\s+69\s+300\s+69\s+360\s+69$/);
    expect(primary.dataset.sourcePortId).toBe('port:start:primary');
    expect(primary.dataset.targetPortId).toBe('port:finish:primary');
    expect(primary.getAttribute('aria-label')).toBe('Primary route from Start to Finish');
    expect(primary.dataset.crossingTreatment).toBe('bridge');
    expect(container.querySelectorAll('[data-hexasync-crossing="bridge"]')).toHaveLength(1);
    expect(secondary.getAttribute('d')).not.toBe(primary.getAttribute('d'));
    expect(secondary.dataset.crossingTreatment).toBeUndefined();
    expect(secondary.dataset.sourcePortId).toBe('port:start:secondary');
    expect(secondary.dataset.targetPortId).toBe('port:finish:secondary');
    expect(new Set([primary.id, secondary.id]).size).toBe(2);
    handle.dispose();
  });

  it('translates native clicks through Story 4 dispatch with exact source and native-event identities (AC4)', async () => {
    const nodeClick = vi.fn();
    const nodeDoubleClick = vi.fn();
    const edgeClick = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeClick, nodeDoubleClick, edgeClick });
    const callbacks = { nodeClick: vi.fn(), nodeDoubleClick: vi.fn(), edgeClick: vi.fn() };
    const api = await loadApi();
    const container = document.createElement('main');
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container, createFacade(handlers), handlers, { callbacks },
    ));
    const start = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    const primary = required<SVGPathElement>(container, `[data-hexasync-route-id="${primaryRoute.id}"]`);
    const clickEvent = new MouseEvent('click', { bubbles: true });
    const doubleClickEvent = new MouseEvent('dblclick', { bubbles: true });
    const edgeEvent = new MouseEvent('click', { bubbles: true });
  
    start.dispatchEvent(clickEvent);
    start.dispatchEvent(doubleClickEvent);
    primary.dispatchEvent(edgeEvent);
    await vi.waitFor(() => expect(edgeClick).toHaveBeenCalledTimes(1));
  
    const expectedClick = {
      kind: 'nodeClick', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
      sourceStep: startStep, nativeEvent: clickEvent,
    };
    const expectedDoubleClick = { ...expectedClick, kind: 'nodeDoubleClick', nativeEvent: doubleClickEvent };
    const expectedEdgeClick = {
      kind: 'edgeClick', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
      sourceRoute: primaryRoute, nativeEvent: edgeEvent,
    };
    expect(nodeClick).toHaveBeenLastCalledWith(expectedClick);
    expect(nodeDoubleClick).toHaveBeenLastCalledWith(expectedDoubleClick);
    expect(edgeClick).toHaveBeenLastCalledWith(expectedEdgeClick);
    expect(callbacks.nodeClick).toHaveBeenLastCalledWith(expectedClick);
    expect(callbacks.nodeDoubleClick).toHaveBeenLastCalledWith(expectedDoubleClick);
    expect(callbacks.edgeClick).toHaveBeenLastCalledWith(expectedEdgeClick);
    const edgeKeyboardEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    primary.dispatchEvent(edgeKeyboardEvent);
    await vi.waitFor(() => expect(edgeClick).toHaveBeenCalledTimes(2));
    expect(edgeClick).toHaveBeenLastCalledWith({
      ...expectedEdgeClick,
      nativeEvent: edgeKeyboardEvent,
    });
    const quietHandlers = defineWorkflowInteractionHandlers({});
    const quietDesigner = createFacade(quietHandlers);
    const quietBefore = quietDesigner.getCurrentDesign();
    const quietContainer = document.createElement('main');
    const quiet = api.createVanillaWorkflowRenderer(rendererOptions(
      quietContainer, quietDesigner, quietHandlers,
    ));
    required(quietContainer, '[data-hexasync-node-id="step:start"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
    expect(quietDesigner.getCurrentDesign()).toBe(quietBefore);
    quiet.dispose();
    handle.dispose();
  });

  it('commits terminal pointer drag/resize, supports keyboard navigation, and obeys facade availability (AC3, AC4)', async () => {
    const nodeDrag = vi.fn();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeDrag, nodeResize, designChange });
    const designer = createFacade(handlers, true);
    const api = await loadApi();
    const container = document.createElement('main');
    document.body.append(container);
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(container, designer, handlers));
    const start = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    const resize = required<HTMLElement>(start, '[data-hexasync-resize-handle]');
  
    expect(start.dataset.draggable).toBe('true');
    expect(resize.hidden).toBe(false);
    start.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 24, clientY: 40 }));
    start.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 80, clientY: 96 }));
    expect(nodeDrag).not.toHaveBeenCalled();
    const dragEvent = new MouseEvent('pointerup', { bubbles: true, clientX: 96, clientY: 128 });
    start.dispatchEvent(dragEvent);
    await vi.waitFor(() => expect(nodeDrag).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.position).toEqual({ x: 96, y: 128 });
    expect(nodeDrag.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'nodeDrag', sourceWorkflow: workflow, sourceStep: startStep,
      nativeEvent: dragEvent, designState: designer.getCurrentDesign(),
    }));
  
    resize.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 204, clientY: 124 }));
    resize.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 244, clientY: 150 }));
    await vi.waitFor(() => expect(nodeResize).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.size).toEqual({ width: 220, height: 110 });
    expect(designChange).toHaveBeenCalledTimes(2);
    expect(nodeResize.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'nodeResize', sourceWorkflow: workflow, sourceStep: startStep,
      designState: designer.getCurrentDesign(),
    }));
    expect(nodeResize.mock.calls[0]?.[0]).not.toHaveProperty('nativeEvent');
    expect(designChange.mock.invocationCallOrder[0]).toBeLessThan(nodeDrag.mock.invocationCallOrder[0]!);
    expect(designChange.mock.invocationCallOrder[1]).toBeLessThan(nodeResize.mock.invocationCallOrder[0]!);
  
    start.focus();
    start.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(required(container, '[data-hexasync-node-id="step:finish"]'));
    handle.dispose();
  
    const readOnlyDesigner = createFacade(handlers, false);
    const readOnly = api.createVanillaWorkflowRenderer(rendererOptions(container, readOnlyDesigner, handlers));
    const readOnlyStart = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    expect(readOnlyStart.dataset.draggable).toBe('false');
    expect(readOnlyStart.querySelector('[data-hexasync-resize-handle]')).toBeNull();
    readOnlyStart.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 500, clientY: 500 }));
    expect(readOnlyDesigner.getCurrentDesign()).toEqual(initialDesign);
    readOnly.dispose();
  });

  it('preserves active drag world coordinates across a controlled pan and zoom', async () => {
    const nodeDrag = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeDrag });
    const designer = createFacade(handlers, true);
    const api = await loadApi();
    const initial = designer.getCurrentDesign();
    designer.applyDesign({ ...initial, viewport: { x: 0, y: 0, width: 1200, height: 800, scale: 1 } });
    const container = document.createElement('main');
    document.body.append(container);
    const options = rendererOptions(container, designer, handlers, { renderers: undefined });
    const handle = api.createVanillaWorkflowRenderer(options);
    const root = required<HTMLElement>(container, '[data-hexasync-workflow-renderer]');
    vi.spyOn(root, 'getBoundingClientRect').mockImplementation(() => {
      const viewport = designer.getCurrentDesign().viewport;
      if (viewport === undefined) throw new Error('Applied viewport is missing');
      return { x: -viewport.x * viewport.scale, y: -viewport.y * viewport.scale,
        left: -viewport.x * viewport.scale, top: -viewport.y * viewport.scale,
        right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}) };
    });
    const node = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 24, clientY: 40 }));
    const before = designer.getCurrentDesign();
    designer.applyDesign({ ...before, viewport: { ...before.viewport, x: 20, y: 10, scale: 2 } });
    handle.update(options);
    expect(required(container, '[data-hexasync-node-id="step:start"]')).toBe(node);
    node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 80, clientY: 100 }));
    await vi.waitFor(() => expect(nodeDrag).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.position).toEqual({ x: 60, y: 60 });
    handle.dispose();
  });

  it('mirrors exact ready/diagnostic/click/error contexts through callbacks and namespaced CustomEvents (AC4)', async () => {
    const nodeClick = vi.fn();
    const diagnosticHandler = vi.fn();
    const errorHandler = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeClick, diagnostic: diagnosticHandler, error: errorHandler });
    const callbackFailure = new Error('vanilla callback failed');
    const callbacks = {
      ready: vi.fn(),
      diagnostic: vi.fn(),
      nodeClick: vi.fn(async (context: unknown) => {
        void context;
        throw callbackFailure;
      }),
      error: vi.fn(),
    };
    const container = document.createElement('main');
    const events: Event[] = [];
    for (const name of [
      'hexasync:workflow:ready',
      'hexasync:workflow:diagnostic',
      'hexasync:workflow:node-click',
      'hexasync:workflow:error',
    ]) container.addEventListener(name, event => events.push(event));
    const api = await loadApi();
    const designer = createFacade(handlers);
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(container, designer, handlers, { callbacks }));
    await vi.waitFor(() => expect(callbacks.diagnostic).toHaveBeenCalledTimes(1));
  
    required(container, '[data-hexasync-node-id="step:start"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => expect(callbacks.error).toHaveBeenCalledTimes(1));
  
    expect(callbacks.ready).toHaveBeenCalledWith({
      kind: 'ready', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
    });
    expect(diagnosticHandler).toHaveBeenCalledWith({
      kind: 'diagnostic', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow, diagnostic,
    });
    expect(callbacks.diagnostic).toHaveBeenCalledWith(diagnosticHandler.mock.calls[0]?.[0]);
    expect(nodeClick).toHaveBeenCalledTimes(1);
    expect(errorHandler).toHaveBeenCalledTimes(1);
    expect(callbacks.error).toHaveBeenCalledWith(errorHandler.mock.calls[0]?.[0]);
    expect(callbacks.error.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'error', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
      error: expect.objectContaining({ cause: callbackFailure }),
    }));
    expect(events.map(event => event.type)).toEqual([
      'hexasync:workflow:ready',
      'hexasync:workflow:diagnostic',
      'hexasync:workflow:node-click',
      'hexasync:workflow:error',
    ]);
    expect(eventDetail(events[0]!)).toBe(callbacks.ready.mock.calls[0]?.[0]);
    expect(eventDetail(events[1]!)).toBe(callbacks.diagnostic.mock.calls[0]?.[0]);
    expect(eventDetail(events[2]!)).toBe(callbacks.nodeClick.mock.calls[0]?.[0]);
    expect(eventDetail(events[3]!)).toBe(callbacks.error.mock.calls[0]?.[0]);
    handle.dispose();
  });

  it('executes only trusted route registry functions while node content remains an accessible fallback (AC5)', async () => {
    const api = await loadApi();
    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const dispose = vi.fn();
    const trusted = vi.fn((context: VanillaRendererContext) => {
      const strong = context.document.createElement('strong');
      strong.dataset.trustedRenderer = 'start';
      strong.textContent = `Trusted ${context.sourceStep?.label}`;
      context.container.append(strong);
      return { dispose };
    });
    const routeDispose = vi.fn();
    const routeDisposable = {
      marker: 'route-resource',
      dispose() {
        routeDispose(this);
      },
    };
    const trustedRoute = vi.fn((context: VanillaRendererContext) => {
      const circle = context.document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('data-trusted-route-renderer', 'primary');
      return circle;
    });
    const disposableRoute = vi.fn(() => routeDisposable);
    const routeScene = {
      ...scene,
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            componentKey: 'trusted.primary-route',
            style: { stroke: 'u\\72l(https://attacker.invalid/paint.svg#p)' },
          }
        : { ...route, componentKey: 'trusted.disposable-route' }),
    } as typeof scene;
    const untrusted = vi.fn();
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(
      container,
      createFacade(handlers),
      handlers,
      {
        scene: routeScene,
        renderers: {
          'trusted.start': trusted,
          'trusted.primary-route': trustedRoute,
          'trusted.disposable-route': disposableRoute,
          'never.selected': untrusted,
        },
      },
    ));
  
    expect(trusted).not.toHaveBeenCalled();
    expect(trustedRoute).toHaveBeenCalledTimes(1);
    expect(trustedRoute.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'route', document, workflowPath: ['workflow:fixture'],
      sourceWorkflow: workflow, sourceRoute: primaryRoute,
      points: routedPrimary.points,
      localPoints: routedPrimary.localPoints,
      connectionAppearance: primaryConnectionAppearance,
      connectionTrace,
      crossings: [crossing],
      label: primaryLabel,
      style: expect.objectContaining({
        stroke: '#1d4ed8',
        strokeDasharray: '8 4 2 4',
      }),
    }));
    expect(disposableRoute).toHaveBeenCalledTimes(1);
    expect(required(container, '[data-trusted-route-renderer="primary"]').namespaceURI)
      .toBe('http://www.w3.org/2000/svg');
    expect(required(container, `[data-hexasync-route-id="${primaryRoute.id}"]`).getAttribute('stroke'))
      .toBe('#1d4ed8');
    expect(untrusted).not.toHaveBeenCalled();
    const startFallback = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"] [data-hexasync-text-fallback]');
    expect(startFallback.textContent).toBe(scene.nodes[0]!.visualLabel);
    const fallback = required<HTMLElement>(container, '[data-hexasync-node-id="step:finish"] [data-hexasync-text-fallback]');
    expect(fallback.getAttribute('role')).toBe('group');
    expect(fallback.getAttribute('aria-label')).toBe('Finish workflow step');
    expect(fallback.textContent).toBe(scene.nodes[1]!.visualLabel);
    expect(fallback.querySelector('script')).toBeNull();
    expect(fallback.querySelector('img')).toBeNull();
    expect(fallback.innerHTML).not.toContain('&lt;script&gt;');
    expect(fallback.innerHTML).not.toContain('steal()');
  
    handle.update({ scene: { ...scene, nodes: [scene.nodes[1]] }, workflow, designer: handle.getDesigner(), handlers, renderers: {} } as never);
    expect(dispose).not.toHaveBeenCalled();
    expect(routeDispose).toHaveBeenCalledTimes(1);
    expect(routeDispose).toHaveBeenCalledWith(routeDisposable);
    handle.dispose();
    expect(dispose).not.toHaveBeenCalled();
    expect(routeDispose).toHaveBeenCalledTimes(1);

    const partialDispose = vi.fn();
    const failingContainer = document.createElement('main');
    expect(() => api.createVanillaWorkflowRenderer(rendererOptions(
      failingContainer,
      createFacade(handlers),
      handlers,
      {
        scene: routeScene,
        renderers: {
          'trusted.primary-route': () => ({ dispose: partialDispose }),
          'trusted.disposable-route': () => {
            throw new Error('trusted route render failed');
          },
        },
      },
    ))).toThrow('trusted route render failed');
    expect(partialDispose).toHaveBeenCalledTimes(1);
    expect(failingContainer.querySelector('[data-hexasync-workflow-renderer]')).toBeNull();
  });

  it('reconciles qualified built-in geometry and selection without retaining stale native-event sources', async () => {
    const api = await loadApi();
    const container = document.createElement('main');
    const oldClick = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeClick: oldClick });
    const designer = createFacade(handlers);
    const options = rendererOptions(container, designer, handlers, { renderers: undefined });
    const handle = api.createVanillaWorkflowRenderer(options);
    const start = required<HTMLElement>(container, '[data-hexasync-node-id="step:start"]');
    const finish = required<HTMLElement>(container, '[data-hexasync-node-id="step:finish"]');
    const replacementStep = { ...startStep, name: 'Replacement source' };
    const nextClick = vi.fn();
    const nextHandlers = defineWorkflowInteractionHandlers({ nodeClick: nextClick });
    const focus = { kind: 'node' as const, workflowPath: ['workflow:fixture'], id: 'step:start' };
    const movedScene = {
      ...scene,
      // Separate canonical compiles publish equivalent, independently frozen environments.
      theme: Object.freeze({ ...scene.theme }),
      preferences: Object.freeze({ ...scene.preferences }),
      selection: { nodes: [focus], routes: [], focus },
      nodes: scene.nodes.map(node => node.id === 'step:start' ? {
        ...node, sourceStep: replacementStep,
        designState: { ...node.designState, position: { x: 144, y: 180 } },
        bounds: { ...node.bounds, x: 144, y: 180 },
      } : node),
    };
    handle.update({ ...options, handlers: nextHandlers, scene: movedScene });
    expect(required(container, '[data-hexasync-node-id="step:start"]')).toBe(start);
    expect(required(container, '[data-hexasync-node-id="step:finish"]')).toBe(finish);
    expect(start.style.left).toBe('144px');
    expect(start.style.top).toBe('180px');
    expect(start.getAttribute('aria-selected')).toBe('true');
    const event = new MouseEvent('click', { bubbles: true });
    start.dispatchEvent(event);
    await vi.waitFor(() => expect(nextClick).toHaveBeenCalledTimes(1));
    expect(nextClick).toHaveBeenLastCalledWith(expect.objectContaining({
      sourceStep: replacementStep, sourceWorkflow: workflow, nativeEvent: event,
    }));
    expect(oldClick).not.toHaveBeenCalled();
    handle.update({ ...options, handlers: nextHandlers, scene: { ...movedScene, selection: { nodes: [], routes: [] } } });
    expect(start.getAttribute('aria-selected')).toBe('false');
    expect(start.dataset.focused).toBe('false');
    handle.dispose();
  });

  it('keeps the prior options and host lease authoritative when an update cannot render', async () => {
    const api = await loadApi();
    const trackedLease = (label: string) => {
      let active = true;
      const listeners = new Set<() => void>();
      const subscriptionDisposals = vi.fn();
      const subscribe = vi.fn((listener: () => void) => {
        if (!active) return { dispose: () => undefined };
        listeners.add(listener);
        let disposed = false;
        return {
          dispose: () => {
            if (disposed) return;
            disposed = true;
            listeners.delete(listener);
            subscriptionDisposals();
          },
        };
      });
      return {
        lease: {
          isActive: () => active,
          getBusinessActions: () => active
            ? [{
                id: `inspect-${label}`,
                label: `Inspect ${label}`,
                requiredCapability: 'workflow.inspect',
                invoke: vi.fn(),
              }]
            : [],
          subscribe,
          dispose: () => undefined,
        },
        subscribe,
        subscriptionDisposals,
        revoke: () => {
          if (!active) return;
          active = false;
          for (const listener of [...listeners]) listener();
          listeners.clear();
        },
      };
    };
    const original = trackedLease('original');
    const replacement = trackedLease('replacement');
    const container = document.createElement('main');
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const options = rendererOptions(container, designer, handlers, {
      hostRegistration: original.lease,
    });
    const handle = api.createVanillaWorkflowRenderer(options);
    expect(required(container, '[data-hexasync-business-actions] button').textContent)
      .toBe('Inspect original');
    expect(original.subscribe).toHaveBeenCalledOnce();

    const failure = new Error('replacement route failed');
    const failingScene = {
      ...scene,
      routes: scene.routes.map((route, index) => index === 0
        ? { ...route, componentKey: 'failing-route' }
        : route),
    };
    const replacementDesigner = createFacade(handlers);
    expect(() => handle.update({
      ...options,
      scene: failingScene,
      designer: replacementDesigner,
      hostRegistration: replacement.lease,
      renderers: {
        'failing-route': () => {
          throw failure;
        },
      },
    } as never)).toThrow(failure);

    expect(handle.getDesigner()).toBe(designer);
    expect(required(container, '[data-hexasync-business-actions] button').textContent)
      .toBe('Inspect original');
    expect(replacement.subscribe).not.toHaveBeenCalled();
    expect(() => original.revoke()).not.toThrow();
    expect(container.querySelector('[data-hexasync-business-actions]')).toBeNull();

    handle.dispose();
    expect(original.subscriptionDisposals).toHaveBeenCalledOnce();
    expect(replacement.subscriptionDisposals).not.toHaveBeenCalled();

    const revokedDuringGeneration = trackedLease('revoked-during-generation');
    const revokingContainer = document.createElement('main');
    const revokingScene = {
      ...scene,
      routes: scene.routes.map((route, index) => index === 0
        ? { ...route, componentKey: 'revoking-route' }
        : route),
    };
    const revokingHandle = api.createVanillaWorkflowRenderer(rendererOptions(
      revokingContainer,
      designer,
      handlers,
      {
        scene: revokingScene,
        hostRegistration: revokedDuringGeneration.lease,
        renderers: {
          'revoking-route': () => {
            revokedDuringGeneration.revoke();
            return document.createElementNS('http://www.w3.org/2000/svg', 'g');
          },
        },
      },
    ));
    expect(revokingContainer.querySelector('[data-hexasync-business-actions]')).toBeNull();
    revokingHandle.dispose();

    const revokedOnReady = trackedLease('revoked-on-ready');
    const readyContainer = document.createElement('main');
    let readyRouteRenders = 0;
    const readyHandle = api.createVanillaWorkflowRenderer(rendererOptions(
      readyContainer,
      designer,
      handlers,
      {
        scene: revokingScene,
        hostRegistration: revokedOnReady.lease,
        callbacks: {
          ready: () => revokedOnReady.revoke(),
        },
        renderers: {
          'revoking-route': () => {
            readyRouteRenders += 1;
            if (readyRouteRenders > 1) throw new Error('revocation must not rebuild the scene');
            return document.createElementNS('http://www.w3.org/2000/svg', 'g');
          },
        },
      },
    ));
    expect(readyRouteRenders).toBe(1);
    expect(readyContainer.querySelector('[data-hexasync-business-actions]')).toBeNull();
    readyHandle.dispose();

    const revokedDuringUpdate = trackedLease('revoked-during-update');
    const updateContainer = document.createElement('main');
    let revokeOnDiagnostic = false;
    const updateCallbacks = {
      diagnostic: () => {
        if (revokeOnDiagnostic) revokedDuringUpdate.revoke();
      },
    };
    const updateOptions = rendererOptions(updateContainer, designer, handlers, {
      hostRegistration: revokedDuringUpdate.lease,
      callbacks: updateCallbacks,
    });
    const updateHandle = api.createVanillaWorkflowRenderer(updateOptions);
    expect(required(updateContainer, '[data-hexasync-business-actions] button').textContent)
      .toBe('Inspect revoked-during-update');
    const updatedDesigner = createFacade(handlers);
    revokeOnDiagnostic = true;
    updateHandle.update({
      ...updateOptions,
      designer: updatedDesigner,
      scene: { ...scene, theme: Object.freeze({ ...scene.theme }) },
    } as never);
    expect(updateHandle.getDesigner()).toBe(updatedDesigner);
    expect(updateContainer.querySelector('[data-hexasync-business-actions]')).toBeNull();
    updateHandle.dispose();

    const initialNestedLease = trackedLease('nested-initial');
    const outerNestedLease = trackedLease('nested-outer');
    const innerNestedLease = trackedLease('nested-inner');
    const nestedContainer = document.createElement('main');
    const innerDesigner = createFacade(handlers);
    let queueNestedUpdate = false;
    let nestedHandle!: RendererHandle;
    const nestedCallbacks = {
      diagnostic: () => {
        if (!queueNestedUpdate) return;
        queueNestedUpdate = false;
        nestedHandle.update({
          scene: { ...scene, theme: Object.freeze({ ...scene.theme }) },
          workflow,
          designer: innerDesigner,
          handlers,
          callbacks: nestedCallbacks,
          renderers: {},
          hostRegistration: innerNestedLease.lease,
        });
      },
    };
    const nestedOptions = rendererOptions(nestedContainer, designer, handlers, {
      hostRegistration: initialNestedLease.lease,
      callbacks: nestedCallbacks,
    });
    nestedHandle = api.createVanillaWorkflowRenderer(nestedOptions);
    const outerDesigner = createFacade(handlers);
    queueNestedUpdate = true;
    nestedHandle.update({
      scene: { ...scene, theme: Object.freeze({ ...scene.theme }) },
      workflow,
      designer: outerDesigner,
      handlers,
      callbacks: nestedCallbacks,
      renderers: {},
      hostRegistration: outerNestedLease.lease,
    });
    expect(nestedHandle.getDesigner()).toBe(innerDesigner);
    expect(initialNestedLease.subscriptionDisposals).toHaveBeenCalledOnce();
    expect(outerNestedLease.subscriptionDisposals).toHaveBeenCalledOnce();
    expect(innerNestedLease.subscriptionDisposals).not.toHaveBeenCalled();
    expect(required(nestedContainer, '[data-hexasync-business-actions] button').textContent)
      .toBe('Inspect nested-inner');
    initialNestedLease.revoke();
    outerNestedLease.revoke();
    expect(required(nestedContainer, '[data-hexasync-business-actions] button').textContent)
      .toBe('Inspect nested-inner');
    innerNestedLease.revoke();
    expect(nestedContainer.querySelector('[data-hexasync-business-actions]')).toBeNull();
    nestedHandle.dispose();
    expect(innerNestedLease.subscriptionDisposals).toHaveBeenCalledOnce();
  });


  it('preserves source objects and unrelated container children while owning only its DOM, listeners, and disposables (AC2, AC3, AC5)', async () => {
    const api = await loadApi();
    const container = document.createElement('main');
    const unrelated = document.createElement('aside');
    unrelated.textContent = 'Host-owned sibling';
    container.append(unrelated);
    const handlers = defineWorkflowInteractionHandlers({});
    const realDesigner = createFacade(handlers);
    const designerDispose = vi.fn();
    const designer: WorkflowDesignerFacade = { ...realDesigner, dispose: designerDispose };
    const before = JSON.stringify({ workflow, scene });
    const projection = api.projectWorkflowSceneToVanilla(scene);
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(container, designer, handlers));
  
    expect(JSON.stringify({ workflow, scene })).toBe(before);
    expect(workflow.steps[0]).toBe(startStep);
    expect(scene.nodes[0]?.sourceStep).toBe(startStep);
    expect(projection.nodes[0]?.classification).toBe(scene.nodes[0]?.classification);
    expect(projection.nodes[1]?.classification).toBe(scene.nodes[1]?.classification);
    expect(projection.nodes[0]?.classification).not.toBe(projection.nodes[1]?.classification);
    expect(Object.isFrozen(startStep)).toBe(false);
    expect(Object.isExtensible(startStep)).toBe(true);
    expect(container.firstElementChild).toBe(unrelated);
  
    handle.update({ scene, workflow, designer, handlers, renderers: {} });
    expect(container.firstElementChild).toBe(unrelated);
    expect(JSON.stringify({ workflow, scene })).toBe(before);
    handle.dispose();
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toBe(unrelated);
    expect(designerDispose).not.toHaveBeenCalled();
    expect(realDesigner.getCurrentDesign()).toEqual(initialDesign);
  });

  it('matches Vue and React observable identity, labels, selection, focus, ports, routes, facade, and design behavior (AC6)', async () => {
    const api = await loadApi();
    // Public-entry imports keep this package test free of compile-time Vue/React framework dependencies.
    const vueApi = await import(/* @vite-ignore */ pathToFileURL(vuePublicEntry).href) as unknown as Row;
    const reactApi = await import(/* @vite-ignore */ pathToFileURL(reactPublicEntry).href) as unknown as Row;
    expect(vueApi.projectWorkflowSceneToVueFlow).toBeTypeOf('function');
    expect(reactApi.projectWorkflowSceneToReactFlow).toBeTypeOf('function');
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const projectionInput = {
      workflow,
      scene,
      availability: designer.getInteractionAvailability(),
      edgeComponents: {},
    };
    const vue = (vueApi.projectWorkflowSceneToVueFlow as (input: Row) => FlowProjection)(projectionInput);
    const react = (reactApi.projectWorkflowSceneToReactFlow as (input: Row) => FlowProjection)(projectionInput);
    const vanilla = api.projectWorkflowSceneToVanilla(scene);
    const container = document.createElement('main');
    const handle = api.createVanillaWorkflowRenderer(rendererOptions(container, designer, handlers));
  
    expect(flowSnapshot(react)).toEqual(flowSnapshot(vue));
    expect(domSnapshot(container)).toEqual(flowSnapshot(react));
    expect((react.nodes[0]?.data as Row).shape).toBe(scene.nodes[0]?.shape);
    expect((vue.nodes[0]?.data as Row).shape).toBe(scene.nodes[0]?.shape);
    expect(vanilla.nodes[0]?.shape).toBe(scene.nodes[0]?.shape);
    expect(react.nodes[0]?.data).toEqual(expect.objectContaining({ resizable: true }));
    expect(vue.nodes[0]?.data).toEqual(expect.objectContaining({ resizable: true }));
    expect(react.nodes[1]?.data).toEqual(expect.objectContaining({ resizable: false }));
    expect(vue.nodes[1]?.data).toEqual(expect.objectContaining({ resizable: false }));
    expect(container.querySelector(
      '[data-hexasync-node-id="step:start"] [data-hexasync-resize-handle]',
    )).not.toBeNull();
    expect(container.querySelector(
      '[data-hexasync-node-id="step:finish"] [data-hexasync-resize-handle]',
    )).toBeNull();
    expect(handle.getDesigner()).toBe(designer);
    expect(handle.getDesigner().getCurrentDesign()).toEqual(initialDesign);
    expect(Object.keys(handle.getDesigner()).sort()).toEqual([
      'applyDesign', 'dispose', 'focus', 'getCurrentDesign',
      'getInteractionAvailability', 'navigate', 'relayout', 'resetDesign',
    ]);
    const moved = defineWorkflowDesign({
      ...initialDesign,
      nodes: {
        ...initialDesign.nodes,
        'step:start': { ...initialDesign.nodes['step:start'], position: { x: 144, y: 180 } },
      },
    });
    expect(handle.getDesigner().applyDesign(moved).design).toEqual(moved);
    expect(handle.getDesigner().getCurrentDesign()).toEqual(moved);
    expect(handle.getDesigner().resetDesign()).toEqual(initialDesign);
    expect(handle.getDesigner().relayout().status).toBe('layout');
    expect(handle.getDesigner().focus({
      kind: 'node', workflowPath: ['workflow:fixture'], id: 'step:start',
    }).accessibility.items).toContainEqual(expect.objectContaining({
      identity: expect.objectContaining({ id: 'step:start' }), focused: true,
    }));
    expect(handle.getDesigner().navigate({
      command: 'next',
      current: { kind: 'node', workflowPath: ['workflow:fixture'], id: 'step:start' },
    }).status).toBe('computed');
    handle.dispose();
  });

  it('builds ESM/declarations, packs a clean DOM consumer, imports DOM-free, and stays at or below 75 KiB gzip (AC6)', () => {
    const consumerRoot = mkdtempSync(resolve(tmpdir(), 'hexasync-vanilla-consumer-'));
    const modelArchive = resolve(consumerRoot, 'model.tgz');
    const profileArchive = resolve(consumerRoot, 'profile.tgz');
    const coreArchive = resolve(consumerRoot, 'core.tgz');
    const vanillaArchive = resolve(consumerRoot, 'vanilla-renderer.tgz');
    try {
      execFileSync('yarn', [
        'workspaces', 'foreach', '-A', '--topological',
        '--include', '@beehexa/workflow-designer-model',
        '--include', '@beehexa/workflow-designer-profile',
        '--include', '@beehexa/workflow-designer-core',
        '--include', '@beehexa/workflow-designer-vanilla',
        'run', 'build',
      ], { cwd: repositoryRoot, stdio: 'pipe' });
      for (const [workspace, archive] of [
        ['@beehexa/workflow-designer-model', modelArchive],
        ['@beehexa/workflow-designer-profile', profileArchive],
        ['@beehexa/workflow-designer-core', coreArchive],
        ['@beehexa/workflow-designer-vanilla', vanillaArchive],
      ] as const) {
        execFileSync('yarn', ['workspace', workspace, 'pack', '--out', archive], {
          cwd: repositoryRoot, stdio: 'pipe',
        });
      }
      writeFileSync(resolve(consumerRoot, 'package.json'), JSON.stringify({
        name: 'clean-vanilla-renderer-consumer', private: true, type: 'module',
        dependencies: {
          '@beehexa/workflow-designer-model': 'file:./model.tgz',
          '@beehexa/workflow-designer-profile': 'file:./profile.tgz',
          '@beehexa/workflow-designer-core': 'file:./core.tgz',
          '@beehexa/workflow-designer-vanilla': 'file:./vanilla-renderer.tgz',
        },
      }));
      execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
        cwd: consumerRoot, stdio: 'pipe',
      });
      writeFileSync(resolve(consumerRoot, 'consumer.ts'), `
        import type {
          WorkflowDefinition,
          WorkflowDesignerFacade,
          WorkflowInteractionHandlers,
          WorkflowRendererScene,
        } from '@beehexa/workflow-designer-core';
        import {
          createVanillaWorkflowRenderer,
          type VanillaWorkflowRendererHandle,
          type VanillaWorkflowRendererOptions,
          type VanillaWorkflowContentRegistry,
          type VanillaWorkflowRendererRegistry,
        } from '@beehexa/workflow-designer-vanilla';
  
        declare const container: Element;
        declare const suppliedDocument: Document;
        declare const workflow: WorkflowDefinition;
        declare const scene: WorkflowRendererScene;
        declare const designer: WorkflowDesignerFacade;
        declare const handlers: WorkflowInteractionHandlers;
        declare const renderers: VanillaWorkflowRendererRegistry;
        declare const content: VanillaWorkflowContentRegistry;
        const options: VanillaWorkflowRendererOptions = {
          container, document: suppliedDocument, workflow, scene, designer, handlers, renderers, content,
        };
        const handle: VanillaWorkflowRendererHandle = createVanillaWorkflowRenderer(options);
        const exactDesigner: WorkflowDesignerFacade = handle.getDesigner();
        handle.update({ workflow, scene, designer, handlers, renderers, content });
        handle.dispose();
        void exactDesigner;
      `);
      execFileSync(process.execPath, [
        resolve(repositoryRoot, 'node_modules/typescript/bin/tsc'),
        '--strict', '--skipLibCheck', '--target', 'ESNext',
        '--lib', 'ESNext,DOM', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
        '--outDir', resolve(consumerRoot, 'build'), resolve(consumerRoot, 'consumer.ts'),
      ], { cwd: consumerRoot, stdio: 'pipe' });
      const imported = JSON.parse(execFileSync(process.execPath, [
        '--input-type=module',
        '--eval',
        `
          const api = await import('@beehexa/workflow-designer-vanilla');
          process.stdout.write(JSON.stringify({
            renderer: typeof api.createVanillaWorkflowRenderer === 'function',
            touchedDom: typeof globalThis.document !== 'undefined',
          }));
        `,
      ], { cwd: consumerRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
      expect(imported).toEqual({ renderer: true, touchedDom: false });
  
      const builtEntry = resolve(packageRoot, 'dist/index.js');
      const declarationEntry = resolve(packageRoot, 'dist/index.d.ts');
      expect(existsSync(builtEntry)).toBe(true);
      expect(existsSync(declarationEntry)).toBe(true);
      const builtSource = readFileSync(builtEntry, 'utf8');
      expect(builtSource).not.toMatch(/module\.exports|\brequire\s*\(/);
      expect(gzipSync(builtSource).byteLength).toBeLessThanOrEqual(75 * 1024);
    } finally {
      rmSync(consumerRoot, { recursive: true, force: true });
    }
  }, 60_000);
});

type Story110Slot =
  | 'full-content'
  | 'leading-icon'
  | 'trailing-icon'
  | 'eyebrow'
  | 'title'
  | 'body'
  | 'badges'
  | 'footer';

const story110DeliveredScene = (): Readonly<{
  scene: typeof scene;
  contexts: readonly Row[];
}> => {
  const contexts: Row[] = [];
  const nodes = scene.nodes.map((node, index) => {
    const shape = node.shape ?? (index === 0 ? resizableNodeShape : fixedNodeShape);
    const context = Object.freeze({
      schemaVersion: 1,
      sourceStep: node.sourceStep,
      classification: node.classification,
      shape,
      presentation: Object.freeze({
        bounds: node.bounds,
        contentSafeArea: shape.contentSafeArea,
        accessibleName: node.accessibleName,
        visualLabel: node.visualLabel,
        style: node.style,
      }),
      designState: node.designState,
      workflowPath: node.workflowPath,
      diagnostics: Object.freeze(node.id === 'step:start' ? [diagnostic] : []),
    });
    contexts.push(context);
    return {
      ...node,
      shape,
      content: Object.freeze({
        schemaVersion: 1,
        trace: node.content.trace,
        delivery: Object.freeze({
          schemaVersion: 1,
          key: index === 0 ? 'story.card.slots' : 'story.card.full',
          source: 'custom',
          region: 'full-content',
          context,
        }),
      }),
    };
  });
  return {
    scene: { ...scene, nodes } as unknown as typeof scene,
    contexts: Object.freeze(contexts),
  };
};

const story110SlotRenderer = (
  slot: Story110Slot,
  calls: (slot: Story110Slot, context: unknown) => unknown,
) => (input: Row): Node => {
  calls(slot, input.context);
  const documentValue = input.document as Document;
  const element = documentValue.createElement('span');
  element.dataset.story110Slot = slot;
  element.textContent = slot;
  return element;
};

describe('Story 1.10 — vanilla registered semantic content', () => {
  it(
    '[P0] mounts full and standard-slot renderers with exact context, stable shell geometry, and mount/update/unmount signals',
    async () => {
      const api = await loadApi();
      const delivered = story110DeliveredScene();
      const renderCalls = vi.fn();
      const lifecycle = vi.fn();
      const unrelatedReflection = vi.fn();
      const structuredSlots = Object.fromEntries(
        ([
          'leading-icon',
          'trailing-icon',
          'eyebrow',
          'title',
          'body',
          'badges',
          'footer',
        ] as const).map(slot => [slot, story110SlotRenderer(slot, renderCalls)]),
      );
      const suppressedTitle = vi.fn(story110SlotRenderer('title', renderCalls));
      const content = new Proxy({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vanilla',
          slots: structuredSlots,
          onLifecycle: lifecycle,
        },
        'story.card.full': {
          schemaVersion: 1,
          adapter: 'vanilla',
          slots: {
            'full-content': story110SlotRenderer('full-content', renderCalls),
            title: suppressedTitle,
          },
          onLifecycle: lifecycle,
        },
      }, {
        ownKeys: () => {
          unrelatedReflection();
          throw new Error('unrelated registry entries must not be enumerated');
        },
      });
      const handlers = defineWorkflowInteractionHandlers({});
      const baselineContainer = document.createElement('main');
      const baseline = api.createVanillaWorkflowRenderer(rendererOptions(
        baselineContainer,
        createFacade(handlers),
        handlers,
        { scene: delivered.scene },
      ));
      const baselineShell = Array.from(
        baselineContainer.querySelectorAll<HTMLElement>('[data-hexasync-node-id]'),
      ).map(node => ({
        id: node.dataset.hexasyncNodeId,
        style: node.getAttribute('style'),
        ports: node.querySelectorAll('[data-hexasync-port-id]').length,
        resize: node.querySelectorAll('[data-hexasync-resize-handle]').length,
      }));

      const container = document.createElement('main');
      const handle = api.createVanillaWorkflowRenderer(rendererOptions(
        container,
        createFacade(handlers),
        handlers,
        { scene: delivered.scene, content } as never,
      ));
      expect(unrelatedReflection).not.toHaveBeenCalled();
      expect(Array.from(container.querySelectorAll('[data-story110-slot]'))
        .map(element => (element as HTMLElement).dataset.story110Slot)).toEqual([
        'leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer',
        'full-content',
      ]);
      expect(suppressedTitle).not.toHaveBeenCalled();
      expect(renderCalls.mock.calls.every(([, context]) =>
        context === delivered.contexts[0] || context === delivered.contexts[1])).toBe(true);
      expect(renderCalls.mock.calls.find(([, context]) => context === delivered.contexts[0])?.[1])
        .toBe(delivered.contexts[0]);
      expect(((delivered.contexts[0] as Row).sourceStep)).toBe(startStep);
      expect(((delivered.contexts[1] as Row).sourceStep)).toBe(finishStep);
      expect(Array.from(container.querySelectorAll<HTMLElement>('[data-hexasync-node-id]'))
        .map(node => ({
          id: node.dataset.hexasyncNodeId,
          style: node.getAttribute('style'),
          ports: node.querySelectorAll('[data-hexasync-port-id]').length,
          resize: node.querySelectorAll('[data-hexasync-resize-handle]').length,
        }))).toEqual(baselineShell);
      expect(lifecycle.mock.calls.filter(([signal]) => (signal as Row).phase === 'mount'))
        .toHaveLength(8);
      for (const [signal] of lifecycle.mock.calls) {
        expect(Object.isFrozen(signal)).toBe(true);
        expect((signal as Row).context === delivered.contexts[0]
          || (signal as Row).context === delivered.contexts[1]).toBe(true);
      }
      const updatedDelivery = story110DeliveredScene();
      handle.update({
        scene: updatedDelivery.scene,
        workflow,
        designer: handle.getDesigner(),
        handlers,
        renderers: {},
        content,
      } as never);
      const updateSignals = lifecycle.mock.calls
        .filter(([signal]) => (signal as Row).phase === 'update');
      expect(updateSignals).toHaveLength(8);
      expect(updateSignals.every(([signal]) =>
        (signal as Row).context === updatedDelivery.contexts[0]
        || (signal as Row).context === updatedDelivery.contexts[1])).toBe(true);
      expect(lifecycle.mock.calls.filter(([signal]) => (signal as Row).phase === 'unmount'))
        .toHaveLength(0);
      handle.dispose();
      expect(lifecycle.mock.calls.filter(([signal]) => (signal as Row).phase === 'unmount'))
        .toHaveLength(8);
      baseline.dispose();
    },
  );

  it(
    '[P0] keeps the accessible fallback for missing, incompatible, and throwing registrations and emits each frozen diagnostic unchanged',
    async () => {
      const api = await loadApi();
      const noDeliveryReflection = vi.fn();
      const noDeliveryRegistry = new Proxy({}, {
        getOwnPropertyDescriptor: () => {
          noDeliveryReflection();
          throw new Error('no-delivery registry must remain untouched');
        },
      });
      const noDeliveryHandlers = defineWorkflowInteractionHandlers({});
      const noDeliveryHandle = api.createVanillaWorkflowRenderer(rendererOptions(
        document.createElement('main'),
        createFacade(noDeliveryHandlers),
        noDeliveryHandlers,
        { content: noDeliveryRegistry } as never,
      ));
      noDeliveryHandle.dispose();
      expect(noDeliveryReflection).not.toHaveBeenCalled();
      const delivered = story110DeliveredScene();
      const hostileSource = Object.defineProperty({}, 'label', {
        get: () => {
          throw new Error('fallback must not read borrowed source data');
        },
      });
      const oneNodeScene = {
        ...delivered.scene,
        nodes: [{ ...delivered.scene.nodes[0]!, sourceStep: hostileSource }],
      } as unknown as typeof scene;
      const accessorRead = vi.fn();
      const accessorContent = Object.defineProperty({}, 'story.card.slots', {
        enumerable: true,
        get: () => {
          accessorRead();
          throw new Error('content registry accessors must not run');
        },
      });
      const inheritedContent = Object.create({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vanilla',
          slots: { title: () => document.createElement('span') },
        },
      }) as Row;
      const reflectionReads = vi.fn();
      const reflectiveContent = new Proxy({}, {
        getOwnPropertyDescriptor: () => {
          reflectionReads();
          throw new Error('registry reflection failed');
        },
      });
      const registrationReflectionReads = vi.fn();
      const reflectiveRegistration = new Proxy({}, {
        getOwnPropertyDescriptor: () => {
          registrationReflectionReads();
          throw new Error('registration reflection failed');
        },
      });
      const slotReflectionReads = vi.fn();
      const reflectiveSlots = new Proxy({}, {
        getOwnPropertyDescriptor: () => {
          slotReflectionReads();
          throw new Error('slot reflection failed');
        },
      });
      const failures = [
        {
          reason: 'registration-missing',
          code: 'DESIGNER_CONTENT_REGISTRATION_MISSING',
          content: {},
        },
        {
          reason: 'registration-incompatible',
          code: 'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
          content: {
            'story.card.slots': { schemaVersion: 2, adapter: 'vanilla', slots: {} },
          },
        },
        {
          reason: 'registration-incompatible',
          code: 'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
          content: accessorContent,
        },
        {
          reason: 'registration-incompatible',
          code: 'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
          content: reflectiveContent,
        },
        {
          reason: 'registration-incompatible',
          code: 'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
          content: { 'story.card.slots': reflectiveRegistration },
        },
        {
          reason: 'registration-incompatible',
          code: 'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
          content: {
            'story.card.slots': {
              schemaVersion: 1,
              adapter: 'vanilla',
              slots: reflectiveSlots,
            },
          },
        },
        {
          reason: 'registration-missing',
          code: 'DESIGNER_CONTENT_REGISTRATION_MISSING',
          content: inheritedContent,
        },
        {
          reason: 'render-failed',
          code: 'DESIGNER_CONTENT_RENDER_FAILED',
          content: {
            'story.card.slots': {
              schemaVersion: 1,
              adapter: 'vanilla',
              slots: {
                'full-content': () => {
                  throw new Error('trusted vanilla content failed');
                },
              },
            },
          },
        },
      ] as const;

      for (const failure of failures) {
        const diagnosticHandler = vi.fn();
        const callback = vi.fn();
        const handlers = defineWorkflowInteractionHandlers({ diagnostic: diagnosticHandler });
        const container = document.createElement('main');
        const eventRecords: unknown[] = [];
        container.addEventListener('hexasync:workflow:diagnostic', event => {
          eventRecords.push(eventDetail(event));
        });
        const handle = api.createVanillaWorkflowRenderer(rendererOptions(
          container,
          createFacade(handlers),
          handlers,
          {
            scene: oneNodeScene,
            callbacks: { diagnostic: callback },
            content: failure.content,
          } as never,
        ));
        await vi.waitFor(() => {
          expect(diagnosticHandler.mock.calls.some(([context]) =>
            ((context as Row).diagnostic as Row).code === failure.code)).toBe(true);
        });
        const fallback = required<HTMLElement>(
          container,
          '[data-hexasync-node-id="step:start"] [data-hexasync-text-fallback]',
        );
        expect(fallback.textContent).toContain(startStep.label);
        expect(fallback.getAttribute('role')).toBe('group');
        expect(fallback.getAttribute('aria-label')).toBe('Start workflow step');
        const handlerContext = diagnosticHandler.mock.calls.find(([context]) =>
          ((context as Row).diagnostic as Row).code === failure.code)?.[0] as Row;
        const emitted = handlerContext.diagnostic as Row;
        const callbackContext = callback.mock.calls.find(([context]) =>
          ((context as Row).diagnostic as Row).code === failure.code)?.[0];
        const eventContext = eventRecords.find(context =>
          (((context as Row).diagnostic as Row).code === failure.code)) as Row;
        expect(emitted).toMatchObject({
          schemaVersion: 1,
          code: failure.code,
          severity: 'warning',
          phase: 'compatibility',
          workflowPath: ['workflow:fixture'],
          sourceStepIdentity: 'step:start',
          safeDetails: {
            contentKey: 'story.card.slots',
            slot: 'full-content',
            reason: failure.reason,
          },
        });
        expect(Object.isFrozen(emitted)).toBe(true);
        expect((callbackContext as Row).diagnostic).toBe(emitted);
        expect(eventContext.diagnostic).toBe(emitted);
        handle.dispose();
      }
      expect(accessorRead).not.toHaveBeenCalled();
      expect(reflectionReads).toHaveBeenCalledTimes(1);
      expect(registrationReflectionReads).toHaveBeenCalledTimes(1);
      expect(slotReflectionReads).toHaveBeenCalledTimes(1);
    },
  );

  it(
    '[P0] isolates structured failures, retains failed slots, and owns replacement disposables',
    async () => {
      const api = await loadApi();
      const delivered = story110DeliveredScene();
      const oneNodeScene = {
        ...delivered.scene,
        nodes: [delivered.scene.nodes[0]],
      } as unknown as typeof scene;
      const diagnosticHandler = vi.fn();
      const contentDiagnosticCalls = (): unknown[][] => diagnosticHandler.mock.calls.filter(
        ([context]) => ((context as Row).diagnostic as Row).code
          === 'DESIGNER_CONTENT_RENDER_FAILED',
      );
      const handlers = defineWorkflowInteractionHandlers({ diagnostic: diagnosticHandler });
      const designer = createFacade(handlers);
      const throwingTitle = vi.fn((input: Row) => {
        const partial = (input.document as Document).createElement('span');
        partial.dataset.failedPartial = '';
        (input.container as Element).append(partial);
        throw new Error('structured title failed');
      });
      const body = vi.fn((input: Row) => {
        const element = (input.document as Document).createElement('span');
        element.dataset.structuredBody = '';
        element.textContent = 'body survived';
        return element;
      });
      const disposers: Mock[] = [];
      const footer = vi.fn((input: Row) => {
        const marker = (input.document as Document).createElement('span');
        marker.dataset.structuredFooter = '';
        marker.textContent = 'footer survived';
        (input.container as Element).append(marker);
        const dispose = vi.fn();
        disposers.push(dispose);
        return { dispose };
      });
      const timeline: string[] = [];
      const oldLifecycle = vi.fn((signal: Row) => {
        timeline.push(`old:${String(signal.phase)}:${String(signal.slot)}`);
      });
      const nextLifecycle = vi.fn((signal: Row) => {
        timeline.push(`next:${String(signal.phase)}:${String(signal.slot)}`);
      });
      const content = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vanilla',
          slots: { title: throwingTitle, body, footer },
          onLifecycle: oldLifecycle,
        },
      };
      const container = document.createElement('main');
      const handle = api.createVanillaWorkflowRenderer(rendererOptions(
        container,
        designer,
        handlers,
        { scene: oneNodeScene, content } as never,
      ));
      await vi.waitFor(() => expect(contentDiagnosticCalls()).toHaveLength(1));
      expect(required<HTMLElement>(
        container,
        '[data-hexasync-content-slot="title"] [data-hexasync-text-fallback]',
      ).textContent).toContain(startStep.label);
      expect(container.querySelector('[data-failed-partial]')).toBeNull();
      expect(required<HTMLElement>(container, '[data-structured-body]').textContent)
        .toBe('body survived');
      expect(timeline).toContain('old:mount:body');
      expect(timeline).toContain('old:mount:footer');
      expect(timeline.some(entry => entry.endsWith(':title'))).toBe(false);
      const throwsAfterFailure = throwingTitle.mock.calls.length;
      const lifecycleAfterMount = timeline.length;

      handle.update({
        workflow,
        scene: oneNodeScene,
        designer,
        handlers,
        renderers: {},
        content,
      });
      expect(throwingTitle).toHaveBeenCalledTimes(throwsAfterFailure);
      expect(timeline).toHaveLength(lifecycleAfterMount);
      expect(contentDiagnosticCalls()).toHaveLength(1);
      expect(disposers[0]).toHaveBeenCalledTimes(1);
      expect(container.querySelector('[data-failed-partial]')).toBeNull();
      expect(timeline.some(entry => entry.endsWith(':title'))).toBe(false);

      const replacementContent = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vanilla',
          slots: {
            title: (input: Row) => {
              const element = (input.document as Document).createElement('span');
              element.dataset.replacementTitle = '';
              element.textContent = 'replacement';
              return element;
            },
            body,
            footer,
          },
          onLifecycle: nextLifecycle,
        },
      };
      handle.update({
        workflow,
        scene: oneNodeScene,
        designer,
        handlers,
        renderers: {},
        content: replacementContent,
      });
      expect(required<HTMLElement>(container, '[data-replacement-title]').textContent)
        .toBe('replacement');
      expect(disposers).toHaveLength(3);
      expect(disposers[1]).toHaveBeenCalledTimes(1);
      const oldUnmount = timeline.indexOf('old:unmount:body');
      const firstNextMount = timeline.findIndex(entry => entry.startsWith('next:mount:'));
      expect(oldUnmount).toBeGreaterThanOrEqual(0);
      expect(firstNextMount).toBeGreaterThan(oldUnmount);

      handle.dispose();
      expect(disposers[2]).toHaveBeenCalledTimes(1);
      expect(disposers.every(dispose => dispose.mock.calls.length === 1)).toBe(true);
    },
  );
});
