import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import {
  observeWorkflowNodesData,
  observeWorkflowEdgesData,
} from '../graph-data-observer.js';
const graph = () => ({
  nodes: [
    { id: 'a', type: 'task', data: { value: 1 }, position: { x: 0, y: 0 } },
    { id: 'b', type: 'task', data: { value: 2 }, position: { x: 1, y: 0 } },
  ],
  edges: [
    {
      id: 'e',
      source: 'a',
      target: 'b',
      type: 'link',
      data: { nested: { value: 3 } },
    },
    {
      id: 'blank',
      source: 'a',
      target: 'b',
      type: 'link',
      data: undefined as undefined | { nested: { value: number } },
    },
  ],
});

it('follows dynamic ids, order, duplicates, missing records and removal', () => {
  const state = createGraphState(graph());
  const ids = ['b', 'missing', 'a', 'b'];
  const observer = observeWorkflowNodesData(state, ids);
  const changed = vi.fn();
  observer.subscribe(changed);
  ids[0] = 'a';
  expect(
    (observer.get() as readonly { id: string }[]).map((value) => value.id),
  ).toEqual(['b', 'a', 'b']);
  observer.setIds('missing');
  expect(observer.get()).toBeNull();
  state.addNode({
    id: 'missing',
    type: 'task',
    data: { value: 4 },
    position: { x: 0, y: 0 },
  });
  expect(observer.get()).toEqual({
    id: 'missing',
    type: 'task',
    data: { value: 4 },
  });
  state.removeNode('missing');
  expect(observer.get()).toBeNull();
  expect(changed).toHaveBeenCalledTimes(3);
  observer.destroy();
  state.destroy();
});

it('notifies on data/type changes, not position or unrelated changes; detaches listener results', () => {
  const state = createGraphState(graph());
  const observer = observeWorkflowNodesData(state, 'a');
  const received: unknown[] = [];
  observer.subscribe((value) => {
    (value as { data: { value: number } }).data.value = 999;
  });
  observer.subscribe((value) => received.push(value));
  state.updateNode('a', { position: { x: 50, y: 0 } });
  state.updateNode('b', { data: { value: 7 } });
  expect(received).toEqual([]);
  state.updateNode('a', { data: { value: 5 } });
  expect(received).toEqual([{ id: 'a', type: 'task', data: { value: 5 } }]);
  (observer.get() as { data: { value: number } }).data.value = 777;
  expect(state.getNode('a')?.data.value).toBe(5);
  expect((observer.get() as { data: { value: number } }).data.value).toBe(5);
  state.updateNode('a', { type: 'other' });
  expect(received).toHaveLength(2);
  observer.destroy();
  state.destroy();
});

it('uses null for absent edge data, respects controlled proposals and handles acceptance', () => {
  const state = createGraphState(graph(), { controlled: { edges: true } });
  const observer = observeWorkflowEdgesData(state, ['blank', 'e']);
  const changed = vi.fn();
  observer.subscribe(changed);
  expect(observer.get()).toEqual([
    { id: 'blank', type: 'link', data: null },
    { id: 'e', type: 'link', data: { nested: { value: 3 } } },
  ]);
  state.updateEdge('e', { data: { nested: { value: 8 } } });
  expect(changed).not.toHaveBeenCalled();
  const snapshot = state.getSnapshot();
  state.sync({
    ...snapshot,
    edges: snapshot.edges.map((edge) =>
      edge.id === 'e' ? { ...edge, data: { nested: { value: 8 } } } : edge,
    ),
  });
  expect(changed).toHaveBeenCalledTimes(1);
  expect(
    (observer.get() as readonly { data: { nested: { value: number } } }[])[1]
      .data.nested.value,
  ).toBe(8);
  observer.destroy();
  state.destroy();
});

it('handles nested setIds/destroy and stops stale notifications', () => {
  const state = createGraphState(graph());
  const observer = observeWorkflowNodesData(state, 'a');
  const second = vi.fn();
  observer.subscribe((value) => {
    if ((value as { data: { value: number } })?.data.value === 5)
      observer.setIds('b');
  });
  observer.subscribe(second);
  state.updateNode('a', { data: { value: 5 } });
  expect(observer.get()).toEqual({ id: 'b', type: 'task', data: { value: 2 } });
  expect(second).toHaveBeenCalledTimes(1);
  expect(second.mock.calls[0][0]).toMatchObject({ id: 'b' });
  observer.destroy();
  state.updateNode('b', { data: { value: 9 } });
  expect(second).toHaveBeenCalledTimes(1);
  state.destroy();
});

