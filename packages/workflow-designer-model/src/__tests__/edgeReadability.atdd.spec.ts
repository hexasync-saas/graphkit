import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import { computeOwnedEdgeReadability } from '../ownedEdgeReadability.js';
import type { EdgeReadabilityRequest } from '../edgeReadability.js';

type Row = Readonly<Record<string, unknown>>;
type Point = Readonly<{ x: number; y: number }>;
type ComputeEdgeReadability = (input: Row) => Row;

const api = publicApi as unknown as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];
const requireCompute = (): ComputeEdgeReadability => {
  const candidate = api.computeEdgeReadability;
  expect(candidate, 'public computeEdgeReadability contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public computeEdgeReadability');
  return candidate as unknown as ComputeEdgeReadability;
};

const point = (x: number, y: number): Point => ({ x, y });
const nextUp = (value: number, steps = 1): number => {
  const data = new DataView(new ArrayBuffer(8));
  data.setFloat64(0, value, false);
  let bits = data.getBigUint64(0, false);
  for (let index = 0; index < steps; index += 1) bits += value >= 0 ? 1n : -1n;
  data.setBigUint64(0, bits, false);
  return data.getFloat64(0, false);
};
const edge = (
  id: string,
  points: readonly Point[],
  workflowPath: readonly string[] = ['root'],
  localPoints: readonly Point[] = points,
): Row => ({
  id,
  workflowPath,
  source: { workflowPath, id: `${id}-source` },
  target: { workflowPath, id: `${id}-target` },
  sourcePort: { side: 'right', offset: 10, point: points[0], localPoint: localPoints[0] },
  targetPort: { side: 'left', offset: 10, point: points.at(-1), localPoint: localPoints.at(-1) },
  laneIndex: 0,
  points,
  localPoints,
});
const request = (routes: readonly Row[], overrides: Row = {}): Row => ({
  routes,
  labels: [],
  options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 10_000 },
  ...overrides,
});
const compute = (input: Row): Row => requireCompute()(input);
const readabilityError = (action: () => unknown, code: string, path: string): void => {
  try {
    action();
    throw new Error('Expected computeEdgeReadability to reject the request');
  } catch (error) {
    expect(error).toBeInstanceOf(api.EdgeReadabilityError as typeof Error);
    const diagnostics = (error as { diagnostics: readonly Row[] }).diagnostics;
    expect(diagnostics).toEqual([expect.objectContaining({ code, path, severity: 'error' })]);
  }
};

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as Record<string, unknown>)) assertDeepFrozen(child, seen);
};

const assertCompleteFallback = (result: Row, code: string): void => {
  expect(result).toEqual(expect.objectContaining({
    status: 'fallback', routes: [], crossings: [], labels: [],
    diagnostics: [expect.objectContaining({ code, path: '$', severity: 'error' })],
    operationCount: expect.objectContaining({ exhausted: true, measurement: 'operation-count' }),
  }));
  if (code === 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED') {
    expect((result.operationCount as Row).used).toEqual(expect.any(Number));
    expect((result.operationCount as { used: number }).used).toBeGreaterThan(0);
  }
  expect(structuredClone(result)).toEqual(result);
  assertDeepFrozen(result);
};

