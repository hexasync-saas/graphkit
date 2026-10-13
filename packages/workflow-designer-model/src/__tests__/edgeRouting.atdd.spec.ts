import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import { createPipelineFixture } from '../../../../qa/designer-profile-pipeline/fixtures.js';
import {
  computeOwnedScopedEdgeRouting,
  computeScopedEdgeRouting,
  createScopedRoutingRoute,
  type EdgeRoutingResult,
  type ScopedEdgeRoutingRequest,
} from '../edgeRouting.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type Point = Readonly<{ x: number; y: number }>;
type ComputeEdgeRouting = (input: Row) => Row;

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];
const points = (value: unknown): readonly Point[] => value as readonly Point[];

const requireCompute = (): ComputeEdgeRouting => {
  const candidate = api.computeEdgeRouting;
  expect(candidate, 'public computeEdgeRouting contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public computeEdgeRouting');
  return candidate as unknown as ComputeEdgeRouting;
};

const bounds = (x: number, y: number, width = 100, height = 60): Row => ({ x, y, width, height });
const endpoint = (workflowPath: readonly string[], id: string): Row => ({ workflowPath, id });
const node = (
  id: string,
  rectangle: Row,
  workflowPath: readonly string[] = ['root'],
  localBounds: Row = rectangle,
): MutableRow => ({ id, workflowPath, bounds: rectangle, localBounds });
const route = (
  id: string,
  sourceId: string,
  targetId: string,
  workflowPath: readonly string[] = ['root'],
): MutableRow => ({
  id,
  workflowPath,
  source: endpoint(workflowPath, sourceId),
  target: endpoint(workflowPath, targetId),
});
const options = (overrides: Row = {}): Row => ({
  minimumPortSpacing: 12,
  obstacleClearance: 10,
  laneSpacing: 8,
  maxOperations: 10_000,
  ...overrides,
});
const request = (scene: Row, optionOverrides: Row = {}): Row => ({
  scene: {
    workflowPath: ['root'],
    workflows: [{ workflowPath: ['root'], bounds: bounds(0, 0, 800, 600), localBounds: bounds(0, 0, 800, 600) }],
    nodes: [],
    routes: [],
    ...scene,
  },
  options: options(optionOverrides),
});

const compute = (input: Row): Row => requireCompute()(input);
const routeById = (result: Row, id: string): Row => {
  const match = rows(result.routes).find((candidate) => candidate.id === id);
  expect(match, `routed edge ${id}`).toBeDefined();
  return match as Row;
};
const pointOf = (value: unknown): Point => value as Point;
const portPoint = (edge: Row, end: 'sourcePort' | 'targetPort'): Point => pointOf(row(edge[end]).point);
const finitePoint = (point: Point): boolean => Number.isFinite(point.x) && Number.isFinite(point.y);
const isOrthogonal = (path: readonly Point[]): boolean => path.slice(1).every((point, index) => (
  point.x === path[index]!.x || point.y === path[index]!.y
));
const segmentCrossesInterior = (start: Point, end: Point, obstacle: Row): boolean => {
  const left = obstacle.x as number;
  const right = left + (obstacle.width as number);
  const top = obstacle.y as number;
  const bottom = top + (obstacle.height as number);
  if (start.x === end.x) {
    return start.x > left && start.x < right
      && Math.max(start.y, end.y) > top && Math.min(start.y, end.y) < bottom;
  }
  return start.y > top && start.y < bottom
    && Math.max(start.x, end.x) > left && Math.min(start.x, end.x) < right;
};
const pathKey = (value: unknown): string => JSON.stringify(value);
const isOutward = (anchor: Point, stub: Point, side: unknown): boolean => (
  (side === 'top' && stub.x === anchor.x && stub.y < anchor.y)
  || (side === 'right' && stub.y === anchor.y && stub.x > anchor.x)
  || (side === 'bottom' && stub.x === anchor.x && stub.y > anchor.y)
  || (side === 'left' && stub.y === anchor.y && stub.x < anchor.x)
);
const sharesPositiveSegment = (leftPath: readonly Point[], rightPath: readonly Point[]): boolean => leftPath.slice(1).some((leftEnd, leftIndex) => (
  rightPath.slice(1).some((rightEnd, rightIndex) => {
    const leftStart = leftPath[leftIndex]!;
    const rightStart = rightPath[rightIndex]!;
    if (leftStart.y === leftEnd.y && rightStart.y === rightEnd.y && leftStart.y === rightStart.y) {
      return Math.min(Math.max(leftStart.x, leftEnd.x), Math.max(rightStart.x, rightEnd.x))
        > Math.max(Math.min(leftStart.x, leftEnd.x), Math.min(rightStart.x, rightEnd.x));
    }
    return leftStart.x === leftEnd.x && rightStart.x === rightEnd.x && leftStart.x === rightStart.x
      && Math.min(Math.max(leftStart.y, leftEnd.y), Math.max(rightStart.y, rightEnd.y))
        > Math.max(Math.min(leftStart.y, leftEnd.y), Math.min(rightStart.y, rightEnd.y));
  })
));

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as Record<string, unknown>)) assertDeepFrozen(child, seen);
};

