import { describe, expect, it } from 'vitest';
import { executeDeleteIntermediateNode } from '../intermediate-delete.js';
import { createGraphState } from '../graph-state.js';

type Node = { id: string; data?: unknown };
type Edge = { id: string; source: string; target: string };
const graph = () => ({ nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] });

describe('deletion notification re-entrancy', () => {
  it('rejects a deletion started from a listener with a clear error instead of overflowing the stack', async () => {
    const state = createGraphState<Node, Edge>(graph());
    const inner: Promise<unknown>[] = [];
    state.subscribeDeletion(event => { if (event.type === 'delete') inner.push(state.deleteElements({ nodes: ['c'] })); });
    try {
      const outer = await state.deleteElements({ nodes: ['a'] });
      expect(outer.status).toBe('committed');
      expect(inner).toHaveLength(1);
      await expect(inner[0]).rejects.toThrow('Deletion notification in progress.');
      expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['b', 'c']);
    } finally { state.destroy(); }
  });

  it('rejects the outer deletion with the re-entrancy error when the listener does not catch prepareDeletion', async () => {
    const state = createGraphState<Node, Edge>(graph());
    state.subscribeDeletion(() => { state.prepareDeletion!({ nodes: ['c'] }); });
    try {
      await expect(state.deleteElements({ nodes: ['a'] })).rejects.toThrow('Deletion notification in progress.');
      expect(state.getSnapshot()).toEqual(graph());
    } finally { state.destroy(); }
  });

  it('applies the same guard on the atomic path-deletion notification', async () => {
    const state = createGraphState<Node, Edge>(graph());
    const errors: unknown[] = [];
    state.subscribeDeletion(() => { try { state.prepareDeletion!({ nodes: ['a'] }); } catch (error) { errors.push(error); } });
    try {
      const result = await executeDeleteIntermediateNode(state, { nodeId: 'b', confirm: () => true, request: () => 'accept', createEdge: (incoming, outgoing) => ({ id: 'ac', source: incoming.source, target: outgoing.target }) });
      expect(result).toBe('committed');
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.every(error => (error as Error).message === 'Deletion notification in progress.')).toBe(true);
      expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'c']);
    } finally { state.destroy(); }
  });

  it('allows a new deletion after a notification ended with a listener error', async () => {
    const state = createGraphState<Node, Edge>(graph());
    let fail = true;
    state.subscribeDeletion(() => { if (fail) throw new Error('listener failed'); });
    try {
      await expect(state.deleteElements({ nodes: ['a'] })).rejects.toThrow('listener failed');
      fail = false;
      expect((await state.deleteElements({ nodes: ['a'] })).status).toBe('committed');
    } finally { state.destroy(); }
  });
});
