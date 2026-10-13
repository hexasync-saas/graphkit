import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  WORKFLOW_DESIGN_SCHEMA_VERSION,
  WorkflowDesignValidationError,
  defineWorkflowDesign,
  type EdgeDesign,
  type NestedWorkflowDesign,
  type NodeDesign,
  type ViewportDesign,
  type WorkflowDesign,
} from '../index.js';
import {
  WORKFLOW_DESIGN_MAX_STRING_LENGTH,
  defineInternalWorkflowDesign,
} from '../workflowDesign.js';

type MutableRow = Record<string, unknown>;
type HasKey<Value, Key extends PropertyKey> = Key extends keyof Value ? true : false;

const row = (value: unknown): Readonly<Record<string, unknown>> =>
  value as Readonly<Record<string, unknown>>;
const mutableRow = (value: unknown): MutableRow => value as MutableRow;

const validDesign = (): MutableRow => ({
  schemaVersion: 1,
  workflowPath: ['root', 'child'],
  nodes: {
    'node-z': {
      workflowPath: ['root', 'child'],
      nodeId: 'node-z',
      position: { x: 420, y: 180 },
      size: { width: 180, height: 90 },
      ports: {
        'port-in': { portId: 'port-in', side: 'left', offset: 0.5 },
      },
      style: { fill: '#f8fafc', label: { color: '#0f172a' } },
      rendererData: { shape: 'task', compact: false },
    },
    'node-a': {
      workflowPath: ['root', 'child'],
      nodeId: 'node-a',
      contentKey: 'inline-card',
      position: { x: 40, y: 60 },
      size: { width: 160, height: 80 },
      ports: {
        'port-out': { portId: 'port-out', side: 'right', offset: 0.5 },
      },
      style: { fill: '#dbeafe', border: { width: 2 } },
      rendererData: { shape: 'decision', badges: ['manual'] },
    },
  },
  edges: {
    'edge-z': {
      workflowPath: ['root', 'child'],
      edgeId: 'edge-z',
      waypoints: [{ x: 200, y: 100 }, { x: 320, y: 100 }],
      style: { stroke: '#2563eb', width: 2, dash: [4, 2] },
    },
    'edge-a': {
      workflowPath: ['root', 'child'],
      edgeId: 'edge-a',
      waypoints: [{ x: 200, y: 220 }, { x: 320, y: 220 }],
      style: { stroke: '#475569', marker: 'arrow' },
    },
  },
  workflows: {
    child: {
      workflowPath: ['root'],
      workflowId: 'child',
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
});

const reject = (
  input: unknown,
  normalize: (input: unknown) => WorkflowDesign = defineWorkflowDesign,
): WorkflowDesignValidationError => {
  let caught: unknown;
  try {
    normalize(input);
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(WorkflowDesignValidationError);
  if (!(caught instanceof WorkflowDesignValidationError)) {
    throw new Error('Expected WorkflowDesignValidationError');
  }
  return caught;
};

const expectFailure = (
  input: unknown,
  code: string,
  path: string,
): WorkflowDesignValidationError => {
  const error = reject(input);
  expect(error).toMatchObject({
    name: 'WorkflowDesignValidationError',
    code,
    path,
    message: expect.any(String),
  });
  return error;
};

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as object)) assertDeepFrozen(child, seen);
};

const nestedValue = (depth: number): unknown => {
  let value: unknown = 'leaf';
  for (let index = 0; index < depth; index += 1) value = { child: value };
  return value;
};

