import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { executeReconnectDrop, executeReconnectWithGhostCleanup } from '../reconnect-drop.js';
import { materializeConnectionPlan, planGhostCleanup } from '../connection-plans.js';

const graph = () => ({ nodes: [{ id: 'a' }, { id: 'g', ghost: true }], edges: [{ id: 'e', source: 'a', target: 'g' }] });
const options = () => ({ edgeId: 'e', reason: 'empty' as const, deleteOnEmpty: true, ghostIds: ['g'], isGhost: (node: { ghost?: boolean }) => node.ghost === true, confirm: () => true, request: () => 'accept' as const });

describe('safe reconnect drop', () => {
  it('confirms hook-transformed deletion and invokes the hook once', async () => {
    const hook = vi.fn((selection) => selection); const confirm = vi.fn((_selection: unknown) => true);
    const state = createGraphState(graph(), { onBeforeDelete: hook });
    expect(await executeReconnectDrop(state, { ...options(), confirm })).toBe('committed');
    expect(hook).toHaveBeenCalledTimes(1); expect(confirm.mock.calls[0]?.[0]).toMatchObject({ nodes: [{ id: 'g' }], edges: [{ id: 'e' }] });
    expect(state.getSnapshot()).toMatchObject({ nodes: [{ id: 'a' }], edges: [] });
  });
  it('honors veto, protected ghost and default edge protection', async () => {
    const veto = createGraphState(graph(), { onBeforeDelete: () => false });
    expect(await executeReconnectDrop(veto, options())).toBe('cancelled');
    const protectedGhost = createGraphState({ ...graph(), nodes: [{ id: 'a' }, { id: 'g', ghost: true, deletable: false }] });
    expect(await executeReconnectDrop(protectedGhost, options())).toBe('committed');
    expect(protectedGhost.getSnapshot().nodes.map(n => n.id)).toEqual(['a', 'g']);
    const protectedEdge = createGraphState(graph(), { defaultEdgeDeletable: () => false });
    await expect(executeReconnectDrop(protectedEdge, options())).rejects.toThrow(/incident edge/);
    expect(protectedEdge.getSnapshot().edges).toHaveLength(1);
  });
  it('cancels when the graph changes during asynchronous confirmation', async () => {
    const state = createGraphState(graph()); let resume!: (value: boolean) => void;
    const pending = executeReconnectDrop(state, { ...options(), confirm: () => new Promise<boolean>(resolve => { resume = resolve; }) });
    await Promise.resolve(); state.updateNode('a', { ghost: true }); resume(true);
    await expect(pending).rejects.toThrow(/changed/); expect(state.getSnapshot().edges).toHaveLength(1);
  });
});

