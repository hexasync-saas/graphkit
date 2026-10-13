import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type ApplyPresentationEdit = (request: Row) => Row;

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];
const point = (x: number, y: number): Row => ({ x, y });
const pathKey = (value: unknown): string => JSON.stringify(value);

const requireApply = (): ApplyPresentationEdit => {
  const candidate = api.applyPresentationEdit;
  expect(candidate, 'public applyPresentationEdit contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public applyPresentationEdit');
  return candidate as unknown as ApplyPresentationEdit;
};

const capabilities = (...enabled: readonly string[]): Row => ({
  moveNode: enabled.includes('moveNode'),
  resizeNode: enabled.includes('resizeNode'),
  editWaypoints: enabled.includes('editWaypoints'),
  editNodeStyle: enabled.includes('editNodeStyle'),
  editEdgeStyle: enabled.includes('editEdgeStyle'),
  collapseWorkflow: enabled.includes('collapseWorkflow'),
});

const allCapabilities = capabilities(
  'moveNode',
  'resizeNode',
  'editWaypoints',
  'editNodeStyle',
  'editEdgeStyle',
  'collapseWorkflow',
);

const basePresentation = (): MutableRow => ({
  nodes: [
    {
      workflowPath: ['root'],
      nodeId: 'node-a',
      position: { x: 10, y: 20 },
      size: { width: 120, height: 60 },
      style: { fill: '#ffffff', label: { color: '#111111' } },
    },
    {
      workflowPath: ['root'],
      nodeId: 'node-b',
      position: { x: 200, y: 20 },
      size: { width: 100, height: 50 },
      style: { fill: '#eeeeee' },
    },
  ],
  edges: [
    {
      workflowPath: ['root'],
      edgeId: 'edge-a-b',
      waypoints: [{ x: 150, y: 20 }, { x: 150, y: 80 }],
      style: { stroke: '#333333', width: 2 },
    },
  ],
  workflows: [
    { workflowPath: ['root'], workflowId: 'child', collapsed: false },
  ],
});

const request = (presentation: Row, operation: Row, overrides: Row = {}): Row => ({
  presentation,
  capabilities: allCapabilities,
  operation,
  options: { maxOperations: 1_000_000 },
  ...overrides,
});

const apply = (input: Row): Row => requireApply()(input);
const presentationOf = (result: Row): Row => row(result.presentation);
const diagnosticsOf = (result: Row): readonly Row[] => rows(result.diagnostics);

const nodeOf = (presentation: Row, workflowPath: readonly string[], nodeId: string): Row => {
  const match = rows(presentation.nodes).find(candidate => (
    pathKey(candidate.workflowPath) === pathKey(workflowPath) && candidate.nodeId === nodeId
  ));
  expect(match, `node ${pathKey(workflowPath)}:${nodeId}`).toBeDefined();
  return match as Row;
};

const edgeOf = (presentation: Row, workflowPath: readonly string[], edgeId: string): Row => {
  const match = rows(presentation.edges).find(candidate => (
    pathKey(candidate.workflowPath) === pathKey(workflowPath) && candidate.edgeId === edgeId
  ));
  expect(match, `edge ${pathKey(workflowPath)}:${edgeId}`).toBeDefined();
  return match as Row;
};

const workflowOf = (presentation: Row, workflowPath: readonly string[], workflowId: string): Row => {
  const match = rows(presentation.workflows).find(candidate => (
    pathKey(candidate.workflowPath) === pathKey(workflowPath) && candidate.workflowId === workflowId
  ));
  expect(match, `workflow ${pathKey(workflowPath)}:${workflowId}`).toBeDefined();
  return match as Row;
};

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as Record<string, unknown>)) assertDeepFrozen(child, seen);
};

