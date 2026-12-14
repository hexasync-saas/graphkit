import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowComputing } from '../computing.js';
import { createWorkflowExternalState } from '../external-state.js';

type Node = { id: string; value: number };
type Edge = { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null };
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('host-owned computation', () => {
  it('recomputes remote changes and publishes derived writes without feeding itself', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    const send = vi.fn(); const bridge = createWorkflowExternalState(state, { onLocalChange: send });
    const compute = vi.fn((node: Readonly<Node>) => new Map([[null, node.value]])); const errors = vi.fn();
    const engine = createWorkflowComputing({ state, compute, publish: (_result, snapshot, source) => { snapshot.nodes[0]!.value++; state.sync(snapshot, { source }); }, onError: errors });
    try {
      bridge.applyRemote({ nodes: [{ id: 'a', value: 10 }], edges: [] }); await tick();
      expect(compute).toHaveBeenCalledOnce(); expect(state.getNode('a')?.value).toBe(11);
      expect(send).toHaveBeenCalledOnce(); expect(send.mock.calls[0]![1]).toEqual({includesRemote:false});
      await tick(); expect(compute).toHaveBeenCalledOnce(); expect(errors).not.toHaveBeenCalled();
    } finally { engine.destroy(); bridge.dispose(); state.destroy(); }
  });
  it('passes distinct source and target handles and preserves parallel input edges', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 2 }, { id: 'b', value: 0 }], edges: [{ id: 'one', source: 'a', target: 'b', sourceHandle: 'x', targetHandle: 'left' }, { id: 'two', source: 'a', target: 'b', sourceHandle: 'y', targetHandle: 'right' }] });
    const compute = vi.fn((node: Readonly<Node>, inputs: readonly { edge: Readonly<Edge>; sourceHandle: string | null; targetHandle: string | null; value: number }[]) => node.id === 'a' ? new Map([['x', node.value], ['y', 3]]) : new Map([[null, inputs.reduce((sum, input) => sum + input.value, 0)]]));
    const publish = vi.fn(); const errors = vi.fn(); const engine = createWorkflowComputing({ state, compute, publish, onError: errors });
    expect(await engine.refresh()).toBe('published');
    expect(compute.mock.calls[1]![1].map(({ edge, sourceHandle, targetHandle, value }) => [edge.id, sourceHandle, targetHandle, value])).toEqual([['one', 'x', 'left', 2], ['two', 'y', 'right', 3]]);
    expect(publish.mock.calls[0]![0].get('b')?.get(null)).toBe(5); expect(errors).not.toHaveBeenCalled(); engine.destroy(); state.destroy();
  });
  it('aborts stale async computation and automatically recomputes external graph changes', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    let finish!: (value: ReadonlyMap<string | null, number>) => void; let oldSignal!: AbortSignal;
    const publish = vi.fn(); const engine = createWorkflowComputing({ state, compute: (node, _inputs, signal) => { if (node.value === 1) { oldSignal = signal; return new Promise<ReadonlyMap<string | null, number>>(resolve => { finish = resolve; }); } return new Map([[null, node.value]]); }, publish, onError: vi.fn() });
    const old = engine.refresh(); state.updateNode('a', { value: 2 }); expect(oldSignal.aborted).toBe(true); await tick();
    finish(new Map([[null, 1]])); expect(await old).toBe('cancelled'); expect(publish).toHaveBeenCalledOnce(); expect(publish.mock.calls[0]![0].get('a')?.get(null)).toBe(2);
    engine.destroy(); state.destroy();
  });
  it('suppresses its own labelled writes while accepting later remote changes', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    const compute = vi.fn((node: Readonly<Node>) => new Map([[null, node.value]]));
    const engine = createWorkflowComputing({ state, compute, publish: (_values, snapshot, source) => { snapshot.nodes[0]!.value++; state.sync(snapshot, { source }); }, onError: vi.fn() });
    expect(await engine.refresh()).toBe('published'); await tick(); expect(compute).toHaveBeenCalledTimes(1);
    state.sync({ nodes: [{ id: 'a', value: 10 }], edges: [] }, { source: 'remote' }); await tick(); expect(compute).toHaveBeenCalledTimes(2); expect(state.getNode('a')?.value).toBe(11);
    engine.destroy(); state.destroy();
  });
  it('reports publication when the host writes an unlabelled change during publication', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    const publish = vi.fn((_values, snapshot: { nodes: Node[]; edges: Edge[] }) => { if (snapshot.nodes[0]!.value === 1) state.updateNode('a', { value: 2 }); });
    const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish, onError: vi.fn() });
    expect(await engine.refresh()).toBe('published'); await tick();
    expect(publish).toHaveBeenCalledTimes(2); expect(state.getNode('a')?.value).toBe(2); engine.destroy(); state.destroy();
  });
  it('reports disposal during publication and preserves any host writes', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    const errors = vi.fn();
    const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => { state.updateNode('a', { value: 2 }); engine.destroy(); }, onError: errors });
    expect(await engine.refresh()).toBe('failed'); expect(String(errors.mock.calls[0]![0])).toMatch(/disposed.*may already have been written.*not rolled back/i);
    expect(state.getNode('a')?.value).toBe(2); expect(await engine.refresh()).toBe('cancelled'); state.destroy();
  });
  it('reports a publication error even after a reentrant write', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    const error = new Error('publication failed'); const errors = vi.fn();
    const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => { state.updateNode('a', { value: 2 }); engine.destroy(); throw error; }, onError: errors });
    expect(await engine.refresh()).toBe('failed'); expect(errors).toHaveBeenCalledWith(error); expect(state.getNode('a')?.value).toBe(2); state.destroy();
  });
  it('reports cycles and missing handles, and lets the host exclude feedback edges', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'missing' }, { id: 'ba', source: 'b', target: 'a' }] });
    const errors = vi.fn(); const publish = vi.fn();
    const engine = createWorkflowComputing({ state, compute: () => new Map([[null, 1]]), publish, onError: errors });
    expect(await engine.refresh()).toBe('failed'); expect(String(errors.mock.calls[0]![0])).toMatch(/cycle/i); expect(publish).not.toHaveBeenCalled(); engine.destroy();
    const excluded = createWorkflowComputing({ state, dependency: edge => edge.id !== 'ba', compute: () => new Map([[null, 1]]), publish, onError: errors });
    expect(await excluded.refresh()).toBe('failed'); expect(String(errors.mock.calls[1]![0])).toMatch(/source handle/i); expect(publish).not.toHaveBeenCalled(); excluded.destroy();
    const policy = createWorkflowComputing({ state, dependency: edge => edge.id !== 'ba', compute: () => new Map([[null, 1], ['missing', 2]]), publish, onError: errors });
    expect(await policy.refresh()).toBe('published'); expect(publish).toHaveBeenCalledOnce(); policy.destroy(); state.destroy();
  });
  it('reports compute errors without publishing', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    const error = new Error('compute failed'); const errors = vi.fn(); const publish = vi.fn();
    const engine = createWorkflowComputing({ state, compute: () => { throw error; }, publish, onError: errors });
    expect(await engine.refresh()).toBe('failed'); expect(errors).toHaveBeenCalledWith(error); expect(publish).not.toHaveBeenCalled(); engine.destroy(); state.destroy();
  });
  it('disposes pending computation without publishing or reporting abort failures', async () => {
    const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] });
    let reject!: (error: Error) => void; let signal!: AbortSignal; const publish = vi.fn(); const errors = vi.fn();
    const engine = createWorkflowComputing({ state, compute: (_node, _inputs, current) => { signal = current; return new Promise<ReadonlyMap<string | null, number>>((_resolve, fail) => { reject = fail; }); }, publish, onError: errors });
    const run = engine.refresh(); engine.destroy(); engine.destroy(); expect(signal.aborted).toBe(true); reject(new Error('aborted'));
    expect(await run).toBe('cancelled'); expect(await engine.refresh()).toBe('cancelled'); state.updateNode('a', { value: 2 }); await tick(); expect(publish).not.toHaveBeenCalled(); expect(errors).not.toHaveBeenCalled(); state.destroy();
  });
});