it('shares one graph subscription across nodes and edges and disposes it after the last observer', () => {
  const state = createGraphState(graph());
  const subscribe = vi.spyOn(state, 'subscribe');
  const a = observeWorkflowNodesData(state, 'a');
  const b = observeWorkflowNodesData(state, ['b', 'b']);
  const edge = observeWorkflowEdgesData(state, 'e');
  expect(subscribe).toHaveBeenCalledTimes(1);
  const aChanged = vi.fn();
  const bChanged = vi.fn();
  const edgeChanged = vi.fn();
  a.subscribe(aChanged);
  b.subscribe(bChanged);
  edge.subscribe(edgeChanged);
  state.updateNode('a', { data: { value: 10 } });
  expect(aChanged).toHaveBeenCalledTimes(1);
  expect(bChanged).not.toHaveBeenCalled();
  expect(edgeChanged).not.toHaveBeenCalled();
  a.destroy();
  b.destroy();
  edge.destroy();
  const fresh = observeWorkflowNodesData(state, 'a');
  expect(subscribe).toHaveBeenCalledTimes(2);
  fresh.destroy();
  state.destroy();
});

it('keeps dynamic ids and nested commits coherent during shared notifications', () => {
  const state = createGraphState(graph());
  const first = observeWorkflowNodesData(state, 'a');
  const second = observeWorkflowNodesData(state, 'a');
  const seen: unknown[] = [];
  first.subscribe((value) => {
    if ((value as { data: { value: number } }).data.value === 5) {
      second.setIds(['b', 'b', 'missing']);
      state.updateNode('b', { data: { value: 12 } });
    }
  });
  second.subscribe((value) => seen.push(value));
  state.updateNode('a', { data: { value: 5 } });
  expect(second.get()).toEqual([
    { id: 'b', type: 'task', data: { value: 12 } },
    { id: 'b', type: 'task', data: { value: 12 } },
  ]);
  expect(seen).toEqual([
    [
      { id: 'b', type: 'task', data: { value: 2 } },
      { id: 'b', type: 'task', data: { value: 2 } },
    ],
    [
      { id: 'b', type: 'task', data: { value: 12 } },
      { id: 'b', type: 'task', data: { value: 12 } },
    ],
  ]);
  first.destroy();
  second.destroy();
  state.destroy();
});

it('notifies other observers when a listener throws and supports empty id sets', () => {
  const state = createGraphState(graph());
  const first = observeWorkflowNodesData(state, 'a');
  const second = observeWorkflowNodesData(state, []);
  const seen = vi.fn();
  second.subscribe(seen);
  first.subscribe(() => {
    second.setIds('a');
    throw new Error('listener failed');
  });
  expect(() => state.updateNode('a', { data: { value: 6 } })).toThrow(
    'listener failed',
  );
  expect(second.get()).toMatchObject({ id: 'a', data: { value: 6 } });
  expect(seen).toHaveBeenCalledTimes(1);
  first.destroy();
  second.destroy();
  state.destroy();
});

it('requires explicitly enabled source identity tracking', () => {
  const state = createGraphState(graph());
  expect(() => observeWorkflowNodesData(state, 'a', { equality: 'source' })).toThrow(/dataIdentity/);
  expect(state.getDataIdentity).toBeUndefined();
  state.destroy();
});

it('observes equal-valued node data replacements by identity without metadata false positives', () => {
  const shared = { value: 1 };
  const state = createGraphState({ nodes: [{ id: 'a', data: shared, position: { x: 0, y: 0 } }], edges: [] }, { dataIdentity: 'source' });
  const source = observeWorkflowNodesData(state, 'a', { equality: 'source' });
  const structural = observeWorkflowNodesData(state, 'a');
  const sourceEvents = vi.fn(); const structuralEvents = vi.fn();
  source.subscribe(sourceEvents); structural.subscribe(structuralEvents);
  const initial = state.getDataIdentity!('nodes', 'a')!;
  state.updateNode('a', { position: { x: 2, y: 3 } });
  expect(state.getDataIdentity!('nodes', 'a')!.data).toBe(initial.data);
  expect(sourceEvents).not.toHaveBeenCalled();
  state.updateNode('a', { data: { value: 1 } });
  expect(state.getDataIdentity!('nodes', 'a')!.data).not.toBe(initial.data);
  expect(sourceEvents).toHaveBeenCalledTimes(1); expect(structuralEvents).not.toHaveBeenCalled();
  state.updateNode('a', { position: { x: 3, y: 3 } });
  expect(sourceEvents).toHaveBeenCalledTimes(1);
  source.destroy(); structural.destroy(); state.destroy();
});

