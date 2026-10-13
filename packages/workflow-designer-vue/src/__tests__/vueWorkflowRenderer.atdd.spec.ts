import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import {
  createRenderer,
  defineComponent,
  h,
  nextTick,
  shallowRef,
  type App,
  type Component,
} from 'vue';
import type { Edge, Node } from '@vue-flow/core';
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

vi.mock('@vue-flow/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vue-flow/core')>();
  // Dynamic because Vitest hoists this factory above this file's static Vue import.
  const vue = await import('vue');
  const Handle = vue.defineComponent({
    name: 'HandleStub',
    inheritAttrs: false,
    props: {
      id: { type: String, default: undefined },
      position: { type: String, default: undefined },
      style: { type: Object, default: undefined },
    },
    setup: (props, { attrs }) => () => vue.h('i', {
      'data-vue-flow-handle-id': props.id,
      'data-position': props.position,
      'aria-label': attrs['aria-label'],
      style: props.style,
    }),
  });
  const BaseEdge = vue.defineComponent({
    name: 'BaseEdgeStub',
    props: {
      path: { type: String, required: true },
      style: { type: Object, default: undefined },
      markerStart: { type: String, default: undefined },
      markerEnd: { type: String, default: undefined },
    },
    setup: props => () => vue.h('path', {
      d: props.path,
      style: props.style,
      'marker-start': props.markerStart,
      'marker-end': props.markerEnd,
    }),
  });
  const VueFlow = vue.defineComponent({
    name: 'VueFlow',
    inheritAttrs: false,
    props: {
      nodes: { type: Array, default: () => [] },
      edges: { type: Array, default: () => [] },
      nodeTypes: { type: Object, default: () => ({}) },
      edgeTypes: { type: Object, default: () => ({}) },
      style: { type: Object, default: () => ({}) },
      nodesDraggable: { type: Boolean, default: false },
      nodesConnectable: { type: Boolean, default: false },
    },
    emits: ['nodeClick', 'nodeDoubleClick', 'nodeDragStop', 'nodesChange', 'edgeClick'],
    setup(props, { emit, slots }) {
      return () => vue.h('vue-flow-stub', {
        nodes: props.nodes,
        edges: props.edges,
        nodeTypes: props.nodeTypes,
        edgeTypes: props.edgeTypes,
        style: props.style,
        nodesDraggable: props.nodesDraggable,
        nodesConnectable: props.nodesConnectable,
        emitNodeClick: (payload: unknown) => emit('nodeClick', payload),
        emitNodeDoubleClick: (payload: unknown) => emit('nodeDoubleClick', payload),
        emitNodeDragStop: (payload: unknown) => emit('nodeDragStop', payload),
        emitNodesChange: (payload: unknown) => emit('nodesChange', payload),
        emitEdgeClick: (payload: unknown) => emit('edgeClick', payload),
      }, [
        ...(slots.default?.() ?? []),
        ...(slots['zoom-pane']?.() ?? []),
      ]);
    },
  });
  return { ...actual, BaseEdge, Handle, VueFlow };
});

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type Projection = Readonly<{
  theme: ResolvedDesignerTheme;
  canvasStyle: Readonly<Record<string, string | number>>;
  nodes: readonly Node[];
  edges: readonly Edge[];
  nodeTypes: Readonly<Record<string, Component>>;
  edgeTypes: Readonly<Record<string, Component>>;
  diagnosticMarkers: readonly Row[];
}>;
type PublicApi = Readonly<{
  VueWorkflowRenderer: Component;
  projectWorkflowSceneToVueFlow: (input: Row) => Projection;
}>;

interface FixtureStep extends WorkflowStep {
  readonly rendererKey: string;
  readonly label: string;
}

interface HostNode {
  kind: 'element' | 'text' | 'comment';
  type: string;
  text: string;
  props: MutableRow;
  children: HostNode[];
  parent: HostNode | null;
  getBBox(): Readonly<{ width: number; height: number }>;
}

const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-vue');
const publicEntry = resolve(packageRoot, 'src/index.ts');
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

// Renderer-owned controlled view model composed from current core results; no computation protocol lives here.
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
const TrustedEdge = defineComponent({
  name: 'TrustedEdge',
  setup: () => () => h('span', 'Trusted edge'),
});

