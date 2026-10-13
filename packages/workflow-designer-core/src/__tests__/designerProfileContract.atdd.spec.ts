import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type CompileResult = Readonly<{
  ok: boolean;
  scene?: Readonly<{
    workflowPath: readonly string[];
    nodes: readonly Readonly<{
      id: string;
      workflowPath: readonly string[];
      sourceStep: Row;
      classification: Readonly<{ shapeId: string }>;
      bounds: Readonly<{ x: number; y: number; width: number; height: number }>;
      designState?: Row;
      ports: readonly Readonly<{
        id: string;
        nodeId: string;
        side: string;
        offset: number;
        point: Readonly<{ x: number; y: number }>;
      }>[];
    }>[];
    routes: readonly Row[];
    selection: Row;
    preferences: Row;
  }>;
  diagnostics: readonly Readonly<{
    schemaVersion: number;
    id: string;
    code: string;
    severity: string;
    phase: string;
    safeMessage: string;
    sourcePath?: readonly string[];
    safeDetails?: Row;
  }>[];
}>;
type Compile = (input: Readonly<{
  profile: Row;
  workflow: Row;
  design: Row;
  registrations: readonly Row[];
}>) => Promise<CompileResult>;

type DesignerProfileApi = Readonly<{
  DESIGNER_PROFILE_SCHEMA_VERSION?: number;
  DESIGNER_COMPILER_PROTOCOL_VERSION?: number;
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION?: number;
  compile?: Compile;
}>;

const api = publicApi as unknown as DesignerProfileApi;

const requireCompile = (): Compile => {
  expect(api.compile, 'public canonical compile contract').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public canonical compile contract');
  return api.compile;
};