it('source identity follows committed controlled sync, not rejected or deferred proposals', () => {
  const state = createGraphState(graph(), { dataIdentity: 'source', controlled: { nodes: true } });
  const observer = observeWorkflowNodesData(state, 'a', { equality: 'source' }); const changed = vi.fn(); observer.subscribe(changed);
  const token = state.getDataIdentity!('nodes', 'a')!.data;
  state.updateNode('a', { data: { value: 1 } });
  expect(changed).not.toHaveBeenCalled(); expect(state.getDataIdentity!('nodes', 'a')!.data).toBe(token);
  const accepted = state.getSnapshot(); accepted.nodes[0]!.data = { value: 1 }; state.sync(accepted);
  expect(changed).toHaveBeenCalledTimes(1); expect(state.getDataIdentity!('nodes', 'a')!.data).not.toBe(token);
  observer.destroy(); state.destroy();
});

it('preserves shared cyclic identities and failed transactions do not publish identity changes', () => {
  const data: { value: number; self?: unknown } = { value: 1 }; data.self = data;
  const state = createGraphState({ nodes: [{ id: 'a', data }, { id: 'b', data }], edges: [] }, { dataIdentity: 'source' });
  const changes = vi.fn(); state.subscribeDataIdentities!(changes);
  const first = state.getDataIdentity!('nodes', 'a')!; const second = state.getDataIdentity!('nodes', 'b')!;
  expect(first.data).toBe(second.data);
  expect(() => state.sync({ nodes: [{ id: 'a', data }, { id: 'a', data }], edges: [] })).toThrow(/duplicate/i);
  expect(changes).not.toHaveBeenCalled(); expect(state.getDataIdentity!('nodes', 'a')!.data).toBe(first.data);
  state.batch(draft => { const replacement: { value: number; self?: unknown } = { value: 1 }; replacement.self = replacement; draft.nodes[0]!.data = replacement; });
  expect(state.getDataIdentity!('nodes', 'a')!.data).not.toBe(first.data);
  expect(state.getDataIdentity!('nodes', 'b')!.data).toBe(second.data);
  expect(changes).toHaveBeenCalledTimes(1);
  state.destroy();
});

it('reports edge record replacement without conflating it with equal node data', () => {
  const state = createGraphState(graph(), { dataIdentity: 'source' });
  const observer = observeWorkflowEdgesData(state, 'e', { equality: 'source' }); const changed = vi.fn(); observer.subscribe(changed);
  state.updateEdge('e', { selected: true } as never);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(observer.get()).toMatchObject({ id: 'e', data: { nested: { value: 3 } } });
  observer.destroy(); state.destroy();
});

it('tracks reentrant committed updates once and keeps detached listener values', () => {
  const state = createGraphState(graph(), { dataIdentity: 'source' });
  const observer = observeWorkflowNodesData(state, 'a', { equality: 'source' }); const values: number[] = [];
  observer.subscribe(value => {
    const data = (value as { data: { value: number } }).data;
    values.push(data.value);
    if (data.value === 2) state.updateNode('a', { data: { value: 3 } });
    data.value = 99;
  });
  state.updateNode('a', { data: { value: 2 } });
  expect(values).toEqual([2, 3]); expect(state.getNode('a')!.data.value).toBe(3);
  observer.destroy(); state.destroy();
});

it('emits one source-identity notification when type and equal-valued data change together', () => {
  const state = createGraphState({nodes:[{id:'a',type:'old',data:{value:1}}],edges:[]}, {dataIdentity:'source'});
  const observer = observeWorkflowNodesData(state, 'a', {equality:'source'}); const changed = vi.fn(); observer.subscribe(changed);
  try {
    state.updateNode('a', {type:'new',data:{value:1}});
    expect(changed).toHaveBeenCalledOnce(); expect(changed.mock.calls[0]![0]).toMatchObject({type:'new',data:{value:1}});
    state.updateNode('a', {data:{value:1}}); expect(changed).toHaveBeenCalledTimes(2);
  } finally { observer.destroy(); state.destroy(); }
});

