import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import {
  computeOwnedInitialLayout, createCompilerLayoutDesignNode, createCompilerLayoutEndpoint,
  createCompilerLayoutNode, createCompilerLayoutRoute, createCompilerLayoutWorkflow,
} from '../ownedInitialLayout.js';
import type { InitialLayoutRequest, InitialLayoutResult } from '../initialLayout.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type ComputeInitialLayout = (input: Row) => Row;

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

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
  maxOperations: 10_000,
  ...overrides,
});

const endpoint = (workflowPath: readonly string[], id: string): Row => ({ workflowPath, id });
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
  source: endpoint(workflowPath, sourceId),
  target: endpoint(workflowPath, targetId),
});

const ownDataValue = (source: object, field: PropertyKey): unknown => {
  try {
    const descriptor = Reflect.getOwnPropertyDescriptor(source, field);
    return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
  } catch {
    return undefined;
  }
};

const request = (scene: Row, optionOverrides: Row = {}): Row => {
  const sceneNodes = Array.isArray(scene.nodes) ? scene.nodes : [];
  const declaredWorkflows = Array.isArray(scene.workflows)
    ? scene.workflows
    : [{ workflowPath: ['root'] }];
  const workflows = declaredWorkflows.map((value) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    const workflow = value as Row;
    if (Object.hasOwn(workflow, 'entryStepIdentity')) return workflow;
    const workflowPath = ownDataValue(workflow, 'workflowPath');
    const workflowKey = JSON.stringify(workflowPath);
    const identities: string[] = [];
    for (let index = 0; index < sceneNodes.length; index += 1) {
      const nodeValue = ownDataValue(sceneNodes, String(index));
      if (nodeValue === null || typeof nodeValue !== 'object' || Array.isArray(nodeValue)) {
        continue;
      }
      const nodePath = ownDataValue(nodeValue, 'workflowPath');
      const nodeIdentity = ownDataValue(nodeValue, 'id');
      if (JSON.stringify(nodePath) === workflowKey && typeof nodeIdentity === 'string') {
        identities.push(nodeIdentity);
      }
    }
    identities.sort();
    return {
      ...workflow,
      entryStepIdentity: identities[0] ?? '__empty-workflow-entry__',
    };
  });
  return {
    scene: {
      workflowPath: ['root'],
      groups: [],
      nodes: [],
      routes: [],
      ...scene,
      workflows,
    },
    options: options(optionOverrides),
  };
};

const compute = (input: Row): Row => requireCompute()(input);

const pathKey = (value: unknown): string => JSON.stringify(value);
const layoutItem = (
  result: Row,
  collection: 'nodes' | 'groups' | 'workflows',
  workflowPath: readonly string[],
  id?: string,
): Row => {
  const match = rows(result[collection]).find((candidate) => (
    pathKey(candidate.workflowPath) === pathKey(workflowPath)
    && (id === undefined || candidate.id === id)
  ));
  expect(match, `${collection}:${pathKey(workflowPath)}:${id ?? ''}`).toBeDefined();
  return match as Row;
};

const boundsOf = (item: Row, field: 'bounds' | 'localBounds' = 'bounds'): Row => {
  const bounds = row(item[field]);
  expect([bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)).toBe(true);
  return bounds;
};