it('rejects an async publication and reports its later rejection without claiming a commit', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn(); let reject!: (error: Error) => void;
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => new Promise<void>((_resolve, fail) => { reject = fail; }), onError: errors });
  expect(await engine.refresh()).toBe('failed'); expect(String(errors.mock.calls[0]![0])).toMatch(/must be synchronous.*not rolled back/i);
  const failure = new Error('host async write failed'); reject(failure); await Promise.resolve(); await Promise.resolve(); expect(errors).toHaveBeenCalledWith(failure); engine.destroy(); state.destroy();
});
it('does not claim success for an already-resolved async publication or reverse writes already made', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn();
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: (_values, snapshot, source) => { snapshot.nodes[0]!.value = 2; state.sync(snapshot, { source }); return Promise.resolve(); }, onError: errors });
  expect(await engine.refresh()).toBe('failed'); expect(state.getNode('a')?.value).toBe(2); expect(errors).toHaveBeenCalledOnce(); engine.destroy(); state.destroy();
});
it('does not emit errors after destroy when an invalid async publication later rejects', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn(); let reject!: (error: Error) => void;
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => new Promise<void>((_resolve, fail) => { reject = fail; }), onError: errors });
  expect(await engine.refresh()).toBe('failed'); engine.destroy(); reject(new Error('late failure')); await Promise.resolve(); await Promise.resolve(); expect(errors).toHaveBeenCalledOnce(); state.destroy();
});

