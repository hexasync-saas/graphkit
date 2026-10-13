import { describe, expect, it, vi } from 'vitest';

import { normalizeWorkflowInput } from '../index.js';

type MutableRow = Record<string, unknown>;

const asRow = (value: unknown): MutableRow => value as MutableRow;
const asRows = (value: unknown): MutableRow[] => value as MutableRow[];

const completeInput = (overrides: MutableRow = {}): MutableRow => ({
  schemaVersion: 1,
  workflowRef: {
    namespace: 'host.example',
    projectScope: 'project-a',
    id: 'workflow-a',
    scope: { project: 'project-a', segments: ['one', 'two'] },
  },
  revision: 'revision-1',
  nodes: [
    {
      id: 'node-a',
      kind: 'opaque-kind',
      parentId: 'group-a',
      ports: [
        { id: 'node-a:in', direction: 'input' },
        { id: 'node-a:out', direction: 'output' },
      ],
    },
    {
      id: 'node-b',
      kind: 'opaque-kind',
      parentId: 'group-a',
      ports: [{ id: 'node-b:in', direction: 'input' }],
    },
  ],
  edges: [
    {
      id: 'edge-a',
      source: { nodeId: 'node-a', portId: 'node-a:out' },
      target: { nodeId: 'node-b', portId: 'node-b:in' },
    },
    {
      id: 'edge-b',
      source: { nodeId: 'node-a', portId: 'node-a:out' },
      target: { nodeId: 'node-b', portId: 'node-b:in' },
    },
  ],
  groups: [
    {
      id: 'group-a',
      memberIds: ['node-a', 'node-b'],
      ports: [{ id: 'group-a:out', direction: 'output' }],
      childWorkflowRef: {
        namespace: 'host.example',
        projectScope: 'project-a',
        id: 'child-a',
        scope: { phase: 'child' },
      },
    },
    {
      id: 'group-b',
      memberIds: [],
      ports: [{ id: 'group-b:in', direction: 'input' }],
      childWorkflowRef: {
        namespace: 'host.example',
        projectScope: 'project-a',
        id: 'child-b',
        scope: { segments: ['nested'] },
      },
    },
  ],
  aliases: { legacy: 'node-a' },
  diagnostics: [
    {
      code: 'HOST_NOTE',
      severity: 'warning',
      message: 'Host-owned note',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      details: { source: 'host' },
    },
    {
      code: 'HOST_EDGE_NOTE',
      severity: 'info',
      elementRef: { kind: 'edge', id: 'edge-b', path: '$.edges[1]' },
      details: { source: 'host-edge' },
    },
  ],
  presentation: { viewport: 'opaque' },
  ...overrides,
});

const normalizeSuccessfully = (input: MutableRow): MutableRow => {
  const result = normalizeWorkflowInput(input);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`Expected normalization success, received ${result.diagnostics[0]?.code}`);
  return result as unknown as MutableRow;
};

const expectFrozen = (values: readonly unknown[]): void => {
  for (const value of values) expect(Object.isFrozen(value), String(value)).toBe(true);
};

const expectWriteRejected = (write: () => void): void => {
  expect(write).toThrow(TypeError);
};


