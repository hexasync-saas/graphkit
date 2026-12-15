import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowFlowLifecycle } from '../flow-lifecycle.js';

const graph = () => ({ nodes: [{ id: 'a', position: { x: 10, y: 20 }, data: { value: 1 } }], edges: [{ id: 'loop', source: 'a', target: 'a' }] });

describe('flow snapshot and host-owned reset', () => {
  it('returns a detached graph and viewport, retaining non-JSON host data', () => {
    const callback = () => 'host'; const state = createGraphState({ ...graph(), nodes: [{ ...graph().nodes[0]!, callback }] });
    const viewport = { x: 20, y: 30, zoom: 2 }; const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => viewport });
    const value = lifecycle.toObject(); value.nodes[0]!.data.value = 99; value.viewport.x = -1;
    expect(value.nodes[0]!.callback).toBe(callback); expect(state.getNode('a')!.data.value).toBe(1); expect(viewport.x).toBe(20); state.destroy();
  });
  it('leaves controlled state alone for rejected and deferred plans, then verifies host acceptance', () => {
    const state = createGraphState(graph(), { controlled: { nodes: true, edges: true } }); let viewport = { x: 20, y: 30, zoom: 2 };
    const initialViewport = { x: 5, y: 6, zoom: .75 }; const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => viewport, defaultViewport: initialViewport });
    initialViewport.x = 100;
    for (const outcome of ['cancelled', 'proposed'] as const) {
      expect(lifecycle.reset(plan => { plan.before.nodes[0]!.data.value = 90; return outcome; })).toBe(outcome);
      expect(state.getNode('a')!.data.value).toBe(1); expect(viewport.x).toBe(20);
    }
    expect(lifecycle.reset(plan => { expect(plan.after).toEqual({ nodes: [], edges: [], viewport: { x: 5, y: 6, zoom: .75 } }); state.sync(plan.after); viewport = plan.after.viewport; return 'committed'; })).toBe('committed');
    expect(lifecycle.toObject()).toEqual({ nodes: [], edges: [], viewport: { x: 5, y: 6, zoom: .75 } }); state.destroy();
  });
  it('rejects false completion, partial resets, and reentrant requests without hiding host mutations', () => {
    const state = createGraphState(graph()); let viewport = { x: 1, y: 2, zoom: 1 };
    const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => viewport });
    expect(() => lifecycle.reset(() => 'committed')).toThrow(/without applying/i);
    expect(() => lifecycle.reset(() => lifecycle.reset(() => 'cancelled'))).toThrow(/already in progress/i);
    expect(() => lifecycle.reset(plan => { state.sync(plan.after); return 'proposed'; })).toThrow(/uncommitted/i);
    expect(state.getSnapshot().nodes).toEqual([]); expect(viewport.x).toBe(1);
    expect(lifecycle.reset(plan => { state.sync(plan.after); viewport = plan.after.viewport; return 'committed'; })).toBe('committed'); state.destroy();
  });
  it('validates viewport and does not pretend host callback failures succeeded', () => {
    const state = createGraphState(graph()); const failure = new Error('host failed');
    expect(() => createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }), defaultViewport: { x: 0, y: 0, zoom: 0 } })).toThrow(/viewport/i);
    const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }) });
    expect(() => lifecycle.reset(() => { throw failure; })).toThrow(failure); expect(state.getNode('a')).toBeDefined(); state.destroy();
  });
});

it('calculates the reset viewport at request time', () => {
  const state=createGraphState({nodes:[],edges:[]});let viewport={x:0,y:0,zoom:1};let next={x:20,y:30,zoom:0.5};
  const lifecycle=createWorkflowFlowLifecycle({state,getViewport:()=>viewport,defaultViewport:()=>next});next={x:40,y:50,zoom:0.75};
  expect(lifecycle.reset(plan=>{viewport=plan.after.viewport;return 'committed';})).toBe('committed');expect(viewport).toEqual(next);state.destroy();
});

it('plans detached host configuration and verifies it with graph and viewport', () => {
  const state = createGraphState(graph()); let viewport = { x: 7, y: 8, zoom: 2 };
  const callback = () => 3;
  let config = { flags: { draggable: false }, callback };
  const configuration = { get: () => config, defaults: () => ({ flags: { draggable: true }, callback }), clone: (value: typeof config) => ({ ...value, flags: { ...value.flags } }), equals: (a: typeof config, b: typeof config) => a.flags.draggable === b.flags.draggable && a.callback === b.callback };
  const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => viewport, configuration });
  for (const outcome of ['cancelled', 'proposed'] as const) {
    expect(lifecycle.reset(plan => { plan.configuration.before.flags.draggable = true; plan.configuration.after.flags.draggable = false; return outcome; })).toBe(outcome);
    expect(config.flags.draggable).toBe(false);
  }
  expect(() => lifecycle.reset(plan => { state.sync(plan.after); viewport = plan.after.viewport; return 'committed'; })).toThrow(/complete reset/);
  expect(() => lifecycle.reset(() => { config.flags.draggable = true; return 'proposed'; })).toThrow(/uncommitted/);
  config.flags.draggable = false;
  expect(lifecycle.reset(plan => { state.sync(plan.after); viewport = plan.after.viewport; config = plan.configuration.after; return 'committed'; })).toBe('committed');
  expect(config.flags.draggable).toBe(true); expect(config.callback).toBe(callback); state.destroy();
});

