import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import {
  WorkflowDesignValidationError,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type ApplyDesignDiagnostic,
  type ApplyDesignResult,
  type InitialLayoutRequest,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowDesignerFacadeOptions,
  type WorkflowDesignTopology,
  type WorkflowNavigationRequest,
} from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;

const createFacade = createWorkflowDesignerFacade;
const row = (value: unknown): Row => value as Row;
const mutableRow = (value: unknown): MutableRow => value as MutableRow;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const FACADE_METHODS = [
  'getCurrentDesign',
  'applyDesign',
  'resetDesign',
  'relayout',
  'focus',
  'navigate',
  'getInteractionAvailability',
  'dispose',
] as const;


const designInput = (): WorkflowDesign => structuredClone(defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['root', 'child'],
  nodes: {
    'node-a': {
      workflowPath: ['root', 'child'],
      nodeId: 'node-a',
      position: { x: 40, y: 60 },
      size: { width: 160, height: 80 },
      ports: {
        input: { portId: 'input', side: 'left', offset: 0.5 },
        output: { portId: 'output', side: 'right', offset: 0.5 },
      },
      style: { fill: '#dbeafe', label: { color: '#0f172a' } },
      rendererData: { shape: 'decision', badges: ['manual'] },
    },
    'node-b': {
      workflowPath: ['root', 'child'],
      nodeId: 'node-b',
      position: { x: 360, y: 180 },
      size: { width: 180, height: 90 },
      ports: {
        input: { portId: 'input', side: 'left', offset: 0.25 },
      },
      style: { fill: '#f8fafc', border: { width: 2 } },
      rendererData: { shape: 'task', compact: false },
    },
  },
  edges: {
    'edge-a-b': {
      workflowPath: ['root', 'child'],
      edgeId: 'edge-a-b',
      waypoints: [{ x: 210, y: 100 }, { x: 320, y: 200 }],
      style: { stroke: '#2563eb', width: 2, dash: [4, 2] },
    },
  },
  workflows: {
    nested: {
      workflowPath: ['root', 'child'],
      workflowId: 'nested',
      collapsed: false,
      viewport: { x: 10, y: 20, width: 900, height: 600, scale: 0.85 },
    },
  },
  viewport: { x: 0, y: 0, width: 1_440, height: 900, scale: 1 },
  extensions: {
    'example.layout': {
      version: 3,
      grid: { enabled: true, size: 16 },
      annotations: ['reviewed', null],
    },
  },
}));

const topologyFor = (design: WorkflowDesign): WorkflowDesignTopology => ({
  nodes: Object.values(design.nodes).map(node => ({
    workflowPath: [...node.workflowPath],
    nodeId: node.nodeId,
  })),
  edges: Object.values(design.edges).map(edge => ({
    workflowPath: [...edge.workflowPath],
    edgeId: edge.edgeId,
  })),
  workflows: Object.values(design.workflows ?? {}).map(workflow => ({
    workflowPath: [...workflow.workflowPath],
    workflowId: workflow.workflowId,
  })),
});

const capabilities = (): WorkflowDesignerFacadeOptions['capabilities'] => ({
  moveNode: true,
  resizeNode: true,
  editWaypoints: true,
  editNodeStyle: true,
  editEdgeStyle: true,
  collapseWorkflow: true,
});

const layoutRequestFor = (
  current: WorkflowDesign,
  opaqueSources?: Row,
): InitialLayoutRequest => ({
  scene: {
    workflowPath: current.workflowPath,
    workflows: [{
      workflowPath: current.workflowPath,
      entryStepIdentity: 'node-a',
    }],
    groups: [],
    nodes: Object.values(current.nodes).map(node => ({
      id: node.nodeId,
      workflowPath: node.workflowPath,
      size: node.size ?? { width: 120, height: 60 },
    })),
    routes: [{
      id: 'edge-a-b',
      workflowPath: current.workflowPath,
      source: { workflowPath: current.workflowPath, id: 'node-a' },
      target: { workflowPath: current.workflowPath, id: 'node-b' },
    }],
  },
  options: {
    direction: 'right',
    horizontalGap: 80,
    verticalGap: 40,
    workflowPadding: 24,
    groupPadding: 16,
    maxOperations: 100_000,
  },
  ...(opaqueSources === undefined ? {} : { opaqueSources }),
} as InitialLayoutRequest);