describe('reconnect drop ownership and lifecycle', () => {
  it('closes a transaction operation when the wrapper throws before invoking it', async () => {
    const state = createGraphState(graph()); const failure = new Error('transaction failed');
    let escaped: (() => unknown) | undefined;
    await expect(executeReconnectDrop(state, { ...options(), transact: operation => { escaped = operation; throw failure; } })).rejects.toBe(failure);
    expect(() => escaped!()).toThrow(/exactly once synchronously/);
    expect(state.getSnapshot()).toEqual(graph());
  });
  it.each([false, true])('honors cancellation before or during deletion publication (controlled=%s)', async controlled => {
    for (const phase of ['transaction', 'change', 'deletion', 'proposal'] as const) {
      const controller = new AbortController();
      const state = createGraphState(graph(), { controlled: { nodes: controlled, edges: controlled }, onChange: () => { if (phase === 'change') controller.abort(); } });
      state.subscribeDeletion(() => { if (phase === 'deletion') controller.abort(); });
      state.subscribeProposals(() => { if (phase === 'proposal') controller.abort(); });
      const result = await executeReconnectDrop(state, { ...options(), commitMode: controlled ? 'controlled' : 'accepted', signal: controller.signal, transact: operation => { if (phase === 'transaction') controller.abort(); return operation(); } });
      expect(result).toBe('cancelled');
      expect(state.getSnapshot()).toEqual(graph());
    }
  });
  it('retains an accepted deletion when the transaction aborts after commit', async () => {
    const controller = new AbortController(); const state = createGraphState(graph());
    const result = await executeReconnectDrop(state, { ...options(), signal: controller.signal, transact: operation => { const value = operation(); controller.abort(); return value; } });
    expect(result).toBe('committed'); expect(state.getSnapshot().edges).toEqual([]);
  });
  it('reports host sync before cancellation without rolling it back', async () => {
    const controller = new AbortController();
    const state = createGraphState(graph(), { onChange: draft => { state.sync(draft); controller.abort(); } });
    await expect(executeReconnectDrop(state, { ...options(), signal: controller.signal })).rejects.toThrow(/host changes were not rolled back/);
    expect(state.getSnapshot().edges).toEqual([]);
  });
  it.each([[false, false, 'committed'], [true, false, 'partial'], [false, true, 'proposed'], [true, true, 'proposed']] as const)('controlled nodes %s, edges %s yields %s safely', async (controlledNodes, controlledEdges, expected) => {
    const state = createGraphState(graph(), { controlled: { nodes: controlledNodes, edges: controlledEdges } });
    const outcome = await executeReconnectDrop(state, { ...options(), commitMode: 'controlled' });
    expect(outcome).toBe(expected);
    const current = state.getSnapshot();
    if (current.edges.length) expect(current.nodes.some(node => node.id === 'g')).toBe(true);
  });
  it('aborts immediately while confirmation is pending', async () => {
    const state = createGraphState(graph()); const controller = new AbortController();
    const pending = executeReconnectDrop(state, { ...options(), signal: controller.signal, confirm: () => new Promise<boolean>(() => {}) });
    await Promise.resolve(); controller.abort();
    expect(await pending).toBe('cancelled'); expect(state.getSnapshot().edges).toHaveLength(1);
  });
});

describe('ghost partial plans', () => {
  it('requires removal of incident edges and children when materialized', () => {
    const original = graph(); const cleanup = planGhostCleanup(original, 'g', ['e'], node => !!node.ghost)!;
    expect(() => materializeConnectionPlan(original, cleanup)).toThrow(/incident edge/);
    expect(materializeConnectionPlan(original, { ...cleanup, edges: [{ type: 'remove', id: 'e' }] }).after).toMatchObject({ nodes: [{ id: 'a' }], edges: [] });
    const withChild = { ...original, nodes: [...original.nodes, { id: 'child', parentId: 'g' }] };
    const parent = planGhostCleanup(withChild, 'g', ['e'], node => 'ghost' in node && !!node.ghost)!;
    expect(() => materializeConnectionPlan(withChild, { ...parent, edges: [{ type: 'remove', id: 'e' }] })).toThrow(/child/);
  });
  it('does not give ghost predicate a mutable graph reference', () => {
    const original = graph(); const plan = planGhostCleanup(original, 'g', ['e'], node => { (node as { ghost?: boolean }).ghost = false; return true; });
    expect(original.nodes[1]?.ghost).toBe(true); expect(plan?.before.nodes[1]?.ghost).toBe(true);
  });
});

describe('reconnect deletion safety', () => {
  it('requires confirmation of every hook-added item and respects a rejection', async () => {
    const initial = { nodes: [{ id: 'a' }, { id: 'g', ghost: true }, { id: 'other' }], edges: [{ id: 'e', source: 'a', target: 'g' }, { id: 'extra', source: 'a', target: 'other' }] };
    const state = createGraphState(initial, { onBeforeDelete: selection => ({ nodes: selection.nodes, edges: [...selection.edges, initial.edges[1]!] }) });
    const confirm = vi.fn((_selection: unknown) => false);
    expect(await executeReconnectDrop(state, { ...options(), confirm })).toBe('cancelled');
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ edges: [{ id: 'e' }, { id: 'extra' }] });
    expect(state.getSnapshot().edges).toHaveLength(2);
  });
  it('rejects protected hook additions and transaction wrappers that do not execute', async () => {
    const initial = { nodes: [{ id: 'a' }, { id: 'g', ghost: true }, { id: 'protected', deletable: false }], edges: [{ id: 'e', source: 'a', target: 'g' }] };
    const state = createGraphState(initial, { onBeforeDelete: selection => ({ ...selection, nodes: [...selection.nodes, initial.nodes[2]!] }) });
    await expect(executeReconnectDrop(state, options())).rejects.toThrow(/protected/);
    expect(state.getSnapshot().nodes).toHaveLength(3);
  });
});

