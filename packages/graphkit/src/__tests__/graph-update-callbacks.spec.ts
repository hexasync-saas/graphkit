import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';

type Node = { id: string; label: string; data: { a?: number; b?: number } };
type Edge = { id: string; source: string; target: string; label?: string; data: { a?: number; b?: number } };
const graph = (): { nodes: Node[]; edges: Edge[] } => ({ nodes: [{ id: 'n', label: 'Original', data: { a: 1, b: 2 } }], edges: [{ id: 'e', source: 'n', target: 'n', label: 'Original', data: { a: 3, b: 4 } }] });

describe('graph update callbacks and replacement', () => {
  it('passes detached records to updaters and merges node and edge data separately', () => {
    const state = createGraphState(graph()); const proposals: string[] = [];
    state.subscribeProposals(event => proposals.push(`${event.collection}:${event.changes[0]?.type}`));
    state.updateNode('n', node => { node.data.a = 999; return { label: 'Updated' }; });
    state.updateEdge('e', edge => { edge.data.a = 999; return { label: 'Updated' }; });
    expect(state.getNode('n')?.data.a).toBe(1); expect(state.getEdge('e')?.data.a).toBe(3);
    state.updateNodeData('n', node => ({ a: node.data.a! + 10 })); state.updateEdgeData('e', edge => ({ b: edge.data.b! + 10 }));
    expect(state.getNode('n')?.data).toEqual({ a: 11, b: 2 }); expect(state.getEdge('e')?.data).toEqual({ a: 3, b: 14 });
    state.updateNodeData('n', () => ({ a: 5 }), { replace: true }); state.updateEdgeData('e', () => ({ b: 6 }), { replace: true });
    expect(state.getNode('n')?.data).toEqual({ a: 5 }); expect(state.getEdge('e')?.data).toEqual({ b: 6 });
    expect(proposals).toEqual(['nodes:update', 'edges:update', 'nodes:update', 'edges:update', 'nodes:update', 'edges:update']); state.destroy();
  });
  it('replaces whole records explicitly, preserves identity, and does not retain omitted optional fields', () => {
    const state = createGraphState(graph()); const types: string[] = []; state.subscribeProposals(event => types.push(event.changes[0]!.type));
    state.updateNode('n', node => ({ id: node.id, label: 'Replacement', data: {} }), { replace: true });
    state.updateEdge('e', { id: 'e', source: 'n', target: 'n', data: {} }, { replace: true });
    expect(state.getNode('n')).toEqual({ id: 'n', label: 'Replacement', data: {} }); expect(state.getEdge('e')).toEqual({ id: 'e', source: 'n', target: 'n', data: {} });
    expect(types).toEqual(['replace', 'replace']);
    expect(() => state.updateNode('n', { id: 'other', label: 'Bad', data: {} }, { replace: true })).toThrow(/identity/i);
    expect(state.getNode('n')?.label).toBe('Replacement'); state.destroy();
  });
  it('does not apply an updater result after reentrant state change, or leak mutations after an exception', () => {
    const state = createGraphState(graph());
    expect(() => state.updateNode('n', node => { node.data.a = 99; throw new Error('failed'); })).toThrow('failed');
    expect(state.getNode('n')?.data.a).toBe(1);
    expect(() => state.updateNodeData('n', () => { state.updateNode('n', { label: 'Newer' }); return { a: 90 }; })).toThrow(/changed during update/i);
    expect(state.getNode('n')).toMatchObject({ label: 'Newer', data: { a: 1, b: 2 } }); state.destroy();
  });
  it('emits replacement and data proposals under controlled ownership without applying them prematurely', () => {
    const state = createGraphState(graph(), { controlled: { nodes: true, edges: true } }); const changes: string[] = [];
    state.subscribeProposals(event => changes.push(`${event.collection}:${event.changes[0]!.type}`));
    state.updateNode('n', node => ({ ...node, label: 'Pending' }), { replace: true });
    state.updateEdgeData('e', edge => ({ a: edge.data.a! + 1 }));
    expect(changes).toEqual(['nodes:replace', 'edges:update']); expect(state.getNode('n')?.label).toBe('Original'); expect(state.getEdge('e')?.data.a).toBe(3);
    state.destroy();
  });
});
