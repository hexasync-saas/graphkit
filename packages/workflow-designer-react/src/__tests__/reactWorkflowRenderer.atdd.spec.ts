// @vitest-environment jsdom
/// <reference lib="dom" />

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  act,
  createElement,
  createRef,
  StrictMode,
  Suspense,
  type ComponentType,
  type ForwardRefExoticComponent,
  type RefAttributes,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type * as XYFlow from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';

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
import {
  HOST_REGISTRATION_PROTOCOL_VERSION,
  createHostRegistrationRegistry,
} from '@beehexa/workflow-designer-model';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type NativeTestElement = Readonly<{
  dataset: Readonly<Record<string, string | undefined>>;
  style: Readonly<Record<string, string | undefined>>;
  getAttribute: (name: string) => string | null;
  querySelector: (selector: string) => NativeTestElement | null;
}>;
type NativeTestContainer = Readonly<{
  querySelectorAll: (selector: string) => ArrayLike<NativeTestElement>;
  querySelector: (selector: string) => NativeTestElement | null;
}>;
type ReactNodeProjection = XYFlow.Node<Row>;
type ReactEdgeProjection = XYFlow.Edge<Row>;
type FlowProps = XYFlow.ReactFlowProps<ReactNodeProjection, ReactEdgeProjection>;
type Projection = Readonly<{
  theme: ResolvedDesignerTheme;
  canvasStyle: Readonly<Record<string, string | number>>;
  nodes: readonly ReactNodeProjection[];
  edges: readonly ReactEdgeProjection[];
  nodeTypes: Readonly<Record<string, ComponentType>>;
  edgeTypes: Readonly<Record<string, ComponentType>>;
  diagnosticMarkers: readonly Row[];
}>;
type ReactWorkflowRendererRef = Readonly<{ getDesigner: () => WorkflowDesignerFacade }>;
type RendererComponent = ForwardRefExoticComponent<MutableRow & RefAttributes<ReactWorkflowRendererRef>>;
type PublicApi = Readonly<{
  ReactWorkflowRenderer: RendererComponent;
  projectWorkflowSceneToReactFlow: (input: Row) => Projection;
}>;

const flowCapture = vi.hoisted(() => ({ props: undefined as unknown }));

vi.mock('@xyflow/react', async (importOriginal) => {
  const actual = await importOriginal<typeof XYFlow>();
  // Dynamic because Vitest hoists this factory above this file's static React import.
  const react = await import('react');
  const ReactFlow = react.forwardRef<unknown, Record<string, unknown>>((props, _ref) => {
    flowCapture.props = props;
    return react.createElement('div', { 'data-testid': 'react-flow-stub' }, props.children as never);
  });
  const Handle = (props: Record<string, unknown>) => react.createElement('i', {
    'data-xyflow-handle-id': props.id,
    'data-position': props.position,
    'aria-label': props['aria-label'],
    style: props.style,
  });
  const NodeResizer = (props: Record<string, unknown>) => props.isVisible === true
    ? react.createElement('i', {
        'data-xyflow-resize-handle': '',
        'data-keep-aspect-ratio': String(props.keepAspectRatio),
        style: props.handleStyle,
      })
    : null;
  const BaseEdge = (props: Record<string, unknown>) => react.createElement('path', {
    d: props.path,
    style: props.style,
    markerStart: props.markerStart,
    markerEnd: props.markerEnd,
  });
  const EdgeText = (props: Record<string, unknown>) => react.createElement('g', null, [
    react.createElement('rect', { key: 'background', style: props.labelBgStyle }),
    react.createElement('text', {
      key: 'label',
      x: props.x,
      y: props.y,
      style: props.labelStyle,
    }, props.label as string | undefined),
  ]);
  const ViewportPortal = (props: Readonly<{ children?: unknown }>) =>
    react.createElement(react.Fragment, null, props.children as never);
  return { ...actual, BaseEdge, EdgeText, Handle, NodeResizer, ReactFlow, ViewportPortal };
});

interface FixtureStep extends WorkflowStep {
  readonly rendererKey: string;
  readonly label: string;
}

const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-react');
const publicEntry = resolve(packageRoot, 'src/index.ts');
const vuePublicEntry = resolve(process.cwd(), 'packages/workflow-designer-vue/src/index.ts');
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