const numberOf = (value: unknown): number => value as number;
const rightOf = (bounds: Row): number => numberOf(bounds.x) + numberOf(bounds.width);
const bottomOf = (bounds: Row): number => numberOf(bounds.y) + numberOf(bounds.height);
const overlaps = (left: Row, right: Row): boolean => (
  numberOf(left.x) < rightOf(right)
  && rightOf(left) > numberOf(right.x)
  && numberOf(left.y) < bottomOf(right)
  && bottomOf(left) > numberOf(right.y)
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

const captureFailure = (input: Row): readonly Row[] => {
  const computeLayout = requireCompute();
  let thrown: unknown;
  try {
    computeLayout(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'invalid layout input must reject atomically').toBeInstanceOf(Error);
  expect(api.InitialLayoutError).toBeTypeOf('function');
  expect(thrown).toBeInstanceOf(api.InitialLayoutError as typeof Error);
  const diagnostics = rows(row(thrown).diagnostics);
  expect(diagnostics.length).toBeGreaterThan(0);
  return diagnostics;
};

const assertDeterministicFrozenFailure = (input: Row, code: string): readonly Row[] => {
  const first = captureFailure(input);
  const second = captureFailure(input);
  expect(second).toEqual(first);
  expect(first.map(item => item.code)).toContain(code);
  expect(Object.isFrozen(first)).toBe(true);
  expect(first.every(Object.isFrozen)).toBe(true);
  return first;
};

describe('Story 3.1 — compute deterministic initial layout', () => {
  it('uses topology for layers and stable identities for ties regardless of input order or labels (AC1, AC6)', () => {
    const nodes = [
      node('beta', ['root'], 100, 50, { label: 'mutable B' }),
      node('target', ['root'], 140, 70, { label: 'mutable target' }),
      node('alpha', ['root'], 100, 50, { label: 'mutable A' }),
    ];
    const routes = [route('beta-target', 'beta', 'target'), route('alpha-target', 'alpha', 'target')];
    const first = compute(request({ nodes, routes }));
    const second = compute(request({
      nodes: [...nodes].reverse().map(item => ({ ...item, label: `changed-${item.id}` })),
      routes: [...routes].reverse(),
    }));

    expect(geometryProjection(second)).toEqual(geometryProjection(first));
    const alpha = boundsOf(layoutItem(first, 'nodes', ['root'], 'alpha'));
    const beta = boundsOf(layoutItem(first, 'nodes', ['root'], 'beta'));
    const target = boundsOf(layoutItem(first, 'nodes', ['root'], 'target'));
    expect(numberOf(target.x)).toBeGreaterThanOrEqual(rightOf(alpha) + 80);
    expect(numberOf(beta.x)).toBeGreaterThanOrEqual(rightOf(target) + 80);
    expect(first.status).toBe('layout');
  });

  it('is invariant under complete workflow, group, node, and route declaration permutations', () => {
    const workflows = [
      { workflowPath: ['root'] },
      { workflowPath: ['root', 'alpha'], parentWorkflowPath: ['root'] },
      { workflowPath: ['root', 'beta'], parentWorkflowPath: ['root'] },
    ];
    const groups = [
      { id: 'alpha-group', workflowPath: ['root', 'alpha'] },
      { id: 'beta-group', workflowPath: ['root', 'beta'] },
    ];
    const nodes = [
      node('alpha-a', ['root', 'alpha'], 80, 40, { parentGroupId: 'alpha-group' }),
      node('alpha-b', ['root', 'alpha'], 90, 45),
      node('beta-a', ['root', 'beta'], 70, 35, { parentGroupId: 'beta-group' }),
      node('root-a'),
    ];
    const routes = [route('alpha-route', 'alpha-a', 'alpha-b', ['root', 'alpha'])];
    const first = compute(request({ workflows, groups, nodes, routes }));
    const second = compute(request({
      workflows: [...workflows].reverse(),
      groups: [...groups].reverse(),
      nodes: [...nodes].reverse(),
      routes: [...routes].reverse(),
    }));
    expect(geometryProjection(second)).toEqual(geometryProjection(first));
  });

  it('composes deterministic local geometry and padded bounds for nested workflows and groups (AC2)', () => {
    const input = request({
      workflows: [
        { workflowPath: ['root'] },
        { workflowPath: ['root', 'child'], parentWorkflowPath: ['root'] },
      ],
      groups: [{ id: 'cluster', workflowPath: ['root', 'child'] }],
      nodes: [
        node('root-anchor'),
        node('inside-a', ['root', 'child'], 90, 50, { parentGroupId: 'cluster' }),
        node('inside-b', ['root', 'child'], 110, 60, { parentGroupId: 'cluster' }),
        node('outside-group', ['root', 'child'], 80, 40),
      ],
      routes: [route('inside-flow', 'inside-a', 'inside-b', ['root', 'child'])],
    });
    const first = compute(input);
    const second = compute(structuredClone(input));
    expect(geometryProjection(second)).toEqual(geometryProjection(first));

    const root = boundsOf(layoutItem(first, 'workflows', ['root']));
    const childItem = layoutItem(first, 'workflows', ['root', 'child']);
    const child = boundsOf(childItem);
    const childLocal = boundsOf(childItem, 'localBounds');
    expect(numberOf(child.x)).toBe(numberOf(root.x) + numberOf(childLocal.x));
    expect(numberOf(child.y)).toBe(numberOf(root.y) + numberOf(childLocal.y));

    const group = boundsOf(layoutItem(first, 'groups', ['root', 'child'], 'cluster'));
    for (const id of ['inside-a', 'inside-b']) {
      const item = layoutItem(first, 'nodes', ['root', 'child'], id);
      const absolute = boundsOf(item);
      const local = boundsOf(item, 'localBounds');
      expect(numberOf(absolute.x)).toBe(numberOf(child.x) + numberOf(local.x));
      expect(numberOf(absolute.y)).toBe(numberOf(child.y) + numberOf(local.y));
      expect(numberOf(absolute.x)).toBeGreaterThanOrEqual(numberOf(group.x) + 16);
      expect(numberOf(absolute.y)).toBeGreaterThanOrEqual(numberOf(group.y) + 16);
      expect(rightOf(absolute)).toBeLessThanOrEqual(rightOf(group) - 16);
      expect(bottomOf(absolute)).toBeLessThanOrEqual(bottomOf(group) - 16);
    }
    expect(numberOf(child.x)).toBeGreaterThanOrEqual(numberOf(root.x) + 24);
    expect(numberOf(child.y)).toBeGreaterThanOrEqual(numberOf(root.y) + 24);
    expect(rightOf(child)).toBeLessThanOrEqual(rightOf(root) - 24);
    expect(bottomOf(child)).toBeLessThanOrEqual(bottomOf(root) - 24);
  });

  it('terminates deterministically for cycles, self-routes, and disconnected nodes (AC3)', () => {
    const cyclicRequest = request({
      nodes: [node('cycle-b'), node('disconnected'), node('self'), node('cycle-a')],
      routes: [
        route('cycle-a-b', 'cycle-a', 'cycle-b'),
        route('cycle-b-a', 'cycle-b', 'cycle-a'),
        route('self-route', 'self', 'self'),
      ],
    });
    const first = compute(cyclicRequest);
    const second = compute(cyclicRequest);
    expect(geometryProjection(second)).toEqual(geometryProjection(first));
    const laidOut = rows(first.nodes);
    expect(laidOut.map(item => item.id)).toEqual(['cycle-a', 'cycle-b', 'disconnected', 'self']);
    expect(laidOut.every(item => Object.values(boundsOf(item)).every(Number.isFinite))).toBe(true);
    for (let left = 0; left < laidOut.length; left += 1) {
      for (let right = left + 1; right < laidOut.length; right += 1) {
        expect(overlaps(boundsOf(laidOut[left] as Row), boundsOf(laidOut[right] as Row))).toBe(false);
      }
    }
    expect(rows(first.diagnostics).map(item => item.code)).toEqual([
      'CYCLIC_LAYOUT_COMPONENT',
      'SELF_ROUTED_LAYOUT_NODE',
    ]);
  });

  it('places heterogeneous rectangles without overlap and respects configured gaps per workflow scope (AC4)', () => {
    const result = compute(request({
      workflows: [{ workflowPath: ['root'], entryStepIdentity: 'source' }],
      nodes: [node('source', ['root'], 150, 90), node('small', ['root'], 70, 30), node('large', ['root'], 180, 110)],
      routes: [route('source-small', 'source', 'small'), route('source-large', 'source', 'large')],
    }, { horizontalGap: 75, verticalGap: 35 }));
    const source = boundsOf(layoutItem(result, 'nodes', ['root'], 'source'));
    const small = boundsOf(layoutItem(result, 'nodes', ['root'], 'small'));
    const large = boundsOf(layoutItem(result, 'nodes', ['root'], 'large'));
    expect(numberOf(small.x)).toBeGreaterThanOrEqual(rightOf(source) + 75);
    expect(numberOf(large.x)).toBeGreaterThanOrEqual(rightOf(source) + 75);
    const upper = numberOf(small.y) <= numberOf(large.y) ? small : large;
    const lower = upper === small ? large : small;
    expect(numberOf(lower.y)).toBeGreaterThanOrEqual(bottomOf(upper) + 35);
    expect(overlaps(source, small)).toBe(false);
    expect(overlaps(source, large)).toBe(false);
    expect(overlaps(small, large)).toBe(false);
  });

  it('rejects malformed scenes atomically with deterministic frozen diagnostics and no caller-code execution (AC5)', () => {
    let accessorReads = 0;
    let callbackCalls = 0;
    const accessorNode: MutableRow = { workflowPath: ['root'], size: { width: 10, height: 10 } };
    Object.defineProperty(accessorNode, 'id', {
      enumerable: true,
      get: () => {
        accessorReads += 1;
        throw new Error('layout must not execute accessors');
      },
    });
    const callback = () => {
      callbackCalls += 1;
      throw new Error('layout must not execute callbacks');
    };
    const inheritedNode = Object.create({ id: 'inherited' }) as MutableRow;
    inheritedNode.workflowPath = ['root'];
    inheritedNode.size = { width: 10, height: 10 };
    const malformed = request({
      groups: [
        { id: 'group-a', workflowPath: ['root'], parentGroupId: 'group-b' },
        { id: 'group-b', workflowPath: ['root'], parentGroupId: 'group-a' },
      ],
      nodes: [
        node('duplicate'),
        node('duplicate'),
        node(' '),
        node('unknown-parent', ['root'], 10, 10, { parentGroupId: 'missing' }),
        node('invalid-size', ['root'], 0, Number.NaN),
        accessorNode,
        inheritedNode,
        node('executable', ['root'], 10, 10, { extension: callback }),
      ],
      routes: [{
        id: 'unknown-endpoint',
        workflowPath: ['root'],
        source: endpoint(['root'], 'duplicate'),
        target: endpoint(['root'], 'missing-node'),
      }],
    }, { horizontalGap: -1, maxOperations: Number.POSITIVE_INFINITY });

    const first = captureFailure(malformed);
    const second = captureFailure(malformed);
    expect(second).toEqual(first);
    expect(first.map(item => item.code)).toEqual(expect.arrayContaining([
      'DUPLICATE_LAYOUT_NODE_ID',
      'INVALID_LAYOUT_NODE_ID',
      'UNKNOWN_LAYOUT_PARENT',
      'INVALID_LAYOUT_GEOMETRY',
      'ACCESSOR_LAYOUT_VALUE',
      'NON_PLAIN_LAYOUT_VALUE',
      'EXECUTABLE_LAYOUT_VALUE',
      'UNKNOWN_LAYOUT_ROUTE_ENDPOINT',
      'CONTAINMENT_CYCLE',
      'INVALID_LAYOUT_OPTIONS',
    ]));
    expect(first.every(item => item.severity === 'error')).toBe(true);
    expect(first.every(item => typeof item.path === 'string' && item.path !== '')).toBe(true);
    expect(accessorReads).toBe(0);
    expect(callbackCalls).toBe(0);
    expect(Object.isFrozen(malformed)).toBe(false);
    expect(Object.isFrozen(row(malformed.scene))).toBe(false);
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every(Object.isFrozen)).toBe(true);
  });

  it('returns deeply immutable structured-clone-safe geometry without mutating or freezing source values (AC5, AC6)', () => {
    const sourceNode = node('source', ['root'], 120, 60);
    const sourceRoute = route('source-target', 'source', 'target');
    const input = request({ nodes: [sourceNode, node('target')], routes: [sourceRoute] });
    const before = structuredClone(input);
    const result = compute(input);

    expect(input).toEqual(before);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(row(input.scene))).toBe(false);
    expect(Object.isFrozen(sourceNode)).toBe(false);
    expect(Object.isFrozen(sourceRoute)).toBe(false);
    assertDeepFrozen(result);
    expect(structuredClone(result)).toEqual(result);
    expect(result).not.toHaveProperty('sourceSteps');
    expect(result).not.toHaveProperty('payload');
    expect(result).not.toHaveProperty('renderers');
    expect(result).not.toHaveProperty('persistence');
    expect(result).not.toBeInstanceOf(Promise);
  });

  it('preserves restored positions and exact budget outcomes after equivalent topology was previously laid out', () => {
    const makeInput = (maxOperations: number, x: number, width = 120): Row => ({
      ...request({
        nodes: [node('a', ['root'], width), node('b')],
        routes: [route('a-b', 'a', 'b')],
      }, { maxOperations }),
      presentation: { nodes: [{ workflowPath: ['root'], nodeId: 'a', position: { x, y: 41.5 } }] },
    });
    const complete = compute(makeInput(10_000, 33.5));
    expect(complete.status).toBe('layout');
    const threshold = numberOf(row(complete.operationCount).used);
    for (const budget of [0, 1, threshold - 1, threshold, threshold + 1]) {
      // Different dimensions make the target independent of preceding placement state.
      compute(makeInput(budget, 33.5, 121));
      const cold = compute(makeInput(budget, 33.5));
      compute(makeInput(budget, 10.5));
      const warm = compute(makeInput(budget, 33.5));
      expect(warm).toEqual(cold);
      if (cold.status === 'layout') {
        expect(row(layoutItem(warm, 'nodes', ['root'], 'a').localBounds))
          .toMatchObject({ x: 33.5, y: 41.5, width: 120, height: 60 });
      }
    }
  });

  it('uses a deterministic finite non-overlapping fallback when the operation budget is exhausted (AC3, AC6)', () => {
    const input = request({
      nodes: [node('c'), node('a'), node('b')],
      routes: [route('a-b', 'a', 'b'), route('b-c', 'b', 'c')],
    }, { maxOperations: 0 });
    const first = compute(input);
    const second = compute(input);
    expect(geometryProjection(second)).toEqual(geometryProjection(first));
    expect(first.status).toBe('fallback');
    expect(rows(first.diagnostics).map(item => item.code)).toEqual([
      'LAYOUT_OPERATION_BUDGET_EXHAUSTED',
    ]);
    expect(row(first.operationCount)).toMatchObject({
      limit: 0,
      exhausted: true,
      measurement: 'operation-count',
    });
    expect(numberOf(row(first.operationCount).used)).toBeGreaterThan(0);
    const laidOut = rows(first.nodes);
    expect(laidOut.map(item => item.id)).toEqual(['a', 'b', 'c']);
    for (let left = 0; left < laidOut.length; left += 1) {
      const leftBounds = boundsOf(laidOut[left] as Row);
      expect(Object.values(leftBounds).every(Number.isFinite)).toBe(true);
      for (let right = left + 1; right < laidOut.length; right += 1) {
        expect(overlaps(leftBounds, boundsOf(laidOut[right] as Row))).toBe(false);
      }
    }
  });

  it('uses the vertical axis for down layout, including nested workflow containers', () => {
    const result = compute(request({
      workflows: [
        { workflowPath: ['root'] },
        { workflowPath: ['root', 'a'], parentWorkflowPath: ['root'] },
        { workflowPath: ['root', 'b'], parentWorkflowPath: ['root'] },
      ],
      nodes: [
        node('source'),
        node('target'),
        node('a-entry', ['root', 'a']),
        node('b-entry', ['root', 'b']),
      ],
      routes: [route('source-target', 'source', 'target')],
    }, { direction: 'down' }));
    const source = boundsOf(layoutItem(result, 'nodes', ['root'], 'source'));
    const target = boundsOf(layoutItem(result, 'nodes', ['root'], 'target'));
    expect(numberOf(target.y)).toBeGreaterThanOrEqual(bottomOf(source) + 40);
    const childA = boundsOf(layoutItem(result, 'workflows', ['root', 'a']));
    const childB = boundsOf(layoutItem(result, 'workflows', ['root', 'b']));
    expect(overlaps(childA, childB)).toBe(false);
    expect(numberOf(childB.y)).toBeGreaterThanOrEqual(bottomOf(childA) + 40);
  });

  it('preserves cycle-to-downstream topology and reports a nested self-route once', () => {
    const result = compute(request({
      groups: [{ id: 'outer', workflowPath: ['root'] }],
      nodes: [
        node('a', ['root'], 60, 40, { parentGroupId: 'outer' }),
        node('b', ['root'], 60, 40, { parentGroupId: 'outer' }),
        node('later'),
        node('self', ['root'], 60, 40, { parentGroupId: 'outer' }),
      ],
      routes: [
        route('a-b', 'a', 'b'),
        route('b-a', 'b', 'a'),
        route('b-later', 'b', 'later'),
        route('self', 'self', 'self'),
      ],
    }));
    const later = boundsOf(layoutItem(result, 'nodes', ['root'], 'later'));
    const outer = boundsOf(layoutItem(result, 'groups', ['root'], 'outer'));
    expect(numberOf(later.x)).toBeGreaterThanOrEqual(rightOf(outer) + 80);
    expect(rows(result.diagnostics).filter(item => item.code === 'SELF_ROUTED_LAYOUT_NODE')).toHaveLength(1);
    expect(rows(result.diagnostics).filter(item => item.code === 'CYCLIC_LAYOUT_COMPONENT')).toHaveLength(1);
  });

  it('keeps node and group identity namespaces isolated and separates empty sibling containers', () => {
    const result = compute(request({
      groups: [
        { id: 'same', workflowPath: ['root'] },
        { id: 'empty', workflowPath: ['root'] },
      ],
      nodes: [node('same')],
    }));
    const group = boundsOf(layoutItem(result, 'groups', ['root'], 'same'));
    const empty = boundsOf(layoutItem(result, 'groups', ['root'], 'empty'));
    const sameNode = boundsOf(layoutItem(result, 'nodes', ['root'], 'same'));
    expect(overlaps(group, empty)).toBe(false);
    expect(overlaps(group, sameNode)).toBe(false);
    expect(overlaps(empty, sameNode)).toBe(false);
  });

  it('rejects cross-workflow routes, invalid workflow parent structure, and disconnected roots', () => {
    const diagnostics = captureFailure(request({
      workflows: [
        { workflowPath: ['root'] },
        { workflowPath: ['root', 'child'], parentWorkflowPath: ['wrong'] },
        { workflowPath: ['other'] },
      ],
      nodes: [node('root-node'), node('child-node', ['root', 'child'])],
      routes: [{
        id: 'cross',
        workflowPath: ['root'],
        source: endpoint(['root'], 'root-node'),
        target: endpoint(['root', 'child'], 'child-node'),
      }],
    }));
    expect(diagnostics.map(item => item.code)).toEqual(expect.arrayContaining([
      'INVALID_LAYOUT_WORKFLOW_PARENT',
      'DISCONNECTED_LAYOUT_WORKFLOW',
      'CROSS_WORKFLOW_LAYOUT_ROUTE',
    ]));

    expect(captureFailure(request({ workflows: [] })).map(item => item.code)).toContain('MISSING_LAYOUT_SCENE_ROOT');
  });

  it('requires every declared workflow to carry an entry identity', () => {
    const diagnostics = captureFailure({
      scene: {
        workflowPath: ['root'],
        workflows: [{ workflowPath: ['root'] }],
        groups: [],
        nodes: [node('entry')],
        routes: [],
      },
      options: options(),
    });

    expect(diagnostics).toContainEqual(expect.objectContaining({
      code: 'INVALID_LAYOUT_ENTRY_ID',
      path: '$["scene"]["workflows"][0]["entryStepIdentity"]',
    }));
  });

  it('rejects duplicate workflow, group, and route identities', () => {
    const diagnostics = captureFailure(request({
      workflows: [{ workflowPath: ['root'] }, { workflowPath: ['root'] }],
      groups: [{ id: 'g', workflowPath: ['root'] }, { id: 'g', workflowPath: ['root'] }],
      nodes: [node('a'), node('b')],
      routes: [route('r', 'a', 'b'), route('r', 'a', 'b')],
    }));
    expect(diagnostics.map(item => item.code)).toEqual(expect.arrayContaining([
      'DUPLICATE_LAYOUT_WORKFLOW_ID',
      'DUPLICATE_LAYOUT_GROUP_ID',
      'DUPLICATE_LAYOUT_ROUTE_ID',
    ]));
  });

  it('accepts fractional dimensions but rejects derived overflow and precision-collapsed spacing', () => {
    const fractional = compute(request({ nodes: [node('fractional', ['root'], 10.5, 7.25)] }, {
      horizontalGap: 0.5,
      verticalGap: 0.25,
    }));
    expect(boundsOf(layoutItem(fractional, 'nodes', ['root'], 'fractional')).width).toBe(10.5);

    expect(captureFailure(request({ nodes: [node('huge', ['root'], Number.MAX_SAFE_INTEGER, 10)] }))
      .map(item => item.code)).toContain('INVALID_LAYOUT_GEOMETRY');
    expect(captureFailure(request({
      nodes: [node('a', ['root'], 4_503_599_627_370_496, 10), node('b')],
      routes: [route('a-b', 'a', 'b')],
    }, { horizontalGap: 0.1 })).map(item => item.code)).toContain('INVALID_LAYOUT_GEOMETRY');
  });

  it('retains fractional authored positions while enclosing their non-collapsed extents', () => {
    const position = { x: 53, y: 51.000000000000014 };
    const result = compute({
      ...request({ nodes: [node('dragged', ['root'], 180, 88)] }),
      presentation: { nodes: [{ workflowPath: ['root'], nodeId: 'dragged', position }] },
    });
    const local = row(layoutItem(result, 'nodes', ['root'], 'dragged').localBounds);
    const world = boundsOf(layoutItem(result, 'nodes', ['root'], 'dragged'));
    const workflow = boundsOf(layoutItem(result, 'workflows', ['root']));
    expect(local).toMatchObject({ ...position, width: 180, height: 88 });
    expect(world.height).toBe(88);
    expect(Number(workflow.y) + Number(workflow.height))
      .toBeGreaterThanOrEqual(Number(world.y) + Number(world.height));
  });

  it('composes nested fractional world coordinates exactly as routing consumers do', () => {
    const result = compute({
      ...request({
        workflows: [{ workflowPath: ['root'] }, { workflowPath: ['root', 'child'], parentWorkflowPath: ['root'] }],
        nodes: [node('root-entry'), node('a', ['root', 'child'], 180, 88)],
      }, { workflowPadding: 51.000000000000014 }),
      presentation: { nodes: [{ workflowPath: ['root', 'child'], nodeId: 'a', position: { x: 32, y: 88 } }] },
    });
    const placed = layoutItem(result, 'nodes', ['root', 'child'], 'a');
    const world = boundsOf(placed);
    const local = row(placed.localBounds);
    const owner = boundsOf(layoutItem(result, 'workflows', ['root', 'child']));
    expect(local).toMatchObject({ x: 32, y: 88, width: 180, height: 88 });
    expect(world.x).toBe(Number(owner.x) + Number(local.x));
    expect(world.y).toBe(Number(owner.y) + Number(local.y));
  });

  it('reobserves an alias changed by the frozen-value proof', () => {
    const target = ['root'];
    let freezes = 0;
    const path = new Proxy(target, {
      isExtensible(value) {
        if (!Object.isFrozen(value)) {
          value[0] = 'elsewhere';
          Object.freeze(value);
          freezes += 1;
        }
        return Reflect.isExtensible(value);
      },
    });
    const diagnostics = captureFailure(request({ nodes: [node('a', path), node('b', path)] }));
    expect(diagnostics).toContainEqual(expect.objectContaining({
      code: 'UNKNOWN_LAYOUT_WORKFLOW', path: '$["scene"]["nodes"][1]["workflowPath"]',
    }));
    expect(freezes).toBe(1);
  });

  it('rejects non-ordinary arrays and accessor elements without executing caller code', () => {
    let reads = 0;
    const nodes: unknown[] = [node('a')];
    Object.defineProperty(nodes, '0', {
      enumerable: true,
      get: () => { reads += 1; return node('read'); },
    });
    const accessorDiagnostics = captureFailure(request({ nodes }) as Row);
    expect(accessorDiagnostics.map(item => item.code)).toEqual(['ACCESSOR_LAYOUT_VALUE']);
    expect(reads).toBe(0);

    const symbolNodes = [node('a')];
    Object.defineProperty(symbolNodes, Symbol('hidden'), { value: true });
    expect(captureFailure(request({ nodes: symbolNodes })).map(item => item.code)).toContain('NON_PLAIN_LAYOUT_VALUE');

    const customNodes = [node('a')];
    Object.setPrototypeOf(customNodes, Object.create(Array.prototype));
    expect(captureFailure(request({ nodes: customNodes })).map(item => item.code)).toContain('NON_PLAIN_LAYOUT_VALUE');

    const sparseNodes = new Array(2);
    sparseNodes[1] = node('sparse');
    expect(captureFailure(request({ nodes: sparseNodes })).map(item => item.code)).toEqual(['NON_PLAIN_LAYOUT_VALUE']);

    const nodesWithExtraProperty = [node('extra')];
    Object.defineProperty(nodesWithExtraProperty, 'metadata', { value: true, enumerable: true });
    expect(captureFailure(request({ nodes: nodesWithExtraProperty })).map(item => item.code)).toEqual(['NON_PLAIN_LAYOUT_VALUE']);
  });

  it('retains only snapshot root causes for rejected array members and scene/options roots', () => {
    const customNode = node('custom');
    Object.setPrototypeOf(customNode, { inherited: true });
    expect(captureFailure(request({ nodes: [customNode] })).map(item => item.code)).toEqual(['NON_PLAIN_LAYOUT_VALUE']);

    const sceneAccessorRequest: MutableRow = { options: options() };
    Object.defineProperty(sceneAccessorRequest, 'scene', { enumerable: true, get: () => row(request({}).scene) });
    expect(captureFailure(sceneAccessorRequest).map(item => item.code)).toEqual(['ACCESSOR_LAYOUT_VALUE']);

    const optionsAccessorRequest: MutableRow = { scene: row(request({}).scene) };
    Object.defineProperty(optionsAccessorRequest, 'options', { enumerable: true, get: () => options() });
    expect(captureFailure(optionsAccessorRequest).map(item => item.code)).toEqual(['ACCESSOR_LAYOUT_VALUE']);
  });

  it('rejects cyclic caller values once without derivative semantic diagnostics', () => {
    const cyclicNode = node('cyclic-value');
    cyclicNode.extension = cyclicNode;
    const diagnostics = captureFailure(request({ nodes: [cyclicNode] }));
    expect(diagnostics.map(item => item.code)).toEqual(['CYCLIC_LAYOUT_VALUE']);
    expect(diagnostics[0]?.path).toBe('$["scene"]["nodes"][0]["extension"]');
  });

  it('treats an own __proto__ property as inert snapshot data', () => {
    const input = Object.create(null) as MutableRow;
    Object.defineProperty(input, '__proto__', {
      value: { scene: row(request({}).scene), options: options() },
      enumerable: true,
    });
    expect(captureFailure(input).map(item => item.code)).toEqual(expect.arrayContaining([
      'INVALID_LAYOUT_SCENE',
      'INVALID_LAYOUT_OPTIONS',
    ]));
  });

  it('fails atomically and deterministically at every hard snapshot and containment limit', () => {
    const oversizedCollection = new Array(20_001);
    Object.defineProperty(oversizedCollection, Symbol('must-not-win'), { value: true });
    expect(assertDeterministicFrozenFailure(
      request({ nodes: oversizedCollection }) as Row,
      'LAYOUT_COLLECTION_LIMIT_EXCEEDED',
    ).map(item => item.code)).toEqual(['LAYOUT_COLLECTION_LIMIT_EXCEEDED']);

    assertDeterministicFrozenFailure(request({
      nodes: [node('text', ['root'], 10, 10, { label: 'x'.repeat(4_097) })],
    }), 'LAYOUT_TEXT_LIMIT_EXCEEDED');

    const deepPath = Array.from({ length: 129 }, (_, index) => `segment-${index}`);
    assertDeterministicFrozenFailure(request({
      workflowPath: deepPath,
      workflows: [{ workflowPath: deepPath }],
    }), 'INVALID_LAYOUT_WORKFLOW_PATH');

    const tooManyProperties = Object.fromEntries(
      Array.from({ length: 129 }, (_, index) => [`field-${index}`, index]),
    );
    Object.defineProperty(tooManyProperties, Symbol('must-not-win'), { value: true });
    expect(assertDeterministicFrozenFailure(request({
      nodes: [node('properties', ['root'], 10, 10, { extension: tooManyProperties })],
    }), 'LAYOUT_PROPERTY_LIMIT_EXCEEDED').map(item => item.code)).toEqual(['LAYOUT_PROPERTY_LIMIT_EXCEEDED']);

    const overlongKey = { ['k'.repeat(4_097)]: true };
    assertDeterministicFrozenFailure(request({
      nodes: [node('property-name', ['root'], 10, 10, { extension: overlongKey })],
    }), 'LAYOUT_TEXT_LIMIT_EXCEEDED');

    let tooDeep: MutableRow = {};
    const deepRoot = tooDeep;
    for (let depth = 0; depth < 66; depth += 1) {
      const child: MutableRow = {};
      tooDeep.child = child;
      tooDeep = child;
    }
    assertDeterministicFrozenFailure(request({
      nodes: [node('depth', ['root'], 10, 10, { extension: deepRoot })],
    }), 'LAYOUT_VALUE_DEPTH_EXCEEDED');

    const aggregate = Array.from({ length: 1_800 }, (_, rowIndex) => Object.fromEntries(
      Array.from({ length: 120 }, (_, columnIndex) => [`field-${columnIndex}`, rowIndex + columnIndex]),
    ));
    assertDeterministicFrozenFailure(request({
      nodes: [node('aggregate', ['root'], 10, 10, { extension: aggregate })],
    }), 'LAYOUT_VALUE_LIMIT_EXCEEDED');

    const deepGroups = Array.from({ length: 514 }, (_, index) => ({
      id: `group-${index}`,
      workflowPath: ['root'],
      ...(index > 0 ? { parentGroupId: `group-${index - 1}` } : {}),
    }));
    assertDeterministicFrozenFailure(request({ groups: deepGroups }), 'LAYOUT_CONTAINMENT_DEPTH_EXCEEDED');
  });

  it.each(['mutable', 'sealed'])('observes a %s path alias again when a later ordinary data descriptor changes it', kind => {
    const sharedPath = kind === 'sealed' ? Object.seal(['root']) : ['root'];
    const changingRoute = new Proxy(route('edge', 'a', 'b', sharedPath), {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'id') sharedPath[0] = 'elsewhere';
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const diagnostics = captureFailure(request({
      nodes: [node('a', sharedPath), node('b', sharedPath)],
      routes: [changingRoute],
    }));
    expect(diagnostics.map(item => ({ code: item.code, path: item.path }))).toEqual([
      { code: 'UNKNOWN_LAYOUT_WORKFLOW', path: '$["scene"]["routes"][0]["workflowPath"]' },
      { code: 'UNKNOWN_LAYOUT_ROUTE_ENDPOINT', path: '$["scene"]["routes"][0]["source"]' },
      { code: 'UNKNOWN_LAYOUT_ROUTE_ENDPOINT', path: '$["scene"]["routes"][0]["target"]' },
    ]);
  });

  it('counts repeated frozen paths against the expanded aggregate ceiling before semantic errors', () => {
    const sharedPath = Object.freeze(Array.from({ length: 128 }, () => 'root'));
    const diagnostics = captureFailure(request({
      workflows: [{ workflowPath: ['root'], entryStepIdentity: 'node-0' }],
      nodes: Array.from({ length: 20_000 }, (_, index) => node(`node-${index}`, sharedPath)),
    }));
    expect(diagnostics.map(item => ({ code: item.code, path: item.path }))).toEqual([
      { code: 'LAYOUT_VALUE_LIMIT_EXCEEDED', path: '$["scene"]["nodes"][1313]["workflowPath"]' },
    ]);

    let getterCalls = 0;
    const oversized = new Array<unknown>(20_001);
    Object.defineProperty(oversized, '0', {
      get: () => { getterCalls += 1; throw new Error('Collection admission must precede element admission'); },
    });
    Object.defineProperty(oversized, Symbol('must-not-dominate'), { value: true });
    expect(captureFailure(request({
      workflows: [{ workflowPath: ['root'], entryStepIdentity: 'node-0' }],
      nodes: oversized,
    })).map(item => ({ code: item.code, path: item.path }))).toEqual([
      { code: 'LAYOUT_COLLECTION_LIMIT_EXCEEDED', path: '$["scene"]["nodes"]' },
    ]);
    expect(getterCalls).toBe(0);
  });

  it('retains an authored nested position for full 500-node, 1000-route, depth-eight frozen-path input at the default budget', () => {
    const paths: (readonly string[])[] = [];
    const workflows: MutableRow[] = [];
    const nodes: MutableRow[] = [];
    const routes: MutableRow[] = [];
    const buildScope = (depth: number, parent: readonly string[], spine: boolean): void => {
      const scopeIndex = paths.length;
      const path = Object.freeze([...parent, scopeIndex === 0 ? 'root' : `scope-${scopeIndex}`]);
      paths.push(path);
      workflows.push({
        workflowPath: path,
        ...(parent.length === 0 ? {} : { parentWorkflowPath: parent }),
        entryStepIdentity: 'node-0',
      });
      const count = Math.floor(500 / 15) + (scopeIndex < 500 % 15 ? 1 : 0);
      for (let index = 0; index < count; index += 1) {
        nodes.push(node(`node-${index}`, path, 180, 88));
        for (const offset of [1, 2]) {
          routes.push(route(`edge-${index}-${offset}`, `node-${index}`, `node-${(index + offset) % count}`, path));
        }
      }
      if (spine && depth < 8) {
        buildScope(depth + 1, path, true);
        buildScope(depth + 1, path, false);
      }
    };
    buildScope(1, [], true);
    const presentation = {
      nodes: nodes.map(item => ({ workflowPath: item.workflowPath, nodeId: item.id, size: item.size })),
    };
    const input = {
      ...request({ workflowPath: paths[0], workflows, nodes, routes }, {
        horizontalGap: 96, verticalGap: 56, workflowPadding: 32, groupPadding: 20, maxOperations: 250_000,
      }),
      presentation,
    };
    const initial = compute(input);
    const targetPath = paths[1]!;
    const before = layoutItem(initial, 'nodes', targetPath, 'node-0');
    const beforeLocal = boundsOf(before, 'localBounds');
    const authored = { x: numberOf(beforeLocal.x) + 24, y: numberOf(beforeLocal.y) + 20 };
    const changed = compute({
      ...input,
      presentation: {
        nodes: presentation.nodes.map(item => (
          item.workflowPath === targetPath && item.nodeId === 'node-0' ? { ...item, position: authored } : item
        )),
      },
    });
    expect(changed.status).toBe('layout');
    expect(rows(changed.nodes)).toHaveLength(500);
    expect(rows(changed.workflows)).toHaveLength(15);
    expect(routes).toHaveLength(1000);
    const after = layoutItem(changed, 'nodes', targetPath, 'node-0');
    expect(boundsOf(after, 'localBounds')).toEqual({ ...boundsOf(before, 'localBounds'), ...authored });
    expect(boundsOf(after)).toEqual({
      ...boundsOf(before), x: numberOf(boundsOf(before).x) + 24, y: numberOf(boundsOf(before).y) + 20,
    });
  });

  it('reports an object-field accessor only at its root without invoking it', () => {
    let reads = 0;
    const accessorNode: MutableRow = { workflowPath: ['root'], size: { width: 10, height: 10 } };
    Object.defineProperty(accessorNode, 'id', {
      enumerable: true,
      get: () => { reads += 1; return 'unsafe'; },
    });
    const diagnostics = assertDeterministicFrozenFailure(request({ nodes: [accessorNode] }), 'ACCESSOR_LAYOUT_VALUE');
    expect(diagnostics.map(item => item.code)).toEqual(['ACCESSOR_LAYOUT_VALUE']);
    expect(diagnostics[0]?.path).toBe('$["scene"]["nodes"][0]["id"]');
    expect(reads).toBe(0);
  });

  it('reports malformed collection entries at their original indices', () => {
    const diagnostics = captureFailure(request({
      workflows: [{ workflowPath: ['root'] }, 17],
      groups: ['invalid-group'],
      nodes: [null],
      routes: [false],
    }));
    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'INVALID_LAYOUT_WORKFLOW', path: '$["scene"]["workflows"][1]' }),
      expect.objectContaining({ code: 'INVALID_LAYOUT_GROUP', path: '$["scene"]["groups"][0]' }),
      expect.objectContaining({ code: 'INVALID_LAYOUT_NODE', path: '$["scene"]["nodes"][0]' }),
      expect.objectContaining({ code: 'INVALID_LAYOUT_ROUTE', path: '$["scene"]["routes"][0]' }),
    ]));
  });

  it('does not add derivative diagnostics for inaccessible structured fields', () => {
    let reads = 0;
    const accessorNode = node('node-with-size-accessor');
    Object.defineProperty(accessorNode, 'size', {
      enumerable: true,
      get: () => { reads += 1; return { width: 1, height: 1 }; },
    });
    const diagnostics = captureFailure(request({ nodes: [accessorNode] }));
    expect(diagnostics.map(item => item.code)).toEqual(['ACCESSOR_LAYOUT_VALUE']);
    expect(diagnostics[0]?.path).toBe('$["scene"]["nodes"][0]["size"]');
    expect(reads).toBe(0);
  });

  it('stops parsing inaccessible collections, endpoints, sizes, and option fields at their accessor diagnostics', () => {
    let reads = 0;
    const scene = row(request({}).scene) as MutableRow;
    Object.defineProperty(scene, 'groups', {
      enumerable: true,
      get: () => { reads += 1; return []; },
    });
    const inaccessibleSize = node('inaccessible-size');
    Object.defineProperty(inaccessibleSize, 'size', {
      enumerable: true,
      get: () => { reads += 1; return { width: 1, height: 1 }; },
    });
    scene.nodes = [inaccessibleSize, node('target')];
    const inaccessibleRoute = route('inaccessible-source', 'inaccessible-size', 'target');
    Object.defineProperty(inaccessibleRoute, 'source', {
      enumerable: true,
      get: () => { reads += 1; return endpoint(['root'], 'inaccessible-size'); },
    });
    scene.routes = [inaccessibleRoute];
    const inaccessibleOptions = options() as MutableRow;
    Object.defineProperty(inaccessibleOptions, 'horizontalGap', {
      enumerable: true,
      get: () => { reads += 1; return 80; },
    });

    const diagnostics = captureFailure({ scene, options: inaccessibleOptions });
    expect(diagnostics.map(item => item.code)).toEqual([
      'ACCESSOR_LAYOUT_VALUE',
      'ACCESSOR_LAYOUT_VALUE',
      'ACCESSOR_LAYOUT_VALUE',
      'ACCESSOR_LAYOUT_VALUE',
    ]);
    expect(diagnostics.map(item => item.path)).toEqual([
      '$["options"]["horizontalGap"]',
      '$["scene"]["groups"]',
      '$["scene"]["nodes"][0]["size"]',
      '$["scene"]["routes"][0]["source"]',
    ]);
    expect(reads).toBe(0);
  });

  it('reports an unknown declared route workflow as its root cause', () => {
    const diagnostics = captureFailure(request({
      nodes: [node('a'), node('b')],
      routes: [{
        id: 'unknown-workflow',
        workflowPath: ['missing'],
        source: endpoint(['missing'], 'a'),
        target: endpoint(['missing'], 'b'),
      }],
    }));
    expect(diagnostics).toContainEqual(expect.objectContaining({
      code: 'UNKNOWN_LAYOUT_WORKFLOW',
      path: '$["scene"]["routes"][0]["workflowPath"]',
    }));
  });

  it('retains original declaration indices after an inaccessible declaration is skipped', () => {
    const skipped: MutableRow = { workflowPath: ['root'], size: { width: 10, height: 10 } };
    Object.defineProperty(skipped, 'id', { enumerable: true, get: () => 'never-read' });
    const diagnostics = captureFailure(request({
      nodes: [
        skipped,
        node('valid'),
        node('later', ['root'], 10, 10, { parentGroupId: 'missing' }),
      ],
    }));
    expect(diagnostics).toContainEqual(expect.objectContaining({
      code: 'UNKNOWN_LAYOUT_PARENT',
      path: '$["scene"]["nodes"][2]["parentGroupId"]',
    }));
  });

  it('projects a route between sibling groups onto their workflow containers', () => {
    const result = compute(request({
      groups: [
        { id: 'source-group', workflowPath: ['root'] },
        { id: 'target-group', workflowPath: ['root'] },
      ],
      nodes: [
        node('source', ['root'], 80, 40, { parentGroupId: 'source-group' }),
        node('target', ['root'], 80, 40, { parentGroupId: 'target-group' }),
      ],
      routes: [route('between-groups', 'source', 'target')],
    }, { horizontalGap: 73 }));
    const source = boundsOf(layoutItem(result, 'groups', ['root'], 'source-group'));
    const target = boundsOf(layoutItem(result, 'groups', ['root'], 'target-group'));
    expect(numberOf(target.x)).toBeGreaterThanOrEqual(rightOf(source) + 73);
  });

  it('preserves down-direction nested containment and unrelated-item separation in zero-budget fallback', () => {
    const result = compute(request({
      groups: [
        { id: 'outer', workflowPath: ['root'] },
        { id: 'inner', workflowPath: ['root'], parentGroupId: 'outer' },
      ],
      nodes: [
        node('inside', ['root'], 80, 40, { parentGroupId: 'inner' }),
        node('unrelated'),
      ],
    }, { maxOperations: 0, direction: 'down', verticalGap: 37 }));
    expect(result.status).toBe('fallback');
    const outer = boundsOf(layoutItem(result, 'groups', ['root'], 'outer'));
    const inner = boundsOf(layoutItem(result, 'groups', ['root'], 'inner'));
    const insideItem = layoutItem(result, 'nodes', ['root'], 'inside');
    const inside = boundsOf(insideItem);
    const insideLocal = boundsOf(insideItem, 'localBounds');
    const unrelated = boundsOf(layoutItem(result, 'nodes', ['root'], 'unrelated'));
    expect(numberOf(inner.x)).toBeGreaterThanOrEqual(numberOf(outer.x) + 16);
    expect(numberOf(inner.y)).toBeGreaterThanOrEqual(numberOf(outer.y) + 16);
    expect(numberOf(inside.x)).toBeGreaterThanOrEqual(numberOf(inner.x) + 16);
    expect(numberOf(inside.y)).toBeGreaterThanOrEqual(numberOf(inner.y) + 16);
    expect(rightOf(inside)).toBeLessThanOrEqual(rightOf(inner) - 16);
    expect(bottomOf(inside)).toBeLessThanOrEqual(bottomOf(inner) - 16);
    expect(numberOf(inside.x)).toBe(numberOf(insideLocal.x));
    expect(numberOf(inside.y)).toBe(numberOf(insideLocal.y));
    expect(overlaps(outer, unrelated)).toBe(false);
    expect(numberOf(unrelated.y)).toBeGreaterThanOrEqual(bottomOf(outer) + 37);
  });

  it('preserves cycle and self-route warnings in stable order during fallback', () => {
    const nodes = [node('cycle-b'), node('self'), node('cycle-a')];
    const routes = [
      route('a-b', 'cycle-a', 'cycle-b'),
      route('b-a', 'cycle-b', 'cycle-a'),
      route('self', 'self', 'self'),
    ];
    const first = compute(request({ nodes, routes }, { maxOperations: 0 }));
    const second = compute(request({ nodes: [...nodes].reverse(), routes: [...routes].reverse() }, { maxOperations: 0 }));
    expect(first.status).toBe('fallback');
    expect(second.diagnostics).toEqual(first.diagnostics);
    expect(rows(first.diagnostics).map(item => [item.code, item.severity])).toEqual([
      ['CYCLIC_LAYOUT_COMPONENT', 'warning'],
      ['SELF_ROUTED_LAYOUT_NODE', 'warning'],
      ['LAYOUT_OPERATION_BUDGET_EXHAUSTED', 'warning'],
    ]);
  });

  it('bounds cyclic-component diagnostic members with a deterministic omitted count', () => {
    const ids = Array.from({ length: 12 }, (_, index) => `node-${String(index).padStart(2, '0')}`);
    const nodes = ids.map(id => node(id));
    const routes = ids.map((id, index) => route(`route-${index}`, id, ids[(index + 1) % ids.length]!));
    const first = compute(request({ nodes, routes }, { maxOperations: 100_000 }));
    const second = compute(request({ nodes: [...nodes].reverse(), routes: [...routes].reverse() }, { maxOperations: 100_000 }));
    const warning = rows(first.diagnostics).find(item => item.code === 'CYCLIC_LAYOUT_COMPONENT');
    expect(warning?.message).toBe(
      'Cyclic nodes ["node-00","node-01","node-02","node-03","node-04","node-05","node-06","node-07"] (+4 omitted) use stable component order.',
    );
    expect(second.diagnostics).toEqual(first.diagnostics);
  });

  it('accepts exact-fit safe geometry without adding a nonexistent trailing gap', () => {
    const result = compute(request({
      nodes: [node('exact', ['root'], Number.MAX_SAFE_INTEGER, 1)],
    }, {
      horizontalGap: 1,
      verticalGap: 1,
      workflowPadding: 0,
      groupPadding: 0,
      maxOperations: 10_000,
    }));
    expect(result.status).toBe('layout');
    expect(boundsOf(layoutItem(result, 'nodes', ['root'], 'exact'))).toEqual({
      x: 0,
      y: 0,
      width: Number.MAX_SAFE_INTEGER,
      height: 1,
    });
    expect(boundsOf(layoutItem(result, 'workflows', ['root']))).toEqual({
      x: 0,
      y: 0,
      width: Number.MAX_SAFE_INTEGER,
      height: 1,
    });
  });

});