const captureFailure = (input: Row): readonly Row[] => {
  let thrown: unknown;
  try {
    requireCompute()(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'invalid routing input must reject atomically').toBeInstanceOf(Error);
  expect(api.EdgeRoutingError).toBeTypeOf('function');
  expect(thrown).toBeInstanceOf(api.EdgeRoutingError as typeof Error);
  const diagnostics = rows(row(thrown).diagnostics);
  expect(diagnostics.length).toBeGreaterThan(0);
  return diagnostics;
};

describe('Story 3.2 — allocate ports and route edges', () => {
  it('allocates stable, separated perimeter ports independent of route declaration order (AC1)', () => {
    const nodes = [
      node('hub', bounds(40, 180, 120, 120)),
      node('alpha', bounds(360, 40)),
      node('beta', bounds(360, 180)),
      node('gamma', bounds(360, 320)),
    ];
    const routes = [
      route('route-gamma', 'hub', 'gamma'),
      route('route-alpha', 'hub', 'alpha'),
      route('route-beta', 'hub', 'beta'),
    ];
    const first = compute(request({ nodes, routes }));
    const second = compute(request({ nodes: [...nodes].reverse(), routes: [...routes].reverse() }));

    expect(second.routes).toEqual(first.routes);
    expect(second.diagnostics).toEqual(first.diagnostics);
    expect(second.status).toBe(first.status);
    const routed = rows(first.routes);
    expect(routed.map((edge) => edge.id)).toEqual(['route-alpha', 'route-beta', 'route-gamma']);
    const sourcePorts = routed.map((edge) => row(edge.sourcePort));
    expect(sourcePorts.every((port) => port.side === 'right')).toBe(true);
    expect(sourcePorts.map((port) => port.offset)).toEqual([...sourcePorts]
      .map((port) => port.offset as number)
      .sort((left, right) => left - right));
    const offsets = sourcePorts.map((port) => port.offset as number);
    expect(offsets.slice(1).every((offset, index) => offset - offsets[index]! >= 12)).toBe(true);
    expect(new Set(sourcePorts.map((port) => pathKey(port.point))).size).toBe(routes.length);
  });

  it('orders non-default fan-out and fan-in spacing by stable route identity on both endpoint roles', () => {
    const result = compute(request({
      nodes: [
        node('hub', bounds(300, 180, 120, 120)),
        node('out-a', bounds(600, 80)), node('out-b', bounds(600, 300)),
        node('in-a', bounds(20, 80)), node('in-b', bounds(20, 300)),
      ],
      routes: [
        route('out-b', 'hub', 'out-b'), route('in-b', 'in-b', 'hub'),
        route('out-a', 'hub', 'out-a'), route('in-a', 'in-a', 'hub'),
      ],
    }, { minimumPortSpacing: 17 }));
    const outgoing = ['out-a', 'out-b'].map(id => row(routeById(result, id).sourcePort).offset as number);
    const incoming = ['in-a', 'in-b'].map(id => row(routeById(result, id).targetPort).offset as number);
    expect(outgoing[1]! - outgoing[0]!).toBe(17);
    expect(incoming[1]! - incoming[0]!).toBe(17);
    expect(['out-a', 'out-b'].map(id => row(routeById(result, id).sourcePort).side)).toEqual(['right', 'right']);
    expect(['in-a', 'in-b'].map(id => row(routeById(result, id).targetPort).side)).toEqual(['left', 'left']);
  });

  it('returns finite orthogonal paths anchored at ports and outside unrelated node interiors (AC2)', () => {
    const blocker = bounds(180, 100, 120, 160);
    const result = compute(request({
      nodes: [
        node('source', bounds(20, 140, 100, 80)),
        node('blocker', blocker),
        node('target', bounds(360, 140, 100, 80)),
      ],
      routes: [route('source-target', 'source', 'target')],
    }));
    const edge = routeById(result, 'source-target');
    const path = points(edge.points);

    expect(path.length).toBeGreaterThanOrEqual(2);
    expect(path.every(finitePoint)).toBe(true);
    expect(isOrthogonal(path)).toBe(true);
    expect(path[0]).toEqual(portPoint(edge, 'sourcePort'));
    expect(path.at(-1)).toEqual(portPoint(edge, 'targetPort'));
    expect(isOutward(path[0]!, path[1]!, row(edge.sourcePort).side)).toBe(true);
    expect(isOutward(path.at(-1)!, path.at(-2)!, row(edge.targetPort).side)).toBe(true);
    expect(path.slice(1).every((point, index) => !segmentCrossesInterior(path[index]!, point, blocker))).toBe(true);
  });

  it('keeps parallel, reverse, and self routes in distinct deterministic lanes and anchors (AC3)', () => {
    const input = request({
      nodes: [node('left', bounds(40, 120, 120, 100)), node('right', bounds(380, 120, 120, 100))],
      routes: [
        route('forward-a', 'left', 'right'),
        route('forward-b', 'left', 'right'),
        route('reverse', 'right', 'left'),
        route('self-a', 'left', 'left'),
        route('self-b', 'left', 'left'),
      ],
    });
    const first = compute(input);
    const second = compute(input);
    const routed = rows(first.routes);

    expect(second).toEqual(first);
    expect(Object.fromEntries(routed.map(edge => [edge.id as string, edge.laneIndex]))).toEqual({
      'forward-a': 0,
      'forward-b': 1,
      reverse: 2,
      'self-a': 0,
      'self-b': 1,
    });
    expect(new Set(routed.map((edge) => pathKey(edge.points))).size).toBe(routed.length);
    for (const edge of routed) {
      const path = points(edge.points);
      expect(isOutward(path[0]!, path[1]!, row(edge.sourcePort).side)).toBe(true);
      expect(isOutward(path.at(-1)!, path.at(-2)!, row(edge.targetPort).side)).toBe(true);
      if (row(edge.source).id === row(edge.target).id) continue;
      const expectedStub = 8 * ((edge.laneIndex as number) + 1);
      expect(Math.abs(path[1]!.x - path[0]!.x) + Math.abs(path[1]!.y - path[0]!.y)).toBeGreaterThanOrEqual(expectedStub);
      expect(Math.abs(path.at(-2)!.x - path.at(-1)!.x) + Math.abs(path.at(-2)!.y - path.at(-1)!.y)).toBeGreaterThanOrEqual(expectedStub);
    }
    for (const ids of [['forward-a', 'forward-b', 'reverse'], ['self-a', 'self-b']]) {
      for (let leftIndex = 0; leftIndex < ids.length; leftIndex += 1) for (let rightIndex = leftIndex + 1; rightIndex < ids.length; rightIndex += 1) {
        expect(sharesPositiveSegment(points(routeById(first, ids[leftIndex]!).points), points(routeById(first, ids[rightIndex]!).points))).toBe(false);
      }
    }
    const endpointAnchors = routed.flatMap((edge) => [portPoint(edge, 'sourcePort'), portPoint(edge, 'targetPort')]);
    expect(new Set(endpointAnchors.map(pathKey)).size).toBe(endpointAnchors.length);
    for (const id of ['self-a', 'self-b']) {
      const edge = routeById(first, id);
      expect(portPoint(edge, 'sourcePort')).not.toEqual(portPoint(edge, 'targetPort'));
      expect(points(edge.points).length).toBeGreaterThanOrEqual(4);
      expect(points(edge.points).slice(1).every((point, index) => (
        !segmentCrossesInterior(points(edge.points)[index]!, point, bounds(40, 120, 120, 100))
      ))).toBe(true);
    }
  });

  it('routes nested scopes locally and composes absolute points without flattening or geometry mutation (AC4)', () => {
    const childBounds = bounds(200, 100, 420, 300);
    const input = request({
      workflows: [
        { workflowPath: ['root'], bounds: bounds(0, 0, 900, 700), localBounds: bounds(0, 0, 900, 700) },
        { workflowPath: ['root', 'child'], parentWorkflowPath: ['root'], bounds: childBounds, localBounds: childBounds },
      ],
      nodes: [
        node('inside-a', bounds(240, 180), ['root', 'child'], bounds(40, 80)),
        node('inside-b', bounds(480, 180), ['root', 'child'], bounds(280, 80)),
      ],
      routes: [route('child-route', 'inside-a', 'inside-b', ['root', 'child'])],
    });
    const before = structuredClone(input);
    const first = compute(input);
    const second = compute(structuredClone(input));
    const edge = routeById(first, 'child-route');
    const absolute = points(edge.points);
    const local = points(edge.localPoints);

    expect(second).toEqual(first);
    expect(edge.workflowPath).toEqual(['root', 'child']);
    expect(local.map((point) => ({ x: point.x + 200, y: point.y + 100 }))).toEqual(absolute);
    for (const portName of ['sourcePort', 'targetPort'] as const) {
      const port = row(edge[portName]);
      const localPoint = pointOf(port.localPoint);
      expect(pointOf(port.point)).toEqual({ x: localPoint.x + 200, y: localPoint.y + 100 });
    }
    expect(input).toEqual(before);
    expect(row(input.scene).workflows).toEqual(row(before.scene).workflows);
  });

  it('rejects malformed topology, geometry, and options atomically without executing caller code (AC5)', () => {
    let accessorReads = 0;
    let callbackCalls = 0;
    const accessorNode: MutableRow = { workflowPath: ['root'], bounds: bounds(0, 0), localBounds: bounds(0, 0) };
    Object.defineProperty(accessorNode, 'id', {
      enumerable: true,
      get: () => {
        accessorReads += 1;
        throw new Error('routing must not execute accessors');
      },
    });
    const inheritedNode = Object.create({ id: 'inherited' }) as MutableRow;
    inheritedNode.workflowPath = ['root'];
    inheritedNode.bounds = bounds(0, 0);
    inheritedNode.localBounds = bounds(0, 0);
    const executable = () => {
      callbackCalls += 1;
      throw new Error('routing must not execute callbacks');
    };
    const malformed = request({
      nodes: [
        node('duplicate', bounds(0, 0)),
        node('duplicate', bounds(160, 0)),
        node('invalid', bounds(Number.NaN, 0, -1, 20)),
        accessorNode,
        inheritedNode,
        { ...node('executable', bounds(320, 0), ['root'], bounds(320, 0)), extension: executable },
      ],
      routes: [
        route('missing-target', 'duplicate', 'missing'),
        {
          ...route('wrong-scope', 'duplicate', 'duplicate'),
          target: endpoint(['root', 'child'], 'duplicate'),
        },
      ],
    }, { minimumPortSpacing: -1, maxOperations: Number.POSITIVE_INFINITY });

    const first = captureFailure(malformed);
    const second = captureFailure(malformed);
    expect(second).toEqual(first);
    expect(first.map((item) => item.code)).toEqual(expect.arrayContaining([
      'DUPLICATE_ROUTING_NODE_ID',
      'INVALID_ROUTING_GEOMETRY',
      'ACCESSOR_ROUTING_VALUE',
      'NON_PLAIN_ROUTING_VALUE',
      'EXECUTABLE_ROUTING_VALUE',
      'UNKNOWN_ROUTING_ENDPOINT',
      'MISMATCHED_ROUTING_WORKFLOW_PATH',
      'INVALID_EDGE_ROUTING_OPTIONS',
    ]));
    expect(first.every((item) => item.severity === 'error')).toBe(true);
    expect(first.every((item) => typeof item.path === 'string' && item.path !== '')).toBe(true);
    expect(accessorReads).toBe(0);
    expect(callbackCalls).toBe(0);
    expect(Object.isFrozen(malformed)).toBe(false);
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every(Object.isFrozen)).toBe(true);
  });

  it('returns synchronous deeply immutable clone-safe renderer-neutral geometry (AC5, AC6)', () => {
    const sourceNode = node('source', bounds(20, 20));
    const sourceRoute = route('source-target', 'source', 'target');
    const input = request({ nodes: [sourceNode, node('target', bounds(260, 20))], routes: [sourceRoute] });
    const before = structuredClone(input);
    const result = compute(input);

    expect(result).not.toBeInstanceOf(Promise);
    expect(input).toEqual(before);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(sourceNode)).toBe(false);
    expect(Object.isFrozen(sourceRoute)).toBe(false);
    assertDeepFrozen(result);
    expect(structuredClone(result)).toEqual(result);
    expect(result).not.toHaveProperty('steps');
    expect(result).not.toHaveProperty('payload');
    expect(result).not.toHaveProperty('renderer');
    expect(result).not.toHaveProperty('dom');
    expect(result).not.toHaveProperty('persistence');
  });

  it('returns deterministic bounded fallback geometry and an explicit diagnostic (AC2, AC5)', () => {
    const input = request({
      nodes: [
        node('source', bounds(20, 140, 100, 80)),
        node('blocker', bounds(180, 100, 120, 160)),
        node('target', bounds(360, 140, 100, 80)),
      ],
      routes: [route('source-target', 'source', 'target')],
    }, { maxOperations: 0 });
    const first = compute(input);
    const second = compute(input);
    const edge = routeById(first, 'source-target');
    const path = points(edge.points);
    const blocker = bounds(170, 90, 140, 180);

    expect(second).toEqual(first);
    expect(first.status).toBe('fallback');
    expect(path.length).toBeGreaterThanOrEqual(2);
    expect(path.every(finitePoint)).toBe(true);
    expect(isOrthogonal(path)).toBe(true);
    expect(path[0]).toEqual(portPoint(edge, 'sourcePort'));
    expect(path.at(-1)).toEqual(portPoint(edge, 'targetPort'));
    expect(path.slice(1).every((point, index) => !segmentCrossesInterior(path[index]!, point, blocker))).toBe(true);
    expect(rows(first.diagnostics)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'EDGE_ROUTING_BUDGET_EXHAUSTED', severity: 'warning' }),
    ]));
    expect(row(first.operationCount)).toMatchObject({
      limit: 0,
      exhausted: true,
      measurement: 'operation-count',
    });
  });

  it('rejects impossible side capacity with a stable atomic diagnostic', () => {
    const exactFit = compute(request({
      nodes: [node('hub', bounds(20, 20, 100, 24)), node('a', bounds(300, 10)), node('b', bounds(300, 120)), node('c', bounds(300, 240))],
      routes: [route('a', 'hub', 'a'), route('b', 'hub', 'b'), route('c', 'hub', 'c')],
    }));
    expect(rows(exactFit.routes).map(edge => row(edge.sourcePort).offset)).toEqual([0, 12, 24]);
    const redistributed = compute(request({
      nodes: [node('hub', bounds(20, 20, 100, 20)), node('a', bounds(300, 10)), node('b', bounds(300, 120)), node('c', bounds(300, 240))],
      routes: [route('a', 'hub', 'a'), route('b', 'hub', 'b'), route('c', 'hub', 'c')],
    }));
    expect(new Set(rows(redistributed.routes).map(edge => row(edge.sourcePort).side)).size).toBeGreaterThan(1);
    const sourcePorts = rows(redistributed.routes).map(edge => row(edge.sourcePort));
    const perimeterPosition = (port: Row): number => {
      const offset = port.offset as number;
      if (port.side === 'top') return offset;
      if (port.side === 'right') return 100 + offset;
      if (port.side === 'bottom') return 120 + (100 - offset);
      return 220 + (20 - offset);
    };
    const perimeterPositions = sourcePorts.map(perimeterPosition).sort((left, right) => left - right);
    const circularGaps = perimeterPositions.map((position, index) => (
      index + 1 < perimeterPositions.length ? perimeterPositions[index + 1]! - position : 240 - position + perimeterPositions[0]!
    ));
    expect(circularGaps.every(gap => gap >= 12)).toBe(true);
    const redistributedRoutes = rows(redistributed.routes);
    for (let leftIndex = 0; leftIndex < redistributedRoutes.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < redistributedRoutes.length; rightIndex += 1) {
        expect(sharesPositiveSegment(
          points(redistributedRoutes[leftIndex]!.points), points(redistributedRoutes[rightIndex]!.points),
        )).toBe(false);
      }
    }
    const targets = Array.from({ length: 5 }, (_, index) => node(`target-${index}`, bounds(200 + index * 110, 120)));
    const input = request({
      nodes: [node('hub', bounds(20, 20, 10, 10)), ...targets],
      routes: targets.map((_, index) => route(`route-${index}`, 'hub', `target-${index}`)),
    });
    expect(captureFailure(input)).toEqual([
      expect.objectContaining({ code: 'INSUFFICIENT_ROUTING_PORT_CAPACITY', severity: 'error' }),
    ]);
  });

  it('uses a diagnosed collision-free exterior corridor when the frame has no preferred corridor', () => {
    const barrier = bounds(340, 0, 120, 600);
    const result = compute(request({
      nodes: [node('source', bounds(40, 260)), node('barrier', barrier), node('target', bounds(650, 260))],
      routes: [route('blocked', 'source', 'target')],
    }));
    const path = points(routeById(result, 'blocked').points);
    const expanded = bounds(330, -10, 140, 620);
    expect(result.status).toBe('fallback');
    expect(rows(result.diagnostics)).toContainEqual(expect.objectContaining({ code: 'EDGE_ROUTING_NO_PREFERRED_CORRIDOR' }));
    expect(path.slice(1).every((point, index) => !segmentCrossesInterior(path[index]!, point, expanded))).toBe(true);
  });

  it('separates return lanes inside unequal fractional exit gaps after a restored full T1 drag', () => {
    const fixture = createPipelineFixture('T1');
    const workflowPaths = [...new Map(fixture.nodes.map(item => [JSON.stringify(item.path), item.path])).values()];
    const routes = fixture.routes.map(item => ({
      id: item.id, workflowPath: item.path,
      source: { workflowPath: item.path, id: item.source.id! },
      target: { workflowPath: item.path, id: item.target },
    }));
    const layout = publicApi.computeInitialLayout({
      scene: {
        workflowPath: ['pipeline-T1'],
        workflows: workflowPaths.map(workflowPath => ({
          workflowPath, entryStepIdentity: 'node-0',
          ...(workflowPath.length > 1 ? { parentWorkflowPath: workflowPath.slice(0, -1) } : {}),
        })),
        groups: [],
        nodes: fixture.nodes.map(item => ({ id: item.id, workflowPath: item.path, size: { width: 180, height: 88 } })),
        routes,
      },
      presentation: {
        nodes: [
          { workflowPath: ['pipeline-T1'], nodeId: 'node-0', position: { x: 53.81818181818183, y: 50.18181818181819 } },
          { workflowPath: ['pipeline-T1'], nodeId: 'node-1', position: { x: 32, y: 176 } },
        ],
        edges: [], workflows: [],
      },
      options: { direction: 'right', horizontalGap: 96, verticalGap: 56, workflowPadding: 32, groupPadding: 20, maxOperations: 250_000 },
    });
    const input = {
      scene: {
        workflowPath: ['pipeline-T1'],
        workflows: layout.workflows.map(item => ({
          ...item,
          ...(item.workflowPath.length > 1 ? { parentWorkflowPath: item.workflowPath.slice(0, -1) } : {}),
        })),
        nodes: layout.nodes, routes,
      },
      options: { minimumPortSpacing: 20, obstacleClearance: 18, laneSpacing: 14, maxOperations: 500_000, allowOverlaps: true },
    };
    const result = publicApi.computeEdgeRouting(input);
    expect(result.routes.map(item => item.id).sort()).toEqual(fixture.routes.map(item => item.id).sort());
    const returnRoute = result.routes.find(item => item.source.id === 'node-14' && item.target.id === 'node-0'
      && item.workflowPath.length === 1)!;
    const path = returnRoute.points;
    expect(path[0]).toEqual(returnRoute.sourcePort.point);
    expect(path.at(-1)).toEqual(returnRoute.targetPort.point);
    expect(isOrthogonal(path)).toBe(true);
    expect(isOutward(path[0]!, path[1]!, returnRoute.sourcePort.side)).toBe(true);
    const targetDistance = path.at(-2)!.y - path.at(-1)!.y;
    expect(targetDistance).toBeGreaterThanOrEqual(14);
    const restored = layout.nodes.find(item => item.id === 'node-1' && item.workflowPath.length === 1)!.bounds;
    const blocker = bounds(restored.x - 18, restored.y - 18, restored.width + 36, restored.height + 36);
    expect(path.at(-2)!.y).toBeLessThan(blocker.y as number);
    expect(path.slice(1).every((point, index) => !segmentCrossesInterior(path[index]!, point, blocker))).toBe(true);
    for (const other of result.routes.filter(item => item.id !== returnRoute.id && item.workflowPath.length === 1)) {
      expect(sharesPositiveSegment(path, other.points)).toBe(false);
    }
    expect(publicApi.computeEdgeRouting(input)).toEqual(result);
  });



  it('rejects inconsistent hierarchy composition and containment', () => {
    const bad = request({
      workflows: [
        { workflowPath: ['root'], parentWorkflowPath: ['other'], bounds: bounds(0, 0, 800, 600), localBounds: bounds(0, 0, 800, 600) },
        { workflowPath: ['root', 'child'], parentWorkflowPath: ['root'], bounds: bounds(210, 100, 300, 200), localBounds: bounds(200, 100, 300, 200) },
      ],
      nodes: [node('outside', bounds(700, 550, 120, 80), ['root'], bounds(700, 550, 120, 80))],
    });
    expect(captureFailure(bad).map(item => item.code)).toEqual(expect.arrayContaining([
      'INVALID_ROUTING_WORKFLOW_PARENT',
      'MISMATCHED_ROUTING_GEOMETRY',
      'ROUTING_NODE_OUTSIDE_WORKFLOW',
    ]));
    const disconnected = request({
      workflows: [
        { workflowPath: ['root'], bounds: bounds(0, 0, 800, 600), localBounds: bounds(0, 0, 800, 600) },
        { workflowPath: ['other'], parentWorkflowPath: ['other'], bounds: bounds(0, 0, 100, 100), localBounds: bounds(0, 0, 100, 100) },
      ],
    });
    expect(captureFailure(disconnected).map(item => item.code)).toEqual(expect.arrayContaining([
      'DISCONNECTED_ROUTING_WORKFLOW',
      'INVALID_ROUTING_WORKFLOW_PARENT',
    ]));
    const childOutsideParent = request({
      workflows: [
        { workflowPath: ['root'], bounds: bounds(0, 0, 300, 300), localBounds: bounds(0, 0, 300, 300) },
        { workflowPath: ['root', 'child'], parentWorkflowPath: ['root'], bounds: bounds(250, 20, 100, 100), localBounds: bounds(250, 20, 100, 100) },
      ],
    });
    expect(captureFailure(childOutsideParent).map(item => item.code)).toContain('ROUTING_WORKFLOW_OUTSIDE_PARENT');
  });

  it('applies clearance envelopes and finds deterministic alternating multi-bend corridors', () => {
    const obstacles = [bounds(180, 0, 80, 390), bounds(360, 210, 80, 390), bounds(540, 0, 80, 390)];
    const result = compute(request({
      nodes: [node('source', bounds(20, 260)), ...obstacles.map((rectangle, index) => node(`block-${index}`, rectangle)), node('target', bounds(680, 260))],
      routes: [route('maze', 'source', 'target')],
    }, { obstacleClearance: 8, maxOperations: 100_000 }));
    const path = points(routeById(result, 'maze').points);
    expect(result.status).toBe('routed');
    expect(path.length).toBeGreaterThanOrEqual(6);
    for (const obstacle of obstacles) {
      const envelope = bounds((obstacle.x as number) - 8, (obstacle.y as number) - 8, (obstacle.width as number) + 16, (obstacle.height as number) + 16);
      expect(path.slice(1).every((point, index) => !segmentCrossesInterior(path[index]!, point, envelope))).toBe(true);
    }
  });

  it('keeps a route lane and path stable when an unrelated endpoint bundle is added', () => {
    const baseNodes = [node('a', bounds(20, 40)), node('b', bounds(300, 40))];
    const first = routeById(compute(request({ nodes: baseNodes, routes: [route('kept', 'a', 'b')] })), 'kept');
    const second = routeById(compute(request({
      nodes: [...baseNodes, node('x', bounds(20, 420)), node('y', bounds(300, 420))],
      routes: [route('unrelated', 'x', 'y'), route('kept', 'a', 'b')],
    })), 'kept');
    expect(second.laneIndex).toBe(first.laneIndex);
    expect(second.points).toEqual(first.points);
  });

  it('reserves anchors across touching nodes and never collapses a successful edge to one point', () => {
    const result = compute(request({
      nodes: [node('left', bounds(100, 200, 100, 60)), node('right', bounds(200, 200, 100, 60))],
      routes: [route('touching', 'left', 'right')],
    }));
    const edge = routeById(result, 'touching');
    expect(portPoint(edge, 'sourcePort')).not.toEqual(portPoint(edge, 'targetPort'));
    expect(points(edge.points).length).toBeGreaterThanOrEqual(2);
    expect(new Set(points(edge.points).map(pathKey)).size).toBeGreaterThan(1);
  });

  it('validates self-route stubs against an adjacent clearance-expanded blocker', () => {
    const expandedBlocker = bounds(200, 110, 100, 100);
    const result = compute(request({
      nodes: [node('self', bounds(100, 100, 100, 100)), node('adjacent', bounds(210, 120, 80, 80))],
      routes: [route('self-safe', 'self', 'self')],
    }));
    const edge = routeById(result, 'self-safe');
    const path = points(edge.points);
    expect(path[0]).toEqual(portPoint(edge, 'sourcePort'));
    expect(path.at(-1)).toEqual(portPoint(edge, 'targetPort'));
    expect(path.slice(1).every((point, index) => !segmentCrossesInterior(path[index]!, point, expandedBlocker))).toBe(true);
  });

  it('rejects fallback above its fixed obstacle ceiling without rerunning visibility search', () => {
    const blockers = Array.from({ length: 65 }, (_, index) => node(
      `block-${String(index).padStart(2, '0')}`,
      bounds(20 + (index % 13) * 55, 300 + Math.floor(index / 13) * 25, 10, 10),
    ));
    const diagnostics = captureFailure(request({
      nodes: [node('source', bounds(20, 40)), node('target', bounds(650, 40)), ...blockers],
      routes: [route('bounded', 'source', 'target')],
    }, { maxOperations: 0 }));
    expect(diagnostics.map(item => item.code)).toEqual(['EDGE_ROUTING_FALLBACK_LIMIT_EXCEEDED']);
  });

  it('rejects structural depth and collection limits before routing work', () => {
    let nested: MutableRow = {};
    const root = nested;
    for (let index = 0; index < 66; index += 1) {
      const child: MutableRow = {};
      nested.child = child;
      nested = child;
    }
    expect(captureFailure({ ...request({}), extension: root }).map(item => item.code)).toContain('ROUTING_VALUE_DEPTH_EXCEEDED');
    expect(captureFailure(request({ nodes: new Array(20_001).fill(null) })).map(item => item.code))
      .toContain('ROUTING_COLLECTION_LIMIT_EXCEEDED');
  });

  it('enforces property-name, text, and aggregate snapshot ceilings', () => {
    const tooManyProperties = Object.fromEntries(Array.from({ length: 129 }, (_, index) => [`p${index}`, index]));
    expect(captureFailure(tooManyProperties).map(item => item.code)).toContain('ROUTING_PROPERTY_LIMIT_EXCEEDED');
    expect(captureFailure({ ...request({}), ['x'.repeat(4_097)]: true }).map(item => item.code))
      .toContain('ROUTING_TEXT_LIMIT_EXCEEDED');
    const aggregate = Array.from({ length: 11 }, () => new Array(20_000).fill(0));
    expect(captureFailure({ ...request({}), aggregate }).map(item => item.code)).toContain('ROUTING_VALUE_LIMIT_EXCEEDED');
  });

  it('rejects duplicate workflow and route identities atomically', () => {
    const duplicateWorkflow = request({
      workflows: [
        { workflowPath: ['root'], bounds: bounds(0, 0, 800, 600), localBounds: bounds(0, 0, 800, 600) },
        { workflowPath: ['root'], bounds: bounds(0, 0, 800, 600), localBounds: bounds(0, 0, 800, 600) },
      ],
    });
    expect(captureFailure(duplicateWorkflow).map(item => item.code)).toContain('DUPLICATE_ROUTING_WORKFLOW_ID');
    const duplicateRoute = request({
      nodes: [node('a', bounds(20, 20)), node('b', bounds(300, 20))],
      routes: [route('same', 'a', 'b'), route('same', 'b', 'a')],
    });
    expect(captureFailure(duplicateRoute).map(item => item.code)).toContain('DUPLICATE_ROUTING_ROUTE_ID');
  });

  it('rejects overlapping same-scope nodes and unsafe derived clearance coordinates', () => {
    expect(captureFailure(request({
      nodes: [node('a', bounds(20, 20, 100, 100)), node('b', bounds(80, 80, 100, 100))],
    })).map(item => item.code)).toContain('OVERLAPPING_ROUTING_NODES');
    const edge = Number.MAX_SAFE_INTEGER;
    expect(captureFailure(request({
      workflows: [{ workflowPath: ['root'], bounds: bounds(0, 0, edge, 600), localBounds: bounds(0, 0, edge, 600) }],
      nodes: [node('a', bounds(edge - 100, 20, 50, 60)), node('b', bounds(20, 20, 50, 60))],
      routes: [route('unsafe', 'a', 'b')],
    }, { obstacleClearance: 100 })).map(item => item.code)).toContain('INVALID_ROUTING_GEOMETRY');
  });

  it('accounts fallback ceilings per workflow scope and rejects oversized fallback scopes', () => {
    const childNodes = Array.from({ length: 65 }, (_, index) => node(
      `child-${index}`,
      bounds(20 + (index % 13) * 55, 320 + Math.floor(index / 13) * 30, 10, 10),
      ['root', 'child'],
      bounds(20 + (index % 13) * 55, 20 + Math.floor(index / 13) * 30, 10, 10),
    ));
    const scoped = compute(request({
      workflows: [
        { workflowPath: ['root'], bounds: bounds(0, 0, 800, 600), localBounds: bounds(0, 0, 800, 600) },
        { workflowPath: ['root', 'child'], parentWorkflowPath: ['root'], bounds: bounds(0, 300, 800, 300), localBounds: bounds(0, 300, 800, 300) },
      ],
      nodes: [node('source', bounds(20, 100)), node('barrier', bounds(300, 0, 100, 300)), node('target', bounds(650, 100)), ...childNodes],
      routes: [route('root-fallback', 'source', 'target')],
    }, { maxOperations: 0 }));
    expect(scoped.status).toBe('fallback');

    const blockers = Array.from({ length: 130 }, (_, index) => node(`grid-${index}`, bounds(100 + index * 30, 100 + index * 30, 10, 10)));
    const diagnostics = captureFailure(request({
      workflows: [{ workflowPath: ['root'], bounds: bounds(0, 0, 10_000, 10_000), localBounds: bounds(0, 0, 10_000, 10_000) }],
      nodes: [node('source', bounds(20, 20)), node('target', bounds(8_000, 8_000)), ...blockers],
      routes: [route('grid-cap', 'source', 'target')],
    }, { maxOperations: 0 }));
    expect(diagnostics.map(item => item.code)).toEqual(['EDGE_ROUTING_FALLBACK_LIMIT_EXCEEDED']);
  });

  it('caps parse diagnostics before caller-sized semantic validation continues', () => {
    const diagnostics = captureFailure(request({ nodes: new Array(1_000).fill(null) }));
    expect(diagnostics).toHaveLength(256);
    expect(diagnostics.every(item => item.code === 'INVALID_ROUTING_NODE')).toBe(true);
  });


  it('validates a large same-x non-overlapping node set with bounded sweep work', () => {
    const many = Array.from({ length: 2_000 }, (_, index) => node(`n-${index}`, bounds(10, index * 3, 2, 2)));
    const result = compute(request({
      workflows: [{ workflowPath: ['root'], bounds: bounds(0, 0, 100, 7_000), localBounds: bounds(0, 0, 100, 7_000) }],
      nodes: many,
    }, { maxOperations: 1_000_000 }));
    expect(result.routes).toEqual([]);
  });

  it('allocates more than 512 dense valid endpoints without a retry ceiling', () => {
    const parallel = Array.from({ length: 270 }, (_, index) => route(`dense-${String(index).padStart(3, '0')}`, 'left', 'right'));
    const result = compute(request({
      workflows: [{ workflowPath: ['root'], bounds: bounds(0, 0, 8_000, 1_000), localBounds: bounds(0, 0, 8_000, 1_000) }],
      nodes: [node('left', bounds(100, 200, 100, 540)), node('right', bounds(7_000, 200, 100, 540))],
      routes: parallel,
    }, { minimumPortSpacing: 2, laneSpacing: 1, maxOperations: 50_000_000 }));
    expect(rows(result.routes)).toHaveLength(270);
    expect(new Set(rows(result.routes).flatMap(edge => [pathKey(row(edge.sourcePort).point), pathKey(row(edge.targetPort).point)]))).toHaveLength(540);
  });
});