const navigationRequestFor = (
  current: WorkflowDesign,
  opaqueSources?: Row,
): WorkflowNavigationRequest => ({
  scene: {
    workflowPath: current.workflowPath,
    nodes: Object.values(current.nodes).map(node => ({
      id: node.nodeId,
      workflowPath: node.workflowPath,
      kind: 'step',
      bounds: {
        x: node.position?.x ?? 0,
        y: node.position?.y ?? 0,
        width: node.size?.width ?? 120,
        height: node.size?.height ?? 60,
      },
      accessibleName: `Step ${node.nodeId}`,
      visualLabel: node.nodeId,
    })),
    routes: [],
  },
  viewport: { x: 0, y: 0, width: 1_600, height: 900, scale: 1, overscan: 40 },
  selection: { nodes: [], routes: [] },
  diagnostics: [],
  preferences: { reducedMotion: false, highContrast: false, pointer: 'fine' },
  semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
  options: { maxOperations: 100_000, maxOverscan: 128 },
  ...(opaqueSources === undefined ? {} : { opaqueSources }),
} as WorkflowNavigationRequest);

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as object)) assertDeepFrozen(child, seen);
};

const captureThrown = (operation: () => unknown): unknown => {
  try {
    operation();
  } catch (error) {
    return error;
  }
  throw new Error('Expected operation to throw');
};

const createHarness = (input: Readonly<{
  initialDesign?: WorkflowDesign;
  topology?: WorkflowDesignTopology;
  layoutRequest?: WorkflowDesignerFacadeOptions['layoutRequest'];
  navigationRequest?: WorkflowDesignerFacadeOptions['navigationRequest'];
  handlers?: WorkflowDesignerFacadeOptions['handlers'];
  capabilities?: WorkflowDesignerFacadeOptions['capabilities'];
  opaqueSources?: Row;
}> = {}) => {
  const initialDesign = input.initialDesign ?? designInput();
  const defaultLayoutRequest = vi.fn(
    (current: WorkflowDesign): InitialLayoutRequest => layoutRequestFor(current, input.opaqueSources),
  );
  const defaultNavigationRequest = vi.fn(
    (current: WorkflowDesign): WorkflowNavigationRequest => navigationRequestFor(current, input.opaqueSources),
  );
  const layoutRequest = input.layoutRequest ?? defaultLayoutRequest;
  const navigationRequest = input.navigationRequest ?? defaultNavigationRequest;
  const options: WorkflowDesignerFacadeOptions = {
    initialDesign,
    topology: input.topology ?? topologyFor(initialDesign),
    layoutRequest,
    navigationRequest,
    handlers: input.handlers ?? defineWorkflowInteractionHandlers({}),
    capabilities: input.capabilities ?? capabilities(),
  };
  return {
    facade: createFacade(options),
    initialDesign,
    layoutRequest,
    navigationRequest,
    defaultLayoutRequest,
    defaultNavigationRequest,
    options,
  };
};

const findOutlineBounds = (result: Row, nodeId: string): Row => {
  const item = rows(result.outline).find(candidate => row(row(candidate).identity).id === nodeId);
  expect(item, `navigation outline ${nodeId}`).toBeDefined();
  return row(row(item).bounds);
};

const diagnosticKey = (diagnostic: ApplyDesignDiagnostic): string => JSON.stringify([
  diagnostic.kind,
  diagnostic.workflowPath,
  diagnostic.identity,
]);

