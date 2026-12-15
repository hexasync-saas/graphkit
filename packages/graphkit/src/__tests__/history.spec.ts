import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowHistory } from '../history.js';

const initial = () => ({ nodes: [{ id: 'a', x: 0 }, { id: 'b', x: 0 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });

describe('workflow history', () => {
  it('retains history for sourced measurement-only commits, and discards stale dimensions on resize undo', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', width: 100, measured: { width: 99, height: 30 } }], edges: [] });
    const history = createWorkflowHistory(state, { measurementSource: token });
    state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 100, height: 30 } }] }, { source: token });
    history.begin(); state.updateNode('a', { width: 200 }); history.commit();
    state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 200, height: 30 } }] }, { source: token });
    expect(history.getStatus().canUndo).toBe(true); expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.width).toBe(100); expect(state.getNode('a')?.measured).toBeUndefined();
    expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.width).toBe(200); expect(state.getNode('a')?.measured).toBeUndefined(); history.dispose(); state.destroy();
  });
  it('records and restores a host-authored measured-only transaction when measurement tracking is enabled', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.updateNode('a', { measured: { width: 20, height: 20 } }); expect(history.commit()).toBe(true);
    state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 30, height: 30 } }] }, { source: token });
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 10, height: 10 });
    expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 20, height: 20 }); history.dispose(); state.destroy();
  });
  it('retains host-authored measured changes applied through sync', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 20, height: 20 } }] }, { source: token });
    history.begin(); state.sync({ nodes: [{ id: 'a', measured: { width: 30, height: 30 } }], edges: [] }); expect(history.commit()).toBe(true);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 20, height: 20 });
    expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 30, height: 30 }); history.dispose(); state.destroy();
  });
  it('does not create a history entry for a sourced measurement-only transaction', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 20, height: 20 } }] }, { source: token });
    expect(history.commit()).toBe(false); expect(history.undo(() => 'accept')).toBe('empty'); expect(state.getNode('a')?.measured.width).toBe(20); history.dispose(); state.destroy();
  });
  it('records a host measurement written before a runtime measurement in the same transaction', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.updateNode('a', { measured: { width: 20, height: 20 } }); state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 30, height: 30 } }] }, { source: token });
    expect(history.commit()).toBe(true); expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 10, height: 10 });
    expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 20, height: 20 }); history.dispose(); state.destroy();
  });
  it('does not restore a runtime measurement captured before an intrinsic resize in the same transaction', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', width: 100, measured: { width: 9, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    const measure = (width: number) => state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width, height: 10 } }] }, { source: token });
    measure(10); history.begin(); measure(20); state.updateNode('a', { width: 200 }); expect(history.commit()).toBe(true);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toBeUndefined(); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.width).toBe(200); expect(state.getNode('a')?.measured).toBeUndefined(); history.dispose(); state.destroy();
  });
  it('tracks runtime measurement through an in-place batch resize without guessing a replacement identity', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', label: 'Old', width: 100, measured: { width: 9, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    const measure = (width: number) => state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width, height: 10 } }] }, { source: token });
    measure(10); history.begin(); measure(20); state.batch(draft => { draft.nodes[0]!.width = 200; }); expect(history.commit()).toBe(true);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toBeUndefined();
    measure(30); history.begin(); state.batch(draft => { draft.nodes[0] = { id: 'a', label: 'Replacement', width: 200, measured: { width: 30, height: 10 } }; }); expect(history.commit()).toBe(true);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 30, height: 10 }); history.dispose(); state.destroy();
  });
  it('retains a host-authored in-place measured edit followed by a canvas measurement', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.batch(draft => { draft.nodes[0]!.measured.width = 20; }); state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 30, height: 10 } }] }, { source: token });
    expect(history.commit()).toBe(true); expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured.width).toBe(10); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured.width).toBe(20); history.dispose(); state.destroy();
  });
  it('does not treat a replacement node with a reused ID as the old runtime measurement', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', label: 'Old', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 20, height: 20 } }] }, { source: token });
    history.begin(); state.proposeChanges({ nodes: [{ type: 'remove', id: 'a' }, { type: 'add', item: { id: 'a', label: 'New', measured: { width: 20, height: 20 } } }] }); expect(history.commit()).toBe(true);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 20, height: 20 }); history.dispose(); state.destroy();
  });
  it('does not apply an earlier authored measurement to a replacement with the same ID', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', label: 'Old', measured: { width: 10, height: 10 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.updateNode('a', { measured: { width: 20, height: 20 } }); state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 30, height: 30 } }] }, { source: token });
    state.proposeChanges({ nodes: [{ type: 'remove', id: 'a' }, { type: 'add', item: { id: 'a', label: 'New', measured: { width: 30, height: 30 } } }] });
    expect(history.commit()).toBe(true); expect(history.undo(() => 'accept')).toBe('committed'); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.measured).toEqual({ width: 30, height: 30 }); history.dispose(); state.destroy();
  });
  it('does not treat untagged or mixed model changes as transient measurement', () => {
    const token = Symbol('measurement');
    for (const kind of ['untagged', 'mixed', 'default'] as const) {
      const state = createGraphState({ nodes: [{ id: 'a', width: 100, measured: { width: 100, height: 30 } }], edges: [] });
      const history = createWorkflowHistory(state, kind === 'default' ? undefined : { measurementSource: token });
      history.begin(); state.updateNode('a', { width: 200 }); history.commit();
      state.proposeChanges({ nodes: kind === 'mixed' ? [{ type: 'dimensions', id: 'a', dimensions: { width: 200, height: 30 } }, { type: 'update', id: 'a', patch: { width: 300 } }] : [{ type: 'dimensions', id: 'a', dimensions: { width: 200, height: 30 } }] }, kind === 'untagged' ? undefined : { source: token });
      expect(history.getStatus().canUndo).toBe(false); history.dispose(); state.destroy();
    }
  });
  it('invalidates a deferred proposal after a new measurement without discarding history', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', width: 100, measured: { width: 100, height: 30 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.updateNode('a', { width: 200 }); history.commit(); let proposalId: symbol | undefined;
    expect(history.undo(request => { proposalId = request.proposalId; return 'defer'; })).toBe('proposed');
    state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 200, height: 30 } }] }, { source: token });
    expect(history.cancelPending(proposalId!)).toBe(false); expect(history.getStatus().canUndo).toBe(true); expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.width).toBe(100); history.dispose(); state.destroy();
  });
  it('accepts a deferred undo against the actual measured graph and rejects reentrant measurement', () => {
    const token = Symbol('measurement'); const state = createGraphState({ nodes: [{ id: 'a', width: 100, measured: { width: 100, height: 30 } }], edges: [] }); const history = createWorkflowHistory(state, { measurementSource: token });
    history.begin(); state.updateNode('a', { width: 200 }); history.commit(); state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 200, height: 30 } }] }, { source: token });
    let pending: Parameters<Parameters<typeof history.undo>[0]>[0] | undefined; expect(history.undo(request => { pending = request; return 'defer'; })).toBe('proposed');
    expect(pending!.before.nodes[0]!.measured.width).toBe(200); state.sync(pending!.after, { source: pending!.proposalId }); expect(history.getStatus().canRedo).toBe(true);
    expect(() => history.redo(() => { state.proposeChanges({ nodes: [{ type: 'dimensions', id: 'a', dimensions: { width: 120, height: 30 } }] }, { source: token }); return 'accept'; })).toThrow(/measurement changed/);
    expect(history.getStatus().canRedo).toBe(true); history.dispose(); state.destroy();
  });
  it('records multiple graph commits as one gesture and invalidates redo on new edit', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 1 }); state.updateNode('a', { x: 2 }); expect(history.commit()).toBe(true);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.x).toBe(0);
    expect(history.undo(() => 'accept')).toBe('empty'); expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.x).toBe(2);
    history.undo(() => 'accept'); history.begin(); state.updateNode('b', { x: 4 }); history.commit(); expect(history.getStatus().canRedo).toBe(false);
  });
  it('preserves canonical mixed-owned graph and history on rejection or deferral', () => {
    const state = createGraphState(initial(), { controlled: { nodes: true, edges: false } }); const history = createWorkflowHistory(state);
    history.begin(); state.sync({ nodes: [{ id: 'a', x: 5 }, { id: 'b', x: 0 }], edges: [] }); history.commit(); const current = state.getSnapshot();
    expect(history.undo(() => 'reject')).toBe('cancelled'); expect(history.undo(() => 'defer')).toBe('proposed'); expect(state.getSnapshot()).toEqual(current);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(initial());
  });
  it('invalidates history when external sync occurs and never overwrites the new graph', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit(); state.sync({ ...state.getSnapshot(), nodes: [{ id: 'a', x: 20 }, { id: 'b', x: 0 }] });
    expect(history.undo(() => 'accept')).toBe('empty'); expect(state.getNode('a')?.x).toBe(20);
  });
  it('detects reentrant changes inside the decision, even if restored', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    expect(() => history.undo(() => { state.updateNode('b', { x: 8 }); state.updateNode('b', { x: 0 }); return 'accept'; })).toThrow(/changed during/);
    expect(state.getNode('a')?.x).toBe(2); expect(history.getStatus().canUndo).toBe(false);
  });
  it('reports a reentrant commit instead of claiming that undo succeeded', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    state.subscribeChanges(event => { if (event.origin === 'sync' && event.after.nodes[0]?.x === 0) state.updateNode('b', { x: 9 }); });
    expect(() => history.undo(() => 'accept')).toThrow(/changed during history commit/);
    expect(state.getNode('b')?.x).toBe(9); expect(history.getStatus().canRedo).toBe(false);
  });
  it('keeps history coherent if a listener throws after the state committed', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    const unsubscribe = state.subscribeChanges(() => { throw new Error('listener failed'); });
    expect(() => history.undo(() => 'accept')).toThrow('listener failed'); unsubscribe();
    expect(state.getNode('a')?.x).toBe(0); expect(history.redo(() => 'accept')).toBe('committed');
  });
  it('isolates request snapshots and preserves history on rejected validation', () => {
    let reject = false; const state = createGraphState(initial(), { validate: () => { if (reject) throw new Error('invalid'); } }); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit(); reject = true;
    expect(() => history.undo(request => { request.after.nodes[0]!.x = 100; return 'accept'; })).toThrow('invalid');
    reject = false; expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('a')?.x).toBe(0);
  });
  it('discards a cancelled transaction and invalidates stale earlier entries if the graph was not restored', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit(); history.begin(); state.updateNode('b', { x: 3 }); history.cancel();
    expect(history.getStatus()).toEqual({ canUndo: false, canRedo: false, recording: false });
    history.dispose(); expect(() => history.begin()).toThrow(/disposed/);
  });
});