it('settles stale refresh immediately even when compute ignores abort, then reports a late failure', async () => {
  const state=createGraphState<Node,Edge>({nodes:[{id:'a',value:1}],edges:[]});let reject!: (error:unknown) => void;
  const errors=vi.fn();const publish=vi.fn();
  const engine=createWorkflowComputing({state,compute:node=>node.value===1 ? new Promise<ReadonlyMap<string|null,number>>((_resolve,fail)=>{reject=fail;}) : new Map([[null,node.value]]),publish,onError:errors});
  const old=engine.refresh();state.updateNode('a',{value:2}); expect(await old).toBe('cancelled'); await tick(); expect(publish).toHaveBeenCalledOnce();
  const failure=new Error('late compute');reject(failure);await Promise.resolve();await Promise.resolve();expect(errors).toHaveBeenCalledWith(failure);engine.destroy();state.destroy();
});
it('settles on destroy without emitting errors from a later rejection', async () => {
  const state=createGraphState<Node,Edge>({nodes:[{id:'a',value:1}],edges:[]});let reject!: (error:unknown) => void;const errors=vi.fn();const publish=vi.fn();
  const engine=createWorkflowComputing({state,compute:()=>new Promise<ReadonlyMap<string|null,number>>((_resolve,fail)=>{reject=fail;}),publish,onError:errors});
  const pending=engine.refresh();engine.destroy();expect(await pending).toBe('cancelled');reject(new Error('late'));await Promise.resolve();await Promise.resolve();expect(errors).not.toHaveBeenCalled();expect(publish).not.toHaveBeenCalled();state.destroy();
});

it('stops dependency callbacks immediately when a callback destroys the engine', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'b' }] });
  const calls: string[] = []; const compute = vi.fn(() => new Map([[null, 1]])); const publish = vi.fn(); const errors = vi.fn();
  const engine = createWorkflowComputing({ state, dependency: edge => { calls.push(edge.id); engine.destroy(); return true; }, compute, publish, onError: errors });
  expect(await engine.refresh()).toBe('cancelled'); expect(calls).toEqual(['e1']); expect(compute).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled(); expect(errors).not.toHaveBeenCalled(); state.destroy();
});