describe('Story 1.2 — preserve input and opaque payload immutability', () => {
  it('freezes the complete library-owned normalized structure without freezing or changing the input (AC1, AC3)', () => {
    const source = completeInput();
    const sourceWorkflowRef = asRow(source.workflowRef);
    const sourceScope = asRow(sourceWorkflowRef.scope);
    const sourceNode = asRows(source.nodes)[0];
    const sourceGroup = asRows(source.groups)[0];
    const sourceChildRef = asRow(sourceGroup.childWorkflowRef);
    const sourceChildScope = asRow(sourceChildRef.scope);
    const sourceLaterChildRef = asRow(asRows(source.groups)[1].childWorkflowRef);
    const sourceLaterChildScope = asRow(sourceLaterChildRef.scope);
    const sourceDiagnostic = asRows(source.diagnostics)[0];
    const result = normalizeSuccessfully(source);
    const normalized = asRow(result.value);
    const workflowRef = asRow(normalized.workflowRef);
    const workflowScope = asRow(workflowRef.scope);
    const nodes = asRows(normalized.nodes);
    const groups = asRows(normalized.groups);
    const edges = asRows(normalized.edges);
    const diagnostics = asRows(normalized.diagnostics);
    const groupChildRef = asRow(groups[0].childWorkflowRef);
    const groupChildScope = asRow(groupChildRef.scope);
    const laterGroupChildRef = asRow(groups[1].childWorkflowRef);
    const laterGroupChildScope = asRow(laterGroupChildRef.scope);

    expectFrozen([
      result,
      result.diagnostics,
      normalized,
      workflowRef,
      workflowScope,
      workflowScope.segments,
      normalized.nodes,
      ...nodes,
      ...nodes.map(node => node.ports),
      ...nodes.flatMap(node => asRows(node.ports)),
      normalized.groups,
      ...groups,
      ...groups.map(group => group.memberIds),
      ...groups.map(group => group.ports),
      ...groups.flatMap(group => asRows(group.ports)),
      groupChildRef,
      groupChildScope,
      laterGroupChildRef,
      laterGroupChildScope,
      laterGroupChildScope.segments,
      normalized.edges,
      ...edges,
      ...edges.flatMap(edge => [edge.source, edge.target]),
      normalized.aliases,
      normalized.diagnostics,
      ...diagnostics,
      ...diagnostics.map(item => item.elementRef),
    ]);

    expect(workflowRef).not.toBe(sourceWorkflowRef);
    expect(workflowScope).not.toBe(sourceScope);
    expect(workflowScope.segments).not.toBe(sourceScope.segments);
    expect(groupChildRef).not.toBe(sourceChildRef);
    expect(groupChildScope).not.toBe(sourceChildScope);
    expect(laterGroupChildRef).not.toBe(sourceLaterChildRef);
    expect(laterGroupChildScope).not.toBe(sourceLaterChildScope);
    expect(laterGroupChildScope.segments).not.toBe(sourceLaterChildScope.segments);
    expect(diagnostics[0]).not.toBe(sourceDiagnostic);
    expect(diagnostics[0].elementRef).not.toBe(sourceDiagnostic.elementRef);

    expectWriteRejected(() => { asRow(result).ok = false; });
    expectWriteRejected(() => { asRow(normalized).revision = 'changed'; });
    expectWriteRejected(() => { asRow(workflowScope).project = 'changed'; });
    expectWriteRejected(() => { asRows(normalized.nodes).push({ id: 'injected' }); });
    expectWriteRejected(() => { asRow(edges[0].source).nodeId = 'node-b'; });
    expectWriteRejected(() => { asRows(nodes[1].ports)[0].id = 'changed'; });
    expectWriteRejected(() => { asRows(groups[1].ports)[0].id = 'changed'; });
    expectWriteRejected(() => { asRow(edges[1].target).nodeId = 'node-a'; });
    expectWriteRejected(() => { asRow(normalized.aliases).legacy = 'node-b'; });
    expectWriteRejected(() => { asRows(normalized.diagnostics).push({ code: 'INJECTED' }); });
    expectWriteRejected(() => { asRow(diagnostics[0].elementRef).path = '$.changed'; });
    expectWriteRejected(() => { asRow(diagnostics[1].elementRef).path = '$.changed'; });

    expect(source.revision).toBe('revision-1');
    expect(sourceScope.project).toBe('project-a');
    expect(sourceNode.id).toBe('node-a');
    expect(asRows(sourceNode.ports)[0].id).toBe('node-a:in');
    expect(asRow(source.aliases).legacy).toBe('node-a');
    expect(sourceDiagnostic.elementRef).toEqual({ kind: 'node', id: 'node-a', path: '$.nodes[0]' });
    expect([
      source,
      source.workflowRef,
      sourceScope,
      sourceScope.segments,
      source.nodes,
      sourceNode,
      sourceNode.ports,
      source.edges,
      source.groups,
      sourceGroup,
      sourceChildRef,
      sourceChildScope,
      sourceLaterChildRef,
      sourceLaterChildScope,
      sourceLaterChildScope.segments,
      source.aliases,
      source.diagnostics,
      sourceDiagnostic,
      sourceDiagnostic.elementRef,
    ].every(value => !Object.isFrozen(value))).toBe(true);
  });

  it('preserves every opaque payload by identity without freezing, cloning, or invoking host values (AC2)', () => {
    const execute = vi.fn(() => 'host-result');
    const nodeData: MutableRow = { execute };
    nodeData.self = nodeData;
    const edgeData = { branch: 'opaque' };
    const groupData = { nested: { hostOwned: true } };
    const portData = { socket: 'opaque' };
    const diagnosticDetails = { token: 'opaque' };
    const workflowPresentation = { viewport: { x: 10 } };
    const nodePresentation = { component: execute };
    const edgePresentation = { route: ['manual'] };
    const groupPresentation = { box: { width: 320 } };
    const source = completeInput({
      nodes: [
        {
          id: 'node-a',
          parentId: 'group-a',
          ports: [{ id: 'node-a:out', direction: 'output', data: portData }],
          data: nodeData,
          presentation: nodePresentation,
        },
        {
          id: 'node-b',
          parentId: 'group-a',
          ports: [{ id: 'node-b:in', direction: 'input' }],
        },
      ],
      edges: [{
        id: 'edge-a',
        source: { nodeId: 'node-a', portId: 'node-a:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
        data: edgeData,
        presentation: edgePresentation,
      }],
      groups: [{
        id: 'group-a',
        memberIds: ['node-a', 'node-b'],
        ports: [],
        data: groupData,
        presentation: groupPresentation,
      }],
      diagnostics: [{ code: 'HOST_NOTE', severity: 'info', details: diagnosticDetails }],
      presentation: workflowPresentation,
    });
    const result = normalizeSuccessfully(source);
    const normalized = asRow(result.value);
    const nodes = asRows(normalized.nodes);
    const edge = asRows(normalized.edges)[0];
    const group = asRows(normalized.groups)[0];
    const diagnostic = asRows(normalized.diagnostics)[0];

    expect(nodes[0].data).toBe(nodeData);
    expect(nodes[0].presentation).toBe(nodePresentation);
    expect(asRows(nodes[0].ports)[0].data).toBe(portData);
    expect(edge.data).toBe(edgeData);
    expect(edge.presentation).toBe(edgePresentation);
    expect(group.data).toBe(groupData);
    expect(group.presentation).toBe(groupPresentation);
    expect(diagnostic.details).toBe(diagnosticDetails);
    expect(normalized.presentation).toBe(workflowPresentation);
    expect(execute).not.toHaveBeenCalled();
    expect(nodeData.self).toBe(nodeData);
    expect([
      nodeData,
      edgeData,
      groupData,
      portData,
      diagnosticDetails,
      workflowPresentation,
      nodePresentation,
      edgePresentation,
      groupPresentation,
      execute,
    ].every(value => !Object.isFrozen(value))).toBe(true);
    expect(execute()).toBe('host-result');
  });

  it('does not enumerate, read inside, serialize, sanitize, fingerprint, or invoke hostile opaque payloads (AC2)', () => {
    const execute = vi.fn();
    const hostileProxy = new Proxy({}, {
      ownKeys: () => { throw new Error('opaque proxy was enumerated'); },
      get: () => { throw new Error('opaque proxy property was read'); },
      getOwnPropertyDescriptor: () => { throw new Error('opaque proxy descriptor was read'); },
    });
    const accessorPayload = Object.create(null) as MutableRow;
    Object.defineProperty(accessorPayload, 'secret', {
      enumerable: true,
      get: () => { throw new Error('opaque accessor was invoked'); },
    });
    accessorPayload.execute = execute;

    const result = normalizeSuccessfully(completeInput({
      nodes: [
        { id: 'node-a', ports: [{ id: 'node-a:out', direction: 'output' }], data: hostileProxy },
        { id: 'node-b', ports: [{ id: 'node-b:in', direction: 'input' }], presentation: accessorPayload },
      ],
      edges: [{
        id: 'edge-a',
        source: { nodeId: 'node-a', portId: 'node-a:out' },
        target: { nodeId: 'node-b', portId: 'node-b:in' },
      }],
      groups: [],
      aliases: {},
      diagnostics: [],
    }));
    const nodes = asRows(asRow(result.value).nodes);
    expect(nodes[0].data).toBe(hostileProxy);
    expect(nodes[1].presentation).toBe(accessorPayload);
    expect(execute).not.toHaveBeenCalled();

    let workflowRefReads = 0;
    const changingWorkflowRef: MutableRow = {
      namespace: 'host.example',
      projectScope: 'project-a',
    };
    Object.defineProperty(changingWorkflowRef, 'id', {
      enumerable: true,
      get: () => ++workflowRefReads === 1 ? 'workflow-a' : execute,
    });
    let elementPathReads = 0;
    const changingElementRef: MutableRow = { kind: 'node', id: 'node-a' };
    Object.defineProperty(changingElementRef, 'path', {
      enumerable: true,
      get: () => ++elementPathReads === 1 ? '$.nodes[0]' : hostileProxy,
    });
    const singleReadResult = normalizeSuccessfully(completeInput({
      workflowRef: changingWorkflowRef,
      diagnostics: [{
        code: 'HOST_NOTE',
        severity: 'info',
        elementRef: changingElementRef,
      }],
    }));
    expect(asRow(asRow(singleReadResult.value).workflowRef).id).toBe('workflow-a');
    expect(asRow(asRows(asRow(singleReadResult.value).diagnostics)[0].elementRef).path)
      .toBe('$.nodes[0]');
    expect(workflowRefReads).toBe(1);
    expect(elementPathReads).toBe(1);

    const hiddenWorkflowRef: MutableRow = {
      namespace: 'host.example',
      projectScope: 'project-a',
      id: 'workflow-hidden',
    };
    Object.defineProperty(hiddenWorkflowRef, 'hidden', {
      enumerable: false,
      value: 'not-serialized',
    });
    const hiddenResult = normalizeSuccessfully(completeInput({ workflowRef: hiddenWorkflowRef }));
    const copiedHiddenRef = asRow(asRow(hiddenResult.value).workflowRef);
    expect(copiedHiddenRef.hidden).toBe('not-serialized');
    expect(Object.getOwnPropertyDescriptor(copiedHiddenRef, 'hidden')?.enumerable).toBe(false);

    let invalidSiblingReads = 0;
    const invalidWorkflowRef: MutableRow = { invalid: undefined };
    Object.defineProperty(invalidWorkflowRef, 'shouldNotBeRead', {
      enumerable: true,
      get: () => { invalidSiblingReads += 1; return 'late'; },
    });
    const invalidResult = normalizeWorkflowInput(completeInput({ workflowRef: invalidWorkflowRef }));
    expect(invalidResult.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
    }));
    expect(invalidSiblingReads).toBe(0);

    let sparseValueReads = 0;
    const sparseIdentityValues: unknown[] = [];
    sparseIdentityValues.length = 2;
    Object.defineProperty(sparseIdentityValues, 1, {
      enumerable: true,
      get: () => { sparseValueReads += 1; return 'late'; },
    });
    const sparseResult = normalizeWorkflowInput(completeInput({
      workflowRef: {
        namespace: 'host.example',
        projectScope: 'project-a',
        id: 'workflow-sparse',
        values: sparseIdentityValues,
      },
    }));
    expect(sparseResult.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
    }));
    expect(sparseValueReads).toBe(0);
  });

  it('freezes failure diagnostics and exposes safe structural references without leaking payloads (AC3, AC4)', () => {
    const secretPayload = { marker: 'customer-secret-payload' };
    const source = completeInput({
      nodes: [
        { id: 'duplicate', ports: [], data: secretPayload },
        { id: 'duplicate', ports: [], data: secretPayload },
      ],
      edges: [],
      groups: [],
      diagnostics: [{
        code: 'HOST_NOTE',
        severity: 'warning',
        details: secretPayload,
      }],
    });
    const result = normalizeWorkflowInput(source);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected normalization failure');

    expectFrozen([
      result,
      result.diagnostics,
      ...result.diagnostics,
      ...result.diagnostics.map(item => item.elementRef),
    ]);
    for (const item of result.diagnostics) {
      expect(Object.keys(item).sort()).toEqual([
        'code',
        'elementRef',
        'message',
        'phase',
        'recoverable',
        'safeMessage',
        'severity',
      ]);
      expect(Object.keys(item.elementRef).sort()).toEqual(
        item.elementRef.id === undefined ? ['kind', 'path'] : ['id', 'kind', 'path'],
      );
      expect(Object.values(item).filter(value => typeof value === 'object')).toEqual([item.elementRef]);
    }
    expect(JSON.stringify(result.diagnostics)).not.toContain(secretPayload.marker);
    expectWriteRejected(() => { asRow(result).ok = true; });
    expectWriteRejected(() => { (result.diagnostics as unknown as MutableRow[]).push({ code: 'INJECTED' }); });
    expectWriteRejected(() => { asRow(result.diagnostics[0]).message = 'changed'; });
    expectWriteRejected(() => { asRow(result.diagnostics[0].elementRef).path = '$.changed'; });
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(secretPayload)).toBe(false);

    const earlyResult = normalizeWorkflowInput(null);
    expect(earlyResult.ok).toBe(false);
    if (earlyResult.ok) throw new Error('Expected early normalization failure');
    expectFrozen([
      earlyResult,
      earlyResult.diagnostics,
      earlyResult.diagnostics[0],
      earlyResult.diagnostics[0].elementRef,
    ]);
    expectWriteRejected(() => { asRow(earlyResult).ok = true; });
    expectWriteRejected(() => { asRow(earlyResult.diagnostics[0]).message = 'changed'; });
  });

});
