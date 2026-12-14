import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';

const graph = () => ({ nodes: [{ id: 'a' }, { id: 'b' }, { id: 'g' }], edges: [{ id: 'e', source: 'a', target: 'g' }] });
const replacement = { id: 'e', source: 'a', target: 'b' };

describe('prepared atomic reconnect and cleanup', () => {
  it('passes actual ghost deletion to the hook and replaces the edge atomically', async () => {
    const hook = vi.fn(selection => selection); const state = createGraphState(graph(), { onBeforeDelete: hook });
    const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [replacement]);
    expect(prepared?.selection).toMatchObject({ nodes: [{ id: 'g' }], edges: [] });
    const events: unknown[] = []; state.subscribeChanges(event => events.push(event));
    expect(prepared?.commitAcceptedPreservingIncidentEdges?.().status).toBe('committed');
    expect(state.getSnapshot()).toMatchObject({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [replacement] });
    expect(events).toHaveLength(1); expect(hook).toHaveBeenCalledOnce();
  });
  it('veto leaves the edge and ghost intact', async () => {
    const state = createGraphState(graph(), { onBeforeDelete: () => false });
    expect(await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [replacement])).toBeNull();
    expect(state.getSnapshot()).toEqual(graph());
  });
});

it('does not delete a protected live node when a hook returns a cloned deletable node', async () => {
  const initial = { nodes: [{ id: 'a' }, { id: 'protected', deletable: false }], edges: [] as { id: string; source: string; target: string }[] };
  const state = createGraphState(initial, { onBeforeDelete: () => ({ nodes: [{ id: 'protected', deletable: true }], edges: [] }) });
  const result = await state.deleteElements({ nodes: ['a'] });
  expect(result.status).toBe('cancelled'); expect(state.getNode('protected')).toBeDefined();
});

describe('composite controlled ownership', () => {
  it.each([[false, false, 'committed'], [true, false, 'partial'], [false, true, 'proposed'], [true, true, 'proposed']] as const)('nodes %s edges %s returns %s without dangling', async (nodes, edges, status) => {
    const state = createGraphState(graph(), { controlled: { nodes, edges } });
    const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [replacement]);
    expect(prepared?.commitPreservingIncidentEdges?.().status).toBe(status);
    const current = state.getSnapshot();
    if (current.edges[0]?.target === 'g') expect(current.nodes.some(node => node.id === 'g')).toBe(true);
  });
  it('refuses stale preparation even when the old snapshot is restored', async () => {
    const state = createGraphState(graph()); const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [replacement]);
    state.updateNode('a', { id: 'a' });
    state.addNodes([{ id: 'other' }]); state.removeNodes(['other']);
    expect(() => prepared?.commitAcceptedPreservingIncidentEdges?.()).toThrow(/changed/);
    expect(state.getSnapshot()).toEqual(graph());
  });
  it('preserves unrelated host edits instead of overwriting them during accepted commit', async () => {
    let state: ReturnType<typeof createGraphState<{ id: string }, typeof replacement>>;
    state = createGraphState(graph(), { controlled: { nodes: true, edges: true }, onChange: () => { state.sync({ ...state.getSnapshot(), nodes: [...state.getSnapshot().nodes, { id: 'other' }] }); } });
    const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [replacement]);
    expect(() => prepared?.commitAcceptedPreservingIncidentEdges?.()).toThrow(/changed/);
    expect(state.getSnapshot().nodes.some(node => node.id === 'other')).toBe(true);
    expect(state.getSnapshot().edges[0]?.target).toBe('g');
  });
});

describe('reconnect to a new temporary endpoint', () => {
  const added = { id: 'new' }; const moved = { id: 'e', source: 'a', target: 'new' };
  it.each([[false, false, 'committed'], [true, false, 'proposed'], [false, true, 'proposed'], [true, true, 'proposed']] as const)('nodes %s edges %s yields %s with no dangling local edge', async (nodes, edges, outcome) => {
    const state = createGraphState(graph(), { controlled: { nodes, edges } });
    const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [moved], [added]);
    expect(prepared?.commitPreservingIncidentEdges?.().status).toBe(outcome);
    const current = state.getSnapshot(); expect(current.nodes.some(node => node.id === current.edges[0]?.target)).toBe(true);
  });
  it('atomically adds, reconnects, and removes on explicit accept', async () => {
    const state = createGraphState(graph(), { controlled: { nodes: true, edges: true } }); const events = vi.fn(); state.subscribeChanges(events);
    const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [moved], [added]);
    expect(prepared?.commitAcceptedPreservingIncidentEdges?.().status).toBe('committed');
    expect(state.getSnapshot()).toEqual({ nodes: [{ id: 'a' }, { id: 'b' }, added], edges: [moved] }); expect(events).toHaveBeenCalledOnce();
  });
});

it('reports no-op reconnect as cancelled and does not create a pending change', async () => {
  const state = createGraphState(graph()); const prepared = await state.prepareReconnectionDeletion!({ nodes: [] }, [{ id: 'e', source: 'a', target: 'g' }]);
  expect(prepared?.commitAcceptedPreservingIncidentEdges?.().status).toBe('cancelled');
});
it('detects a dangling endpoint introduced by a reentrant controlled host without claiming rollback', async () => {
  let state: ReturnType<typeof createGraphState<{ id: string }, typeof replacement>>;
  state = createGraphState(graph(), { controlled: { nodes: true, edges: true }, onChange: () => state.sync({ ...graph(), edges: [{ id: 'e', source: 'a', target: 'new' }] }) });
  const prepared = await state.prepareReconnectionDeletion!({ nodes: ['g'] }, [{ id: 'e', source: 'a', target: 'new' }], [{ id: 'new' }]);
  expect(() => prepared?.commitPreservingIncidentEdges?.()).toThrow(/dangling/);
  expect(state.getSnapshot().edges[0]?.target).toBe('new');
});