describe('compiler scope reuse preserves ordinary routing outcomes', () => {
  const scopedRequest = (
    identity: string,
    blockerY = 450,
    optionOverrides: Partial<ScopedEdgeRoutingRequest['options']> = {},
  ): ScopedEdgeRoutingRequest => {
    const paths = [[identity], [identity, 'later']];
    const nodes = paths.flatMap(workflowPath => ['source', 'target', 'obstacle', 'frame-anchor'].map(id => ({
      id, workflowPath, size: { width: 120, height: 80 },
    })));
    const routes = paths.map(workflowPath => ({
      id: 'link', workflowPath,
      source: { workflowPath, id: 'source' }, target: { workflowPath, id: 'target' },
    }));
    const layout = publicApi.computeInitialLayout({
      scene: {
        workflowPath: paths[0]!,
        workflows: paths.map(workflowPath => ({
          workflowPath, entryStepIdentity: 'source',
          ...(workflowPath.length === 1 ? {} : { parentWorkflowPath: paths[0]! }),
        })),
        groups: [], nodes, routes,
      },
      presentation: {
        nodes: nodes.map(item => ({
          workflowPath: item.workflowPath, nodeId: item.id,
          position: {
            x: item.id === 'target' ? 700 : item.id === 'obstacle' ? 350 : 40,
            y: item.id === 'obstacle' ? item.workflowPath.length > 1 ? blockerY : 450 : item.id === 'frame-anchor' ? 550 : 200,
          },
        })),
        edges: [], workflows: [],
      },
      options: {
        direction: 'right', horizontalGap: 96, verticalGap: 56,
        workflowPadding: 32, groupPadding: 20, maxOperations: 250_000,
      },
    });
    return {
      scene: {
        workflowPath: paths[0]!,
        workflows: layout.workflows.map(workflow => ({
          workflowPath: workflow.workflowPath, bounds: workflow.bounds, localBounds: workflow.localBounds,
          ...(workflow.workflowPath.length === 1 ? {} : { parentWorkflowPath: paths[0]! }),
          nodes: layout.nodes.filter(item => pathKey(item.workflowPath) === pathKey(workflow.workflowPath)),
          routes: [createScopedRoutingRoute('link', 'source', 'target')],
        })),
      },
      options: {
        minimumPortSpacing: 12, obstacleClearance: 10, laneSpacing: 8,
        maxOperations: 500_000, allowOverlaps: true, ...optionOverrides,
      },
    };
  };

  const outcome = (operation: () => unknown): unknown => {
    try { return { result: operation() }; }
    catch (cause) {
      const error = cause as Error & { diagnostics?: unknown; operationCount?: unknown };
      return { error: { name: error.name, message: error.message, diagnostics: error.diagnostics, operationCount: error.operationCount } };
    }
  };
  const expectOwnedParity = (input: ScopedEdgeRoutingRequest): EdgeRoutingResult => {
    // Cold owned admission is the authority for the compiler's operation budget.
    // Raw scoped snapshot admission has its own descriptor/path work; it is not
    // an interchangeable operation-count oracle for the producer-owned boundary.
    const expected = computeOwnedScopedEdgeRouting(input);
    expect(computeOwnedScopedEdgeRouting(input)).toStrictEqual(expected);
    expect(computeOwnedScopedEdgeRouting(input)).toStrictEqual(expected);
    if (!expected.operationCount.exhausted) {
      const ordinary = computeScopedEdgeRouting({ ...input, options: { ...input.options, maxOperations: 500_000 } });
      const { operationCount: ownedAdmission, ...ownedScene } = expected;
      const { operationCount: rawAdmission, ...ordinaryScene } = ordinary;
      expect(ownedAdmission.exhausted).toBe(false);
      expect(rawAdmission.exhausted).toBe(false);
      expect(ownedScene).toStrictEqual(ordinaryScene);
    }
    return expected;
  };

  it('retains complete results and operation-count refusal at warm exact and next-lower budgets', () => {
    const input = scopedRequest('preferred-budget');
    const normal = computeOwnedScopedEdgeRouting(input);
    expect(normal.status).toBe('routed');
    for (const budget of [normal.operationCount.used, normal.operationCount.used - 1, 0]) {
      const bounded = { ...input, options: { ...input.options, maxOperations: budget } };
      const result = expectOwnedParity(bounded);
      if (budget === normal.operationCount.used) {
        expect(result.status).toBe('routed');
        expect(result.operationCount).toMatchObject({ limit: budget, used: budget, exhausted: false });
      } else {
        expect(result.operationCount.exhausted).toBe(true);
        expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'EDGE_ROUTING_BUDGET_EXHAUSTED' }));
      }
    }
  });

  it('replays unchanged later scopes without changing whole-scene exhaustion after earlier obstacle work changes', () => {
    const base = scopedRequest('preferred-later-budget');
    const normal = computeOwnedScopedEdgeRouting(base);
    const input = { ...base, options: { ...base.options, maxOperations: normal.operationCount.used } };
    expectOwnedParity(input);
    const moved = scopedRequest('preferred-later-budget', 200, { maxOperations: normal.operationCount.used });
    const expected = computeOwnedScopedEdgeRouting(moved);
    expect(expected.operationCount.exhausted).toBe(true);
    expect(expected.diagnostics).toContainEqual(expect.objectContaining({ code: 'EDGE_ROUTING_BUDGET_EXHAUSTED' }));
    expectOwnedParity(moved);
  });

  it('observes non-endpoint obstacles, frame/position changes, options and signed zero instead of stale preferred geometry', () => {
    const base = scopedRequest('preferred-dependencies');
    const original = computeScopedEdgeRouting(base);
    expectOwnedParity(base);
    const moved = scopedRequest('preferred-dependencies', 200);
    const changed = computeScopedEdgeRouting(moved);
    expect(changed.routes).not.toStrictEqual(original.routes);
    expectOwnedParity(moved);
    for (const options of [
      { obstacleClearance: 0 }, { obstacleClearance: -0 },
      { laneSpacing: 14 }, { minimumPortSpacing: 20 },
    ]) expectOwnedParity(scopedRequest('preferred-dependencies', 200, options));
    const reordered = { ...base, scene: { ...base.scene, workflows: [...base.scene.workflows].reverse() } };
    expectOwnedParity(reordered);
  });

  it('keeps public borrowed admission live after an owned cache entry, including mutation and accessors', () => {
    const owned = scopedRequest('preferred-borrowed');
    expectOwnedParity(owned);
    const borrowed = {
      scene: {
        workflowPath: [...owned.scene.workflowPath],
        workflows: owned.scene.workflows.map(workflow => ({
          workflowPath: [...workflow.workflowPath],
          ...(workflow.parentWorkflowPath === undefined ? {} : { parentWorkflowPath: [...workflow.parentWorkflowPath] }),
          bounds: { ...workflow.bounds }, localBounds: { ...workflow.localBounds },
          nodes: workflow.nodes.map(item => ({
            id: item.id, bounds: { ...item.bounds }, localBounds: { ...item.localBounds },
          })),
          routes: workflow.routes.map(item => ({ id: item.id, source: item.source, target: item.target })),
        })),
      },
      options: { ...owned.options },
    };
    const before = computeScopedEdgeRouting(borrowed);
    const owner = borrowed.scene.workflows.find(workflow => workflow.workflowPath.length === 1)!;
    const target = owner.nodes.find(item => item.id === 'target')!;
    target.bounds.x += 80;
    target.localBounds.x += 80;
    owner.bounds.width += 80;
    owner.localBounds.width += 80;
    const after = computeScopedEdgeRouting(borrowed);
    expect(after.routes).not.toStrictEqual(before.routes);
    expect(after).toStrictEqual(computeScopedEdgeRouting(structuredClone(borrowed)));
    let getterCalls = 0;
    Object.defineProperty(target.bounds, 'x', { enumerable: true, get: () => { getterCalls += 1; return 0; } });
    const rejected = outcome(() => computeScopedEdgeRouting(borrowed));
    expect(rejected).toMatchObject({ error: { diagnostics: expect.arrayContaining([
      expect.objectContaining({ code: 'ACCESSOR_ROUTING_VALUE' }),
    ]) } });
    expect(getterCalls).toBe(0);
  });
});
