// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { createGraphState, type GraphState } from '../graph-state.js';
import { createWorkflowFrameworkStore } from '../framework-store.js';
import { createElement, useSyncExternalStore } from 'react';
import { renderToString } from 'react-dom/server';

const initial = () => ({ nodes: [{ id: 'a', value: 1 }], edges: [] as { id: string; source: string; target: string }[] });
it('provides stable revision snapshots, isolated graph data, and subscriptions for framework stores', () => {
  const state = createGraphState(initial()); const store = createWorkflowFrameworkStore(state); const listener = vi.fn();
  const server = store.getServerSnapshot(); const before = store.getSnapshot(); expect(store.getSnapshot()).toBe(before);
  const stop = store.subscribe(listener); state.updateNode('a', { value: 2 }); expect(listener).toHaveBeenCalledOnce();
  expect(store.getSnapshot()).not.toBe(before); expect(store.getServerSnapshot()).toBe(server);
  const data = store.getGraph(); data.nodes[0]!.value = 99; expect(store.getGraph().nodes[0]!.value).toBe(2);
  stop(); state.updateNode('a', { value: 3 }); expect(listener).toHaveBeenCalledOnce(); store.dispose(); state.destroy();
});
it('handles a commit between a read and subscription and cleans up reentrant disposal', () => {
  const state = createGraphState(initial()); const store = createWorkflowFrameworkStore(state); const before = store.getSnapshot();
  state.updateNode('a', { value: 2 }); const listener = vi.fn(() => store.dispose()); store.subscribe(listener);
  expect(store.getSnapshot()).not.toBe(before); state.updateNode('a', { value: 3 }); expect(listener).toHaveBeenCalledOnce();
  expect(() => store.getSnapshot()).toThrow(/disposed/i); state.updateNode('a', { value: 4 }); expect(listener).toHaveBeenCalledOnce(); state.destroy();
});
it('accepts an explicit server revision for hydration and reports unavailable revision support', () => {
  const state = createGraphState(initial()); const store = createWorkflowFrameworkStore(state, { serverRevision: 17 });
  expect(store.getServerSnapshot()).toBe(17); expect(store.getSnapshot()).toBe(state.getRevision!()); store.dispose();
  expect(() => createWorkflowFrameworkStore(state, { serverRevision: -1 })).toThrow(TypeError);
  const unsupported = { ...state, getRevision: undefined } as GraphState<(ReturnType<typeof initial>['nodes'])[number], (ReturnType<typeof initial>['edges'])[number]>;
  expect(() => createWorkflowFrameworkStore(unsupported)).toThrow(/revision/i); state.destroy();
});
it('renders a React server store without a DOM and reads a stable server revision', () => {
  const state = createGraphState(initial()); const store = createWorkflowFrameworkStore(state);
  function View() {
    useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
    return createElement('span', null, store.getGraph().nodes[0]!.value);
  }
  expect(renderToString(createElement(View))).toBe('<span>1</span>');
  expect(typeof globalThis.document).toBe('undefined'); store.dispose(); state.destroy();
});
it('rejects live graph reads after the underlying state is destroyed and permits cleanup', () => {
  const state = createGraphState(initial()); const store = createWorkflowFrameworkStore(state);
  const listener = vi.fn(); const stop = store.subscribe(listener); state.destroy();
  expect(() => store.getSnapshot()).toThrow(/destroyed/i); expect(() => store.getGraph()).toThrow(/destroyed/i);
  stop(); stop(); store.dispose(); store.dispose(); expect(listener).not.toHaveBeenCalled();
});