it('guards reentrant host snapshot/default hooks and detects changes while planning', () => {
  const state = createGraphState(graph()); let config = { value: 1 };
  const configuration = { get: () => config, defaults: () => { config.value = 2; return { value: 0 }; }, clone: (value: typeof config) => ({ ...value }), equals: (a: typeof config, b: typeof config) => a.value === b.value };
  const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }), configuration });
  expect(() => lifecycle.reset(() => 'cancelled')).toThrow(/changed before reset/);
  const reentrant = createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }), configuration: { ...configuration, defaults: () => { lifecycle2.reset(() => 'cancelled'); return { value: 0 }; } } });
  const lifecycle2 = reentrant;
  expect(() => reentrant.reset(() => 'cancelled')).toThrow(/already in progress/);
  state.destroy();
});

it('does not deliver a stale reset plan when configuration cloning changes graph state', () => {
  const state = createGraphState(graph()); let calls = 0; let requested = false; const configuration = {
    get: () => ({ enabled: true }), defaults: () => ({ enabled: false }),
    clone: (value: {enabled: boolean}) => { if (++calls === 3) state.updateNode('a', { data: { value: 9 } }); return { ...value }; },
    equals: (left: {enabled: boolean}, right: {enabled: boolean}) => left.enabled === right.enabled,
  };
  const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }), configuration });
  expect(() => lifecycle.reset(() => { requested = true; return 'cancelled'; })).toThrow(/changed before reset/i);
  expect(requested).toBe(false); expect(state.getNode('a')!.data.value).toBe(9); state.destroy();
});

it('does not deliver a stale plan when configuration verification synchronously changes graph', () => {
  const state = createGraphState(graph()); const configuration = {
    get: () => ({ enabled: true }), defaults: () => ({ enabled: false }), clone: (value: {enabled: boolean}) => ({ ...value }),
    equals: () => { state.updateNode('a', { data: { value: 3 } }); return true; },
  };
  const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }), configuration }); let requested = false;
  expect(() => lifecycle.reset(() => { requested = true; return 'cancelled'; })).toThrow(/changed before reset/i);
  expect(requested).toBe(false); expect(state.getNode('a')!.data.value).toBe(3); state.destroy();
});

it('detects graph changes caused by configuration verification after a host commit', () => {
  const state = createGraphState(graph()); let calls = 0; let config = { value: 1 };
  const configuration = { get: () => config, defaults: () => ({ value: 0 }), clone: (value: typeof config) => ({ ...value }), equals: (a: typeof config, b: typeof config) => { if (++calls === 2) state.sync(graph()); return a.value === b.value; } };
  const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => ({ x: 0, y: 0, zoom: 1 }), configuration });
  expect(() => lifecycle.reset(plan => { state.sync(plan.after); config = plan.configuration.after; return 'committed'; })).toThrow(/complete reset/i);
  expect(state.getNode('a')).toBeDefined(); state.destroy();
});


it('does not report a committed reset when reading its viewport changes the graph', () => {
  const state = createGraphState(graph()); let viewport = { x: 3, y: 4, zoom: 1 }; let calls = 0;
  const lifecycle = createWorkflowFlowLifecycle({ state, getViewport: () => {
    if (++calls === 3) state.sync(graph());
    return viewport;
  } });
  expect(() => lifecycle.reset(plan => { state.sync(plan.after); viewport = plan.after.viewport; return 'committed'; })).toThrow(/changed during snapshot/i);
  expect(state.getNode('a')).toBeDefined();
  state.destroy();
});

it('detects a graph mutation while reading the viewport without an optional revision token', () => {
  const state = createGraphState(graph()); let viewport = { x: 3, y: 4, zoom: 1 }; let calls = 0;
  const hostState = { ...state, getRevision: undefined };
  const lifecycle = createWorkflowFlowLifecycle({ state: hostState, getViewport: () => {
    if (++calls === 3) state.sync(graph());
    return viewport;
  } });
  expect(() => lifecycle.reset(plan => { state.sync(plan.after); viewport = plan.after.viewport; return 'committed'; })).toThrow(/changed during snapshot/i);
  expect(state.getNode('a')).toBeDefined();
  state.destroy();
});


it('does not report committed when viewport reading changes host configuration', () => {
  const state = createGraphState(graph()); let viewport = { x: 3, y: 4, zoom: 1 }; let calls = 0; let config = { active: true };
  const configuration = { get: () => config, defaults: () => ({ active: false }), clone: (value: typeof config) => ({ ...value }), equals: (a: typeof config, b: typeof config) => a.active === b.active };
  const lifecycle = createWorkflowFlowLifecycle({ state, configuration, getViewport: () => {
    if (++calls === 3) config = { active: true };
    return viewport;
  } });
  expect(() => lifecycle.reset(plan => { state.sync(plan.after); viewport = plan.after.viewport; config = plan.configuration.after; return 'committed'; })).toThrow(/complete reset/i);
  expect(config.active).toBe(true); state.destroy();
});