describe('Story 5.1 — define versioned WorkflowDesign', () => {
  it('exports the literal v1 constructor and complete readonly presentation contract (AC1, AC2)', () => {
    expect(WORKFLOW_DESIGN_SCHEMA_VERSION).toBe(1);
    expectTypeOf(WORKFLOW_DESIGN_SCHEMA_VERSION).toEqualTypeOf<1>();
    expectTypeOf(defineWorkflowDesign).parameter(0).toEqualTypeOf<unknown>();
    expectTypeOf(defineWorkflowDesign).returns.toEqualTypeOf<WorkflowDesign>();
    expectTypeOf<WorkflowDesign['nodes'][string]>().toEqualTypeOf<NodeDesign>();
    expectTypeOf<WorkflowDesign['edges'][string]>().toEqualTypeOf<EdgeDesign>();
    expectTypeOf<NonNullable<WorkflowDesign['workflows']>[string]>()
      .toEqualTypeOf<NestedWorkflowDesign>();
    expectTypeOf<WorkflowDesign['viewport']>().toEqualTypeOf<ViewportDesign | undefined>();

    expectTypeOf<HasKey<NodeDesign, 'position'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NodeDesign, 'contentKey'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NodeDesign, 'size'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NodeDesign, 'ports'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NodeDesign, 'style'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NodeDesign, 'rendererData'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<EdgeDesign, 'waypoints'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<EdgeDesign, 'style'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NestedWorkflowDesign, 'collapsed'>>().toEqualTypeOf<true>();
    expectTypeOf<HasKey<NestedWorkflowDesign, 'viewport'>>().toEqualTypeOf<true>();

    const design = defineWorkflowDesign(validDesign());
    expect(Object.keys(design).sort()).toEqual([
      'edges',
      'extensions',
      'nodes',
      'schemaVersion',
      'viewport',
      'workflowPath',
      'workflows',
    ]);
    expect(design).toEqual(validDesign());

    if (false) {
      // @ts-expect-error Published designs are readonly.
      design.schemaVersion = 1;
      // @ts-expect-error Published nested records are readonly.
      design.nodes['node-a']!.nodeId = 'replacement';
    }
  });

  it('admits only closed design fields and rejects host, storage, and renderer-instance fields (AC1, AC2)', () => {
    const cases: readonly Readonly<{
      path: string;
      mutate(input: MutableRow): void;
    }>[] = [
      {
        path: '$["revision"]',
        mutate: input => { input.revision = 'storage-r17'; },
      },
      {
        path: '$["nodes"]["node-a"]["source"]',
        mutate: input => {
          mutableRow(mutableRow(input.nodes)['node-a']).source = { provider: 'host.execute' };
        },
      },
      {
        path: '$["edges"]["edge-a"]["condition"]',
        mutate: input => {
          mutableRow(mutableRow(input.edges)['edge-a']).condition = 'businessExpression()';
        },
      },
      {
        path: '$["workflows"]["child"]["storageKey"]',
        mutate: input => {
          mutableRow(mutableRow(input.workflows).child).storageKey = 'tenant/private/key';
        },
      },
      {
        path: '$["nodes"]["node-a"]["rendererInstance"]',
        mutate: input => {
          mutableRow(mutableRow(input.nodes)['node-a']).rendererInstance = { mount: () => undefined };
        },
      },
    ];

    for (const testCase of cases) {
      const input = validDesign();
      testCase.mutate(input);
      expectFailure(input, 'WORKFLOW_DESIGN_UNKNOWN_FIELD', testCase.path);
    }
  });

  it('admits only bounded non-blank valid-Unicode node content keys', () => {
    const exactKey = 'k'.repeat(WORKFLOW_DESIGN_MAX_STRING_LENGTH);
    const exactInput = validDesign();
    mutableRow(mutableRow(exactInput.nodes)['node-a']).contentKey = exactKey;
    expect(defineWorkflowDesign(exactInput).nodes['node-a']?.contentKey)
      .toHaveLength(WORKFLOW_DESIGN_MAX_STRING_LENGTH);

    const oversizedInput = validDesign();
    mutableRow(mutableRow(oversizedInput.nodes)['node-a']).contentKey = `${exactKey}k`;
    expectFailure(
      oversizedInput,
      'WORKFLOW_DESIGN_STRING_LIMIT_EXCEEDED',
      '$["nodes"]["node-a"]["contentKey"]',
    );

    for (const value of ['   ', '\ud800']) {
      const input = validDesign();
      mutableRow(mutableRow(input.nodes)['node-a']).contentKey = value;
      expectFailure(
        input,
        'WORKFLOW_DESIGN_INVALID_IDENTITY',
        '$["nodes"]["node-a"]["contentKey"]',
      );
    }
  });

  it('requires the exact schema version and a non-empty bounded stable workflow path (AC1, AC3)', () => {
    expectFailure(
      { ...validDesign(), schemaVersion: 2 },
      'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED',
      '$["schemaVersion"]',
    );
    expectFailure(
      { ...validDesign(), workflowPath: [] },
      'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
      '$["workflowPath"]',
    );
    expectFailure(
      { ...validDesign(), workflowPath: ['root', '   '] },
      'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
      '$["workflowPath"][1]',
    );
    expectFailure(
      {
        ...validDesign(),
        workflowPath: Array.from({ length: 129 }, (_, index) => `scope-${index}`),
      },
      'WORKFLOW_DESIGN_WORKFLOW_PATH_LIMIT_EXCEEDED',
      '$["workflowPath"]',
    );
  });

  it('rejects record-key mismatches and embedded stable-identity collisions deterministically (AC3)', () => {
    const mismatches: readonly Readonly<{
      code: string;
      path: string;
      mutate(input: MutableRow): void;
    }>[] = [
      {
        code: 'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
        path: '$["nodes"]["node-a"]["nodeId"]',
        mutate: input => {
          mutableRow(mutableRow(input.nodes)['node-a']).nodeId = 'different-node';
        },
      },
      {
        code: 'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
        path: '$["edges"]["edge-a"]["edgeId"]',
        mutate: input => {
          mutableRow(mutableRow(input.edges)['edge-a']).edgeId = 'different-edge';
        },
      },
      {
        code: 'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
        path: '$["workflows"]["child"]["workflowId"]',
        mutate: input => {
          mutableRow(mutableRow(input.workflows).child).workflowId = 'different-workflow';
        },
      },
      {
        code: 'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
        path: '$["nodes"]["node-a"]["ports"]["port-out"]["portId"]',
        mutate: input => {
          const node = mutableRow(mutableRow(input.nodes)['node-a']);
          mutableRow(mutableRow(node.ports)['port-out']).portId = 'different-port';
        },
      },
      {
        code: 'WORKFLOW_DESIGN_IDENTITY_COLLISION',
        path: '$["nodes"]["node-copy"]["nodeId"]',
        mutate: input => {
          const nodes = mutableRow(input.nodes);
          nodes['node-copy'] = structuredClone(nodes['node-a']);
        },
      },
    ];

    for (const testCase of mismatches) {
      const input = validDesign();
      testCase.mutate(input);
      const first = expectFailure(input, testCase.code, testCase.path);
      const second = expectFailure(input, testCase.code, testCase.path);
      expect({ code: second.code, path: second.path, message: second.message })
        .toEqual({ code: first.code, path: first.path, message: first.message });
    }
  });

  it('rejects every non-finite node, edge, port, waypoint, and viewport coordinate at its exact path (AC3, AC5)', () => {
    const cases: readonly Readonly<{
      path: string;
      mutate(input: MutableRow): void;
    }>[] = [
      {
        path: '$["nodes"]["node-a"]["position"]["x"]',
        mutate: input => {
          const node = mutableRow(mutableRow(input.nodes)['node-a']);
          mutableRow(node.position).x = Number.NaN;
        },
      },
      {
        path: '$["nodes"]["node-a"]["size"]["width"]',
        mutate: input => {
          const node = mutableRow(mutableRow(input.nodes)['node-a']);
          mutableRow(node.size).width = Number.POSITIVE_INFINITY;
        },
      },
      {
        path: '$["nodes"]["node-a"]["ports"]["port-out"]["offset"]',
        mutate: input => {
          const node = mutableRow(mutableRow(input.nodes)['node-a']);
          mutableRow(mutableRow(node.ports)['port-out']).offset = Number.NEGATIVE_INFINITY;
        },
      },
      {
        path: '$["edges"]["edge-a"]["waypoints"][0]["y"]',
        mutate: input => {
          const edge = mutableRow(mutableRow(input.edges)['edge-a']);
          mutableRow((edge.waypoints as unknown[])[0]).y = Number.NaN;
        },
      },
      {
        path: '$["viewport"]["scale"]',
        mutate: input => { mutableRow(input.viewport).scale = Number.POSITIVE_INFINITY; },
      },
      {
        path: '$["workflows"]["child"]["viewport"]["height"]',
        mutate: input => {
          const child = mutableRow(mutableRow(input.workflows).child);
          mutableRow(child.viewport).height = Number.NaN;
        },
      },
    ];

    for (const testCase of cases) {
      const input = validDesign();
      testCase.mutate(input);
      expectFailure(input, 'WORKFLOW_DESIGN_INVALID_GEOMETRY', testCase.path);
    }
  });

  it('returns a canonical deeply frozen detached snapshot without freezing or mutating caller input (AC3, AC4)', () => {
    const input = validDesign();
    const before = structuredClone(input);
    const nodeA = mutableRow(mutableRow(input.nodes)['node-a']);
    const extension = mutableRow(mutableRow(input.extensions)['example.layout']);
    const result = defineWorkflowDesign(input);

    expect(input).toEqual(before);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(nodeA)).toBe(false);
    expect(Object.isFrozen(extension)).toBe(false);
    expect(result).not.toBe(input);
    expect(result.nodes['node-a']).not.toBe(nodeA);
    expect(result.extensions?.['example.layout']).not.toBe(extension);
    expect(Object.keys(result.nodes)).toEqual(['node-a', 'node-z']);
    expect(Object.keys(result.edges)).toEqual(['edge-a', 'edge-z']);
    expect(Object.keys(result.workflows ?? {})).toEqual(['child']);
    assertDeepFrozen(result);

    mutableRow(nodeA.position).x = 9_999;
    mutableRow(extension.grid).size = 1;
    (input.workflowPath as string[])[0] = 'mutated-root';
    expect(result.nodes['node-a']?.position).toEqual({ x: 40, y: 60 });
    expect(row(row(result.extensions?.['example.layout']).grid).size).toBe(16);
    expect(result.workflowPath).toEqual(['root', 'child']);

    expect(() => {
      mutableRow(result.nodes['node-a']?.position).x = 123;
    }).toThrow(TypeError);
    expect(() => {
      (result.workflowPath as string[]).push('forbidden');
    }).toThrow(TypeError);

    const reordered = validDesign();
    reordered.nodes = Object.fromEntries(Object.entries(mutableRow(reordered.nodes)).reverse());
    reordered.edges = Object.fromEntries(Object.entries(mutableRow(reordered.edges)).reverse());
    expect(defineWorkflowDesign(reordered)).toEqual(result);
    expect(JSON.stringify(defineWorkflowDesign(reordered))).toBe(JSON.stringify(result));
  });

  it('round-trips the complete design through JSON without presentation loss (AC5)', () => {
    const first = defineWorkflowDesign(validDesign());
    const serialized = JSON.stringify(first);
    const parsed: unknown = JSON.parse(serialized);
    const second = defineWorkflowDesign(parsed);

    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(serialized);
    expect(second.nodes['node-a']?.ports).toEqual(first.nodes['node-a']?.ports);
    expect(second.nodes['node-a']?.rendererData).toEqual(first.nodes['node-a']?.rendererData);
    expect(second.nodes['node-a']?.contentKey).toBe('inline-card');
    expect(second.edges['edge-a']?.waypoints).toEqual(first.edges['edge-a']?.waypoints);
    expect(second.workflows?.child?.viewport).toEqual(first.workflows?.child?.viewport);
    expect(second.extensions).toEqual(first.extensions);
    assertDeepFrozen(second);
  });

  it('rejects undefined, symbol, bigint, function, and non-finite extension values instead of coercing them (AC5)', () => {
    const cases: readonly Readonly<{ value: unknown; path: string }>[] = [
      { value: undefined, path: '$["extensions"]["bad"]' },
      { value: Symbol('bad'), path: '$["extensions"]["bad"]' },
      { value: 1n, path: '$["extensions"]["bad"]' },
      { value: () => 'bad', path: '$["extensions"]["bad"]' },
      { value: Number.POSITIVE_INFINITY, path: '$["extensions"]["bad"]' },
    ];

    for (const testCase of cases) {
      const input = validDesign();
      mutableRow(input.extensions).bad = testCase.value;
      expectFailure(input, 'WORKFLOW_DESIGN_NON_JSON_VALUE', testCase.path);
    }
  });

  it('rejects accessors, cycles, exotics, and reflection failures without invoking accessors (AC3, AC5)', () => {
    let getterCalls = 0;
    const accessor = Object.create(null) as MutableRow;
    Object.defineProperty(accessor, 'secret', {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        return 'must-not-run';
      },
    });
    const accessorInput = validDesign();
    mutableRow(accessorInput.extensions).accessor = accessor;
    expectFailure(
      accessorInput,
      'WORKFLOW_DESIGN_ACCESSOR_VALUE',
      '$["extensions"]["accessor"]["secret"]',
    );
    expect(getterCalls).toBe(0);

    const cycle: MutableRow = {};
    cycle.self = cycle;
    const cyclicInput = validDesign();
    mutableRow(cyclicInput.extensions).loop = cycle;
    expectFailure(
      cyclicInput,
      'WORKFLOW_DESIGN_CYCLIC_VALUE',
      '$["extensions"]["loop"]["self"]',
    );

    const exoticInput = validDesign();
    mutableRow(exoticInput.extensions).date = new Date('2026-09-24T00:00:00.000Z');
    expectFailure(
      exoticInput,
      'WORKFLOW_DESIGN_NON_PLAIN_VALUE',
      '$["extensions"]["date"]',
    );

    const cause = new Error('ownKeys trap');
    const reflected = new Proxy({ value: true }, {
      ownKeys: () => { throw cause; },
    });
    const reflectedInput = validDesign();
    mutableRow(reflectedInput.extensions).reflected = reflected;
    const reflectedError = expectFailure(
      reflectedInput,
      'WORKFLOW_DESIGN_REFLECTION_FAILED',
      '$["extensions"]["reflected"]',
    );
    expect(reflectedError.cause).toBe(cause);
  });

  it('copies extension namespaces opaquely without interpreting nested schema-like names (AC2, AC6)', () => {
    const input = validDesign();
    input.extensions = {
      'z.host': {
        schemaVersion: 999,
        workflowPath: ['not', 'the', 'design', 'path'],
        nodes: { semanticLookingName: { next: 'ignored-as-semantics' } },
      },
      'a.plugin': {
        enabled: true,
        palette: ['slate', 'amber'],
        metadata: { nested: { retained: null } },
      },
    };
    const sourceExtensions = input.extensions;
    const result = defineWorkflowDesign(input);

    expect(result.extensions).toEqual(sourceExtensions);
    expect(result.extensions).not.toBe(sourceExtensions);
    expect(row(result.extensions?.['z.host']).schemaVersion).toBe(999);
    expect(result.schemaVersion).toBe(1);
    expect(result.workflowPath).toEqual(['root', 'child']);

    mutableRow(mutableRow(sourceExtensions)['a.plugin']).enabled = false;
    expect(row(result.extensions?.['a.plugin']).enabled).toBe(true);
  });

  it('enforces depth, string, per-collection, and aggregate ceilings before uncontrolled traversal (AC6)', () => {
    const deep = validDesign();
    mutableRow(deep.extensions).tooDeep = nestedValue(65);
    expectFailure(
      deep,
      'WORKFLOW_DESIGN_DEPTH_LIMIT_EXCEEDED',
      `$["extensions"]["tooDeep"]${'["child"]'.repeat(64)}`,
    );

    const longString = validDesign();
    mutableRow(longString.extensions).long = 'x'.repeat(4_097);
    expectFailure(
      longString,
      'WORKFLOW_DESIGN_STRING_LIMIT_EXCEEDED',
      '$["extensions"]["long"]',
    );

    let indexedGetterCalls = 0;
    const oversized: unknown[] = [];
    Object.defineProperty(oversized, '0', {
      enumerable: true,
      get: () => {
        indexedGetterCalls += 1;
        return null;
      },
    });
    oversized.length = 20_001;
    const collection = validDesign();
    mutableRow(collection.extensions).oversized = oversized;
    expectFailure(
      collection,
      'WORKFLOW_DESIGN_ENTRY_LIMIT_EXCEEDED',
      '$["extensions"]["oversized"]',
    );
    expect(indexedGetterCalls).toBe(0);

    const aggregate = validDesign();
    mutableRow(aggregate.extensions).aggregate = Array.from(
      { length: 201 },
      () => Array.from({ length: 1_000 }, () => null),
    );
    expectFailure(
      aggregate,
      'WORKFLOW_DESIGN_OPERATION_LIMIT_EXCEEDED',
      '$["extensions"]["aggregate"]',
    );
  });

  it('returns deterministic structured failures while leaving rejected caller input untouched and unfrozen (AC3, AC6)', () => {
    const input = validDesign();
    input.schemaVersion = 7;
    const before = structuredClone(input);
    const first = reject(input);
    const second = reject(input);

    expect({
      name: first.name,
      code: first.code,
      path: first.path,
      message: first.message,
    }).toEqual({
      name: second.name,
      code: second.code,
      path: second.path,
      message: second.message,
    });
    expect(first).toMatchObject({
      name: 'WorkflowDesignValidationError',
      code: 'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED',
      path: '$["schemaVersion"]',
      message: expect.any(String),
    });
    expect(input).toEqual(before);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(input.nodes as object)).toBe(false);
    expect(Object.isFrozen(input.extensions as object)).toBe(false);
  });
});

