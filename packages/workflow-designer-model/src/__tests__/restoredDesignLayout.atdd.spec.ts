import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type ComputeInitialLayout = (request: Row) => Row;

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];
const pathKey = (value: unknown): string => JSON.stringify(value);
const point = (x: number, y: number): Row => ({ x, y });
const size = (width: number, height: number): Row => ({ width, height });

const requireCompute = (): ComputeInitialLayout => {
  const candidate = api.computeInitialLayout;
  expect(candidate, 'public computeInitialLayout contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error('Missing public computeInitialLayout');
  return candidate as unknown as ComputeInitialLayout;
};

const options = (overrides: Row = {}): Row => ({
  direction: 'right',
  horizontalGap: 80,
  verticalGap: 40,
  workflowPadding: 24,
  groupPadding: 16,
  maxOperations: 1_000_000,
  ...overrides,
});

const node = (
  id: string,
  workflowPath: readonly string[] = ['root'],
  width = 120,
  height = 60,
  overrides: Row = {},
): MutableRow => ({ id, workflowPath, size: { width, height }, ...overrides });

const route = (
  id: string,
  sourceId: string,
  targetId: string,
  workflowPath: readonly string[] = ['root'],
): MutableRow => ({
  id,
  workflowPath,
  source: { workflowPath, id: sourceId },
  target: { workflowPath, id: targetId },
});

const presentationNode = (
  workflowPath: readonly string[],
  nodeId: string,
  geometry: Row = {},
  overrides: Row = {},
): MutableRow => ({ workflowPath, nodeId, ...geometry, ...overrides });

const presentation = (nodes: readonly Row[], overrides: Row = {}): Row => ({
  nodes,
  edges: [],
  workflows: [],
  ...overrides,
});

const request = (
  sceneOverrides: Row = {},
  requestOverrides: Row = {},
  optionOverrides: Row = {},
): Row => {
  const declaredNodes = Array.isArray(sceneOverrides.nodes) ? sceneOverrides.nodes : [];
  const declaredWorkflows = Array.isArray(sceneOverrides.workflows)
    ? sceneOverrides.workflows
    : [{ workflowPath: ['root'] }];
  const workflows = declaredWorkflows.map((value) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    const workflow = row(value);
    if (Object.hasOwn(workflow, 'entryStepIdentity')) return workflow;
    const identities = declaredNodes
      .filter(candidate => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate))
      .map(candidate => row(candidate))
      .filter(candidate => pathKey(candidate.workflowPath) === pathKey(workflow.workflowPath))
      .map(candidate => candidate.id)
      .filter((identity): identity is string => typeof identity === 'string')
      .sort();
    return { ...workflow, entryStepIdentity: identities[0] ?? '__empty-workflow-entry__' };
  });
  return {
    scene: {
      workflowPath: ['root'],
      groups: [],
      nodes: [],
      routes: [],
      ...sceneOverrides,
      workflows,
    },
    options: options(optionOverrides),
    ...requestOverrides,
  };
};

const compute = (input: Row): Row => requireCompute()(input);

const layoutNode = (
  result: Row,
  workflowPath: readonly string[],
  nodeId: string,
): Row => {
  const match = rows(result.nodes).find(candidate => (
    pathKey(candidate.workflowPath) === pathKey(workflowPath) && candidate.id === nodeId
  ));
  expect(match, `node ${pathKey(workflowPath)}:${nodeId}`).toBeDefined();
  return match as Row;
};

const boundsOf = (
  result: Row,
  workflowPath: readonly string[],
  nodeId: string,
  field: 'bounds' | 'localBounds' = 'bounds',
): Row => row(layoutNode(result, workflowPath, nodeId)[field]);

const containerBoundsOf = (
  result: Row,
  collection: 'groups' | 'workflows',
  workflowPath: readonly string[],
  id?: string,
  field: 'bounds' | 'localBounds' = 'bounds',
): Row => {
  const match = rows(result[collection]).find(candidate => (
    pathKey(candidate.workflowPath) === pathKey(workflowPath)
    && (id === undefined || candidate.id === id)
  ));
  expect(match, `${collection} ${pathKey(workflowPath)}:${id ?? ''}`).toBeDefined();
  return row((match as Row)[field]);
};