// One controlled, renderer-neutral fixture is shared by the React and Vue pure projectors.
const scene = Object.freeze({
  theme: resolveBuiltInDesignerTheme('light'),
  workflowPath: Object.freeze(['workflow:fixture']),
  nodes: Object.freeze([
    Object.freeze({
      ...navigationNodes[0], sourceStep: startStep,
      classification: startNodeClassification,
      classificationTrace,
      designState: initialDesign.nodes['step:start'], content: unresolvedContent,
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
  preferences: Object.freeze({ reducedMotion: true, highContrast: true, pointer: 'fine' }),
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
const TrustedEdge: ComponentType<Row> = () => createElement('span', null, 'Trusted edge');

const loadApi = async (): Promise<PublicApi> => {
  expect(existsSync(publicEntry), 'Story 6.3 keeps one public React entrypoint').toBe(true);
  // Runtime import is intentional: RED tests must collect before the new exports exist.
  const value = await import(/* @vite-ignore */ pathToFileURL(publicEntry).href) as unknown as Row;
  expect(value.ReactWorkflowRenderer).toBeDefined();
  expect(value.projectWorkflowSceneToReactFlow).toBeTypeOf('function');
  return value as unknown as PublicApi;
};
const rendererProps = (
  designer: WorkflowDesignerFacade,
  handlers: WorkflowInteractionHandlers,
  extra: MutableRow = {},
): MutableRow => ({
  workflow,
  scene,
  designer,
  handlers,
  ...extra,
});
const currentFlowProps = (): FlowProps => {
  if (flowCapture.props === undefined) throw new Error('Expected ReactWorkflowRenderer to render ReactFlow');
  return flowCapture.props as FlowProps;
};
const mountRenderer = async (
  component: RendererComponent,
  props: MutableRow,
  strict = false,
): Promise<Readonly<{
  root: Root;
  ref: RefObject<ReactWorkflowRendererRef | null>;
  flow: () => FlowProps;
  container: Element;
}>> => {
  const browserDocument = (globalThis as unknown as {
    document: { createElement: (tagName: string) => unknown };
  }).document;
  const container = browserDocument.createElement('div') as Parameters<typeof createRoot>[0];
  const ref = createRef<ReactWorkflowRendererRef>();
  flowCapture.props = undefined;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(container);
  await act(async () => {
    const renderer = createElement(component, { ...props, ref });
    root.render(strict ? createElement(StrictMode, null, renderer) : renderer);
  });
  return { root, ref, flow: currentFlowProps, container: container as Element };
};
const unmountRenderer = async (root: Root): Promise<void> => {
  await act(async () => root.unmount());
};
const projectionInput = (designer: WorkflowDesignerFacade, extra: MutableRow = {}): Row => ({
  workflow,
  scene,
  availability: designer.getInteractionAvailability(),
  ...extra,
});
const frameworkNeutralProjection = (projection: Projection): Row => ({
  nodes: projection.nodes.map(({ type: _type, ...node }) => node),
  edges: projection.edges.map(({ type: _type, ...edge }) => edge),
});

describe('Story 6.3 — public React renderer contract', () => {
  it('accepts one controlled shared scene without taking renderer-owned workflow state (AC2, AC3)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const props = rendererProps(designer, handlers);
    const element = createElement(api.ReactWorkflowRenderer, props);
  
    expect(element.props.workflow).toBe(workflow);
    expect(element.props.scene).toBe(scene);
    expect(element.props.designer).toBe(designer);
    expect(element.props.handlers).toBe(handlers);
    const first = api.projectWorkflowSceneToReactFlow(projectionInput(designer));
    const movedScene = {
      ...scene,
      nodes: scene.nodes.map(node => node.id === 'step:start'
        ? { ...node, designState: { ...node.designState, position: { x: 144, y: 180 } } }
        : node),
    };
    const controlled = api.projectWorkflowSceneToReactFlow(projectionInput(designer, { scene: movedScene }));
    expect(first.nodes[0]?.position).toEqual({ x: 24, y: 40 });
    expect(controlled.nodes[0]?.position).toEqual({ x: 144, y: 180 });
    expect(first.nodes[0]?.position).toEqual({ x: 24, y: 40 });
  });

  it('forwards only getDesigner and calls onReady with the exact facade once after mount (AC2)', async () => {
    const api = await loadApi();
    const ready = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ ready });
    const designer = createFacade(handlers);
    const onReady = vi.fn();
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { onReady },
    ), true);
  
    expect(mounted.ref.current).not.toBeNull();
    expect(Object.keys(mounted.ref.current ?? {})).toEqual(['getDesigner']);
    expect(mounted.ref.current?.getDesigner()).toBe(designer);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith(designer);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(ready).toHaveBeenCalledWith({
      kind: 'ready', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
    });
    const marker = (mounted.container as unknown as NativeTestContainer)
      .querySelector('[data-hexasync-diagnostic-marker="missing-target"]');
    expect(marker).not.toBeNull();
    expect(marker?.getAttribute('role')).toBe('img');
    expect(marker?.getAttribute('aria-label')).toBe('Missing target step:absent');
    expect(marker?.getAttribute('data-source-port-id')).toBe('port:start:primary');
    expect(marker?.getAttribute('data-diagnostic-id')).toBe(diagnostic.id);
    expect(marker?.querySelector('line')?.getAttribute('x1')).toBe('204');
    expect(marker?.querySelector('line')?.getAttribute('x2')).toBe('252');
    await unmountRenderer(mounted.root);
  });

  it('projects collision-safe identities, ports, routes, accessibility, selection, styles, and crossings deterministically (AC3)', async () => {
    const api = await loadApi();
    const designer = createFacade();
    const input = projectionInput(designer);
    const first = api.projectWorkflowSceneToReactFlow(input);
  
    expect(api.projectWorkflowSceneToReactFlow(input)).toEqual(first);
    expect(first.theme).toBe(scene.theme);
    expect(first.canvasStyle.backgroundColor).toBe('#f7f8fb');
    expect(first.nodes).toEqual([
      expect.objectContaining({
        id: 'step:start', position: { x: 24, y: 40 }, width: 180, height: 84,
        selected: true, focusable: true, ariaLabel: 'Start workflow step',
        style: expect.objectContaining({ borderColor: '#2563eb', borderWidth: 2 }),
        data: expect.objectContaining({
          sourceStep: startStep, focused: true,
          ports: [
            expect.objectContaining({ id: 'port:start:primary', accessibleName: 'Start primary output' }),
            expect.objectContaining({ id: 'port:start:secondary', accessibleName: 'Start secondary output' }),
          ],
        }),
      }),
      expect.objectContaining({
        id: 'step:finish', position: { x: 360, y: 40 }, selected: false,
        focusable: true, ariaLabel: 'Finish workflow step',
      }),
    ]);
    expect(first.edges).toEqual([
      expect.objectContaining({
        id: primaryRoute.id, source: 'step:start', target: 'step:finish',
        sourceHandle: 'port:start:primary', targetHandle: 'port:finish:primary',
        label: 'Primary', ariaLabel: 'Primary route from Start to Finish',
        interactionWidth: 12,
        data: expect.objectContaining({
          points: routedPrimary.points, crossings: [crossing], crossingTreatment: 'bridge',
          label: primaryLabel,
        }),
      }),
      expect.objectContaining({
        id: secondaryRoute.id,
        sourceHandle: 'port:start:secondary', targetHandle: 'port:finish:secondary', label: 'Secondary',
      }),
    ]);
    expect(first.diagnosticMarkers).toEqual([missingTargetMarker]);
    const duplicateLocalIds = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
      scene: {
        ...scene,
        nodes: [scene.nodes[0], { ...scene.nodes[1], id: 'step:start', workflowPath: ['workflow:nested'] }],
        routes: [],
        selection: { nodes: [], routes: [] },
      },
    }));
    expect(duplicateLocalIds.nodes.map(node => node.id)).toEqual([
      JSON.stringify([['workflow:fixture'], 'step:start']),
      JSON.stringify([['workflow:nested'], 'step:start']),
    ]);
  });

  it('keeps reversed-side route endpoints and missing-target ports semantically source or target', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(createFacade(), {
      scene: {
        ...scene,
        nodes: scene.nodes.map(node => ({
          ...node,
          ports: node.id === 'step:start'
            ? [
                { ...node.ports[0]!, side: 'top' },
                { ...node.ports[1]!, side: 'left' },
                { ...node.ports[0]!, id: 'port:diagnostic', side: 'left' },
              ]
            : [{ ...node.ports[0]!, side: 'bottom' }, { ...node.ports[1]!, side: 'right' }],
        })),
        diagnosticMarkers: [{ ...missingTargetMarker, sourcePortId: 'port:diagnostic' }],
      },
    }));
    expect(projection.nodes.find(node => node.id === 'step:start')?.data.ports).toMatchObject([
      { id: 'port:start:primary', side: 'top', handleType: 'source' },
      { id: 'port:start:secondary', side: 'left', handleType: 'source' },
      { id: 'port:diagnostic', side: 'left', handleType: 'source' },
    ]);
    expect(projection.nodes.find(node => node.id === 'step:finish')?.data.ports).toMatchObject([
      { id: 'port:finish:primary', side: 'bottom', handleType: 'target' },
      { id: 'port:finish:secondary', side: 'right', handleType: 'target' },
    ]);
  });

  it('adopts one non-default compiled connection appearance in React Flow output', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(createFacade()));
    const edge = projection.edges.find(candidate => candidate.id === primaryRoute.id);
    const sourceNode = projection.nodes.find(candidate => candidate.id === 'step:start');
    const targetNode = projection.nodes.find(candidate => candidate.id === 'step:finish');
    const sourcePortStyles = sourceNode?.data.portStyles as Readonly<Record<string, unknown>> | undefined;
    const targetPortStyles = targetNode?.data.portStyles as Readonly<Record<string, unknown>> | undefined;

    expect(edge?.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeDasharray: '8 4 2 4',
    }));
    expect(edge?.markerStart).toEqual(expect.objectContaining({ color: '#1d4ed8' }));
    expect(edge?.markerEnd).toEqual(expect.objectContaining({ color: '#1d4ed8' }));
    expect(edge?.data?.connectionAppearance).toBe(primaryConnectionAppearance);
    expect(sourcePortStyles?.['port:start:primary']).toEqual(expect.objectContaining({
      backgroundColor: '#1d4ed8',
      borderRadius: '999px',
      width: 16,
      height: 8,
    }));
    expect(targetPortStyles?.['port:finish:primary']).toEqual(expect.objectContaining({
      backgroundColor: '#1d4ed8',
      clipPath: 'polygon(0 0,100% 50%,0 100%)',
    }));

    const fallback = projection.edgeTypes['__hexasync_edge_fallback__'];
    expect(fallback).toBeDefined();
    const markup = renderToStaticMarkup(createElement(fallback as ComponentType<Row>, {
      data: edge?.data,
      sourceX: 210,
      sourceY: 75,
      targetX: 390,
      targetY: 81,
      style: edge?.style,
    }));
    expect(markup).toContain('data-connection-path="smooth-step"');
    expect(markup).toContain('data-connection-stroke="dash-dot"');
    expect(markup).toContain('d="M 210 75');
    expect(markup).toContain('390 81"');
    expect(markup).toContain('x="282"');
    expect(markup).toContain('y="61"');
    expect(markup.match(/data-marker-form="open-chevron"/g)).toHaveLength(2);
    expect(markup.match(/data-crossing-treatment="bridge"/g)).toHaveLength(1);

    const secondaryEdge = projection.edges.find(candidate => candidate.id === secondaryRoute.id);
    expect(secondaryEdge?.markerStart).toBeUndefined();
    expect(secondaryEdge?.markerEnd).toEqual(expect.objectContaining({ color: '#94a3b8' }));
    expect(secondaryEdge?.data?.crossingTreatment).toBeUndefined();
    const secondaryMarkup = renderToStaticMarkup(createElement(fallback as ComponentType<Row>, {
      data: secondaryEdge?.data,
      sourceX: 204,
      sourceY: 99,
      targetX: 360,
      targetY: 99,
      style: secondaryEdge?.style,
    }));
    expect(secondaryMarkup).not.toContain('data-connection-marker="start"');
    expect(secondaryMarkup).toContain('data-connection-marker="end"');
    expect(secondaryMarkup).not.toContain('data-crossing-treatment');
  });

  it('forwards authoritative shape data and gates resize affordances by shape policy', async () => {
    const api = await loadApi();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const emittedResize = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeResize, designChange });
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
    };
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
      scene: shapedScene,
    }));

    expect(projection.nodes[0]).toEqual(expect.objectContaining({
      width: 160,
      height: 160,
      minWidth: 80,
      minHeight: 80,
      maxWidth: 160,
      maxHeight: 160,
      data: expect.objectContaining({ shape: equalAxisShape, resizable: true }),
    }));
    expect(projection.nodes[0]?.data.shape).toBe(equalAxisShape);
    expect(projection.nodes[1]?.data).toEqual(expect.objectContaining({
      shape: fixedNodeShape,
      resizable: false,
    }));

    const fallbackNode = projection.nodeTypes['__hexasync_text_fallback__'];
    expect(fallbackNode).toBeDefined();
    const fallbackMarkup = renderToStaticMarkup(createElement(fallbackNode as ComponentType<Row>, {
      data: projection.nodes[0]?.data,
    }));
    expect(fallbackMarkup).toContain('data-keep-aspect-ratio="true"');

    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: shapedScene, onNodeResize: emittedResize },
    ));
    const beforeFixedResize = designer.getCurrentDesign();
    mounted.flow().onNodesChange?.([{
      id: 'step:finish',
      type: 'dimensions',
      dimensions: { width: 300, height: 200 },
      resizing: false,
    }]);
    expect(designer.getCurrentDesign()).toBe(beforeFixedResize);
    expect(nodeResize).not.toHaveBeenCalled();
    expect(designChange).not.toHaveBeenCalled();
    expect(emittedResize).not.toHaveBeenCalled();
    mounted.flow().onNodesChange?.([{
      id: 'step:start',
      type: 'dimensions',
      dimensions: { width: 150, height: 90 },
      resizing: false,
    }]);
    await vi.waitFor(() => expect(nodeResize).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.size).toEqual({
      width: 150,
      height: 150,
    });
    expect(nodeResize.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'nodeResize',
      sourceWorkflow: workflow,
      sourceStep: startStep,
      designState: designer.getCurrentDesign(),
    }));
    expect(emittedResize).toHaveBeenCalledWith(nodeResize.mock.calls[0]?.[0]);
    expect(designChange).toHaveBeenCalledTimes(1);
    await unmountRenderer(mounted.root);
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
        ? { ...node, designState: undefined, shape: resizableNodeShape }
        : node),
    };
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: sparseScene },
    ));

    mounted.flow().onNodesChange?.([{
      id: 'step:start',
      type: 'dimensions',
      dimensions: { width: 200, height: 100 },
      resizing: false,
    }]);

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
    await unmountRenderer(mounted.root);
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
        ? { ...node, designState: undefined, shape: resizableNodeShape }
        : node),
    };
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: collisionScene },
    ));
    const beforeResize = designer.getCurrentDesign();

    mounted.flow().onNodesChange?.([{
      id: 'step:start',
      type: 'dimensions',
      dimensions: { width: 200, height: 100 },
      resizing: false,
    }]);

    expect(designer.getCurrentDesign()).toBe(beforeResize);
    expect(designer.getCurrentDesign().nodes['step:start']).toEqual({
      workflowPath: ['workflow:other'],
      nodeId: 'step:start',
      size: { width: 90, height: 90 },
    });
    expect(nodeResize).not.toHaveBeenCalled();
    expect(designChange).not.toHaveBeenCalled();
    await unmountRenderer(mounted.root);
  });

  it('projects light and dark scene snapshots into distinct native baseline styles before overrides', async () => {
    const api = await loadApi();
    const designer = createFacade();
    const unstyledScene = {
      ...scene,
      nodes: scene.nodes.map(node => ({ ...node, style: undefined })),
      routes: scene.routes.map(route => ({ ...route, style: undefined })),
    };
    const light = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
      scene: unstyledScene,
    }));
    const darkTheme = resolveBuiltInDesignerTheme('dark');
    const dark = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
      scene: { ...unstyledScene, theme: darkTheme },
    }));

    expect(light.theme).toBe(scene.theme);
    expect(dark.theme).toBe(darkTheme);
    expect(dark.canvasStyle).not.toEqual(light.canvasStyle);
    expect(dark.nodes[0]?.style).toEqual(expect.objectContaining({
      backgroundColor: '#1b2333',
      color: '#e5e7eb',
    }));
    expect(dark.edges[0]?.style).toEqual(expect.objectContaining({
      strokeWidth: 2,
    }));
    expect(dark.edges[0]?.style?.stroke).toBe('#1d4ed8');
    const explicit = api.projectWorkflowSceneToReactFlow(projectionInput(designer));
    expect(explicit.nodes[0]?.style).toEqual(expect.objectContaining({
      borderColor: '#2563eb',
      borderWidth: 2,
    }));
  });

  it('filters unsafe native instance styles, translates dashed routes, and preserves interaction precedence', async () => {
    const api = await loadApi();
    const designer = createFacade();
    const filteredScene = {
      ...scene,
      selection: { nodes: [], routes: [] },
      nodes: scene.nodes.map(node => node.id === 'step:start'
        ? {
            ...node,
            style: {
              borderColor: '#123456',
              backgroundColor: 'var(--unsafe)',
              background: 'url(https://example.invalid/a)',
              display: 'none',
              all: 'unset',
              color: 'rgb()',
              outline: '99px solid #000000',
            },
          }
        : node),
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            style: {
              stroke: '#123456',
              strokeWidth: 7,
              dashed: true,
              strokeDasharray: '6,,4',
              markerEnd: 'url(https://example.invalid/marker)',
              display: 'none',
              all: 'unset',
            },
          }
        : route),
    } as unknown as typeof scene;
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
      scene: filteredScene,
    }));
    expect(projection.nodes[0]?.style).toEqual(expect.objectContaining({
      backgroundColor: '#ffffff',
      borderColor: '#123456',
      color: '#0f172a',
    }));
    expect(projection.nodes[0]?.style).not.toHaveProperty('background');
    expect(projection.nodes[0]?.style).not.toHaveProperty('display');
    expect(projection.nodes[0]?.style).not.toHaveProperty('all');
    expect(projection.nodes[0]?.style).not.toHaveProperty('outline');
    expect(projection.edges[0]?.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeWidth: 7,
      strokeDasharray: '8 4 2 4',
    }));
    expect(projection.edges[0]?.style).not.toHaveProperty('markerEnd');
    expect(projection.edges[0]?.style).not.toHaveProperty('display');
    expect(projection.edges[0]?.style).not.toHaveProperty('all');
  });


  it('mounts exact dark canvas, node, edge, label, marker, port, and resize projections', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const darkScene = {
      ...scene,
      theme: resolveBuiltInDesignerTheme('dark'),
      nodes: scene.nodes.map(node => ({ ...node, style: undefined })),
      routes: scene.routes.map(route => ({ ...route, style: undefined })),
    };
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: darkScene },
    ));
    const flow = mounted.flow();
    const firstNode = flow.nodes?.[0];
    const firstEdge = flow.edges?.[0];
    const nodeData = firstNode?.data as Row;

    expect(flow.style).toEqual(expect.objectContaining({
      backgroundColor: '#0b1020',
      color: '#e5e7eb',
    }));
    expect(firstNode?.style).toEqual(expect.objectContaining({
      backgroundColor: '#1b2333',
      borderColor: '#334155',
      color: '#e5e7eb',
    }));
    expect(firstEdge?.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeWidth: 2,
      strokeDasharray: '8 4 2 4',
    }));
    expect(firstEdge?.labelStyle).toEqual(expect.objectContaining({
      fill: '#cbd5e1',
      color: '#cbd5e1',
    }));
    expect(firstEdge?.labelBgStyle).toEqual({ fill: '#1b2333' });
    expect(firstEdge?.markerStart).toEqual({ type: 'arrow', color: '#1d4ed8' });
    expect(firstEdge?.markerEnd).toEqual({ type: 'arrow', color: '#1d4ed8' });
    expect(nodeData.portStyle).toEqual({
      backgroundColor: '#1b2333',
      borderColor: '#64748b',
      borderStyle: 'solid',
      borderWidth: 1,
    });
    expect(nodeData.resizeHandleStyle).toEqual({
      backgroundColor: '#25304a',
      borderColor: '#94a3b8',
      borderStyle: 'solid',
      borderWidth: 1,
    });
    await unmountRenderer(mounted.root);
  });
  it('updates controlled fallback projections light to dark and back without stale theme values', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const unstyledScene = {
      ...scene,
      nodes: scene.nodes.map(node => ({ ...node, style: undefined })),
      routes: scene.routes.map(route => ({ ...route, style: undefined })),
    };
    const darkScene = { ...unstyledScene, theme: resolveBuiltInDesignerTheme('dark') };
    const mounted = await mountRenderer(
      api.ReactWorkflowRenderer,
      rendererProps(designer, handlers, { scene: unstyledScene }),
    );
    const lightFlow = mounted.flow();
    expect(lightFlow.style).toEqual(expect.objectContaining({ backgroundColor: '#f7f8fb' }));
    expect(lightFlow.nodes?.[1]?.type).toBe('__hexasync_text_fallback__');
    expect(lightFlow.nodes?.[1]?.data?.portStyle).toEqual(expect.objectContaining({
      backgroundColor: '#ffffff',
    }));
    expect(lightFlow.edges?.[0]?.style).toEqual(expect.objectContaining({ stroke: '#1d4ed8' }));

    await act(async () => {
      mounted.root.render(createElement(
        api.ReactWorkflowRenderer,
        rendererProps(designer, handlers, { scene: darkScene }),
      ));
    });
    const darkFlow = mounted.flow();
    expect(darkFlow.style).toEqual(expect.objectContaining({ backgroundColor: '#0b1020' }));
    expect(darkFlow.nodes?.[1]?.type).toBe('__hexasync_text_fallback__');
    expect(darkFlow.nodes?.[1]?.data?.portStyle).toEqual(expect.objectContaining({
      backgroundColor: '#1b2333',
    }));
    expect(darkFlow.edges?.[0]?.style).toEqual(expect.objectContaining({ stroke: '#1d4ed8' }));
    expect(darkFlow.edges?.[0]?.labelBgStyle).toEqual({ fill: '#1b2333' });

    await act(async () => {
      mounted.root.render(createElement(
        api.ReactWorkflowRenderer,
        rendererProps(designer, handlers, { scene: unstyledScene }),
      ));
    });
    const restoredFlow = mounted.flow();
    expect(restoredFlow.style).toEqual(expect.objectContaining({ backgroundColor: '#f7f8fb' }));
    expect(restoredFlow.nodes?.[1]?.data?.portStyle).toEqual(expect.objectContaining({
      backgroundColor: '#ffffff',
    }));
    expect(restoredFlow.edges?.[0]?.style).toEqual(expect.objectContaining({ stroke: '#1d4ed8' }));
    await unmountRenderer(mounted.root);
  });


  it('dispatches exact XYFlow click contexts and mirrors callbacks with native event identity (AC4)', async () => {
    const nodeClick = vi.fn();
    const nodeDoubleClick = vi.fn();
    const edgeClick = vi.fn();
    const diagnosticHandler = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({
      nodeClick, nodeDoubleClick, edgeClick, diagnostic: diagnosticHandler,
    });
    const designer = createFacade(handlers);
    const callbacks = {
      onNodeClick: vi.fn(),
      onNodeDoubleClick: vi.fn(),
      onEdgeClick: vi.fn(),
      onDiagnostic: vi.fn(),
      onError: vi.fn(),
    };
    const api = await loadApi();
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer, handlers, callbacks,
    ));
    const flow = mounted.flow();
    const projectedStart = flow.nodes?.[0];
    const projectedPrimary = flow.edges?.[0];
    expect(projectedStart).toBeDefined();
    expect(projectedPrimary).toBeDefined();
    const clickEvent = { type: 'click', token: 'click:1' };
    const doubleClickEvent = { type: 'dblclick', token: 'double:1' };
    const edgeEvent = { type: 'click', token: 'edge:1' };
  
    flow.onNodeClick?.(clickEvent as never, projectedStart as ReactNodeProjection);
    flow.onNodeDoubleClick?.(doubleClickEvent as never, projectedStart as ReactNodeProjection);
    flow.onEdgeClick?.(edgeEvent as never, projectedPrimary as ReactEdgeProjection);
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
    expect(callbacks.onNodeClick).toHaveBeenLastCalledWith(expectedClick);
    expect(callbacks.onNodeDoubleClick).toHaveBeenLastCalledWith(expectedDoubleClick);
    expect(callbacks.onEdgeClick).toHaveBeenLastCalledWith(expectedEdgeClick);
    expect(diagnosticHandler).toHaveBeenCalledWith({
      kind: 'diagnostic', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow, diagnostic,
    });
    expect(callbacks.onDiagnostic).toHaveBeenCalledWith(diagnosticHandler.mock.calls[0]?.[0]);
    const callbackFailure = new Error('host callback failed');
    callbacks.onNodeClick.mockImplementationOnce(() => { throw callbackFailure; });
    flow.onNodeClick?.({ type: 'click' } as never, projectedStart as ReactNodeProjection);
    await vi.waitFor(() => {
      expect(nodeClick).toHaveBeenCalledTimes(2);
      expect(callbacks.onError).toHaveBeenCalledWith(expect.objectContaining({
        kind: 'error', error: callbackFailure,
      }));
    });
    await unmountRenderer(mounted.root);
  
    const quietHandlers = defineWorkflowInteractionHandlers({});
    const quietDesigner = createFacade(quietHandlers);
    const quietBefore = quietDesigner.getCurrentDesign();
    const quiet = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(quietDesigner, quietHandlers));
    quiet.flow().onNodeClick?.(
      { type: 'click' } as never,
      quiet.flow().nodes?.[0] as ReactNodeProjection,
    );
    await act(async () => undefined);
    expect(quietDesigner.getCurrentDesign()).toBe(quietBefore);
    await unmountRenderer(quiet.root);
  });

  it('applies only terminal drag and resize updates and mirrors design/error callbacks (AC4)', async () => {
    const nodeDrag = vi.fn();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const failure = new Error('host click failed');
    const error = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({
      nodeDrag,
      nodeResize,
      designChange,
      edgeClick: () => { throw failure; },
      error,
    });
    const designer = createFacade(handlers);
    const callbacks = {
      onNodeDrag: vi.fn(), onNodeResize: vi.fn(), onDesignChange: vi.fn(), onError: vi.fn(),
    };
    const api = await loadApi();
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer, handlers, callbacks,
    ));
    const flow = mounted.flow();
    const projectedStart = flow.nodes?.[0] as ReactNodeProjection;
    const projectedPrimary = flow.edges?.[0] as ReactEdgeProjection;
    const dragEvent = { type: 'pointerup', token: 'drag:1' };
  
    flow.onNodeDrag?.(dragEvent as never, { ...projectedStart, position: { x: 80, y: 96 } }, []);
    expect(nodeDrag).not.toHaveBeenCalled();
    flow.onNodeDragStop?.(
      dragEvent as never,
      { ...projectedStart, position: { x: 96, y: 128 } },
      [{ ...projectedStart, position: { x: 96, y: 128 } }],
    );
    await vi.waitFor(() => expect(nodeDrag).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.position).toEqual({ x: 96, y: 128 });
    expect(nodeDrag.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'nodeDrag', sourceWorkflow: workflow, sourceStep: startStep,
      nativeEvent: dragEvent, designState: designer.getCurrentDesign(),
    }));
    expect(callbacks.onNodeDrag).toHaveBeenCalledWith(nodeDrag.mock.calls[0]?.[0]);
  
    flow.onNodesChange?.([{
      id: 'step:start', type: 'dimensions', dimensions: { width: 220, height: 110 }, resizing: true,
    }]);
    expect(nodeResize).not.toHaveBeenCalled();
    flow.onNodesChange?.([{
      id: 'step:start', type: 'dimensions', dimensions: { width: 220, height: 110 }, resizing: false,
    }]);
    await vi.waitFor(() => expect(nodeResize).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.size).toEqual({ width: 220, height: 110 });
    expect(callbacks.onNodeResize).toHaveBeenCalledWith(nodeResize.mock.calls[0]?.[0]);
    expect(designChange).toHaveBeenCalledTimes(2);
    expect(callbacks.onDesignChange).toHaveBeenCalledTimes(2);
  
    flow.onEdgeClick?.({ type: 'click' } as never, projectedPrimary);
    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    expect(error.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'error', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
      error: expect.objectContaining({ name: 'WorkflowInteractionHandlerError', cause: failure }),
    }));
    expect(callbacks.onError).toHaveBeenCalledWith(error.mock.calls[0]?.[0]);
    await unmountRenderer(mounted.root);
  });

  it('uses facade availability as the sole drag and resize affordance authority (AC3, AC4)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({ nodeDrag: vi.fn(), nodeResize: vi.fn() });
    const editableDesigner = createFacade(handlers, true);
    const readOnlyDesigner = createFacade(handlers, false);
    const editable = api.projectWorkflowSceneToReactFlow(projectionInput(editableDesigner));
    const readOnly = api.projectWorkflowSceneToReactFlow(projectionInput(readOnlyDesigner));
  
    expect(editableDesigner.getInteractionAvailability()).toEqual(expect.objectContaining({
      nodeDrag: expect.objectContaining({ enabled: true, notifiesHost: true }),
      nodeResize: expect.objectContaining({ enabled: true, notifiesHost: true }),
    }));
    expect(editable.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'step:start', draggable: true }),
    ]));
    expect(readOnlyDesigner.getInteractionAvailability()).toEqual(expect.objectContaining({
      nodeDrag: expect.objectContaining({ enabled: false, notifiesHost: true }),
      nodeResize: expect.objectContaining({ enabled: false, notifiesHost: true }),
    }));
    expect(readOnly.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'step:start', draggable: false }),
    ]));
    expect(editable.nodes[0]?.data).toEqual(expect.objectContaining({ resizable: true }));
    expect(readOnly.nodes[0]?.data).toEqual(expect.objectContaining({ resizable: false }));

    let currentAvailability = editableDesigner.getInteractionAvailability();
    const mutableDesigner: WorkflowDesignerFacade = {
      ...editableDesigner,
      getInteractionAvailability: () => currentAvailability,
    };
    const mounted = await mountRenderer(
      api.ReactWorkflowRenderer,
      rendererProps(mutableDesigner, handlers),
    );
    expect(mounted.flow().nodes?.[0]).toEqual(expect.objectContaining({
      draggable: true,
      data: expect.objectContaining({ resizable: true }),
    }));
    currentAvailability = readOnlyDesigner.getInteractionAvailability();
    await act(async () => {
      mounted.root.render(createElement(
        api.ReactWorkflowRenderer,
        rendererProps(mutableDesigner, handlers),
      ));
    });
    expect(mounted.flow().nodes?.[0]).toEqual(expect.objectContaining({
      draggable: false,
      data: expect.objectContaining({ resizable: false }),
    }));
    await unmountRenderer(mounted.root);
  });

  it('publishes cached getter aliases only after a concurrent candidate commits', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const container = document.createElement('div');
    const root = createRoot(container);
    const pending = new Promise<never>(() => {});
    let blocked = false;
    const Gate = (): null => {
      if (blocked) throw pending;
      return null;
    };
    const initialDiagnostic = vi.fn();
    const candidateDiagnostic = vi.fn();
    const candidateClassification = Object.freeze({
      ...scene.nodes[0]!.classification,
      styleKey: 'candidate-style',
    });
    const candidateDesign = Object.freeze({
      ...scene.nodes[0]!.designState!,
      contentKey: 'candidate-content',
    });
    const candidateSourceRoute = Object.freeze({
      ...scene.routes[0]!.sourceRoute,
      id: 'candidate-source-route',
    });
    const candidateScene = {
      ...scene,
      nodes: scene.nodes.map((node, index) => index === 0
        ? { ...node, classification: candidateClassification, designState: candidateDesign }
        : node),
      routes: scene.routes.map((route, index) => index === 0
        ? { ...route, sourceRoute: candidateSourceRoute }
        : route),
    } as typeof scene;
    const view = (nextScene: typeof scene, onDiagnostic: (value: unknown) => void) =>
      createElement(Suspense, { fallback: createElement('span', null, 'suspended') },
        createElement(api.ReactWorkflowRenderer, rendererProps(designer, handlers, { scene: nextScene, onDiagnostic })),
        createElement(Gate));

    flowCapture.props = undefined;
    await act(async () => root.render(view(scene, initialDiagnostic)));
    const committedNode = currentFlowProps().nodes![0] as ReactNodeProjection;
    const committedEdge = currentFlowProps().edges![0]!;
    const originalClassification = committedNode.data.classification;
    const originalDesign = committedNode.data.designState;
    const originalDiagnostic = committedNode.data.onContentDiagnostic;
    const originalSourceRoute = committedEdge.data?.sourceRoute;

    blocked = true;
    await act(async () => {
      flushSync(() => root.render(view(candidateScene, candidateDiagnostic)));
    });
    expect(committedNode.data.classification).toBe(originalClassification);
    expect(committedNode.data.designState).toBe(originalDesign);
    expect(committedNode.data.onContentDiagnostic).toBe(originalDiagnostic);
    expect(committedEdge.data?.sourceRoute).toBe(originalSourceRoute);

    blocked = false;
    await act(async () => root.render(view(candidateScene, candidateDiagnostic)));
    const committedCandidateNode = currentFlowProps().nodes![0] as ReactNodeProjection;
    const committedCandidateEdge = currentFlowProps().edges![0]!;
    expect(committedCandidateNode).not.toBe(committedNode);
    expect(committedCandidateNode.data).not.toBe(committedNode.data);
    expect(committedCandidateEdge).not.toBe(committedEdge);
    expect(committedCandidateEdge.data).not.toBe(committedEdge.data);
    expect(committedCandidateNode.data.classification).toBe(candidateClassification);
    expect(committedCandidateNode.data.designState).toBe(candidateDesign);
    expect(committedCandidateNode.data.onContentDiagnostic).not.toBe(originalDiagnostic);
    expect(committedCandidateEdge.data?.sourceRoute).toBe(candidateSourceRoute);
    await act(async () => root.unmount());
  });

  it('keeps node content on the accessible fallback until semantic delivery is adapter-mounted (AC5)', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(createFacade(), {
      scene: {
        ...scene,
        routes: [
          { ...scene.routes[0], componentKey: 'trusted.edge' },
          { ...scene.routes[1], componentKey: 'untrusted.edge' },
        ],
        selection: {
          ...scene.selection,
          focus: { kind: 'route', workflowPath: ['workflow:fixture'], id: primaryRoute.id },
        },
      },
      edgeComponents: { 'trusted.edge': TrustedEdge },
    }));
    const trusted = projection.nodes.find(node => node.id === 'step:start');
    const unknown = projection.nodes.find(node => node.id === 'step:finish');
  
    expect(projection.nodeTypes).not.toHaveProperty('trusted.start');
    expect(trusted?.type).toBe('__hexasync_text_fallback__');
    expect(unknown?.type).toBe('__hexasync_text_fallback__');
    expect(unknown?.data).toEqual(expect.objectContaining({
      fallbackText: navigationNodes[1]!.visualLabel,
      accessibleName: 'Finish workflow step',
    }));
    expect(projection.nodeTypes).not.toHaveProperty(finishStep.rendererKey);
    const fallback = projection.nodeTypes['__hexasync_text_fallback__'];
    expect(fallback).toBeDefined();
    const markup = renderToStaticMarkup(createElement(fallback as ComponentType<Row>, {
      data: unknown?.data,
    }));
    expect(markup).toContain('>Finish<');
    expect(markup).not.toContain('<script>');
    expect(markup).not.toContain('steal()');
    expect(markup).toContain('data-xyflow-handle-id="port:finish:primary"');
    expect(markup).toContain('data-xyflow-handle-id="port:finish:secondary"');
    expect(markup).toContain('data-xyflow-resize-handle');
    expect(markup).toContain('background-color:#ffffff');
    expect(markup).toContain('border-color:#94a3b8');
    expect(projection.edgeTypes['trusted.edge']).toBe(TrustedEdge);
    expect(projection.edges[0]).toEqual(expect.objectContaining({
      type: 'trusted.edge', data: expect.objectContaining({ focused: true }),
    }));
    expect(projection.edges[1]?.type).toBe('__hexasync_edge_fallback__');
    expect(projection.edgeTypes).not.toHaveProperty('untrusted.edge');
    const fallbackEdge = projection.edgeTypes['__hexasync_edge_fallback__'];
    expect(fallbackEdge).toBeDefined();
    const projectedFallbackEdge = projection.edges[1];
    const edgeMarkup = renderToStaticMarkup(createElement(fallbackEdge as ComponentType<Row>, {
      data: projectedFallbackEdge?.data,
      sourceX: 204,
      sourceY: 99,
      targetX: 360,
      targetY: 99,
      style: projectedFallbackEdge?.style,
      labelStyle: projectedFallbackEdge?.labelStyle,
      labelBgStyle: projectedFallbackEdge?.labelBgStyle,
    }));
    expect(edgeMarkup).toContain('stroke:#94a3b8');
    expect(edgeMarkup).toContain('fill:#334155');
    expect(edgeMarkup).toContain('fill:#ffffff');
    expect(edgeMarkup).toContain('data-marker-form="closed-triangle"');
    expect(readFileSync(publicEntry, 'utf8')).not.toMatch(/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|eval\s*\(|new\s+Function|import\s*\(\s*(?!['"])/);
  });

  it('mounts dark fallback node and edge primitives with exact themed native props', async () => {
    const api = await loadApi();
    const darkProjection = api.projectWorkflowSceneToReactFlow(projectionInput(createFacade(), {
      scene: {
        ...scene,
        theme: resolveBuiltInDesignerTheme('dark'),
        nodes: scene.nodes.map(node => ({
          ...node,
          style: undefined,
          ports: node.id === 'step:finish'
            ? node.ports.map((port, index) => ({
                ...port,
                side: index === 0 ? 'top' as const : 'bottom' as const,
              }))
            : node.ports,
        })),
        routes: scene.routes.map(route => ({
          ...route,
          style: undefined,
          componentKey: 'untrusted.edge',
        })),
        selection: { nodes: [], routes: [] },
      },
    }));
    const fallbackNode = darkProjection.nodeTypes['__hexasync_text_fallback__'];
    const fallbackEdge = darkProjection.edgeTypes['__hexasync_edge_fallback__'];
    const node = darkProjection.nodes.find(candidate => candidate.id === 'step:finish');
    const edge = darkProjection.edges[0];
    expect(fallbackNode).toBeDefined();
    expect(fallbackEdge).toBeDefined();
    const browserGlobals: unknown = globalThis;
    if (
      typeof browserGlobals !== 'object'
      || browserGlobals === null
      || !('document' in browserGlobals)
      || typeof browserGlobals.document !== 'object'
      || browserGlobals.document === null
      || !('createElement' in browserGlobals.document)
      || typeof browserGlobals.document.createElement !== 'function'
    ) {
      throw new TypeError('Expected the jsdom test environment to provide document.createElement.');
    }
    const rootContainer = browserGlobals.document.createElement('div') as Parameters<typeof createRoot>[0];
    const container = rootContainer as unknown as NativeTestContainer;
    const root = createRoot(rootContainer);
    await act(async () => {
      root.render(createElement('div', null, [
        createElement(fallbackNode as ComponentType<Row>, {
          key: 'node',
          data: node?.data,
        }),
        createElement('svg', { key: 'edge' }, createElement(fallbackEdge as ComponentType<Row>, {
          data: edge?.data,
          sourceX: 204,
          sourceY: 69,
          targetX: 360,
          targetY: 69,
          style: edge?.style,
          labelStyle: edge?.labelStyle,
          labelBgStyle: edge?.labelBgStyle,
          markerEnd: 'url(#dark-marker)',
        })),
      ]));
    });
    const handles = Array.from(container.querySelectorAll('[data-xyflow-handle-id]'));
    expect(handles.map(handle => handle.dataset.xyflowHandleId)).toEqual([
      'port:finish:primary',
      'port:finish:secondary',
    ]);
    expect(handles[0]?.style.backgroundColor).toBe('rgb(29, 78, 216)');
    expect(handles[0]?.style.borderColor).toBe('rgb(29, 78, 216)');
    expect(handles[0]?.style.clipPath).toBe('polygon(0 0,100% 50%,0 100%)');
    expect(handles[0]?.style.left).toBe('35%');
    expect(handles[1]?.style.left).toBe('70%');
    expect(handles[0]?.dataset.position).toBe('top');
    expect(handles[1]?.dataset.position).toBe('bottom');
    const resize = container.querySelector('[data-xyflow-resize-handle]');
    expect(resize?.style.backgroundColor).toBe('rgb(37, 48, 74)');
    expect(resize?.style.borderColor).toBe('rgb(148, 163, 184)');
    const path = container.querySelector('svg path');
    expect(path?.getAttribute('style')).toContain('stroke: #1d4ed8');
    expect(path?.getAttribute('style')).toContain('stroke-width: 2');
    expect(path?.getAttribute('style')).toContain('stroke-dasharray: 8 4 2 4');
    expect(path?.getAttribute('marker-end')).toBeNull();
    expect(container.querySelectorAll('[data-connection-marker]')).toHaveLength(2);
    const label = container.querySelector('svg text');
    const labelBackground = container.querySelector('svg rect');
    expect(label?.getAttribute('style')).toContain('fill: #cbd5e1');
    expect(labelBackground?.getAttribute('style')).toContain('fill: #1b2333');
    await unmountRenderer(root);
  });

  it('preserves caller-owned sources and unmounts without disposing host-owned collaborators (AC2, AC5)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const realDesigner = createFacade(handlers);
    const dispose = vi.fn();
    const designer: WorkflowDesignerFacade = {
      getCurrentDesign: realDesigner.getCurrentDesign,
      applyDesign: realDesigner.applyDesign,
      resetDesign: realDesigner.resetDesign,
      relayout: realDesigner.relayout,
      focus: realDesigner.focus,
      navigate: realDesigner.navigate,
      getInteractionAvailability: realDesigner.getInteractionAvailability,
      dispose,
    };
    const before = JSON.stringify({ workflow, scene });
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(designer));
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(designer, handlers));
  
    expect(JSON.stringify({ workflow, scene })).toBe(before);
    expect(workflow.steps[0]).toBe(startStep);
    expect(projection.nodes[0]?.data.sourceStep).toBe(startStep);
    expect(projection.nodes[0]?.data.classification).toBe(scene.nodes[0]?.classification);
    expect(projection.nodes[1]?.data.classification).toBe(scene.nodes[1]?.classification);
    expect(projection.nodes[0]?.data.classification)
      .not.toBe(projection.nodes[1]?.data.classification);
    expect(Object.isFrozen(startStep)).toBe(false);
    expect(Object.isExtensible(startStep)).toBe(true);
    await unmountRenderer(mounted.root);
    expect(JSON.stringify({ workflow, scene })).toBe(before);
    expect(dispose).not.toHaveBeenCalled();
    expect(designer.getCurrentDesign()).toEqual(initialDesign);
    const source = readFileSync(publicEntry, 'utf8');
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|\.save\s*\(|\.persist\s*\(|condition\s*\(/i);
    expect(source).not.toMatch(/designer\.dispose\s*\(|handlers\.dispose\s*\(/);
  });

  it('matches the Vue public pure projection for the same renderer-neutral scene (AC3, AC6)', async () => {
    const reactApi = await loadApi();
    expect(existsSync(vuePublicEntry), 'Parity compares only the Vue package public pure projector').toBe(true);
    // Dynamic keeps the React package test free of a compile-time Vue dependency; parity uses its public entry only.
    const vueApi = await import(/* @vite-ignore */ pathToFileURL(vuePublicEntry).href) as unknown as Row;
    expect(vueApi.projectWorkflowSceneToVueFlow).toBeTypeOf('function');
    const designer = createFacade();
    const input = projectionInput(designer, { edgeComponents: {} });
    const reactProjection = reactApi.projectWorkflowSceneToReactFlow(input);
    const vueProjection = (vueApi.projectWorkflowSceneToVueFlow as (value: Row) => Projection)(input);
  
    expect(frameworkNeutralProjection(reactProjection)).toEqual(frameworkNeutralProjection(vueProjection));
    expect(designer.getCurrentDesign()).toEqual(initialDesign);
    expect(Object.keys(designer).sort()).toEqual([
      'applyDesign', 'dispose', 'focus', 'getCurrentDesign',
      'getInteractionAvailability', 'navigate', 'relayout', 'resetDesign',
    ]);
  });

  it('builds ESM and declarations with external framework peers (AC6)', () => {
    execFileSync('yarn', [
      'workspaces', 'foreach', '-A', '--topological',
      '--include', '@beehexa/workflow-designer-model',
      '--include', '@beehexa/workflow-designer-profile',
      '--include', '@beehexa/workflow-designer-core',
      '--include', '@beehexa/workflow-designer-react',
      'run', 'build',
    ], { cwd: process.cwd(), stdio: 'pipe' });
  
    const builtEntry = resolve(packageRoot, 'dist/index.js');
    const declarationEntry = resolve(packageRoot, 'dist/index.d.ts');
    expect(existsSync(builtEntry)).toBe(true);
    expect(existsSync(declarationEntry)).toBe(true);
    const builtSource = readFileSync(builtEntry, 'utf8');
    expect(builtSource).toMatch(/from\s+['"]react['"]/);
    expect(builtSource).toMatch(/from\s+['"]@xyflow\/react['"]/);
    expect(builtSource).not.toMatch(/node_modules\/(?:react|react-dom|@xyflow\/react)/);
  }, 60_000);

  it('withdraws mounted business actions when the public lease is revoked and cleans its subscription', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const actionScene = {
      ...scene,
      nodes: scene.nodes.map((node, index) => ({
        ...node,
        shape: index === 0 ? resizableNodeShape : fixedNodeShape,
      })),
    };
    const registry = createHostRegistrationRegistry<Row>();
    const ownership = registry.register({
      hostId: 'react-renderer-test',
      routeId: '/workflow/fixture',
      protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
      adapter: {
        id: 'react-renderer-adapter',
        protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
        capabilities: ['workflow.inspect'],
        handshake: async () => ({
          hostId: 'react-renderer-test',
          routeId: '/workflow/fixture',
          adapterId: 'react-renderer-adapter',
          protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
        }),
      },
      businessActions: [{
        id: 'inspect',
        label: 'Inspect workflow',
        requiredCapability: 'workflow.inspect',
        handler: vi.fn(),
      }],
    });
    expect(ownership.ok).toBe(true);
    if (!ownership.ok) throw new Error(ownership.diagnostic.code);
    const activation = await registry.activate({
      hostId: 'react-renderer-test',
      routeId: '/workflow/fixture',
      adapterId: 'react-renderer-adapter',
      protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
    });
    expect(activation.ok).toBe(true);
    if (!activation.ok) throw new Error(activation.diagnostic.code);

    let activeSubscriptions = 0;
    const hostRegistration = {
      isActive: activation.lease.isActive,
      getBusinessActions: activation.lease.getBusinessActions,
      subscribe: (listener: () => void) => {
        activeSubscriptions += 1;
        const subscription = activation.lease.subscribe(listener);
        let disposed = false;
        return {
          dispose: () => {
            if (disposed) return;
            disposed = true;
            activeSubscriptions -= 1;
            subscription.dispose();
          },
        };
      },
      dispose: activation.lease.dispose,
    };
    const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: actionScene, hostRegistration },
    ));
    expect(activeSubscriptions).toBe(1);

    const nodeContainer = document.createElement('div');
    const nodeRoot = createRoot(nodeContainer);
    const renderProjectedNode = async (): Promise<void> => {
      const flow = mounted.flow();
      const node = flow.nodes![0]!;
      const component = flow.nodeTypes![String(node.type)] as ComponentType<{ data: Row }>;
      await act(async () => nodeRoot.render(createElement(component, { data: node.data })));
    };
    await renderProjectedNode();
    expect(nodeContainer.querySelector('[data-hexasync-business-actions] button')?.textContent)
      .toBe('Inspect workflow');

    await act(async () => ownership.registration.dispose());
    await renderProjectedNode();
    expect(nodeContainer.querySelector('[data-hexasync-business-actions]')).toBeNull();

    await act(async () => nodeRoot.unmount());
    await unmountRenderer(mounted.root);
    expect(activeSubscriptions).toBe(0);
    registry.dispose();
  });

  it('packs and typechecks a clean React consumer using only public APIs (AC6)', () => {
    const consumerRoot = mkdtempSync(resolve(tmpdir(), 'hexasync-react-consumer-'));
    const modelArchive = resolve(consumerRoot, 'model.tgz');
    const profileArchive = resolve(consumerRoot, 'profile.tgz');
    const coreArchive = resolve(consumerRoot, 'core.tgz');
    const reactArchive = resolve(consumerRoot, 'react-renderer.tgz');
    try {
      execFileSync('yarn', [
        'workspaces', 'foreach', '-A', '--topological',
        '--include', '@beehexa/workflow-designer-model',
        '--include', '@beehexa/workflow-designer-profile',
        '--include', '@beehexa/workflow-designer-core',
        '--include', '@beehexa/workflow-designer-react',
        'run', 'build',
      ], { cwd: process.cwd(), stdio: 'pipe' });
      for (const [workspace, archive] of [
        ['@beehexa/workflow-designer-model', modelArchive],
        ['@beehexa/workflow-designer-profile', profileArchive],
        ['@beehexa/workflow-designer-core', coreArchive],
        ['@beehexa/workflow-designer-react', reactArchive],
      ] as const) {
        execFileSync('yarn', ['workspace', workspace, 'pack', '--out', archive], {
          cwd: process.cwd(), stdio: 'pipe',
        });
      }
      writeFileSync(resolve(consumerRoot, 'package.json'), JSON.stringify({
        name: 'clean-react-renderer-consumer', private: true, type: 'module',
        dependencies: {
          '@beehexa/workflow-designer-model': 'file:./model.tgz',
          '@beehexa/workflow-designer-profile': 'file:./profile.tgz',
          '@beehexa/workflow-designer-core': 'file:./core.tgz',
          '@beehexa/workflow-designer-react': 'file:./react-renderer.tgz',
          '@xyflow/react': `file:${resolve(process.cwd(), 'node_modules/@xyflow/react')}`,
          react: `file:${resolve(process.cwd(), 'node_modules/react')}`,
          'react-dom': `file:${resolve(process.cwd(), 'node_modules/react-dom')}`,
          '@types/react': `file:${resolve(process.cwd(), 'node_modules/@types/react')}`,
          '@types/react-dom': `file:${resolve(process.cwd(), 'node_modules/@types/react-dom')}`,
        },
      }));
      execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
        cwd: consumerRoot, stdio: 'pipe',
      });
      writeFileSync(resolve(consumerRoot, 'consumer.ts'), `
        import { createElement, createRef } from 'react';
        import type {
          WorkflowDefinition,
          WorkflowDesignerFacade,
          WorkflowInteractionHandlers,
          WorkflowRendererScene,
        } from '@beehexa/workflow-designer-core';
        import {
          ReactWorkflowRenderer,
          projectWorkflowSceneToReactFlow,
          type ReactWorkflowRendererProps,
          type ReactWorkflowRendererRef,
          type ReactWorkflowContentRegistry,
        } from '@beehexa/workflow-designer-react';
  
        declare const workflow: WorkflowDefinition;
        declare const scene: WorkflowRendererScene;
        declare const designer: WorkflowDesignerFacade;
        declare const handlers: WorkflowInteractionHandlers;
        declare const content: ReactWorkflowContentRegistry;
        const props: ReactWorkflowRendererProps = { workflow, scene, designer, handlers, content };
        const ref = createRef<ReactWorkflowRendererRef>();
        const element = createElement(ReactWorkflowRenderer, { ...props, ref });
        const projection = projectWorkflowSceneToReactFlow({
          workflow,
          scene,
          availability: designer.getInteractionAvailability(),
          content,
        });
        const exactDesigner: WorkflowDesignerFacade | undefined = ref.current?.getDesigner();
        void [element, projection, exactDesigner];
      `);
      execFileSync(process.execPath, [
        resolve(process.cwd(), 'node_modules/typescript/bin/tsc'),
        '--strict', '--skipLibCheck', '--target', 'ESNext',
        '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
        '--outDir', resolve(consumerRoot, 'build'), resolve(consumerRoot, 'consumer.ts'),
      ], { cwd: consumerRoot, stdio: 'pipe' });
      const imported = JSON.parse(execFileSync(process.execPath, [
        '--input-type=module',
        '--eval',
        `
          const api = await import('@beehexa/workflow-designer-react');
          process.stdout.write(JSON.stringify({
            component: typeof api.ReactWorkflowRenderer === 'object',
            projection: typeof api.projectWorkflowSceneToReactFlow === 'function',
          }));
        `,
      ], { cwd: consumerRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
      expect(imported).toEqual({ component: true, projection: true });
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
    const shape = (('shape' in node ? node.shape : undefined)
      ?? (index === 0 ? resizableNodeShape : fixedNodeShape)) as
      typeof resizableNodeShape | typeof fixedNodeShape;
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
) =>
  (props: Row) => {
    calls(slot, props.context);
    return createElement('span', { 'data-story-110-slot': slot }, slot);
  };

describe('Story 1.10 — React registered semantic content', () => {
  it(
    '[P0] mounts full and standard-slot registrations with exact context, stable shell geometry, and mount/update/unmount signals',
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
      const suppressedTitle = vi.fn(() => createElement('span', null, 'not mounted'));
      const content = new Proxy({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'react',
          slots: structuredSlots,
          onLifecycle: lifecycle,
        },
        'story.card.full': {
          schemaVersion: 1,
          adapter: 'react',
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
      const designer = createFacade();
      const baseline = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
        scene: delivered.scene,
      }));
      const projection = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
        scene: delivered.scene,
        content,
      }));
      expect(unrelatedReflection).not.toHaveBeenCalled();

      expect(projection.nodes.map(node => ({
        position: node.position,
        width: node.width,
        height: node.height,
        style: node.style,
      }))).toEqual(baseline.nodes.map(node => ({
        position: node.position,
        width: node.width,
        height: node.height,
        style: node.style,
      })));
      expect((projection.nodes[0]?.data as Row).contentContext).toBe(delivered.contexts[0]);
      expect((projection.nodes[1]?.data as Row).contentContext).toBe(delivered.contexts[1]);
      expect(((projection.nodes[0]?.data as Row).contentContext as Row).sourceStep).toBe(startStep);
      expect(((projection.nodes[1]?.data as Row).contentContext as Row).sourceStep).toBe(finishStep);

      const containers = [document.createElement('div'), document.createElement('div')];
      const roots = containers.map(container => createRoot(container));
      await act(async () => {
        for (const [index, root] of roots.entries()) {
          const node = projection.nodes[index]!;
          const component = projection.nodeTypes[String(node.type)] as ComponentType<{
            data: Row;
          }>;
          root.render(createElement(
            StrictMode,
            null,
            createElement(component, { data: node.data }),
          ));
        }
      });
      expect(Array.from(containers[0]!.querySelectorAll('[data-story-110-slot]'))
        .map(element => element.getAttribute('data-story-110-slot'))).toEqual([
        'leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer',
      ]);
      expect(Array.from(containers[1]!.querySelectorAll('[data-story-110-slot]'))
        .map(element => element.getAttribute('data-story-110-slot'))).toEqual(['full-content']);
      expect(suppressedTitle).not.toHaveBeenCalled();
      expect(renderCalls.mock.calls.every(([, context]) =>
        context === delivered.contexts[0] || context === delivered.contexts[1])).toBe(true);
      expect(lifecycle.mock.calls.filter(([signal]) => (signal as Row).phase === 'mount'))
        .toHaveLength(8);
      for (const [signal] of lifecycle.mock.calls) {
        expect(Object.isFrozen(signal)).toBe(true);
        expect((signal as Row).context === delivered.contexts[0]
          || (signal as Row).context === delivered.contexts[1]).toBe(true);
      }
      const updatedDelivery = story110DeliveredScene();
      const updatedProjection = api.projectWorkflowSceneToReactFlow(projectionInput(designer, {
        scene: updatedDelivery.scene,
        content,
      }));
      await act(async () => {
        for (const [index, root] of roots.entries()) {
          const node = updatedProjection.nodes[index]!;
          const component = updatedProjection.nodeTypes[String(node.type)] as ComponentType<{
            data: Row;
          }>;
          root.render(createElement(
            StrictMode,
            null,
            createElement(component, { data: node.data }),
          ));
        }
      });
      const updateSignals = lifecycle.mock.calls
        .filter(([signal]) => (signal as Row).phase === 'update');
      expect(updateSignals).toHaveLength(8);
      expect(updateSignals.every(([signal]) =>
        (signal as Row).context === updatedDelivery.contexts[0]
        || (signal as Row).context === updatedDelivery.contexts[1])).toBe(true);
      await act(async () => {
        for (const root of roots) root.unmount();
      });
      expect(lifecycle.mock.calls.filter(([signal]) => (signal as Row).phase === 'unmount'))
        .toHaveLength(8);
    },
  );

  it('emits a logical mount and unmount when removal precedes the mount microtask', async () => {
    const api = await loadApi();
    const delivered = story110DeliveredScene();
    const oneNodeScene = {
      ...delivered.scene,
      nodes: [delivered.scene.nodes[0]],
    } as unknown as typeof scene;
    const signals: Row[] = [];
    const projection = api.projectWorkflowSceneToReactFlow(projectionInput(createFacade(), {
      scene: oneNodeScene,
      content: {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'react',
          slots: { title: () => createElement('span', null, 'title') },
          onLifecycle: (signal: Row) => signals.push(signal),
        },
      },
    }));
    const node = projection.nodes[0]!;
    const component = projection.nodeTypes[String(node.type)] as ComponentType<{ data: Row }>;
    const root = createRoot(document.createElement('div'));
    await act(() => {
      flushSync(() => root.render(createElement(component, { data: node.data })));
      flushSync(() => root.unmount());
    });
    expect(signals.map(signal => signal.phase)).toEqual(['mount', 'unmount']);
  });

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
      expect(() => api.projectWorkflowSceneToReactFlow(projectionInput(createFacade(), {
        content: noDeliveryRegistry,
      }))).not.toThrow();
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
          adapter: 'react',
          slots: { title: () => createElement('span', null, 'inherited') },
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
            'story.card.slots': { schemaVersion: 2, adapter: 'react', slots: {} },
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
              adapter: 'react',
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
              adapter: 'react',
              slots: {
                'full-content': () => {
                  throw new Error('trusted React content failed');
                },
              },
            },
          },
        },
      ] as const;

      for (const failure of failures) {
        const onContentDiagnostic = vi.fn();
        const projection = api.projectWorkflowSceneToReactFlow(projectionInput(createFacade(), {
          scene: oneNodeScene,
          content: failure.content,
          onContentDiagnostic,
        }));
        const node = projection.nodes[0]!;
        const component = projection.nodeTypes[String(node.type)] as ComponentType<{
          data: Row;
        }>;
        const container = document.createElement('div');
        const root = createRoot(container);
        await act(async () => {
          root.render(createElement(component, { data: node.data }));
        });
        const fallback = container.querySelector('[data-hexasync-text-fallback]');
        expect(fallback?.textContent).toContain(startStep.label);
        expect(fallback?.getAttribute('role')).toBe('group');
        expect(fallback?.getAttribute('aria-label')).toBe('Start workflow step');
        expect(onContentDiagnostic).toHaveBeenCalledTimes(1);
        const emitted = onContentDiagnostic.mock.calls[0]?.[0] as Row;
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
        expect((node.data as Row).contentDiagnostic).toBe(emitted);
        await act(async () => root.unmount());
      }
      expect(accessorRead).not.toHaveBeenCalled();
      expect(reflectionReads).toHaveBeenCalledTimes(1);
      expect(registrationReflectionReads).toHaveBeenCalledTimes(1);
      expect(slotReflectionReads).toHaveBeenCalledTimes(1);
    },
  );

  it(
    '[P0] threads content and failure diagnostics through the public renderer component',
    async () => {
      const api = await loadApi();
      const delivered = story110DeliveredScene();
      const oneNodeScene = {
        ...delivered.scene,
        nodes: [delivered.scene.nodes[0]],
      } as unknown as typeof scene;
      const diagnosticHandler = vi.fn();
      const emittedDiagnostic = vi.fn();
      const handlers = defineWorkflowInteractionHandlers({ diagnostic: diagnosticHandler });
      const designer = createFacade(handlers);
      const content = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'react',
          slots: {
            title: ({ context }: Row) => createElement(
              'strong',
              { 'data-public-content': '' },
              ((context as Row).sourceStep as Row).id as string,
            ),
          },
        },
      };
      const mounted = await mountRenderer(api.ReactWorkflowRenderer, rendererProps(
        designer,
        handlers,
        { scene: oneNodeScene, content, onDiagnostic: emittedDiagnostic },
      ));
      const nodeContainer = document.createElement('div');
      const nodeRoot = createRoot(nodeContainer);
      const renderProjectedNode = async (): Promise<void> => {
        const flow = mounted.flow();
        const node = flow.nodes?.[0] as ReactNodeProjection;
        const component = (flow.nodeTypes as Readonly<
          Record<string, ComponentType<{ data: Row }>>
        >)[String(node.type)]!;
        await act(async () => nodeRoot.render(createElement(component, { data: node.data })));
      };

      await renderProjectedNode();
      expect(nodeContainer.querySelector('[data-public-content]')?.textContent).toBe('step:start');

      await act(async () => {
        mounted.root.render(createElement(
          api.ReactWorkflowRenderer,
          rendererProps(designer, handlers, {
            scene: oneNodeScene,
            content: {},
            onDiagnostic: emittedDiagnostic,
          }),
        ));
      });
      await renderProjectedNode();
      await vi.waitFor(() => expect(diagnosticHandler.mock.calls.filter(([context]) =>
        ((context as Row).diagnostic as Row).code === 'DESIGNER_CONTENT_REGISTRATION_MISSING'))
        .toHaveLength(1));
      const handlerContent = diagnosticHandler.mock.calls.find(([context]) =>
        ((context as Row).diagnostic as Row).code === 'DESIGNER_CONTENT_REGISTRATION_MISSING')?.[0];
      const emittedContent = emittedDiagnostic.mock.calls.find(([context]) =>
        ((context as Row).diagnostic as Row).code === 'DESIGNER_CONTENT_REGISTRATION_MISSING')?.[0];
      expect(emittedContent).toBeDefined();
      expect((handlerContent as Row).diagnostic).toBe((emittedContent as Row).diagnostic);

      await act(async () => nodeRoot.unmount());
      await unmountRenderer(mounted.root);
    },
  );

  it(
    '[P0] isolates structured failures and orders no-op and replacement lifecycle behavior',
    async () => {
      const api = await loadApi();
      const delivered = story110DeliveredScene();
      const oneNodeScene = {
        ...delivered.scene,
        nodes: [delivered.scene.nodes[0]],
      } as unknown as typeof scene;
      const throwingTitle = vi.fn(() => {
        throw new Error('structured title failed');
      });
      const diagnostics = vi.fn();
      const body = () => createElement(
        'span',
        { 'data-structured-body': '' },
        'body survived',
      );
      const timeline: string[] = [];
      const oldLifecycle = vi.fn((signal: Row) => {
        timeline.push(`old:${String(signal.phase)}:${String(signal.slot)}`);
      });
      const nextLifecycle = vi.fn((signal: Row) => {
        timeline.push(`next:${String(signal.phase)}:${String(signal.slot)}`);
      });
      const originalContent = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'react',
          slots: {
            title: throwingTitle,
            body,
          },
          onLifecycle: oldLifecycle,
        },
      };
      const project = (
        content: Row,
        targetScene: typeof scene = oneNodeScene,
      ) => api.projectWorkflowSceneToReactFlow(projectionInput(
        createFacade(),
        { scene: targetScene, content, onContentDiagnostic: diagnostics },
      ));
      const initial = project(originalContent);
      const container = document.createElement('div');
      const root = createRoot(container);
      const render = async (projection: Projection): Promise<void> => {
        const node = projection.nodes[0]!;
        const component = projection.nodeTypes[String(node.type)] as ComponentType<{ data: Row }>;
        await act(async () => root.render(createElement(component, { data: node.data })));
      };

      await render(initial);
      expect(container.querySelector('[data-structured-body]')?.textContent).toBe('body survived');
      expect(container.querySelector('[data-hexasync-content-slot="title"]')
        ?.querySelector('[data-hexasync-text-fallback]')).not.toBeNull();
      expect(diagnostics).toHaveBeenCalledTimes(1);
      expect((diagnostics.mock.calls[0]?.[0] as Row).safeDetails).toMatchObject({ slot: 'title' });
      expect(timeline.some(entry => entry.endsWith(':title'))).toBe(false);
      expect(timeline).toContain('old:mount:body');
      const throwsAfterFailure = throwingTitle.mock.calls.length;
      const lifecycleAfterMount = timeline.length;

      await render(initial);
      expect(throwingTitle).toHaveBeenCalledTimes(throwsAfterFailure);
      expect(timeline).toHaveLength(lifecycleAfterMount);
      expect(timeline.some(entry => entry.endsWith(':title'))).toBe(false);

      const withoutTitle = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'react',
          slots: { body },
          onLifecycle: oldLifecycle,
        },
      };
      await render(project(withoutTitle));
      await render(project(originalContent));
      expect(diagnostics).toHaveBeenCalledTimes(2);

      const replacementContent = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'react',
          slots: {
            title: () => createElement('span', { 'data-replacement-title': '' }, 'replacement'),
            body: () => createElement('span', { 'data-structured-body': '' }, 'new body'),
          },
          onLifecycle: nextLifecycle,
        },
      };
      await render(project(replacementContent));
      expect(container.querySelector('[data-replacement-title]')?.textContent).toBe('replacement');
      const oldUnmount = timeline.indexOf('old:unmount:body');
      const nextBodyMount = timeline.indexOf('next:mount:body');
      expect(oldUnmount).toBeGreaterThanOrEqual(0);
      expect(nextBodyMount).toBeGreaterThan(oldUnmount);
      const switchedContext = Object.freeze({
        ...delivered.contexts[0],
        workflowPath: Object.freeze(['alternate']),
      });
      const sourceNode = oneNodeScene.nodes[0] as unknown as Row;
      const sourceContent = sourceNode.content as Row;
      const sourceDelivery = sourceContent.delivery as Row;
      const switchedScene = {
        ...oneNodeScene,
        nodes: [{
          ...sourceNode,
          workflowPath: switchedContext.workflowPath,
          content: {
            ...sourceContent,
            delivery: { ...sourceDelivery, context: switchedContext },
          },
        }],
      } as unknown as typeof scene;
      const beforePathSwitch = timeline.length;
      await render(project(replacementContent, switchedScene));
      expect(timeline.slice(beforePathSwitch).filter(entry => entry.endsWith(':body'))).toEqual([
        'next:unmount:body',
        'next:mount:body',
      ]);
      await act(async () => root.unmount());
    },
  );
});
