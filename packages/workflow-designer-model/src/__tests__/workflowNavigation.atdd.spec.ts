import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type PublicOperation = (input: Row) => Row;
type FocusKind = 'node' | 'route';
type TierName = 'T1' | 'T2' | 'T3';

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const requirePublicOperation = (
  name: 'computeWorkflowNavigation' | 'applyViewportNavigation',
): PublicOperation => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as unknown as PublicOperation;
};

const compute = (input: Row): Row => requirePublicOperation('computeWorkflowNavigation')(input);
const applyViewport = (input: Row): Row => requirePublicOperation('applyViewportNavigation')(input);

const point = (x: number, y: number): Row => ({ x, y });
const bounds = (x: number, y: number, width = 80, height = 40): Row => ({
  x, y, width, height,
});
const endpoint = (workflowPath: readonly string[], id: string): Row => ({ workflowPath, id });
const identity = (kind: FocusKind, workflowPath: readonly string[], id: string): Row => ({
  kind, workflowPath, id,
});
const identityKey = (value: unknown): string => {
  const candidate = row(value);
  return JSON.stringify([candidate.workflowPath, candidate.kind, candidate.id]);
};
const focusedIdentityKeys = (result: Row): readonly string[] => rows(row(result.accessibility).items)
  .filter(item => item.focused === true)
  .map(item => identityKey(item.identity));


const node = (
  id: string,
  rectangle: Row,
  workflowPath: readonly string[] = ['root'],
  overrides: Row = {},
): MutableRow => ({
  id,
  workflowPath,
  kind: 'step',
  bounds: rectangle,
  accessibleName: `Step ${id}`,
  visualLabel: id,
  ...overrides,
});

const route = (
  id: string,
  sourceId: string,
  targetId: string,
  routePoints: readonly Row[],
  workflowPath: readonly string[] = ['root'],
  sourcePath: readonly string[] = workflowPath,
  targetPath: readonly string[] = workflowPath,
  overrides: Row = {},
): MutableRow => ({
  id,
  workflowPath,
  source: endpoint(sourcePath, sourceId),
  target: endpoint(targetPath, targetId),
  points: routePoints,
  accessibleName: `Route ${id}`,
  visualLabel: id,
  ...overrides,
});

const scene = (
  sceneNodes: readonly unknown[],
  sceneRoutes: readonly unknown[],
  overrides: Row = {},
): Row => ({
  workflowPath: ['root'],
  nodes: sceneNodes,
  routes: sceneRoutes,
  ...overrides,
});

const options = (overrides: Row = {}): Row => ({
  maxOperations: 100_000,
  maxOverscan: 128,
  ...overrides,
});

const request = (navigationScene: Row, overrides: Row = {}): Row => ({
  scene: navigationScene,
  viewport: { x: -20, y: -20, width: 480, height: 280, scale: 1, overscan: 40 },
  selection: { nodes: [], routes: [] },
  diagnostics: [],
  preferences: { reducedMotion: false, highContrast: false, pointer: 'fine' },
  semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
  options: options(),
  ...overrides,
});

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as Record<string, unknown>)) assertDeepFrozen(child, seen);
};

