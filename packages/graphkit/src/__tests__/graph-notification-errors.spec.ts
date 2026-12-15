import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';

it('reports every post-commit listener error in order while draining reentrant commits', () => {
  const state = createGraphState({ nodes: [{ id: 'a', label: 'initial' }], edges: [] }, { dataIdentity: 'source' });
  const one = new Error('change'); const identity = new Error('identity'); const selector = new Error('selector'); const calls: string[] = [];
  state.subscribeChanges(event => { calls.push(`change:${event.after.nodes[0]!.label}`); if (event.after.nodes[0]!.label === 'first') { state.updateNode('a', { label: 'second' }); throw one; } });
  state.subscribeChanges(event => { calls.push(`other:${event.after.nodes[0]!.label}`); if (event.after.nodes[0]!.label === 'first') throw undefined; });
  let identityCalls = 0; state.subscribeDataIdentities!(() => { calls.push('identity'); if (++identityCalls === 1) throw identity; });
  state.subscribe(view => view.nodes[0]!.label, value => { calls.push(`selector:${value}`); if (value === 'first') throw selector; });
  try { state.updateNode('a', { label: 'first' }); throw new Error('expected failure'); }
  catch (error) { expect(error).toBeInstanceOf(AggregateError); expect((error as AggregateError).errors).toEqual([one, undefined, identity, selector]); }
  expect(calls).toEqual(['change:first', 'other:first', 'identity', 'selector:first', 'change:second', 'other:second', 'identity', 'selector:second']);
  expect(state.getNode('a')?.label).toBe('second'); state.destroy();
});

it('throws a single undefined unchanged and suppresses listeners after destruction', () => {
  const state = createGraphState({ nodes: [{ id: 'a', label: 'old' }], edges: [] }); let later = false;
  state.subscribeChanges(() => { state.destroy(); throw undefined; });
  state.subscribeChanges(() => { later = true; });
  let caught = false; try { state.updateNode('a', { label: 'new' }); } catch (error) { caught = true; expect(error).toBeUndefined(); }
  expect(caught).toBe(true); expect(later).toBe(false);
});

it('retains transaction failure and the aggregate of notifications from a synchronous host sync', () => {
  const hostFailure = new Error('host'); const first = new Error('first'); const second = new Error('second');
  let state!: ReturnType<typeof createGraphState<{ id: string; label: string }, { id: string; source: string; target: string }>>;
  state = createGraphState<{ id: string; label: string }, { id: string; source: string; target: string }>({ nodes: [{ id: 'a', label: 'old' }], edges: [] }, { controlled: { nodes: true }, onChange(snapshot) { state.sync(snapshot); throw hostFailure; } });
  state.subscribeChanges(() => { throw first; }); state.subscribeChanges(() => { throw second; });
  try { state.updateNode('a', { label: 'new' }); throw new Error('expected failure'); }
  catch (error) { expect(error).toBeInstanceOf(AggregateError); const outer = error as AggregateError; expect(outer.errors[0]).toBe(hostFailure); expect(outer.errors[1]).toBeInstanceOf(AggregateError); expect(outer.errors[1].errors).toEqual([first, second]); }
  expect(state.getNode('a')?.label).toBe('new'); state.destroy();
});
