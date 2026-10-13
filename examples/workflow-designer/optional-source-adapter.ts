import { projectVnextWorkflowInput, type HexasyncCompilerBindings, type VnextWorkflowGraph } from '@beehexa/workflow-designer-sources/hexasync';
import { normalizeWorkflowInput } from '@beehexa/workflow-designer-model';

// A consumer-owned canonical compiler result, independent of any external backend checkout.
const source = { steps: [{ key: 'START', provider: 'task', next: 'DONE' }, { key: 'DONE', provider: 'task' }] };
const canonical: VnextWorkflowGraph = {
  nodes: source.steps.map(step => ({
    id: `fixture:${step.key}`, sourceIdentity: step.key, kind: 'task',
    ports: [{ direction: 'input', kind: 'input' }, { direction: 'output', kind: 'output' }],
  })),
  edges: [{ id: 'fixture-route|edge|0', kind: 'static', source: { nodeId: 'fixture:START' }, target: { nodeId: 'fixture:DONE' } }],
  routes: [{ id: 'fixture-route', sourceNodeId: 'fixture:START', sourcePortId: 'fixture:START:out', kind: 'static', sourceFamily: 'static', provenance: [{ path: '$.steps[0].next' }] }],
  diagnostics: [],
};
const bindings: HexasyncCompilerBindings = {
  identitySegment: value => ({ value }),
  compileVnextWorkflowGraph: input => {
    if (input.workflow !== source) throw new Error('This example compiler only owns its explicit source fixture.');
    return canonical;
  },
};
const projected = projectVnextWorkflowInput({
  bindings, workflowRef: { namespace: 'example', projectScope: 'graphkit', id: 'optional-source' }, revision: 1,
  workflow: source,
  registrySnapshot: {
    revision: 'r1', capabilities: { semanticSave: true }, diagnostics: [],
    entries: [{ providerId: 'task', stepKind: 'task', registrationKey: 'fixture-task', paletteVisible: true }],
  },
});
const normalized = normalizeWorkflowInput(projected);
if (!normalized.ok) throw new Error(JSON.stringify(normalized.diagnostics));
if (projected.edges[0]?.source.nodeId !== projected.nodes[0]?.id || projected.edges[0]?.target.nodeId !== projected.nodes[1]?.id) {
  throw new Error('Projection lost the authored source-to-target route.');
}
console.log(JSON.stringify({ nodes: projected.nodes.map(node => node.id), edges: projected.edges.map(edge => ({ source: edge.source.nodeId, target: edge.target.nodeId })) }));