const captureNavigationFailure = (input: Row): Row => {
  let thrown: unknown;
  try {
    compute(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'invalid navigation input must reject atomically').toBeInstanceOf(Error);
  expect(api.WorkflowNavigationError, 'public WorkflowNavigationError contract').toBeTypeOf('function');
  expect(thrown).toBeInstanceOf(api.WorkflowNavigationError as typeof Error);
  return row(thrown);
};

const expectNavigationFailure = (input: Row, code: string): Row => {
  const first = captureNavigationFailure(input);
  const second = captureNavigationFailure(input);
  expect(second).toEqual(first);
  expect(rows(first.diagnostics).map(diagnostic => diagnostic.code)).toContain(code);
  expect(Object.isFrozen(first)).toBe(true);
  expect(Object.isFrozen(first.diagnostics)).toBe(true);
  return first;
};

const centerForIndex = (index: number): Row => point(
  (index % 50) * 120 + 40,
  Math.floor(index / 50) * 80 + 20,
);

const TIER_CONFIG = {
  T1: { nodes: 100, routes: 200, depth: 4, maxOperations: 1_000_000 },
  T2: { nodes: 500, routes: 1_000, depth: 8, maxOperations: 5_000_000 },
  T3: { nodes: 2_000, routes: 4_000, depth: 12, maxOperations: 25_000_000 },
} as const;

const tierFixture = (tier: TierName): Row => {
  const config = TIER_CONFIG[tier];
  const workflowPath = Array.from(
    { length: config.depth },
    (_, index) => index === 0 ? 'root' : `nested-${index}`,
  );
  const fixtureNodes = Array.from({ length: config.nodes }, (_, index) => {
    const center = centerForIndex(index);
    return node(
      `node-${String(index).padStart(4, '0')}`,
      bounds(Number(center.x) - 40, Number(center.y) - 20),
      workflowPath,
      { accessibleName: `${tier} workflow step ${index}` },
    );
  });
  const fixtureRoutes = Array.from({ length: config.routes }, (_, index) => {
    const sourceIndex = index % config.nodes;
    const targetIndex = (index * 17 + 1) % config.nodes;
    return route(
      `route-${String(index).padStart(4, '0')}`,
      `node-${String(sourceIndex).padStart(4, '0')}`,
      `node-${String(targetIndex).padStart(4, '0')}`,
      [centerForIndex(sourceIndex), centerForIndex(targetIndex)],
      workflowPath,
      workflowPath,
      workflowPath,
      { accessibleName: `${tier} workflow route ${index}` },
    );
  });
  return request(scene(fixtureNodes, fixtureRoutes), {
    viewport: { x: 0, y: 0, width: 800, height: 600, scale: 1, overscan: 40 },
    options: options({ maxOperations: config.maxOperations }),
  });
};

const indexedReadCounter = (length: number): Readonly<{
  value: readonly unknown[];
  reads: () => number;
}> => {
  let indexedReads = 0;
  const value = new Proxy(new Array(length), {
    getOwnPropertyDescriptor: (target, key) => {
      if (typeof key === 'string' && /^\d+$/.test(key)) indexedReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  return { value, reads: () => indexedReads };
};

// RED: remove these skips when the Story 3.6 public model contracts are implemented.
describe('Story 3.6 — navigate large workflows accessibly', () => {
  it('keeps visibility, semantic counts, overview geometry, and path-collision identities deterministic (AC1)', () => {
    const leftPath = ['root', 'a,b', 'c'];
    const rightPath = ['root', 'a', 'b,c'];
    const firstNode = node('same', bounds(0, 0), leftPath, {
      accessibleName: 'Left collision path',
    });
    const secondNode = node('same', bounds(180, 0), rightPath, {
      accessibleName: 'Right collision path',
    });
    const farNode = node('far', bounds(1_200, 900), ['root'], {
      accessibleName: 'Off-screen workflow step',
    });
    const crossing = route(
      'crossing',
      'same',
      'far',
      [point(40, 20), point(1_240, 920)],
      ['root'],
      leftPath,
      ['root'],
      { accessibleName: 'Route crossing the viewport' },
    );
    const farRoute = route(
      'far-route',
      'far',
      'far',
      [point(1_240, 920), point(1_300, 920)],
      ['root'],
      ['root'],
      ['root'],
      { accessibleName: 'Entirely off-screen route' },
    );
    const input = request(scene([firstNode, secondNode, farNode], [crossing, farRoute]), {
      viewport: { x: -20, y: -20, width: 320, height: 120, scale: 0.5, overscan: 1_000 },
    });
    const reordered = request(scene(
      [farNode, secondNode, firstNode],
      [farRoute, crossing],
    ), {
      viewport: row(input.viewport),
    });
  
    const result = compute(input);
    expect(compute(reordered)).toEqual(result);
    expect(result.status).toBe('computed');
  
    const visibility = row(result.visibility);
    expect(visibility.overscan).toBe(128);
    expect(rows(visibility.visibleNodes).map(identityKey)).toEqual(expect.arrayContaining([
      identityKey(identity('node', leftPath, 'same')),
      identityKey(identity('node', rightPath, 'same')),
    ]));
    expect(rows(visibility.virtualizedNodes).map(identityKey)).toContain(
      identityKey(identity('node', ['root'], 'far')),
    );
    expect(rows(visibility.visibleRoutes).map(identityKey)).toContain(
      identityKey(identity('route', ['root'], 'crossing')),
    );
    expect(rows(visibility.virtualizedRoutes).map(identityKey)).toContain(
      identityKey(identity('route', ['root'], 'far-route')),
    );
    expect(identityKey(identity('node', leftPath, 'same'))).not.toBe(
      identityKey(identity('node', rightPath, 'same')),
    );
  
    expect(result.counts).toEqual({ nodes: 3, routes: 2, focusableItems: 5 });
    expect(result.semanticZoom).toEqual({
      level: 'compact', showPorts: false, showContent: false,
    });
    expect(row(compute({
      ...input,
      viewport: { ...row(input.viewport), scale: 0.29 },
    }).semanticZoom)).toEqual({ level: 'overview', showPorts: false, showContent: false });
    expect(row(compute({
      ...input,
      viewport: { ...row(input.viewport), scale: 0.3 },
    }).semanticZoom)).toEqual({ level: 'compact', showPorts: false, showContent: false });
    expect(row(compute({
      ...input,
      viewport: { ...row(input.viewport), scale: 0.75 },
    }).semanticZoom)).toEqual({ level: 'detail', showPorts: true, showContent: true });
    expect(rows(result.outline)).toHaveLength(3);
    expect(row(result.minimap)).toEqual(expect.objectContaining({ nodeCount: 3, routeCount: 2 }));
    const fitBounds = row(row(result.fit).bounds);
    expect(Number(fitBounds.x)).toBeLessThanOrEqual(0);
    expect(Number(fitBounds.y)).toBeLessThanOrEqual(0);
    expect(Number(fitBounds.x) + Number(fitBounds.width)).toBeGreaterThanOrEqual(1_300);
    expect(Number(fitBounds.y) + Number(fitBounds.height)).toBeGreaterThanOrEqual(940);
    expect(rows(row(result.accessibility).items)).toHaveLength(5);
    const hugePath = ['root', 'huge'];
    const hugeCrossing = route(
      'huge-crossing',
      'huge-source',
      'huge-target',
      [point(-1e155, -1e155), point(1e155, 1e155)],
      hugePath,
      hugePath,
      hugePath,
    );
    const hugeResult = compute(request(scene([
      node('huge-source', bounds(-1e155, -1e155), hugePath),
      node('huge-target', bounds(1e155, 1e155), hugePath),
    ], [hugeCrossing])));
    expect(rows(row(hugeResult.visibility).visibleRoutes).map(identityKey)).toContain(
      identityKey(identity('route', hugePath, 'huge-crossing')),
    );
    expectNavigationFailure(request(scene([], []), {
      viewport: {
        x: Number.MAX_VALUE,
        y: 0,
        width: Number.MAX_VALUE,
        height: 100,
        scale: 1,
        overscan: 0,
      },
    }), 'NAVIGATION_INVALID_VIEWPORT');

  });

  it('moves directional focus across nodes and routes with geometry and UTF-16 identity ties (AC2)', () => {
    const path = ['root'];
    const origin = node('origin', bounds(0, 0, 20, 20), path, {
      accessibleName: 'Origin step',
    });
    const target = node('target', bounds(200, 0, 20, 20), path, {
      accessibleName: 'Target step',
    });
    const below = node('below', bounds(40, 100, 20, 20), path, {
      accessibleName: 'Below step',
    });
    const routeA = route(
      'A', 'origin', 'target', [point(40, 10), point(60, 10)], path, path, path,
      { accessibleName: 'Primary route' },
    );
    const routeEmoji = route(
      '😀', 'origin', 'target', [point(40, 10), point(60, 10)], path, path, path,
      { accessibleName: 'Emoji route' },
    );
    const navigationScene = scene([origin, target, below], [routeEmoji, routeA]);
    const current = identity('node', path, 'origin');
  
    const right = compute(request(navigationScene, {
      navigation: { command: 'right', current },
    }));
    const reordered = compute(request(scene(
      [below, target, origin],
      [routeA, routeEmoji],
    ), {
      navigation: { command: 'right', current },
    }));
    expect(reordered.focus).toEqual(right.focus);
    expect(right.focus).toEqual({
      identity: identity('route', path, 'A'),
      accessibleName: 'Primary route',
      kind: 'route',
      position: 2,
      count: 5,
      wrapped: false,
    });
  
    const down = compute(request(navigationScene, {
      navigation: { command: 'down', current: identity('route', path, 'A') },
    }));
    expect(down.focus).toEqual(expect.objectContaining({
      identity: identity('node', path, 'below'),
      accessibleName: 'Below step',
      kind: 'node',
      count: 5,
      wrapped: false,
    }));

    const magnitude = Number.MAX_VALUE / 4;
    const extremeOrigin = node('extreme-origin', bounds(-magnitude, 0), path);
    const trueNearest = node('z-true-nearest', bounds(magnitude, 0), path);
    const axisBiasedFarther = node(
      'a-axis-biased-farther',
      bounds(magnitude * 0.9, magnitude * 1.9),
      path,
    );
    const extreme = compute(request(scene([
      axisBiasedFarther,
      trueNearest,
      extremeOrigin,
    ], []), {
      navigation: { command: 'right', current: identity('node', path, 'extreme-origin') },
    }));
    expect(extreme.focus).toEqual(expect.objectContaining({
      identity: identity('node', path, 'z-true-nearest'),
    }));
  });

  it('uses canonical next/previous order for nodes and routes, wraps, starts missing focus, and diagnoses invalid focus (AC2)', () => {
    const path = ['root'];
    const start = node('start', bounds(0, 0, 20, 20), path, {
      accessibleName: 'Start step',
    });
    const end = node('end', bounds(100, 0, 20, 20), path, {
      accessibleName: 'End step',
    });
    const connector = route(
      'connector', 'start', 'end', [point(30, 10), point(90, 10)], path, path, path,
      { accessibleName: 'Start to end route' },
    );
    const navigationScene = scene([end, start], [connector]);
  
    const missingCurrent = compute(request(navigationScene, {
      navigation: { command: 'next' },
      selection: {
        nodes: [],
        routes: [],
        focus: identity('route', path, 'connector'),
      },
    }));
    expect(missingCurrent.focus).toEqual({
      identity: identity('node', path, 'start'),
      accessibleName: 'Start step',
      kind: 'node',
      position: 1,
      count: 3,
      wrapped: false,
    });
    expect(focusedIdentityKeys(missingCurrent)).toEqual([
      identityKey(identity('node', path, 'start')),
    ]);
  
    const next = compute(request(navigationScene, {
      navigation: { command: 'next', current: identity('node', path, 'start') },
      selection: { nodes: [], routes: [], focus: identity('node', path, 'start') },
    }));
    expect(next.focus).toEqual(expect.objectContaining({
      identity: identity('route', path, 'connector'), position: 2, count: 3, wrapped: false,
    }));
    expect(focusedIdentityKeys(next)).toEqual([
      identityKey(identity('route', path, 'connector')),
    ]);
  
    const wrappedNext = compute(request(navigationScene, {
      navigation: { command: 'next', current: identity('node', path, 'end') },
      selection: { nodes: [], routes: [], focus: identity('node', path, 'end') },
    }));
    expect(wrappedNext.focus).toEqual(expect.objectContaining({
      identity: identity('node', path, 'start'), position: 1, count: 3, wrapped: true,
    }));
    expect(focusedIdentityKeys(wrappedNext)).toEqual([
      identityKey(identity('node', path, 'start')),
    ]);
  
    const wrappedPrevious = compute(request(navigationScene, {
      navigation: { command: 'previous', current: identity('node', path, 'start') },
      selection: { nodes: [], routes: [], focus: identity('node', path, 'start') },
    }));
    expect(wrappedPrevious.focus).toEqual(expect.objectContaining({
      identity: identity('node', path, 'end'), position: 3, count: 3, wrapped: true,
    }));
    expect(focusedIdentityKeys(wrappedPrevious)).toEqual([
      identityKey(identity('node', path, 'end')),
    ]);

    const leadingRoute = route(
      'leading-route',
      'only-node',
      'only-node',
      [point(-120, 10), point(-80, 10)],
      path,
      path,
      path,
    );
    const routeFirstScene = scene([node('only-node', bounds(0, 0), path)], [leadingRoute]);
    const wrappedRoute = compute(request(routeFirstScene, {
      selection: { nodes: [], routes: [], focus: identity('node', path, 'only-node') },
      navigation: { command: 'next', current: identity('node', path, 'only-node') },
    }));
    expect(wrappedRoute.focus).toEqual(expect.objectContaining({
      identity: identity('route', path, 'leading-route'),
      wrapped: true,
    }));
    expect(focusedIdentityKeys(wrappedRoute)).toEqual([
      identityKey(identity('route', path, 'leading-route')),
    ]);
  
    const invalid = compute(request(navigationScene, {
      selection: { nodes: [], routes: [], focus: identity('node', path, 'start') },
      navigation: { command: 'next', current: identity('route', path, 'missing') },
    }));
    expect(invalid.focus).toBeNull();
    expect(rows(invalid.diagnostics)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'NAVIGATION_CURRENT_FOCUS_NOT_FOUND', severity: 'error' }),
    ]));
    const startItem = rows(row(invalid.accessibility).items).find(
      item => identityKey(item.identity) === identityKey(identity('node', path, 'start')),
    );
    expect(startItem).toEqual(expect.objectContaining({ focused: true }));
  });

  it('applies pure renderer-neutral zoom, pan, and fit with normalized bounds and keyboard instructions (AC3)', () => {
    const viewport = { x: 10, y: 20, width: 400, height: 300, scale: 1 };
    const limits = { minScale: 0.25, maxScale: 4 };
  
    const zoomed = applyViewport({
      viewport,
      operation: { kind: 'zoom', factor: 10, anchor: point(200, 150) },
      limits,
      trigger: 'keyboard',
    });
    expect(row(zoomed.viewport).scale).toBe(4);
    expect(row(zoomed.viewport)).toEqual({
      x: 160, y: 132.5, width: 400, height: 300, scale: 4,
    });
    expect(zoomed.instruction).toEqual(expect.objectContaining({
      operation: 'zoom', keyboardSupported: true,
      keyboardCommands: ['Control++', 'Control+-'],
    }));
  
    const panned = applyViewport({
      viewport,
      operation: { kind: 'pan', delta: point(25, -15) },
      limits,
      trigger: 'keyboard',
    });
    expect(panned.viewport).toEqual({ x: 35, y: 5, width: 400, height: 300, scale: 1 });
    expect(panned.instruction).toEqual(expect.objectContaining({
      operation: 'pan', keyboardSupported: true,
      keyboardCommands: ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'],
    }));
  
    const fitTarget = bounds(100, 50, 200, 100);
    const fitted = applyViewport({
      viewport,
      operation: { kind: 'fit', bounds: fitTarget, padding: 20 },
      limits,
      trigger: 'keyboard',
    });
    const fittedViewport = row(fitted.viewport);
    expect([
      fittedViewport.x,
      fittedViewport.y,
      fittedViewport.width,
      fittedViewport.height,
      fittedViewport.scale,
    ].every(value => typeof value === 'number' && Number.isFinite(value))).toBe(true);
    expect(Number(fittedViewport.scale)).toBeGreaterThanOrEqual(0.25);
    expect(Number(fittedViewport.scale)).toBeLessThanOrEqual(4);
    expect(Number(fittedViewport.x)).toBeLessThanOrEqual(100);
    expect(Number(fittedViewport.y)).toBeLessThanOrEqual(50);
    expect(
      Number(fittedViewport.x) + Number(fittedViewport.width) / Number(fittedViewport.scale),
    ).toBeGreaterThanOrEqual(300);
    expect(
      Number(fittedViewport.y) + Number(fittedViewport.height) / Number(fittedViewport.scale),
    ).toBeGreaterThanOrEqual(150);
    expect(fitted.instruction).toEqual(expect.objectContaining({
      operation: 'fit', keyboardSupported: true, keyboardCommands: ['0'],
    }));
    expect(() => applyViewport({
      viewport: { x: 0, y: 0, width: Number.MAX_VALUE, height: 300, scale: Number.MIN_VALUE },
      operation: { kind: 'pan', delta: point(0, 0) },
      limits,
      trigger: 'keyboard',
    })).toThrow(api.WorkflowNavigationError as typeof Error);
  
    expect(viewport).toEqual({ x: 10, y: 20, width: 400, height: 300, scale: 1 });
    expect(structuredClone(zoomed)).toEqual(zoomed);
    expect(structuredClone(panned)).toEqual(panned);
    expect(structuredClone(fitted)).toEqual(fitted);
    assertDeepFrozen(zoomed);
    assertDeepFrozen(panned);
    assertDeepFrozen(fitted);
    expect(JSON.stringify([zoomed, panned, fitted])).not.toMatch(/document|element|animationFrame|renderer|callback/i);
  });

  it('retains full names and complete graph, viewport, selection, and diagnostic summaries off screen (AC4)', () => {
    const fullNodeName = 'Synchronize every customer record with the downstream platform without truncating this accessible value';
    const fullRouteName = 'Conditional route: continue only when every customer record has been validated';
    const diagnosticMessage = 'Validation failed for the complete customer synchronization route';
    const path = ['root', 'customers'];
    const near = node('near', bounds(0, 0), path, {
      accessibleName: 'Load customers', visualLabel: 'Load customers',
    });
    const far = node('far', bounds(2_000, 2_000), path, {
      accessibleName: fullNodeName,
      visualLabel: 'Synchronize every customer record with…',
    });
    const conditional = route(
      'conditional', 'near', 'far', [point(80, 20), point(2_000, 2_020)],
      path, path, path,
      { accessibleName: fullRouteName, visualLabel: 'Continue when validated…' },
    );
    const focusedIdentity = identity('node', path, 'far');
    const result = compute(request(scene([near, far], [conditional]), {
      viewport: { x: -10, y: -10, width: 200, height: 100, scale: 1, overscan: 0 },
      selection: {
        nodes: [focusedIdentity], routes: [identity('route', path, 'conditional')], focus: focusedIdentity,
      },
      diagnostics: [{
        id: 'diagnostic-1', severity: 'warning', message: diagnosticMessage,
        target: identity('route', path, 'conditional'),
      }],
    }));
    const accessibility = row(result.accessibility);
    expect(accessibility.graphSummary).toMatch(/2 nodes.*1 route/i);
    expect(accessibility.viewportSummary).toMatch(/1 visible.*1 virtualized/i);
    expect(accessibility.selectionSummary).toMatch(/1 node.*1 route/i);
    expect(accessibility.diagnosticSummary).toContain(diagnosticMessage);
  
    const items = rows(accessibility.items);
    expect(items.find(item => identityKey(item.identity) === identityKey(focusedIdentity))).toEqual(
      expect.objectContaining({
        accessibleName: fullNodeName,
        visualLabel: 'Synchronize every customer record with…',
        fullValue: fullNodeName,
        truncated: true,
        selected: true,
        focused: true,
      }),
    );
    expect(items.find(
      item => identityKey(item.identity) === identityKey(identity('route', path, 'conditional')),
    )).toEqual(expect.objectContaining({
      accessibleName: fullRouteName,
      fullValue: fullRouteName,
      selected: true,
    }));
    expect(items.find(
      item => identityKey(item.identity) === identityKey(identity('node', path, 'near')),
    )).toEqual(expect.objectContaining({ truncated: false }));
    const missingIdentity = identity('node', path, 'missing');
    const unresolvedSelection = compute(request(scene([near, far], [conditional]), {
      selection: { nodes: [missingIdentity], routes: [], focus: missingIdentity },
    }));
    expect(row(unresolvedSelection.accessibility).selectionSummary).toMatch(/0 nodes.*0 routes/i);
    expect(rows(unresolvedSelection.diagnostics).map(item => item.code)).toEqual(expect.arrayContaining([
      'NAVIGATION_SELECTION_NOT_FOUND',
      'NAVIGATION_SELECTION_FOCUS_NOT_FOUND',
    ]));
    expect(result.focus).toBeNull();
  });

  it('emits explicit reduced-motion, non-color, touch-safe, and non-hover preference instructions (AC4)', () => {
    const result = compute(request(scene([
      node('only', bounds(0, 0), ['root'], { accessibleName: 'Only step' }),
    ], []), {
      preferences: { reducedMotion: true, highContrast: true, pointer: 'coarse' },
    }));
    const presentation = row(result.presentation);
    expect(presentation.motion).toEqual({
      animateTransitions: false,
      instruction: 'Apply viewport and focus changes without animation.',
    });
    expect(presentation.contrast).toEqual({
      highContrast: true,
      instruction: 'Use system high-contrast colors with the non-color focus and diagnostic cues.',
    });
    expect(presentation.focusCue).toEqual(expect.objectContaining({
      visible: true,
      usesColorOnly: false,
      cue: 'outline-and-indicator',
    }));
    expect(presentation.diagnosticCue).toEqual(expect.objectContaining({
      usesColorOnly: false,
      includesText: true,
      cue: 'shape-icon-and-text',
    }));
    expect(presentation.pointer).toEqual({
      minimumTargetSize: { width: 44, height: 44 },
      hoverRequired: false,
      instruction: 'Expose every hover action as a persistent touch-safe control.',
    });
    expect(row(result.accessibility).diagnosticSummary).toBe('No diagnostics');
    const finePresentation = row(compute(request(scene([
      node('fine', bounds(0, 0)),
    ], []))).presentation);
    expect(finePresentation.contrast).toEqual({
      highContrast: false,
      instruction: 'Preserve non-color focus and diagnostic cues in the active color scheme.',
    });
    expect(finePresentation.pointer).toEqual({
      minimumTargetSize: { width: 24, height: 24 },
      hoverRequired: false,
      instruction: 'Expose every hover action through focus and a persistent control.',
    });
  });

  it('guards every declared field and rejects accessors, sparse data, hostile geometry, duplicates, cycles, and reflection failures atomically (AC5)', () => {
    let knownGetterCalls = 0;
    const accessorNode = node('accessor', bounds(0, 0));
    Object.defineProperty(accessorNode, 'bounds', {
      enumerable: true,
      get: () => {
        knownGetterCalls += 1;
        throw new Error('known getter must not execute');
      },
    });
    expectNavigationFailure(
      request(scene([accessorNode], [])),
      'NAVIGATION_ACCESSOR_NOT_ALLOWED',
    );
    expect(knownGetterCalls).toBe(0);
  
    let navigationGetterCalls = 0;
    const accessorNavigation: MutableRow = {};
    Object.defineProperty(accessorNavigation, 'command', {
      enumerable: true,
      get: () => {
        navigationGetterCalls += 1;
        throw new Error('navigation getter must not execute');
      },
    });
    expectNavigationFailure(
      request(scene([node('clean', bounds(0, 0))], []), { navigation: accessorNavigation }),
      'NAVIGATION_ACCESSOR_NOT_ALLOWED',
    );
    expect(navigationGetterCalls).toBe(0);
  
    const sparseNodes = Object.assign(new Array(2), { 0: node('present', bounds(0, 0)) });
    expectNavigationFailure(
      request(scene(sparseNodes, [])),
      'NAVIGATION_COLLECTION_NOT_DENSE',
    );
    expectNavigationFailure(
      request(scene([node('nan', bounds(Number.NaN, 0))], [])),
      'NAVIGATION_INVALID_BOUNDS',
    );
    expectNavigationFailure(
      request(scene([
        node('duplicate', bounds(0, 0)),
        node('duplicate', bounds(100, 0)),
      ], [])),
      'NAVIGATION_DUPLICATE_IDENTITY',
    );
  
    const cyclicPath: unknown[] = ['root'];
    cyclicPath.push(cyclicPath);
    expectNavigationFailure(
      request(scene([
        node('cyclic', bounds(0, 0), cyclicPath as unknown as readonly string[]),
      ], [])),
      'NAVIGATION_CYCLIC_VALUE',
    );
  
    const revokedBounds = Proxy.revocable(bounds(0, 0), {});
    revokedBounds.revoke();
    expectNavigationFailure(
      request(scene([node('revoked', bounds(0, 0), ['root'], {
        bounds: revokedBounds.proxy,
      })], [])),
      'NAVIGATION_REFLECTION_FAILED',
    );
  
    let unrelatedGetterCalls = 0;
    const opaqueNode = node('opaque', bounds(0, 0));
    Object.defineProperty(opaqueNode, 'hostPayload', {
      enumerable: true,
      get: () => {
        unrelatedGetterCalls += 1;
        throw new Error('unrelated getter must remain opaque');
      },
    });
    expect(compute(request(scene([opaqueNode], []))).status).toBe('computed');
    expect(unrelatedGetterCalls).toBe(0);
  });

  it('returns detached deeply frozen clone-safe output without traversing or mutating opaque source data (AC5)', () => {
    const opaqueSource = Object.freeze({
      workflowId: 'source-workflow',
      business: Object.freeze({ tenant: 'north' }),
      execute: () => 'must remain opaque',
    });
    const mutablePath = ['root', 'child'];
    const mutableBounds: MutableRow = { x: 0, y: 0, width: 80, height: 40 };
    const mutableNode = node('mutable', mutableBounds, mutablePath, {
      accessibleName: 'Original full name',
      sourceWorkflow: opaqueSource,
    });
    const sourceSnapshot = {
      path: [...mutablePath],
      bounds: { ...mutableBounds },
      name: mutableNode.accessibleName,
      tenant: opaqueSource.business.tenant,
    };
  
    const result = compute(request(scene([mutableNode], [])));
    mutablePath[1] = 'changed';
    mutableBounds.x = 999;
    mutableNode.accessibleName = 'Changed name';
  
    expect(sourceSnapshot).toEqual({
      path: ['root', 'child'],
      bounds: { x: 0, y: 0, width: 80, height: 40 },
      name: 'Original full name',
      tenant: 'north',
    });
    const accessibleItem = rows(row(result.accessibility).items)[0];
    expect(accessibleItem).toEqual(expect.objectContaining({
      identity: identity('node', ['root', 'child'], 'mutable'),
      accessibleName: 'Original full name',
    }));
    expect(JSON.stringify(result)).not.toContain('source-workflow');
    expect(JSON.stringify(result)).not.toContain('north');
    expect(structuredClone(result)).toEqual(result);
    assertDeepFrozen(result);
    expect(() => {
      (row(rows(row(result.accessibility).items)[0]) as MutableRow).accessibleName = 'mutated';
    }).toThrow(TypeError);
  });

  it('enforces exact node, route, diagnostic, depth, and output ceilings and rejects one-over before indexed allocation (AC5, AC6)', () => {
    const MAX_NODES = 2_000;
    const MAX_ROUTES = 4_000;
    const MAX_DIAGNOSTICS = 10_000;
    const MAX_WORKFLOW_DEPTH = 12;
    const exactDiagnostics = Array.from({ length: MAX_DIAGNOSTICS }, (_, index) => ({
      id: `diagnostic-${index}`,
      severity: 'info',
      message: `Diagnostic ${index}`,
    }));
    const exactInput = {
      ...tierFixture('T3'),
      diagnostics: exactDiagnostics,
      options: options({ maxOperations: 100_000_000 }),
    };
    const exact = compute(exactInput);
    expect(exact.counts).toEqual({
      nodes: MAX_NODES,
      routes: MAX_ROUTES,
      focusableItems: MAX_NODES + MAX_ROUTES,
    });
    expect(rows(exact.diagnostics)).toHaveLength(MAX_DIAGNOSTICS);
    expect(rows(row(exact.accessibility).items)).toHaveLength(MAX_NODES + MAX_ROUTES);
    expect(rows(exact.outline).length).toBeLessThanOrEqual(MAX_NODES);
    expect(rows(row(exact.minimap).nodes).length).toBeLessThanOrEqual(MAX_NODES);
    expect(rows(row(exact.minimap).routes).length).toBeLessThanOrEqual(MAX_ROUTES);
  
    const oversizedNodes = indexedReadCounter(MAX_NODES + 1);
    expectNavigationFailure(
      request(scene(oversizedNodes.value, []), {
        options: options({ maxOperations: 100_000_000 }),
      }),
      'NAVIGATION_NODE_LIMIT_EXCEEDED',
    );
    expect(oversizedNodes.reads()).toBe(0);
  
    const oversizedRoutes = indexedReadCounter(MAX_ROUTES + 1);
    expectNavigationFailure(
      request(scene([node('anchor', bounds(0, 0))], oversizedRoutes.value), {
        options: options({ maxOperations: 100_000_000 }),
      }),
      'NAVIGATION_ROUTE_LIMIT_EXCEEDED',
    );
    expect(oversizedRoutes.reads()).toBe(0);
  
    const oversizedDiagnostics = indexedReadCounter(MAX_DIAGNOSTICS + 1);
    expectNavigationFailure(
      request(scene([node('anchor', bounds(0, 0))], []), {
        diagnostics: oversizedDiagnostics.value,
        options: options({ maxOperations: 100_000_000 }),
      }),
      'NAVIGATION_DIAGNOSTIC_LIMIT_EXCEEDED',
    );
    expect(oversizedDiagnostics.reads()).toBe(0);
  
    const overDepthPath = Array.from(
      { length: MAX_WORKFLOW_DEPTH + 1 },
      (_, index) => index === 0 ? 'root' : `nested-${index}`,
    );
    expectNavigationFailure(
      request(scene([node('too-deep', bounds(0, 0), overDepthPath)], [])),
      'NAVIGATION_WORKFLOW_PATH_LIMIT_EXCEEDED',
    );
  });

  it('accepts the independently pinned N budget and rejects N-1 without partial navigation output (AC6)', () => {
    const EXPECTED_OPERATIONS = 512;
    const path = ['root'];
    const navigationScene = scene([
      node('a', bounds(0, 0), path, { accessibleName: 'Step A' }),
      node('b', bounds(120, 0), path, { accessibleName: 'Step B' }),
      node('c', bounds(240, 0), path, { accessibleName: 'Step C' }),
    ], [
      route('a-b', 'a', 'b', [point(80, 20), point(120, 20)], path),
      route('b-c', 'b', 'c', [point(200, 20), point(240, 20)], path),
    ]);
    const exactInput = request(navigationScene, {
      navigation: { command: 'next', current: identity('node', path, 'a') },
      options: options({ maxOperations: EXPECTED_OPERATIONS }),
    });
    const exact = compute(exactInput);
    expect(exact.status).toBe('computed');
    expect(exact.operationCount).toEqual({
      limit: EXPECTED_OPERATIONS,
      used: EXPECTED_OPERATIONS,
      exhausted: false,
      measurement: 'operation-count',
    });
    expect(exact.counts).toEqual({ nodes: 3, routes: 2, focusableItems: 5 });
  
    const oneBelowInput = request(navigationScene, {
      navigation: { command: 'next', current: identity('node', path, 'a') },
      options: options({ maxOperations: EXPECTED_OPERATIONS - 1 }),
    });
    const failure = expectNavigationFailure(oneBelowInput, 'NAVIGATION_BUDGET_EXCEEDED');
    expect(failure.operationCount).toEqual(expect.objectContaining({
      limit: EXPECTED_OPERATIONS - 1,
      used: EXPECTED_OPERATIONS - 1,
      exhausted: true,
      measurement: 'operation-count',
    }));
    expect(failure).not.toHaveProperty('visibility');
    expect(failure).not.toHaveProperty('outline');
    expect(failure).not.toHaveProperty('minimap');
    expect(failure).not.toHaveProperty('accessibility');
    expect(failure).not.toHaveProperty('focus');
  });

  it('completes T1, T2, and T3 with pinned deterministic budgets and complete semantics without wall-clock assertions (AC6)', () => {
    for (const tier of ['T1', 'T2', 'T3'] as const) {
      const config = TIER_CONFIG[tier];
      const input = tierFixture(tier);
      const first = compute(input);
      const second = compute(input);
  
      expect(second).toEqual(first);
      expect(first.status).toBe('computed');
      expect(first.counts).toEqual({
        nodes: config.nodes,
        routes: config.routes,
        focusableItems: config.nodes + config.routes,
      });
      expect(rows(row(first.accessibility).items)).toHaveLength(config.nodes + config.routes);
      expect(new Set(rows(row(first.accessibility).items).map(item => identityKey(item.identity))).size).toBe(
        config.nodes + config.routes,
      );
      expect(row(first.operationCount)).toEqual(expect.objectContaining({
        limit: config.maxOperations,
        exhausted: false,
        measurement: 'operation-count',
      }));
      expect(Number(row(first.operationCount).used)).toBeLessThanOrEqual(config.maxOperations);
      expect(rows(first.diagnostics).some(diagnostic => diagnostic.severity === 'error')).toBe(false);
      expect(structuredClone(first)).toEqual(first);
      assertDeepFrozen(first);
  
      let observedDepth = 0;
      for (const item of rows(row(first.accessibility).items)) {
        const itemIdentity = row(item.identity);
        const workflowPath = itemIdentity.workflowPath as readonly unknown[];
        if (workflowPath.length > observedDepth) observedDepth = workflowPath.length;
      }
      expect(observedDepth).toBe(config.depth);
    }
  });
});
