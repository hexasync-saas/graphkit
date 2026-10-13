import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type ConnectionAppearance = Readonly<{
  color: string;
  edge: Readonly<{ path: string; stroke: string }>;
  marker: Readonly<{ form: string; placement: string }>;
  sourceHandle: Readonly<{ form: string }>;
  targetHandle: Readonly<{ form: string }>;
}>;
type ConnectionProvenance = Readonly<{
  ruleId: string;
  priority: number;
  endpointSpecificity: 1 | 2;
  declarationIndex: number;
  outcome: 'matched';
}>;
type ConnectionTrace = Readonly<{
  precedence: readonly string[];
  matches: readonly ConnectionProvenance[];
  winner: ConnectionProvenance | null;
}>;
type ScenePort = Readonly<{
  id: string;
  nodeId: string;
  side: 'top' | 'right' | 'bottom' | 'left';
  offset: number;
  point: Readonly<{ x: number; y: number }>;
  connectionAppearance?: ConnectionAppearance;
}>;
type SceneNode = Readonly<{
  id: string;
  workflowPath: readonly string[];
  classification: Readonly<{ shapeId: string }>;
  bounds: Readonly<{ x: number; y: number; width: number; height: number }>;
  ports: readonly ScenePort[];
}>;
type SceneRoute = Readonly<{
  id: string;
  workflowPath: readonly string[];
  source: Readonly<{ id: string }>;
  target: Readonly<{ id: string }>;
  sourcePortId: string;
  targetPortId: string;
  points: readonly Readonly<{ readonly x: number; readonly y: number }>[];
  localPoints: readonly Readonly<{ readonly x: number; readonly y: number }>[];
  style?: Row;
  visualLabel: string;
  accessibleName: string;
  connectionAppearance: ConnectionAppearance;
  connectionTrace: ConnectionTrace;
  label: Readonly<{
    text: string;
    anchor: Readonly<{ readonly x: number; readonly y: number }>;
    localAnchor: Readonly<{ readonly x: number; readonly y: number }>;
  }>;
  crossings: readonly Readonly<{
    edgeIds: readonly [string, string];
    point: Readonly<{ readonly x: number; readonly y: number }>;
    localPoint: Readonly<{ readonly x: number; readonly y: number }>;
    treatment: Readonly<{
      mode: 'bridge' | 'gap' | 'halo' | 'elevation';
      edgeId: string;
      from: Readonly<{ readonly x: number; readonly y: number }>;
      to: Readonly<{ readonly x: number; readonly y: number }>;
      localFrom: Readonly<{ readonly x: number; readonly y: number }>;
      localTo: Readonly<{ readonly x: number; readonly y: number }>;
    }>;
  }>[];
}>;
type DiagnosticMarker = Readonly<{
  id: string;
  kind: 'missing-target';
  workflowPath: readonly string[];
  routeId: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetIdentity: string;
  sourcePoint: Readonly<{ x: number; y: number }>;
  point: Readonly<{ x: number; y: number }>;
  accessibleName: string;
  diagnosticId: string;
}>;
type Diagnostic = Readonly<{
  id: string;
  code: string;
  severity: string;
  phase: string;
  workflowPath: readonly string[];
  sourceStepIdentity?: string;
  sourcePath?: readonly string[];
  routeId?: string;
  targetIdentity?: string;
  safeDetails: Row;
}>;
type CompileResult = Readonly<{
  ok: boolean;
  scene?: Readonly<{
    theme: Readonly<{ tokens: Readonly<Record<string, string | number>> }>;
    nodes: readonly SceneNode[];
    routes: readonly SceneRoute[];
    diagnosticMarkers: readonly DiagnosticMarker[];
  }>;
  diagnostics: readonly Diagnostic[];
}>;
type Compile = (input: Readonly<{
  profile: Row;
  workflow: Row;
  design: Row;
  registrations: readonly Row[];
}>) => Promise<CompileResult>;
type Api = Readonly<{ compile?: Compile }>;

const api = publicApi as unknown as Api;

const requireCompile = (): Compile => {
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public profile-to-scene compiler');
  return api.compile;
};

const shape = (geometry: 'rectangle' | 'hexagon' | 'diamond'): Row => ({
  geometry,
  sizing: { mode: 'fixed', width: 260, height: 76 },
});

