import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

type Row = Readonly<Record<string, unknown>>;
type NormalizeResult = Readonly<{
  ok: boolean;
  value?: Row;
  diagnostics: readonly Row[];
}>;
type WorkflowModelApi = Readonly<{
  WORKFLOW_INPUT_SCHEMA_VERSION: number;
  normalizeWorkflowInput: (input: Row) => NormalizeResult;
}>;

const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-model');
const publicEntry = resolve(packageRoot, 'src/index.ts');

const loadApi = async (): Promise<WorkflowModelApi> => {
  expect(
    existsSync(publicEntry),
    'Story 1.1 must introduce the neutral @beehexa/workflow-designer-model public entry',
  ).toBe(true);
  const value = await import(/* @vite-ignore */ pathToFileURL(publicEntry).href) as unknown as Row;
  expect(value.normalizeWorkflowInput, 'neutral public normalization boundary').toBeTypeOf('function');
  expect(value.WORKFLOW_INPUT_SCHEMA_VERSION, 'versioned neutral input contract').toBe(1);
  return value as unknown as WorkflowModelApi;
};

const input = (overrides: Row = {}): Row => ({
  schemaVersion: 1,
  workflowRef: {
    namespace: 'example.host',
    projectScope: 'project-a',
    id: 'opaque-workflow-7',
  },
  revision: 'source-revision-12',
  nodes: [
    {
      id: 'node-a',
      kind: 'opaque-kind-a',
      data: {
        next: 'must-not-be-parsed',
        puller: { profile: 'opaque-payload-only' },
      },
      parentId: 'group-main',
      ports: [
        { id: 'node-a:in', direction: 'input' },
        { id: 'node-a:out', direction: 'output' },
      ],
    },
    {
      id: 'node-b',
      kind: 'opaque-kind-b',
      data: { displayType: 'host-owned-value' },
      parentId: 'group-main',
      ports: [
        { id: 'node-b:in', direction: 'input' },
        { id: 'node-b:out', direction: 'output' },
      ],
    },
  ],
  edges: [
    {
      id: 'edge-a',
      source: { nodeId: 'node-a', portId: 'node-a:out' },
      target: { nodeId: 'node-b', portId: 'node-b:in' },
      kind: 'opaque-route',
      data: { branch: 'host-owned-a' },
    },
    {
      id: 'edge-b',
      source: { nodeId: 'node-a', portId: 'node-a:out' },
      target: { nodeId: 'node-b', portId: 'node-b:in' },
      kind: 'opaque-route',
      data: { branch: 'host-owned-b' },
    },
  ],
  groups: [{
    id: 'group-main',
    memberIds: ['node-a', 'node-b'],
    ports: [
      { id: 'group-main:in', direction: 'input' },
      { id: 'group-main:out', direction: 'output' },
    ],
  }],
  aliases: { 'legacy-node-a': 'node-a' },
  ...overrides,
});

const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const deepFreeze = <T>(value: T): T => {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  return Object.freeze(value);
};

const productionFiles = (directory: string): string[] => {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : productionFiles(path);
    return entry.isFile() && /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });
};

const importSpecifiers = (source: string): readonly string[] => [
  ...source.matchAll(
    /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
  ),
].map(match => match[1]);