describe('Story 5.2 — round-trip current WorkflowDesign through the public facade', () => {
  it('adapts the public facade types to WorkflowDesign while preserving exactly eight methods (AC1)', () => {
    expectTypeOf<Parameters<WorkflowDesignerFacade['applyDesign']>[0]>().toEqualTypeOf<unknown>();
    expectTypeOf<WorkflowDesignerFacade['getCurrentDesign']>().returns.toEqualTypeOf<WorkflowDesign>();
    expectTypeOf<WorkflowDesignerFacade['applyDesign']>().returns.toEqualTypeOf<ApplyDesignResult>();
    expectTypeOf<WorkflowDesignerFacade['resetDesign']>().returns.toEqualTypeOf<WorkflowDesign>();
  
    const { facade, options } = createHarness();
    expectTypeOf(options.initialDesign).toEqualTypeOf<WorkflowDesign>();
    expectTypeOf(options.topology).toEqualTypeOf<WorkflowDesignTopology>();
  
    expect(Object.isFrozen(facade)).toBe(true);
    expect([...Reflect.ownKeys(facade)].sort()).toEqual([...FACADE_METHODS].sort());
    for (const method of FACADE_METHODS) expect(facade[method]).toBeTypeOf('function');
    expect(facade).not.toHaveProperty('renderer');
    expect(facade).not.toHaveProperty('store');
    expect(facade).not.toHaveProperty('save');
    expect(facade).not.toHaveProperty('load');
    expect(facade).not.toHaveProperty('migrate');
    expect(facade).not.toHaveProperty('replaceTopology');
    expect(facade.getCurrentDesign()).toMatchObject({
      schemaVersion: 1,
      workflowPath: ['root', 'child'],
    });
    facade.dispose();
  });

  it('rejects unsupported versions and every non-exact workflow path before commit (AC2, AC5)', () => {
    const { facade } = createHarness();
    const prior = facade.getCurrentDesign();
    const priorJson = JSON.stringify(prior);
    const unsupported = designInput();
    mutableRow(unsupported).schemaVersion = 2;
  
    const versionError = captureThrown(() => facade.applyDesign(unsupported));
    expect(versionError).toBeInstanceOf(WorkflowDesignValidationError);
    expect(versionError).toMatchObject({
      code: 'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED',
      path: '$["schemaVersion"]',
    });
    expect(facade.getCurrentDesign()).toBe(prior);
  
    const nonExactPaths: readonly (readonly [string, readonly string[]])[] = [
      ['prefix', ['root']],
      ['longer path', ['root', 'child', 'nested']],
      ['case folding', ['ROOT', 'child']],
      ['delimiter joining', ['root/child']],
      ['key fallback', ['root', 'child-key']],
      ['alias', ['root', 'child-alias']],
    ];
    for (const [label, workflowPath] of nonExactPaths) {
      const input = designInput();
      mutableRow(input).workflowPath = [...workflowPath];
      const error = captureThrown(() => facade.applyDesign(input));
      expect(error, label).toBeInstanceOf(Error);
      expect(facade.getCurrentDesign(), label).toBe(prior);
      expect(JSON.stringify(facade.getCurrentDesign()), label).toBe(priorJson);
      expect(Object.isFrozen(input), label).toBe(false);
      expect(input.workflowPath, label).toEqual(workflowPath);
    }
  
    expect(Object.isFrozen(unsupported)).toBe(false);
    facade.dispose();
  });

  it('partially applies only matching identities and reports stale topology in deterministic sorted diagnostics (AC3)', () => {
    const { facade } = createHarness();
    const incoming = designInput();
    mutableRow(incoming.nodes['node-a']!.style).fill = '#22c55e';
    mutableRow(incoming.nodes)['stale-node'] = {
      workflowPath: ['root', 'child'],
      nodeId: 'stale-node',
      position: { x: 9_000, y: 9_000 },
      size: { width: 100, height: 50 },
    };
    mutableRow(incoming.nodes)['aaa-stale-node'] = {
      workflowPath: ['z'],
      nodeId: 'aaa-stale-node',
      position: { x: 8_000, y: 8_000 },
      size: { width: 100, height: 50 },
    };
    mutableRow(incoming.nodes)['zzz-stale-node'] = {
      workflowPath: ['a'],
      nodeId: 'zzz-stale-node',
      position: { x: 7_000, y: 7_000 },
      size: { width: 100, height: 50 },
    };
    mutableRow(incoming.edges)['stale-edge'] = {
      workflowPath: ['root', 'child'],
      edgeId: 'stale-edge',
      waypoints: [{ x: 1, y: 2 }],
    };
    mutableRow(incoming.workflows)['stale-workflow'] = {
      workflowPath: ['root', 'child'],
      workflowId: 'stale-workflow',
      collapsed: true,
    };
  
    const result = facade.applyDesign(incoming);
  
    expect(result.applied).toEqual({ nodes: 2, edges: 1, workflows: 1 });
    expect(result.ignored).toEqual({ nodes: 3, edges: 1, workflows: 1 });
    expect(result.diagnostics).toEqual([
      {
        code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
        kind: 'edge',
        workflowPath: ['root', 'child'],
        identity: 'stale-edge',
        path: '$["edges"]["stale-edge"]',
      },
      {
        code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
        kind: 'node',
        workflowPath: ['a'],
        identity: 'zzz-stale-node',
        path: '$["nodes"]["zzz-stale-node"]',
      },
      {
        code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
        kind: 'node',
        workflowPath: ['root', 'child'],
        identity: 'stale-node',
        path: '$["nodes"]["stale-node"]',
      },
      {
        code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
        kind: 'node',
        workflowPath: ['z'],
        identity: 'aaa-stale-node',
        path: '$["nodes"]["aaa-stale-node"]',
      },
      {
        code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
        kind: 'workflow',
        workflowPath: ['root', 'child'],
        identity: 'stale-workflow',
        path: '$["workflows"]["stale-workflow"]',
      },
    ]);
    const keys = result.diagnostics.map(diagnosticKey);
    expect(keys).toEqual([...keys].sort());
    expect(result.design.nodes['stale-node']).toBeUndefined();
    expect(result.design.edges['stale-edge']).toBeUndefined();
    expect(result.design.workflows?.['stale-workflow']).toBeUndefined();
    expect(result.design.nodes['node-a']?.style).toMatchObject({ fill: '#22c55e' });
    expect(facade.getCurrentDesign()).toBe(result.design);
    assertDeepFrozen(result);
    facade.dispose();
  });

  it('retains current design for topology identities omitted from a valid snapshot (AC3)', () => {
    const { facade } = createHarness();
    const prior = facade.getCurrentDesign();
    const incoming = designInput();
    delete mutableRow(incoming.nodes)['node-b'];
    mutableRow(incoming.nodes['node-a']!.position).x = 125;
  
    const result = facade.applyDesign(incoming);
  
    expect(result.applied).toEqual({ nodes: 1, edges: 1, workflows: 1 });
    expect(result.ignored).toEqual({ nodes: 0, edges: 0, workflows: 0 });
    expect(result.diagnostics).toEqual([]);
    expect(result.design.nodes['node-a']?.position).toEqual({ x: 125, y: 60 });
    expect(result.design.nodes['node-b']).toEqual(prior.nodes['node-b']);
    expect(Object.keys(result.design.nodes)).toEqual(['node-a', 'node-b']);
    assertDeepFrozen(result);
    facade.dispose();
  });

  it('round-trips every renderer-neutral field through JSON without loss (AC4)', () => {
    const { facade } = createHarness();
    const exported = facade.getCurrentDesign();
    const serialized = JSON.stringify(exported);
    const parsed: unknown = JSON.parse(serialized);
  
    const result = facade.applyDesign(parsed);
    const roundTripped = facade.getCurrentDesign();
  
    expect(result.design).toBe(roundTripped);
    expect(roundTripped).not.toBe(parsed);
    expect(roundTripped).toEqual(exported);
    expect(JSON.stringify(roundTripped)).toBe(serialized);
    expect(roundTripped.nodes['node-a']?.position).toEqual(exported.nodes['node-a']?.position);
    expect(roundTripped.nodes['node-a']?.size).toEqual(exported.nodes['node-a']?.size);
    expect(roundTripped.nodes['node-a']?.ports).toEqual(exported.nodes['node-a']?.ports);
    expect(roundTripped.nodes['node-a']?.style).toEqual(exported.nodes['node-a']?.style);
    expect(roundTripped.nodes['node-a']?.rendererData).toEqual(exported.nodes['node-a']?.rendererData);
    expect(roundTripped.edges['edge-a-b']?.waypoints).toEqual(exported.edges['edge-a-b']?.waypoints);
    expect(roundTripped.edges['edge-a-b']?.style).toEqual(exported.edges['edge-a-b']?.style);
    expect(roundTripped.workflows?.nested?.collapsed).toBe(false);
    expect(roundTripped.workflows?.nested?.viewport).toEqual(exported.workflows?.nested?.viewport);
    expect(roundTripped.viewport).toEqual(exported.viewport);
    expect(roundTripped.extensions).toEqual(exported.extensions);
    expect(Object.isFrozen(parsed)).toBe(false);
    assertDeepFrozen(result);
    facade.dispose();
  });

  it('detaches caller designs and preserves exact workflow source objects without freezing either (AC4, AC5)', () => {
    const initialDesign = designInput();
    const initialValue = structuredClone(initialDesign);
    const opaqueSources: MutableRow = {
      sourceWorkflow: { id: 'workflow-source', metadata: { owner: 'host' } },
      sourceStep: { id: 'step-source', run: { policy: 'host-only' } },
      sourceRoute: { id: 'route-source', when: { expression: 'host-owned' } },
    };
    const sourcesBefore = structuredClone(opaqueSources);
    const { facade } = createHarness({ initialDesign, opaqueSources });
  
    mutableRow(initialDesign.nodes['node-a']!.position).x = -1;
    expect(facade.getCurrentDesign()).toEqual(initialValue);
  
    const incoming = designInput();
    mutableRow(incoming.nodes['node-a']!.position).x = 64;
    const incomingBefore = structuredClone(incoming);
    const result = facade.applyDesign(incoming);
  
    expect(result.design).not.toBe(incoming);
    expect(result.design.nodes['node-a']).not.toBe(incoming.nodes['node-a']);
    expect(incoming).toEqual(incomingBefore);
    expect(Object.isFrozen(incoming)).toBe(false);
    expect(Object.isFrozen(incoming.nodes)).toBe(false);
    expect(Object.isFrozen(incoming.nodes['node-a']!)).toBe(false);
  
    facade.relayout();
    facade.focus({ kind: 'node', workflowPath: ['root', 'child'], id: 'node-a' });
    facade.navigate({
      command: 'next',
      current: { kind: 'node', workflowPath: ['root', 'child'], id: 'node-a' },
    });
  
    expect(opaqueSources).toEqual(sourcesBefore);
    expect(Object.isFrozen(opaqueSources)).toBe(false);
    expect(Object.isFrozen(opaqueSources.sourceWorkflow)).toBe(false);
    expect(Object.isFrozen(opaqueSources.sourceStep)).toBe(false);
    expect(Object.isFrozen(opaqueSources.sourceRoute)).toBe(false);
    expect(Object.isFrozen(initialDesign)).toBe(false);
    facade.dispose();
  });

  it('keeps the exact prior design when malformed values or reflection during normalization/merge inspection fail (AC5)', () => {
    const { facade } = createHarness();
    const prior = facade.getCurrentDesign();
    const priorJson = JSON.stringify(prior);
  
    const malformed = designInput();
    mutableRow(malformed.nodes['node-b']!.size).width = 0;
    const malformedBefore = structuredClone(malformed);
    expect(() => facade.applyDesign(malformed)).toThrow(WorkflowDesignValidationError);
    expect(malformed).toEqual(malformedBefore);
    expect(Object.isFrozen(malformed)).toBe(false);
    expect(facade.getCurrentDesign()).toBe(prior);
  
    let getterCalls = 0;
    const accessor = Object.create(null) as MutableRow;
    Object.defineProperty(accessor, 'secret', {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        throw new Error('must not execute');
      },
    });
    const accessorInput = designInput();
    mutableRow(accessorInput.extensions).accessor = accessor;
    expect(() => facade.applyDesign(accessorInput)).toThrow(WorkflowDesignValidationError);
    expect(getterCalls).toBe(0);
    expect(Object.isFrozen(accessorInput)).toBe(false);
    expect(facade.getCurrentDesign()).toBe(prior);
  
    const mergeInspectionCause = new Error('merge inspection failed');
    const reflected = new Proxy({ retained: true }, {
      ownKeys: () => { throw mergeInspectionCause; },
    });
    const reflectedInput = designInput();
    mutableRow(reflectedInput.extensions).reflected = reflected;
    const reflectedError = captureThrown(() => facade.applyDesign(reflectedInput));
    expect(reflectedError).toBeInstanceOf(WorkflowDesignValidationError);
    expect(reflectedError).toMatchObject({
      code: 'WORKFLOW_DESIGN_REFLECTION_FAILED',
      cause: mergeInspectionCause,
    });
    expect(facade.getCurrentDesign()).toBe(prior);
    expect(JSON.stringify(facade.getCurrentDesign())).toBe(priorJson);
    facade.dispose();
  });

  it('returns to the immutable initial design only when resetDesign is called explicitly (AC1, AC6)', () => {
    const initialDesign = designInput();
    const initialValue = structuredClone(initialDesign);
    const { facade } = createHarness({ initialDesign });
    const incoming = designInput();
    mutableRow(incoming.nodes['node-a']!.position).x = 888;
    mutableRow(incoming.nodes['node-a']!.style).fill = '#f97316';
  
    const applied = facade.applyDesign(incoming).design;
    expect(applied).not.toEqual(initialValue);
    facade.getInteractionAvailability();
    facade.focus({ kind: 'node', workflowPath: ['root', 'child'], id: 'node-a' });
    facade.navigate({
      command: 'next',
      current: { kind: 'node', workflowPath: ['root', 'child'], id: 'node-a' },
    });
    expect(facade.getCurrentDesign()).toBe(applied);
  
    const reset = facade.resetDesign();
    expect(reset).toEqual(initialValue);
    expect(reset).not.toBe(initialDesign);
    expect(facade.getCurrentDesign()).toBe(reset);
    assertDeepFrozen(reset);
    expect(Object.isFrozen(initialDesign)).toBe(false);
    facade.dispose();
  });

  it('relayout replaces only node position and size while preserving all other design fields (AC6)', () => {
    const { facade, defaultLayoutRequest } = createHarness();
    const incoming = designInput();
    mutableRow(incoming.nodes['node-a']!.ports).output = {
      portId: 'output',
      side: 'bottom',
      offset: 0.75,
    };
    mutableRow(incoming.nodes['node-a']!.style).fill = '#16a34a';
    mutableRow(incoming.nodes['node-a']!).rendererData = {
      shape: 'custom-task',
      badges: ['retained-after-layout'],
    };
    mutableRow(incoming.edges['edge-a-b']!.style).stroke = '#9333ea';
    mutableRow(incoming.workflows?.nested).collapsed = true;
    const prior = facade.applyDesign(incoming).design;
  
    const result = facade.relayout();
    const current = facade.getCurrentDesign();
  
    expect(defaultLayoutRequest).toHaveBeenCalledTimes(1);
    expect(defaultLayoutRequest.mock.calls[0]![0]).toBe(prior);
    for (const [nodeId, beforeNode] of Object.entries(prior.nodes)) {
      const currentNode = current.nodes[nodeId]!;
      const laidOut = result.nodes.find(node => (
        node.id === nodeId
        && JSON.stringify(node.workflowPath) === JSON.stringify(beforeNode.workflowPath)
      ));
      expect(laidOut, `layout node ${nodeId}`).toBeDefined();
      expect(currentNode.position).toEqual({
        x: laidOut?.bounds.x,
        y: laidOut?.bounds.y,
      });
      expect(currentNode.size).toEqual({
        width: laidOut?.bounds.width,
        height: laidOut?.bounds.height,
      });
      expect(currentNode.workflowPath).toEqual(beforeNode.workflowPath);
      expect(currentNode.nodeId).toBe(beforeNode.nodeId);
      expect(currentNode.ports).toEqual(beforeNode.ports);
      expect(currentNode.style).toEqual(beforeNode.style);
      expect(currentNode.rendererData).toEqual(beforeNode.rendererData);
    }
    expect(current.edges).toEqual(prior.edges);
    expect(current.workflows).toEqual(prior.workflows);
    expect(current.viewport).toEqual(prior.viewport);
    expect(current.extensions).toEqual(prior.extensions);
    assertDeepFrozen(current);
    facade.dispose();
  });

  it('projects current applied and relaid geometry into focus and navigation (AC6)', () => {
    const initialDesign = designInput();
    const fixedNavigation = navigationRequestFor(initialDesign);
    const { facade } = createHarness({
      initialDesign,
      layoutRequest: layoutRequestFor(initialDesign),
      navigationRequest: fixedNavigation,
    });
    const incoming = designInput();
    mutableRow(incoming.nodes['node-a']!.position).x = 741;
    mutableRow(incoming.nodes['node-a']!.position).y = 352;
    mutableRow(incoming.nodes['node-a']!.size).width = 241;
    mutableRow(incoming.nodes['node-a']!.size).height = 142;
    facade.applyDesign(incoming);
  
    const target = { kind: 'node' as const, workflowPath: ['root', 'child'], id: 'node-a' };
    const focused = facade.focus(target);
    expect(findOutlineBounds(row(focused), 'node-a')).toEqual({
      x: 741,
      y: 352,
      width: 241,
      height: 142,
    });
    const navigated = facade.navigate({ command: 'next', current: target });
    expect(findOutlineBounds(row(navigated), 'node-a')).toEqual(
      findOutlineBounds(row(focused), 'node-a'),
    );
  
    facade.relayout();
    const current = facade.getCurrentDesign();
    const focusedAfterLayout = facade.focus({
      kind: 'node',
      workflowPath: ['root', 'child'],
      id: 'node-b',
    });
    expect(findOutlineBounds(row(focusedAfterLayout), 'node-b')).toEqual({
      ...current.nodes['node-b']?.position,
      ...current.nodes['node-b']?.size,
    });
    expect(row(rows(row(fixedNavigation.scene).nodes)[0]!.bounds).x).toBe(40);
    facade.dispose();
  });

  it('isolates facade instances and introduces no implicit callbacks, timers, persistence, or reset behavior (AC6)', () => {
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const intervalSpy = vi.spyOn(globalThis, 'setInterval');
    const microtaskSpy = vi.spyOn(globalThis, 'queueMicrotask');
    try {
      const callbacks = {
        ready: vi.fn(),
        nodeClick: vi.fn(),
        nodeDoubleClick: vi.fn(),
        nodeDrag: vi.fn(),
        nodeResize: vi.fn(),
        edgeClick: vi.fn(),
        designChange: vi.fn(),
        diagnostic: vi.fn(),
        error: vi.fn(),
      };
      const handlers = defineWorkflowInteractionHandlers(callbacks);
      const sharedInitial = designInput();
      const first = createHarness({ initialDesign: sharedInitial, handlers });
      const second = createHarness({ initialDesign: sharedInitial, handlers });
      const secondInitial = second.facade.getCurrentDesign();
      const incoming = designInput();
      mutableRow(incoming.nodes['node-a']!.position).x = 512;
  
      const firstApplied = first.facade.applyDesign(incoming).design;
      first.facade.getCurrentDesign();
      first.facade.getInteractionAvailability();
      first.facade.focus({
        kind: 'node',
        workflowPath: ['root', 'child'],
        id: 'node-a',
      });
      first.facade.navigate({
        command: 'next',
        current: { kind: 'node', workflowPath: ['root', 'child'], id: 'node-a' },
      });
  
      expect(first.facade.getCurrentDesign()).toBe(firstApplied);
      expect(second.facade.getCurrentDesign()).toBe(secondInitial);
      expect(second.facade.getCurrentDesign()).not.toEqual(firstApplied);
      for (const callback of Object.values(callbacks)) expect(callback).not.toHaveBeenCalled();
      expect(timeoutSpy).not.toHaveBeenCalled();
      expect(intervalSpy).not.toHaveBeenCalled();
      expect(microtaskSpy).not.toHaveBeenCalled();
      expect(Object.isFrozen(sharedInitial)).toBe(false);
      first.facade.dispose();
      second.facade.dispose();
    } finally {
      timeoutSpy.mockRestore();
      intervalSpy.mockRestore();
      microtaskSpy.mockRestore();
    }
  });

  it('matches node, edge, and nested-workflow identities by exact structured parent path plus ID (AC3)', () => {
    const { facade } = createHarness();
    const prior = facade.getCurrentDesign();
    const incoming = designInput();
    mutableRow(incoming.nodes['node-a']).workflowPath = ['root', 'other'];
    mutableRow(incoming.nodes['node-a']!.style).fill = '#ef4444';
    mutableRow(incoming.edges['edge-a-b']).workflowPath = ['root', 'other'];
    mutableRow(incoming.workflows?.nested).workflowPath = ['root', 'other'];

    const result = facade.applyDesign(incoming);

    expect(result.applied).toEqual({ nodes: 1, edges: 0, workflows: 0 });
    expect(result.ignored).toEqual({ nodes: 1, edges: 1, workflows: 1 });
    expect(result.diagnostics.map(diagnosticKey)).toEqual([
      JSON.stringify(['edge', ['root', 'other'], 'edge-a-b']),
      JSON.stringify(['node', ['root', 'other'], 'node-a']),
      JSON.stringify(['workflow', ['root', 'other'], 'nested']),
    ]);
    expect(result.design.nodes['node-a']).toEqual(prior.nodes['node-a']);
    expect(result.design.edges['edge-a-b']).toEqual(prior.edges['edge-a-b']);
    expect(result.design.workflows?.nested).toEqual(prior.workflows?.nested);
    facade.dispose();
  });

  /**
   * ⛔ INVERTED ASSERTION — THIS TEST USED TO ENCODE THE BUG IT WAS NAMED AFTER.
   *
   * It was called "rejects topology identities that cannot coexist in one ID-keyed design record" and
   * asserted `toThrow(TypeError)`. They CAN coexist. `defineWorkflowDesign` scopes node identity by
   * `[workflowPath, nodeId]` and accepts TWO record-key forms for a node — the bare `nodeId` or
   * `JSON.stringify(['node', workflowPath, nodeId])` (see `workflowDesign.ts`, the `recordKeyMatches`
   * argument for `nodes`). So one `nodeId` reused in two nested workflow paths is a legal design, and
   * the facade's flat identity check was rejecting topologies whose designs the model layer accepts —
   * an invariant documented one layer up and contradicted one layer down. Only `edgeId` and
   * `workflowId` are globally unique, and those are still rejected (see the sibling test below).
   */
  it('accepts a node identity reused across nested workflow paths, as the design record does', () => {
    const initialDesign = designInput();
    const currentTopology = topologyFor(initialDesign);
    const scopedTopology: WorkflowDesignTopology = {
      ...currentTopology,
      nodes: [
        ...currentTopology.nodes,
        { workflowPath: ['root', 'child', 'other'], nodeId: 'node-a' },
      ],
    };

    const { facade } = createHarness({ initialDesign, topology: scopedTopology });
    const nestedKey = JSON.stringify(['node', ['root', 'child', 'other'], 'node-a']);
    const incoming = designInput() as unknown as Record<string, Record<string, unknown>>;
    incoming['nodes']![nestedKey] = {
      workflowPath: ['root', 'child', 'other'],
      nodeId: 'node-a',
      position: { x: 11, y: 22 },
      size: { width: 30, height: 40 },
    };

    const result = facade.applyDesign(incoming);

    expect(result.applied.nodes).toBe(Object.keys(incoming['nodes']!).length);
    expect(result.ignored.nodes).toBe(0);
    expect(result.diagnostics).toEqual([]);
    expect(Object.keys(result.design.nodes)).toContain(nestedKey);
    expect(Object.keys(result.design.nodes)).toContain('node-a');
    // The whole point: what the facade returns must still be a legal WorkflowDesign.
    expect(() => defineWorkflowDesign(result.design)).not.toThrow();
    expect(Object.isFrozen(scopedTopology)).toBe(false);
    expect(Object.isFrozen(scopedTopology.nodes)).toBe(false);
    facade.dispose();
  });

  it('still rejects an edge identity repeated across workflow paths, which no design can key', () => {
    const initialDesign = designInput();
    const currentTopology = topologyFor(initialDesign);
    const ambiguousTopology: WorkflowDesignTopology = {
      ...currentTopology,
      edges: [
        ...currentTopology.edges,
        { workflowPath: ['root', 'child', 'other'], edgeId: 'edge-a-b' },
      ],
    };

    expect(() => createHarness({
      initialDesign,
      topology: ambiguousTopology,
    })).toThrow(TypeError);
  });

  /**
   * REGRESSION — `applyDesign` merges by SCOPED IDENTITY, not by incoming record key.
   *
   * Both key forms for one node used to be able to coexist in the merged record: `applied: {nodes: 1}`,
   * no diagnostic, and a returned design that `defineWorkflowDesign` rejects with
   * WORKFLOW_DESIGN_IDENTITY_COLLISION. `getCurrentDesign()` handed the host a design that renders the
   * node twice and that `designStore.save()` throws on — a success answered for work not done.
   */
  it('replaces a node entry whose identity already exists under the other record key form', () => {
    const { facade } = createHarness();
    const prior = facade.getCurrentDesign();
    const path = [...prior.workflowPath];
    const structuredKey = JSON.stringify(['node', path, 'node-a']);
    expect(Object.keys(prior.nodes)).toContain('node-a');

    const result = facade.applyDesign({
      schemaVersion: 1,
      workflowPath: path,
      nodes: {
        [structuredKey]: {
          workflowPath: path,
          nodeId: 'node-a',
          position: { x: 9, y: 9 },
          size: { width: 10, height: 10 },
        },
      },
      edges: {},
    });

    expect(result.applied.nodes).toBe(1);
    expect(result.diagnostics).toEqual([]);
    // The old 'node-a' entry is gone: one scoped identity, exactly one record key.
    expect(Object.keys(result.design.nodes)).toContain(structuredKey);
    expect(Object.keys(result.design.nodes)).not.toContain('node-a');
    expect(() => defineWorkflowDesign(result.design)).not.toThrow();
    facade.dispose();
  });

  /**
   * REGRESSION — `applyDesign` merges three collection families; it must not replace the two scalar
   * ones. Taking `viewport`/`extensions` wholesale from the incoming design meant the ordinary
   * renderer round trip (push one node-move delta) erased the user's pan/zoom and every host
   * extension, reporting `applied: {nodes: 1}`, `ignored: 0` and no diagnostic.
   */
  it('retains the current viewport and extensions when the incoming design omits them', () => {
    const initialDesign = designInput() as unknown as Record<string, unknown>;
    initialDesign['viewport'] = { x: 1, y: 2, width: 800, height: 600, scale: 1.5 };
    initialDesign['extensions'] = { host: 'vscode' };
    const { facade } = createHarness({
      initialDesign: initialDesign as never,
      topology: topologyFor(initialDesign as never),
    });

    const path = [...(initialDesign['workflowPath'] as string[])];
    const result = facade.applyDesign({
      schemaVersion: 1,
      workflowPath: path,
      nodes: {
        'node-a': {
          workflowPath: path,
          nodeId: 'node-a',
          position: { x: 5, y: 5 },
          size: { width: 10, height: 10 },
        },
      },
      edges: {},
    });

    expect(result.design.viewport).toEqual({ x: 1, y: 2, width: 800, height: 600, scale: 1.5 });
    expect(result.design.extensions).toEqual({ host: 'vscode' });
    facade.dispose();
  });
});
