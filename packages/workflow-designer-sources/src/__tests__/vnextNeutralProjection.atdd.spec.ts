import { describe, expect, it } from 'vitest';
import { normalizeWorkflowInput } from '@beehexa/workflow-designer-model';
import { projectVnextWorkflowInput, type HexasyncCompilerBindings, type VnextWorkflowGraph } from '../hexasync.js';
import { identityBindings } from './sourceBindings.fixture.js';

const registrations = [
  { providerId: 'task', stepKind: 'task', registrationKey: 'task', paletteVisible: true },
  { providerId: 'sub', stepKind: 'subprocess', registrationKey: 'sub', paletteVisible: true, isSubProcess: true },
];
const reference = { namespace: 'fixture', projectScope: 'consumer', id: 'workflow' };
const graph: VnextWorkflowGraph = {
  nodes: [
    { id: 'compiler-a', sourceIdentity: 'A', kind: 'task', ports: [{ direction: 'input', kind: 'input' }, { direction: 'output', kind: 'output' }] },
    { id: 'compiler-b', sourceIdentity: 'B', kind: 'task', ports: [{ direction: 'input', kind: 'input' }, { direction: 'output', kind: 'output' }] },
  ],
  edges: [{ id: 'route|edge|0', kind: 'static', source: { nodeId: 'compiler-a' }, target: { nodeId: 'compiler-b' } }],
  routes: [{ id: 'route', sourceNodeId: 'compiler-a', sourcePortId: 'out', kind: 'static', sourceFamily: 'static', provenance: [{ path: '$.steps[0].next' }] }],
  diagnostics: [{ code: 'SOURCE_WARNING', severity: 'warning', message: 'Source warning', source: { path: '$.steps[0].next' }, elementId: 'compiler-a' }],
};

describe('consumer supplied source compiler projection', () => {
  it('rebases compiler IDs and routes while retaining exact authored sources and diagnostics', () => {
    const first = { key: 'A', provider: 'task', next: 'B' };
    const second = { key: 'B', provider: 'task' };
    const workflow = { steps: [first, second] };
    const bindings: HexasyncCompilerBindings = { ...identityBindings, compileVnextWorkflowGraph: () => graph };
    const projected = projectVnextWorkflowInput({
      bindings, workflowRef: reference, revision: 7, workflow,
      registrySnapshot: { revision: 'r1', entries: registrations, capabilities: { semanticSave: true }, diagnostics: [] },
    });
    expect(projected.nodes.map(node => node.id)).toEqual(['vnext-node|1:A', 'vnext-node|1:B']);
    expect(projected.nodes[0]!.data!.source).toBe(first);
    expect(projected.nodes[1]!.data!.source).toBe(second);
    expect(projected.edges[0]!.source).toEqual({ nodeId: projected.nodes[0]!.id, portId: `${projected.nodes[0]!.id}|port|output` });
    expect(projected.edges[0]!.target.nodeId).toBe(projected.nodes[1]!.id);
    expect(projected.diagnostics).toEqual([{
      code: 'SOURCE_WARNING', severity: 'warning', message: 'Source warning',
      elementRef: { kind: 'node', path: '$.steps[0].next', id: projected.nodes[0]!.id },
    }]);
    expect(normalizeWorkflowInput(projected).ok).toBe(true);
  });

  it('projects nested scopes with distinct identities and rebases diagnostic source paths', () => {
    const child = { key: 'A', provider: 'task' };
    const owner = { key: 'A', provider: 'sub', steps: [child] };
    const bindings: HexasyncCompilerBindings = {
      ...identityBindings,
      compileVnextWorkflowGraph: input => ({
        nodes: [{ id: 'same-compiler-id', sourceIdentity: 'A', kind: input.workflow.name === 'subprocess' ? 'task' : 'subprocess', ports: [] }],
        edges: [], routes: [], diagnostics: [{ code: 'NESTED_WARNING', severity: 'warning', message: 'Warning', source: { path: '$.steps[0].provider' }, elementId: 'same-compiler-id' }],
      }),
    };
    const projected = projectVnextWorkflowInput({
      bindings, workflowRef: reference, revision: 1, workflow: { steps: [owner] },
      registrySnapshot: { revision: 'r1', entries: registrations, capabilities: { semanticSave: true }, diagnostics: [] },
    });
    expect(projected.nodes.map(node => node.id)).toEqual(['vnext-node|1:A', 'vnext-node|1:A|1:A']);
    expect(projected.nodes[1]!.parentId).toBe('vnext-group|1:A');
    expect(projected.groups![0]!.memberIds).toEqual(['vnext-node|1:A|1:A']);
    expect(projected.nodes[1]!.data!.source).toBe(child);
    expect(projected.diagnostics![1]!.elementRef).toEqual({ kind: 'node', id: 'vnext-node|1:A|1:A', path: '$.steps[0].steps[0].provider' });
  });

  it('does not recurse through a cyclic authored subprocess collection', () => {
    const steps: Record<string, unknown>[] = [];
    steps.push({ key: 'A', provider: 'sub', steps });
    const bindings: HexasyncCompilerBindings = {
      ...identityBindings,
      compileVnextWorkflowGraph: () => ({ nodes: [{ id: 'a', sourceIdentity: 'A', kind: 'subprocess', ports: [] }], edges: [], routes: [], diagnostics: [] }),
    };
    const projected = projectVnextWorkflowInput({
      bindings, workflowRef: reference, revision: 1, workflow: { steps },
      registrySnapshot: { revision: 'r1', entries: registrations, capabilities: { semanticSave: true }, diagnostics: [] },
    });
    expect(projected.nodes.map(node => node.id)).toEqual(['vnext-node|1:A']);
    expect(projected.groups!.map(group => group.memberIds)).toEqual([[]]);
  });
});