describe('Story 1.1 — accept and normalize a neutral workflow input', () => {
  it('normalizes explicit neutral structure deterministically without interpreting opaque data (AC1)', async () => {
    const api = await loadApi();
    const callerDiagnostic = {
      code: 'HOST_NOTE',
      severity: 'warning',
      message: 'Caller-owned note',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      details: { hostOwned: true },
    };
    const source = deepFreeze(input({ diagnostics: [callerDiagnostic] }));
    const before = JSON.stringify(source);

    const first = api.normalizeWorkflowInput(source);
    const second = api.normalizeWorkflowInput(source);

    expect(first).toEqual(second);
    expect(first).toMatchObject({ ok: true, diagnostics: [] });
    const normalized = first.value as Row;
    expect(normalized).toEqual(expect.objectContaining({
      schemaVersion: 1,
      workflowRef: source.workflowRef,
      revision: 'source-revision-12',
    }));
    expect(rows(normalized.nodes).map(node => node.id)).toEqual(['node-a', 'node-b']);
    expect(rows(normalized.edges).map(edge => edge.id)).toEqual(['edge-a', 'edge-b']);
    expect(rows(normalized.edges).map(edge => ({ source: edge.source, target: edge.target }))).toEqual([
      {
        source: { nodeId: 'node-a', portId: 'node-a:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      },
      {
        source: { nodeId: 'node-a', portId: 'node-a:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      },
    ]);
    expect(rows(normalized.edges)).toHaveLength(2);
    expect(rows(normalized.groups)).toEqual([
      expect.objectContaining({
        id: 'group-main',
        memberIds: ['node-a', 'node-b'],
        ports: [
          { id: 'group-main:in', direction: 'input' },
          { id: 'group-main:out', direction: 'output' },
        ],
      }),
    ]);
    expect(normalized.workflowRef).toEqual(source.workflowRef);
    expect(normalized.workflowRef).not.toBe(source.workflowRef);
    expect(normalized.aliases).toEqual({ 'legacy-node-a': 'node-a' });
    expect(rows(normalized.diagnostics)).toEqual([callerDiagnostic]);
    expect(rows(normalized.diagnostics)[0]).not.toBe(callerDiagnostic);
    expect(rows(normalized.diagnostics)[0].elementRef).not.toBe(callerDiagnostic.elementRef);
    expect(rows(normalized.diagnostics)[0].details).toBe(callerDiagnostic.details);
    expect(rows(normalized.nodes)[0].data).toEqual(rows(source.nodes)[0].data);
    expect(JSON.stringify(source)).toBe(before);
    expect(() => JSON.stringify(first)).not.toThrow();
  });

  it('rejects specified malformed conditions with stable safe diagnostics (AC2)', async () => {
    const api = await loadApi();
    const cases = [
      {
        code: 'WORKFLOW_NODE_ID_REQUIRED',
        change: { nodes: [{ kind: 'opaque-kind' }], edges: [], groups: [] },
      },
      {
        code: 'WORKFLOW_NODE_ID_DUPLICATE',
        change: { nodes: [{ id: 'same' }, { id: 'same' }], edges: [], groups: [] },
      },
      {
        code: 'WORKFLOW_EDGE_TARGET_MISSING',
        change: {
          edges: [{
            id: 'broken',
            source: { nodeId: 'node-a', portId: 'node-a:out' },
            target: { nodeId: 'absent' },
          }],
        },
      },
      {
        code: 'WORKFLOW_PORT_DIRECTION_INVALID',
        change: {
          nodes: [{ id: 'node-a', ports: [{ id: 'node-a:side', direction: 'sideways' }] }],
          edges: [],
          groups: [],
        },
      },
      {
        code: 'WORKFLOW_CONTAINMENT_CYCLE',
        change: {
          nodes: [],
          edges: [],
          groups: [
            { id: 'group-a', parentId: 'group-b', memberIds: [] },
            { id: 'group-b', parentId: 'group-a', memberIds: [] },
          ],
        },
      },
      { code: 'WORKFLOW_ALIAS_AMBIGUOUS', change: { aliases: { 'node-b': 'node-a' } } },
      { code: 'WORKFLOW_INPUT_SCHEMA_UNSUPPORTED', change: { schemaVersion: 999 } },
    ];

    for (const { code, change } of cases) {
      const source = deepFreeze(input({
        ...change,
        diagnostics: [{ code: 'HOST_NOTE', severity: 'warning', details: { secret: 'customer-token-123' } }],
      }));
      const before = JSON.stringify(source);
      const result = api.normalizeWorkflowInput(source);

      expect(result.ok, code).toBe(false);
      expect(result, code).not.toHaveProperty('value');
      expect(result.diagnostics, code).toContainEqual(expect.objectContaining({
        code,
        severity: 'error',
        elementRef: expect.any(Object),
      }));
      expect(JSON.stringify(result.diagnostics), code).not.toContain('customer-token-123');
      expect(JSON.stringify(source), code).toBe(before);
    }
  });

  it('rejects malformed roots, collections, sparse slots, and non-serializable identity (AC2)', async () => {
    const api = await loadApi();
    const sparseEdges: Row[] = [];
    sparseEdges.length = 1;
    const sparsePorts: Row[] = [];
    sparsePorts.length = 1;
    const cases: readonly [Row, string][] = [
      [null as unknown as Row, 'WORKFLOW_INPUT_ROOT_INVALID'],
      [input({ workflowRef: null }), 'WORKFLOW_REF_INVALID'],
      [input({ revision: Number.POSITIVE_INFINITY }), 'WORKFLOW_REVISION_INVALID'],
      [input({ nodes: {} }), 'WORKFLOW_NODES_INVALID'],
      [input({ edges: {} }), 'WORKFLOW_EDGES_INVALID'],
      [input({ groups: {} }), 'WORKFLOW_GROUPS_INVALID'],
      [input({ aliases: [] }), 'WORKFLOW_ALIASES_INVALID'],
      [input({ diagnostics: {} }), 'WORKFLOW_DIAGNOSTICS_INVALID'],
      [input({ edges: sparseEdges }), 'WORKFLOW_COLLECTION_SLOT_MISSING'],
      [input({ nodes: [{ id: 'node-a', ports: sparsePorts }], edges: [], groups: [] }), 'WORKFLOW_COLLECTION_SLOT_MISSING'],
    ];
    for (const [source, code] of cases) {
      expect(api.normalizeWorkflowInput(source).diagnostics, code).toContainEqual(
        expect.objectContaining({ code }),
      );
    }
  });

  it('requires plain own structural records and JSON-faithful workflow references (AC2)', async () => {
    const api = await loadApi();
    const customWorkflowRef = Object.assign(Object.create({ inherited: true }), {
      namespace: 'example.host',
      projectScope: 'project-a',
      id: 'workflow',
    }) as Row;
    const cyclicWorkflowRef: Record<string, unknown> = {
      namespace: 'example.host',
      projectScope: 'project-a',
      id: 'workflow',
    };
    cyclicWorkflowRef.self = cyclicWorkflowRef;
    const inheritedNode = Object.create({ id: 'node-a', ports: [] }) as Row;
    const inheritedNodes: Row[] = [];
    inheritedNodes.length = 1;
    Object.setPrototypeOf(inheritedNodes, { 0: { id: 'node-a', ports: [] } });

    expect(api.normalizeWorkflowInput(input({ workflowRef: customWorkflowRef })).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'WORKFLOW_REF_INVALID' }));
    expect(api.normalizeWorkflowInput(input({ workflowRef: { id: undefined } })).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'WORKFLOW_REF_INVALID' }));
    expect(api.normalizeWorkflowInput(input({ workflowRef: cyclicWorkflowRef })).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'WORKFLOW_REF_INVALID' }));
    expect(api.normalizeWorkflowInput(input({ nodes: [inheritedNode], edges: [], groups: [] })).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'WORKFLOW_NODE_INVALID' }));
    expect(api.normalizeWorkflowInput(input({ nodes: inheritedNodes, edges: [], groups: [] })).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'WORKFLOW_COLLECTION_SLOT_MISSING' }));
    expect(api.normalizeWorkflowInput(input({ aliases: new Map([['old', 'node-a']]) })).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'WORKFLOW_ALIASES_INVALID' }));
    expect(api.normalizeWorkflowInput(input({
      nodes: [],
      edges: [],
      groups: [{
        id: 'group-a',
        memberIds: [],
        ports: [],
        childWorkflowRef: {
          namespace: 'example.host',
          projectScope: 'project-a',
          id: 'child-a',
          nested: { invalid: undefined },
        },
      }],
    })).diagnostics).toContainEqual(expect.objectContaining({ code: 'WORKFLOW_REF_INVALID' }));

    const nullPrototypeRef = Object.assign(Object.create(null), {
      namespace: 'example.host',
      projectScope: 'project-a',
      id: 'workflow',
    }) as Row;
    const accepted = api.normalizeWorkflowInput(input({ workflowRef: nullPrototypeRef }));
    expect(accepted.ok).toBe(true);
    expect((accepted.value as Row).workflowRef).toEqual(nullPrototypeRef);
    expect((accepted.value as Row).workflowRef).not.toBe(nullPrototypeRef);
  });

  it('rejects malformed child workflow coordinates at their exact group paths (AC2)', async () => {
    const api = await loadApi();
    const validChild = (): Record<string, unknown> => ({
      namespace: 'example.host',
      projectScope: 'project-a',
      id: 'child-a',
    });
    const normalizeChild = (group: Row): NormalizeResult => api.normalizeWorkflowInput(input({
      nodes: [],
      edges: [],
      groups: [group],
      aliases: {},
    }));
    const groupWith = (childWorkflowRef: unknown): Row => ({
      id: 'group-a',
      memberIds: [],
      ports: [],
      childWorkflowRef,
    });

    for (const coordinate of ['namespace', 'projectScope', 'id'] as const) {
      const missing = validChild();
      delete missing[coordinate];
      const candidates: readonly [string, Record<string, unknown>][] = [
        ['missing', missing],
        ['empty', { ...validChild(), [coordinate]: '' }],
        ['whitespace', { ...validChild(), [coordinate]: '   ' }],
        ['non-string', { ...validChild(), [coordinate]: 7 }],
        ['explicit undefined', { ...validChild(), [coordinate]: undefined }],
      ];
      for (const [label, candidate] of candidates) {
        const result = normalizeChild(groupWith(candidate));
        expect(result.ok, `${coordinate} ${label}`).toBe(false);
        expect(result.value, `${coordinate} ${label}`).toBeUndefined();
        expect(result.diagnostics, `${coordinate} ${label}`).toContainEqual(
          expect.objectContaining({
            code: 'WORKFLOW_REF_INVALID',
            elementRef: expect.objectContaining({
              kind: 'group',
              path: `$.groups[0].childWorkflowRef.${coordinate}`,
            }),
          }),
        );
      }

      const throwing = validChild();
      Object.defineProperty(throwing, coordinate, {
        enumerable: true,
        get: () => { throw new Error('secret-child-coordinate'); },
      });
      const throwingResult = normalizeChild(groupWith(throwing));
      expect(throwingResult.ok, `${coordinate} throwing`).toBe(false);
      expect(throwingResult.value).toBeUndefined();
      expect(throwingResult.diagnostics).toContainEqual(expect.objectContaining({
        code: 'WORKFLOW_REF_INVALID',
        elementRef: expect.objectContaining({
          kind: 'group',
          path: `$.groups[0].childWorkflowRef.${coordinate}`,
        }),
      }));
    }

    const explicitUndefined = normalizeChild(groupWith(undefined));
    expect(explicitUndefined.ok).toBe(false);
    expect(explicitUndefined.value).toBeUndefined();
    expect(explicitUndefined.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
      elementRef: expect.objectContaining({
        kind: 'group',
        path: '$.groups[0].childWorkflowRef',
      }),
    }));

    const throwingProperty: Record<string, unknown> = {
      id: 'group-a',
      memberIds: [],
      ports: [],
    };
    Object.defineProperty(throwingProperty, 'childWorkflowRef', {
      enumerable: true,
      get: () => { throw new Error('secret-child-reference'); },
    });
    const throwingPropertyResult = normalizeChild(throwingProperty);
    expect(throwingPropertyResult.ok).toBe(false);
    expect(throwingPropertyResult.value).toBeUndefined();
    expect(throwingPropertyResult.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
      elementRef: expect.objectContaining({
        kind: 'group',
        path: '$.groups[0].childWorkflowRef',
      }),
    }));

    const hostileMetadata = validChild();
    Object.defineProperty(hostileMetadata, 'metadata', {
      enumerable: true,
      get: () => { throw new Error('secret-child-metadata'); },
    });
    const hostileMetadataResult = normalizeChild(groupWith(hostileMetadata));
    expect(hostileMetadataResult.ok).toBe(false);
    expect(hostileMetadataResult.value).toBeUndefined();
    expect(hostileMetadataResult.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
      elementRef: expect.objectContaining({
        kind: 'group',
        path: '$.groups[0].childWorkflowRef',
      }),
    }));
  });

  it('directly covers every stable normalization diagnostic code (AC2)', async () => {
    const api = await loadApi();
    const endpoint = {
      source: { nodeId: 'node-a', portId: 'node-a:out' },
      target: { nodeId: 'node-b', portId: 'node-b:in' },
    };
    const sparseNodes: Row[] = [];
    sparseNodes.length = 1;
    const cases: readonly [string, Row][] = [
      ['WORKFLOW_INPUT_ROOT_INVALID', null as unknown as Row],
      ['WORKFLOW_INPUT_SCHEMA_UNSUPPORTED', input({ schemaVersion: 2 })],
      ['WORKFLOW_REF_INVALID', input({ workflowRef: null })],
      ['WORKFLOW_REVISION_INVALID', input({ revision: null })],
      ['WORKFLOW_NODES_INVALID', input({ nodes: null })],
      ['WORKFLOW_EDGES_INVALID', input({ edges: null })],
      ['WORKFLOW_GROUPS_INVALID', input({ groups: null })],
      ['WORKFLOW_ALIASES_INVALID', input({ aliases: [] })],
      ['WORKFLOW_DIAGNOSTICS_INVALID', input({ diagnostics: [null] })],
      ['WORKFLOW_COLLECTION_SLOT_MISSING', input({ nodes: sparseNodes, edges: [], groups: [] })],
      ['WORKFLOW_NODE_INVALID', input({ nodes: [null], edges: [], groups: [] })],
      ['WORKFLOW_NODE_ID_REQUIRED', input({ nodes: [{ ports: [] }], edges: [], groups: [] })],
      ['WORKFLOW_NODE_ID_DUPLICATE', input({
        nodes: [{ id: 'same', ports: [] }, { id: 'same', ports: [] }], edges: [], groups: [],
      })],
      ['WORKFLOW_EDGE_INVALID', input({ edges: [null] })],
      ['WORKFLOW_EDGE_ID_REQUIRED', input({ edges: [{ ...endpoint }] })],
      ['WORKFLOW_EDGE_ID_DUPLICATE', input({
        edges: [{ id: 'same', ...endpoint }, { id: 'same', ...endpoint }],
      })],
      ['WORKFLOW_GROUP_INVALID', input({ nodes: [], edges: [], groups: [null] })],
      ['WORKFLOW_GROUP_ID_REQUIRED', input({
        nodes: [], edges: [], groups: [{ memberIds: [], ports: [] }],
      })],
      ['WORKFLOW_GROUP_ID_DUPLICATE', input({
        nodes: [], edges: [], groups: [
          { id: 'same', memberIds: [], ports: [] },
          { id: 'same', memberIds: [], ports: [] },
        ],
      })],
      ['WORKFLOW_ELEMENT_ID_COLLISION', input({
        edges: [{ id: 'node-a', ...endpoint }],
      })],
      ['WORKFLOW_KIND_INVALID', input({
        nodes: [{ id: 'node-a', kind: 1, ports: [] }], edges: [], groups: [],
      })],
      ['WORKFLOW_TEXT_INVALID', input({
        nodes: [{ id: 'node-a', label: 1, ports: [] }], edges: [], groups: [],
      })],
      // ⛔ INVERTED FIXTURE — this used to be `nodes: [{ id: 'node-a' }]`, i.e. it asserted that an
      // element with NO `ports` key is WORKFLOW_PORTS_INVALID, against a diagnostic whose own message
      // reads "when supplied" and against all three sibling collection readers. `ports` is optional;
      // a non-array `ports` is what is invalid. The absent case is asserted clean just below.
      ['WORKFLOW_PORTS_INVALID', input({
        nodes: [{ id: 'node-a', ports: 'none' }], edges: [], groups: [],
      })],
      ['WORKFLOW_PORT_INVALID', input({
        nodes: [{ id: 'node-a', ports: [null] }], edges: [], groups: [],
      })],
      ['WORKFLOW_PORT_ID_REQUIRED', input({
        nodes: [{ id: 'node-a', ports: [{ direction: 'output' }] }], edges: [], groups: [],
      })],
      ['WORKFLOW_PORT_ID_DUPLICATE', input({
        nodes: [{ id: 'node-a', ports: [
          { id: 'same', direction: 'input' }, { id: 'same', direction: 'output' },
        ] }], edges: [], groups: [],
      })],
      ['WORKFLOW_PORT_DIRECTION_INVALID', input({
        nodes: [{ id: 'node-a', ports: [{ id: 'port-a', direction: 'sideways' }] }],
        edges: [], groups: [],
      })],
      ['WORKFLOW_PARENT_ID_INVALID', input({
        nodes: [{ id: 'node-a', parentId: 1, ports: [] }], edges: [], groups: [],
      })],
      ['WORKFLOW_PARENT_MISSING', input({
        nodes: [{ id: 'node-a', parentId: 'absent', ports: [] }], edges: [], groups: [],
      })],
      ['WORKFLOW_GROUP_MEMBERS_INVALID', input({
        nodes: [], edges: [], groups: [{ id: 'group-a', ports: [] }],
      })],
      ['WORKFLOW_GROUP_MEMBER_INVALID', input({
        nodes: [], edges: [], groups: [{ id: 'group-a', memberIds: [1], ports: [] }],
      })],
      ['WORKFLOW_GROUP_MEMBER_MISSING', input({
        nodes: [], edges: [], groups: [{ id: 'group-a', memberIds: ['absent'], ports: [] }],
      })],
      ['WORKFLOW_CONTAINMENT_MULTIPLE_PARENTS', input({
        nodes: [{ id: 'node-a', ports: [] }], edges: [], groups: [
          { id: 'group-a', memberIds: ['node-a'], ports: [] },
          { id: 'group-b', memberIds: ['node-a'], ports: [] },
        ],
      })],
      ['WORKFLOW_CONTAINMENT_CONFLICT', input({
        nodes: [{ id: 'node-a', parentId: 'group-a', ports: [] }], edges: [], groups: [
          { id: 'group-a', memberIds: [], ports: [] },
          { id: 'group-b', memberIds: ['node-a'], ports: [] },
        ],
      })],
      ['WORKFLOW_CONTAINMENT_CYCLE', input({ nodes: [], edges: [], groups: [
        { id: 'group-a', parentId: 'group-b', memberIds: [], ports: [] },
        { id: 'group-b', parentId: 'group-a', memberIds: [], ports: [] },
      ] })],
      ['WORKFLOW_EDGE_SOURCE_INVALID', input({ edges: [{ id: 'edge-a', source: {}, target: endpoint.target }] })],
      ['WORKFLOW_EDGE_TARGET_INVALID', input({ edges: [{ id: 'edge-a', source: endpoint.source, target: {} }] })],
      ['WORKFLOW_EDGE_SOURCE_MISSING', input({
        edges: [{ id: 'edge-a', source: { nodeId: 'absent', portId: 'out' }, target: endpoint.target }],
      })],
      ['WORKFLOW_EDGE_TARGET_MISSING', input({
        edges: [{ id: 'edge-a', source: endpoint.source, target: { nodeId: 'absent', portId: 'in' } }],
      })],
      ['WORKFLOW_EDGE_SOURCE_PORT_MISSING', input({
        edges: [{ id: 'edge-a', source: { nodeId: 'node-a', portId: 'absent' }, target: endpoint.target }],
      })],
      ['WORKFLOW_EDGE_TARGET_PORT_MISSING', input({
        edges: [{ id: 'edge-a', source: endpoint.source, target: { nodeId: 'node-b', portId: 'absent' } }],
      })],
      ['WORKFLOW_EDGE_SOURCE_PORT_INVALID', input({
        edges: [{ id: 'edge-a', source: { nodeId: 'node-a', portId: 'node-a:in' }, target: endpoint.target }],
      })],
      ['WORKFLOW_EDGE_TARGET_PORT_INVALID', input({
        edges: [{ id: 'edge-a', source: endpoint.source, target: { nodeId: 'node-b', portId: 'node-b:out' } }],
      })],
      ['WORKFLOW_ALIAS_INVALID', input({ aliases: { bad: 1 } })],
      ['WORKFLOW_ALIAS_AMBIGUOUS', input({ aliases: { 'node-a': 'node-b' } })],
      ['WORKFLOW_ALIAS_TARGET_MISSING', input({ aliases: { old: 'absent' } })],
    ];

    for (const [code, source] of cases) {
      const result = api.normalizeWorkflowInput(source);
      expect(result.diagnostics, code).toContainEqual(expect.objectContaining({ code }));
    }

    // The other half of the inverted fixture above: omitting `ports` is legal and silent.
    const omitted = api.normalizeWorkflowInput(input({
      nodes: [{ id: 'node-a' }], edges: [], groups: [],
    }));
    expect(omitted.diagnostics).not.toContainEqual(
      expect.objectContaining({ code: 'WORKFLOW_PORTS_INVALID' }),
    );
    expect(omitted.diagnostics).toEqual([]);
  });

  it('collision-checks every element and port identity before other field validity (AC2)', async () => {
    const api = await loadApi();
    const crossKind = api.normalizeWorkflowInput(input({
      edges: [{
        id: 'node-a',
        source: { nodeId: 'node-a', portId: 'node-a:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      }],
    }));
    expect(crossKind.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_ELEMENT_ID_COLLISION',
    }));

    const duplicatedMalformedPort = api.normalizeWorkflowInput(input({
      nodes: [{
        id: 'node-a',
        ports: [
          { id: 'same-port', direction: 'sideways' },
          { id: 'same-port', direction: 'output' },
        ],
      }],
      edges: [],
      groups: [],
    }));
    expect(duplicatedMalformedPort.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'WORKFLOW_PORT_DIRECTION_INVALID' }),
      expect.objectContaining({ code: 'WORKFLOW_PORT_ID_DUPLICATE' }),
    ]));

    const ambiguousOwner = api.normalizeWorkflowInput(input({
      nodes: [
        { id: 'same', ports: [{ id: 'first-out', direction: 'output' }] },
        { id: 'same', ports: [{ id: 'second-out', direction: 'output' }] },
        { id: 'target', ports: [{ id: 'target-in', direction: 'input' }] },
      ],
      edges: [{
        id: 'edge-a',
        source: { nodeId: 'same', portId: 'first-out' },
        target: { nodeId: 'target', portId: 'target-in' },
      }],
      groups: [],
    }));
    expect(ambiguousOwner.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_EDGE_SOURCE_INVALID',
    }));
    expect(ambiguousOwner.diagnostics).not.toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_EDGE_SOURCE_MISSING',
    }));
  });

  it('accepts node and group boundary endpoints and rejects invalid ownership or direction (AC2)', async () => {
    const api = await loadApi();
    const accepted = api.normalizeWorkflowInput(input({
      edges: [{
        id: 'edge-boundary',
        source: { groupId: 'group-main', portId: 'group-main:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      }],
    }));
    expect(accepted.ok).toBe(true);
    expect(rows((accepted.value as Row).edges)[0]).toEqual(expect.objectContaining({
      source: { groupId: 'group-main', portId: 'group-main:out' },
      target: { nodeId: 'node-b', portId: 'node-b:in' },
    }));

    const wrongDirection = api.normalizeWorkflowInput(input({
      edges: [{
        id: 'edge-boundary',
        source: { groupId: 'group-main', portId: 'group-main:in' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      }],
    }));
    expect(wrongDirection.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_EDGE_SOURCE_PORT_INVALID',
    }));

    const ambiguousOwner = api.normalizeWorkflowInput(input({
      edges: [{
        id: 'edge-boundary',
        source: { nodeId: 'node-a', groupId: 'group-main', portId: 'node-a:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      }],
    }));
    expect(ambiguousOwner.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_EDGE_SOURCE_INVALID',
    }));
  });

  it('rejects dangling aliases and inconsistent or multiple containment (AC2)', async () => {
    const api = await loadApi();
    const danglingAlias = api.normalizeWorkflowInput(input({ aliases: { old: 'absent' } }));
    expect(danglingAlias.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_ALIAS_TARGET_MISSING',
    }));

    const containment = api.normalizeWorkflowInput(input({
      nodes: [{ id: 'node-a', parentId: 'group-a', ports: [] }],
      edges: [],
      groups: [
        { id: 'group-a', memberIds: [], ports: [] },
        { id: 'group-b', memberIds: ['node-a'], ports: [] },
        { id: 'group-c', memberIds: ['node-a'], ports: [] },
      ],
    }));
    expect(containment.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'WORKFLOW_CONTAINMENT_MULTIPLE_PARENTS' }),
      expect.objectContaining({ code: 'WORKFLOW_CONTAINMENT_CONFLICT' }),
    ]));

    const missingClaims = api.normalizeWorkflowInput(input({
      nodes: [{ id: 'node-a', parentId: 'absent-group', ports: [] }],
      edges: [],
      groups: [{ id: 'group-main', memberIds: ['absent-member'], ports: [] }],
      aliases: {},
    }));
    expect(missingClaims.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'WORKFLOW_PARENT_MISSING',
        elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0].parentId' },
      }),
      expect.objectContaining({
        code: 'WORKFLOW_GROUP_MEMBER_MISSING',
        elementRef: { kind: 'group', id: 'group-main', path: '$.groups[0].memberIds[0]' },
      }),
    ]));
  });

  it('uses iterative containment validation for deep acyclic group nesting (AC2)', async () => {
    const api = await loadApi();
    const depth = 12_000;
    const groups = Array.from({ length: depth }, (_, index) => ({
      id: `group-${index}`,
      ...(index + 1 < depth ? { parentId: `group-${index + 1}` } : {}),
      memberIds: [],
      ports: [],
    }));
    const result = api.normalizeWorkflowInput(input({ nodes: [], edges: [], groups, aliases: {} }));
    expect(result).toMatchObject({ ok: true, diagnostics: [] });
    expect(rows((result.value as Row).groups)).toHaveLength(depth);
  });

  it('supplies empty optional collections and preserves node and edge payload references (AC2)', async () => {
    const api = await loadApi();
    const nodeData = { next: 'opaque' };
    const edgeData = { then: 'opaque' };
    const source = input({
      nodes: [
        { id: 'node-a', ports: [{ id: 'out', direction: 'output' }], data: nodeData },
        { id: 'node-b', ports: [{ id: 'in', direction: 'input' }] },
      ],
      edges: [{
        id: 'edge-a',
        source: { nodeId: 'node-a', portId: 'out' },
        target: { nodeId: 'node-b', portId: 'in' },
        data: edgeData,
      }],
      groups: undefined,
      aliases: undefined,
    });
    const result = api.normalizeWorkflowInput(source);
    expect(result.ok).toBe(true);
    const normalized = result.value as Row;
    expect(normalized.groups).toEqual([]);
    expect(normalized.aliases).toEqual({});
    expect(rows(normalized.nodes)[0].data).toBe(nodeData);
    expect(rows(normalized.edges)[0].data).toBe(edgeData);
  });

  it('makes rejection atomic so a consumer retains its prior valid normalized state (AC3)', async () => {
    const api = await loadApi();
    const accepted = api.normalizeWorkflowInput(deepFreeze(input()));
    expect(accepted.ok).toBe(true);
    const previous = accepted.value as Row;
    const previousSnapshot = JSON.stringify(previous);

    const rejected = api.normalizeWorkflowInput(deepFreeze(input({
      revision: 'source-revision-13',
      nodes: [{ id: 'duplicate' }, { id: 'duplicate' }],
      edges: [],
      groups: [],
    })));
    const visibleState = rejected.ok ? rejected.value : previous;

    expect(rejected).toMatchObject({ ok: false, diagnostics: expect.any(Array) });
    expect(rejected).not.toHaveProperty('value');
    expect(visibleState).toBe(previous);
    expect(JSON.stringify(previous)).toBe(previousSnapshot);
  });

  it('keeps the neutral public package free of framework, host, and domain dependencies or branches (AC4)', async () => {
    await loadApi();
    const manifestPath = resolve(packageRoot, 'package.json');
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Row;
    expect(manifest).toEqual(expect.objectContaining({
      name: '@beehexa/workflow-designer-model',
      type: 'module',
      hexasync: expect.objectContaining({ layer: 'core' }),
    }));

    const dependencyNames = Object.keys({
      ...((manifest.dependencies ?? {}) as Record<string, unknown>),
      ...((manifest.peerDependencies ?? {}) as Record<string, unknown>),
      ...((manifest.optionalDependencies ?? {}) as Record<string, unknown>),
    });
    const forbiddenDependencies = [
      '@beehexa/hexasync-template-model',
      '@beehexa/hexasync-template-worker-flow',
      '@beehexa/hexasync-template-frontend-flow',
      '@beehexa/hexasync-template-engine',
      '@beehexa/hexasync-workflow-profile-flow',
      '@beehexa/workflow-designer-playground',
      '@beehexa/workflow-designer-react',
      '@beehexa/workflow-designer-vanilla',
      '@beehexa/workflow-designer-vue',
      'vue',
      'react',
      'vscode',
    ];
    for (const dependency of forbiddenDependencies) {
      expect(dependencyNames, dependency).not.toContain(dependency);
    }

    const files = productionFiles(resolve(packageRoot, 'src'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(statSync(file).isFile()).toBe(true);
      const source = readFileSync(file, 'utf8');
      const specifiers = importSpecifiers(source);
      for (const specifier of specifiers) {
        expect(specifier, `${file}: ${specifier}`).not.toMatch(
          /^(?:@beehexa\/(?:hexasync-template-(?:model|worker-flow|frontend-flow|engine)|hexasync-workflow-(?:profile-flow|playground|react|vanilla|vue))(?:\/|$)|vue(?:\/|$)|react(?:\/|$)|vscode(?:\/|$))/,
        );
        expect(specifier, `${file}: ${specifier}`).not.toMatch(
          /(?:^|[/@._-])(?:core\.api|dashboard-v2|control-center|vnext)(?:$|[/._-])/i,
        );
      }
      expect(source, file).not.toMatch(/\bcase\s+['"](?:puller|pusher|webhook|profile|task)['"]|(?:===|!==)\s*['"](?:puller|pusher|webhook|profile|task)['"]/i);
    }
  });
});