it('stops stale dependency evaluation and recomputes a reentrant controlled host update', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'b' }] }, { controlled: { nodes: true, edges: true } });
  const calls: string[] = []; const publish = vi.fn(); const errors = vi.fn(); let first = true;
  const engine = createWorkflowComputing({ state, dependency: (edge, snapshot) => { calls.push(`${snapshot.nodes[0]!.value}:${edge.id}`); if (first) { first = false; state.sync({ ...snapshot, nodes: snapshot.nodes.map(node => node.id === 'a' ? { ...node, value: 3 } : node) }); } return true; }, compute: node => new Map([[null, node.value]]), publish, onError: errors });
  expect(await engine.refresh()).toBe('cancelled'); await tick(); expect(calls).toEqual(['1:e1', '3:e1', '3:e2']); expect(publish).toHaveBeenCalledOnce(); expect(publish.mock.calls[0]![1].nodes[0]!.value).toBe(3); expect(errors).not.toHaveBeenCalled(); engine.destroy(); state.destroy();
});

it('stops before reading a value or invoking another compute when host output has() destroys the engine', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  const calls: string[] = []; const publish = vi.fn(); const errors = vi.fn();
  const engine = createWorkflowComputing({ state, compute: node => { calls.push(node.id); if (node.id === 'b') return new Map([[null, 2]]); const output = new Map([[null, 1]]); output.has = function () { expect(this).toBe(output); engine.destroy(); return true; }; output.get = function (key) { calls.push('get'); return Map.prototype.get.call(this, key); }; return output; }, publish, onError: errors });
  expect(await engine.refresh()).toBe('cancelled'); expect(calls).toEqual(['a']); expect(publish).not.toHaveBeenCalled(); expect(errors).not.toHaveBeenCalled(); state.destroy();
});

it('stops reading output methods after a getter changes controlled host state, then recomputes', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }, { controlled: { nodes: true } });
  const calls: string[] = []; const publish = vi.fn(); const errors = vi.fn(); let first = true;
  const engine = createWorkflowComputing({ state, compute: node => { const output = new Map([[null, node.value]]); if (first) { first = false; Object.defineProperty(output, 'get', { get() { calls.push('get getter'); state.sync({ nodes: [{ id: 'a', value: 2 }], edges: [] }); return Map.prototype.get; } }); Object.defineProperty(output, 'has', { get() { calls.push('has getter'); return Map.prototype.has; } }); } return output; }, publish, onError: errors });
  expect(await engine.refresh()).toBe('cancelled'); await tick(); expect(calls).toEqual(['get getter']); expect(publish).toHaveBeenCalledOnce(); expect(publish.mock.calls[0]![1].nodes[0]!.value).toBe(2); expect(errors).not.toHaveBeenCalled(); engine.destroy(); state.destroy();
});

it('stops remaining inputs after output get() changes the graph and preserves the host write', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'b' }] });
  const calls: string[] = []; const publish = vi.fn(); let first = true;
  const engine = createWorkflowComputing({ state, compute: node => { calls.push(`compute:${node.id}:${node.value}`); const output = new Map([[null, node.value]]); if (first) { first = false; output.get = function (key) { expect(this).toBe(output); calls.push('get'); state.updateNode('a', { value: 3 }); return Map.prototype.get.call(this, key); }; } return output; }, publish, onError: vi.fn() });
  expect(await engine.refresh()).toBe('cancelled'); await tick(); expect(calls).toEqual(['compute:a:1', 'get', 'compute:a:3', 'compute:b:2']); expect(state.getNode('a')?.value).toBe(3); expect(publish).toHaveBeenCalledOnce(); engine.destroy(); state.destroy();
});