const nodeRule = (id: string, stepId: string, shapeId: string): Row => ({
  id,
  enabled: true,
  priority: 10,
  matcher: { id: stepId },
  result: { shapeId },
});

const appearance = (
  color: string,
  edgePath = 'orthogonal',
  markerForm = 'closed-triangle',
): MutableRow => ({
  color,
  edge: { path: edgePath, stroke: 'dash-dot' },
  marker: { form: markerForm, placement: 'end' },
  sourceHandle: { form: 'pill' },
  targetHandle: { form: 'triangle' },
});

const connectivityRule = (
  id: string,
  priority: number,
  selector: Row,
  resolvedAppearance: MutableRow,
): Row => ({
  id,
  enabled: true,
  priority,
  selector,
  appearance: resolvedAppearance,
  description: `ATDD rule ${id}`,
});

const profile = (
  connectivityRules: readonly Row[],
  nodeRules: readonly Row[] = [
    nodeRule('classify-source', 'source', 'source-shape'),
    nodeRule('classify-target', 'target', 'target-shape'),
  ],
): Row => ({
  schemaVersion: 1,
  metadata: { id: 'connection-atdd', name: 'Connection ATDD' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: shape('rectangle'),
    unknown: shape('rectangle'),
    'source-shape': shape('hexagon'),
    'target-shape': shape('diamond'),
    other: shape('rectangle'),
  },
  nodeRules,
  connectivityRules,
  canvas: {},
  sampleWorkflows: [],
});

const registration: Row = {
  hostId: 'connection-atdd',
  routeId: 'connection-preview',
  protocolVersion: 1,
  adapter: { id: 'connection-adapter', protocolVersion: 1, capabilities: [] },
};

const compilerInput = (
  designerProfile: Row,
  workflow: Row = {
    id: 'connection-preview',
    name: 'Connection preview',
    steps: [
      { id: 'source', rootStep: true, name: 'Source', next: 'target' },
      { id: 'target', name: 'Target' },
    ],
  },
  design: Row = {
    schemaVersion: 1,
    workflowPath: ['connection-preview'],
    nodes: {},
    edges: {},
  },
) => ({ profile: designerProfile, workflow, design, registrations: [registration] });

const requireScene = (result: CompileResult): NonNullable<CompileResult['scene']> => {
  expect(result.ok).toBe(true);
  expect(result.scene).toBeDefined();
  if (result.scene === undefined) throw new Error('Expected compiled scene');
  return result.scene;
};

const requireSingleRoute = (result: CompileResult): SceneRoute => {
  const routes = requireScene(result).routes;
  expect(routes).toHaveLength(1);
  if (routes[0] === undefined) throw new Error('Expected one compiled route');
  return routes[0];
};

const routePort = (
  scene: NonNullable<CompileResult['scene']>,
  portId: string,
): ScenePort => {
  const port = scene.nodes.flatMap(node => node.ports).find(candidate => candidate.id === portId);
  expect(port, `route-specific port ${portId}`).toBeDefined();
  if (port === undefined) throw new Error(`Missing route-specific port ${portId}`);
  return port;
};

const precedence = [
  'priority:desc',
  'endpointSpecificity:desc',
  'declarationIndex:asc',
  'ruleId:asc',
] as const;