it('preserves equal-valued local data identity through a reentrant mixed-control host sync', () => {
  type Snapshot = ReturnType<typeof graph>;
  let state!: ReturnType<typeof createGraphState<Snapshot['nodes'][number], Snapshot['edges'][number]>>;
  let reenter = false;
  state = createGraphState(graph(), { dataIdentity: 'source', controlled: { edges: true }, onChange: () => {
    if (reenter) { reenter = false; const latest = state.getSnapshot(); state.sync({ ...latest, edges: latest.edges.map(edge => edge.id === 'e' ? { ...edge, type: 'host' } : edge) }); }
  } });
  const observer = observeWorkflowNodesData(state, 'a', { equality: 'source' }); const changed = vi.fn(); observer.subscribe(changed);
  const before = state.getDataIdentity!('nodes', 'a')!.data;
  reenter = true; state.updateNode('a', { data: { value: 1 } });
  expect(state.getEdge('e')?.type).toBe('host'); expect(state.getDataIdentity!('nodes', 'a')!.data).not.toBe(before);
  expect(changed).toHaveBeenCalledTimes(1); observer.destroy(); state.destroy();
});

it('does not publish stale identity after validation reenters the graph', () => {
  type Snapshot = ReturnType<typeof graph>;
  let state!: ReturnType<typeof createGraphState<Snapshot['nodes'][number], Snapshot['edges'][number]>>;
  let armed = false;
  state = createGraphState(graph(), { dataIdentity: 'source', validate: () => {
    if (armed) { armed = false; const latest = state.getSnapshot(); latest.nodes[1]!.data = { value: 8 }; state.sync(latest); }
  } });
  const before = state.getDataIdentity!('nodes', 'a')!.data;
  armed = true; expect(() => state.updateNode('a', { data: { value: 1 } })).toThrow(/changed during validation/i);
  expect(state.getNode('b')?.data.value).toBe(8); expect(state.getDataIdentity!('nodes', 'a')!.data).toBe(before);
  state.destroy();
});

it('matches Object.is for primitive data identities including NaN and signed zero', () => {
  const state = createGraphState<{ id: string; data: number }, { id: string; source: string; target: string }>({ nodes: [{ id: 'n', data: NaN }], edges: [] }, { dataIdentity: 'source' });
  const observer = observeWorkflowNodesData(state, 'n', { equality: 'source' }); const changed = vi.fn(); observer.subscribe(changed);
  state.updateNode('n', { data: NaN }); expect(changed).not.toHaveBeenCalled();
  state.updateNode('n', { data: 0 }); expect(changed).toHaveBeenCalledTimes(1);
  state.updateNode('n', { data: -0 }); expect(changed).toHaveBeenCalledTimes(2);
  state.updateNode('n', { data: -0 }); expect(changed).toHaveBeenCalledTimes(2);
  observer.destroy(); state.destroy();
});

it('tracks dynamic source IDs and detaches before/after values for equal replacements', () => {
  const state = createGraphState(graph(), { dataIdentity: 'source' });
  const observer = observeWorkflowNodesData(state, ['a', 'a'], { equality: 'source' }); const changes: unknown[] = [];
  observer.subscribe((value, previous) => { changes.push([value, previous]); });
  state.updateNode('a', { data: { value: 1 } });
  expect(changes).toHaveLength(1);
  expect((changes[0] as unknown[][])[0]).toHaveLength(2);
  observer.setIds('b'); state.updateNode('a', { data: { value: 1 } });
  expect(changes).toHaveLength(2);
  state.updateNode('b', { data: { value: 2 } }); expect(changes).toHaveLength(3);
  observer.destroy(); state.destroy();
});

it('does not overwrite a newer host sync caused by an input data getter', () => {
  const state = createGraphState(graph(), { dataIdentity: 'source' });
  const input = graph(); let armed = true;
  Object.defineProperty(input.nodes[0]!, 'data', { enumerable: true, get() {
    if (armed) { armed = false; const latest = state.getSnapshot(); latest.nodes[1]!.data = { value: 8 }; state.sync(latest); }
    return { value: 1 };
  } });
  const before = state.getDataIdentity!('nodes', 'a')!.data;
  expect(() => state.sync(input)).toThrow(/changed during snapshot/i);
  expect(state.getNode('b')?.data.value).toBe(8); expect(state.getDataIdentity!('nodes', 'a')!.data).toBe(before);
  state.destroy();
});