it('calls host output methods with their Map receiver without consulting a method call property', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  const publish = vi.fn(); const errors = vi.fn(); const accesses: string[] = [];
  const engine = createWorkflowComputing({ state, compute: node => {
    const output = new Map([[null, node.value]]);
    if (node.id === 'a') {
      const has = function (this: Map<string | null, number>, key: string | null) { expect(this).toBe(output); return Map.prototype.has.call(this, key); };
      const get = function (this: Map<string | null, number>, key: string | null) { expect(this).toBe(output); return Map.prototype.get.call(this, key); };
      Object.defineProperty(has, 'call', { get() { throw new Error('unexpected has.call'); } }); Object.defineProperty(get, 'call', { get() { throw new Error('unexpected get.call'); } });
      Object.defineProperty(output, 'has', { get() { accesses.push('has'); return has; } }); Object.defineProperty(output, 'get', { get() { accesses.push('get'); return get; } });
    }
    return output;
  }, publish, onError: errors });
  expect(await engine.refresh()).toBe('published'); expect(accesses).toEqual(['get', 'has', 'has', 'get']); expect(publish).toHaveBeenCalledOnce(); expect(errors).not.toHaveBeenCalled(); engine.destroy(); state.destroy();
});

it('stops before output getters when an opaque edge handle getter destroys the engine', async () => {
  let armed = false; const calls: string[] = []; let engine!: ReturnType<typeof createWorkflowComputing<Node, Edge, number>>;
  class HostEdge { id = 'e'; source = 'a'; target = 'b'; get sourceHandle() { if (armed) { calls.push('handle'); engine.destroy(); } return null; } }
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [new HostEdge()] });
  engine = createWorkflowComputing({ state, compute: node => { const output = new Map([[null, node.value]]); if (node.id === 'a') Object.defineProperty(output, 'has', { get() { calls.push('has'); return Map.prototype.has; } }); return output; }, publish: vi.fn(), onError: vi.fn() });
  armed = true; expect(await engine.refresh()).toBe('cancelled'); expect(calls).toEqual(['has', 'handle']); state.destroy();
});

it('stops indexing opaque nodes after an id getter destroys the engine', async () => {
  let armed = false; const calls: string[] = []; let engine!: ReturnType<typeof createWorkflowComputing<Node, Edge, number>>;
  class HostNode { value = 1; constructor(private key: string) {} get id() { if (armed) { calls.push(this.key); engine.destroy(); } return this.key; } }
  const state = createGraphState<Node, Edge>({ nodes: [new HostNode('a'), new HostNode('b')], edges: [] }); const publish = vi.fn();
  engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish, onError: vi.fn() }); armed = true;
  expect(await engine.refresh()).toBe('cancelled'); expect(calls).toEqual(['a']); expect(publish).not.toHaveBeenCalled(); state.destroy();
});

it('preserves node id getter order and callback receiver when there is no cancellation', async () => {
  const calls: string[] = []; let armed = false;
  class HostNode { value = 1; constructor(private key: string) {} get id() { if (armed) calls.push(this.key); return this.key; } }
  const state = createGraphState<Node, Edge>({ nodes: [new HostNode('a'), new HostNode('b')], edges: [] });
  const options = { state, compute(node: Readonly<Node>) { expect(this).toBe(options); return new Map([[null, node.value]]); }, publish() { expect(this).toBe(options); }, onError: vi.fn() };
  const engine = createWorkflowComputing(options); armed = true; expect(await engine.refresh()).toBe('published');
  expect(calls).toEqual(['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b']); engine.destroy(); state.destroy();
});

it('cancels when the publish getter destroys the engine without reporting an internal sentinel', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn();
  const options = { state, compute: (node: Readonly<Node>) => new Map([[null, node.value]]), get publish() { engine.destroy(); return vi.fn(); }, onError: errors };
  const engine = createWorkflowComputing(options); expect(await engine.refresh()).toBe('cancelled'); expect(errors).not.toHaveBeenCalled(); state.destroy();
});

it.each([false, 0, ''])('rejects non-nullish invalid dependency callback %s', async invalid => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }); const errors = vi.fn(); const publish = vi.fn();
  const engine = createWorkflowComputing({ state, dependency: invalid as unknown as (edge: Readonly<Edge>) => boolean, compute: node => new Map([[null, node.value]]), publish, onError: errors });
  expect(await engine.refresh()).toBe('failed'); expect(errors.mock.calls[0]![0]).toBeInstanceOf(TypeError); expect(publish).not.toHaveBeenCalled(); engine.destroy(); state.destroy();
});