const loadApi = async (): Promise<PublicApi> => {
  expect(existsSync(publicEntry), 'Story 6.2 keeps one public Vue entrypoint').toBe(true);
  // Runtime import is intentional: RED tests must collect before the new exports exist.
  const value = await import(/* @vite-ignore */ pathToFileURL(publicEntry).href) as unknown as Row;
  expect(value.VueWorkflowRenderer).toBeDefined();
  expect(value.projectWorkflowSceneToVueFlow).toBeTypeOf('function');
  return value as unknown as PublicApi;
};
const createHostNode = (kind: HostNode['kind'], type: string, text = ''): HostNode => ({
  kind, type, text, props: {}, children: [], parent: null,
  // Synthetic SVG metrics follow committed host text, not component props.
  getBBox() { return { width: this.text.length, height: this.type === 'text' ? 12 : 0 }; },
});
const testRenderer = createRenderer<HostNode, HostNode>({
  patchProp(element, key, _previous, next) { element.props[key] = next; },
  insert(child, parent, anchor) {
    child.parent = parent;
    const index = anchor === null || anchor === undefined ? -1 : parent.children.indexOf(anchor);
    if (index < 0) parent.children.push(child);
    else parent.children.splice(index, 0, child);
  },
  remove(child) {
    const parent = child.parent;
    if (parent === null) return;
    const index = parent.children.indexOf(child);
    if (index >= 0) parent.children.splice(index, 1);
    child.parent = null;
  },
  createElement(type) { return createHostNode('element', type); },
  createText(text) { return createHostNode('text', '#text', text); },
  createComment(text) { return createHostNode('comment', '#comment', text); },
  setText(node, text) { node.text = text; },
  setElementText(node, text) { node.text = text; node.children = []; },
  parentNode(node) { return node.parent; },
  nextSibling(node) {
    if (node.parent === null) return null;
    return node.parent.children[node.parent.children.indexOf(node) + 1] ?? null;
  },
  querySelector() { return null; },
  setScopeId(element, id) { element.props[id] = ''; },
  cloneNode(node) {
    return { ...node, props: { ...node.props }, children: [...node.children], parent: null };
  },
  insertStaticContent(content, parent, anchor) {
    const node = createHostNode('text', '#static', content);
    node.parent = parent;
    const index = anchor === null ? -1 : parent.children.indexOf(anchor);
    if (index < 0) parent.children.push(node);
    else parent.children.splice(index, 0, node);
    return [node, node];
  },
});
const findHost = (root: HostNode, type: string): HostNode | undefined => {
  if (root.type === type) return root;
  for (const child of root.children) {
    const found = findHost(child, type);
    if (found !== undefined) return found;
  }
  return undefined;
};
const findHosts = (root: HostNode, type: string): HostNode[] => {
  const matches = root.type === type ? [root] : [];
  for (const child of root.children) matches.push(...findHosts(child, type));
  return matches;
};
const mountRenderer = async (
  component: Component,
  props: MutableRow,
  slots: Readonly<Record<string, () => unknown>> = {},
): Promise<Readonly<{ app: App; exposed: () => Row; flow: () => HostNode }>> => {
  let exposedValue: unknown;
  const root = defineComponent({
    setup: () => () => h(component, {
      ...props,
      ref: (value: unknown) => { exposedValue = value; },
    }, slots),
  });
  const container = createHostNode('element', 'test-root');
  const app = testRenderer.createApp(root);
  app.mount(container);
  await nextTick();
  return {
    app,
    exposed: () => exposedValue as Row,
    flow: () => {
      const flow = findHost(container, 'vue-flow-stub');
      if (flow === undefined) throw new Error('Expected VueWorkflowRenderer to render VueFlow');
      return flow;
    },
  };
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
const callHost = (flow: HostNode, key: string, payload: unknown): void => {
  const callback = flow.props[key];
  expect(callback, `Vue Flow test hook ${key}`).toBeTypeOf('function');
  (callback as (value: unknown) => void)(payload);
};

describe('Story 6.2 — public Vue renderer contract', () => {
  it('uses Vue props, emits, named slots, and an exposed getDesigner lifecycle (AC2)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const getDesigner = vi.fn();
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      designer, handlers, { onGetDesigner: getDesigner },
    ), {
      'node-fallback': () => h('span', 'Node fallback'),
      'edge-fallback': () => h('span', 'Edge fallback'),
      diagnostics: () => h('aside', 'Diagnostics'),
      empty: () => h('p', 'Empty workflow'),
    });

    expect(mounted.exposed().getDesigner).toBeTypeOf('function');
    expect((mounted.exposed().getDesigner as () => unknown)()).toBe(designer);
    expect(getDesigner).toHaveBeenCalledTimes(1);
    expect(getDesigner).toHaveBeenCalledWith(designer);
    expect(mounted.flow().props.nodes).toEqual(expect.any(Array));
    expect(mounted.flow().props.edges).toEqual(expect.any(Array));
    const marker = mounted.flow().children.find(child =>
      child.props['data-hexasync-diagnostic-marker'] === 'missing-target');
    expect(marker?.props).toEqual(expect.objectContaining({
      role: 'img',
      'aria-label': 'Missing target step:absent',
      'data-source-port-id': 'port:start:primary',
      'data-diagnostic-id': diagnostic.id,
    }));
    expect(marker?.children.find(child => child.type === 'line')?.props).toEqual(
      expect.objectContaining({ x1: 204, y1: 69, x2: 252, y2: 69 }),
    );
    mounted.app.unmount();
  });

  it('projects stable node, port, route, accessibility, style, selection, and crossing data deterministically (AC3)', async () => {
    const api = await loadApi();
    const designer = createFacade();
    const input = {
      workflow,
      scene,
      availability: designer.getInteractionAvailability(),
    };
    const first = api.projectWorkflowSceneToVueFlow(input);
    expect(api.projectWorkflowSceneToVueFlow(input)).toEqual(first);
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
        interactionWidth: expect.any(Number),
        data: expect.objectContaining({
          points: routedPrimary.points,
          crossings: [crossing],
          crossingTreatment: 'bridge',
          label: primaryLabel,
        }),
      }),
      expect.objectContaining({
        id: secondaryRoute.id,
        sourceHandle: 'port:start:secondary', targetHandle: 'port:finish:secondary', label: 'Secondary',
      }),
    ]);
    expect(new Set(first.edges.map(edge => edge.id)).size).toBe(2);
    expect(first.diagnosticMarkers).toEqual([missingTargetMarker]);
    const duplicateLocalIds = api.projectWorkflowSceneToVueFlow({
      ...input,
      scene: {
        ...scene,
        nodes: [
          scene.nodes[0],
          { ...scene.nodes[1], id: 'step:start', workflowPath: ['workflow:nested'] },
        ],
        routes: [],
        selection: { nodes: [], routes: [] },
      },
    });
    expect(new Set(duplicateLocalIds.nodes.map(node => node.id)).size).toBe(2);
    expect(duplicateLocalIds.nodes.map(node => node.id)).not.toContain('step:start');
  });

  it('keeps reversed-side route endpoints and missing-target ports semantically source or target', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow,
      availability: createFacade().getInteractionAvailability(),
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
    });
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

  it('adopts one non-default compiled connection appearance in Vue Flow output', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow,
      scene,
      availability: createFacade().getInteractionAvailability(),
    });
    const edge = projection.edges.find(candidate => candidate.id === primaryRoute.id);
    const sourceNode = projection.nodes.find(candidate => candidate.id === 'step:start');
    const targetNode = projection.nodes.find(candidate => candidate.id === 'step:finish');

    expect(edge?.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeDasharray: '8 4 2 4',
    }));
    expect(edge?.markerStart).toEqual(expect.objectContaining({ color: '#1d4ed8' }));
    expect(edge?.markerEnd).toEqual(expect.objectContaining({ color: '#1d4ed8' }));
    expect((edge?.data as Row).connectionAppearance).toBe(primaryConnectionAppearance);
    expect((sourceNode?.data as Row).portStyles).toEqual(expect.objectContaining({
      'port:start:primary': expect.objectContaining({
        backgroundColor: '#1d4ed8',
        borderRadius: '999px',
        width: 16,
        height: 8,
      }),
    }));
    expect((targetNode?.data as Row).portStyles).toEqual(expect.objectContaining({
      'port:finish:primary': expect.objectContaining({
        backgroundColor: '#1d4ed8',
        clipPath: 'polygon(0 0,100% 50%,0 100%)',
      }),
    }));

    const fallback = projection.edgeTypes['__hexasync_edge_fallback__'];
    expect(fallback).toBeDefined();
    const container = createHostNode('element', 'test-root');
    const app = testRenderer.createApp(fallback as Component, {
      data: edge?.data,
      sourceX: 210,
      sourceY: 75,
      targetX: 390,
      targetY: 81,
      style: edge?.style,
    });
    app.mount(container);
    await nextTick();
    const group = findHost(container, 'g');
    expect(group?.props['data-connection-path']).toBe('smooth-step');
    expect(group?.props['data-connection-stroke']).toBe('dash-dot');
    expect(group?.children.find(child => child.type === 'path')?.props.d).toContain('M 210 75');
    expect(group?.children.find(child => child.type === 'path')?.props.d).toContain('390 81');
    expect(group?.children.filter(child => child.props['data-marker-form'] === 'open-chevron'))
      .toHaveLength(2);
    expect(group?.children.filter(child => child.props['data-crossing-treatment'] === 'bridge'))
      .toHaveLength(1);
    app.unmount();

    const secondaryEdge = projection.edges.find(candidate => candidate.id === secondaryRoute.id);
    expect(secondaryEdge?.markerStart).toBeUndefined();
    expect(secondaryEdge?.markerEnd).toEqual(expect.objectContaining({ color: '#94a3b8' }));
    expect((secondaryEdge?.data as Row).crossingTreatment).toBeUndefined();
    const secondaryContainer = createHostNode('element', 'test-root');
    const secondaryApp = testRenderer.createApp(fallback as Component, {
      data: secondaryEdge?.data,
      sourceX: 204,
      sourceY: 99,
      targetX: 360,
      targetY: 99,
      style: secondaryEdge?.style,
    });
    secondaryApp.mount(secondaryContainer);
    await nextTick();
    const secondaryGroup = findHost(secondaryContainer, 'g');
    expect(secondaryGroup?.children.some(child => child.props['data-connection-marker'] === 'start'))
      .toBe(false);
    expect(secondaryGroup?.children.some(child => child.props['data-connection-marker'] === 'end'))
      .toBe(true);
    expect(secondaryGroup?.children.some(child => child.props['data-crossing-treatment'] !== undefined))
      .toBe(false);
    secondaryApp.unmount();
  });

  it('updates the displayed fallback-label background after a label text change', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow,
      scene,
      availability: createFacade().getInteractionAvailability(),
    });
    const edge = projection.edges.find(candidate => candidate.id === primaryRoute.id);
    if (edge === undefined) throw new Error('Primary route missing');
    const fallback = projection.edgeTypes['__hexasync_edge_fallback__'];
    const props = shallowRef({
      data: edge.data,
      sourceX: 210,
      sourceY: 75,
      targetX: 390,
      targetY: 81,
    });
    const container = createHostNode('element', 'test-root');
    const app = testRenderer.createApp({
      render: () => h(fallback as Component, props.value),
    });
    app.mount(container);
    try {
      await nextTick();
      const text = findHost(container, 'text');
      const background = findHost(container, 'rect');
      if (text === undefined || background === undefined) throw new Error('Visible label missing');
      const previousWidth = Number.parseFloat(String(background.props.width));
      const previousMetrics = text.getBBox();
      const updatedText = 'A longer amended conditional route label';
      props.value = {
        ...props.value,
        data: { ...(edge.data as Row), fallbackText: updatedText },
      };
      await nextTick();
      expect(text.text).toBe(updatedText);
      expect(Number.parseFloat(String(background.props.width)) - previousWidth)
        .toBe(text.getBBox().width - previousMetrics.width);
    } finally {
      app.unmount();
    }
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
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow,
      scene: shapedScene,
      availability: designer.getInteractionAvailability(),
    });

    expect(projection.nodes[0]).toEqual(expect.objectContaining({
      width: 160,
      height: 160,
      minWidth: 80,
      minHeight: 80,
      maxWidth: 160,
      maxHeight: 160,
      data: expect.objectContaining({ shape: equalAxisShape, resizable: true }),
    }));
    expect((projection.nodes[0]?.data as Row).shape).toBe(equalAxisShape);
    expect(projection.nodes[1]?.data).toEqual(expect.objectContaining({
      shape: fixedNodeShape,
      resizable: false,
    }));

    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: shapedScene, onNodeResize: emittedResize },
    ));
    const beforeFixedResize = designer.getCurrentDesign();
    callHost(mounted.flow(), 'emitNodesChange', [{
      id: 'step:finish',
      type: 'dimensions',
      dimensions: { width: 300, height: 200 },
      resizing: false,
    }]);
    expect(designer.getCurrentDesign()).toBe(beforeFixedResize);
    expect(nodeResize).not.toHaveBeenCalled();
    expect(designChange).not.toHaveBeenCalled();
    expect(emittedResize).not.toHaveBeenCalled();
    callHost(mounted.flow(), 'emitNodesChange', [{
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
    mounted.app.unmount();
  });

  it('creates the first node-design record when a valid resize reaches sparse design state', async () => {
    const api = await loadApi();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const emittedResize = vi.fn();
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
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: sparseScene, onNodeResize: emittedResize },
    ));

    callHost(mounted.flow(), 'emitNodesChange', [{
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
    expect(emittedResize).toHaveBeenCalledWith(nodeResize.mock.calls[0]?.[0]);
    expect(nodeResize.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      designState: designer.getCurrentDesign(),
      sourceStep: startStep,
    }));
    mounted.app.unmount();
  });

  it('refuses a sparse resize when its local design key belongs to another workflow', async () => {
    const api = await loadApi();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const emittedResize = vi.fn();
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
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: collisionScene, onNodeResize: emittedResize },
    ));
    const beforeResize = designer.getCurrentDesign();

    callHost(mounted.flow(), 'emitNodesChange', [{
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
    expect(emittedResize).not.toHaveBeenCalled();
    mounted.app.unmount();
  });

  it('projects light and dark scene snapshots into distinct native baseline styles before overrides', async () => {
    const api = await loadApi();
    const designer = createFacade();
    const unstyledScene = {
      ...scene,
      nodes: scene.nodes.map(node => ({ ...node, style: undefined })),
      routes: scene.routes.map(route => ({ ...route, style: undefined })),
    };
    const inputFor = (sceneValue: Row) => ({
      workflow,
      scene: sceneValue,
      availability: designer.getInteractionAvailability(),
    });
    const light = api.projectWorkflowSceneToVueFlow(inputFor(unstyledScene));
    const darkTheme = resolveBuiltInDesignerTheme('dark');
    const dark = api.projectWorkflowSceneToVueFlow(inputFor({
      ...unstyledScene,
      theme: darkTheme,
    }));
    const explicit = api.projectWorkflowSceneToVueFlow(inputFor({
      ...scene,
      routes: scene.routes.map(route => route.id === primaryRoute.id
        ? {
            ...route,
            style: { stroke: '#123456', strokeWidth: 7, strokeDasharray: '2 3' },
          }
        : route),
    }));

    const darkEdgeStyle = dark.edges[0]?.style;
    const lightEdgeStyle = light.edges[0]?.style;
    if (
      darkEdgeStyle === null
      || typeof darkEdgeStyle !== 'object'
      || lightEdgeStyle === null
      || typeof lightEdgeStyle !== 'object'
    ) throw new TypeError('Expected projected edge styles to be native style records.');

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
    expect((darkEdgeStyle as Row).stroke).toBe((lightEdgeStyle as Row).stroke);
    expect(explicit.nodes[0]?.style).toEqual(expect.objectContaining({
      borderColor: '#2563eb',
      borderWidth: 2,
    }));
    expect(explicit.edges[0]?.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeWidth: 7,
      strokeDasharray: '8 4 2 4',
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
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow,
      scene: filteredScene,
      availability: designer.getInteractionAvailability(),
    });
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
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: darkScene },
    ));
    const flow = mounted.flow();
    const firstNode = (flow.props.nodes as readonly Node[])[0];
    const firstEdge = (flow.props.edges as readonly Edge[])[0];
    const nodeData = firstNode?.data as Row;

    expect(flow.props.style).toEqual(expect.objectContaining({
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
    mounted.app.unmount();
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
    const sceneState = shallowRef<Row>(unstyledScene);
    const root = defineComponent({
      setup: () => () => h(api.VueWorkflowRenderer, rendererProps(designer, handlers, {
        scene: sceneState.value,
      })),
    });
    const container = createHostNode('element', 'test-root');
    const app = testRenderer.createApp(root);
    app.mount(container);
    await nextTick();
    const flow = (): HostNode => {
      const candidate = findHost(container, 'vue-flow-stub');
      if (candidate === undefined) throw new Error('Expected controlled VueFlow projection.');
      return candidate;
    };
    const lightFlow = flow();
    const lightNodes = lightFlow.props.nodes as readonly Node[];
    const lightEdges = lightFlow.props.edges as readonly Edge[];
    expect(lightFlow.props.style).toEqual(expect.objectContaining({ backgroundColor: '#f7f8fb' }));
    expect(lightNodes[1]?.type).toBe('__hexasync_text_fallback__');
    expect((lightNodes[1]?.data as Row).portStyle).toEqual(expect.objectContaining({
      backgroundColor: '#ffffff',
    }));
    expect(lightEdges[0]?.style).toEqual(expect.objectContaining({ stroke: '#1d4ed8' }));

    sceneState.value = { ...unstyledScene, theme: resolveBuiltInDesignerTheme('dark') };
    await nextTick();
    const darkFlow = flow();
    const darkNodes = darkFlow.props.nodes as readonly Node[];
    const darkEdges = darkFlow.props.edges as readonly Edge[];
    expect(darkFlow.props.style).toEqual(expect.objectContaining({ backgroundColor: '#0b1020' }));
    expect(darkNodes[1]?.type).toBe('__hexasync_text_fallback__');
    expect((darkNodes[1]?.data as Row).portStyle).toEqual(expect.objectContaining({
      backgroundColor: '#1b2333',
    }));
    expect(darkEdges[0]?.style).toEqual(expect.objectContaining({ stroke: '#1d4ed8' }));
    expect(darkEdges[0]?.labelBgStyle).toEqual({ fill: '#1b2333' });

    sceneState.value = unstyledScene;
    await nextTick();
    const restoredFlow = flow();
    const restoredNodes = restoredFlow.props.nodes as readonly Node[];
    const restoredEdges = restoredFlow.props.edges as readonly Edge[];
    expect(restoredFlow.props.style).toEqual(expect.objectContaining({ backgroundColor: '#f7f8fb' }));
    expect((restoredNodes[1]?.data as Row).portStyle).toEqual(expect.objectContaining({
      backgroundColor: '#ffffff',
    }));
    expect(restoredEdges[0]?.style).toEqual(expect.objectContaining({ stroke: '#1d4ed8' }));
    app.unmount();
  });


  it('dispatches exact click and double-click contexts and mirrors Vue emits with native event identity (AC4)', async () => {
    const nodeClick = vi.fn();
    const nodeDoubleClick = vi.fn();
    const edgeClick = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeClick, nodeDoubleClick, edgeClick });
    const designer = createFacade(handlers);
    const emittedNodeClick = vi.fn();
    const emittedNodeDoubleClick = vi.fn();
    const emittedEdgeClick = vi.fn();
    const api = await loadApi();
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(designer, handlers, {
      onNodeClick: emittedNodeClick,
      onNodeDoubleClick: emittedNodeDoubleClick,
      onEdgeClick: emittedEdgeClick,
    }));
    const [projectedStart] = mounted.flow().props.nodes as readonly Row[];
    const [projectedPrimary] = mounted.flow().props.edges as readonly Row[];
    const clickEvent = { type: 'click', token: 'click:1' };
    const doubleClickEvent = { type: 'dblclick', token: 'double:1' };
    const edgeEvent = { type: 'click', token: 'edge:1' };

    callHost(mounted.flow(), 'emitNodeClick', { event: clickEvent, node: projectedStart });
    await vi.waitFor(() => expect(nodeClick).toHaveBeenCalledTimes(1));
    callHost(mounted.flow(), 'emitNodeDoubleClick', { event: doubleClickEvent, node: projectedStart });
    await vi.waitFor(() => expect(nodeDoubleClick).toHaveBeenCalledTimes(1));
    callHost(mounted.flow(), 'emitEdgeClick', { event: edgeEvent, edge: projectedPrimary });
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
    expect(emittedNodeClick).toHaveBeenLastCalledWith(expectedClick);
    expect(emittedNodeDoubleClick).toHaveBeenLastCalledWith(expectedDoubleClick);
    expect(emittedEdgeClick).toHaveBeenLastCalledWith(expectedEdgeClick);
    mounted.app.unmount();
  });

  it('applies terminal drag and resize edits before dispatching and emitting their exact contexts (AC4)', async () => {
    const nodeDrag = vi.fn();
    const nodeResize = vi.fn();
    const designChange = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeDrag, nodeResize, designChange });
    const designer = createFacade(handlers);
    const emittedDrag = vi.fn();
    const emittedResize = vi.fn();
    const emittedDesignChange = vi.fn();
    const api = await loadApi();
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(designer, handlers, {
      onNodeDrag: emittedDrag,
      onNodeResize: emittedResize,
      onDesignChange: emittedDesignChange,
    }));
    const [projectedStart] = mounted.flow().props.nodes as readonly Row[];
    const dragEvent = { type: 'pointerup', token: 'drag:1' };

    callHost(mounted.flow(), 'emitNodeDragStop', {
      event: dragEvent,
      node: { ...projectedStart, position: { x: 96, y: 128 } },
      nodes: [{ ...projectedStart, position: { x: 96, y: 128 } }],
    });
    await vi.waitFor(() => expect(nodeDrag).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.position).toEqual({ x: 96, y: 128 });
    expect(nodeDrag.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'nodeDrag', sourceWorkflow: workflow, sourceStep: startStep,
      nativeEvent: dragEvent, designState: designer.getCurrentDesign(),
    }));
    expect(emittedDrag).toHaveBeenCalledWith(nodeDrag.mock.calls[0]?.[0]);

    callHost(mounted.flow(), 'emitNodesChange', [{
      id: 'step:start', type: 'dimensions', dimensions: { width: 220, height: 110 }, resizing: true,
    }]);
    expect(nodeResize).not.toHaveBeenCalled();
    callHost(mounted.flow(), 'emitNodesChange', [{
      id: 'step:start', type: 'dimensions', dimensions: { width: 220, height: 110 }, resizing: false,
    }]);
    await vi.waitFor(() => expect(nodeResize).toHaveBeenCalledTimes(1));
    expect(designer.getCurrentDesign().nodes['step:start']?.size).toEqual({ width: 220, height: 110 });
    expect(nodeResize.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'nodeResize', sourceWorkflow: workflow, sourceStep: startStep,
      designState: designer.getCurrentDesign(),
    }));
    expect(nodeResize.mock.calls[0]?.[0]).not.toHaveProperty('nativeEvent');
    expect(emittedResize).toHaveBeenCalledWith(nodeResize.mock.calls[0]?.[0]);
    expect(designChange).toHaveBeenCalledTimes(2);
    expect(emittedDesignChange).toHaveBeenCalledTimes(2);
    mounted.app.unmount();
  });

  it('keeps absent handlers inert while mirroring diagnostics and handler failures through current contexts (AC4)', async () => {
    const api = await loadApi();
    const noHandlers = defineWorkflowInteractionHandlers({});
    const quietDesigner = createFacade(noHandlers);
    const quiet = await mountRenderer(api.VueWorkflowRenderer, rendererProps(quietDesigner, noHandlers));
    const before = quietDesigner.getCurrentDesign();
    callHost(quiet.flow(), 'emitNodeClick', {
      event: { type: 'click' }, node: (quiet.flow().props.nodes as readonly Row[])[0],
    });
    await nextTick();
    expect(quietDesigner.getCurrentDesign()).toBe(before);
    quiet.app.unmount();

    const failure = new Error('host click failed');
    const diagnosticHandler = vi.fn();
    const errorHandler = vi.fn();
    const failingHandlers = defineWorkflowInteractionHandlers({
      nodeClick: () => { throw failure; },
      diagnostic: diagnosticHandler,
      error: errorHandler,
    });
    const emittedDiagnostic = vi.fn();
    const emittedError = vi.fn();
    const failing = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      createFacade(failingHandlers), failingHandlers,
      { onDiagnostic: emittedDiagnostic, onError: emittedError },
    ));
    await vi.waitFor(() => expect(diagnosticHandler).toHaveBeenCalledTimes(1));
    callHost(failing.flow(), 'emitNodeClick', {
      event: { type: 'click' }, node: (failing.flow().props.nodes as readonly Row[])[0],
    });
    await vi.waitFor(() => expect(errorHandler).toHaveBeenCalledTimes(1));
    expect(diagnosticHandler).toHaveBeenCalledWith({
      kind: 'diagnostic', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow, diagnostic,
    });
    expect(emittedDiagnostic).toHaveBeenCalledWith(diagnosticHandler.mock.calls[0]?.[0]);
    expect(errorHandler.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      kind: 'error', workflowPath: ['workflow:fixture'], sourceWorkflow: workflow,
      error: expect.objectContaining({ name: 'WorkflowInteractionHandlerError', cause: failure }),
    }));
    expect(emittedError).toHaveBeenCalledWith(errorHandler.mock.calls[0]?.[0]);
    failing.app.unmount();
  });

  it('uses facade availability as the sole editing and affordance authority (AC3, AC4)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({ nodeDrag: vi.fn(), nodeResize: vi.fn() });
    const editableDesigner = createFacade(handlers, true);
    const readOnlyDesigner = createFacade(handlers, false);
    const editable = api.projectWorkflowSceneToVueFlow({
      workflow, scene, availability: editableDesigner.getInteractionAvailability(),
    });
    const readOnly = api.projectWorkflowSceneToVueFlow({
      workflow, scene, availability: readOnlyDesigner.getInteractionAvailability(),
    });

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
  });

  it('keeps node content on the accessible fallback until semantic delivery is adapter-mounted (AC5)', async () => {
    const api = await loadApi();
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow,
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
      availability: createFacade().getInteractionAvailability(),
      edgeComponents: { 'trusted.edge': TrustedEdge },
    });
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
    const fallbackContainer = createHostNode('element', 'test-root');
    const fallbackApp = testRenderer.createApp(defineComponent({
      setup: () => () => h(fallback as Component, { data: unknown?.data }),
    }));
    fallbackApp.mount(fallbackContainer);
    await nextTick();
    const fallbackRoot = fallbackContainer.children[0];
    expect(fallbackRoot?.type).toBe('div');
    const handles = findHosts(fallbackContainer, 'i');
    expect(handles.map(handle => handle.props['data-vue-flow-handle-id'])).toEqual([
      'port:finish:primary',
      'port:finish:secondary',
    ]);
    expect(handles[0]?.props.style).toEqual({
      backgroundColor: '#1d4ed8',
      borderColor: '#1d4ed8',
      borderStyle: 'solid',
      borderWidth: 1,
      borderRadius: 0,
      clipPath: 'polygon(0 0,100% 50%,0 100%)',
      top: '35%',
    });
    expect(handles[1]?.props.style).toEqual(expect.objectContaining({ top: '70%' }));
    const resize = findHosts(fallbackContainer, 'span').find(child =>
      child.props['data-hexasync-resize-handle'] === '');
    expect(resize?.props.style).toEqual({
      backgroundColor: '#ffffff',
      borderColor: '#64748b',
      borderStyle: 'solid',
      borderWidth: 1,
      position: 'absolute',
      right: '-6px',
      bottom: '-6px',
      width: '12px',
      height: '12px',
      padding: 0,
      borderRadius: '2px',
      boxSizing: 'border-box',
    });
    expect(resize?.text).toBe('');
    expect(resize?.children).toEqual([]);
    fallbackApp.unmount();
    expect(JSON.stringify(projection)).not.toMatch(/innerHTML|domPropsInnerHTML|v-html|dynamicImport|moduleSpecifier/);
    expect(readFileSync(publicEntry, 'utf8')).not.toMatch(/\bv-html\b|innerHTML|insertAdjacentHTML|compile\s*\(|import\s*\(\s*(?!['"])/);
    expect(projection.edgeTypes['trusted.edge']).toBe(TrustedEdge);
    expect(projection.edges[0]).toEqual(expect.objectContaining({
      type: 'trusted.edge',
      data: expect.objectContaining({ focused: true }),
    }));
    expect(projection.edges[1]?.type).toBe('__hexasync_edge_fallback__');
    expect(projection.edgeTypes).not.toHaveProperty('untrusted.edge');
  });

  it('mounts dark fallback node and edge primitives with exact themed native props', async () => {
    const api = await loadApi();
    const darkProjection = api.projectWorkflowSceneToVueFlow({
      workflow,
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
      availability: createFacade().getInteractionAvailability(),
    });
    const fallbackNode = darkProjection.nodeTypes['__hexasync_text_fallback__'];
    const fallbackEdge = darkProjection.edgeTypes['__hexasync_edge_fallback__'];
    const node = darkProjection.nodes.find(candidate => candidate.id === 'step:finish');
    const edge = darkProjection.edges[0];
    expect(fallbackNode).toBeDefined();
    expect(fallbackEdge).toBeDefined();
    const container = createHostNode('element', 'test-root');
    const app = testRenderer.createApp(defineComponent({
      setup: () => () => h('div', [
        h(fallbackNode as Component, { data: node?.data }),
        h('svg', [
          h(fallbackEdge as Component, {
            data: edge?.data,
            sourceX: 204,
            sourceY: 69,
            targetX: 360,
            targetY: 69,
            style: edge?.style,
            labelStyle: edge?.labelStyle,
            labelBgStyle: edge?.labelBgStyle,
            markerEnd: 'url(#dark-marker)',
          }),
        ]),
      ]),
    }));
    app.mount(container);
    await nextTick();
    const handles = findHosts(container, 'i');
    const resize = findHosts(container, 'span').find(child =>
      child.props['data-hexasync-resize-handle'] === '');
    const path = findHost(container, 'path');
    const label = findHost(container, 'text');
    const labelBackground = findHost(container, 'rect');
    expect(handles.map(handle => handle.props['data-vue-flow-handle-id'])).toEqual([
      'port:finish:primary',
      'port:finish:secondary',
    ]);
    expect(handles[0]?.props['data-position']).toBe('top');
    expect(handles[1]?.props['data-position']).toBe('bottom');
    expect(handles[0]?.props.style).toEqual({
      backgroundColor: '#1d4ed8',
      borderColor: '#1d4ed8',
      borderStyle: 'solid',
      borderWidth: 1,
      borderRadius: 0,
      clipPath: 'polygon(0 0,100% 50%,0 100%)',
      left: '35%',
    });
    expect(handles[1]?.props.style).toEqual(expect.objectContaining({ left: '70%' }));
    expect(resize?.props.style).toEqual({
      backgroundColor: '#25304a',
      borderColor: '#94a3b8',
      borderStyle: 'solid',
      borderWidth: 1,
      position: 'absolute',
      right: '-6px',
      bottom: '-6px',
      width: '12px',
      height: '12px',
      padding: 0,
      borderRadius: '2px',
      boxSizing: 'border-box',
    });
    expect(resize?.text).toBe('');
    expect(resize?.children).toEqual([]);
    expect(path?.props.style).toEqual(expect.objectContaining({
      stroke: '#1d4ed8',
      strokeWidth: 2,
      strokeDasharray: '8 4 2 4',
    }));
    expect(path?.props['marker-end']).toBeUndefined();
    expect(label?.props.style).toEqual(expect.objectContaining({
      fill: '#cbd5e1',
      color: '#cbd5e1',
    }));
    expect(labelBackground?.props.style).toEqual({ fill: '#1b2333' });
    app.unmount();
  });

  it('does not mutate, freeze, clone, or replace caller-owned workflow and scene sources (AC5)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const before = JSON.stringify({ workflow, scene });
    const projection = api.projectWorkflowSceneToVueFlow({
      workflow, scene, availability: designer.getInteractionAvailability(),
    });
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(designer, handlers));

    expect(JSON.stringify({ workflow, scene })).toBe(before);
    expect(workflow.steps[0]).toBe(startStep);
    expect((projection.nodes[0]?.data as Row).sourceStep).toBe(startStep);
    expect((projection.nodes[0]?.data as Row).classification).toBe(
      scene.nodes[0]?.classification,
    );
    expect((projection.nodes[1]?.data as Row).classification).toBe(
      scene.nodes[1]?.classification,
    );
    expect((projection.nodes[0]?.data as Row).classification)
      .not.toBe((projection.nodes[1]?.data as Row).classification);
    expect(Object.isFrozen(startStep)).toBe(false);
    expect(Object.isExtensible(startStep)).toBe(true);
    mounted.app.unmount();
    expect(JSON.stringify({ workflow, scene })).toBe(before);
  });

  it('unmounts renderer resources without disposing the host-owned facade (AC2, AC6)', async () => {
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
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(designer, handlers));

    mounted.app.unmount();
    await nextTick();
    expect(dispose).not.toHaveBeenCalled();
    expect(designer.getCurrentDesign()).toEqual(initialDesign);
  });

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
    const businessHandler = vi.fn();
    const registry = createHostRegistrationRegistry<Row>();
    const ownership = registry.register({
      hostId: 'vue-renderer-test',
      routeId: '/workflow/fixture',
      protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
      adapter: {
        id: 'vue-renderer-adapter',
        protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
        capabilities: ['workflow.inspect'],
        handshake: async () => ({
          hostId: 'vue-renderer-test',
          routeId: '/workflow/fixture',
          adapterId: 'vue-renderer-adapter',
          protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
        }),
      },
      businessActions: [{
        id: 'inspect',
        label: 'Inspect workflow',
        requiredCapability: 'workflow.inspect',
        handler: businessHandler,
      }],
    });
    expect(ownership.ok).toBe(true);
    if (!ownership.ok) throw new Error(ownership.diagnostic.code);
    const activation = await registry.activate({
      hostId: 'vue-renderer-test',
      routeId: '/workflow/fixture',
      adapterId: 'vue-renderer-adapter',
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
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(
      designer,
      handlers,
      { scene: actionScene, hostRegistration },
    ), {
      'node-fallback': () => h('span', 'Node fallback'),
    });
    expect(activeSubscriptions).toBe(1);

    const projectedNode = (mounted.flow().props.nodes as Node[])[0]!;
    const nodeTypes = mounted.flow().props.nodeTypes as Readonly<Record<string, Component>>;
    const nodeComponent = nodeTypes[String(projectedNode.type)]!;
    const nodeState = shallowRef(projectedNode);
    const nodeContainer = createHostNode('element', 'test-root');
    const nodeApp = testRenderer.createApp(defineComponent({
      setup: () => () => h(nodeComponent, { data: nodeState.value.data }),
    }));
    nodeApp.mount(nodeContainer);
    await nextTick();
    const mountedButton = findHost(nodeContainer, 'button');
    expect(mountedButton?.text).toBe('Inspect workflow');
    expect(findHosts(nodeContainer, 'span').some(node => node.text === 'Node fallback')).toBe(true);
    const stopPropagation = vi.fn();
    (mountedButton!.props.onClick as (event: Readonly<{ stopPropagation: () => void }>) => void)({
      stopPropagation,
    });
    expect(stopPropagation).toHaveBeenCalledOnce();
    expect(businessHandler).toHaveBeenCalledOnce();

    ownership.registration.dispose();
    await nextTick();
    nodeState.value = (mounted.flow().props.nodes as Node[])[0]!;
    await nextTick();
    expect(findHost(nodeContainer, 'button')).toBeUndefined();

    nodeApp.unmount();
    mounted.app.unmount();
    await nextTick();
    expect(activeSubscriptions).toBe(0);
    registry.dispose();
  });

  it('returns the exact eight-method facade so apply, get, reset, relayout, focus, and navigation stay core-conformant (AC6)', async () => {
    const api = await loadApi();
    const handlers = defineWorkflowInteractionHandlers({});
    const designer = createFacade(handlers);
    const mounted = await mountRenderer(api.VueWorkflowRenderer, rendererProps(designer, handlers));
    const exposedDesigner = (mounted.exposed().getDesigner as () => WorkflowDesignerFacade)();
    const moved = defineWorkflowDesign({
      ...initialDesign,
      nodes: {
        ...initialDesign.nodes,
        'step:start': { ...initialDesign.nodes['step:start'], position: { x: 144, y: 180 } },
      },
    });

    expect(exposedDesigner).toBe(designer);
    expect(Object.keys(exposedDesigner).sort()).toEqual([
      'applyDesign', 'dispose', 'focus', 'getCurrentDesign',
      'getInteractionAvailability', 'navigate', 'relayout', 'resetDesign',
    ]);
    expect(exposedDesigner.applyDesign(moved).design).toEqual(moved);
    expect(exposedDesigner.getCurrentDesign()).toEqual(moved);
    expect(exposedDesigner.resetDesign()).toEqual(initialDesign);
    expect(exposedDesigner.relayout().status).toBe('layout');
    expect(exposedDesigner.focus({
      kind: 'node', workflowPath: ['workflow:fixture'], id: 'step:start',
    }).accessibility.items).toContainEqual(expect.objectContaining({
      identity: expect.objectContaining({ id: 'step:start' }), focused: true,
    }));
    expect(exposedDesigner.navigate({
      command: 'next',
      current: { kind: 'node', workflowPath: ['workflow:fixture'], id: 'step:start' },
    }).status).toBe('computed');
    mounted.app.unmount();
  });

  it('builds ESM and declarations, packs a clean public consumer, preserves Vue Flow as a peer, and stays below 50 KiB gzip (AC6)', () => {
    const consumerRoot = mkdtempSync(resolve(tmpdir(), 'hexasync-vue-consumer-'));
    const modelArchive = resolve(consumerRoot, 'model.tgz');
    const profileArchive = resolve(consumerRoot, 'profile.tgz');
    const coreArchive = resolve(consumerRoot, 'core.tgz');
    const vueArchive = resolve(consumerRoot, 'vue-renderer.tgz');
    try {
      execFileSync('yarn', [
        'workspaces',
        'foreach',
        '-A',
        '--topological',
        '--include',
        '@beehexa/workflow-designer-model',
        '--include',
        '@beehexa/workflow-designer-profile',
        '--include',
        '@beehexa/workflow-designer-core',
        '--include',
        '@beehexa/workflow-designer-vue',
        'run',
        'build',
      ], { cwd: process.cwd(), stdio: 'pipe' });
      for (const [workspace, archive] of [
        ['@beehexa/workflow-designer-model', modelArchive],
        ['@beehexa/workflow-designer-profile', profileArchive],
        ['@beehexa/workflow-designer-core', coreArchive],
        ['@beehexa/workflow-designer-vue', vueArchive],
      ] as const) {
        execFileSync('yarn', ['workspace', workspace, 'pack', '--out', archive], {
          cwd: process.cwd(), stdio: 'pipe',
        });
      }
      writeFileSync(resolve(consumerRoot, 'package.json'), JSON.stringify({
        name: 'clean-vue-renderer-consumer', private: true, type: 'module',
        dependencies: {
          '@beehexa/workflow-designer-model': 'file:./model.tgz',
          '@beehexa/workflow-designer-profile': 'file:./profile.tgz',
          '@beehexa/workflow-designer-core': 'file:./core.tgz',
          '@beehexa/workflow-designer-vue': 'file:./vue-renderer.tgz',
          '@vue-flow/core': `file:${resolve(process.cwd(), 'node_modules/@vue-flow/core')}`,
          vue: `file:${resolve(process.cwd(), 'node_modules/vue')}`,
        },
      }));
      execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
        cwd: consumerRoot, stdio: 'pipe',
      });
      writeFileSync(resolve(consumerRoot, 'consumer.ts'), `
        import { h } from 'vue';
        import type {
          WorkflowDefinition,
          WorkflowDesignerFacade,
          WorkflowInteractionHandlers,
          WorkflowRendererScene,
        } from '@beehexa/workflow-designer-core';
        import {
          VueWorkflowRenderer,
          projectWorkflowSceneToVueFlow,
          type VueWorkflowRendererExpose,
          type VueWorkflowRendererProps,
          type VueWorkflowContentRegistry,
        } from '@beehexa/workflow-designer-vue';

        declare const workflow: WorkflowDefinition;
        declare const scene: WorkflowRendererScene;
        declare const designer: WorkflowDesignerFacade;
        declare const handlers: WorkflowInteractionHandlers;
        declare const content: VueWorkflowContentRegistry;
        const props: VueWorkflowRendererProps = { workflow, scene, designer, handlers, content };
        const vnode = h(VueWorkflowRenderer, props);
        const projection = projectWorkflowSceneToVueFlow({
          workflow,
          scene,
          availability: designer.getInteractionAvailability(),
          content,
        });
        declare const exposed: VueWorkflowRendererExpose;
        const exactDesigner: WorkflowDesignerFacade = exposed.getDesigner();
        void [vnode, projection, exactDesigner];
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
          const api = await import('@beehexa/workflow-designer-vue');
          process.stdout.write(JSON.stringify({
            component: typeof api.VueWorkflowRenderer === 'object',
            projection: typeof api.projectWorkflowSceneToVueFlow === 'function',
          }));
        `,
      ], { cwd: consumerRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
      expect(imported).toEqual({ component: true, projection: true });

      const builtEntry = resolve(packageRoot, 'dist/index.js');
      const declarationEntry = resolve(packageRoot, 'dist/index.d.ts');
      expect(existsSync(builtEntry)).toBe(true);
      expect(existsSync(declarationEntry)).toBe(true);
      const builtSource = readFileSync(builtEntry, 'utf8');
      expect(builtSource).toMatch(/from\s+['"]@vue-flow\/core['"]/);
      expect(gzipSync(builtSource).byteLength).toBeLessThanOrEqual(50 * 1024);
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

const story110SlotComponent = (
  slot: Story110Slot,
  calls: (slot: Story110Slot, context: unknown) => unknown,
): Component => defineComponent({
  name: `Story110${slot}`,
  props: { context: { type: Object, required: true } },
  setup: props => () => {
    calls(slot, props.context);
    return h('span', { 'data-story-110-slot': slot }, slot);
  },
});

const story110HostSlots = (root: HostNode): string[] => {
  const slots: string[] = [];
  const visit = (node: HostNode): void => {
    const slot = node.props['data-story-110-slot'];
    if (typeof slot === 'string') slots.push(slot);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return slots;
};

describe('Story 1.10 — Vue registered semantic content', () => {
  it(
    '[P0] mounts full and named-slot registrations with exact context, stable shell geometry, and mount/update/unmount signals',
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
        ] as const).map(slot => [slot, story110SlotComponent(slot, renderCalls)]),
      );
      const suppressedTitle = vi.fn(() => h('span', 'not mounted'));
      const content = new Proxy({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: structuredSlots,
          onLifecycle: lifecycle,
        },
        'story.card.full': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: {
            'full-content': story110SlotComponent('full-content', renderCalls),
            title: defineComponent({ setup: () => suppressedTitle }),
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
      const baseline = api.projectWorkflowSceneToVueFlow({
        workflow,
        scene: delivered.scene,
        availability: designer.getInteractionAvailability(),
      });
      const projection = api.projectWorkflowSceneToVueFlow({
        workflow,
        scene: delivered.scene,
        availability: designer.getInteractionAvailability(),
        content,
      });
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

      const mounted = projection.nodes.map(node => {
        const container = createHostNode('element', 'test-root');
        const nodeRef = shallowRef(node);
        const app = testRenderer.createApp(defineComponent({
          setup: () => () => {
            const current = nodeRef.value;
            return h(projection.nodeTypes[String(current.type)]!, { data: current.data });
          },
        }));
        app.mount(container);
        return { app, container, nodeRef };
      });
      await nextTick();
      expect(story110HostSlots(mounted[0]!.container)).toEqual([
        'leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer',
      ]);
      expect(story110HostSlots(mounted[1]!.container)).toEqual(['full-content']);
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
      const updatedProjection = api.projectWorkflowSceneToVueFlow({
        workflow,
        scene: updatedDelivery.scene,
        availability: designer.getInteractionAvailability(),
        content,
      });
      for (const [index, item] of mounted.entries()) {
        item.nodeRef.value = updatedProjection.nodes[index]!;
      }
      await nextTick();
      const updateSignals = lifecycle.mock.calls
        .filter(([signal]) => (signal as Row).phase === 'update');
      expect(updateSignals).toHaveLength(8);
      expect(updateSignals.every(([signal]) =>
        (signal as Row).context === updatedDelivery.contexts[0]
        || (signal as Row).context === updatedDelivery.contexts[1])).toBe(true);
      for (const item of mounted) item.app.unmount();
      await nextTick();
      expect(lifecycle.mock.calls.filter(([signal]) => (signal as Row).phase === 'unmount'))
        .toHaveLength(8);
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
      expect(() => api.projectWorkflowSceneToVueFlow({
        workflow,
        scene,
        availability: createFacade().getInteractionAvailability(),
        content: noDeliveryRegistry,
      })).not.toThrow();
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
          adapter: 'vue',
          slots: { title: defineComponent({ setup: () => () => h('span', 'inherited') }) },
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
            'story.card.slots': { schemaVersion: 2, adapter: 'vue', slots: {} },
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
              adapter: 'vue',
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
              adapter: 'vue',
              slots: {
                'full-content': defineComponent({
                  setup: () => () => {
                    throw new Error('trusted Vue content failed');
                  },
                }),
              },
            },
          },
        },
      ] as const;

      for (const failure of failures) {
        const onContentDiagnostic = vi.fn();
        const projection = api.projectWorkflowSceneToVueFlow({
          workflow,
          scene: oneNodeScene,
          availability: createFacade().getInteractionAvailability(),
          content: failure.content,
          onContentDiagnostic,
        });
        const node = projection.nodes[0]!;
        const container = createHostNode('element', 'test-root');
        const app = testRenderer.createApp(defineComponent({
          setup: () => () => h(projection.nodeTypes[String(node.type)]!, { data: node.data }),
        }));
        app.mount(container);
        await nextTick();
        const fallback = findHost(container, 'span');
        expect(fallback?.text).toContain(startStep.label);
        expect(fallback?.props.role).toBe('group');
        expect(fallback?.props['aria-label']).toBe('Start workflow step');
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
        app.unmount();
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
      const PublicContent = defineComponent({
        props: ['context'],
        setup: props => () => h(
          'strong',
          { 'data-public-content': '' },
          String(((props.context as Row).sourceStep as Row).id),
        ),
      });
      const lifecycle = vi.fn();
      const contentState = shallowRef<Row>({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: { title: PublicContent },
          onLifecycle: lifecycle,
        },
      });
      const rendererContainer = createHostNode('element', 'public-renderer-root');
      const rendererApp = testRenderer.createApp(defineComponent({
        setup: () => () => h(api.VueWorkflowRenderer, rendererProps(
          designer,
          handlers,
          {
            scene: oneNodeScene,
            content: contentState.value,
            onDiagnostic: emittedDiagnostic,
          },
        )),
      }));
      rendererApp.mount(rendererContainer);
      await nextTick();
      const flow = (): HostNode => {
        const value = findHost(rendererContainer, 'vue-flow-stub');
        if (value === undefined) throw new Error('Expected public renderer flow');
        return value;
      };
      const nodeState = shallowRef((flow().props.nodes as readonly Row[])[0]!);
      const projectedContainer = createHostNode('element', 'projected-node-root');
      const projectedApp = testRenderer.createApp(defineComponent({
        setup: () => () => {
          const node = nodeState.value;
          const component = (flow().props.nodeTypes as Readonly<Record<string, Component>>)[
            String(node.type)
          ]!;
          return h(component, { data: node.data });
        },
      }));
      projectedApp.mount(projectedContainer);
      await nextTick();

      expect(findHost(projectedContainer, 'strong')?.text).toBe('step:start');
      expect(lifecycle.mock.calls.map(([signal]) => (signal as Row).phase)).toEqual(['mount']);

      contentState.value = {};
      await nextTick();
      nodeState.value = (flow().props.nodes as readonly Row[])[0]!;
      await nextTick();
      expect(lifecycle.mock.calls.map(([signal]) => (signal as Row).phase)).toEqual([
        'mount',
        'unmount',
      ]);
      expect(findHost(projectedContainer, 'strong')).toBeUndefined();
      await vi.waitFor(() => expect(diagnosticHandler.mock.calls.filter(([context]) =>
        ((context as Row).diagnostic as Row).code === 'DESIGNER_CONTENT_REGISTRATION_MISSING'))
        .toHaveLength(1));
      const handlerContent = diagnosticHandler.mock.calls.find(([context]) =>
        ((context as Row).diagnostic as Row).code === 'DESIGNER_CONTENT_REGISTRATION_MISSING')?.[0];
      const emittedContent = emittedDiagnostic.mock.calls.find(([context]) =>
        ((context as Row).diagnostic as Row).code === 'DESIGNER_CONTENT_REGISTRATION_MISSING')?.[0];
      expect(emittedContent).toBeDefined();
      expect((handlerContent as Row).diagnostic).toBe((emittedContent as Row).diagnostic);
      projectedApp.unmount();
      rendererApp.unmount();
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
      const throwingTitle = vi.fn();
      const ThrowingTitle = defineComponent({
        setup: () => () => {
          throwingTitle();
          throw new Error('structured title failed');
        },
      });
      const Body = defineComponent({
        setup: () => () => h('span', { 'data-structured-body': '' }, 'body survived'),
      });
      const ReplacementTitle = defineComponent({
        setup: () => () => h('span', { 'data-replacement-title': '' }, 'replacement'),
      });
      const diagnostics = vi.fn();
      const timeline: string[] = [];
      const oldLifecycle = vi.fn((signal: Row) => {
        timeline.push(`old:${String(signal.phase)}:${String(signal.slot)}`);
      });
      const nextLifecycle = vi.fn((signal: Row) => {
        timeline.push(`next:${String(signal.phase)}:${String(signal.slot)}`);
      });
      const project = (
        content: Row,
        targetScene: typeof scene = oneNodeScene,
      ) => api.projectWorkflowSceneToVueFlow({
        workflow,
        scene: targetScene,
        availability: createFacade().getInteractionAvailability(),
        content,
        onContentDiagnostic: diagnostics,
      });
      const originalContent = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: { title: ThrowingTitle, body: Body },
          onLifecycle: oldLifecycle,
        },
      };
      const initial = project(originalContent);
      const nodeState = shallowRef(initial.nodes[0]!);
      const component = initial.nodeTypes[String(initial.nodes[0]!.type)]!;
      const container = createHostNode('element', 'projected-node-root');
      const app = testRenderer.createApp(defineComponent({
        setup: () => () => h(component, { data: nodeState.value.data }),
      }));
      app.mount(container);
      await nextTick();

      const titleSlot = findHosts(container, 'span')
        .find(host => host.props['data-hexasync-content-slot'] === 'title');
      expect(titleSlot).toBeDefined();
      expect(findHosts(titleSlot!, 'span')
        .some(host => host !== titleSlot && host.props['data-hexasync-text-fallback'] === ''))
        .toBe(true);
      expect(findHosts(container, 'span')
        .some(host => host.props['data-structured-body'] === '' && host.text === 'body survived'))
        .toBe(true);
      expect(diagnostics).toHaveBeenCalledTimes(1);
      expect((diagnostics.mock.calls[0]?.[0] as Row).safeDetails).toMatchObject({ slot: 'title' });
      expect(timeline.some(entry => entry.endsWith(':title'))).toBe(false);
      expect(timeline).toContain('old:mount:body');
      const throwsAfterFailure = throwingTitle.mock.calls.length;
      const lifecycleAfterMount = timeline.length;

      nodeState.value = { ...initial.nodes[0]! };
      await nextTick();
      expect(throwingTitle).toHaveBeenCalledTimes(throwsAfterFailure);
      expect(timeline).toHaveLength(lifecycleAfterMount);
      expect(timeline.some(entry => entry.endsWith(':title'))).toBe(false);

      const withoutTitle = {
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: { body: Body },
          onLifecycle: oldLifecycle,
        },
      };
      nodeState.value = project(withoutTitle).nodes[0]!;
      await nextTick();
      nodeState.value = project(originalContent).nodes[0]!;
      await nextTick();
      expect(diagnostics).toHaveBeenCalledTimes(2);

      const replacement = project({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: { title: ReplacementTitle, body: Body },
          onLifecycle: nextLifecycle,
        },
      });
      nodeState.value = replacement.nodes[0]!;
      await nextTick();
      expect(findHosts(container, 'span')
        .some(host => host.props['data-replacement-title'] === '' && host.text === 'replacement'))
        .toBe(true);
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
      nodeState.value = project({
        'story.card.slots': {
          schemaVersion: 1,
          adapter: 'vue',
          slots: { title: ReplacementTitle, body: Body },
          onLifecycle: nextLifecycle,
        },
      }, switchedScene).nodes[0]!;
      await nextTick();
      expect(timeline.slice(beforePathSwitch).filter(entry => entry.endsWith(':body'))).toEqual([
        'next:unmount:body',
        'next:mount:body',
      ]);

      app.unmount();
    },
  );
});