const profile = (schemaVersion = 1): Row => ({
  schemaVersion,
  metadata: { id: 'standard', name: 'Standard profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const workflowStep = { id: 'start', rootStep: true, name: 'Start' };
const workflow = (): Row => ({
  id: 'checkout',
  name: 'Checkout',
  steps: [workflowStep],
});
const design = (): Row => ({
  schemaVersion: 1,
  workflowPath: ['checkout'],
  nodes: {},
  edges: {},
});
const registration = (protocolVersion = 1): Row => ({
  hostId: 'atdd-host',
  routeId: 'profile-preview',
  protocolVersion,
  adapter: {
    id: 'atdd-adapter',
    protocolVersion,
    capabilities: [],
  },
});

const input = (overrides: Partial<{
  profile: Row;
  workflow: Row;
  design: Row;
  registrations: readonly Row[];
}> = {}) => ({
  profile: profile(),
  workflow: workflow(),
  design: design(),
  registrations: [registration()],
  ...overrides,
});

const snapshot = (value: unknown): string => JSON.stringify(value);

const expectOwnedSceneFrozen = (result: CompileResult): void => {
  expect(Object.isFrozen(result)).toBe(true);
  expect(Object.isFrozen(result.diagnostics)).toBe(true);
  expect(result.scene).toBeDefined();
  if (result.scene === undefined) throw new Error('Expected a compiled scene');
  expect(Object.isFrozen(result.scene)).toBe(true);
  expect(Object.isFrozen(result.scene.nodes)).toBe(true);
  expect(Object.isFrozen(result.scene.routes)).toBe(true);
  for (const node of result.scene.nodes) expect(Object.isFrozen(node)).toBe(true);
};

const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const requireScene = (result: CompileResult): NonNullable<CompileResult['scene']> => {
  expect(result.ok).toBe(true);
  expect(result.scene).toBeDefined();
  if (result.scene === undefined) throw new Error('Expected a compiled scene');
  return result.scene;
};

const nodeIn = (
  result: CompileResult,
  workflowPath: readonly string[],
  sourceStepId: string,
): NonNullable<CompileResult['scene']>['nodes'][number] => {
  const scene = requireScene(result);
  const match = scene.nodes.find(node => (
    JSON.stringify(node.workflowPath) === JSON.stringify(workflowPath)
    && node.sourceStep.id === sourceStepId
  ));
  expect(match, `node ${JSON.stringify([workflowPath, sourceStepId])}`).toBeDefined();
  return match!;
};

describe('Story 1.1 — versioned Designer Profile compiler contract', () => {
  it('[P0] exports one version-1 profile, compiler, and diagnostic protocol contract', async () => { expect(api.DESIGNER_PROFILE_SCHEMA_VERSION).toBe(1);
  expect(api.DESIGNER_COMPILER_PROTOCOL_VERSION).toBe(1);
  expect(api.DESIGNER_DIAGNOSTIC_SCHEMA_VERSION).toBe(1);
  expect(api.compile).toBeTypeOf('function'); });

  it('[P0] compiles valid inputs into an immutable scene without mutating caller objects', async () => { const compile = requireCompile();
  const source = input();
  const before = snapshot(source);
    
  const result = await compile(source);
    
  expect(result.ok).toBe(true);
  expect(result.diagnostics).toEqual([]);
  expectOwnedSceneFrozen(result);
  expect(snapshot(source)).toBe(before);
  expect(Object.isFrozen(source.profile)).toBe(false);
  expect(Object.isFrozen(source.workflow)).toBe(false);
  expect(Object.isFrozen(source.design)).toBe(false);
  expect(Object.isFrozen(source.registrations[0])).toBe(false);
  expect(result.scene?.nodes[0]?.sourceStep).toBe(workflowStep);
  expect(Object.isFrozen(workflowStep)).toBe(false); });

  it('[P0] emits deterministic scene and diagnostic projections for equivalent inputs', async () => { const compile = requireCompile();
    
  const first = await compile(input());
  const second = await compile(input());
    
  expect(first.ok).toBe(true);
  expect(second.ok).toBe(true);
  expect(snapshot(second)).toBe(snapshot(first));
  expect(second.diagnostics).toEqual(first.diagnostics); });

  it('[P0] rejects an unsupported profile version without a partial scene', async () => { let semanticReads = 0;
  const unsupportedProfile = profile(2);
  Object.defineProperty(unsupportedProfile, 'metadata', {
    enumerable: true,
    get: () => {
      semanticReads += 1;
      throw new Error('profile semantics must not run');
    },
  });
  const result = await requireCompile()(input({ profile: unsupportedProfile }));
  
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toEqual([
    expect.objectContaining({
      schemaVersion: 1,
      code: 'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
      severity: 'error',
      phase: 'compatibility',
    }),
  ]);
  expect(semanticReads).toBe(0);
  expect(Object.isFrozen(result)).toBe(true);
  expect(Object.isFrozen(result.diagnostics)).toBe(true);
  expect(Object.isFrozen(result.diagnostics[0])).toBe(true); });

  it('[P0] rejects an incompatible host protocol cohort in stable catalog order', async () => { const compile = requireCompile();
  let semanticReads = 0;
  const cohortProfile = profile();
  Object.defineProperty(cohortProfile, 'metadata', {
    enumerable: true,
    get: () => {
      semanticReads += 1;
      throw new Error('profile semantics must not run');
    },
  });
  const cohortSource = input({
    profile: cohortProfile,
    registrations: [
      {
        ...registration(),
        routeId: 'secondary',
        adapter: { id: 'atdd-adapter', protocolVersion: 3, capabilities: [] },
      },
      registration(2),
    ],
  });
  
  const cohort = await compile(cohortSource);
  
  expect(cohort.ok).toBe(false);
  expect(cohort.scene).toBeUndefined();
  expect(cohort.diagnostics.map(diagnostic => diagnostic.code)).toEqual([
    'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
    'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
  ]);
  expect(cohort.diagnostics.map(diagnostic => diagnostic.safeDetails?.routeId)).toEqual([
    'profile-preview',
    'secondary',
  ]);
  expect(semanticReads).toBe(0);
  
  const mixedSource = input({
    profile: profile(2),
    registrations: [registration(2), { ...registration(3), routeId: 'secondary' }],
  });
  const mixedBefore = snapshot(mixedSource);
  const first = await compile(mixedSource);
  const second = await compile(mixedSource);
  
  expect(first.ok).toBe(false);
  expect(first.scene).toBeUndefined();
  expect(first.diagnostics.map(diagnostic => diagnostic.code)).toEqual([
    'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
    'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
    'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
  ]);
  expect(snapshot(second)).toBe(snapshot(first));
  expect(snapshot(mixedSource)).toBe(mixedBefore); });

  it('requires all compiler fields as own data properties without invoking accessors', async () => { const missing = input() as Record<string, unknown>;
  delete missing.registrations;
  await expect(requireCompile()(missing as never)).rejects.toThrow(
    'Compiler input fields must be own data properties.',
  );
  
  let accessorReads = 0;
  const accessorBacked = input() as Record<string, unknown>;
  Object.defineProperty(accessorBacked, 'registrations', {
    enumerable: true,
    get: () => {
      accessorReads += 1;
      return [registration()];
    },
  });
  await expect(requireCompile()(accessorBacked as never)).rejects.toThrow(
    'Compiler input fields must be own data properties.',
  );
  expect(accessorReads).toBe(0); });

  it('inspects the complete bounded cohort, caps diagnostics, and never reads semantic phases on incompatibility', async () => { const maxDiagnostics = publicApi.DESIGNER_PROFILE_LIMITS.maxDiagnostics;
  let lastRegistrationInspected = false;
  const incompatible = Array.from({ length: maxDiagnostics + 2 }, (_, index) => {
    const value = {
      ...registration(2),
      hostId: index === 0 ? 'h'.repeat(20_000) : `host-${index}`,
      routeId: index === 0 ? `!${'r'.repeat(20_000)}` : `route-${index}`,
      protocolVersion: index === 0 ? 'v'.repeat(20_000) : 2,
    };
    if (index !== maxDiagnostics + 1) return value;
    return new Proxy(value, {
      getOwnPropertyDescriptor(target, property) {
        if (property === 'protocolVersion') lastRegistrationInspected = true;
        return Reflect.getOwnPropertyDescriptor(target, property);
      },
    });
  });
  let semanticReads = 0;
  const poisonedWorkflow = workflow();
  Object.defineProperty(poisonedWorkflow, 'steps', {
    enumerable: true,
    get: () => {
      semanticReads += 1;
      throw new Error('workflow semantics must not run');
    },
  });
  const poisonedDesign = design();
  Object.defineProperty(poisonedDesign, 'nodes', {
    enumerable: true,
    get: () => {
      semanticReads += 1;
      throw new Error('design semantics must not run');
    },
  });
  
  const result = await requireCompile()(input({
    profile: { ...profile(), schemaVersion: 'p'.repeat(20_000) },
    workflow: poisonedWorkflow,
    design: poisonedDesign,
    registrations: incompatible,
  }));
  
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toHaveLength(maxDiagnostics);
  expect(result.diagnostics[0]?.code).toBe('DESIGNER_PROFILE_VERSION_UNSUPPORTED');
  expect(result.diagnostics.slice(1).every(diagnostic =>
    diagnostic.code === 'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED')).toBe(true);
  expect(lastRegistrationInspected).toBe(true);
  expect(semanticReads).toBe(0);
  expect(String(result.diagnostics[0]?.safeDetails?.actualVersion).length)
    .toBeLessThanOrEqual(4_096);
  const boundedProtocolDiagnostic = result.diagnostics.find(diagnostic =>
    diagnostic.code === 'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED'
    && diagnostic.safeDetails?.inputIndex === 0);
  expect(boundedProtocolDiagnostic).toBeDefined();
  expect(String(boundedProtocolDiagnostic?.safeDetails?.hostId).length)
    .toBeLessThanOrEqual(4_096);
  expect(String(boundedProtocolDiagnostic?.safeDetails?.routeId).length)
    .toBeLessThanOrEqual(4_096);
  expect(String(boundedProtocolDiagnostic?.safeDetails?.registrationProtocolVersion).length)
    .toBeLessThanOrEqual(4_096);
  expect(boundedProtocolDiagnostic?.id.length).toBeLessThanOrEqual(4_096);
  expect(boundedProtocolDiagnostic?.safeMessage.length).toBeLessThanOrEqual(4_096); });

  it('routes against restored scoped geometry, preserves authored waypoints, and freezes nested scene values', async () => { const compile = requireCompile();
  const routedWorkflow: Row = {
    id: 'routed',
    name: 'Routed workflow',
    steps: [
      { id: 'source', rootStep: true, name: 'Source', next: 'target' },
      { id: 'target', name: 'Target' },
    ],
  };
  const baseline = await compile(input({
    workflow: routedWorkflow,
    design: {
      schemaVersion: 1,
      workflowPath: ['routed'],
      nodes: {},
      edges: {},
    },
  }));
  const baselineRoute = requireScene(baseline).routes[0];
  expect(baselineRoute).toBeDefined();
  const routeId = String(baselineRoute?.id);
  const authoredWaypoints = [{ x: 500, y: 130 }, { x: 500, y: 340 }];
  const restored = await compile(input({
    workflow: routedWorkflow,
    design: {
      schemaVersion: 1,
      workflowPath: ['routed'],
      nodes: {
        source: {
          workflowPath: ['routed'],
          nodeId: 'source',
          position: { x: 120, y: 80 },
          size: { width: 240, height: 100 },
          ports: {
            'authored-source': {
              portId: 'authored-source',
              side: 'top',
              offset: 0.25,
            },
          },
        },
        target: {
          workflowPath: ['routed'],
          nodeId: 'target',
          position: { x: 700, y: 300 },
          size: { width: 200, height: 80 },
          ports: {
            'authored-target': {
              portId: 'authored-target',
              side: 'bottom',
              offset: 0.75,
            },
          },
        },
      },
      edges: {
        [routeId]: {
          workflowPath: ['routed'],
          edgeId: routeId,
          waypoints: authoredWaypoints,
        },
      },
    },
  }));
  const scene = requireScene(restored);
  const sourceNode = nodeIn(restored, ['routed'], 'source');
  const targetNode = nodeIn(restored, ['routed'], 'target');
  const route = row(scene.routes[0]);
  
  expect(sourceNode.bounds).toEqual({ x: 120, y: 80, width: 240, height: 100 });
  expect(targetNode.bounds).toEqual({ x: 700, y: 300, width: 200, height: 80 });
  expect(route.points).toEqual([
    { x: 360, y: 130 },
    ...authoredWaypoints,
    { x: 700, y: 340 },
  ]);
  expect(route.localPoints).toEqual([
    { x: 240, y: 50 },
    { x: 380, y: 50 },
    { x: 380, y: 260 },
    { x: 580, y: 260 },
  ]);
  const sourcePort = sourceNode.ports.find(port => port.id === route.sourcePortId);
  const targetPort = targetNode.ports.find(port => port.id === route.targetPortId);
  expect(sourcePort?.nodeId).toBe('source');
  expect(targetPort?.nodeId).toBe('target');
  expect(sourceNode.ports).toContainEqual(expect.objectContaining({
    id: 'authored-source',
    side: 'top',
    offset: 0.25,
    point: { x: 180, y: 80 },
  }));
  expect(targetNode.ports).toContainEqual(expect.objectContaining({
    id: 'authored-target',
    side: 'bottom',
    offset: 0.75,
    point: { x: 850, y: 380 },
  }));
  
  for (const owned of [
    scene.workflowPath,
    scene.selection,
    row(scene.selection).nodes,
    row(scene.selection).routes,
    scene.preferences,
    sourceNode.bounds,
    sourceNode.ports,
    sourceNode.ports[0],
    sourceNode.ports[0]?.point,
    scene.routes[0],
    route.points,
    rows(route.points)[0],
    route.localPoints,
  ]) {
    expect(Object.isFrozen(owned)).toBe(true);
  } });

  it('keeps duplicate local node identities scoped and retains model diagnostic paths', async () => { const duplicatedWorkflow: Row = {
    id: 'root',
    name: 'Root',
    steps: [{ id: 'root-entry', rootStep: true }],
    subWorkflows: [
      { id: 'left', name: 'Left', steps: [{ id: 'same', rootStep: true }] },
      { id: 'right', name: 'Right', steps: [{ id: 'same', rootStep: true }] },
    ],
  };
  const result = await requireCompile()(input({
    workflow: duplicatedWorkflow,
    design: {
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: {
        same: {
          workflowPath: ['root', 'left'],
          nodeId: 'same',
          position: { x: 25, y: 35 },
          size: { width: 333, height: 111 },
        },
        stale: {
          workflowPath: ['root'],
          nodeId: 'stale',
          position: { x: 1, y: 2 },
        },
      },
      edges: {},
    },
  }));
  const left = nodeIn(result, ['root', 'left'], 'same');
  const right = nodeIn(result, ['root', 'right'], 'same');
  
  expect(left.designState).toEqual(expect.objectContaining({
    workflowPath: ['root', 'left'],
    nodeId: 'same',
  }));
  expect(left.bounds.width).toBe(333);
  expect(right.designState).toBeUndefined();
  expect(right.bounds.width).toBe(180);
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    phase: 'layout',
    sourcePath: ['$[\"presentation\"][\"nodes\"][1]'],
  })); });

  it('preserves local scene identities and does not reflect through retained caller sources while freezing', async () => { const sourceTarget = { id: 'source', rootStep: true, name: 'Source' };
  const source = new Proxy(sourceTarget, {
    ownKeys: () => {
      throw new Error('retained caller sources must not be traversed');
    },
  });
  const result = await requireCompile()(input({
    workflow: { id: 'opaque', name: 'Opaque', steps: [source] },
    design: {
      schemaVersion: 1,
      workflowPath: ['opaque'],
      nodes: {},
      edges: {},
    },
  }));
  
  const scene = requireScene(result);
  expect(scene.nodes[0]?.id).toBe('source');
  expect(scene.nodes[0]?.sourceStep).toBe(source);
  expect(Object.isFrozen(sourceTarget)).toBe(false); });

  it('projects fatal identity failures and overlong layout identities into bounded frozen failures', async () => { const duplicate = await requireCompile()(input({
    workflow: {
      id: 'identity',
      name: 'Identity',
      steps: [
        { id: 'same', rootStep: true },
        { id: 'same' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['identity'],
      nodes: {},
      edges: {},
    },
  }));
  expect(duplicate.ok).toBe(false);
  expect(duplicate.scene).toBeUndefined();
  expect(duplicate.diagnostics).toContainEqual(expect.objectContaining({
    code: 'STEP_IDENTITY_DUPLICATE',
    phase: 'workflow',
    sourcePath: ['$.steps[1]'],
  }));
  expect(Object.isFrozen(duplicate)).toBe(true);
  expect(Object.isFrozen(duplicate.diagnostics[0])).toBe(true);
  
  const longIdentity = 'x'.repeat(4_097);
  const layoutFailure = await requireCompile()(input({
    workflow: {
      id: 'layout',
      name: 'Layout',
      steps: [{ id: longIdentity, rootStep: true }],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['layout'],
      nodes: {},
      edges: {},
    },
  }));
  expect(layoutFailure.ok).toBe(false);
  expect(layoutFailure.scene).toBeUndefined();
  expect(layoutFailure.diagnostics).toContainEqual(expect.objectContaining({
    phase: 'layout',
    sourcePath: expect.any(Array),
  }));
  expect(Object.isFrozen(layoutFailure)).toBe(true); });

  it('caps semantic-phase diagnostics at the shared public limit', async () => { const maxDiagnostics = publicApi.DESIGNER_PROFILE_LIMITS.maxDiagnostics;
  const result = await requireCompile()(input({
    workflow: {
      id: 'diagnostic-cap',
      name: 'Diagnostic cap',
      steps: Array.from({ length: maxDiagnostics + 2 }, (_, index) => ({
        id: 'same',
        ...(index === 0 ? { rootStep: true } : {}),
      })),
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['diagnostic-cap'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toHaveLength(maxDiagnostics);
  expect(result.diagnostics.every(diagnostic =>
    diagnostic.code === 'STEP_IDENTITY_DUPLICATE'
    && diagnostic.phase === 'workflow')).toBe(true);
  expect(Object.isFrozen(result.diagnostics.at(-1))).toBe(true); });
  it('rejects a registration protocol mismatch when its adapter remains compatible', async () => { const result = await requireCompile()(input({
    registrations: [{
      ...registration(),
      protocolVersion: 2,
      adapter: {
        id: 'compatible-adapter',
        protocolVersion: 1,
        capabilities: [],
      },
    }],
  }));
  
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toEqual([
    expect.objectContaining({
      code: 'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED',
      phase: 'compatibility',
      safeDetails: expect.objectContaining({
        registrationProtocolVersion: 2,
        adapterProtocolVersion: 1,
      }),
    }),
  ]); });

  it('publishes routing diagnostics without partial missing-target routes', async () => { const result = await requireCompile()(input({
    workflow: {
      id: 'missing-target',
      name: 'Missing target',
      steps: [{ id: 'source', rootStep: true, next: 'absent' }],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['missing-target'],
      nodes: {},
      edges: {},
    },
  }));
  const scene = requireScene(result);
  
  expect(scene.routes).toEqual([]);
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    code: 'ROUTE_TARGET_MISSING',
    phase: 'workflow',
    sourcePath: ['next'],
  })); });

  it('admits exactly 32 nested workflows and refuses the next workflow before inspecting its steps', async () => {
    const nested = (depth: number, deepest: Row): Row => {
      let result = deepest;
      for (let level = depth - 1; level >= 1; level -= 1) {
        result = {
          id: `level-${level}`,
          steps: [{ id: `entry-${level}`, rootStep: true }],
          subWorkflows: [result],
        };
      }
      return result;
    };
    const depth = publicApi.DESIGNER_PROFILE_LIMITS.maxDepth;
    const workflowDesign = { ...design(), workflowPath: ['level-1'] };
    const exactResult = await requireCompile()(input({
      workflow: nested(depth, {
        id: `level-${depth}`,
        steps: [{ id: `entry-${depth}`, rootStep: true }],
      }),
      design: workflowDesign,
    }));
    expect(requireScene(exactResult).nodes.map(node => node.workflowPath.length))
      .toEqual(Array.from({ length: depth }, (_, index) => index + 1));
    let stepReads = 0;
    const deepest = new Proxy({ id: `level-${depth + 1}`, steps: [] }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'steps') stepReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const overResult = await requireCompile()(input({
      workflow: nested(depth + 1, deepest),
      design: workflowDesign,
    }));
    expect(overResult.ok).toBe(false);
    expect(overResult.scene).toBeUndefined();
    expect(overResult.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
        sourcePath: [`$${'.subWorkflows[0]'.repeat(depth)}`],
      }),
    ]);
    expect(stepReads).toBe(0);
  });

  it('admits exactly 50,000 workflow routing items and refuses the next decoded item', async () => {
    // Four workflow/step items, eight routing field/value items, and two items per inert expression entry.
    const condition = Object.fromEntries(Array.from({ length: 24_994 }, (_, index) => [`key-${index}`, null]));
    const sourceWorkflow = {
      id: 'item-boundary',
      steps: [
        { id: 'source', rootStep: true, next: { if: condition, then: 'target', else: 'target' } },
        { id: 'target' },
      ],
    };
    const workflowDesign = { ...design(), workflowPath: ['item-boundary'] };
    const exactResult = await requireCompile()(input({ workflow: sourceWorkflow, design: workflowDesign }));
    const scene = requireScene(exactResult);
    expect(scene.nodes.map(node => node.id)).toEqual(['source', 'target']);
    expect(scene.routes).toHaveLength(2);
    const overResult = await requireCompile()(input({
      workflow: { ...sourceWorkflow, subWorkflows: [] },
      design: workflowDesign,
    }));
    expect(overResult.ok).toBe(false);
    expect(overResult.scene).toBeUndefined();
    expect(overResult.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
        sourcePath: ['$.subWorkflows'],
      }),
    ]);
  });

  it('admits the complete 50,000-registration cohort and saturates diagnostics at exact and next demand', async () => {
    const limits = publicApi.DESIGNER_PROFILE_LIMITS;
    const exactResult = await requireCompile()(input({
      registrations: Array.from({ length: limits.maxItems }, () => registration()),
    }));
    expect(requireScene(exactResult).nodes.map(node => node.id)).toEqual(['start']);
    expect(exactResult.diagnostics).toEqual([]);
    for (const count of [limits.maxDiagnostics, limits.maxDiagnostics + 1]) {
      const result = await requireCompile()(input({
        registrations: Array.from({ length: count }, (_, index) => ({
          ...registration(2),
          routeId: `route-${String(index).padStart(5, '0')}`,
        })),
      }));
      expect(result.ok).toBe(false);
      expect(result.scene).toBeUndefined();
      expect(result.diagnostics.map(diagnostic => diagnostic.safeDetails?.routeId))
        .toEqual(Array.from({ length: limits.maxDiagnostics }, (_, index) =>
          `route-${String(index).padStart(5, '0')}`));
      expect(result.diagnostics.every(diagnostic =>
        diagnostic.code === 'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED')).toBe(true);
    }
  });

  it('enforces workflow depth, item, and string admission before identity resolution', async () => { let nested: MutableRow = {
    id: `level-${publicApi.DESIGNER_PROFILE_LIMITS.maxDepth}`,
    name: 'Deepest',
    steps: [{ id: 'entry', rootStep: true }],
  };
  for (let depth = publicApi.DESIGNER_PROFILE_LIMITS.maxDepth - 1; depth >= 1; depth -= 1) {
    nested = {
      id: `level-${depth}`,
      name: `Level ${depth}`,
      steps: [{ id: `entry-${depth}`, rootStep: true }],
      subWorkflows: [nested],
    };
  }
  const tooDeep = {
    id: 'outer',
    name: 'Outer',
    steps: [{ id: 'outer-entry', rootStep: true }],
    subWorkflows: [nested],
  };
  const depthResult = await requireCompile()(input({
    workflow: tooDeep,
    design: {
      schemaVersion: 1,
      workflowPath: ['outer'],
      nodes: {},
      edges: {},
    },
  }));
  expect(depthResult.ok).toBe(false);
  expect(depthResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
    phase: 'workflow',
  }));
  
  let stepIndexReads = 0;
  const oversizedSteps = new Proxy(new Array(publicApi.DESIGNER_PROFILE_LIMITS.maxItems), {
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && /^(?:0|[1-9]\d*)$/.test(key)) stepIndexReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const itemResult = await requireCompile()(input({
    workflow: {
      id: 'too-many-items',
      name: 'Too many items',
      steps: oversizedSteps,
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['too-many-items'],
      nodes: {},
      edges: {},
    },
  }));
  expect(itemResult.ok).toBe(false);
  expect(itemResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
    phase: 'workflow',
  }));
  expect(stepIndexReads).toBe(0);
  
  const stringResult = await requireCompile()(input({
    workflow: {
      id: 'x'.repeat(publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength + 1),
      name: 'Oversized identity',
      steps: [{ id: 'entry', rootStep: true }],
    },
  }));
  expect(stringResult.ok).toBe(false);
  expect(stringResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED',
    phase: 'workflow',
    sourcePath: ['$["id"]'],
  })); });

  it('bounds every textual field projected from model diagnostics', async () => { const longTarget = 't'.repeat(publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength);
  const result = await requireCompile()(input({
    workflow: {
      id: 'bounded-model-diagnostic',
      name: 'Bounded model diagnostic',
      steps: [{ id: 'source', rootStep: true, next: longTarget }],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['bounded-model-diagnostic'],
      nodes: {},
      edges: {},
    },
  }));
  const diagnostic = result.diagnostics.find(item => item.code === 'ROUTE_TARGET_MISSING');
  
  expect(diagnostic).toBeDefined();
  expect(diagnostic).toEqual(expect.objectContaining({
    targetIdentity: 't'.repeat(4_096),
  }));
  for (const text of [
    diagnostic?.id,
    diagnostic?.code,
    diagnostic?.safeMessage,
    ...(diagnostic?.sourcePath ?? []),
  ]) {
    expect(text?.length).toBeLessThanOrEqual(4_096);
  } });

  it('starts with only the focused first node selected and uses a nonblank route-label fallback', async () => { const result = await requireCompile()(input({
    workflow: {
      id: 'labels',
      name: 'Labels',
      steps: [
        {
          id: 'source',
          rootStep: true,
          next: {
            routeKey: '{{ choice }}',
            routes: { '   ': 'target' },
          },
        },
        { id: 'target' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['labels'],
      nodes: {},
      edges: {},
    },
  }));
  const scene = requireScene(result);
  const selection = row(scene.selection);
  const route = row(scene.routes[0]);
  
  expect(selection.nodes).toEqual([
    { kind: 'node', workflowPath: ['labels'], id: 'source' },
  ]);
  expect(selection.routes).toEqual([]);
  expect(selection.focus).toEqual({
    kind: 'node',
    workflowPath: ['labels'],
    id: 'source',
  });
  expect(route.visualLabel).toBe('route');
  expect(route.accessibleName).toBe('route route'); });

  it('retains routed geometry when readability uses its bounded fallback', async () => { const fallbackWorkflow = {
    id: 'readability-fallback',
    name: 'Readability fallback',
    steps: [
      {
        id: 'source',
        rootStep: true,
        next: {
          routeKey: '{{ choice }}',
          routes: { a: 'target-a', b: 'target-b' },
        },
      },
      { id: 'target-a' },
      { id: 'target-b' },
    ],
  };
  const emptyDesign = {
    schemaVersion: 1,
    workflowPath: ['readability-fallback'],
    nodes: {},
    edges: {},
  };
  const baseline = await requireCompile()(input({
    workflow: fallbackWorkflow,
    design: emptyDesign,
  }));
  expect(baseline.ok, snapshot(baseline.diagnostics)).toBe(true);
  const routeIds = requireScene(baseline).routes.map(route => String(route.id));
  expect(routeIds).toHaveLength(2);
  const waypoints = Array.from({ length: 800 }, (_, index) => ({
    x: 300 + (index % 2) * 100,
    y: 100 + index,
  }));
  const result = await requireCompile()(input({
    workflow: fallbackWorkflow,
    design: {
      ...emptyDesign,
      edges: Object.fromEntries(routeIds.map((routeId, index) => [
        routeId,
        {
          workflowPath: ['readability-fallback'],
          edgeId: routeId,
          waypoints: waypoints.map(point => ({
            x: point.x + index * 10,
            y: point.y,
          })),
        },
      ])),
    },
  }));
  expect(result.ok, snapshot(result.diagnostics)).toBe(true);
  const scene = requireScene(result);
  
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    code: 'EDGE_READABILITY_BUDGET_EXCEEDED',
    phase: 'readability',
  }));
  expect(scene.routes).toHaveLength(2);
  expect(scene.routes.every(route => rows(row(route).points).length > 800)).toBe(true); });

  it('admits conditional-routing depth, decoded items, and strings before semantic routing', async () => { const limits = publicApi.DESIGNER_PROFILE_LIMITS;
  let nestedConditional: unknown = 'target';
  for (let depth = 0; depth <= limits.maxDepth; depth += 1) {
    nestedConditional = {
      if: '{{ ready }}',
      then: nestedConditional,
      else: 'target',
    };
  }
  const workflowDesign = {
    schemaVersion: 1,
    workflowPath: ['routing-admission'],
    nodes: {},
    edges: {},
  };
  const compileRouting = async (next: unknown): Promise<CompileResult> => requireCompile()(input({
    workflow: {
      id: 'routing-admission',
      name: 'Routing admission',
      steps: [
        { id: 'source', rootStep: true, next },
        { id: 'target' },
      ],
    },
    design: workflowDesign,
  }));
  
  const depthResult = await await compileRouting(nestedConditional);
  expect(depthResult.ok).toBe(false);
  expect(depthResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
    phase: 'workflow',
  }));
  
  const stringResult = await compileRouting({
    if: 'x'.repeat(limits.maxStringLength + 1),
    then: 'target',
    else: 'target',
  });
  expect(stringResult.ok).toBe(false);
  expect(stringResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED',
    sourcePath: ['$.steps[0]["next"]["if"]'],
  }));
  
  const itemResult = await compileRouting({
    routeKey: '{{ choice }}',
    routes: Object.fromEntries(Array.from(
      { length: limits.maxItems },
      (_, index) => [`route-${index}`, 'target'],
    )),
  });
  expect(itemResult.ok).toBe(false);
  expect(itemResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
    sourcePath: ['$.steps[0]["next"]["routes"]'],
  }));
  
  let accessorReads = 0;
  const accessorConditional: MutableRow = { if: '{{ ready }}', else: 'target' };
  Object.defineProperty(accessorConditional, 'then', {
    enumerable: true,
    get: () => {
      accessorReads += 1;
      return 'target';
    },
  });
  const accessorResult = await compileRouting(accessorConditional);
  expect(accessorResult.ok).toBe(false);
  expect(accessorResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE',
    sourcePath: ['$.steps[0]["next"]["then"]'],
  }));
  expect(accessorReads).toBe(0); });

  it('converts every routing reflection trap into the bounded public failure', async () => { const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const descriptorTrap = new Proxy({}, {
    getOwnPropertyDescriptor(): never {
      throw new Error('descriptor trap');
    },
  });
  const hasTrap = new Proxy({}, {
    getOwnPropertyDescriptor: () => undefined,
    has(): never {
      throw new Error('has trap');
    },
  });
  const ownKeysTrap = new Proxy({}, {
    ownKeys(): never {
      throw new Error('ownKeys trap');
    },
  });
  const payloads: readonly unknown[] = [
    revoked.proxy,
    descriptorTrap,
    hasTrap,
    { if: ownKeysTrap, then: 'target', else: 'target' },
  ];
  
  for (const next of payloads) {
    const result = await requireCompile()(input({
      workflow: {
        id: 'routing-reflection',
        name: 'Routing reflection',
        steps: [
          { id: 'source', rootStep: true, next },
          { id: 'target' },
        ],
      },
      design: {
        schemaVersion: 1,
        workflowPath: ['routing-reflection'],
        nodes: {},
        edges: {},
      },
    }));
  
    expect(result.ok).toBe(false);
    expect(result.scene).toBeUndefined();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
        phase: 'workflow',
      }),
    ]);
    expect(Object.isFrozen(result.diagnostics[0])).toBe(true);
  } });

  it('checks routing depth before accepting a primitive leaf', async () => { let next: unknown = 'target';
  for (
    let depth = 0;
    depth < publicApi.DESIGNER_PROFILE_LIMITS.maxDepth - 1;
    depth += 1
  ) {
    next = { if: '{{ ready }}', then: next, else: 'target' };
  }
  
  const result = await requireCompile()(input({
    workflow: {
      id: 'primitive-depth',
      name: 'Primitive depth',
      steps: [
        { id: 'source', rootStep: true, next },
        { id: 'target' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['primitive-depth'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(false);
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
    phase: 'workflow',
  })); });

  it('validates a shared object independently in distinct routing roles', async () => { const shared = {
    if: '{{ ready }}',
    then: null,
    success: 'x'.repeat(publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength + 1),
    else: 'target',
  };
  const result = await requireCompile()(input({
    workflow: {
      id: 'shared-roles',
      name: 'Shared roles',
      steps: [
        {
          id: 'source',
          rootStep: true,
          provider: 'IF',
          data: shared,
          next: shared,
        },
        { id: 'target' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['shared-roles'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(false);
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED',
    sourcePath: ['$.steps[0]["next"]["success"]'],
  })); });

  it('rejects repeated same-role branch aliases before semantic expansion', async () => { const shared = { if: '{{ nested }}', then: 'target', else: 'target' };
  const result = await requireCompile()(input({
    workflow: {
      id: 'routing-dag',
      name: 'Routing DAG',
      steps: [
        {
          id: 'source',
          rootStep: true,
          next: { if: '{{ root }}', then: shared, else: shared },
        },
        { id: 'target' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['routing-dag'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_ROUTING_REPEATED_OBJECT',
    phase: 'workflow',
  })); });

  it('rejects inherited routing fields without invoking their getters', async () => { let inheritedReads = 0;
  const inherited = {};
  Object.defineProperty(inherited, 'then', {
    get: () => {
      inheritedReads += 1;
      return 'target';
    },
  });
  const next = Object.assign(Object.create(inherited) as MutableRow, {
    if: '{{ ready }}',
    else: 'target',
  });
  
  const result = await requireCompile()(input({
    workflow: {
      id: 'inherited-routing',
      name: 'Inherited routing',
      steps: [
        { id: 'source', rootStep: true, next },
        { id: 'target' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['inherited-routing'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(false);
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_ROUTING_INHERITED_VALUE',
    sourcePath: ['$.steps[0]["next"]["then"]'],
  }));
  expect(inheritedReads).toBe(0); });

  it('projects identity-stage collection read failures instead of throwing', async () => { let accessorReads = 0;
  const accessorWorkflow: MutableRow = {
    id: 'identity-accessor',
    name: 'Identity accessor',
  };
  Object.defineProperty(accessorWorkflow, 'steps', {
    enumerable: true,
    get: () => {
      accessorReads += 1;
      return [];
    },
  });
  const invalidWorkflows: readonly Row[] = [
    accessorWorkflow,
    {
      id: 'identity-non-array',
      name: 'Identity non-array',
      steps: {},
    },
  ];
  
  for (const invalidWorkflow of invalidWorkflows) {
    const workflowId = invalidWorkflow.id as string;
    const result = await requireCompile()(input({
      workflow: invalidWorkflow,
      design: {
        schemaVersion: 1,
        workflowPath: [workflowId],
        nodes: {},
        edges: {},
      },
    }));
  
    expect(result.ok).toBe(false);
    expect(result.scene).toBeUndefined();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'WORKFLOW_INPUT_READ_FAILED',
        phase: 'workflow',
        sourcePath: ['$.steps'],
      }),
    ]);
    expect(Object.isFrozen(result)).toBe(true);
  }
  expect(accessorReads).toBe(0); });

  it('focuses the resolved root entry and falls back to identity for blank node names', async () => { const result = await requireCompile()(input({
    workflow: {
      id: 'entry-focus',
      name: 'Entry focus',
      entryStepIdentity: 'entry',
      steps: [
        { id: 'before', name: '   ' },
        { id: 'entry', name: 'Resolved entry' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['entry-focus'],
      nodes: {},
      edges: {},
    },
  }));
  const scene = requireScene(result);
  const selection = row(scene.selection);
  const blankNameNode = nodeIn(result, ['entry-focus'], 'before');
  
  expect(selection.nodes).toEqual([
    { kind: 'node', workflowPath: ['entry-focus'], id: 'entry' },
  ]);
  expect(selection.focus).toEqual({
    kind: 'node',
    workflowPath: ['entry-focus'],
    id: 'entry',
  });
  expect(row(blankNameNode).accessibleName).toBe('before');
  expect(row(blankNameNode).visualLabel).toBe('before'); });

  it('projects invalid entry cardinality as a bounded frozen compiler failure', async () => { const result = await requireCompile()(input({
    workflow: {
      id: 'entry-cardinality',
      name: 'Entry cardinality',
      steps: [
        { id: 'first', rootStep: true },
        { id: 'second', rootStep: true },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['entry-cardinality'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(false);
  expect(result.scene).toBeUndefined();
  expect(result.diagnostics).toEqual([
    expect.objectContaining({
      code: 'WORKFLOW_ENTRY_CARDINALITY',
      phase: 'workflow',
      sourcePath: ['$["steps"]'],
    }),
  ]);
  expect(result.diagnostics[0]?.safeMessage.length)
    .toBeLessThanOrEqual(publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength);
  expect(Object.isFrozen(result)).toBe(true);
  expect(Object.isFrozen(result.diagnostics[0])).toBe(true); });

  it('orders the complete compatibility cohort before truncation and preserves unique bounded IDs', async () => { const maxDiagnostics = publicApi.DESIGNER_PROFILE_LIMITS.maxDiagnostics;
  const registrations = Array.from({ length: maxDiagnostics + 1 }, (_, index) => ({
    ...registration(2),
    hostId: 'shared-host',
    routeId: index === maxDiagnostics ? 'aaa-after-output-boundary' : `route-${index}`,
    adapter: {
      id: index === 0 ? 'z-adapter' : 'a-adapter',
      protocolVersion: 2,
      capabilities: [],
    },
  }));
  const result = await requireCompile()(input({ registrations }));
  
  expect(result.ok).toBe(false);
  expect(result.diagnostics).toHaveLength(maxDiagnostics);
  expect(result.diagnostics.map(diagnostic =>
    diagnostic.safeDetails?.routeId)).toEqual(
    registrations
      .map(item => item.routeId)
      .sort()
      .slice(0, maxDiagnostics),
  );
  
  const escaped = `${'"\\'.repeat(3_000)}suffix`;
  const escapedResult = await requireCompile()(input({
    registrations: [
      {
        ...registration(2),
        hostId: escaped,
        routeId: escaped,
      },
      {
        ...registration(2),
        hostId: escaped,
        routeId: escaped,
      },
    ],
  }));
  expect(new Set(escapedResult.diagnostics.map(diagnostic => diagnostic.id)).size)
    .toBe(escapedResult.diagnostics.length);
  expect(escapedResult.diagnostics.every(diagnostic =>
    diagnostic.id.length <= 4_096)).toBe(true);
  
  const contentOrdered = await requireCompile()(input({
    registrations: [
      {
        ...registration(2),
        hostId: 'same',
        routeId: 'same',
        adapter: { id: 'z-adapter', protocolVersion: 2, capabilities: [] },
      },
      {
        ...registration(2),
        hostId: 'same',
        routeId: 'same',
        adapter: { id: 'a-adapter', protocolVersion: 2, capabilities: [] },
      },
    ],
  }));
  expect(contentOrdered.diagnostics.map(diagnostic =>
    diagnostic.safeDetails?.adapterId)).toEqual(['a-adapter', 'z-adapter']); });

  it('validates a malformed supported profile before touching poisoned workflow data', async () => { const malformedProfile = { ...profile() } as MutableRow;
  delete malformedProfile.themes;
  let workflowReads = 0;
  const poisonedWorkflow: MutableRow = {
    id: 'poisoned-workflow',
    name: 'Poisoned workflow',
  };
  Object.defineProperty(poisonedWorkflow, 'steps', {
    enumerable: true,
    get: () => {
      workflowReads += 1;
      throw new Error('workflow must not be inspected');
    },
  });
  let thrown: unknown;
  
  try {
    await requireCompile()(input({
      profile: malformedProfile,
      workflow: poisonedWorkflow,
    }));
  } catch (error) {
    thrown = error;
  }
  
  expect(thrown).toMatchObject({
    code: 'DESIGNER_PROFILE_MISSING_FIELD',
    path: '$["themes"]',
  });
  expect(workflowReads).toBe(0); });

  it('leaves accepted caller-owned routing payloads mutable and unfrozen', async () => { const next = {
    routeKey: '{{ choice }}',
    routes: { selected: 'target' },
  };
  const before = snapshot(next);
  const result = await requireCompile()(input({
    workflow: {
      id: 'routing-ownership',
      name: 'Routing ownership',
      steps: [
        { id: 'source', rootStep: true, next },
        { id: 'target' },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['routing-ownership'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(true);
  expect(snapshot(next)).toBe(before);
  expect(Object.isFrozen(next)).toBe(false);
  expect(Object.isFrozen(next.routes)).toBe(false);
  next.routes.selected = 'changed-by-caller';
  expect(next.routes.selected).toBe('changed-by-caller'); });

  it('admits every supported decision, cancellation, and failure routing branch', async () => { const result = await requireCompile()(input({
    workflow: {
      id: 'routing-families',
      name: 'Routing families',
      steps: [{ id: 'root-entry', rootStep: true }],
      subWorkflows: [
        {
          id: 'legacy',
          name: 'Legacy',
          steps: [
            {
              id: 'legacy-if',
              rootStep: true,
              provider: 'IF',
              data: {
                if: '{{ ready }}',
                then: 'legacy-target',
                else: 'legacy-target',
              },
            },
            {
              id: 'legacy-switch',
              provider: 'SWITCH',
              data: {
                'legacy-target': {
                  if: '{{ selected }}',
                  description: 'Selected',
                },
              },
            },
            { id: 'legacy-target' },
          ],
        },
        {
          id: 'frontend',
          name: 'Frontend',
          steps: [
            {
              id: 'frontend-if',
              rootStep: true,
              type: 'IF',
              metadata: {
                condition: '{{ ready }}',
                then: 'frontend-target',
                else: 'frontend-target',
              },
            },
            {
              id: 'frontend-switch',
              type: 'SWITCH',
              metadata: {
                expression: '{{ choice }}',
                cases: { selected: 'frontend-target' },
                default: 'frontend-target',
              },
            },
            {
              id: 'frontend-cancel',
              onCancelled: {
                if: '{{ cancelled }}',
                then: 'frontend-target',
                else: 'frontend-target',
              },
            },
            { id: 'frontend-target' },
          ],
        },
        {
          id: 'workflows',
          name: 'Workflows',
          steps: [
            {
              id: 'workflows-if',
              rootStep: true,
              provider: 'hexasync.flow.if.v1',
              true: 'workflows-target',
              false: 'workflows-target',
            },
            {
              id: 'workflows-switch',
              provider: 'hexasync.flow.switch.v1',
              cases: {
                selected: 'workflows-target',
                default: 'workflows-target',
              },
            },
            {
              id: 'workflows-failure',
              provider: 'hexasync.task.v1',
              onFailure: 'workflows-target',
            },
            { id: 'workflows-target' },
          ],
        },
      ],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['routing-families'],
      nodes: {},
      edges: {},
    },
  }));
  const scene = requireScene(result);
  const routeFamilies = new Set(scene.routes.map(route =>
    row(row(route).sourceRoute).routeFamily));
  
  expect(routeFamilies).toEqual(new Set([
    'legacy-worker-if',
    'legacy-worker-switch',
    'frontend-if',
    'frontend-switch',
    'frontend-cancel',
    'hexasync-if',
    'hexasync-switch',
    'hexasync-failure',
  ])); });

  it('caps the assembled semantic diagnostics at the shared public limit', async () => { const maxDiagnostics = publicApi.DESIGNER_PROFILE_LIMITS.maxDiagnostics;
  const result = await requireCompile()(input({
    workflow: {
      id: 'assembled-diagnostic-cap',
      name: 'Assembled diagnostic cap',
      steps: [{
        id: 'source',
        rootStep: true,
        next: {
          routeKey: '{{ choice }}',
          routes: Object.fromEntries(Array.from(
            { length: maxDiagnostics + 2 },
            (_, index) => [`route-${index}`, `missing-${index}`],
          )),
        },
      }],
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['assembled-diagnostic-cap'],
      nodes: {},
      edges: {},
    },
  }));
  
  expect(result.ok).toBe(true);
  expect(result.diagnostics).toHaveLength(maxDiagnostics);
  expect(result.diagnostics.every(diagnostic => Object.isFrozen(diagnostic))).toBe(true); });

  it('rejects nested-workflow and registration cohort overflow before element inspection', async () => { const limits = publicApi.DESIGNER_PROFILE_LIMITS;
  let childIndexReads = 0;
  const oversizedChildren = new Proxy(new Array(limits.maxItems), {
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && /^(?:0|[1-9]\d*)$/.test(key)) childIndexReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const nestedResult = await requireCompile()(input({
    workflow: {
      id: 'nested-overflow',
      name: 'Nested overflow',
      steps: [{ id: 'entry', rootStep: true }],
      subWorkflows: oversizedChildren,
    },
    design: {
      schemaVersion: 1,
      workflowPath: ['nested-overflow'],
      nodes: {},
      edges: {},
    },
  }));
  expect(nestedResult.ok).toBe(false);
  expect(nestedResult.diagnostics).toContainEqual(expect.objectContaining({
    code: 'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
    sourcePath: ['$.subWorkflows'],
  }));
  expect(childIndexReads).toBe(0);
  
  let indexedReads = 0;
  const oversizedRegistrations = new Proxy(new Array(limits.maxItems + 1), {
    getOwnPropertyDescriptor(target, property) {
      if (typeof property === 'string' && /^\d+$/.test(property)) indexedReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
  });
  await expect(requireCompile()(input({
    registrations: oversizedRegistrations as readonly Row[],
  }))).rejects.toThrow('Compiler registrations must be an ordinary bounded array.');
  expect(indexedReads).toBe(0); });

});