describe('history callback boundaries', () => {
  it('preserves history when a decision throws and rejects reentrant history operations', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    expect(() => history.undo(() => { history.dispose(); return 'accept'; })).toThrow(/already active/);
    expect(history.getStatus().canUndo).toBe(true);
    expect(() => history.undo(() => { throw new Error('host failed'); })).toThrow('host failed');
    expect(history.undo(() => 'accept')).toBe('committed');
  });
});

describe('history and selection', () => {
  it('retains current node and edge selection through undo and redo', () => {
    type Node = { id: string; x: number; selected?: boolean }; type Edge = { id: string; source: string; target: string; selected?: boolean };
    const state = createGraphState<Node, Edge>(initial()); const history = createWorkflowHistory(state);
    history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    state.updateNode('b', { selected: true }); state.updateEdge('ab', { selected: true });
    expect(history.undo(() => 'accept')).toBe('committed');
    expect(state.getNode('a')?.x).toBe(0); expect(state.getNode('b')).toMatchObject({ selected: true }); expect(state.getEdge('ab')?.selected).toBe(true);
    state.updateNode('a', { selected: true }); expect(history.redo(() => 'accept')).toBe('committed');
    expect(state.getNode('a')).toMatchObject({ x: 2, selected: true }); expect(state.getNode('b')).toMatchObject({ selected: true });
  });
  it('does not resurrect selection for records restored by undo', () => {
    type Node = { id: string; x: number; selected?: boolean };
    const state = createGraphState<Node, { id: string; source: string; target: string }>(initial()); const history = createWorkflowHistory(state);
    state.updateNode('b', { selected: true }); history.begin(); state.removeNode('b'); history.commit();
    expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getNode('b')?.selected).toBeUndefined();
  });
});