const expectRejected = (result: Row, prior: Row, code: string): void => {
  expect(result.status).toBe('rejected');
  expect(presentationOf(result)).toEqual(prior);
  expect(diagnosticsOf(result)).toEqual([
    expect.objectContaining({ code, severity: 'error', path: expect.any(String) }),
  ]);
  expect(structuredClone(result)).toEqual(result);
  assertDeepFrozen(result);
};

const move = (workflowPath: readonly string[] = ['root'], nodeId = 'node-a'): Row => ({
  kind: 'moveNode', target: { workflowPath, nodeId }, position: { x: 40, y: 80 },
});
const resize = (): Row => ({
  kind: 'resizeNode', target: { workflowPath: ['root'], nodeId: 'node-a' }, size: { width: 180, height: 90 },
});
const waypoints = (): Row => ({
  kind: 'editWaypoints',
  target: { workflowPath: ['root'], edgeId: 'edge-a-b' },
  endpoints: { source: { x: 0, y: 0 }, target: { x: 80, y: 40 } },
  waypoints: [{ x: 40, y: 0 }, { x: 40, y: 40 }],
});
const nodeStyle = (style: Row = { fill: '#0f172a', label: { color: '#f8fafc' } }): Row => ({
  kind: 'editNodeStyle', target: { workflowPath: ['root'], nodeId: 'node-a' }, style,
});
const edgeStyle = (style: Row = { stroke: '#2563eb', dash: [4, 2] }): Row => ({
  kind: 'editEdgeStyle', target: { workflowPath: ['root'], edgeId: 'edge-a-b' }, style,
});
const collapse = (): Row => ({
  kind: 'collapseWorkflow', target: { workflowPath: ['root'], workflowId: 'child' }, collapsed: true,
});