it.each([null, 0, 'false', {}, Promise.resolve(false)])('fails without computing or publishing when dependency returns invalid %s', async invalid => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  const compute = vi.fn(() => new Map([[null, 1]])); const publish = vi.fn(); const errors = vi.fn();
  const engine = createWorkflowComputing({ state, dependency: (() => invalid) as unknown as (edge: Readonly<Edge>) => boolean, compute, publish, onError: errors });
  try { expect(await engine.refresh()).toBe('failed'); expect(compute).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled(); expect(errors.mock.calls[0]?.[0]).toBeInstanceOf(TypeError); }
  finally { engine.destroy(); state.destroy(); }
});

it('accepts a legacy undefined dependency result and excludes an explicit false', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  const counts: number[] = []; const errors = vi.fn();
  const engine = createWorkflowComputing({ state, dependency: (() => undefined) as unknown as (edge: Readonly<Edge>) => boolean, compute: (node, inputs) => { counts.push(inputs.length); return new Map([[null, node.value]]); }, publish() {}, onError: errors });
  try { expect(await engine.refresh()).toBe('published'); expect(counts).toEqual([0, 1]); expect(errors).not.toHaveBeenCalled(); }
  finally { engine.destroy(); state.destroy(); }
});

it('reports a late rejection from an invalid async dependency without publishing', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  let reject!: (error: Error) => void; const pending = new Promise<boolean>((_resolve, fail) => { reject = fail; }); const errors = vi.fn(); const publish = vi.fn();
  const engine = createWorkflowComputing({ state, dependency: (() => pending) as unknown as (edge: Readonly<Edge>) => boolean, compute: node => new Map([[null, node.value]]), publish, onError: errors });
  try { expect(await engine.refresh()).toBe('failed'); const late = new Error('dependency failed later'); reject(late); await tick(); expect(errors.mock.calls).toHaveLength(2); expect(errors.mock.calls[1]![0]).toMatchObject({ code: 'COMPUTING_DEPENDENCY_ASYNC_REJECTED', cause: late }); expect(publish).not.toHaveBeenCalled(); }
  finally { engine.destroy(); state.destroy(); }
});

it('cancels if reading an invalid thenable destroys computation and consumes its later rejection', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  const errors = vi.fn(); const compute = vi.fn(() => new Map([[null, 1]])); const publish = vi.fn(); let engine: ReturnType<typeof createWorkflowComputing<Node, Edge, number>>;
  const pending = { get then() { engine.destroy(); return (_resolve: unknown, reject: (error: Error) => void) => reject(new Error('late')); } };
  engine = createWorkflowComputing({ state, dependency: (() => pending) as unknown as (edge: Readonly<Edge>) => boolean, compute, publish, onError: errors });
  try { expect(await engine.refresh()).toBe('cancelled'); await tick(); expect(errors).not.toHaveBeenCalled(); expect(compute).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled(); }
  finally { engine.destroy(); state.destroy(); }
});

it('consumes a rejected dependency promise returned after the callback destroys computation', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  const errors = vi.fn(); const publish = vi.fn(); let engine: ReturnType<typeof createWorkflowComputing<Node, Edge, number>>;
  const failure = new Error('late dependency');
  engine = createWorkflowComputing({ state, dependency: (() => { engine.destroy(); return Promise.reject(failure); }) as unknown as (edge: Readonly<Edge>) => boolean, compute: node => new Map([[null, node.value]]), publish, onError: errors });
  try { expect(await engine.refresh()).toBe('cancelled'); await tick(); expect(errors).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled(); }
  finally { engine.destroy(); state.destroy(); }
});