it('keeps selection changed by the host during an accepted undo decision', () => {
  type Node = { id: string; x: number; selected?: boolean };
  const state = createGraphState<Node, { id: string; source: string; target: string }>(initial()); const history = createWorkflowHistory(state);
  history.begin(); state.updateNode('a', { x: 2 }); history.commit();
  expect(history.undo(() => { state.updateNode('b', { selected: true }); return 'accept'; })).toBe('committed');
  expect(state.getNode('b')).toMatchObject({ selected: true }); expect(state.getNode('a')?.x).toBe(0);
});

describe('deferred workflow history', () => {
  it('commits a tagged deferred undo and redo while preserving intervening selection', () => {
    const state = createGraphState(initial(), { controlled: { nodes: true } }); const history = createWorkflowHistory(state);
    history.begin(); state.sync({ ...initial(), nodes: [{ id: 'a', x: 2 }, { id: 'b', x: 0 }] }); history.commit();
    let pending: { proposalId: symbol; after: ReturnType<typeof state.getSnapshot> } | undefined;
    expect(history.undo(request => { pending = request; return 'defer'; })).toBe('proposed');
    state.sync({ ...state.getSnapshot(), nodes: state.getSnapshot().nodes.map(node => ({ ...node, selected: node.id === 'b' })) });
    const undo = pending!; state.sync({ ...undo.after, nodes: undo.after.nodes.map(node => ({ ...node, selected: node.id === 'b' })) }, { source: undo.proposalId });
    expect(history.getStatus().canRedo).toBe(true); expect(state.getNode('b')).toMatchObject({ selected: true });
    expect(history.redo(request => { pending = request; return 'defer'; })).toBe('proposed');
    const redo = pending!; state.sync(redo.after, { source: redo.proposalId }); expect(state.getNode('a')?.x).toBe(2); expect(history.getStatus().canUndo).toBe(true);
  });
  it('cancels only the matching pending request and rejects stale tokens', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state); history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    let first!: symbol; let second!: symbol; history.undo(request => { first = request.proposalId; return 'defer'; });
    history.undo(request => { second = request.proposalId; return 'defer'; }); expect(first).not.toBe(second);
    expect(history.cancelPending(first)).toBe(false); expect(history.cancelPending(second)).toBe(true); expect(history.cancelPending(second)).toBe(false);
    expect(history.undo(() => 'accept')).toBe('committed');
  });
  it('does not confuse an unrelated sync with a matching graph value for an acknowledgement', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state); history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    let after!: ReturnType<typeof state.getSnapshot>; history.undo(request => { after = request.after; return 'defer'; });
    state.sync(after, { source: Symbol('other') }); expect(history.getStatus().canRedo).toBe(false); expect(history.getStatus().canUndo).toBe(false);
  });
  it('keeps committed history coherent if a later observer throws', () => {
    const state = createGraphState(initial()); const history = createWorkflowHistory(state); history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    let pending!: { proposalId: symbol; after: ReturnType<typeof state.getSnapshot> }; history.undo(request => { pending = request; return 'defer'; });
    const stop = state.subscribeChanges(() => { throw new Error('observer failed'); });
    expect(() => state.sync(pending.after, { source: pending.proposalId })).toThrow('observer failed'); stop();
    expect(state.getNode('a')?.x).toBe(0); expect(history.redo(() => 'accept')).toBe('committed');
  });
  it('invalidates the deferred operation if an earlier observer makes a reentrant graph edit', () => {
    const state = createGraphState(initial()); let active = false;
    state.subscribeChanges(event => { if (active && event.origin === 'sync') { active = false; state.updateNode('b', { x: 7 }); } });
    const history = createWorkflowHistory(state); history.begin(); state.updateNode('a', { x: 2 }); history.commit();
    let pending!: { proposalId: symbol; after: ReturnType<typeof state.getSnapshot> }; history.undo(request => { pending = request; return 'defer'; });
    active = true; state.sync(pending.after, { source: pending.proposalId }); expect(state.getNode('b')?.x).toBe(7); expect(history.getStatus().canRedo).toBe(false);
  });
});