describe('compiler-owned initial layout admission', () => {
  const makeRequest = (sharedPaths: boolean, maxOperations = 10_000): InitialLayoutRequest => {
    const root = Object.freeze(['root']);
    const path = (): readonly string[] => sharedPaths ? root : Object.freeze([...root]);
    return {
      scene: {
        workflowPath: root,
        workflows: [createCompilerLayoutWorkflow(path(), undefined, 'start')],
        groups: [],
        nodes: [
          createCompilerLayoutNode('start', path(), { width: 120, height: 60 }),
          createCompilerLayoutNode('finish', path(), { width: 120, height: 60 }),
        ],
        routes: [createCompilerLayoutRoute('next', path(),
          createCompilerLayoutEndpoint(path(), 'start'), createCompilerLayoutEndpoint(path(), 'finish'))],
      },
      presentation: {
        nodes: [
          createCompilerLayoutDesignNode(path(), 'start', { x: -0, y: 32 }, undefined),
          createCompilerLayoutDesignNode(path(), 'finish', undefined, { width: 140, height: 70 }),
        ],
        edges: [], workflows: [],
      },
      options: { direction: 'right', horizontalGap: 80, verticalGap: 40, workflowPadding: 24, groupPadding: 16, maxOperations },
    };
  };
  const observe = (operation: (input: InitialLayoutRequest) => InitialLayoutResult, input: InitialLayoutRequest): unknown => {
    try { return operation(input); }
    catch (error) {
      if (!(error instanceof publicApi.InitialLayoutError)) throw error;
      return { diagnostics: error.diagnostics };
    }
  };

  it.each([true, false])('preserves geometry, ordered reservations and exact refusal with shared paths=%s', sharedPaths => {
    const input = makeRequest(sharedPaths);
    const baseline = publicApi.computeInitialLayout(input);
    expect(baseline.status).toBe('layout');
    expect(computeOwnedInitialLayout(input)).toEqual(baseline);
    const exact = baseline.operationCount.used;
    for (const maxOperations of [0, 1, exact - 1, exact, exact + 1, 250_000]) {
      const bounded = { ...input, options: { ...input.options, maxOperations } };
      expect(observe(computeOwnedInitialLayout, bounded)).toEqual(observe(publicApi.computeInitialLayout, bounded));
    }
    expect(computeOwnedInitialLayout({ ...input, options: { ...input.options, maxOperations: exact } }).status).toBe('layout');
    expect(computeOwnedInitialLayout({ ...input, options: { ...input.options, maxOperations: exact - 1 } }).status).toBe('fallback');
  });

  it('does not promote borrowed size accessors through an owned parent', () => {
    const input = makeRequest(true);
    let getterCalls = 0;
    const size = { width: 120, height: 60 };
    Object.defineProperty(size, 'width', { get: () => { getterCalls += 1; return 120; } });
    const borrowed = { ...input, scene: { ...input.scene,
      nodes: [createCompilerLayoutNode('start', input.scene.workflowPath, size), input.scene.nodes[1]!],
    } };
    const ordinary = observe(publicApi.computeInitialLayout, borrowed);
    expect(ordinary).toMatchObject({ diagnostics: [
      { code: 'ACCESSOR_LAYOUT_VALUE', path: '$["scene"]["nodes"][0]["size"]["width"]' },
      { code: 'UNKNOWN_LAYOUT_ROUTE_ENDPOINT', path: '$["scene"]["routes"][0]["source"]' },
    ] });
    expect(observe(computeOwnedInitialLayout, borrowed)).toEqual(ordinary);
    expect(getterCalls).toBe(0);
  });

  it('does not promote a proxy around a receipted record', () => {
    const input = makeRequest(true);
    const wrapped = new Proxy(input.scene.nodes[0]!, { ownKeys: () => { throw new Error('untrusted reflection'); } });
    const borrowed = { ...input, scene: { ...input.scene, nodes: [wrapped, input.scene.nodes[1]!] } };
    const ordinary = observe(publicApi.computeInitialLayout, borrowed);
    expect(ordinary).toMatchObject({ diagnostics: [
      { code: 'NON_PLAIN_LAYOUT_VALUE', path: '$["scene"]["nodes"][0]' },
      { code: 'UNKNOWN_LAYOUT_ROUTE_ENDPOINT', path: '$["scene"]["routes"][0]["source"]' },
    ] });
    expect(observe(computeOwnedInitialLayout, borrowed)).toEqual(ordinary);
  });
});
