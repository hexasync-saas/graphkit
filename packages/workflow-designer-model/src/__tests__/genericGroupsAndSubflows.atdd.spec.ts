import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';
import type {
  WorkflowEndpoint,
  WorkflowInput,
  WorkflowNormalizationResult,
  WorkflowSubflow,
} from '../index.js';

type Row = Record<string, unknown>;
type NormalizeResult = Readonly<{
  ok: boolean;
  value?: Row;
  diagnostics: readonly Row[];
}>;
type WorkflowModelApi = Readonly<{
  normalizeWorkflowInput: (input: Row, options?: Row) => NormalizeResult;
}>;
type Assert<T extends true> = T;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2) ? true : false;
type TypedSubflowData = Readonly<{ marker: 'typed-subflow-data' }>;
type TypedWorkflowInput = WorkflowInput<
  unknown,
  unknown,
  unknown,
  unknown,
  unknown,
  TypedSubflowData
>;
type TypedNormalizationResult = WorkflowNormalizationResult<
  unknown,
  unknown,
  unknown,
  unknown,
  unknown,
  TypedSubflowData
>;
type TypedNormalizationSuccess = Extract<TypedNormalizationResult, { readonly ok: true }>;

const publicTypeAssertions: readonly [
  Assert<{} extends Pick<TypedWorkflowInput, 'subflows'> ? true : false>,
  Assert<Equal<
    Pick<TypedWorkflowInput, 'subflows'>,
    Readonly<Pick<TypedWorkflowInput, 'subflows'>>
  >>,
  Assert<Equal<
    NonNullable<TypedWorkflowInput['subflows']> extends unknown[] ? true : false,
    false
  >>,
  Assert<{} extends Pick<WorkflowSubflow, 'childWorkflowRef'> ? false : true>,
  Assert<Equal<
    NonNullable<TypedWorkflowInput['subflows']>[number]['data'],
    TypedSubflowData | undefined
  >>,
  Assert<Equal<
    TypedNormalizationSuccess['value']['subflows'][number]['data'],
    TypedSubflowData | undefined
  >>,
  Assert<{} extends Pick<TypedNormalizationSuccess['value'], 'subflows'> ? false : true>,
  Assert<Equal<
    Pick<TypedNormalizationSuccess['value'], 'subflows'>,
    Readonly<Pick<TypedNormalizationSuccess['value'], 'subflows'>>
  >>,
  Assert<Equal<
    TypedNormalizationSuccess['value']['subflows'] extends unknown[] ? true : false,
    false
  >>,
  Assert<{ subflowId: string; portId: string } extends WorkflowEndpoint ? true : false>,
  Assert<Equal<
    { nodeId: string; groupId: string; portId: string } extends WorkflowEndpoint
      ? true
      : false,
    false
  >>,
  Assert<Equal<
    { nodeId: string; subflowId: string; portId: string } extends WorkflowEndpoint
      ? true
      : false,
    false
  >>,
  Assert<Equal<
    { groupId: string; subflowId: string; portId: string } extends WorkflowEndpoint
      ? true
      : false,
    false
  >>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true];

const api = publicApi as unknown as WorkflowModelApi;
const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-model');

const childRef = (id: string): Row => ({
  namespace: 'example.host',
  projectScope: 'project-a',
  id,
});

const subflow = (id: string, overrides: Row = {}): Row => ({
  id,
  kind: 'opaque-subflow',
  title: 'Referenced ' + id,
  label: 'Open ' + id,
  childWorkflowRef: childRef('child-' + id),
  ports: [
    { id: id + ':in', direction: 'input' },
    { id: id + ':out', direction: 'output' },
  ],
  ...overrides,
});

const workflow = (overrides: Row = {}): Row => ({
  schemaVersion: 1,
  workflowRef: childRef('parent-workflow'),
  revision: 'revision-1',
  nodes: [],
  edges: [],
  groups: [],
  subflows: [],
  aliases: {},
  ...overrides,
});

const rows = (value: unknown): Row[] => value as Row[];

const normalize = (overrides: Row = {}): NormalizeResult =>
  api.normalizeWorkflowInput(workflow(overrides));

const requireSuccess = (result: NormalizeResult): Row => {
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  if (!result.ok || result.value === undefined) throw new Error('Expected successful normalization');
  return result.value;
};

