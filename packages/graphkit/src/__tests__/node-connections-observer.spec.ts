import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { observeWorkflowNodeConnections } from '../node-connections-observer.js';
const graph = () => ({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  edges: [
    {
      id: 'e1',
      source: 'a',
      target: 'b',
      sourceHandle: 'out',
      targetHandle: 'in',
      data: 1,
    },
    {
      id: 'e2',
      source: 'a',
      target: 'b',
      sourceHandle: 'out2',
      targetHandle: 'in',
      data: 2,
    },
    {
      id: 'loop',
      source: 'a',
      target: 'a',
      sourceHandle: 'out',
      targetHandle: 'in',
      data: 0,
    },
  ],
});
it('filters dynamic node, handle type/id, preserves parallel edges and self loop exactly once', () => {
  const state = createGraphState(graph());
  const onConnect = vi.fn();
  const onDisconnect = vi.fn();
  const filter = { nodeId: 'a' };
  const observer = observeWorkflowNodeConnections(state, filter, {
    onConnect,
    onDisconnect,
  });
  filter.nodeId = 'b';
  expect(observer.get().map((c) => c.edgeId)).toEqual(['e1', 'e2', 'loop']);
  expect(onConnect).not.toHaveBeenCalled();
  observer.setFilter({ nodeId: 'a', type: 'source', handleId: 'out' });
  expect(observer.get().map((c) => c.edgeId)).toEqual(['e1', 'loop']);
  expect(onDisconnect).toHaveBeenCalledWith([
    expect.objectContaining({ edgeId: 'e2' }),
  ]);
  observer.setFilter({ nodeId: 'b', type: 'target', handleId: 'in' });
  expect(observer.get().map((c) => c.edgeId)).toEqual(['e1', 'e2']);
  observer.setFilter({ nodeId: 'missing' });
  expect(observer.get()).toEqual([]);
  observer.destroy();
  state.destroy();
});
it('reports committed connections and reconnect removal/addition only, not edge data changes', () => {
  const state = createGraphState(graph(), { controlled: { edges: true } });
  const onConnect = vi.fn();
  const onDisconnect = vi.fn();
  const observer = observeWorkflowNodeConnections(
    state,
    { nodeId: 'a' },
    { onConnect, onDisconnect },
  );
  const listener = vi.fn();
  observer.subscribe(listener);
  state.updateEdge('e1', { target: 'c' });
  expect(onConnect).not.toHaveBeenCalled();
  let snapshot = state.getSnapshot();
  state.sync({
    ...snapshot,
    edges: snapshot.edges.map((edge) =>
      edge.id === 'e1' ? { ...edge, target: 'c' } : edge,
    ),
  });
  expect(onDisconnect).toHaveBeenCalledWith([
    expect.objectContaining({ edgeId: 'e1', target: 'b' }),
  ]);
  expect(onConnect).toHaveBeenCalledWith([
    expect.objectContaining({ edgeId: 'e1', target: 'c' }),
  ]);
  expect(listener).toHaveBeenCalledTimes(1);
  snapshot = state.getSnapshot();
  state.sync({
    ...snapshot,
    edges: snapshot.edges.map((edge) =>
      edge.id === 'e1' ? { ...edge, data: 99 } : edge,
    ),
  });
  expect(listener).toHaveBeenCalledTimes(1);
  observer.destroy();
  state.destroy();
});
it('isolates returned copies and handles reentrant filter changes or destroy', () => {
  const state = createGraphState(graph());
  const observer = observeWorkflowNodeConnections(state, { nodeId: 'a' });
  const last = vi.fn();
  (observer.get()[0] as { target: string }).target = 'changed';
  expect(observer.get()[0].target).toBe('b');
  observer.subscribe((value) => {
    if (value.some((edge) => edge.edgeId === 'new'))
      observer.setFilter({ nodeId: 'c' });
  });
  observer.subscribe(last);
  state.addEdge({
    id: 'new',
    source: 'a',
    target: 'c',
    sourceHandle: 'out',
    targetHandle: 'in',
    data: 3,
  });
  expect(observer.get().map((c) => c.edgeId)).toEqual(['new']);
  expect(last).toHaveBeenCalledTimes(1);
  expect(last.mock.calls[0][0]).toEqual([
    expect.objectContaining({ edgeId: 'new' }),
  ]);
  observer.destroy();
  state.removeEdge('new');
  expect(last).toHaveBeenCalledTimes(1);
  state.destroy();
});

it('avoids stale connect callbacks if a disconnect callback switches the filter', () => {
  const state = createGraphState(graph());
  const connect = vi.fn();
  let observer: ReturnType<typeof observeWorkflowNodeConnections>;
  observer = observeWorkflowNodeConnections(
    state,
    { nodeId: 'a' },
    {
      onConnect: connect,
      onDisconnect: () => observer.setFilter({ nodeId: 'c' }),
    },
  );
  state.updateEdge('e1', { target: 'c' });
  expect(observer.get().map((edge) => edge.edgeId)).toEqual(['e1']);
  expect(connect).not.toHaveBeenCalled();
  observer.destroy();
  state.destroy();
});

it('shares one graph subscription, isolates graphs and releases it after last observer', () => {
  const first = createGraphState(graph());
  const second = createGraphState(graph());
  const one = vi.spyOn(first, 'subscribe');
  const two = vi.spyOn(second, 'subscribe');
  const a = observeWorkflowNodeConnections(first, {
    nodeId: 'a',
    type: 'source',
    handleId: 'out',
  });
  const b = observeWorkflowNodeConnections(first, { nodeId: 'b' });
  const other = observeWorkflowNodeConnections(second, { nodeId: 'a' });
  expect(one).toHaveBeenCalledTimes(1);
  expect(two).toHaveBeenCalledTimes(1);
  const cb = vi.fn();
  b.subscribe(cb);
  first.updateEdge('e1', { target: 'c' });
  expect(cb).toHaveBeenCalledTimes(1);
  expect(other.get().find((e) => e.edgeId === 'e1')?.target).toBe('b');
  a.setFilter({ nodeId: 'a', handleId: 'ignored' });
  expect(a.get().map((e) => e.edgeId)).toEqual(['e1', 'e2', 'loop']);
  a.destroy();
  b.destroy();
  const fresh = observeWorkflowNodeConnections(first, { nodeId: 'a' });
  expect(one).toHaveBeenCalledTimes(2);
  fresh.destroy();
  other.destroy();
  first.destroy();
  second.destroy();
});

it('keeps the current filter result during a reentrant graph mutation and filter change', () => {
  const state = createGraphState(graph());
  const first = observeWorkflowNodeConnections(state, { nodeId: 'a' });
  const second = observeWorkflowNodeConnections(state, { nodeId: 'a' });
  const seen: string[][] = [];
  first.subscribe((value) => {
    if (value.some((edge) => edge.edgeId === 'new')) {
      state.addEdge({
        id: 'later',
        source: 'c',
        target: 'b',
        sourceHandle: 'x',
        targetHandle: 'in',
        data: 4,
      });
      second.setFilter({ nodeId: 'c' });
    }
  });
  second.subscribe((value) => seen.push(value.map((item) => item.edgeId)));
  state.addEdge({
    id: 'new',
    source: 'a',
    target: 'c',
    sourceHandle: 'out',
    targetHandle: 'in',
    data: 3,
  });
  expect(second.get().map((edge) => edge.edgeId)).toEqual(['new', 'later']);
  expect(seen).toEqual([['new', 'later']]);
  first.destroy();
  second.destroy();
  state.destroy();
});