it('reports a late rejection after a dependency invalidates the graph while the engine remains alive', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  const errors = vi.fn(); let reject!: (error: Error) => void; let first = true;
  const pending = new Promise<boolean>((_resolve, fail) => { reject = fail; });
  const engine = createWorkflowComputing({ state, dependency: (() => { if (!first) return false; first = false; state.updateNode('a', { value: 3 }); return pending; }) as unknown as (edge: Readonly<Edge>) => boolean, compute: node => new Map([[null, node.value]]), publish() {}, onError: errors });
  try { expect(await engine.refresh()).toBe('cancelled'); const late = new Error('late after graph update'); reject(late); await tick(); expect(errors).toHaveBeenCalledWith(expect.objectContaining({ code: 'COMPUTING_DEPENDENCY_ASYNC_REJECTED', cause: late })); }
  finally { engine.destroy(); state.destroy(); }
});

it('reads a native publication then getter once and observes its later rejection', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn();
  let reject!: (error: Error) => void; const pending = new Promise<void>((_resolve, fail) => { reject = fail; }); let reads = 0;
  Object.defineProperty(pending, 'then', { configurable: true, get() { reads++; return reads === 1 ? Promise.prototype.then : undefined; } });
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => pending, onError: errors });
  try {
    expect(await engine.refresh()).toBe('failed'); expect(reads).toBe(1); expect(String(errors.mock.calls[0]![0])).toMatch(/publication must be synchronous/i);
    const late = new Error('late publication'); reject(late); await tick(); expect(errors).toHaveBeenCalledWith(late);
  } finally { Reflect.apply(Promise.prototype.then, pending, [undefined, () => {}]); engine.destroy(); state.destroy(); }
});

it('observes a custom publication thenable once with its original receiver', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn(); const failure = new Error('custom thenable failed'); let reads = 0; let receiver: unknown;
  const pending = { get then() { reads++; return function(this: unknown, _resolve: unknown, reject: (error: Error) => void) { receiver = this; reject(failure); }; } };
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => pending, onError: errors });
  try { expect(await engine.refresh()).toBe('failed'); await tick(); expect(reads).toBe(1); expect(receiver).toBe(pending); expect(errors).toHaveBeenCalledWith(failure); }
  finally { engine.destroy(); state.destroy(); }
});

it('reports an incompatible fake publication Promise without an unhandled rejection', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn();
  const fake = Object.create(Promise.prototype) as Promise<void>;
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => fake, onError: errors });
  try { expect(await engine.refresh()).toBe('failed'); await tick(); expect(String(errors.mock.calls[0]![0])).toMatch(/publication must be synchronous/i); expect(errors.mock.calls[1]?.[0]).toBeInstanceOf(TypeError); }
  finally { engine.destroy(); state.destroy(); }
});

it('consumes publication rejection after its then getter destroys the engine', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const errors = vi.fn(); let reject!: (error: Error) => void;
  const pending = new Promise<void>((_resolve, fail) => { reject = fail; }); let engine: ReturnType<typeof createWorkflowComputing<Node, Edge, number>>;
  Object.defineProperty(pending, 'then', { get() { engine.destroy(); return Promise.prototype.then; } });
  engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => pending, onError: errors });
  try { expect(await engine.refresh()).toBe('failed'); expect(errors).toHaveBeenCalledOnce(); reject(new Error('late after destroy')); await tick(); expect(errors).toHaveBeenCalledOnce(); }
  finally { engine.destroy(); state.destroy(); }
});

it('attaches the native Promise handler before reporting invalid publication', async () => {
  const state = createGraphState<Node, Edge>({ nodes: [{ id: 'a', value: 1 }], edges: [] }); const events: string[] = [];
  class HostPromise extends Promise<void> { static get [Symbol.species]() { events.push('species'); return Promise; } }
  const pending = new HostPromise(() => {});
  const engine = createWorkflowComputing({ state, compute: node => new Map([[null, node.value]]), publish: () => pending, onError: () => events.push('error') });
  try { expect(await engine.refresh()).toBe('failed'); expect(events).toEqual(['species', 'error']); }
  finally { engine.destroy(); state.destroy(); }
});