describe('Story 3.3 — make crossings and conditional branches readable', () => {
  it('keeps escaped and surrogate workflow-path ordering permutation-invariant', () => {
    const routes = [
      edge('r', [point(0, 0), point(10, 0)], ['"']),
      edge('r', [point(0, 1), point(10, 1)], ['\ud800']),
      edge('r', [point(0, 2), point(10, 2)], ['😀']),
    ];
    const build = (ordered: readonly Row[], maxOperations: number): Row => request(ordered, {
      options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations },
    });
    const forward = compute(build(routes, 10_000));
    const reversed = compute(build([...routes].reverse(), 10_000));
    expect(reversed).toEqual(forward);
    expect(rows(forward.routes).map(route => route.workflowPath)).toEqual([['"'], ['\ud800'], ['😀']]);
  });

  it('sorts odd non-power-of-two route and label sets completely under permutations', () => {
    const ids = ['prefix-e', 'prefix-c', 'prefix-a', 'prefix-d', 'prefix-b'];
    const routes = ids.map((id, index) => edge(id, [point(0, index), point(10, index)]));
    const labels = routes.map(route => ({
      workflowPath: ['root'], edgeId: route.id, text: String(route.id), sourcePath: ['next'],
    }));
    const options = { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 100_000 };
    const forward = compute(request(routes, { labels, options }));
    const reversed = compute(request([...routes].reverse(), { labels: [...labels].reverse(), options }));
    expect(reversed).toEqual(forward);
    expect(rows(forward.routes).map(route => route.id)).toEqual([
      'prefix-a', 'prefix-b', 'prefix-c', 'prefix-d', 'prefix-e',
    ]);
    expect(rows(forward.labels).map(label => label.edgeId)).toEqual([
      'prefix-a', 'prefix-b', 'prefix-c', 'prefix-d', 'prefix-e',
    ]);
    expect(new Set(rows(forward.routes).map(route => route.id)).size).toBe(5);
    expect(new Set(rows(forward.labels).map(label => label.edgeId)).size).toBe(5);
  });

  it('keeps numeric crossing and same-scope label secondary ordering permutation-invariant', () => {
    const snake = edge('snake', [point(0, 2), point(10, 2), point(10, 8), point(0, 8)]);
    const twice = edge('twice', [point(5, 0), point(5, 10)]);
    const crossingOptions = { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 10_000 };
    const crossings = compute(request([snake, twice], { options: crossingOptions }));
    expect(compute(request([twice, snake], { options: crossingOptions }))).toEqual(crossings);
    expect(rows(crossings.crossings).map(crossing => crossing.point)).toEqual([point(5, 2), point(5, 8)]);

    const routes = ['prefix-c', 'prefix-a', 'prefix-b'].map((id, index) => (
      edge(id, [point(0, index), point(10, index)])
    ));
    const labels = routes.map(route => ({
      workflowPath: ['root'], edgeId: route.id, text: String(route.id), sourcePath: ['next'],
    }));
    const labelOptions = { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 10_000 };
    const labelled = compute(request(routes, { labels, options: labelOptions }));
    expect(compute(request([...routes].reverse(), {
      labels: [...labels].reverse(), options: labelOptions,
    }))).toEqual(labelled);
    expect(rows(labelled.labels).map(label => label.edgeId)).toEqual(['prefix-a', 'prefix-b', 'prefix-c']);
  });
  it('emits each bounded crossing treatment canonically regardless of route declaration order (AC1)', () => {
    const horizontal = edge('horizontal', [point(0, 50), point(100, 50)]);
    const vertical = edge('vertical', [point(50, 0), point(50, 100)]);

    for (const mode of ['bridge', 'gap', 'halo', 'elevation'] as const) {
      const options = { crossingTreatment: mode, treatmentSize: 8, maxOperations: 10_000 };
      const first = compute(request([vertical, horizontal], { options }));
      const reordered = compute(request([horizontal, vertical], { options }));

      expect(reordered).toEqual(first);
      expect(rows(first.routes).map(route => route.id)).toEqual(['horizontal', 'vertical']);
      expect(first.crossings).toEqual([{
        workflowPath: ['root'],
        edgeIds: ['horizontal', 'vertical'],
        point: { x: 50, y: 50 },
        localPoint: { x: 50, y: 50 },
        treatment: {
          mode,
          size: 8,
          edgeId: 'vertical',
          segmentIndex: 0,
          axis: 'vertical',
          from: { x: 50, y: 46 },
          to: { x: 50, y: 54 },
          localFrom: { x: 50, y: 46 },
          localTo: { x: 50, y: 54 },
        },
      }]);
    }
  });

  it('deduplicates proper pair crossings and rejects endpoint, collinear, repeated, and cross-scope false positives (AC1)', () => {
    const horizontal = edge('horizontal', [point(0, 50), point(100, 50)]);
    const verticalA = edge('vertical-a', [point(50, 0), point(50, 100), point(50, 0), point(50, 100)]);
    const verticalB = edge('vertical-b', [point(50, 10), point(50, 90)]);
    const endpointTouch = edge('endpoint', [point(100, 50), point(100, 90)]);
    const collinear = edge('collinear', [point(20, 50), point(80, 50)]);
    const otherScope = edge('other-scope', [point(25, 0), point(25, 100)], ['other']);

    const result = compute(request([otherScope, collinear, endpointTouch, verticalB, verticalA, horizontal], {
      options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 100_000 },
    }));
    expect(rows(result.crossings).map(crossing => crossing.edgeIds)).toEqual([
      ['collinear', 'vertical-a'],
      ['collinear', 'vertical-b'],
      ['horizontal', 'vertical-a'],
      ['horizontal', 'vertical-b'],
    ]);
  });

  it('places authored branch labels with exact traceability and no semantic evaluation (AC2)', () => {
    const route = edge('branch-yes', [point(10, 40), point(110, 40)]);
    const result = compute(request([route], {
      labels: [
        { workflowPath: ['root'], edgeId: 'branch-yes', text: 'YES', role: 'true', sourcePath: ['next', 'then'] },
      ],
    }));

    expect(result.labels).toEqual([{
      workflowPath: ['root'], edgeId: 'branch-yes', text: 'YES', role: 'true', sourcePath: ['next', 'then'],
      segmentIndex: 0, anchor: { x: 60, y: 40 }, localAnchor: { x: 60, y: 40 }, orientation: 'horizontal',
    }]);
    expect(JSON.stringify(result)).not.toContain('evaluate');
  });

  it('keeps delimiter-colliding nested paths distinct with consistent local and absolute anchors (AC2, AC3)', () => {
    const first = edge('branch', [point(110, 220), point(210, 220)], ['a|b', 'c'], [point(10, 20), point(110, 20)]);
    const second = edge('branch', [point(310, 420), point(410, 420)], ['a', 'b|c'], [point(10, 20), point(110, 20)]);
    const labels = [
      { workflowPath: ['a|b', 'c'], edgeId: 'branch', text: 'first', sourcePath: ['then'] },
      { workflowPath: ['a', 'b|c'], edgeId: 'branch', text: 'second', sourcePath: ['else'] },
    ];

    const result = compute(request([second, first], { labels }));
    expect(rows(result.labels).map(label => [label.workflowPath, label.anchor, label.localAnchor])).toEqual([
      [['a', 'b|c'], { x: 360, y: 420 }, { x: 60, y: 20 }],
      [['a|b', 'c'], { x: 160, y: 220 }, { x: 60, y: 20 }],
    ]);
    expect(result.crossings).toEqual([]);
  });

  it('places a fractional-frame label at a faithful midpoint with exact world/local reconstruction', () => {
    // Native canonical T1 drag: node-0 at (53.81818181818183, 50.18181818181819).
    // This longest route segment's rounded world midpoint has no inverse under
    // subtraction/addition of its frame, despite both endpoints being valid.
    const absolute = [point(7, 152.1818181818182), point(7, 1026)];
    const local = [point(-25, 102), point(-25, 975.8181818181818)];
    const route = edge('fractional-branch', absolute, ['pipeline-T1'], local);
    const input = request([route], {
      labels: [{
        workflowPath: ['pipeline-T1'], edgeId: 'fractional-branch',
        text: 'false', role: 'false', sourcePath: ['next', 'else'],
      }],
    });
    const result = compute(input);
    expect(result.status).toBe('readable');
    expect(result.diagnostics).toEqual([]);
    const label = rows(result.labels)[0]!;
    const anchor = label.anchor as Point;
    const localAnchor = label.localAnchor as Point;
    const frame = point(absolute[0]!.x - local[0]!.x, absolute[0]!.y - local[0]!.y);
    const midpointY = (absolute[0]!.y + absolute[1]!.y) / 2;
    expect(anchor.x).toBe(7);
    expect(anchor.y).toBeGreaterThanOrEqual(-nextUp(-midpointY));
    expect(anchor.y).toBeLessThanOrEqual(nextUp(midpointY));
    expect(localAnchor.x + frame.x).toBe(anchor.x);
    expect(localAnchor.y + frame.y).toBe(anchor.y);
    expect(anchor.x - frame.x).toBe(localAnchor.x);
    expect(anchor.y - frame.y).toBe(localAnchor.y);
    expect(label).toEqual(expect.objectContaining({
      workflowPath: ['pipeline-T1'], edgeId: 'fractional-branch', text: 'false',
      role: 'false', sourcePath: ['next', 'else'], segmentIndex: 0, orientation: 'vertical',
    }));
    expect(rows(result.routes)[0]!.points).toEqual(absolute);
    expect(rows(result.routes)[0]!.localPoints).toEqual(local);
    expect(compute(input)).toEqual(result);
    assertDeepFrozen(result);
  });

  it('accepts cancellation-sensitive native T2 affine joins and retains the canonical frame for labels', () => {
    // Geometry captured from full T2 public compilation after the retained native
    // root and nested drags; inferred frame subtraction differs by more than 8 ULPs.
    const cases = [
      {
        path: ['pipeline-T2'],
        absolute: [point(126, 284), point(126, 298), point(12.6875, 298), point(12.6875, 3330), point(112, 3330), point(112, 3344)],
        local: [point(94, 233.8181818181818), point(94, 247.8181818181818), point(-19.3125, 247.8181818181818), point(-19.3125, 3279.818181818182), point(80, 3279.818181818182), point(80, 3293.818181818182)],
      },
      {
        path: ['pipeline-T2', 'scope-1'],
        absolute: [point(420, 3464), point(420, 3478), point(320.90625, 3478), point(320.90625, 4226), point(420, 4226), point(420, 4240)],
        local: [point(80, 3384.7585843774746), point(80, 3398.7585843774746), point(-19.09375, 3398.7585843774746), point(-19.09375, 4146.758584377474), point(80, 4146.758584377474), point(80, 4160.758584377474)],
      },
    ];
    for (const { path, absolute, local } of cases) {
      const forward = edge('a', absolute, path, local);
      const reverse = edge('b', [...absolute].reverse(), path, [...local].reverse());
      const result = compute(request([reverse, forward], {
        labels: [{ workflowPath: path, edgeId: 'b', text: 'false', sourcePath: ['next', 'else'] }],
        options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 100_000 },
      }));
      expect(result.status).toBe('readable');
      expect(result.diagnostics).toEqual([]);
      expect(rows(result.routes).map(route => route.points)).toEqual([absolute, [...absolute].reverse()]);
      const frame = point(absolute[0]!.x - local[0]!.x, absolute[0]!.y - local[0]!.y);
      for (const route of rows(result.routes)) {
        const points = route.points as readonly Point[];
        const localPoints = route.localPoints as readonly Point[];
        for (let index = 0; index < points.length; index += 1) {
          expect(localPoints[index]!.x + frame.x).toBe(points[index]!.x);
          expect(localPoints[index]!.y + frame.y).toBe(points[index]!.y);
        }
      }
      expect(rows(result.labels)).toHaveLength(1);
      const label = rows(result.labels)[0]!;
      const anchor = label.anchor as Point;
      const localAnchor = label.localAnchor as Point;
      expect(localAnchor.x + frame.x).toBe(anchor.x);
      expect(localAnchor.y + frame.y).toBe(anchor.y);
      expect(anchor.x - frame.x).toBe(localAnchor.x);
      expect(anchor.y - frame.y).toBe(localAnchor.y);
      const malformed = local.map((value, index) => index === 3 ? point(value.x, value.y + 1) : value);
      readabilityError(
        () => compute(request([edge('a', absolute, path, malformed)])),
        'EDGE_READABILITY_TRANSLATION_MISMATCH', '$["routes"][0]["localPoints"][3]',
      );
    }
  });

  it.each([
    { name: 'exactly projected boundary', frame: point(32, 50.18181818181819), x: 9.40625, y: 566, left: 0, right: 20,
      canonical: [point(126, 284), point(126, 298)], canonicalLocal: [point(94, 233.8181818181818), point(94, 247.8181818181818)] },
    { name: 'boundary rounded outside its local binade', frame: point(340, 80.93490624725057), x: 317.40625, y: 598, left: 300, right: 330,
      canonical: [point(417.78165155961307, 168.93490624725058), point(417.78165155961307, 182.93490624725058)],
      canonicalLocal: [point(77.78165155961307, 88.00000000000001), point(77.78165155961307, 102.00000000000001)] },
  ])('constructs an exact on-segment treatment with $name', ({ frame, x, y, left, right, canonical, canonicalLocal }) => {
    const absolute = [point(x, y + 14), point(x, y - 26)];
    const translated = (points: readonly Point[]): readonly Point[] => points.map(value => point(value.x - frame.x, value.y - frame.y));
    const routes = [
      edge('a-frame', canonical, ['root'], canonicalLocal),
      edge('b-horizontal', [point(left, y), point(right, y)], ['root'], translated([point(left, y), point(right, y)])),
      edge('z-vertical', absolute, ['root'], translated(absolute)),
    ];
    const result = compute(request(routes, {
      options: { crossingTreatment: 'bridge', treatmentSize: 12, maxOperations: 100_000 },
    }));
    expect(result.status).toBe('readable');
    expect(rows(result.routes)[2]!.points).toEqual(absolute);
    expect(rows(result.crossings)).toHaveLength(1);
    const crossing = rows(result.crossings)[0]!;
    expect(crossing.point).toEqual(point(x, y));
    const treatment = crossing.treatment as Row;
    const from = treatment.from as Point;
    const to = treatment.to as Point;
    const localFrom = treatment.localFrom as Point;
    const localTo = treatment.localTo as Point;
    expect(treatment.size).toBeGreaterThan(0);
    expect(treatment.size).toBeLessThanOrEqual(12);
    expect(treatment.size).toBe(from.y - to.y);
    expect(treatment.size).toBe(localFrom.y - localTo.y);
    expect(from.x).toBe(x);
    expect(to.x).toBe(x);
    expect(from.y).toBeLessThanOrEqual(y + 6);
    expect(from.y).toBeGreaterThanOrEqual(y);
    expect(to.y).toBeGreaterThanOrEqual(y - 6);
    expect(to.y).toBeLessThanOrEqual(y);
    for (const [world, local] of [[from, localFrom], [to, localTo]] as const) {
      expect(local.x + frame.x).toBe(world.x);
      expect(local.y + frame.y).toBe(world.y);
      expect(world.x - frame.x).toBe(local.x);
      expect(world.y - frame.y).toBe(local.y);
    }
  });

  it('rejects malformed and ambiguous inputs atomically and exposes bounded exhaustion (AC3)', () => {
    expect(() => compute(request([
      edge('duplicate', [point(0, 0), point(10, 0)]),
      edge('duplicate', [point(0, 10), point(10, 10)]),
    ]))).toThrow(api.EdgeReadabilityError as typeof Error);

    expect(() => compute(request([edge('known', [point(0, 0), point(100, 0)])], {
      labels: [{ workflowPath: ['root'], edgeId: 'missing', text: 'NO', sourcePath: ['else'] }],
    }))).toThrow(api.EdgeReadabilityError as typeof Error);

    const exhausted = compute(request([
      edge('horizontal', [point(0, 50), point(100, 50)]),
      edge('vertical', [point(50, 0), point(50, 100)]),
    ], { options: { crossingTreatment: 'gap', treatmentSize: 8, maxOperations: 1 } }));
    expect(exhausted.status).toBe('fallback');
    expect(exhausted.operationCount).toEqual(expect.objectContaining({ limit: 1, exhausted: true }));
    expect(rows(exhausted.diagnostics).some(diagnostic => diagnostic.code === 'EDGE_READABILITY_BUDGET_EXCEEDED')).toBe(true);
    assertCompleteFallback(exhausted, 'EDGE_READABILITY_BUDGET_EXCEEDED');
  });

  it('returns detached deeply immutable structured-clone-safe data (AC3)', () => {
    const workflowPath = ['root'];
    const points = [point(0, 50), point(100, 50)];
    const labels = [{ workflowPath, edgeId: 'horizontal', text: 'route', sourcePath: ['next'] }];
    const input = request([edge('horizontal', points, workflowPath)], { labels });
    const inputBefore = structuredClone(input);
    const result = compute(input);
    const before = JSON.stringify(result);

    expect(input).toEqual(inputBefore);
    expect(result.routes).toEqual(inputBefore.routes);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(input.routes)).toBe(false);
    expect(Object.isFrozen(rows(input.routes)[0])).toBe(false);
    expect(Object.isFrozen((rows(input.routes)[0]!.source as object))).toBe(false);
    expect(Object.isFrozen(rows(input.routes)[0]!.points as object)).toBe(false);
    expect(Object.isFrozen(labels)).toBe(false);
    expect(Object.isFrozen(labels[0]!)).toBe(false);

    workflowPath.push('mutated');
    (points as Point[])[0] = point(999, 999);
    labels[0]!.text = 'mutated';

    expect(JSON.stringify(result)).toBe(before);
    expect(structuredClone(result)).toEqual(result);
    assertDeepFrozen(result);
  });

  it('reads only declared fields and ignores unrelated objects, accessors, cycles, symbols, and array properties (C-012)', () => {
    let getterCalls = 0;
    const unrelatedCycle: Record<string, unknown> = {};
    unrelatedCycle.self = unrelatedCycle;
    const withExtensions = request([edge('route', [point(0, 0), point(10, 0)])]) as Record<PropertyKey, unknown>;
    Object.defineProperty(withExtensions, 'unrelatedGetter', {
      enumerable: true,
      get: () => { getterCalls += 1; return new Array(200_001); },
    });
    withExtensions.unrelatedCycle = unrelatedCycle;
    withExtensions[Symbol('host-extension')] = { ignored: true };

    const routeList = withExtensions.routes as Row[];
    Object.defineProperty(routeList, 'unrelatedArrayGetter', {
      enumerable: true,
      get: () => { getterCalls += 1; return new Array(200_001); },
    });

    const result = compute(withExtensions);
    expect(result.status).toBe('readable');
    expect(rows(result.routes).map(route => route.id)).toEqual(['route']);
    expect(getterCalls).toBe(0);
  });

  it('does not traverse the request with structuredClone to detect transparent proxies (C-013)', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'structuredClone');
    let cloneCalls = 0;
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      value: () => {
        cloneCalls += 1;
        throw new Error('structuredClone preflight is forbidden');
      },
    });

    try {
      const result = compute(request([edge('route', [point(0, 0), point(10, 0)])]));
      expect(result.status).toBe('readable');
      expect(cloneCalls).toBe(0);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'structuredClone', descriptor);
      else Reflect.deleteProperty(globalThis, 'structuredClone');
    }
  });

  it('translates revoked reflection failures into one structured diagnostic with the original cause (C-013)', () => {
    const revocable = Proxy.revocable([], {});
    revocable.revoke();

    try {
      compute(request([], { routes: revocable.proxy }));
      throw new Error('Expected revoked input to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(api.EdgeReadabilityError as typeof Error);
      expect((error as { diagnostics: readonly Row[] }).diagnostics).toEqual([
        expect.objectContaining({ code: 'EDGE_READABILITY_NON_PLAIN_INPUT', path: '$["routes"]' }),
      ]);
      expect((error as { cause?: unknown }).cause).toBeInstanceOf(TypeError);
    }
  });

  it('checks fixed collection ceilings from length before bounded index inspection or allocation (C-014)', () => {
    const routes: Row[] = [];
    routes.length = 20_001;
    readabilityError(
      () => compute(request(routes)),
      'EDGE_READABILITY_COLLECTION_LIMIT_EXCEEDED',
      '$["routes"]',
    );
    const exactRoutes: Row[] = [edge('first', [point(0, 0), point(10, 0)])];
    exactRoutes.length = 20_000;
    readabilityError(
      () => compute(request(exactRoutes, {
        options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 100_000_000 },
      })),
      'EDGE_READABILITY_ACCESSOR_INPUT',
      '$["routes"][1]',
    );

    const labels: Row[] = [];
    labels.length = 20_001;
    readabilityError(
      () => compute(request([], { labels })),
      'EDGE_READABILITY_COLLECTION_LIMIT_EXCEEDED',
      '$["labels"]',
    );

    const tooDeepPath = Array.from({ length: 129 }, (_, index) => `scope-${index}`);
    readabilityError(
      () => compute(request([edge('deep', [point(0, 0), point(10, 0)], tooDeepPath)])),
      'EDGE_READABILITY_COLLECTION_LIMIT_EXCEEDED',
      '$["routes"][0]["workflowPath"]',
    );

    const exactLabels = Array.from({ length: 20_000 }, (_, index) => ({
      workflowPath: ['root'], edgeId: `missing-${index}`, text: '', sourcePath: ['next'],
    }));
    readabilityError(
      () => compute(request([], {
        labels: exactLabels,
        options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 100_000_000 },
      })),
      'EDGE_READABILITY_UNKNOWN_LABEL_ROUTE',
      '$["labels"][0]["edgeId"]',
    );
  });

  it('accepts the exact route-count and workflow-path-depth boundaries', () => {
    const routes = Array.from({ length: 20_000 }, (_, index) => {
      const workflowPath = [index.toString(36)];
      const route = edge('r', [point(0, index), point(1, index)], workflowPath);
      return { ...route, source: { workflowPath, id: 's' }, target: { workflowPath, id: 't' } };
    });
    const exactRoutes = compute(request(routes, {
      options: { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 100_000_000 },
    }));
    expect(exactRoutes.status).toBe('readable');
    expect(rows(exactRoutes.routes)).toHaveLength(20_000);

    const exactPath = Array.from({ length: 128 }, () => 'p');
    const exactDepth = compute(request([edge('deep', [point(0, 0), point(1, 0)], exactPath)], {
      options: { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 1_000_000 },
    }));
    expect(exactDepth.status).toBe('readable');
    expect((rows(exactDepth.routes)[0]!.workflowPath as readonly string[])).toHaveLength(128);
  });

  it('caps public diagnostic construction at the exact fixed boundary', () => {
    const makeDiagnostics = (length: number): Row[] => Array.from({ length }, (_, index) => ({
      code: `E${index}`, severity: 'error', message: `diagnostic ${index}`, path: `$[${index}]`,
    }));
    const ErrorConstructor = api.EdgeReadabilityError as new (diagnostics: readonly Row[]) => Error & {
      diagnostics: readonly Row[];
    };
    const exact = new ErrorConstructor(makeDiagnostics(256));
    const overflow = new ErrorConstructor(makeDiagnostics(257));
    expect(exact.diagnostics).toHaveLength(256);
    expect(overflow.diagnostics).toHaveLength(256);
    expect(overflow.diagnostics.at(-1)).toEqual(expect.objectContaining({ code: 'E255', severity: 'error' }));
    assertDeepFrozen(exact.diagnostics);
    assertDeepFrozen(overflow.diagnostics);

    let extraGetterCalls = 0;
    const extra = makeDiagnostics(256);
    Object.defineProperty(extra[0], 'extra', {
      enumerable: true,
      get: () => { extraGetterCalls += 1; throw new Error('extra diagnostic graph must be ignored'); },
    });
    (extra[1] as Record<string, unknown>).nested = { deep: { graph: true } };
    const oversized = new Proxy(extra, {
      getOwnPropertyDescriptor: (target, key) => {
        if (typeof key === 'string' && /^\d+$/.test(key) && Number(key) >= 256) {
          throw new Error('diagnostic cap must precede indexed work');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    oversized.length = 100_000;
    const bounded = new ErrorConstructor(oversized);
    expect(bounded.diagnostics).toHaveLength(256);
    expect(extraGetterCalls).toBe(0);
    expect(Object.keys(bounded.diagnostics[0]!)).toEqual(['code', 'severity', 'message', 'path']);

    let declaredGetterCalls = 0;
    const accessor = makeDiagnostics(1);
    Object.defineProperty(accessor[0], 'code', {
      enumerable: true,
      get: () => { declaredGetterCalls += 1; return 'getter'; },
    });
    expect(() => new ErrorConstructor(accessor)).toThrow(TypeError);
    expect(declaredGetterCalls).toBe(0);
    expect(() => new ErrorConstructor([{
      code: { nested: true }, severity: 'error', message: 'bad', path: '$',
    } as unknown as Row])).toThrow(TypeError);

    expect(() => new ErrorConstructor({
      0: makeDiagnostics(1)[0], length: 1,
    } as unknown as readonly Row[])).toThrow(TypeError);
    const sparse: Row[] = [];
    sparse.length = 1;
    expect(() => new ErrorConstructor(sparse)).toThrow(TypeError);
    let indexedGetterCalls = 0;
    const indexedAccessor: Row[] = [];
    Object.defineProperty(indexedAccessor, '0', {
      configurable: true,
      get: () => { indexedGetterCalls += 1; return makeDiagnostics(1)[0]; },
    });
    indexedAccessor.length = 1;
    expect(() => new ErrorConstructor(indexedAccessor)).toThrow(TypeError);
    expect(indexedGetterCalls).toBe(0);

    const descriptorCause = new Error('diagnostic index descriptor trap');
    const trapped = new Proxy(makeDiagnostics(1), {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === '0') throw descriptorCause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    try {
      new ErrorConstructor(trapped);
      throw new Error('Expected diagnostic descriptor failure');
    } catch (error) {
      expect(error).toBeInstanceOf(TypeError);
      expect((error as { cause?: unknown }).cause).toBe(descriptorCause);
    }
    const revoked = Proxy.revocable(makeDiagnostics(1), {});
    revoked.revoke();
    try {
      new ErrorConstructor(revoked.proxy);
      throw new Error('Expected revoked diagnostic array failure');
    } catch (error) {
      expect(error).toBeInstanceOf(TypeError);
      expect((error as { cause?: unknown }).cause).toBeInstanceOf(TypeError);
    }

    expect(() => new ErrorConstructor([null as unknown as Row])).toThrow(TypeError);
    expect(() => new ErrorConstructor([{
      code: 'E', severity: 'error', message: { nested: true }, path: '$',
    } as unknown as Row])).toThrow(TypeError);
    expect(() => new ErrorConstructor([{
      code: 'E', severity: 'error', message: 'bad', path: { nested: true },
    } as unknown as Row])).toThrow(TypeError);
    expect(() => new ErrorConstructor([{
      code: 'E', severity: 'fatal', message: 'bad', path: '$',
    } as unknown as Row])).toThrow(TypeError);
    const warning = new ErrorConstructor([{
      code: 'W', severity: 'warning', message: 'warning', path: '$',
    }]);
    expect(warning.diagnostics).toEqual([{ code: 'W', severity: 'warning', message: 'warning', path: '$' }]);
  });

  it('reserves bounded-array inspection before reading numeric descriptors', () => {
    let numericDescriptorReads = 0;
    const routes = new Proxy([
      edge('a', [point(0, 0), point(10, 0)]),
      edge('b', [point(0, 1), point(10, 1)]),
    ], {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === '0' || key === '1') numericDescriptorReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const result = compute(request(routes, {
      options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 2 },
    }));
    assertCompleteFallback(result, 'EDGE_READABILITY_BUDGET_EXCEEDED');
    expect(result.operationCount).toEqual(expect.objectContaining({ used: 2 }));
    expect(numericDescriptorReads).toBe(0);
  });

  it('translates bounded indexed-descriptor reflection failures with exact path and cause', () => {
    const cause = new Error('numeric descriptor trap');
    const routes = new Proxy([edge('route', [point(0, 0), point(10, 0)])], {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === '0') throw cause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    try {
      compute(request(routes));
      throw new Error('Expected indexed reflection to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(api.EdgeReadabilityError as typeof Error);
      expect((error as { diagnostics: readonly Row[] }).diagnostics).toEqual([
        expect.objectContaining({
          code: 'EDGE_READABILITY_NON_PLAIN_INPUT', path: '$["routes"][0]', severity: 'error',
        }),
      ]);
      expect((error as { cause?: unknown }).cause).toBe(cause);
    }
  });

  it('accepts the aggregate point boundary and rejects one point beyond it at the original route index', () => {
    const makeLongRoute = (length: number): Row => {
      const points = Array.from({ length }, (_, index) => point(index, 0));
      return edge('long', points);
    };
    const options = { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 100_000_000 };
    const exact = compute(request([makeLongRoute(100_000)], { options }));
    expect(exact.status).toBe('readable');
    expect(rows(exact.routes)[0]!.points).toHaveLength(100_000);
    readabilityError(
      () => compute(request([makeLongRoute(100_001)], { options })),
      'EDGE_READABILITY_AGGREGATE_POINT_LIMIT_EXCEEDED',
      '$["routes"][0]["localPoints"]',
    );
  });

  it('rejects a known accessor without invoking it while leaving unrelated accessors untouched (C-012)', () => {
    let knownGetterCalls = 0;
    const input = request([]) as Record<string, unknown>;
    Object.defineProperty(input, 'routes', {
      enumerable: true,
      get: () => { knownGetterCalls += 1; return []; },
    });

    readabilityError(
      () => compute(input),
      'EDGE_READABILITY_ACCESSOR_INPUT',
      '$["routes"]',
    );
    expect(knownGetterCalls).toBe(0);
  });

  it('rejects sparse and indexed-accessor arrays without observing unknown array keys', () => {
    const sparse = [edge('route', [point(0, 0), point(10, 0)])];
    sparse.length = 2;
    readabilityError(
      () => compute(request(sparse)),
      'EDGE_READABILITY_ACCESSOR_INPUT',
      '$["routes"][1]',
    );

    let indexedGetterCalls = 0;
    const accessorRoutes: Row[] = [];
    Object.defineProperty(accessorRoutes, '0', {
      configurable: true,
      enumerable: true,
      get: () => { indexedGetterCalls += 1; return edge('hidden', [point(0, 0), point(10, 0)]); },
    });
    readabilityError(
      () => compute(request(accessorRoutes)),
      'EDGE_READABILITY_ACCESSOR_INPUT',
      '$["routes"][0]',
    );
    expect(indexedGetterCalls).toBe(0);

    let unknownGetterCalls = 0;
    const routes = [edge('visible', [point(0, 0), point(10, 0)])] as Row[] & Record<string, unknown>;
    Object.defineProperty(routes, 'hostMetadata', {
      enumerable: true,
      get: () => { unknownGetterCalls += 1; return new Array(200_001); },
    });
    expect(compute(request(routes)).status).toBe('readable');
    expect(unknownGetterCalls).toBe(0);

    let lengthGets = 0;
    const trappedLength = new Proxy([edge('captured-length', [point(0, 0), point(10, 0)])], {
      get: (target, key, receiver) => {
        if (key === 'length') {
          lengthGets += 1;
          throw new Error('Array length must come from its data descriptor');
        }
        return Reflect.get(target, key, receiver);
      },
    });
    expect(compute(request(trappedLength)).status).toBe('readable');
    expect(lengthGets).toBe(0);
  });

  it('fails known cycles, executable fields, wrong shapes, and nested reflection errors structurally', () => {
    const cyclic = structuredClone(edge('cyclic', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    cyclic.source = cyclic;
    readabilityError(
      () => compute(request([cyclic])),
      'EDGE_READABILITY_CYCLIC_INPUT',
      '$["routes"][0]["source"]',
    );

    const executable = structuredClone(edge('executable', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    executable.id = () => 'route';
    readabilityError(
      () => compute(request([executable])),
      'EDGE_READABILITY_EXECUTABLE_INPUT',
      '$["routes"][0]["id"]',
    );

    const wrongShape = structuredClone(edge('wrong-shape', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    wrongShape.target = [];
    readabilityError(
      () => compute(request([wrongShape])),
      'EDGE_READABILITY_NON_PLAIN_INPUT',
      '$["routes"][0]["target"]',
    );

    const nestedCause = new Error('nested prototype trap');
    const trappedNested = structuredClone(edge('trapped', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    trappedNested.source = new Proxy({}, { getPrototypeOf: () => { throw nestedCause; } });
    try {
      compute(request([trappedNested]));
      throw new Error('Expected nested reflection to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(api.EdgeReadabilityError as typeof Error);
      expect((error as { diagnostics: readonly Row[] }).diagnostics).toEqual([
        expect.objectContaining({ code: 'EDGE_READABILITY_NON_PLAIN_INPUT', path: '$["routes"][0]["source"]', severity: 'error' }),
      ]);
      expect((error as { cause?: unknown }).cause).toBe(nestedCause);
    }

    const optionsCause = new Error('options descriptor trap');
    const options = new Proxy({}, {
      getOwnPropertyDescriptor: (_target, key) => {
        if (key === 'maxOperations') throw optionsCause;
        return undefined;
      },
    });
    try {
      compute({ routes: [], labels: [], options } as unknown as Row);
      throw new Error('Expected options reflection to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(api.EdgeReadabilityError as typeof Error);
      expect((error as { diagnostics: readonly Row[] }).diagnostics).toEqual([
        expect.objectContaining({
          code: 'EDGE_READABILITY_NON_PLAIN_INPUT', path: '$["options"]["maxOperations"]', severity: 'error',
        }),
      ]);
      expect((error as { cause?: unknown }).cause).toBe(optionsCause);
    }
  });

  it('treats inherited root, nested, point, and option fields as missing', () => {
    const withInherited = (key: string, value: unknown, action: () => void): void => {
      const prior = Object.getOwnPropertyDescriptor(Object.prototype, key);
      Object.defineProperty(Object.prototype, key, { configurable: true, value });
      try { action(); } finally {
        if (prior) Object.defineProperty(Object.prototype, key, prior);
        else Reflect.deleteProperty(Object.prototype, key);
      }
    };

    withInherited('routes', [], () => readabilityError(
      () => compute({ labels: [], options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 10_000 } }),
      'EDGE_READABILITY_MISSING_FIELD',
      '$["routes"]',
    ));

    const nested = structuredClone(edge('nested', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    Reflect.deleteProperty(nested.source as object, 'id');
    withInherited('id', 'inherited', () => readabilityError(
      () => compute(request([nested])),
      'EDGE_READABILITY_MISSING_FIELD',
      '$["routes"][0]["source"]["id"]',
    ));

    const missingPoint = structuredClone(edge('point', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    (missingPoint.points as Record<string, unknown>[])[1] = { y: 0 };
    withInherited('x', 10, () => readabilityError(
      () => compute(request([missingPoint])),
      'EDGE_READABILITY_MISSING_FIELD',
      '$["routes"][0]["points"][1]["x"]',
    ));

    const options = { crossingTreatment: 'bridge', treatmentSize: 8 };
    withInherited('maxOperations', 10_000, () => readabilityError(
      () => compute({ routes: [], labels: [], options }),
      'EDGE_READABILITY_MISSING_FIELD',
      '$["options"]["maxOperations"]',
    ));
  });

  it('enforces exact text boundaries only on declared fields', () => {
    const route = edge('route', [point(0, 0), point(10, 0)]);
    const exact = 'x'.repeat(4_096);
    expect(compute(request([route], {
      labels: [{ workflowPath: ['root'], edgeId: 'route', text: exact, sourcePath: ['next'] }],
    })).status).toBe('readable');
    readabilityError(
      () => compute(request([route], {
        labels: [{ workflowPath: ['root'], edgeId: 'route', text: `${exact}x`, sourcePath: ['next'] }],
      })),
      'EDGE_READABILITY_TEXT_LIMIT_EXCEEDED',
      '$["labels"][0]["text"]',
    );
  });

  it('bounds aggregate declared text before allocating canonical path keys', () => {
    const maximumSegments = Array.from({ length: 128 }, () => 'x'.repeat(4_096));
    const route = edge('aggregate', [point(0, 0), point(10, 0)], maximumSegments);
    readabilityError(
      () => compute(request([route], {
        options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 2_000_000 },
      })),
      'EDGE_READABILITY_AGGREGATE_TEXT_LIMIT_EXCEEDED',
      '$["routes"][0]["source"]["workflowPath"][116]',
    );
  });

  it('treats zero and adjacent subnormals as neighboring frame values (repair 5)', () => {
    const canonical = edge('a', [point(0, 0), point(10, 0)]);
    const adjacentFrame = edge(
      'b',
      [point(0, 10), point(10, 10)],
      ['root'],
      [point(-Number.MIN_VALUE, 10), point(10, 10)],
    );
    const adjacent = compute(request([adjacentFrame, canonical]));
    expect(adjacent.status).toBe('readable');
    expect((rows(adjacent.routes)[1]!.localPoints as readonly Point[])[0]).toEqual(point(0, 10));

    const negativeAdjacentFrame = edge(
      'b',
      [point(-0, 10), point(10, 10)],
      ['root'],
      [point(Number.MIN_VALUE, 10), point(10, 10)],
    );
    const negativeAdjacent = compute(request([negativeAdjacentFrame, canonical]));
    expect(negativeAdjacent.status).toBe('readable');
    const negativeLocal = (rows(negativeAdjacent.routes)[1]!.localPoints as readonly Point[])[0]!;
    expect(Object.is(negativeLocal.x, -0)).toBe(true);
    expect(negativeLocal.y).toBe(10);
  });

  it('rejects geometry that collapses after canonical-frame normalization (repair 5)', () => {
    const almostMaximum = Number.MAX_VALUE - (2 ** 971);
    const translated = edge(
      'translated',
      [point(0, 0), point(1, 0)],
      ['root'],
      [point(Number.MAX_VALUE, 0), point(almostMaximum, 0)],
    );
    readabilityError(
      () => compute(request([translated], { options: { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 100_000 } })),
      'EDGE_READABILITY_ZERO_LENGTH_SEGMENT',
      '$["routes"][0]["localPoints"][1]',
    );
  });

  it('validates late normalized topology before reserving public-route output', () => {
    const routes = Array.from({ length: 17_391 }, (_, index) => {
      const workflowPath = [index.toString(36), 'n', 'm'];
      const route = edge('r', [point(0, index), point(1, index)], workflowPath);
      return { ...route, source: { workflowPath, id: 's' }, target: { workflowPath, id: 't' } };
    });
    const workflowPath = ['zzzzz', 'n', 'm'];
    const almostMaximum = Number.MAX_VALUE - (2 ** 971);
    const malformed = edge(
      'r', [point(0, 0), point(1, 0)], workflowPath,
      [point(Number.MAX_VALUE, 0), point(almostMaximum, 0)],
    );
    routes.push({ ...malformed, source: { workflowPath, id: 's' }, target: { workflowPath, id: 't' } });
    readabilityError(
      () => compute(request(routes, {
        options: { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 100_000_000 },
      })),
      'EDGE_READABILITY_ZERO_LENGTH_SEGMENT',
      '$["routes"][17391]["localPoints"][1]',
    );

    const overBoundary = routes.slice(0, -1);
    const extraPath = ['yyyyy', 'n', 'm'];
    const extraRoute = edge('r', [point(0, -1), point(1, -1)], extraPath);
    overBoundary.push({ ...extraRoute, source: { workflowPath: extraPath, id: 's' }, target: { workflowPath: extraPath, id: 't' } });
    overBoundary.push({ ...malformed, source: { workflowPath, id: 's' }, target: { workflowPath, id: 't' } });
    readabilityError(
      () => compute(request(overBoundary, {
        options: { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 100_000_000 },
      })),
      'EDGE_READABILITY_ZERO_LENGTH_SEGMENT',
      '$["routes"][17392]["localPoints"][1]',
    );
  });

  it('rejects a rounded treatment that collapses or exceeds its requested maximum (repair 5)', () => {
    const horizontal = edge('z-horizontal', [point(10_000_000_000_000_000, 2), point(10_000_000_000_000_004, 2)]);
    const vertical = edge('a-vertical', [point(10_000_000_000_000_002, 0), point(10_000_000_000_000_002, 4)]);
    readabilityError(
      () => compute(request([horizontal, vertical], {
        options: { crossingTreatment: 'gap', treatmentSize: 1, maxOperations: 100_000 },
      })),
      'EDGE_READABILITY_TREATMENT_PRECISION_COLLAPSE',
      '$["options"]["treatmentSize"]',
    );
    const descending = edge('z-horizontal', [
      point(10_000_000_000_000_004, 2), point(10_000_000_000_000_000, 2),
    ]);
    readabilityError(
      () => compute(request([descending, vertical], {
        options: { crossingTreatment: 'gap', treatmentSize: 1, maxOperations: 100_000 },
      })),
      'EDGE_READABILITY_TREATMENT_PRECISION_COLLAPSE',
      '$["options"]["treatmentSize"]',
    );
  });

  it('falls back before publishing caller-sized output and freezes the bounded fallback (repair 5)', () => {
    const buildRoutes = (length: number): Row[] => Array.from({ length }, (_, index) => {
      const workflowPath = [index.toString(36), 'n'];
      const route = edge('r', [point(0, index), point(10, index)], workflowPath);
      return { ...route, source: { workflowPath, id: 's' }, target: { workflowPath, id: 't' } };
    });
    const exact = compute(request(buildRoutes(19_047), {
      options: { crossingTreatment: 'halo', treatmentSize: 2, maxOperations: 100_000_000 },
    }));
    expect(exact.status).toBe('readable');
    expect(rows(exact.routes)).toHaveLength(19_047);
    const overflowRoutes = buildRoutes(19_048);
    const result = compute(request(overflowRoutes, {
      options: { crossingTreatment: 'halo', treatmentSize: 2, maxOperations: 100_000_000 },
    }));
    expect(result.status).toBe('fallback');
    expect(result.routes).toEqual([]);
    expect(rows(result.diagnostics)).toEqual([
      expect.objectContaining({ code: 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED', path: '$' }),
    ]);
    expect(result.operationCount).toEqual(expect.objectContaining({ exhausted: true, limit: 100_000_000 }));
    assertCompleteFallback(result, 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED');
  });

  it('isolates every complete routed-edge invariant with exact diagnostic paths', () => {
    type InvalidCase = Readonly<{
      code: string;
      path: string;
      mutate: (route: Record<string, unknown>) => void;
    }>;
    const cases: readonly InvalidCase[] = [
      {
        code: 'EDGE_READABILITY_ENDPOINT_SCOPE_MISMATCH', path: '$["routes"][0]["source"]["workflowPath"]',
        mutate: route => { (route.source as Record<string, unknown>).workflowPath = ['other']; },
      },
      {
        code: 'EDGE_READABILITY_ENDPOINT_SCOPE_MISMATCH', path: '$["routes"][0]["target"]["workflowPath"]',
        mutate: route => { (route.target as Record<string, unknown>).workflowPath = ['other']; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_LANE_INDEX', path: '$["routes"][0]["laneIndex"]',
        mutate: route => { route.laneIndex = -1; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_LANE_INDEX', path: '$["routes"][0]["laneIndex"]',
        mutate: route => { route.laneIndex = Number.MAX_SAFE_INTEGER + 1; },
      },
      {
        code: 'EDGE_READABILITY_EMPTY_WORKFLOW_PATH', path: '$["routes"][0]["workflowPath"]',
        mutate: route => { route.workflowPath = []; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_PORT_SIDE', path: '$["routes"][0]["sourcePort"]["side"]',
        mutate: route => { (route.sourcePort as Record<string, unknown>).side = 'diagonal'; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_PORT_SIDE', path: '$["routes"][0]["targetPort"]["side"]',
        mutate: route => { (route.targetPort as Record<string, unknown>).side = 'diagonal'; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_PORT_OFFSET', path: '$["routes"][0]["sourcePort"]["offset"]',
        mutate: route => { (route.sourcePort as Record<string, unknown>).offset = -1; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_PORT_OFFSET', path: '$["routes"][0]["targetPort"]["offset"]',
        mutate: route => { (route.targetPort as Record<string, unknown>).offset = -1; },
      },
      {
        code: 'EDGE_READABILITY_SOURCE_PORT_MISMATCH', path: '$["routes"][0]["sourcePort"]',
        mutate: route => { (route.sourcePort as Record<string, unknown>).point = point(1, 0); },
      },
      {
        code: 'EDGE_READABILITY_SOURCE_PORT_MISMATCH', path: '$["routes"][0]["sourcePort"]',
        mutate: route => { (route.sourcePort as Record<string, unknown>).localPoint = point(1, 0); },
      },
      {
        code: 'EDGE_READABILITY_TARGET_PORT_MISMATCH', path: '$["routes"][0]["targetPort"]',
        mutate: route => { (route.targetPort as Record<string, unknown>).point = point(9, 0); },
      },
      {
        code: 'EDGE_READABILITY_TARGET_PORT_MISMATCH', path: '$["routes"][0]["targetPort"]',
        mutate: route => { (route.targetPort as Record<string, unknown>).localPoint = point(9, 0); },
      },
      {
        code: 'EDGE_READABILITY_POINT_COUNT_MISMATCH', path: '$["routes"][0]["localPoints"]',
        mutate: route => { route.localPoints = [point(0, 0), point(5, 0), point(10, 0)]; },
      },
      {
        code: 'EDGE_READABILITY_ZERO_LENGTH_SEGMENT', path: '$["routes"][0]["points"][1]',
        mutate: route => {
          route.points = [point(0, 0), point(0, 0)];
          route.localPoints = [point(0, 0), point(0, 0)];
          (route.targetPort as Record<string, unknown>).point = point(0, 0);
          (route.targetPort as Record<string, unknown>).localPoint = point(0, 0);
        },
      },
      {
        code: 'EDGE_READABILITY_DIAGONAL_SEGMENT', path: '$["routes"][0]["points"][1]',
        mutate: route => {
          route.points = [point(0, 0), point(10, 10)];
          route.localPoints = [point(0, 0), point(10, 10)];
          (route.targetPort as Record<string, unknown>).point = point(10, 10);
          (route.targetPort as Record<string, unknown>).localPoint = point(10, 10);
        },
      },
      {
        code: 'EDGE_READABILITY_INVALID_NUMBER', path: '$["routes"][0]["points"][1]["x"]',
        mutate: route => { route.points = [point(0, 0), point(Number.POSITIVE_INFINITY, 0)]; },
      },
      {
        code: 'EDGE_READABILITY_TRANSLATION_MISMATCH', path: '$["routes"][0]["localPoints"][1]',
        mutate: route => {
          route.localPoints = [point(0, 0), point(9, 0)];
          (route.targetPort as Record<string, unknown>).localPoint = point(9, 0);
        },
      },
      {
        code: 'EDGE_READABILITY_INVALID_STRING', path: '$["routes"][0]["source"]["id"]',
        mutate: route => { (route.source as Record<string, unknown>).id = ''; },
      },
      {
        code: 'EDGE_READABILITY_INVALID_STRING', path: '$["routes"][0]["target"]["id"]',
        mutate: route => { (route.target as Record<string, unknown>).id = 42; },
      },
      {
        code: 'EDGE_READABILITY_MISSING_FIELD', path: '$["routes"][0]["source"]["id"]',
        mutate: route => { Reflect.deleteProperty(route.source as object, 'id'); },
      },
      {
        code: 'EDGE_READABILITY_NON_PLAIN_INPUT', path: '$["routes"][0]["sourcePort"]["point"]',
        mutate: route => { (route.sourcePort as Record<string, unknown>).point = []; },
      },
    ];

    for (const fixture of cases) {
      const route = structuredClone(edge('route', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
      fixture.mutate(route);
      readabilityError(() => compute(request([route])), fixture.code, fixture.path);
    }

    let nestedGetterCalls = 0;
    const accessorRoute = structuredClone(edge('accessor', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    Object.defineProperty(accessorRoute.target as object, 'workflowPath', {
      enumerable: true,
      get: () => { nestedGetterCalls += 1; return ['root']; },
    });
    readabilityError(
      () => compute(request([accessorRoute])),
      'EDGE_READABILITY_ACCESSOR_INPUT',
      '$["routes"][0]["target"]["workflowPath"]',
    );
    expect(nestedGetterCalls).toBe(0);

    const tooShort = structuredClone(edge('short', [point(0, 0), point(10, 0)])) as Record<string, unknown>;
    tooShort.points = [point(0, 0)];
    readabilityError(
      () => compute(request([tooShort])),
      'EDGE_READABILITY_ROUTE_TOO_SHORT',
      '$["routes"][0]["points"]',
    );
    readabilityError(
      () => compute(request([edge('overflow-length', [
        point(-Number.MAX_VALUE, 0), point(Number.MAX_VALUE, 0),
      ])])),
      'EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY',
      '$["routes"][0]["points"][1]',
    );
  });

  it('validates options and route/label identities independently of visible text', () => {
    readabilityError(
      () => compute(request([], { options: { crossingTreatment: 'arc', treatmentSize: 8, maxOperations: 10_000 } })),
      'EDGE_READABILITY_INVALID_TREATMENT',
      '$["options"]["crossingTreatment"]',
    );
    for (const treatmentSize of [0, Number.NaN]) {
      readabilityError(
        () => compute(request([], { options: { crossingTreatment: 'bridge', treatmentSize, maxOperations: 10_000 } })),
        treatmentSize === 0 ? 'EDGE_READABILITY_INVALID_TREATMENT_SIZE' : 'EDGE_READABILITY_INVALID_NUMBER',
        '$["options"]["treatmentSize"]',
      );
    }
    readabilityError(
      () => compute(request([], { options: { crossingTreatment: 'bridge', treatmentSize: 8, maxOperations: 1.5 } })),
      'EDGE_READABILITY_INVALID_OPERATION_LIMIT',
      '$["options"]["maxOperations"]',
    );

    const known = edge('known', [point(0, 0), point(10, 0)]);
    readabilityError(
      () => compute(request([known], {
        labels: [{ workflowPath: ['root'], edgeId: 'missing', text: '   ', sourcePath: ['else'] }],
      })),
      'EDGE_READABILITY_UNKNOWN_LABEL_ROUTE',
      '$["labels"][0]["edgeId"]',
    );
    readabilityError(
      () => compute(request([known], {
        labels: [
          { workflowPath: ['root'], edgeId: 'known', text: '', sourcePath: ['a'] },
          { workflowPath: ['root'], edgeId: 'known', text: '', sourcePath: ['b'] },
        ],
      })),
      'EDGE_READABILITY_DUPLICATE_LABEL',
      '$["labels"][1]["edgeId"]',
    );
    expect(compute(request([known], {
      labels: [{ workflowPath: ['root'], edgeId: 'known', text: '   ', sourcePath: ['next'] }],
    })).labels).toEqual([]);

    readabilityError(
      () => compute(request([
        edge('duplicate', [point(0, 0), point(10, 0)]),
        edge('duplicate', [point(0, 10), point(10, 10)]),
      ])),
      'EDGE_READABILITY_DUPLICATE_ROUTE',
      '$["routes"][1]["id"]',
    );
  });

  it('handles occurrence-aware topology and keeps distinct crossings for one edge pair', () => {
    const splitStraight = edge('horizontal', [point(0, 5), point(5, 5), point(10, 5)]);
    const vertical = edge('vertical', [point(5, 0), point(5, 10)]);
    expect(rows(compute(request([vertical, splitStraight])).crossings)).toHaveLength(1);

    const cornerA = edge('corner-a', [point(0, 5), point(5, 5), point(5, 10)]);
    const cornerB = edge('corner-b', [point(5, 0), point(5, 5), point(10, 5)]);
    expect(compute(request([cornerA, cornerB]))).toEqual(expect.objectContaining({ crossings: [] }));

    const signedZeroEndpoint = edge('zero-endpoint', [point(-1, 0), point(0, 0)]);
    const signedZeroTouch = edge('zero-touch', [point(-0, -0), point(-0, 1)]);
    expect(compute(request([signedZeroTouch, signedZeroEndpoint])).crossings).toEqual([]);

    const revisiting = edge('revisit', [
      point(5, 5), point(10, 5), point(10, 10), point(0, 10), point(0, 5), point(5, 5), point(5, 0),
    ]);
    const through = edge('through', [point(2, 5), point(8, 5)]);
    expect(rows(compute(request([revisiting, through])).crossings)).toEqual([
      expect.objectContaining({ point: point(5, 5), edgeIds: ['revisit', 'through'] }),
    ]);

    const snake = edge('snake', [point(0, 2), point(10, 2), point(10, 8), point(0, 8)]);
    const twice = edge('twice', [point(5, 0), point(5, 10)]);
    expect(rows(compute(request([twice, snake])).crossings).map(crossing => crossing.point)).toEqual([
      point(5, 2), point(5, 8),
    ]);

    const disjointVisits = edge('disjoint-visits', [
      point(-2, 0), point(0, 0), point(0, 2), point(2, 2), point(2, 0), point(0, 0), point(0, -2),
    ]);
    const turningTouch = edge('turning-touch', [point(0, -3), point(0, 0), point(-3, 0)]);
    expect(compute(request([turningTouch, disjointVisits])).crossings).toEqual([]);
  });

  it('clamps treatments in route direction and reports actual size for short segments', () => {
    const horizontal = edge('a-horizontal', [point(0, 2), point(10, 2)]);
    const descending = edge('z-descending', [point(5, 10), point(5, 0)]);
    const offCentre = compute(request([descending, horizontal], {
      options: { crossingTreatment: 'gap', treatmentSize: 8, maxOperations: 10_000 },
    }));
    expect((rows(offCentre.crossings)[0]!.treatment as Row)).toEqual(expect.objectContaining({
      size: 8, from: point(5, 8), to: point(5, 0),
    }));

    const short = edge('z-short', [point(5, 0), point(5, 4)]);
    const clamped = compute(request([short, horizontal], {
      options: { crossingTreatment: 'halo', treatmentSize: 8, maxOperations: 10_000 },
    }));
    expect((rows(clamped.crossings)[0]!.treatment as Row)).toEqual(expect.objectContaining({
      size: 4, from: point(5, 0), to: point(5, 4),
    }));

    const subnormalHorizontal = edge('a-subnormal-h', [point(-Number.MIN_VALUE, 0), point(Number.MIN_VALUE, 0)]);
    const subnormalVertical = edge('z-subnormal-v', [point(0, -Number.MIN_VALUE), point(0, Number.MIN_VALUE)]);
    const subnormal = compute(request([subnormalVertical, subnormalHorizontal], {
      options: { crossingTreatment: 'bridge', treatmentSize: Number.MIN_VALUE, maxOperations: 10_000 },
    }));
    expect((rows(subnormal.crossings)[0]!.treatment as Row)).toEqual(expect.objectContaining({
      size: Number.MIN_VALUE, from: point(0, 0), to: point(0, Number.MIN_VALUE),
    }));

    const signedZeroHorizontal = edge('a-zero-h', [point(-2, 0), point(2, 0)]);
    const signedZeroVertical = edge('z-zero-v', [point(-0, -2), point(-0, 2)]);
    const signedZero = compute(request([signedZeroVertical, signedZeroHorizontal], {
      options: { crossingTreatment: 'elevation', treatmentSize: 2, maxOperations: 10_000 },
    }));
    const signedTreatment = rows(signedZero.crossings)[0]!.treatment as Row;
    expect(Object.is((signedTreatment.from as Point).x, -0)).toBe(true);
    expect(signedTreatment).toEqual(expect.objectContaining({ size: 2, from: point(-0, -1), to: point(-0, 1) }));

    const translatedHorizontal = edge(
      'a-translated-h', [point(100, 202), point(110, 202)], ['translated'], [point(0, 2), point(10, 2)],
    );
    const translatedDescending = edge(
      'z-translated-v', [point(105, 210), point(105, 200)], ['translated'], [point(5, 10), point(5, 0)],
    );
    const translated = compute(request([translatedDescending, translatedHorizontal], {
      options: { crossingTreatment: 'gap', treatmentSize: 8, maxOperations: 10_000 },
    }));
    expect((rows(translated.crossings)[0]!.treatment as Row)).toEqual(expect.objectContaining({
      size: 8,
      from: point(105, 208), to: point(105, 200),
      localFrom: point(5, 8), localTo: point(5, 0),
    }));

    const ulp = 2 ** 971;
    const extremeHorizontal = edge('z-extreme', [
      point(Number.MAX_VALUE - 4 * ulp, 0), point(Number.MAX_VALUE, 0),
    ]);
    const extremeVertical = edge('a-extreme-cross', [
      point(Number.MAX_VALUE - ulp, -1), point(Number.MAX_VALUE - ulp, 1),
    ]);
    const extreme = compute(request([extremeHorizontal, extremeVertical], {
      options: { crossingTreatment: 'halo', treatmentSize: 4 * ulp, maxOperations: 10_000 },
    }));
    expect((rows(extreme.crossings)[0]!.treatment as Row)).toEqual(expect.objectContaining({
      from: point(Number.MAX_VALUE - 4 * ulp, 0), to: point(Number.MAX_VALUE, 0),
    }));
  });

  it('uses UTF-16 ordering and stable multi-segment label tie-breaking', () => {
    const astral = edge('😀', [point(0, 5), point(10, 5)]);
    const privateUse = edge('\uE000', [point(5, 0), point(5, 10)]);
    const crossing = compute(request([privateUse, astral]));
    expect(rows(crossing.routes).map(route => route.id)).toEqual(['😀', '\uE000']);
    expect((rows(crossing.crossings)[0]!.treatment as Row).edgeId).toBe('\uE000');

    const bent = edge('bent', [point(100, 200), point(100, 220), point(120, 220)], ['nested'], [
      point(0, 0), point(0, 20), point(20, 20),
    ]);
    const flat = edge('flat', [point(100, 230), point(120, 230)], ['nested'], [point(0, 30), point(20, 30)]);
    const bentLabel = { workflowPath: ['nested'], edgeId: 'bent', text: 'condition', role: 'false', sourcePath: ['next', 'else'] };
    const flatLabel = { workflowPath: ['nested'], edgeId: 'flat', text: 'fallback', sourcePath: ['next'] };
    const result = compute(request([bent, flat], { labels: [flatLabel, bentLabel] }));
    const reordered = compute(request([flat, bent], { labels: [bentLabel, flatLabel] }));
    expect(reordered).toEqual(result);
    expect(rows(result.labels)[0]).toEqual({
      workflowPath: ['nested'], edgeId: 'bent', text: 'condition', role: 'false', sourcePath: ['next', 'else'],
      segmentIndex: 0, anchor: point(100, 210), localAnchor: point(0, 10), orientation: 'vertical',
    });
  });

  it('accepts eight ULPs, rejects nine, and normalizes the complete same-scope route graph', () => {
    const frame = 1.5;
    const frame8 = nextUp(frame, 8);
    const frame9 = nextUp(frame, 9);
    const canonical = edge('a', [point(frame, 0), point(frame + 10, 0)], ['root'], [point(0, 0), point(10, 0)]);
    const accepted = edge('b', [point(frame8, -5), point(frame8, 5)], ['root'], [
      point(0, -5), point(0, 5),
    ]);
    const acceptedResult = compute(request([accepted, canonical], {
      labels: [{ workflowPath: ['root'], edgeId: 'b', text: 'branch', sourcePath: ['next'] }],
    }));
    const acceptedReversed = compute(request([canonical, accepted], {
      labels: [{ workflowPath: ['root'], edgeId: 'b', text: 'branch', sourcePath: ['next'] }],
    }));
    expect(acceptedReversed).toEqual(acceptedResult);
    const normalizedB = rows(acceptedResult.routes)[1]!;
    expect(normalizedB.localPoints).toEqual([point(frame8 - frame, -5), point(frame8 - frame, 5)]);
    expect((normalizedB.sourcePort as Row).localPoint).toEqual(point(frame8 - frame, -5));
    expect((normalizedB.targetPort as Row).localPoint).toEqual(point(frame8 - frame, 5));
    expect(rows(acceptedResult.crossings)[0]).toEqual(expect.objectContaining({
      point: point(frame8, 0), localPoint: point(frame8 - frame, 0),
      treatment: expect.objectContaining({
        from: point(frame8, -4), to: point(frame8, 4),
        localFrom: point(frame8 - frame, -4), localTo: point(frame8 - frame, 4),
      }),
    }));
    expect(rows(acceptedResult.labels)[0]).toEqual(expect.objectContaining({
      anchor: point(frame8, 0), localAnchor: point(frame8 - frame, 0),
    }));

    const rejected = edge('b', [point(frame9, -5), point(frame9, 5)], ['root'], [
      point(0, -5), point(0, 5),
    ]);
    readabilityError(
      () => compute(request([canonical, rejected])),
      'EDGE_READABILITY_SCOPE_FRAME_MISMATCH',
      '$["routes"][1]',
    );

    const negativeFrame = -1.5;
    const negative8 = nextUp(negativeFrame, 8);
    const negative9 = nextUp(negativeFrame, 9);
    const negativeCanonical = edge(
      'a-negative', [point(negativeFrame, 20), point(negativeFrame + 10, 20)], ['negative'], [point(0, 20), point(10, 20)],
    );
    const negativeAccepted = edge(
      'b-negative', [point(negative8, 15), point(negative8, 25)], ['negative'], [point(0, 15), point(0, 25)],
    );
    expect(compute(request([negativeAccepted, negativeCanonical])).status).toBe('readable');
    const negativeRejected = edge(
      'b-negative', [point(negative9, 15), point(negative9, 25)], ['negative'], [point(0, 15), point(0, 25)],
    );
    readabilityError(
      () => compute(request([negativeCanonical, negativeRejected])),
      'EDGE_READABILITY_SCOPE_FRAME_MISMATCH',
      '$["routes"][1]',
    );
  });

  it('enforces exact and overflow crossing-instruction ceilings incrementally', () => {
    const horizontal = Array.from({ length: 100 }, (_, index) => edge(
      `h-${String(index).padStart(3, '0')}`,
      [point(-1, index), point(101, index)],
    ));
    const vertical = Array.from({ length: 101 }, (_, index) => edge(
      `v-${String(index).padStart(3, '0')}`,
      [point(index, -1), point(index, 100)],
    ));
    const options = { crossingTreatment: 'bridge', treatmentSize: 0.5, maxOperations: 100_000_000 };
    const exact = compute(request([...horizontal, ...vertical.slice(0, 100)], { options }));
    expect(exact.status).toBe('readable');
    expect(rows(exact.crossings)).toHaveLength(10_000);

    const overflow = compute(request([...horizontal, ...vertical], { options }));
    expect(overflow.status).toBe('fallback');
    expect(rows(overflow.diagnostics)).toEqual([
      expect.objectContaining({ code: 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED', path: '$' }),
    ]);
    expect(overflow.crossings).toEqual([]);
    assertCompleteFallback(overflow, 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED');
    readabilityError(
      () => compute(request([...horizontal, ...vertical], {
        labels: [{ workflowPath: ['root'], edgeId: 'missing', text: '', sourcePath: ['next'] }],
        options,
      })),
      'EDGE_READABILITY_UNKNOWN_LABEL_ROUTE',
      '$["labels"][0]["edgeId"]',
    );
    readabilityError(
      () => compute(request([...horizontal, ...vertical], {
        labels: [
          { workflowPath: ['root'], edgeId: 'h-000', text: '', sourcePath: ['a'] },
          { workflowPath: ['root'], edgeId: 'h-000', text: '   ', sourcePath: ['b'] },
        ],
        options,
      })),
      'EDGE_READABILITY_DUPLICATE_LABEL',
      '$["labels"][1]["edgeId"]',
    );
  });

  it('enforces exact and overflow label-instruction ceilings incrementally', () => {
    const build = (length: number): Row => {
      const routes = Array.from({ length }, (_, index) => edge(
        `route-${String(index).padStart(4, '0')}`,
        [point(0, index), point(10, index)],
        [`scope-${index}`],
      ));
      const labels = routes.map(route => ({
        workflowPath: route.workflowPath,
        edgeId: route.id,
        text: 'branch',
        sourcePath: ['next'],
      }));
      return request(routes, {
        labels,
        options: { crossingTreatment: 'bridge', treatmentSize: 1, maxOperations: 100_000_000 },
      });
    };

    const exact = compute(build(5_000));
    expect(exact.status).toBe('readable');
    expect(rows(exact.labels)).toHaveLength(5_000);
    const overflowInput = build(5_001);
    const overflow = compute(overflowInput);
    expect(overflow.status).toBe('fallback');
    expect(rows(overflow.diagnostics)).toEqual([
      expect.objectContaining({ code: 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED', path: '$' }),
    ]);
    expect(overflow.labels).toEqual([]);
    assertCompleteFallback(overflow, 'EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED');
  });
});

describe('owned readability reuse preserves consumer-visible admission and geometry', () => {
  const owned = (input: Row) => {
    // The local fixture helpers build the complete request shape behind Row.
    const producer = input as unknown as EdgeReadabilityRequest;
    return computeOwnedEdgeReadability(producer);
  };

  it('readmits mutable nested producers under a shallow-frozen request and preserves signed zero', () => {
    const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const route = edge('route', points, ['owned-reuse-mutation']);
    const label = {
      workflowPath: ['owned-reuse-mutation'], edgeId: 'route',
      text: 'before', role: 'branch', sourcePath: ['next'],
    };
    const input = Object.freeze(request([route], { labels: [label] }));
    const before = owned(input);
    expect(before).toEqual(compute(input));
    expect(owned(input)).toEqual(before);

    points[0]!.x = -0;
    points[1]!.x = 20;
    const sourcePort = route.sourcePort as { side: string; offset: number };
    // edge() constructs these mutable endpoint records before hiding them in Row.
    const source = route.source as { id: string };
    sourcePort.side = 'top';
    sourcePort.offset = -0;
    source.id = 'changed-source';
    label.text = 'after';
    label.role = 'conditional';
    label.sourcePath[0] = 'branch';

    const after = owned(input);
    expect(after).toEqual(compute(input));
    expect(Object.is(after.routes[0]!.points[0]!.x, -0)).toBe(true);
    expect(Object.is(after.routes[0]!.sourcePort.offset, -0)).toBe(true);
    expect(after.labels[0]).toEqual(expect.objectContaining({
      text: 'after', role: 'conditional', sourcePath: ['branch'], anchor: { x: 10, y: 0 },
    }));
    expect(before.routes[0]!.points[1]).toEqual({ x: 10, y: 0 });
    expect(before.labels[0]).toEqual(expect.objectContaining({ text: 'before', sourcePath: ['next'] }));
    expect(owned(input)).toEqual(after);

    sourcePort.offset = -1;
    readabilityError(() => owned(input), 'EDGE_READABILITY_INVALID_PORT_OFFSET', '$["routes"][0]["sourcePort"]["offset"]');
  });

  it('keeps ordered reservation failures exact across fresh low budgets after normal reuse', () => {
    const routes = [
      edge('horizontal', [point(0, 5), point(10, 5)], ['owned-reuse-budget']),
      edge('vertical', [point(5, 0), point(5, 10)], ['owned-reuse-budget']),
    ];
    const labels = [{
      workflowPath: ['owned-reuse-budget'], edgeId: 'horizontal', text: 'branch', sourcePath: ['next'],
    }];
    const build = (maxOperations: number): Row => request(routes, {
      labels, options: { crossingTreatment: 'bridge', treatmentSize: 2, maxOperations },
    });
    const normal = owned(build(100_000));
    expect(normal).toEqual(compute(build(100_000)));
    expect(owned(build(100_000))).toEqual(normal);
    const used = normal.operationCount.used;
    for (const budget of [0, 1, 100, used - 1, used]) {
      const expected = compute(build(budget));
      expect(owned(build(budget))).toEqual(expected);
      expect(owned(build(budget))).toEqual(expected);
      expect(expected.status).toBe(budget < used ? 'fallback' : 'readable');
    }
  });
});