describe('Story 1.8 — endpoint-aware connection styling', () => {
  it('[P0] matches resolved endpoint shapes and reports deterministic precedence and trace', async () => {
    const winningAppearance = appearance('#2563eb', 'bezier', 'diamond');
    const rules = [
      connectivityRule('lower-priority-pair', 40, {
        sourceShapeId: 'source-shape', targetShapeId: 'target-shape',
      }, appearance('#64748b')),
      connectivityRule('source-only', 50, { sourceShapeId: 'source-shape' }, appearance('#0f766e')),
      connectivityRule('target-only', 50, { targetShapeId: 'target-shape' }, appearance('#7c3aed')),
      connectivityRule('zeta-pair-winner', 50, {
        sourceShapeId: 'source-shape', targetShapeId: 'target-shape',
      }, winningAppearance),
      connectivityRule('alpha-later-pair', 50, {
        sourceShapeId: 'source-shape', targetShapeId: 'target-shape',
      }, appearance('#be123c')),
    ];
    const first = await requireCompile()(compilerInput(profile(rules)));
    const second = await requireCompile()(compilerInput(profile(rules.map(rule => ({ ...rule })))));
    const firstRoute = requireSingleRoute(first);
    requireSingleRoute(second);
    const expectedMatches: readonly ConnectionProvenance[] = [
      { ruleId: 'zeta-pair-winner', priority: 50, endpointSpecificity: 2, declarationIndex: 3, outcome: 'matched' },
      { ruleId: 'alpha-later-pair', priority: 50, endpointSpecificity: 2, declarationIndex: 4, outcome: 'matched' },
      { ruleId: 'source-only', priority: 50, endpointSpecificity: 1, declarationIndex: 1, outcome: 'matched' },
      { ruleId: 'target-only', priority: 50, endpointSpecificity: 1, declarationIndex: 2, outcome: 'matched' },
      { ruleId: 'lower-priority-pair', priority: 40, endpointSpecificity: 2, declarationIndex: 0, outcome: 'matched' },
    ];

    expect(firstRoute.connectionAppearance).toEqual(winningAppearance);
    expect(firstRoute.connectionTrace).toEqual({
      precedence,
      matches: expectedMatches,
      winner: expectedMatches[0],
    });
    expect(first.diagnostics).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH',
      severity: 'warning',
      phase: 'workflow',
      workflowPath: ['connection-preview'],
      routeId: firstRoute.id,
      sourcePath: ['$["connectivityRules"]'],
      safeDetails: { precedence, matches: expectedMatches, winner: expectedMatches[0] },
    }));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('[P0] emits the exact theme-derived default appearance and null-winner trace when no rule matches', async () => {
    const result = await requireCompile()(compilerInput(profile([
      connectivityRule('other-only', 100, { sourceShapeId: 'other' }, appearance('#dc2626')),
      { ...connectivityRule('disabled-pair', 200, {
        sourceShapeId: 'source-shape', targetShapeId: 'target-shape',
      }, appearance('#16a34a')), enabled: false },
    ])));
    const route = requireSingleRoute(result);

    expect(route.connectionAppearance).toEqual({
      color: '#94a3b8',
      edge: { path: 'orthogonal', stroke: 'solid' },
      marker: { form: 'closed-triangle', placement: 'end' },
      sourceHandle: { form: 'circle' },
      targetHandle: { form: 'circle' },
    });
    expect(route.connectionAppearance.color).toBe(requireScene(result).theme.tokens['connection.stroke']);
    expect(route.connectionTrace).toEqual({ precedence, matches: [], winner: null });
    expect(result.diagnostics.map(diagnostic => diagnostic.code))
      .not.toContain('DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH');
  });

  it('[P0] projects one detached frozen appearance through the edge, marker, and both route handles without caller mutation', async () => {
    const declaredAppearance = appearance('#1d4ed8', 'smooth-step', 'open-chevron');
    const source = compilerInput(profile([
      connectivityRule('atomic-pair', 50, {
        sourceShapeId: 'source-shape', targetShapeId: 'target-shape',
      }, declaredAppearance),
    ]));
    const before = JSON.stringify(source);
    const descriptors = Object.getOwnPropertyDescriptors(declaredAppearance);
    const result = await requireCompile()(source);
    const scene = requireScene(result);
    const route = requireSingleRoute(result);
    const sourcePort = routePort(scene, route.sourcePortId);
    const targetPort = routePort(scene, route.targetPortId);

    expect(route.connectionAppearance).toEqual(declaredAppearance);
    expect(route.connectionAppearance).not.toBe(declaredAppearance);
    expect(sourcePort.connectionAppearance).toBe(route.connectionAppearance);
    expect(targetPort.connectionAppearance).toBe(route.connectionAppearance);
    expect(Object.keys(route.connectionAppearance)).toEqual([
      'color', 'edge', 'marker', 'sourceHandle', 'targetHandle',
    ]);
    expect(route.connectionAppearance.edge).not.toHaveProperty('color');
    expect(route.connectionAppearance.marker).not.toHaveProperty('color');
    expect(route.connectionAppearance.sourceHandle).not.toHaveProperty('color');
    expect(route.connectionAppearance.targetHandle).not.toHaveProperty('color');
    for (const value of [
      result, result.diagnostics, scene, scene.routes, route, route.connectionAppearance,
      route.connectionAppearance.edge, route.connectionAppearance.marker,
      route.connectionAppearance.sourceHandle, route.connectionAppearance.targetHandle,
      sourcePort, targetPort,
      route.label, route.label.anchor, route.label.localAnchor,
    ]) expect(Object.isFrozen(value)).toBe(true);
    expect(JSON.stringify(source)).toBe(before);
    expect(Object.getOwnPropertyDescriptors(declaredAppearance)).toEqual(descriptors);
    expect(Object.isFrozen(source.profile)).toBe(false);
    expect(Object.isFrozen(source.workflow)).toBe(false);
    expect(Object.isFrozen(source.design)).toBe(false);
    expect(Object.isFrozen(declaredAppearance)).toBe(false);
  });

  it.each([
    { position: { x: 600, y: 100 }, side: 'right' },
    { position: { x: 100, y: 600 }, side: 'bottom' },
  ] as const)('[P0] keeps routed, authored and default handle fractions aligned with canonical points on $side routes', async ({ position, side }) => {
    const result = await requireCompile()(compilerInput(profile([], []), {
      id: 'connection-preview', name: 'Port coordinates', routingFamily: 'hexasync-workflows',
      steps: [{ id: 'source', rootStep: true, next: 'target' }, { id: 'target' }, { id: 'isolated' }],
    }, {
      schemaVersion: 1, workflowPath: ['connection-preview'], edges: {},
      nodes: {
        source: { nodeId: 'source', workflowPath: ['connection-preview'], position: { x: 100, y: 100 },
          ports: { authored: { portId: 'authored', side: 'top', offset: 0.25 } } },
        target: { nodeId: 'target', workflowPath: ['connection-preview'], position },
      },
    }));
    const scene = requireScene(result);
    const route = requireSingleRoute(result);
    const sourcePort = routePort(scene, route.sourcePortId);
    const targetPort = routePort(scene, route.targetPortId);
    expect(sourcePort.side).toBe(side);
    expect(sourcePort.point).toEqual(route.points[0]);
    expect(targetPort.point).toEqual(route.points.at(-1));
    expect(scene.nodes.find(node => node.id === 'source')?.ports.find(port => port.id === 'authored')?.offset).toBe(0.25);
    expect(scene.nodes.find(node => node.id === 'isolated')?.ports.map(port => port.offset)).toEqual([0.5, 0.5]);
    for (const node of scene.nodes) for (const port of node.ports) {
      expect(port.offset).toBeGreaterThanOrEqual(0);
      expect(port.offset).toBeLessThanOrEqual(1);
      const { x, y, width, height } = node.bounds;
      expect(port.point.x).toBeCloseTo(port.side === 'left' ? x : port.side === 'right' ? x + width : x + port.offset * width, 8);
      expect(port.point.y).toBeCloseTo(port.side === 'top' ? y : port.side === 'bottom' ? y + height : y + port.offset * height, 8);
    }
  });

  it('[P0] keeps conditional text and explicit proper-crossing treatment independent of connection color', async () => {
    const sameColor = appearance('#475569');
    const semanticProfile = profile([
      connectivityRule('all-source-routes', 10, { sourceShapeId: 'source-shape' }, sameColor),
    ], [
      nodeRule('classify-source', 'source', 'source-shape'),
      nodeRule('classify-crossing-source', 'crossing-source', 'source-shape'),
      nodeRule('classify-target', 'target', 'target-shape'),
      nodeRule('classify-other-target', 'other-target', 'target-shape'),
    ]);
    const workflow: Row = {
      id: 'connection-preview',
      name: 'Semantic routes',
      steps: [
        {
          id: 'source', rootStep: true, name: 'Decision',
          next: { if: '{{ approved }}', then: 'target', else: 'other-target' },
        },
        { id: 'crossing-source', name: 'Crossing source', next: 'other-target' },
        { id: 'target', name: 'Approved' },
        { id: 'other-target', name: 'Rejected' },
      ],
    };
    const baseline = await requireCompile()(compilerInput(semanticProfile, workflow));
    const baselineRoutes = requireScene(baseline).routes;
    const edges = Object.fromEntries(baselineRoutes.map((route, index) => [route.id, {
      workflowPath: ['connection-preview'],
      edgeId: route.id,
      waypoints: index % 2 === 0
        ? [{ x: 400, y: 100 }, { x: 400, y: 400 }]
        : [{ x: 200, y: 250 }, { x: 600, y: 250 }],
    }]));
    const result = await requireCompile()(compilerInput(semanticProfile, workflow, {
      schemaVersion: 1,
      workflowPath: ['connection-preview'],
      nodes: {},
      edges,
    }));
    const routes = requireScene(result).routes;
    const conditionalRoutes = routes.filter(route => ['YES', 'NO'].includes(route.visualLabel));
    const crossing = routes.flatMap(route => route.crossings)[0];

    expect(conditionalRoutes.map(route => route.visualLabel).sort()).toEqual(['NO', 'YES']);
    expect(conditionalRoutes.every(route => route.accessibleName.trim().length > 0)).toBe(true);
    expect(new Set(conditionalRoutes.map(route => route.connectionAppearance.color))).toEqual(new Set(['#475569']));
    for (const route of routes) {
      const routeFrame = {
        x: route.points[0]!.x - route.localPoints[0]!.x,
        y: route.points[0]!.y - route.localPoints[0]!.y,
      };
      expect(route.label.text).toBe(route.visualLabel);
      expect({
        x: route.label.localAnchor.x + routeFrame.x,
        y: route.label.localAnchor.y + routeFrame.y,
      }).toEqual(route.label.anchor);
    }
    expect(crossing).toBeDefined();
    expect(crossing?.edgeIds).toHaveLength(2);
    expect(crossing?.edgeIds[0]).not.toBe(crossing?.edgeIds[1]);
    expect(crossing?.treatment.mode).toMatch(/^(bridge|gap|halo|elevation)$/);
    expect(crossing).not.toHaveProperty('join');
    expect(crossing).not.toHaveProperty('merge');
    expect(crossing).not.toHaveProperty('color');
    if (crossing === undefined) throw new Error('Expected one proper crossing.');
    const owningRoute = routes.find(route => route.id === crossing.treatment.edgeId);
    if (owningRoute === undefined) throw new Error('Expected crossing treatment owner.');
    const frame = {
      x: owningRoute.points[0]!.x - owningRoute.localPoints[0]!.x,
      y: owningRoute.points[0]!.y - owningRoute.localPoints[0]!.y,
    };
    expect({
      x: crossing.localPoint.x + frame.x,
      y: crossing.localPoint.y + frame.y,
    }).toEqual(crossing.point);
    expect({
      x: crossing.treatment.localFrom.x + frame.x,
      y: crossing.treatment.localFrom.y + frame.y,
    }).toEqual(crossing.treatment.from);
    expect({
      x: crossing.treatment.localTo.x + frame.x,
      y: crossing.treatment.localTo.y + frame.y,
    }).toEqual(crossing.treatment.to);
  });

  it('keeps authored edge style from overriding the atomic connection identity', async () => {
    const resolvedAppearance = appearance('#1d4ed8', 'bezier', 'diamond');
    const designerProfile = profile([
      connectivityRule('authoritative-pair', 50, {
        sourceShapeId: 'source-shape', targetShapeId: 'target-shape',
      }, resolvedAppearance),
    ]);
    const baseline = await requireCompile()(compilerInput(designerProfile));
    const routeId = requireSingleRoute(baseline).id;
    const result = await requireCompile()(compilerInput(designerProfile, {
      id: 'connection-preview',
      name: 'Connection preview',
      steps: [
        { id: 'source', rootStep: true, name: 'Source', next: 'target' },
        { id: 'target', name: 'Target' },
      ],
    }, {
      schemaVersion: 1,
      workflowPath: ['connection-preview'],
      nodes: {},
      edges: {
        [routeId]: {
          workflowPath: ['connection-preview'],
          edgeId: routeId,
          style: {
            stroke: '#dc2626',
            strokeDasharray: '1 1',
            dashed: true,
            pathForm: 'straight',
            strokeForm: 'solid',
            markerForm: 'bar',
            markerPlacement: 'start',
            markerColor: '#dc2626',
            sourceHandleForm: 'square',
            targetHandleForm: 'square',
            marker: 'bar',
            path: 'straight',
            sourceHandle: 'square',
            targetHandle: 'square',
            strokeWidth: 7,
            opacity: 0.4,
          },
        },
      },
    }));
    const route = requireSingleRoute(result);

    expect(route.connectionAppearance).toEqual(resolvedAppearance);
    expect(route.style).toEqual({ strokeWidth: 7, opacity: 0.4 });
  });

  it('accepts exactly 65,536 connectivity operations with no matching trace allocations', async () => {
    const resolvedAppearance = appearance('#1d4ed8');
    const rules = Array.from({ length: 2_048 }, (_, index) =>
      connectivityRule(`rule-${index}`, 0, { sourceShapeId: 'other' }, resolvedAppearance));
    const steps = Array.from({ length: 32 }, (_, index) => [
      { id: `source-${index}`, ...(index === 0 ? { rootStep: true } : {}), next: `target-${index}` },
      { id: `target-${index}` },
    ]).flat();
    const nodes = Object.fromEntries(steps.map((step, index) => [step.id, {
      workflowPath: ['connection-preview'],
      nodeId: step.id,
      position: { x: index % 2 === 0 ? 0 : 500, y: Math.floor(index / 2) * 250 },
    }]));
    const result = await requireCompile()(compilerInput(profile(rules, []), {
      id: 'connection-preview',
      name: 'Exact connectivity operations',
      steps,
    }, {
      schemaVersion: 1,
      workflowPath: ['connection-preview'],
      nodes,
      edges: {},
    }));
    const scene = requireScene(result);
    expect(scene.nodes.map(node => node.classification.shapeId)).toEqual(steps.map(() => 'default'));
    expect(scene.routes).toHaveLength(32);
    for (const route of scene.routes) {
      expect(route.connectionTrace.matches).toEqual([]);
      expect(route.connectionTrace.winner).toBeNull();
    }
  });

  it('accepts exactly 32,768 matching connectivity trace allocations with complete ordered provenance', async () => {
    const resolvedAppearance = appearance('#1d4ed8');
    const rules = Array.from({ length: 2_048 }, (_, index) =>
      connectivityRule(`rule-${index}`, 0, { sourceShapeId: 'default' }, resolvedAppearance));
    const steps = Array.from({ length: 17 }, (_, index) => ({
      id: `step-${index}`,
      ...(index === 0 ? { rootStep: true } : {}),
      ...(index === 16 ? {} : { next: `step-${index + 1}` }),
    }));
    const result = await requireCompile()(compilerInput(profile(rules, []), {
      id: 'connection-preview',
      name: 'Exact connectivity trace allocations',
      steps,
    }));
    const scene = requireScene(result);
    expect(scene.routes).toHaveLength(16);
    const expectedMatches = rules.map((rule, declarationIndex) => ({
      ruleId: rule.id,
      priority: 0,
      endpointSpecificity: 1,
      declarationIndex,
      outcome: 'matched',
    }));
    for (const route of scene.routes) {
      expect(route.connectionTrace.matches).toEqual(expectedMatches);
      expect(route.connectionTrace.winner).toEqual(expectedMatches[0]);
      expect(route.connectionAppearance).toEqual(resolvedAppearance);
    }
  });

  it('preflights the aggregate route-by-rule budget before matching or trace allocation', async () => {
    const sharedAppearance = appearance('#1d4ed8');
    const rules = Array.from({ length: 2_048 }, (_, index) =>
      connectivityRule(`rule-${index}`, 0, { sourceShapeId: 'default' }, sharedAppearance));
    // 65,537 is prime, so no admitted route-by-rule product can be maximum + 1.
    // With 2,048 rules, 33 actual routes are the next attainable product after 65,536.
    const steps = Array.from({ length: 34 }, (_, index) => ({
      id: `step-${index}`,
      ...(index === 0 ? { rootStep: true } : {}),
      name: `Step ${index}`,
      ...(index === 33 ? {} : { next: `step-${index + 1}` }),
    }));
    const result = await requireCompile()(compilerInput(profile(rules, []), {
      id: 'connection-preview',
      name: 'Connectivity budget',
      steps,
    }));

    expect(result.ok).toBe(false);
    expect(result.scene).toBeUndefined();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED',
        severity: 'error',
        phase: 'workflow',
        sourcePath: ['$["connectivityRules"]'],
        safeDetails: {
          limit: 'operations',
          maximum: 65_536,
        },
      }),
    ]);
    const disabledRules = rules.map(rule => ({ ...rule, enabled: false }));
    const disabledResult = await requireCompile()(compilerInput(profile(disabledRules, []), {
      id: 'connection-preview',
      name: 'Disabled connectivity rules consume no budget',
      steps,
    }));
    expect(disabledResult.diagnostics.map(diagnostic => diagnostic.code))
      .not.toContain('DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED');

    const traceSteps = Array.from({ length: 18 }, (_, index) => ({
      id: `trace-step-${index}`,
      ...(index === 0 ? { rootStep: true } : {}),
      name: `Trace step ${index}`,
      ...(index === 17 ? {} : { next: `trace-step-${index + 1}` }),
    }));
    const traceResult = await requireCompile()(compilerInput(profile(rules, []), {
      id: 'connection-preview',
      name: 'Connectivity trace budget',
      steps: traceSteps,
    }));
    expect(traceResult.ok).toBe(false);
    expect(traceResult.scene).toBeUndefined();
    expect(traceResult.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED',
        safeDetails: {
          limit: 'trace-allocations',
          maximum: 32_768,
        },
      }),
    ]);
  });

  it('[P0] emits a textual diagnostic terminus without fabricating a missing target or partial route', async () => {
    const result = await requireCompile()(compilerInput(
      profile([]),
      {
        id: 'connection-preview',
        name: 'Missing target',
        steps: [{ id: 'source', rootStep: true, name: 'Source', next: 'absent' }],
      },
    ));
    const scene = requireScene(result);
    const diagnostic = result.diagnostics.find(candidate => candidate.code === 'ROUTE_TARGET_MISSING');
    const marker = scene.diagnosticMarkers[0];

    expect(scene.nodes.map(node => node.id)).toEqual(['source']);
    expect(scene.routes).toEqual([]);
    expect(diagnostic).toMatchObject({
      code: 'ROUTE_TARGET_MISSING',
      phase: 'workflow',
      workflowPath: ['connection-preview'],
      sourceStepIdentity: 'source',
      sourcePath: ['next'],
      targetIdentity: 'absent',
    });
    expect(scene.diagnosticMarkers).toHaveLength(1);
    expect(marker).toMatchObject({
      kind: 'missing-target',
      workflowPath: ['connection-preview'],
      sourceNodeId: 'source',
      targetIdentity: 'absent',
      diagnosticId: diagnostic?.id,
    });
    expect(marker?.routeId).toBe(diagnostic?.routeId);
    expect(marker?.accessibleName).toContain('absent');
    expect(marker?.sourcePortId).not.toBe('');
    expect(marker?.sourcePoint).toEqual(
      scene.nodes[0]?.ports.find(port => port.id === marker?.sourcePortId)?.point,
    );
    expect(marker?.point).toEqual({ x: expect.any(Number), y: expect.any(Number) });
    expect(Object.isFrozen(scene.diagnosticMarkers)).toBe(true);
    expect(Object.isFrozen(marker)).toBe(true);
    expect(Object.isFrozen(marker?.point)).toBe(true);
    expect(Object.isFrozen(marker?.sourcePoint)).toBe(true);
  });

  it('keeps exact diagnostic correlation and distinct termini for multiple missing branches', async () => {
    const longTarget = `missing-${'x'.repeat(5_000)}`;
    const result = await requireCompile()(compilerInput(
      profile([]),
      {
        id: 'connection-preview',
        name: 'Several missing targets',
        steps: [{
          id: 'source',
          rootStep: true,
          name: 'Source',
          next: { if: '{{ condition }}', then: longTarget, else: 'missing-short' },
        }],
      },
    ));
    const scene = requireScene(result);
    const markers = scene.diagnosticMarkers;
    const diagnosticIds = new Set(
      result.diagnostics
        .filter(diagnostic => diagnostic.code === 'ROUTE_TARGET_MISSING')
        .map(diagnostic => diagnostic.id),
    );

    expect(scene.routes).toEqual([]);
    expect(markers).toHaveLength(2);
    expect(new Set(markers.map(marker => marker.sourcePortId)).size).toBe(2);
    expect(new Set(markers.map(marker => `${marker.point.x},${marker.point.y}`)).size).toBe(2);
    expect(markers.map(marker => marker.targetIdentity)).toContain(longTarget);
    expect(markers.every(marker => diagnosticIds.has(marker.diagnosticId))).toBe(true);
  });
});