const rightOf = (bounds: Row): number => Number(bounds.x) + Number(bounds.width);
const bottomOf = (bounds: Row): number => Number(bounds.y) + Number(bounds.height);
const overlaps = (left: Row, right: Row): boolean => (
  Number(left.x) < rightOf(right)
  && rightOf(left) > Number(right.x)
  && Number(left.y) < bottomOf(right)
  && bottomOf(left) > Number(right.y)
);
const contains = (container: Row, content: Row): boolean => (
  Number(content.x) >= Number(container.x)
  && Number(content.y) >= Number(container.y)
  && rightOf(content) <= rightOf(container)
  && bottomOf(content) <= bottomOf(container)
);

const geometryProjection = (result: Row): Row => ({
  status: result.status,
  workflows: result.workflows,
  groups: result.groups,
  nodes: result.nodes,
  diagnostics: result.diagnostics,
  operationCount: result.operationCount,
});

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as Record<string, unknown>)) assertDeepFrozen(child, seen);
};

const failureDiagnostics = (input: Row): readonly Row[] => {
  let thrown: unknown;
  try {
    compute(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'invalid restored layout must reject atomically').toBeInstanceOf(Error);
  const errorType = api.InitialLayoutError;
  expect(errorType, 'public InitialLayoutError contract').toBeTypeOf('function');
  if (typeof errorType !== 'function') throw new Error('Missing public InitialLayoutError');
  expect(thrown).toBeInstanceOf(errorType as typeof Error);
  const diagnostics = rows(row(thrown).diagnostics);
  expect(diagnostics.length).toBeGreaterThan(0);
  expect(Object.isFrozen(diagnostics)).toBe(true);
  expect(diagnostics.every(Object.isFrozen)).toBe(true);
  return diagnostics;
};

const expectDeterministicFailure = (input: Row, code: string): readonly Row[] => {
  const first = failureDiagnostics(input);
  const second = failureDiagnostics(input);
  expect(second).toEqual(first);
  expect(first).toContainEqual(expect.objectContaining({
    code,
    severity: 'error',
    path: expect.any(String),
  }));
  return first;
};

describe('Story 3.5 — preserve restored design during layout', () => {
  it('preserves restored position and size independently while auto-laying missing geometry (AC1)', () => {
    const scene = {
      nodes: [
        node('auto', ['root'], 70, 35),
        node('position-only', ['root'], 80, 40),
        node('size-only', ['root'], 90, 45),
        node('position-and-size', ['root'], 100, 50),
      ],
    };
    const automatic = compute(request(scene));
    const restored = compute(request(scene, {
      presentation: presentation([
        presentationNode(['root'], 'position-only', { position: point(700, 300) }),
        presentationNode(['root'], 'size-only', { size: size(230, 110) }),
        presentationNode(['root'], 'position-and-size', {
          position: point(900, 420),
          size: size(260, 130),
        }),
      ]),
    }));

    expect(restored.status).toBe('layout');
    expect(boundsOf(restored, ['root'], 'auto')).toEqual(boundsOf(automatic, ['root'], 'auto'));
    expect(boundsOf(restored, ['root'], 'position-only')).toEqual({
      x: 700, y: 300, width: 80, height: 40,
    });
    expect(boundsOf(restored, ['root'], 'size-only')).toMatchObject({
      width: 230,
      height: 110,
    });
    expect(boundsOf(restored, ['root'], 'position-and-size')).toEqual({
      x: 900, y: 420, width: 260, height: 130,
    });
  });

  it('uses a restored size during sibling placement and enclosing-container sizing (AC1, AC4)', () => {
    const result = compute(request({
      groups: [{ id: 'container', workflowPath: ['root'] }],
      nodes: [
        node('large', ['root'], 60, 30, { parentGroupId: 'container' }),
        node('sibling', ['root'], 70, 35, { parentGroupId: 'container' }),
      ],
    }, {
      presentation: presentation([
        presentationNode(['root'], 'large', { size: size(240, 180) }),
      ]),
    }));

    const large = boundsOf(result, ['root'], 'large');
    const sibling = boundsOf(result, ['root'], 'sibling');
    const group = containerBoundsOf(result, 'groups', ['root'], 'container');
    const workflow = containerBoundsOf(result, 'workflows', ['root']);
    expect(large).toMatchObject({ width: 240, height: 180 });
    expect(overlaps(large, sibling)).toBe(false);
    expect(contains(group, large)).toBe(true);
    expect(contains(group, sibling)).toBe(true);
    expect(contains(workflow, group)).toBe(true);
  });

  it('keeps far restored positions exact while expanding group and workflow bounds (AC1, AC4)', () => {
    const result = compute(request({
      groups: [{ id: 'container', workflowPath: ['root'] }],
      nodes: [
        node('far-positive', ['root'], 90, 45, { parentGroupId: 'container' }),
        node('far-negative', ['root'], 70, 35, { parentGroupId: 'container' }),
      ],
    }, {
      presentation: presentation([
        presentationNode(['root'], 'far-positive', { position: point(2_000, 1_500) }),
        presentationNode(['root'], 'far-negative', { position: point(-2_000, -1_500) }),
      ]),
    }));

    const positive = boundsOf(result, ['root'], 'far-positive');
    const negative = boundsOf(result, ['root'], 'far-negative');
    const group = containerBoundsOf(result, 'groups', ['root'], 'container');
    const workflow = containerBoundsOf(result, 'workflows', ['root']);
    expect(positive).toEqual({ x: 2_000, y: 1_500, width: 90, height: 45 });
    expect(negative).toEqual({ x: -2_000, y: -1_500, width: 70, height: 35 });
    expect(contains(group, positive)).toBe(true);
    expect(contains(group, negative)).toBe(true);
    expect(contains(workflow, group)).toBe(true);
    expect(contains(workflow, positive)).toBe(true);
    expect(contains(workflow, negative)).toBe(true);
  });

  it('recomputes nested coordinate frames around exact negative and far restored positions (AC1, AC4)', () => {
    const rootPath = ['root'];
    const childPath = ['root', 'child'];
    const grandchildPath = ['root', 'child', 'grandchild'];
    const scene = {
      workflows: [
        { workflowPath: rootPath },
        { workflowPath: childPath, parentWorkflowPath: rootPath },
        { workflowPath: grandchildPath, parentWorkflowPath: childPath },
      ],
      groups: [
        { id: 'child-group', workflowPath: childPath },
        { id: 'grandchild-group', workflowPath: grandchildPath },
      ],
      nodes: [
        node('root-anchor', rootPath, 80, 40),
        node('child-negative', childPath, 90, 45, { parentGroupId: 'child-group' }),
        node('grandchild-negative', grandchildPath, 100, 50, { parentGroupId: 'grandchild-group' }),
        node('grandchild-far', grandchildPath, 110, 55, { parentGroupId: 'grandchild-group' }),
      ],
    };
    const automatic = compute(request(scene));
    const originalChild = containerBoundsOf(automatic, 'workflows', childPath);
    const originalGrandchild = containerBoundsOf(automatic, 'workflows', grandchildPath);
    const restoredPositions = {
      childNegative: point(-900, -700),
      grandchildNegative: point(-1_200, -800),
      grandchildFar: point(2_200, 1_600),
    };
    const result = compute(request(scene, {
      presentation: presentation([
        presentationNode(childPath, 'child-negative', {
          position: restoredPositions.childNegative,
        }),
        presentationNode(grandchildPath, 'grandchild-negative', {
          position: restoredPositions.grandchildNegative,
        }),
        presentationNode(grandchildPath, 'grandchild-far', {
          position: restoredPositions.grandchildFar,
        }),
      ]),
    }));

    expect(boundsOf(result, childPath, 'child-negative')).toEqual({
      x: Number(originalChild.x) - 900,
      y: Number(originalChild.y) - 700,
      width: 90,
      height: 45,
    });
    expect(boundsOf(result, grandchildPath, 'grandchild-negative')).toEqual({
      x: Number(originalGrandchild.x) - 1_200,
      y: Number(originalGrandchild.y) - 800,
      width: 100,
      height: 50,
    });
    expect(boundsOf(result, grandchildPath, 'grandchild-far')).toEqual({
      x: Number(originalGrandchild.x) + 2_200,
      y: Number(originalGrandchild.y) + 1_600,
      width: 110,
      height: 55,
    });

    const workflowPaths = [rootPath, childPath, grandchildPath];
    for (let index = 0; index < workflowPaths.length; index += 1) {
      const workflowPath = workflowPaths[index]!;
      const absolute = containerBoundsOf(result, 'workflows', workflowPath);
      const local = containerBoundsOf(result, 'workflows', workflowPath, undefined, 'localBounds');
      if (index === 0) {
        expect(absolute).toEqual(local);
        continue;
      }
      const parent = containerBoundsOf(result, 'workflows', workflowPaths[index - 1]!);
      expect(Number(absolute.x)).toBe(Number(parent.x) + Number(local.x));
      expect(Number(absolute.y)).toBe(Number(parent.y) + Number(local.y));
      expect(contains(parent, absolute)).toBe(true);
    }

    for (const [workflowPath, nodeId] of [
      [childPath, 'child-negative'],
      [grandchildPath, 'grandchild-negative'],
      [grandchildPath, 'grandchild-far'],
    ] as const) {
      const workflow = containerBoundsOf(result, 'workflows', workflowPath);
      const absolute = boundsOf(result, workflowPath, nodeId);
      const local = boundsOf(result, workflowPath, nodeId, 'localBounds');
      expect(Number(absolute.x)).toBe(Number(workflow.x) + Number(local.x));
      expect(Number(absolute.y)).toBe(Number(workflow.y) + Number(local.y));
      expect(contains(workflow, absolute)).toBe(true);
    }

    const childGroup = containerBoundsOf(result, 'groups', childPath, 'child-group');
    const grandchildGroup = containerBoundsOf(result, 'groups', grandchildPath, 'grandchild-group');
    for (const [workflowPath, groupId, absolute] of [
      [childPath, 'child-group', childGroup],
      [grandchildPath, 'grandchild-group', grandchildGroup],
    ] as const) {
      const workflow = containerBoundsOf(result, 'workflows', workflowPath);
      const local = containerBoundsOf(result, 'groups', workflowPath, groupId, 'localBounds');
      expect(Number(absolute.x)).toBe(Number(workflow.x) + Number(local.x));
      expect(Number(absolute.y)).toBe(Number(workflow.y) + Number(local.y));
      expect(contains(workflow, absolute)).toBe(true);
    }
    expect(contains(childGroup, boundsOf(result, childPath, 'child-negative'))).toBe(true);
    expect(contains(grandchildGroup, boundsOf(result, grandchildPath, 'grandchild-negative'))).toBe(true);
    expect(contains(grandchildGroup, boundsOf(result, grandchildPath, 'grandchild-far'))).toBe(true);
  });

  it('matches by structured workflow path, keeps delimiter collisions distinct, and reports stale entries non-fatally (AC2)', () => {
    const leftPath = ['root', 'a,b', 'c'];
    const rightPath = ['root', 'a', 'b,c'];
    const workflows = [
      { workflowPath: ['root'] },
      { workflowPath: ['root', 'a,b'], parentWorkflowPath: ['root'] },
      { workflowPath: leftPath, parentWorkflowPath: ['root', 'a,b'] },
      { workflowPath: ['root', 'a'], parentWorkflowPath: ['root'] },
      { workflowPath: rightPath, parentWorkflowPath: ['root', 'a'] },
    ];
    const nodes = [
      node('root-entry'),
      node('left-parent-entry', ['root', 'a,b']),
      node('same', leftPath),
      node('right-parent-entry', ['root', 'a']),
      node('same', rightPath),
    ];
    const inputPresentation = presentation([
      presentationNode(leftPath, 'same', { position: point(11, 22), size: size(101, 51) }),
      presentationNode(rightPath, 'same', { position: point(33, 44), size: size(202, 102) }),
      presentationNode(['root', 'removed'], 'stale-node', { position: point(999, 999) }),
    ]);

    const result = compute(request({ workflows, nodes }, { presentation: inputPresentation }));

    expect(result.status).toBe('layout');
    expect(boundsOf(result, leftPath, 'same', 'localBounds')).toEqual({
      x: 11, y: 22, width: 101, height: 51,
    });
    expect(boundsOf(result, rightPath, 'same', 'localBounds')).toEqual({
      x: 33, y: 44, width: 202, height: 102,
    });
    expect(rows(result.diagnostics)).toEqual([
      expect.objectContaining({
        code: 'STALE_LAYOUT_PRESENTATION_NODE',
        severity: 'warning',
        path: '$["presentation"]["nodes"][2]',
      }),
    ]);
  });

  it('rejects duplicate presentation identities and ambiguous layout targets deterministically (AC2)', () => {
    const duplicatePresentation = request(
      { nodes: [node('same')] },
      {
        presentation: presentation([
          presentationNode(['root'], 'same', { position: point(10, 20) }),
          presentationNode(['root'], 'same', { size: size(180, 90) }),
        ]),
      },
    );
    expectDeterministicFailure(
      duplicatePresentation,
      'DUPLICATE_LAYOUT_PRESENTATION_NODE_ID',
    );

    const ambiguousLayout = request(
      { nodes: [node('same'), node('same')] },
      { presentation: presentation([presentationNode(['root'], 'same', { position: point(10, 20) })]) },
    );
    const diagnostics = expectDeterministicFailure(
      ambiguousLayout,
      'AMBIGUOUS_LAYOUT_PRESENTATION_TARGET',
    );
    expect(diagnostics.map(item => item.code)).toContain('DUPLICATE_LAYOUT_NODE_ID');
  });

  it('bypasses restored geometry only for exact relayout true and leaves presentation untouched (AC3)', () => {
    const scene = { nodes: [node('entry', ['root'], 90, 45)] };
    const restoredState = presentation([
      presentationNode(['root'], 'entry', {
        position: point(777, 333),
        size: size(240, 120),
      }),
    ]);
    const before = structuredClone(restoredState);
    const automatic = compute(request(scene));
    const implicit = compute(request(scene, { presentation: restoredState }));
    const explicitFalse = compute(request(scene, { presentation: restoredState, relayout: false }));
    const explicitTrue = compute(request(scene, { presentation: restoredState, relayout: true }));

    expect(boundsOf(implicit, ['root'], 'entry')).toEqual({
      x: 777, y: 333, width: 240, height: 120,
    });
    expect(boundsOf(explicitFalse, ['root'], 'entry')).toEqual(boundsOf(implicit, ['root'], 'entry'));
    expect({
      workflows: explicitTrue.workflows,
      groups: explicitTrue.groups,
      nodes: explicitTrue.nodes,
    }).toEqual({
      workflows: automatic.workflows,
      groups: automatic.groups,
      nodes: automatic.nodes,
    });
    expect(restoredState).toEqual(before);

    expectDeterministicFailure(
      request(scene, { presentation: restoredState, relayout: 1 }),
      'INVALID_LAYOUT_RELAYOUT',
    );
  });

  it('rejects malformed or overflowing restored geometry atomically without returning a partial preserved layout (AC4)', () => {
    const scene = { nodes: [node('good', ['root'], 80, 40), node('bad', ['root'], 120, 60)] };
    const malformed = [
      presentation([
        presentationNode(['root'], 'good', { position: point(400, 200) }),
        presentationNode(['root'], 'bad', { position: point(Number.NaN, 10) }),
      ]),
      presentation([
        presentationNode(['root'], 'good', { position: point(400, 200) }),
        presentationNode(['root'], 'bad', { size: size(0, 10) }),
      ]),
      presentation([
        presentationNode(['root'], 'good', { position: point(400, 200) }),
        presentationNode(['root'], 'bad', {
          position: point(Number.MAX_VALUE, 10),
          size: size(Number.MAX_VALUE, 20),
        }),
      ]),
      presentation([
        presentationNode(['root'], 'good', { position: point(400, 200) }),
        presentationNode(['root'], 'bad', {
          position: point(-Number.MAX_VALUE, 10),
          size: size(Number.MAX_VALUE, 20),
        }),
      ]),
      presentation([
        presentationNode(['root'], 'good', { position: point(400, 200) }),
        presentationNode(['root'], 'bad', {
          position: point(10, -Number.MAX_VALUE),
          size: size(20, Number.MAX_VALUE),
        }),
      ]),
    ];

    for (const restoredState of malformed) {
      const before = structuredClone(restoredState);
      const diagnostics = expectDeterministicFailure(
        request(scene, { presentation: restoredState }),
        'INVALID_LAYOUT_GEOMETRY',
      );
      expect(diagnostics.some(item => String(item.path).startsWith('$["presentation"]["nodes"]'))).toBe(true);
      expect(restoredState).toEqual(before);
    }
  });

  it('reads only presentation node identity and geometry while keeping sources and unrelated fields opaque, detached, and immutable (AC5)', () => {
    let unrelatedReads = 0;
    let sourceExecutions = 0;
    const sourceWorkflow: MutableRow = { id: 'workflow-secret', revision: 7 };
    const sourceStep: MutableRow = {
      id: 'step-secret',
      next: 'other',
      execute: () => { sourceExecutions += 1; },
    };
    const sourceRoute: MutableRow = {
      id: 'route-secret',
      source: 'entry',
      target: 'other',
    };
    const mutablePosition: MutableRow = { x: 321, y: 123 };
    const restoredNode: MutableRow = presentationNode(['root'], 'entry', {
      position: mutablePosition,
      size: size(180, 90),
      sourceWorkflow,
      sourceStep,
      sourceRoute,
    });
    Object.defineProperty(restoredNode, 'style', {
      enumerable: true,
      get: () => {
        unrelatedReads += 1;
        throw new Error('style must remain opaque to layout');
      },
    });
    const restoredState: MutableRow = { nodes: [restoredNode] };
    Object.defineProperty(restoredState, 'edges', {
      enumerable: true,
      get: () => {
        unrelatedReads += 1;
        throw new Error('edge waypoints must remain opaque to layout');
      },
    });
    Object.defineProperty(restoredState, 'workflows', {
      enumerable: true,
      get: () => {
        unrelatedReads += 1;
        throw new Error('collapse state must remain opaque to layout');
      },
    });

    const result = compute(request(
      {
        nodes: [node('entry', ['root'], 90, 45)],
        routes: [route('self', 'entry', 'entry')],
      },
      { presentation: restoredState },
    ));

    expect(result.status).toBe('layout');
    expect(boundsOf(result, ['root'], 'entry')).toEqual({
      x: 321, y: 123, width: 180, height: 90,
    });
    expect(unrelatedReads).toBe(0);
    expect(sourceExecutions).toBe(0);
    expect(sourceWorkflow).toEqual({ id: 'workflow-secret', revision: 7 });
    expect(sourceStep.next).toBe('other');
    expect(sourceRoute).toEqual({ id: 'route-secret', source: 'entry', target: 'other' });
    expect(Object.isFrozen(restoredState)).toBe(false);

    mutablePosition.x = 9_999;
    sourceWorkflow.revision = 8;
    sourceStep.next = 'changed';
    sourceRoute.target = 'changed';
    expect(boundsOf(result, ['root'], 'entry')).toEqual({
      x: 321, y: 123, width: 180, height: 90,
    });
    expect(JSON.stringify(result)).not.toMatch(/workflow-secret|step-secret|route-secret|style|waypoints|collapsed/);
    expect(structuredClone(result)).toEqual(result);
    assertDeepFrozen(result);
  });

  it('enforces exact fixed workflow-path and presentation-entry ceilings before indexed allocation (AC6)', () => {
    const MAX_WORKFLOW_PATH_DEPTH = 128;
    const MAX_PRESENTATION_ENTRIES = 20_000;
    const segments = Array.from(
      { length: MAX_WORKFLOW_PATH_DEPTH },
      (_, index) => `scope-${String(index).padStart(3, '0')}`,
    );
    const paths = segments.map((_, index) => segments.slice(0, index + 1));
    const workflows = paths.map((workflowPath, index) => ({
      workflowPath,
      ...(index > 0 ? { parentWorkflowPath: paths[index - 1] } : {}),
      entryStepIdentity: `node-${index}`,
    }));
    const nodes = paths.map((workflowPath, index) => node(`node-${index}`, workflowPath, 10, 10));
    const deepScene = { workflowPath: paths[0], workflows, nodes };
    const exactPath = compute(request(deepScene, {
      presentation: presentation([
        presentationNode(paths[MAX_WORKFLOW_PATH_DEPTH - 1]!, `node-${MAX_WORKFLOW_PATH_DEPTH - 1}`, {
          position: point(7, 9),
        }),
      ]),
    }, { maxOperations: 100_000_000 }));
    expect(exactPath.status).toBe('layout');
    expect(boundsOf(
      exactPath,
      paths[MAX_WORKFLOW_PATH_DEPTH - 1]!,
      `node-${MAX_WORKFLOW_PATH_DEPTH - 1}`,
      'localBounds',
    )).toMatchObject({ x: 7, y: 9 });

    expectDeterministicFailure(request(deepScene, {
      presentation: presentation([
        presentationNode([...segments, 'overflow'], 'overflow', { position: point(1, 2) }),
      ]),
    }, { maxOperations: 100_000_000 }), 'INVALID_LAYOUT_WORKFLOW_PATH');

    const exactEntries = Array.from({ length: MAX_PRESENTATION_ENTRIES }, (_, index) => (
      presentationNode(['root'], index === 0 ? 'entry' : `stale-${index}`, {
        position: point(index, index),
      })
    ));
    const exactEntryResult = compute(request(
      { nodes: [node('entry')] },
      { presentation: presentation(exactEntries) },
      { maxOperations: 1_000_000_000 },
    ));
    expect(exactEntryResult.status).toBe('layout');
    expect(rows(exactEntryResult.diagnostics).filter(
      diagnostic => diagnostic.code === 'STALE_LAYOUT_PRESENTATION_NODE',
    )).toHaveLength(MAX_PRESENTATION_ENTRIES - 1);

    let indexedDescriptorReads = 0;
    const oversizedNodes = new Proxy(new Array(MAX_PRESENTATION_ENTRIES + 1), {
      getOwnPropertyDescriptor: (target, key) => {
        if (typeof key === 'string' && /^\d+$/.test(key)) indexedDescriptorReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expectDeterministicFailure(request(
      { nodes: [node('entry')] },
      { presentation: { nodes: oversizedNodes, edges: [], workflows: [] } },
      { maxOperations: 1_000_000_000 },
    ), 'LAYOUT_COLLECTION_LIMIT_EXCEEDED');
    expect(indexedDescriptorReads).toBe(0);
  });

  it('discards restored geometry atomically when the operation budget is exhausted (AC6)', () => {
    const scene = { nodes: [node('entry', ['root'], 80, 40)] };
    const restoredState = presentation([
      presentationNode(['root'], 'entry', { position: point(900, 700), size: size(160, 80) }),
    ]);
    const automaticFallback = compute(request(scene, {}, { maxOperations: 0 }));
    const input = request(scene, { presentation: restoredState }, { maxOperations: 0 });
    const first = compute(input);
    expect(first).toEqual(compute(input));
    expect(first.status).toBe('fallback');
    expect(rows(first.diagnostics)).toContainEqual(expect.objectContaining({
      code: 'LAYOUT_OPERATION_BUDGET_EXHAUSTED', severity: 'warning',
      path: '$["options"]["maxOperations"]',
    }));
    expect(boundsOf(first, ['root'], 'entry')).toEqual(boundsOf(automaticFallback, ['root'], 'entry'));
    expect(boundsOf(first, ['root'], 'entry')).not.toMatchObject({ x: 900, y: 700 });
  });

  it('is invariant to scene, route, and presentation declaration order (AC2, AC3, AC6)', () => {
    const sceneNodes = [
      node('gamma', ['root'], 70, 35),
      node('alpha', ['root'], 90, 45),
      node('beta', ['root'], 110, 55),
    ];
    const sceneRoutes = [
      route('alpha-beta', 'alpha', 'beta'),
      route('beta-gamma', 'beta', 'gamma'),
    ];
    const restoredNodes = [
      presentationNode(['root'], 'gamma', { position: point(600, 80) }),
      presentationNode(['root'], 'alpha', { size: size(180, 90) }),
      presentationNode(['root'], 'beta', { position: point(300, 40), size: size(140, 70) }),
    ];

    const first = compute(request(
      { nodes: sceneNodes, routes: sceneRoutes },
      { presentation: presentation(restoredNodes) },
    ));
    const second = compute(request(
      { nodes: [...sceneNodes].reverse(), routes: [...sceneRoutes].reverse() },
      { presentation: presentation([...restoredNodes].reverse()) },
    ));

    expect(geometryProjection(second)).toEqual(geometryProjection(first));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