describe('Story 1.17 — compiler design admission parity', () => {
  const expectFailureParity = (
    input: unknown,
    code: string,
    path: string,
  ): void => {
    const ordinary = expectFailure(input, code, path);
    const compiler = reject(input, defineInternalWorkflowDesign);
    expect({ code: compiler.code, path: compiler.path, message: compiler.message })
      .toEqual({ code: ordinary.code, path: ordinary.path, message: ordinary.message });
  };

  const combinedDesign = (lastExtraValues: number): MutableRow => {
    const nodes: Record<string, NodeDesign> = {};
    for (let index = 0; index < 20; index += 1) {
      const nodeId = `n${String(index).padStart(2, '0')}`;
      const normalized = defineWorkflowDesign({
        schemaVersion: 1,
        workflowPath: ['root', 'child'],
        nodes: {
          [nodeId]: {
            workflowPath: ['root', 'child'],
            nodeId,
            contentKey: 'card',
            position: { x: -0, y: 10 },
            size: { width: 20, height: 30 },
            ports: { input: { portId: 'input', side: 'left', offset: -0 } },
            style: { opacity: -0, label: { color: 'navy' } },
            rendererData: Array.from(
              { length: 9_990 + (index === 19 ? lastExtraValues : 0) },
              (_, valueIndex) => valueIndex === 0 ? -0 : null,
            ),
          },
        },
        edges: {},
      });
      nodes[nodeId] = normalized.nodes[nodeId]!;
    }
    return {
      schemaVersion: 1,
      workflowPath: ['root', 'child'],
      nodes,
      edges: {},
      workflows: {},
      viewport: { x: -0, y: 0, width: 800, height: 600, scale: 1 },
      extensions: {},
    };
  };

  it('preserves complete canonical frozen output at 199999 and 200000 validation operations', () => {
    // Each node costs 2 path segments + 1 port + 4 style values + 9991
    // renderer values = 9998. Root path and node keys cost 22, so the
    // twenty-node base costs 199982; every individual factory stays below 10030.
    for (const extra of [17, 18]) {
      const input = combinedDesign(extra);
      const ordinary = defineWorkflowDesign(input);
      const compiler = defineInternalWorkflowDesign(input);
      expect(compiler).toEqual(ordinary);
      expect(JSON.stringify(compiler)).toBe(JSON.stringify(ordinary));
      assertDeepFrozen(compiler);
      expect(Object.is(compiler.nodes.n19?.position?.x, -0)).toBe(true);
      expect(Object.is(row(compiler.nodes.n19?.style).opacity, -0)).toBe(true);
      expect(Object.is((compiler.nodes.n19?.rendererData as readonly unknown[])[0], -0))
        .toBe(true);
      // Public detachment remains mandatory even when its source was factory-normalized.
      expect(ordinary.nodes.n00).not.toBe(mutableRow(input.nodes).n00);
      expect(ordinary.nodes.n00?.rendererData)
        .not.toBe(row(mutableRow(input.nodes).n00).rendererData);
    }
  });

  it('reports the original inside-node failure after previously normalized nodes consume the work allowance', () => {
    // One more renderer value crosses 200000 inside the final node, rather
    // than at the root collection or a synthetic aggregate-cost check.
    expectFailureParity(
      combinedDesign(19),
      'WORKFLOW_DESIGN_OPERATION_LIMIT_EXCEEDED',
      '$["nodes"]["n19"]["rendererData"]',
    );
  });

  const combinedEdgeDesign = (lastExtraValues: number): MutableRow => {
    const edges: Record<string, EdgeDesign> = {};
    for (let index = 0; index < 20; index += 1) {
      const edgeId = `e${String(index).padStart(2, '0')}`;
      const label = { opacity: -0 };
      const normalized = defineWorkflowDesign({
        schemaVersion: 1,
        workflowPath: ['root', 'child'],
        nodes: {},
        edges: {
          [edgeId]: {
            workflowPath: ['root', 'child'],
            edgeId,
            waypoints: [{ x: -0, y: 10 }, { x: 20, y: -0 }],
            style: {
              opacity: -0,
              left: label,
              right: label,
              values: Array.from(
                { length: 9_987 + (index === 19 ? lastExtraValues : 0) },
                (_, valueIndex) => valueIndex === 0 ? -0 : null,
              ),
            },
          },
        },
      });
      edges[edgeId] = normalized.edges[edgeId]!;
    }
    return {
      schemaVersion: 1,
      workflowPath: ['root', 'child'],
      nodes: {},
      edges,
    };
  };

  it('preserves detached frozen edge values and signed zero at 199999 and 200000 operations', () => {
    // Each edge costs 2 path segments + 2 waypoints + 7 style containers/scalars
    // + 9987 array scalars = 9998. The repeated label contributes twice.
    // Root path and edge keys cost 22: 199982 + 17/18 reaches the boundary.
    for (const extra of [17, 18]) {
      const input = combinedEdgeDesign(extra);
      const ordinary = defineWorkflowDesign(input);
      const compiler = defineInternalWorkflowDesign(input);
      expect(compiler).toEqual(ordinary);
      expect(JSON.stringify(compiler)).toBe(JSON.stringify(ordinary));
      assertDeepFrozen(compiler);
      const owned = row(mutableRow(input.edges).e19);
      const detached = ordinary.edges.e19!;
      expect(ordinary).not.toBe(input);
      expect(ordinary.workflowPath).not.toBe(input.workflowPath);
      expect(ordinary.edges).not.toBe(input.edges);
      expect(detached).not.toBe(owned);
      expect(detached.workflowPath).not.toBe(owned.workflowPath);
      expect(detached.waypoints).not.toBe(owned.waypoints);
      expect(detached.waypoints?.[0]).not.toBe((owned.waypoints as readonly unknown[])[0]);
      expect(detached.style).not.toBe(owned.style);
      expect(detached.style?.left).not.toBe(row(owned.style).left);
      expect(detached.style?.values).not.toBe(row(owned.style).values);
      expect(compiler.edges.e19?.style?.left).not.toBe(compiler.edges.e19?.style?.right);
      expect(Object.is(compiler.edges.e19?.waypoints?.[0]?.x, -0)).toBe(true);
      expect(Object.is(compiler.edges.e19?.waypoints?.[1]?.y, -0)).toBe(true);
      expect(Object.is(compiler.edges.e19?.style?.opacity, -0)).toBe(true);
      expect(Object.is(row(compiler.edges.e19?.style?.left).opacity, -0)).toBe(true);
      expect(Object.is((compiler.edges.e19?.style?.values as readonly unknown[])[0], -0))
        .toBe(true);
    }
  });

  it('retains the original inside-edge overflow diagnostic when cached credits reach 200001', () => {
    expectFailureParity(
      combinedEdgeDesign(19),
      'WORKFLOW_DESIGN_OPERATION_LIMIT_EXCEEDED',
      '$["edges"]["e19"]["style"]',
    );
  });

  it('detaches shallow-frozen foreign edges without freezing or retaining caller descendants', () => {
    const workflowPath = ['root'];
    const waypoints = [{ x: -0, y: 1 }];
    const style = { label: { color: 'blue' } };
    const foreign = Object.freeze({ workflowPath, edgeId: 'link', waypoints, style });
    const input = { schemaVersion: 1, workflowPath: ['root'], nodes: {}, edges: { link: foreign } };
    const first = defineInternalWorkflowDesign(input);
    expect(first).toEqual(defineWorkflowDesign(input));
    assertDeepFrozen(first);
    expect(first.edges.link).not.toBe(foreign);
    expect(Object.isFrozen(workflowPath)).toBe(false);
    expect(Object.isFrozen(waypoints[0])).toBe(false);
    expect(Object.isFrozen(style.label)).toBe(false);
    workflowPath.push('child');
    waypoints[0]!.x = 7;
    style.label.color = 'red';
    const second = defineInternalWorkflowDesign(input);
    expect(second).toEqual(defineWorkflowDesign(input));
    expect(first.edges.link?.workflowPath).toEqual(['root']);
    expect(Object.is(first.edges.link?.waypoints?.[0]?.x, -0)).toBe(true);
    expect(first.edges.link?.style).toEqual({ label: { color: 'blue' } });
    expect(second.edges.link?.workflowPath).toEqual(['root', 'child']);
    expect(second.edges.link?.waypoints).toEqual([{ x: 7, y: 1 }]);
    expect(second.edges.link?.style).toEqual({ label: { color: 'red' } });
  });

  it('reinspects foreign frozen edge proxies and reports later reflection refusal', () => {
    let refuseReflection = false;
    const cause = new Error('foreign edge refuses reflection');
    const foreign = new Proxy(Object.freeze({
      workflowPath: Object.freeze(['root']),
      edgeId: 'link',
      style: Object.freeze({ opacity: -0 }),
    }), {
      ownKeys: target => {
        if (refuseReflection) throw cause;
        return Reflect.ownKeys(target);
      },
    });
    const input = { schemaVersion: 1, workflowPath: ['root'], nodes: {}, edges: { link: foreign } };
    expect(defineInternalWorkflowDesign(input)).toEqual(defineWorkflowDesign(input));
    refuseReflection = true;
    expectFailureParity(input, 'WORKFLOW_DESIGN_REFLECTION_FAILED', '$["edges"]["link"]');
    expect(reject(input, defineInternalWorkflowDesign).cause).toBe(cause);
  });

  it('rejects frozen edge accessors, symbols, and foreign prototypes without invoking getters', () => {
    let getterCalls = 0;
    const accessor = { workflowPath: ['root'], edgeId: 'link' };
    Object.defineProperty(accessor, 'style', {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        return { opacity: 1 };
      },
    });
    const cases = [
      {
        edge: Object.freeze(accessor),
        code: 'WORKFLOW_DESIGN_ACCESSOR_VALUE',
        path: '$["edges"]["link"]["style"]',
      },
      {
        edge: Object.freeze({
          workflowPath: ['root'],
          edgeId: 'link',
          [Symbol('foreign')]: true,
        }),
        code: 'WORKFLOW_DESIGN_NON_JSON_VALUE',
        path: '$["edges"]["link"]',
      },
      {
        edge: Object.freeze(Object.assign(Object.create({ inherited: true }), {
          workflowPath: ['root'],
          edgeId: 'link',
        })),
        code: 'WORKFLOW_DESIGN_NON_PLAIN_VALUE',
        path: '$["edges"]["link"]',
      },
    ];
    for (const testCase of cases) {
      expectFailureParity({
        schemaVersion: 1,
        workflowPath: ['root'],
        nodes: {},
        edges: { link: testCase.edge },
      }, testCase.code, testCase.path);
    }
    expect(getterCalls).toBe(0);
  });

  it('keeps scoped keys, duplicate scoped identities, and root admission authoritative', () => {
    const owned = defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: { task: { workflowPath: ['root', 'left'], nodeId: 'task' } },
      edges: {},
    }).nodes.task!;
    const otherScope = defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: { task: { workflowPath: ['root', 'right'], nodeId: 'task' } },
      edges: {},
    }).nodes.task!;
    const leftKey = JSON.stringify(['node', owned.workflowPath, owned.nodeId]);
    const rightKey = JSON.stringify(['node', otherScope.workflowPath, otherScope.nodeId]);
    const input = {
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: { [rightKey]: otherScope, [leftKey]: owned },
      edges: {},
    };
    expect(defineInternalWorkflowDesign(input)).toEqual(defineWorkflowDesign(input));
    expectFailureParity(
      { ...input, nodes: { wrong: owned } },
      'WORKFLOW_DESIGN_IDENTITY_MISMATCH',
      '$["nodes"]["wrong"]["nodeId"]',
    );
    expectFailureParity(
      { ...input, nodes: { [leftKey]: owned, task: owned } },
      'WORKFLOW_DESIGN_IDENTITY_COLLISION',
      '$["nodes"]["task"]["nodeId"]',
    );
    expectFailureParity(
      { ...input, schemaVersion: 2 },
      'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED',
      '$["schemaVersion"]',
    );
    expectFailureParity(
      { ...input, workflowPath: [] },
      'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
      '$["workflowPath"]',
    );
  });

  it('detaches foreign frozen lookalikes and observes later mutable descendant changes', () => {
    const style = { label: { color: 'blue' } };
    const rendererData = { badges: ['first'] };
    const foreign = Object.freeze({
      workflowPath: Object.freeze(['root']),
      nodeId: 'task',
      style,
      rendererData,
    });
    const input = {
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: { task: foreign },
      edges: {},
    };
    const first = defineInternalWorkflowDesign(input);
    expect(first).toEqual(defineWorkflowDesign(input));
    assertDeepFrozen(first);
    expect(Object.isFrozen(style.label)).toBe(false);
    expect(Object.isFrozen(rendererData.badges)).toBe(false);
    style.label.color = 'red';
    rendererData.badges.push('second');
    const second = defineInternalWorkflowDesign(input);
    expect(second).toEqual(defineWorkflowDesign(input));
    expect(first.nodes.task?.style).toEqual({ label: { color: 'blue' } });
    expect(first.nodes.task?.rendererData).toEqual({ badges: ['first'] });
    expect(second.nodes.task?.style).toEqual({ label: { color: 'red' } });
    expect(second.nodes.task?.rendererData).toEqual({ badges: ['first', 'second'] });
  });

  it('reinspects a foreign frozen proxy after a successful normalization', () => {
    let refuseReflection = false;
    const cause = new Error('foreign node refuses reflection');
    const foreign = new Proxy(Object.freeze({
      workflowPath: Object.freeze(['root']),
      nodeId: 'task',
      rendererData: Object.freeze({ label: 'first' }),
    }), {
      ownKeys: target => {
        if (refuseReflection) throw cause;
        return Reflect.ownKeys(target);
      },
    });
    const input = {
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: { task: foreign },
      edges: {},
    };
    expect(defineInternalWorkflowDesign(input)).toEqual(defineWorkflowDesign(input));
    refuseReflection = true;
    expectFailureParity(
      input,
      'WORKFLOW_DESIGN_REFLECTION_FAILED',
      '$["nodes"]["task"]',
    );
    expect(reject(input, defineInternalWorkflowDesign).cause).toBe(cause);
  });

  it('rejects foreign frozen accessor, symbol, and prototype lookalikes without invoking getters', () => {
    let getterCalls = 0;
    const accessor = { workflowPath: ['root'], nodeId: 'task' };
    Object.defineProperty(accessor, 'rendererData', {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        return { label: 'must-not-run' };
      },
    });
    const cases = [
      {
        node: Object.freeze(accessor),
        code: 'WORKFLOW_DESIGN_ACCESSOR_VALUE',
        path: '$["nodes"]["task"]["rendererData"]',
      },
      {
        node: Object.freeze({
          workflowPath: ['root'],
          nodeId: 'task',
          [Symbol('foreign')]: true,
        }),
        code: 'WORKFLOW_DESIGN_NON_JSON_VALUE',
        path: '$["nodes"]["task"]',
      },
      {
        node: Object.freeze(Object.assign(Object.create({ inherited: true }), {
          workflowPath: ['root'],
          nodeId: 'task',
        })),
        code: 'WORKFLOW_DESIGN_NON_PLAIN_VALUE',
        path: '$["nodes"]["task"]',
      },
    ];
    for (const testCase of cases) {
      expectFailureParity({
        schemaVersion: 1,
        workflowPath: ['root'],
        nodes: { task: testCase.node },
        edges: {},
      }, testCase.code, testCase.path);
    }
    expect(getterCalls).toBe(0);
  });
  it('keeps public detachment and fresh root admission after validating a complete owned design', () => {
    const owned = defineWorkflowDesign({
      schemaVersion: 1, workflowPath: ['root'],
      nodes: { task: { workflowPath: ['root'], nodeId: 'task', position: { x: -0, y: 4 } } },
      edges: {},
    });
    const internal = defineInternalWorkflowDesign(owned);
    const detached = defineWorkflowDesign(internal);
    expect(detached).toEqual(owned);
    expect(detached).not.toBe(owned);
    expect(detached.nodes).not.toBe(owned.nodes);
    expect(detached.nodes.task).not.toBe(owned.nodes.task);
    expect(Object.is(detached.nodes.task?.position?.x, -0)).toBe(true);
    assertDeepFrozen(detached);
    expectFailureParity({ ...owned, schemaVersion: 2 }, 'WORKFLOW_DESIGN_SCHEMA_UNSUPPORTED', '$["schemaVersion"]');
    let refuse = false;
    const cause = new Error('owned-root proxy reflection refused');
    const wrapped = new Proxy(owned, {
      getOwnPropertyDescriptor(target, key) {
        if (refuse) throw cause;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(defineInternalWorkflowDesign(wrapped)).toEqual(owned);
    refuse = true;
    const ordinaryFailure = reject(wrapped);
    const internalFailure = reject(wrapped, defineInternalWorkflowDesign);
    expect(internalFailure.code).toBe('WORKFLOW_DESIGN_REFLECTION_FAILED');
    expect({ code: internalFailure.code, path: internalFailure.path, message: internalFailure.message })
      .toEqual({ code: ordinaryFailure.code, path: ordinaryFailure.path, message: ordinaryFailure.message });
    expect(internalFailure.cause).toBe(cause);
  });
});