const diagnostic = (result: NormalizeResult, code: string): Row => {
  const match = result.diagnostics.find(item => item.code === code);
  expect(match, code).toBeDefined();
  return match as Row;
};

const sourceFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return entry.isFile() && /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });

const importSpecifiers = (source: string): readonly string[] => [
  ...source.matchAll(
    /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
  ),
].map(match => match[1]);

describe('Story 1.8 — render generic groups and subflows', () => {
  it('exposes readonly generic subflow contracts with exclusive endpoints (AC1, AC2)', () => {
    expect(publicTypeAssertions).toEqual([
      true, true, true, true, true, true, true, true, true, true, true, true, true,
    ]);
  });

  it('normalizes ordered inline groups and referenced subflows as caller-supplied composition (AC1)', () => {
    const groupData = { ownedBy: 'caller' };
    const groupPresentation = { layout: 'opaque-group-default' };
    const subflowData = { ownedBy: 'caller' };
    const subflowPresentation = { component: 'opaque-subflow-default' };
    const result = normalize({
      nodes: [{ id: 'node-a', parentId: 'group-inner', ports: [] }],
      groups: [
        {
          id: 'group-root',
          kind: 'opaque-root',
          title: 'Root',
          label: 'Root label',
          memberIds: ['group-inner', 'subflow-b'],
          ports: [],
        },
        {
          id: 'group-inner',
          kind: 'opaque-inner',
          title: 'Inner',
          label: 'Inner label',
          parentId: 'group-root',
          memberIds: ['node-a', 'subflow-a'],
          ports: [{ id: 'group-inner:out', direction: 'output' }],
          childWorkflowRef: childRef('optional-inline-child'),
          data: groupData,
          presentation: groupPresentation,
        },
      ],
      subflows: [
        subflow('subflow-a', {
          parentId: 'group-inner',
          data: subflowData,
          presentation: subflowPresentation,
        }),
        subflow('subflow-b', { parentId: 'group-root' }),
      ],
    });

    const normalized = requireSuccess(result);
    expect(rows(normalized.groups).map(group => group.id)).toEqual(['group-root', 'group-inner']);
    expect(rows(normalized.subflows).map(item => item.id)).toEqual(['subflow-a', 'subflow-b']);
    expect(rows(normalized.groups)[1]).toMatchObject({
      id: 'group-inner',
      kind: 'opaque-inner',
      title: 'Inner',
      label: 'Inner label',
      parentId: 'group-root',
      memberIds: ['node-a', 'subflow-a'],
      ports: [{ id: 'group-inner:out', direction: 'output' }],
      childWorkflowRef: childRef('optional-inline-child'),
    });
    expect(rows(normalized.groups)[1].data).toBe(groupData);
    expect(rows(normalized.groups)[1].presentation).toBe(groupPresentation);
    expect(rows(normalized.subflows)[0]).toMatchObject({
      id: 'subflow-a',
      kind: 'opaque-subflow',
      title: 'Referenced subflow-a',
      label: 'Open subflow-a',
      parentId: 'group-inner',
      childWorkflowRef: childRef('child-subflow-a'),
      ports: [
        { id: 'subflow-a:in', direction: 'input' },
        { id: 'subflow-a:out', direction: 'output' },
      ],
    });
    expect(rows(normalized.subflows)[0].data).toBe(subflowData);
    expect(rows(normalized.subflows)[0].presentation).toBe(subflowPresentation);
  });

  it('snapshots every supplied subflow field once before validation and construction (AC1)', () => {
    const reads = new Map<string, number>();
    const changing = (field: string, first: unknown, later: unknown): (() => unknown) => () => {
      const count = (reads.get(field) ?? 0) + 1;
      reads.set(field, count);
      return count === 1 ? first : later;
    };
    const firstData = { owner: 'caller' };
    const firstPresentation = { appearance: 'caller' };
    const source: Row = {};
    Object.defineProperties(source, {
      id: { enumerable: true, get: changing('id', 'subflow-a', 'changed-id') },
      kind: { enumerable: true, get: changing('kind', 'first-kind', 42) },
      title: { enumerable: true, get: changing('title', 'First title', false) },
      label: { enumerable: true, get: changing('label', 'First label', null) },
      parentId: { enumerable: true, get: changing('parentId', 'group-a', 'changed-parent') },
      childWorkflowRef: {
        enumerable: true,
        get: changing('childWorkflowRef', childRef('child-a'), null),
      },
      ports: {
        enumerable: true,
        get: changing('ports', [{ id: 'subflow-a:out', direction: 'output' }], null),
      },
      data: { enumerable: true, get: changing('data', firstData, { changed: true }) },
      presentation: {
        enumerable: true,
        get: changing('presentation', firstPresentation, { changed: true }),
      },
    });

    const normalized = requireSuccess(normalize({
      groups: [{ id: 'group-a', memberIds: ['subflow-a'], ports: [] }],
      subflows: [source],
    }));

    expect(rows(normalized.subflows)[0]).toMatchObject({
      id: 'subflow-a',
      kind: 'first-kind',
      title: 'First title',
      label: 'First label',
      parentId: 'group-a',
      childWorkflowRef: childRef('child-a'),
      ports: [{ id: 'subflow-a:out', direction: 'output' }],
    });
    expect(rows(normalized.subflows)[0].data).toBe(firstData);
    expect(rows(normalized.subflows)[0].presentation).toBe(firstPresentation);
    expect(Object.fromEntries(reads)).toEqual({
      id: 1,
      kind: 1,
      title: 1,
      label: 1,
      parentId: 1,
      childWorkflowRef: 1,
      ports: 1,
      data: 1,
      presentation: 1,
    });
  });

  it('lets group membership address nodes, groups, and subflows with one effective parent (AC1)', () => {
    const accepted = normalize({
      nodes: [{ id: 'node-a', parentId: 'group-inner', ports: [] }],
      groups: [
        { id: 'group-root', memberIds: ['group-inner'], ports: [] },
        {
          id: 'group-inner',
          parentId: 'group-root',
          memberIds: ['node-a', 'subflow-a'],
          ports: [],
        },
      ],
      subflows: [subflow('subflow-a', { parentId: 'group-inner' })],
    });
    const normalized = requireSuccess(accepted);

    expect(rows(normalized.groups).map(group => group.memberIds)).toEqual([
      ['group-inner'],
      ['node-a', 'subflow-a'],
    ]);
    expect(rows(normalized.subflows)[0].parentId).toBe('group-inner');

    const conflicting = normalize({
      groups: [
        { id: 'group-a', memberIds: [], ports: [] },
        { id: 'group-b', memberIds: ['subflow-a'], ports: [] },
      ],
      subflows: [subflow('subflow-a', { parentId: 'group-a' })],
    });
    expect(conflicting.ok).toBe(false);
    expect(diagnostic(conflicting, 'WORKFLOW_CONTAINMENT_CONFLICT')).toMatchObject({
      elementRef: { kind: 'group', id: 'group-b', path: '$.groups[1].memberIds[0]' },
    });
  });

  it('accepts subflow aliases and diagnostic anchors without interpreting them (AC1, AC2)', () => {
    const result = api.normalizeWorkflowInput(workflow({
      subflows: [subflow('subflow-a')],
      aliases: { legacy: 'subflow-a' },
      diagnostics: [{
        code: 'CALLER_NOTE',
        severity: 'info',
        elementRef: { kind: 'subflow', id: 'subflow-a', path: '$.subflows[0]' },
      }],
      requiredRegistryReferences: [{
        kind: 'renderer',
        id: 'generic-subflow',
        required: true,
        elementRef: { kind: 'subflow', id: 'legacy', path: '$.subflows[0]' },
      }],
    }), {
      registrySnapshot: [{ kind: 'renderer', id: 'generic-subflow' }],
    });
    const normalized = requireSuccess(result);

    expect(normalized.aliases).toEqual({ legacy: 'subflow-a' });
    expect(rows(normalized.diagnostics)[0].elementRef).toEqual({
      kind: 'subflow',
      id: 'subflow-a',
      path: '$.subflows[0]',
    });
    expect(rows(normalized.requiredRegistryReferences)[0].elementRef).toEqual({
      kind: 'subflow',
      id: 'legacy',
      path: '$.subflows[0]',
    });
  });

  it('preserves arbitrary ordered boundary transitions across node, group, and subflow owners (AC2)', () => {
    const edgeData = { route: 'caller-owned' };
    const edgePresentation = { routing: 'manual' };
    const edges: Row[] = [
      {
        id: 'edge-self',
        source: { subflowId: 'subflow-a', portId: 'subflow-a:out' },
        target: { subflowId: 'subflow-a', portId: 'subflow-a:in' },
        kind: 'opaque-self',
        label: 'self',
      },
      {
        id: 'edge-parallel-a',
        source: { subflowId: 'subflow-a', portId: 'subflow-a:out' },
        target: { groupId: 'group-main', portId: 'group-main:in' },
        kind: 'opaque-route',
        label: 'parallel-a',
        data: edgeData,
        presentation: edgePresentation,
      },
      {
        id: 'edge-parallel-b',
        source: { subflowId: 'subflow-a', portId: 'subflow-a:out' },
        target: { groupId: 'group-main', portId: 'group-main:in' },
        kind: 'opaque-route',
        label: 'parallel-b',
      },
      {
        id: 'edge-cycle-a',
        source: { groupId: 'group-main', portId: 'group-main:out' },
        target: { nodeId: 'node-a', portId: 'node-a:in' },
      },
      {
        id: 'edge-cycle-b',
        source: { nodeId: 'node-a', portId: 'node-a:out' },
        target: { groupId: 'group-main', portId: 'group-main:in' },
      },
    ];
    const normalized = requireSuccess(normalize({
      nodes: [{
        id: 'node-a',
        ports: [
          { id: 'node-a:in', direction: 'input' },
          { id: 'node-a:out', direction: 'output' },
        ],
      }],
      groups: [{
        id: 'group-main',
        memberIds: [],
        ports: [
          { id: 'group-main:in', direction: 'input' },
          { id: 'group-main:out', direction: 'output' },
        ],
      }],
      subflows: [subflow('subflow-a')],
      edges,
    }));

    expect(rows(normalized.edges).map(edge => edge.id)).toEqual(edges.map(edge => edge.id));
    expect(rows(normalized.edges)).toEqual(edges);
    expect(rows(normalized.edges)[1].data).toBe(edgeData);
    expect(rows(normalized.edges)[1].presentation).toBe(edgePresentation);
  });

  it('reports malformed subflows and subflow endpoints with stable exact paths (AC2)', () => {
    const validTarget = {
      nodes: [{ id: 'target', ports: [{ id: 'target:in', direction: 'input' }] }],
    };
    const sparseSubflows: unknown[] = [];
    sparseSubflows.length = 1;
    const throwingChildWorkflowRef = subflow('subflow-a');
    Object.defineProperty(throwingChildWorkflowRef, 'childWorkflowRef', {
      configurable: true,
      enumerable: true,
      get: () => { throw new Error('child reference unavailable'); },
    });
    const cases: readonly Readonly<{ code: string; path: string; change: Row }>[] = [
      { code: 'WORKFLOW_SUBFLOWS_INVALID', path: '$.subflows', change: { subflows: null } },
      { code: 'WORKFLOW_SUBFLOW_INVALID', path: '$.subflows[0]', change: { subflows: [null] } },
      {
        code: 'WORKFLOW_COLLECTION_SLOT_MISSING',
        path: '$.subflows[0]',
        change: { subflows: sparseSubflows },
      },
      {
        code: 'WORKFLOW_SUBFLOW_ID_REQUIRED',
        path: '$.subflows[0].id',
        change: { subflows: [{ childWorkflowRef: childRef('child-a'), ports: [] }] },
      },
      {
        code: 'WORKFLOW_SUBFLOW_ID_DUPLICATE',
        path: '$.subflows[1]',
        change: { subflows: [subflow('same'), subflow('same')] },
      },
      {
        code: 'WORKFLOW_ELEMENT_ID_COLLISION',
        path: '$.subflows[0]',
        change: { nodes: [{ id: 'same', ports: [] }], subflows: [subflow('same')] },
      },
      {
        code: 'WORKFLOW_ELEMENT_ID_COLLISION',
        path: '$.subflows[0]',
        change: {
          groups: [{ id: 'same', memberIds: [], ports: [] }],
          subflows: [subflow('same')],
        },
      },
      {
        code: 'WORKFLOW_KIND_INVALID',
        path: '$.subflows[0].kind',
        change: { subflows: [subflow('subflow-a', { kind: 1 })] },
      },
      {
        code: 'WORKFLOW_TEXT_INVALID',
        path: '$.subflows[0].title',
        change: { subflows: [subflow('subflow-a', { title: false })] },
      },
      {
        code: 'WORKFLOW_TEXT_INVALID',
        path: '$.subflows[0].label',
        change: { subflows: [subflow('subflow-a', { label: [] })] },
      },
      {
        code: 'WORKFLOW_PARENT_ID_INVALID',
        path: '$.subflows[0].parentId',
        change: { subflows: [subflow('subflow-a', { parentId: 7 })] },
      },
      {
        code: 'WORKFLOW_PORTS_INVALID',
        path: '$.subflows[0].ports',
        change: { subflows: [subflow('subflow-a', { ports: null })] },
      },
      {
        code: 'WORKFLOW_REF_INVALID',
        path: '$.subflows[0].childWorkflowRef',
        change: {
          subflows: [{ id: 'subflow-a', ports: [] }],
        },
      },
      {
        code: 'WORKFLOW_REF_INVALID',
        path: '$.subflows[0].childWorkflowRef',
        change: { subflows: [throwingChildWorkflowRef] },
      },
      {
        code: 'WORKFLOW_REF_INVALID',
        path: '$.subflows[0].childWorkflowRef.namespace',
        change: {
          subflows: [subflow('subflow-a', {
            childWorkflowRef: { projectScope: 'project-a', id: 'child-a' },
          })],
        },
      },
      {
        code: 'WORKFLOW_EDGE_SOURCE_INVALID',
        path: '$.edges[0].source',
        change: {
          ...validTarget,
          subflows: [subflow('subflow-a')],
          edges: [{
            id: 'edge-a',
            source: { nodeId: 'target', subflowId: 'subflow-a', portId: 'subflow-a:out' },
            target: { nodeId: 'target', portId: 'target:in' },
          }],
        },
      },
      {
        code: 'WORKFLOW_EDGE_SOURCE_MISSING',
        path: '$.edges[0].source.subflowId',
        change: {
          ...validTarget,
          edges: [{
            id: 'edge-a',
            source: { subflowId: 'absent', portId: 'out' },
            target: { nodeId: 'target', portId: 'target:in' },
          }],
        },
      },
      {
        code: 'WORKFLOW_EDGE_SOURCE_INVALID',
        path: '$.edges[0].source.subflowId',
        change: {
          nodes: [
            { id: 'shared', ports: [{ id: 'node:out', direction: 'output' }] },
            { id: 'target', ports: [{ id: 'target:in', direction: 'input' }] },
          ],
          subflows: [subflow('shared')],
          edges: [{
            id: 'edge-a',
            source: { subflowId: 'shared', portId: 'shared:out' },
            target: { nodeId: 'target', portId: 'target:in' },
          }],
        },
      },
      {
        code: 'WORKFLOW_EDGE_SOURCE_PORT_MISSING',
        path: '$.edges[0].source.portId',
        change: {
          ...validTarget,
          subflows: [subflow('subflow-a')],
          edges: [{
            id: 'edge-a',
            source: { subflowId: 'subflow-a', portId: 'absent' },
            target: { nodeId: 'target', portId: 'target:in' },
          }],
        },
      },
      {
        code: 'WORKFLOW_EDGE_SOURCE_PORT_INVALID',
        path: '$.edges[0].source.portId',
        change: {
          ...validTarget,
          subflows: [subflow('subflow-a')],
          edges: [{
            id: 'edge-a',
            source: { subflowId: 'subflow-a', portId: 'subflow-a:in' },
            target: { nodeId: 'target', portId: 'target:in' },
          }],
        },
      },
      {
        code: 'WORKFLOW_EDGE_TARGET_PORT_INVALID',
        path: '$.edges[0].target.portId',
        change: {
          nodes: [{ id: 'source', ports: [{ id: 'source:out', direction: 'output' }] }],
          subflows: [subflow('subflow-a')],
          edges: [{
            id: 'edge-a',
            source: { nodeId: 'source', portId: 'source:out' },
            target: { subflowId: 'subflow-a', portId: 'subflow-a:out' },
          }],
        },
      },
    ];

    for (const testCase of cases) {
      const result = normalize(testCase.change);
      expect(result.ok, testCase.code).toBe(false);
      expect(diagnostic(result, testCase.code), testCase.code).toMatchObject({
        elementRef: { path: testCase.path },
      });
    }
  });

  it('retains subflow owner and containment claims when its child reference is invalid (AC2)', () => {
    const invalidSubflow = {
      id: 'subflow-a',
      parentId: 'group-a',
      ports: [{ id: 'subflow-a:out', direction: 'output' }],
    };
    const throwingSubflow = { ...invalidSubflow };
    Object.defineProperty(throwingSubflow, 'childWorkflowRef', {
      enumerable: true,
      get: () => { throw new Error('child reference unavailable'); },
    });

    for (const candidate of [invalidSubflow, throwingSubflow]) {
      const result = normalize({
        nodes: [{ id: 'target', ports: [{ id: 'target:in', direction: 'input' }] }],
        groups: [{ id: 'group-a', memberIds: ['subflow-a'], ports: [] }],
        subflows: [candidate],
        edges: [{
          id: 'edge-a',
          source: { subflowId: 'subflow-a', portId: 'subflow-a:out' },
          target: { nodeId: 'target', portId: 'target:in' },
        }],
      });

      expect(result.diagnostics.map(item => ({
        code: item.code,
        path: (item.elementRef as Row).path,
      }))).toEqual([{
        code: 'WORKFLOW_REF_INVALID',
        path: '$.subflows[0].childWorkflowRef',
      }]);
      expect(result).not.toHaveProperty('value');
    }
  });

  it('rejects invalid subflow containment without recursive traversal (AC2)', () => {
    const missingParent = normalize({
      groups: [],
      subflows: [subflow('subflow-a', { parentId: 'absent' })],
    });
    expect(diagnostic(missingParent, 'WORKFLOW_PARENT_MISSING')).toMatchObject({
      elementRef: { kind: 'subflow', id: 'subflow-a', path: '$.subflows[0].parentId' },
    });

    const missingMember = normalize({
      groups: [{ id: 'group-a', memberIds: ['absent'], ports: [] }],
      subflows: [subflow('subflow-a')],
    });
    expect(diagnostic(missingMember, 'WORKFLOW_GROUP_MEMBER_MISSING')).toMatchObject({
      elementRef: { kind: 'group', id: 'group-a', path: '$.groups[0].memberIds[0]' },
    });

    const multipleParents = normalize({
      groups: [
        { id: 'group-a', memberIds: ['subflow-a'], ports: [] },
        { id: 'group-b', memberIds: ['subflow-a'], ports: [] },
      ],
      subflows: [subflow('subflow-a')],
    });
    expect(diagnostic(multipleParents, 'WORKFLOW_CONTAINMENT_MULTIPLE_PARENTS')).toMatchObject({
      elementRef: { kind: 'group', id: 'group-b', path: '$.groups[1].memberIds[0]' },
    });

    const cycleWithSubflowMember = normalize({
      groups: [
        { id: 'group-a', parentId: 'group-b', memberIds: ['subflow-a'], ports: [] },
        { id: 'group-b', parentId: 'group-a', memberIds: [], ports: [] },
      ],
      subflows: [subflow('subflow-a', { parentId: 'group-a' })],
    });
    expect(diagnostic(cycleWithSubflowMember, 'WORKFLOW_CONTAINMENT_CYCLE').elementRef)
      .toEqual(expect.objectContaining({ path: expect.stringMatching(/^\$\.groups\[[01]\]\.parentId$/) }));
  });

  it('never synthesizes lifecycle topology from groups, references, ports, or presentation defaults (AC3)', () => {
    const defaults = {
      collapsed: true,
      bounds: { x: 10, y: 20, width: 300, height: 160 },
      childViewport: { x: 1, y: 2, zoom: 0.75 },
      selectedSubflow: 'subflow-a',
      navigationPath: ['subflow-a'],
      outcomes: ['entry', 'exit', 'success', 'failure', 'cancellation', 'finalization'],
    };
    const source = workflow({
      nodes: [],
      edges: [],
      groups: [{
        id: 'group-a',
        memberIds: ['subflow-a'],
        ports: [
          { id: 'group-a:in', direction: 'input' },
          { id: 'group-a:out', direction: 'output' },
        ],
        childWorkflowRef: childRef('inline-child'),
        presentation: defaults,
      }],
      subflows: [subflow('subflow-a', { parentId: 'group-a', presentation: defaults })],
      presentation: defaults,
    });

    const first = api.normalizeWorkflowInput(source);
    const second = api.normalizeWorkflowInput(source);
    const normalized = requireSuccess(first);

    expect(first).toEqual(second);
    expect(rows(normalized.nodes)).toEqual([]);
    expect(rows(normalized.edges)).toEqual([]);
    expect(rows(normalized.groups).map(group => group.id)).toEqual(['group-a']);
    expect(rows(normalized.subflows).map(item => item.id)).toEqual(['subflow-a']);
    expect(normalized.presentation).toBe(defaults);
    expect(rows(normalized.groups)[0].presentation).toBe(defaults);
    expect(rows(normalized.subflows)[0].presentation).toBe(defaults);
  });

  it('freezes detached subflow structure while leaving opaque caller values owned by the caller (AC1, AC3)', () => {
    const portData = { socket: 'opaque' };
    const subflowData = { next: 'must-not-be-interpreted' };
    const presentation = {
      collapsed: true,
      bounds: { x: 10, y: 20 },
      navigationPath: ['child-a'],
    };
    const sourceSubflow = subflow('subflow-a', {
      ports: [{ id: 'subflow-a:out', direction: 'output', data: portData }],
      data: subflowData,
      presentation,
    });
    const source = workflow({ subflows: [sourceSubflow] });
    const normalized = requireSuccess(api.normalizeWorkflowInput(source));

    expect(normalized.subflows).toBeInstanceOf(Array);
    const normalizedSubflow = rows(normalized.subflows)[0];
    expect(normalized.subflows).not.toBe(source.subflows);
    expect(normalizedSubflow).not.toBe(sourceSubflow);
    expect(normalizedSubflow.childWorkflowRef).not.toBe(sourceSubflow.childWorkflowRef);
    expect(normalizedSubflow.ports).not.toBe(sourceSubflow.ports);
    expect(Object.isFrozen(normalized.subflows)).toBe(true);
    expect(Object.isFrozen(normalizedSubflow)).toBe(true);
    expect(Object.isFrozen(normalizedSubflow.childWorkflowRef)).toBe(true);
    expect(Object.isFrozen(normalizedSubflow.ports)).toBe(true);
    expect(Object.isFrozen(rows(normalizedSubflow.ports)[0])).toBe(true);
    expect(normalizedSubflow.data).toBe(subflowData);
    expect(normalizedSubflow.presentation).toBe(presentation);
    expect(rows(normalizedSubflow.ports)[0].data).toBe(portData);
    expect(Object.isFrozen(subflowData)).toBe(false);
    expect(Object.isFrozen(presentation)).toBe(false);
    expect(Object.isFrozen(portData)).toBe(false);
    expect(rows(normalized.edges)).toEqual([]);
    expect(rows(normalized.groups)).toEqual([]);
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(sourceSubflow)).toBe(false);
  });

  it('keeps the public subflow contract dependency-free (AC3)', () => {
    const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as Row;
    const contracts = readFileSync(resolve(packageRoot, 'src/contracts.ts'), 'utf8');
    const files = sourceFiles(resolve(packageRoot, 'src'));
    const dependencies = Object.keys({
      ...((manifest.dependencies ?? {}) as Record<string, unknown>),
      ...((manifest.peerDependencies ?? {}) as Record<string, unknown>),
      ...((manifest.optionalDependencies ?? {}) as Record<string, unknown>),
    });

    expect(contracts).toMatch(/export\s+interface\s+WorkflowSubflow\b/);
    expect(contracts).toMatch(/readonly\s+subflows(?:\?)?\s*:/);

    const forbiddenDependencies = [
      '@beehexa/hexasync-template-model',
      '@beehexa/hexasync-template-worker-flow',
      '@beehexa/hexasync-template-frontend-flow',
      '@beehexa/hexasync-template-engine',
      '@beehexa/workflow-designer-core',
      '@beehexa/hexasync-workflow-events',
      '@beehexa/hexasync-workflow-indexeddb',
      '@beehexa/workflow-designer-react',
      '@beehexa/workflow-designer-vanilla',
      '@beehexa/workflow-designer-vue',
      'react',
      'vue',
      'vscode',
    ];
    for (const dependency of forbiddenDependencies) {
      expect(dependencies, dependency).not.toContain(dependency);
    }
    for (const file of files) {
      for (const specifier of importSpecifiers(readFileSync(file, 'utf8'))) {
        expect(specifier, file + ': ' + specifier).not.toMatch(
          /^(?:@beehexa\/(?:hexasync-template-|hexasync-workflow-(?:core|events|indexeddb|react|vanilla|vue))|react(?:\/|$)|vue(?:\/|$)|vscode(?:\/|$))/,
        );
      }
    }
  });
});