describe('Story 3.4 — edit node and edge presentation', () => {
  it('requires the exact capability for every edit family and rejects unknown operations deterministically (AC1)', () => {
    const fixtures = [
      { capability: 'moveNode', operation: move() },
      { capability: 'resizeNode', operation: resize() },
      { capability: 'editWaypoints', operation: waypoints() },
      { capability: 'editNodeStyle', operation: nodeStyle() },
      { capability: 'editEdgeStyle', operation: edgeStyle() },
      { capability: 'collapseWorkflow', operation: collapse() },
    ] as const;

    for (const fixture of fixtures) {
      const presentation = basePresentation();
      const before = structuredClone(presentation);
      const wrongCapability = fixture.capability === 'moveNode' ? 'resizeNode' : 'moveNode';
      const input = request(presentation, fixture.operation, {
        capabilities: capabilities(wrongCapability),
      });
      const first = apply(input);
      const second = apply(input);
      expectRejected(first, before, 'PRESENTATION_CAPABILITY_DISABLED');
      expect(second).toEqual(first);
      expect(presentation).toEqual(before);
    }

    const presentation = basePresentation();
    const unknown = request(presentation, {
      kind: 'reconnectEdge',
      target: { workflowPath: ['root'], edgeId: 'edge-a-b' },
      sourceNodeId: 'node-b',
      targetNodeId: 'node-a',
    });
    const first = apply(unknown);
    expectRejected(first, presentation, 'PRESENTATION_OPERATION_UNKNOWN');
    expect(apply(unknown)).toEqual(first);
  });

  it('moves, resizes, and collapses only the targeted presentation field (AC2, AC5)', () => {
    const original = basePresentation();
    const moved = apply(request(original, move()));
    expect(moved.status).toBe('applied');
    expect(nodeOf(presentationOf(moved), ['root'], 'node-a')).toEqual({
      ...nodeOf(original, ['root'], 'node-a'),
      position: { x: 40, y: 80 },
    });
    expect(nodeOf(presentationOf(moved), ['root'], 'node-b')).toEqual(nodeOf(original, ['root'], 'node-b'));
    expect(rows(presentationOf(moved).edges)).toEqual(rows(original.edges));
    expect(rows(presentationOf(moved).workflows)).toEqual(rows(original.workflows));

    const resized = apply(request(presentationOf(moved), resize()));
    expect(resized.status).toBe('applied');
    expect(nodeOf(presentationOf(resized), ['root'], 'node-a')).toEqual({
      ...nodeOf(presentationOf(moved), ['root'], 'node-a'),
      size: { width: 180, height: 90 },
    });

    const collapsed = apply(request(presentationOf(resized), collapse()));
    expect(collapsed.status).toBe('applied');
    expect(workflowOf(presentationOf(collapsed), ['root'], 'child')).toEqual({
      workflowPath: ['root'], workflowId: 'child', collapsed: true,
    });
    expect(rows(presentationOf(collapsed).nodes)).toEqual(rows(presentationOf(resized).nodes));
    expect(rows(presentationOf(collapsed).edges)).toEqual(rows(presentationOf(resized).edges));
  });

  it('edits orthogonal waypoints and inert node/edge styles with detached clone-safe output (AC2, AC5)', () => {
    const presentation = basePresentation();
    const waypointOperation = waypoints() as MutableRow;
    const waypointInput = waypointOperation.waypoints as MutableRow[];
    const routed = apply(request(presentation, waypointOperation));
    expect(routed.status).toBe('applied');
    expect(edgeOf(presentationOf(routed), ['root'], 'edge-a-b').waypoints).toEqual([
      { x: 40, y: 0 }, { x: 40, y: 40 },
    ]);

    waypointInput[0]!.x = 9_999;
    expect(edgeOf(presentationOf(routed), ['root'], 'edge-a-b').waypoints).toEqual([
      { x: 40, y: 0 }, { x: 40, y: 40 },
    ]);

    const mutableNodeStyle: MutableRow = { fill: '#0f172a', label: { color: '#f8fafc' } };
    const styledNode = apply(request(presentationOf(routed), nodeStyle(mutableNodeStyle)));
    expect(styledNode.status).toBe('applied');
    expect(nodeOf(presentationOf(styledNode), ['root'], 'node-a').style).toEqual(mutableNodeStyle);

    const mutableEdgeStyle: MutableRow = { stroke: '#2563eb', dash: [4, 2] };
    const styledEdge = apply(request(presentationOf(styledNode), edgeStyle(mutableEdgeStyle)));
    expect(styledEdge.status).toBe('applied');
    expect(edgeOf(presentationOf(styledEdge), ['root'], 'edge-a-b').style).toEqual(mutableEdgeStyle);

    (mutableNodeStyle.label as MutableRow).color = '#000000';
    (mutableEdgeStyle.dash as number[])[0] = 99;
    expect(nodeOf(presentationOf(styledEdge), ['root'], 'node-a').style).toEqual({
      fill: '#0f172a', label: { color: '#f8fafc' },
    });
    expect(edgeOf(presentationOf(styledEdge), ['root'], 'edge-a-b').style).toEqual({
      stroke: '#2563eb', dash: [4, 2],
    });
    expect(structuredClone(styledEdge)).toEqual(styledEdge);
    assertDeepFrozen(styledEdge);
  });

  it('uses structured workflow-path identity and rejects missing or ambiguous targets instead of guessing (AC3)', () => {
    const leftPath = ['root', 'a,b', 'c'];
    const rightPath = ['root', 'a', 'b,c'];
    const presentation: Row = {
      nodes: [
        { workflowPath: leftPath, nodeId: 'same', position: point(0, 0) },
        { workflowPath: rightPath, nodeId: 'same', position: point(10, 10) },
      ],
      edges: [], workflows: [],
    };
    const edited = apply(request(presentation, move(leftPath, 'same')));
    expect(edited.status).toBe('applied');
    expect(nodeOf(presentationOf(edited), leftPath, 'same').position).toEqual({ x: 40, y: 80 });
    expect(nodeOf(presentationOf(edited), rightPath, 'same').position).toEqual({ x: 10, y: 10 });

    const missing = apply(request(presentation, move(['root', 'missing'], 'same')));
    expectRejected(missing, presentation, 'PRESENTATION_TARGET_NOT_FOUND');

    const ambiguous: Row = {
      nodes: [
        { workflowPath: ['root'], nodeId: 'duplicate', position: point(0, 0) },
        { workflowPath: ['root'], nodeId: 'duplicate', position: point(1, 1) },
      ],
      edges: [], workflows: [],
    };
    expectRejected(
      apply(request(ambiguous, move(['root'], 'duplicate'))),
      ambiguous,
      'PRESENTATION_TARGET_AMBIGUOUS',
    );
  });

  it('rejects malformed geometry atomically, including sparse, duplicate, and non-orthogonal waypoint paths (AC4)', () => {
    const invalidOperations: readonly Readonly<{ operation: Row; code: string }>[] = [
      { operation: { ...move(), position: { x: Number.NaN, y: 1 } }, code: 'PRESENTATION_INVALID_POSITION' },
      { operation: { ...move(), position: { x: Number.POSITIVE_INFINITY, y: 1 } }, code: 'PRESENTATION_INVALID_POSITION' },
      { operation: { ...resize(), size: { width: 0, height: 10 } }, code: 'PRESENTATION_INVALID_SIZE' },
      { operation: { ...resize(), size: { width: 10, height: -1 } }, code: 'PRESENTATION_INVALID_SIZE' },
      {
        operation: { ...waypoints(), waypoints: Object.assign(new Array(2), { 0: point(40, 0) }) },
        code: 'PRESENTATION_WAYPOINTS_NOT_DENSE',
      },
      {
        operation: { ...waypoints(), waypoints: [point(40, 0), point(40, 0)] },
        code: 'PRESENTATION_ZERO_LENGTH_SEGMENT',
      },
      {
        operation: { ...waypoints(), waypoints: [point(20, 20), point(40, 40)] },
        code: 'PRESENTATION_NON_ORTHOGONAL_WAYPOINTS',
      },
      { operation: { ...collapse(), collapsed: 1 }, code: 'PRESENTATION_INVALID_COLLAPSED' },
    ];

    for (const fixture of invalidOperations) {
      const presentation = basePresentation();
      const before = structuredClone(presentation);
      const result = apply(request(presentation, fixture.operation));
      expectRejected(result, before, fixture.code);
      expect(presentation).toEqual(before);
    }
  });

  it('reads declared fields by own descriptor, ignores unrelated fields, and rejects executable, cyclic, accessor, and reflection-failing values (AC2, AC4)', () => {
    let knownGetterCalls = 0;
    const accessorOperation: MutableRow = {
      kind: 'moveNode', target: { workflowPath: ['root'], nodeId: 'node-a' },
    };
    Object.defineProperty(accessorOperation, 'position', {
      enumerable: true,
      get: () => { knownGetterCalls += 1; throw new Error('known getter must not run'); },
    });
    expectRejected(
      apply(request(basePresentation(), accessorOperation)),
      basePresentation(),
      'PRESENTATION_ACCESSOR_NOT_ALLOWED',
    );
    expect(knownGetterCalls).toBe(0);

    let unrelatedGetterCalls = 0;
    const cleanOperation = move() as MutableRow;
    Object.defineProperty(cleanOperation, 'hostPayload', {
      enumerable: true,
      get: () => { unrelatedGetterCalls += 1; throw new Error('unrelated getter must be ignored'); },
    });
    expect(apply(request(basePresentation(), cleanOperation)).status).toBe('applied');
    expect(unrelatedGetterCalls).toBe(0);

    const cyclic: MutableRow = { fill: '#fff' };
    cyclic.self = cyclic;
    const styleCases: readonly Readonly<{ style: unknown; code: string }>[] = [
      { style: { render: () => 'unsafe' }, code: 'PRESENTATION_EXECUTABLE_STYLE_VALUE' },
      { style: { token: Symbol('unsafe') }, code: 'PRESENTATION_INVALID_STYLE_VALUE' },
      { style: cyclic, code: 'PRESENTATION_CYCLIC_STYLE_VALUE' },
      { style: Object.create({ inherited: 'unsafe' }), code: 'PRESENTATION_INVALID_STYLE_RECORD' },
    ];
    for (const fixture of styleCases) {
      const presentation = basePresentation();
      expectRejected(
        apply(request(presentation, nodeStyle(fixture.style as Row))),
        presentation,
        fixture.code,
      );
    }

    const { proxy, revoke } = Proxy.revocable({ x: 40, y: 80 }, {});
    revoke();
    expectRejected(
      apply(request(basePresentation(), { ...move(), position: proxy })),
      basePresentation(),
      'PRESENTATION_REFLECTION_FAILED',
    );
  });

  it('never serializes or mutates source workflow, step, or route data and never rewrites routed-edge topology (AC4, AC5)', () => {
    const sourceWorkflow = Object.freeze({ id: 'workflow-source', revision: 7, business: { tenant: 'north' } });
    const sourceStep = Object.freeze({ id: 'node-a', next: 'node-b', execute: () => 'must not run' });
    const sourceRoute = Object.freeze({
      id: 'edge-a-b', source: { id: 'node-a' }, target: { id: 'node-b' }, condition: 'approved',
    });
    const presentation = basePresentation();
    const firstNode = (presentation.nodes as MutableRow[])[0]!;
    const firstEdge = (presentation.edges as MutableRow[])[0]!;
    firstNode.sourceWorkflow = sourceWorkflow;
    firstNode.sourceStep = sourceStep;
    firstEdge.sourceRoute = sourceRoute;
    firstEdge.source = sourceRoute.source;
    firstEdge.target = sourceRoute.target;

    const sourceSnapshot = structuredClone({
      workflow: { id: sourceWorkflow.id, revision: sourceWorkflow.revision, business: sourceWorkflow.business },
      step: { id: sourceStep.id, next: sourceStep.next },
      route: sourceRoute,
    });
    const result = apply(request(presentation, edgeStyle(), {
      sourceWorkflow,
      sourceSteps: [sourceStep],
      sourceRoutes: [sourceRoute],
    }));

    expect(result.status).toBe('applied');
    expect({
      workflow: { id: sourceWorkflow.id, revision: sourceWorkflow.revision, business: sourceWorkflow.business },
      step: { id: sourceStep.id, next: sourceStep.next },
      route: sourceRoute,
    }).toEqual(sourceSnapshot);
    const editedEdge = edgeOf(presentationOf(result), ['root'], 'edge-a-b');
    expect(editedEdge).not.toHaveProperty('sourceRoute');
    expect(editedEdge).not.toHaveProperty('source');
    expect(editedEdge).not.toHaveProperty('target');
    expect(nodeOf(presentationOf(result), ['root'], 'node-a')).not.toHaveProperty('sourceWorkflow');
    expect(nodeOf(presentationOf(result), ['root'], 'node-a')).not.toHaveProperty('sourceStep');
    expect(JSON.stringify(result)).not.toContain('workflow-source');
    expect(JSON.stringify(result)).not.toContain('approved');
    expect(rows(presentationOf(result).nodes)).toHaveLength(2);
    expect(rows(presentationOf(result).edges)).toHaveLength(1);
  });

  it('returns deterministic deeply immutable snapshots while preserving every unaffected entry byte-equivalent by value (AC2, AC5)', () => {
    const presentation = basePresentation();
    const before = structuredClone(presentation);
    const input = request(presentation, move());
    const first = apply(input);
    const second = apply(input);

    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(presentation).toEqual(before);
    expect(nodeOf(presentationOf(first), ['root'], 'node-b')).toEqual(nodeOf(before, ['root'], 'node-b'));
    expect(JSON.stringify(rows(presentationOf(first).edges))).toBe(JSON.stringify(rows(before.edges)));
    expect(JSON.stringify(rows(presentationOf(first).workflows))).toBe(JSON.stringify(rows(before.workflows)));
    expect(structuredClone(first)).toEqual(first);
    assertDeepFrozen(first);
    expect(() => {
      (row(nodeOf(presentationOf(first), ['root'], 'node-a').position) as MutableRow).x = 999;
    }).toThrow(TypeError);
  });

  it('enforces exact fixed path, waypoint, style, and aggregate-entry ceilings before indexed allocation (AC6)', () => {
    const MAX_WORKFLOW_PATH_DEPTH = 128;
    const MAX_WAYPOINTS = 4_096;
    const MAX_STYLE_KEYS = 128;
    const MAX_STYLE_VALUES = 4_096;
    const MAX_STYLE_DEPTH = 16;
    const MAX_EDITABLE_ENTRIES = 20_000;

    const exactPath = Array.from({ length: MAX_WORKFLOW_PATH_DEPTH }, (_, index) => `scope-${index}`);
    const pathPresentation: Row = {
      nodes: [{ workflowPath: exactPath, nodeId: 'deep', position: point(0, 0) }], edges: [], workflows: [],
    };
    expect(apply(request(pathPresentation, move(exactPath, 'deep'))).status).toBe('applied');
    const overflowPath = [...exactPath, 'overflow'];
    const overflowPathPresentation: Row = {
      nodes: [{ workflowPath: overflowPath, nodeId: 'deep', position: point(0, 0) }], edges: [], workflows: [],
    };
    expectRejected(
      apply(request(overflowPathPresentation, move(overflowPath, 'deep'))),
      overflowPathPresentation,
      'PRESENTATION_WORKFLOW_PATH_LIMIT_EXCEEDED',
    );

    const exactPoints = Array.from({ length: MAX_WAYPOINTS }, (_, index) => point(index + 1, 0));
    const exactWaypointOperation: Row = {
      ...waypoints(),
      endpoints: { source: point(0, 0), target: point(MAX_WAYPOINTS + 1, 0) },
      waypoints: exactPoints,
    };
    expect(apply(request(basePresentation(), exactWaypointOperation, {
      options: { maxOperations: 100_000_000 },
    })).status).toBe('applied');
    const overflowWaypointOperation: Row = {
      ...exactWaypointOperation,
      endpoints: { source: point(0, 0), target: point(MAX_WAYPOINTS + 2, 0) },
      waypoints: [...exactPoints, point(MAX_WAYPOINTS + 1, 0)],
    };
    expectRejected(
      apply(request(basePresentation(), overflowWaypointOperation, {
        options: { maxOperations: 100_000_000 },
      })),
      basePresentation(),
      'PRESENTATION_WAYPOINT_LIMIT_EXCEEDED',
    );

    const exactStyle = Object.fromEntries(
      Array.from({ length: MAX_STYLE_KEYS }, (_, index) => [`key-${String(index).padStart(3, '0')}`, index]),
    );
    expect(apply(request(basePresentation(), nodeStyle(exactStyle), {
      options: { maxOperations: 100_000_000 },
    })).status).toBe('applied');
    const overflowStyle = { ...exactStyle, overflow: true };
    expectRejected(
      apply(request(basePresentation(), nodeStyle(overflowStyle), {
        options: { maxOperations: 100_000_000 },
      })),
      basePresentation(),
      'PRESENTATION_STYLE_KEY_LIMIT_EXCEEDED',
    );

    let exactDepthStyle: MutableRow = { leaf: true };
    for (let level = 1; level < MAX_STYLE_DEPTH; level += 1) {
      exactDepthStyle = { nested: exactDepthStyle };
    }
    expect(apply(request(basePresentation(), nodeStyle(exactDepthStyle), {
      options: { maxOperations: 100_000_000 },
    })).status).toBe('applied');
    let overflowDepthStyle: MutableRow = { leaf: true };
    for (let level = 0; level < MAX_STYLE_DEPTH; level += 1) {
      overflowDepthStyle = { nested: overflowDepthStyle };
    }
    expectRejected(
      apply(request(basePresentation(), nodeStyle(overflowDepthStyle), {
        options: { maxOperations: 100_000_000 },
      })),
      basePresentation(),
      'PRESENTATION_STYLE_DEPTH_LIMIT_EXCEEDED',
    );

    const exactValueStyle = {
      values: Array.from({ length: MAX_STYLE_VALUES - 2 }, () => null),
    };
    expect(apply(request(basePresentation(), nodeStyle(exactValueStyle), {
      options: { maxOperations: 100_000_000 },
    })).status).toBe('applied');
    const overflowValueStyle = {
      values: Array.from({ length: MAX_STYLE_VALUES - 1 }, () => null),
    };
    expectRejected(
      apply(request(basePresentation(), nodeStyle(overflowValueStyle), {
        options: { maxOperations: 100_000_000 },
      })),
      basePresentation(),
      'PRESENTATION_STYLE_VALUE_LIMIT_EXCEEDED',
    );

    const exactEntries: Row = {
      nodes: Array.from({ length: MAX_EDITABLE_ENTRIES }, (_, index) => ({
        workflowPath: ['root'], nodeId: `node-${index}`, position: point(index, 0),
      })),
      edges: [], workflows: [],
    };
    expect(apply(request(exactEntries, move(['root'], 'node-0'), {
      options: { maxOperations: 100_000_000 },
    })).status).toBe('applied');

    let indexedDescriptorReads = 0;
    const oversizedNodes = new Proxy(new Array(MAX_EDITABLE_ENTRIES + 1), {
      getOwnPropertyDescriptor: (target, key) => {
        if (typeof key === 'string' && /^\d+$/.test(key)) indexedDescriptorReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const oversizedPresentation: Row = { nodes: oversizedNodes, edges: [], workflows: [] };
    expectRejected(
      apply(request(oversizedPresentation, move())),
      { nodes: [], edges: [], workflows: [] },
      'PRESENTATION_ENTRY_LIMIT_EXCEEDED',
    );
    expect(indexedDescriptorReads).toBe(0);
  });

  it('accepts the independently pinned N operation budget and rejects N-1 without a partial edit (AC6)', () => {
    const EXPECTED_OPERATIONS = 73;
    const presentation = basePresentation();
    const operation = nodeStyle({
      fill: '#0f172a',
      label: { color: '#f8fafc', font: { family: 'system-ui', weight: 600 } },
    });

    const exact = apply(request(presentation, operation, {
      options: { maxOperations: EXPECTED_OPERATIONS },
    }));
    expect(exact.status).toBe('applied');
    expect(exact.operationCount).toEqual(expect.objectContaining({
      limit: EXPECTED_OPERATIONS, used: EXPECTED_OPERATIONS, exhausted: false, measurement: 'operation-count',
    }));
    expect(nodeOf(presentationOf(exact), ['root'], 'node-a').style).toEqual({
      fill: '#0f172a',
      label: { color: '#f8fafc', font: { family: 'system-ui', weight: 600 } },
    });

    const oneBelowInput = request(presentation, operation, {
      options: { maxOperations: EXPECTED_OPERATIONS - 1 },
    });
    const first = apply(oneBelowInput);
    const second = apply(oneBelowInput);
    expectRejected(first, presentation, 'PRESENTATION_BUDGET_EXCEEDED');
    expect(second).toEqual(first);
    expect(first.operationCount).toEqual(expect.objectContaining({
      limit: EXPECTED_OPERATIONS - 1,
      exhausted: true,
      measurement: 'operation-count',
    }));
    expect(nodeOf(presentationOf(first), ['root'], 'node-a').style).toEqual(
      nodeOf(presentation, ['root'], 'node-a').style,
    );
  });
});