describe('reconnect with ghost cleanup adapter', () => {
  it('confirms ghost then commits endpoint replacement and deletion together', async () => {
    const initial = { ...graph(), nodes: [...graph().nodes, { id: 'b' }] };
    const state = createGraphState(initial); const events = vi.fn(); state.subscribeChanges(events);
    const confirm = vi.fn((_selection: unknown) => true);
    const outcome = await executeReconnectWithGhostCleanup(state, { id: 'e', source: 'a', target: 'b' }, { ...options(), confirm });
    expect(outcome).toBe('committed'); expect(events).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ nodes: [{ id: 'g' }], edges: [] });
    expect(state.getSnapshot()).toMatchObject({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e', target: 'b' }] });
  });
});

it('uses detached endpoint and node values across asynchronous confirmation', async () => {
  const initial = graph(); const state = createGraphState(initial); const edge = { id: 'e', source: 'a', target: 'new' }; const node = { id: 'new', ghost: true };
  let resume!: (ok: boolean) => void; let target = ''; let addedId = '';
  const pending = executeReconnectWithGhostCleanup(state, edge, { ...options(), addedNodes: [node], confirm: () => new Promise<boolean>(resolve => { resume = resolve; }), request: plan => { target = plan.after.edges[0]!.target; addedId = plan.after.nodes[1]!.id; return 'accept'; } });
  await Promise.resolve(); edge.target = 'changed'; node.id = 'changed'; resume(true);
  expect(await pending).toBe('committed'); expect(target).toBe('new'); expect(addedId).toBe('new');
  expect(state.getSnapshot().edges[0]?.target).toBe('new');
});

it('detects mutation of opaque replacement records while confirmation is pending', async () => {
  class HostEdge { id = 'e'; source = 'a'; target = 'b'; }
  const initial = { ...graph(), nodes: [...graph().nodes, { id: 'b' }, { id: 'c' }], edges: [new HostEdge()] };
  initial.edges[0]!.target = 'g';
  const state = createGraphState(initial); const replacement = new HostEdge(); let resume!: (yes: boolean) => void;
  const pending = executeReconnectWithGhostCleanup(state, replacement, { ...options(), confirm: () => new Promise<boolean>(resolve => { resume = resolve; }) });
  await Promise.resolve(); replacement.target = 'c'; resume(true);
  await expect(pending).rejects.toThrow(/changed/);
  expect(state.getSnapshot().edges[0]?.target).toBe('g');
});

it('surfaces late operation and callback failures after abort without an unhandled rejection', async () => {
  const state = createGraphState(graph()); const controller = new AbortController();
  const operationFailure = new Error('late operation'); const callbackFailure = new Error('late callback');
  const report = vi.fn(); vi.stubGlobal('reportError', report);
  try {
    let reject!: (error: unknown) => void; let ready!: () => void;
    const confirmationStarted = new Promise<void>(resolve => { ready = resolve; });
    const pending = executeReconnectDrop(state, { ...options(), signal: controller.signal, confirm: () => new Promise<boolean>((_resolve, rejectPromise) => { reject = rejectPromise; ready(); }), onLateError: () => { throw callbackFailure; } });
    await confirmationStarted; controller.abort(); expect(await pending).toBe('cancelled');
    reject(operationFailure); await Promise.resolve(); await Promise.resolve();
    expect(report).toHaveBeenCalledOnce(); const aggregate = report.mock.calls[0]?.[0] as AggregateError;
    expect(aggregate).toBeInstanceOf(AggregateError); expect(aggregate.errors).toEqual([operationFailure, callbackFailure]);
    expect(state.getSnapshot().edges).toHaveLength(1);
  } finally { vi.unstubAllGlobals(); }
});
