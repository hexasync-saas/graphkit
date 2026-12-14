import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowSourceChangesDispatcher, type SourceNodeChange } from '../source-changes.js';

type Node = { id: string; selected?: boolean; data?: { n: number } };
type Edge = { id: string; source: string; target: string; selected?: boolean };
const graph = () => ({ nodes: [{ id: 'a', data: { n: 1 } }] as Node[], edges: [] as Edge[] });

it('delivers the supplied ordering once, independently of graph proposals', () => {
  const state = createGraphState<Node, Edge>(graph(), { controlled: { nodes: true } });
  const events: string[] = [];
  state.subscribeProposals(event => events.push(`proposal:${event.changes[0]?.type}`));
  const dispatcher = createWorkflowSourceChangesDispatcher(state, { managed: { nodes: true }, onNodesChange: changes => {
    events.push(changes.map(change => change.type).join(','));
    (changes[0] as { data: { n: number } }).data.n = 99;
  } });
  const input: SourceNodeChange<Node>[] = [{ id: 'a', type: 'data', data: { n: 2 } }, { id: 'a', type: 'select', selected: true }];
  expect(dispatcher.dispatchNodes(input)).toBe('apply-requested');
  expect(events).toEqual(['data,select', 'proposal:replace']);
  expect((input[0] as { data: { n: number } }).data.n).toBe(2);
  expect(state.getNode('a')).toEqual({ id: 'a', data: { n: 1 } });
});

it('does not auto-apply unmanaged dispatch or claim accepted commits', () => {
  const state = createGraphState<Node, Edge>(graph(), { onChange: () => false });
  const events: string[] = [];
  const change: SourceNodeChange<Node> = { id: 'a', type: 'select', selected: true };
  const unmanaged = createWorkflowSourceChangesDispatcher(state, { onNodesChange: () => events.push('input') });
  expect(unmanaged.dispatchNodes([change])).toBe('dispatched');
  expect(state.getNode('a')?.selected).toBeUndefined();
  const managed = createWorkflowSourceChangesDispatcher(state, { managed: { nodes: true }, onNodesChange: () => events.push('input') });
  expect(managed.dispatchNodes([change])).toBe('apply-requested');
  expect(state.getNode('a')?.selected).toBeUndefined();
  expect(events).toEqual(['input', 'input']);
});

it('does not apply stale input after host sync or reentrant iteration', () => {
  const state = createGraphState<Node, Edge>(graph());
  const dispatcher = createWorkflowSourceChangesDispatcher(state, { managed: { nodes: true }, onNodesChange: () => {
    state.sync({ ...graph(), nodes: [{ id: 'a', selected: true }] });
  } });
  expect(dispatcher.dispatchNodes([{ id: 'a', type: 'select', selected: false }])).toBe('superseded');
  expect(state.getNode('a')?.selected).toBe(true);
  const second = createWorkflowSourceChangesDispatcher(state, { managed: { nodes: true } });
  function* changes(): Iterable<SourceNodeChange<Node>> {
    state.sync(graph()); yield { id: 'a', type: 'select', selected: true };
  }
  expect(second.dispatchNodes(changes())).toBe('superseded');
  expect(state.getNode('a')?.selected).toBeUndefined();
});

it('guards nested dispatch, releases guard on error and respects disposal', () => {
  const state = createGraphState<Node, Edge>(graph());
  let nested = true;
  const dispatcher = createWorkflowSourceChangesDispatcher(state, { onNodesChange: () => {
    if (nested) { nested = false; dispatcher.dispatchEdges([]); }
  } });
  expect(() => dispatcher.dispatchNodes([])).toThrow('already in progress');
  expect(dispatcher.dispatchNodes([])).toBe('dispatched');
  state.destroy();
  expect(() => dispatcher.dispatchNodes([])).toThrow();
  const other = createGraphState<Node, Edge>(graph());
  const destroyDuringInput = createWorkflowSourceChangesDispatcher(other, { onNodesChange: () => other.destroy() });
  expect(() => destroyDuringInput.dispatchNodes([])).toThrow();
});

it('uses committed revision for reentrancy without cloning a graph just to compare it', () => {
  const state=createGraphState<Node,Edge>(graph());const snapshot=vi.spyOn(state,'getSnapshot');const dispatcher=createWorkflowSourceChangesDispatcher(state,{onNodesChange:()=>{}});
  expect(dispatcher.dispatchNodes([{id:'a',type:'select',selected:true}])).toBe('dispatched');expect(snapshot).not.toHaveBeenCalled();
  const same=createWorkflowSourceChangesDispatcher(state,{managed:{nodes:true},onNodesChange:()=>state.sync(graph())});expect(same.dispatchNodes([{id:'a',type:'select',selected:true}])).toBe('superseded');expect(state.getNode('a')?.selected).toBeUndefined();state.destroy();
});

it('retains snapshot-based detection for host GraphState implementations without revisions', () => {
  const state=createGraphState<Node,Edge>(graph());const legacy={...state,getRevision:undefined};const dispatcher=createWorkflowSourceChangesDispatcher(legacy,{managed:{nodes:true},onNodesChange:()=>state.sync({...graph(),nodes:[{id:'a',selected:true}]})});
  expect(dispatcher.dispatchNodes([{id:'a',type:'select',selected:false}])).toBe('superseded');expect(state.getNode('a')?.selected).toBe(true);state.destroy();
});

it('dispatches source removal using supplied edge deletability, preserving source grouping', () => {
  const state = createGraphState({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'one', source: 'a', target: 'b', deletable: false }, { id: 'two', source: 'a', target: 'b', deletable: true }] });
  const calls: unknown[] = [];
  const dispatcher = createWorkflowSourceChangesDispatcher(state, { managed: { edges: true }, onEdgesChange: changes => calls.push(changes) });
  dispatcher.removeEdges([{ id: 'one', deletable: true }, 'two', { id: 'one', deletable: true }, { id: 'absent', deletable: true }]);
  expect(calls).toEqual([[{ id: 'one', type: 'remove' }, { id: 'one', type: 'remove' }, { id: 'two', type: 'remove' }, { id: 'absent', type: 'remove' }]]);
  expect(state.getSnapshot().edges).toEqual([]);
  state.destroy();
});

it('preserves controlled ownership and source default when removing edges', () => {
  const state = createGraphState({ nodes: [], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { controlled: { edges: true } });
  const calls: unknown[] = [];
  const dispatch = createWorkflowSourceChangesDispatcher(state, { managed: { edges: true }, defaultEdgeDeletable: false, onEdgesChange: changes => calls.push(changes) });
  expect(dispatch.removeEdges('e')).toBe('unchanged');
  expect(dispatch.removeEdges({ id: 'e', deletable: true })).toBe('apply-requested');
  expect(state.getSnapshot().edges).toHaveLength(1);
  expect(calls).toHaveLength(1);
  state.destroy();
});

it('does not dispatch an updater result after a reentrant state change', () => {
  const state = createGraphState<{ id: string }, { id: string; source: string; target: string }>({ nodes: [], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  const onEdgesChange = vi.fn();
  const dispatch = createWorkflowSourceChangesDispatcher(state, { onEdgesChange });
  expect(dispatch.removeEdges(() => { state.addNode({ id: 'new' }); return 'e'; })).toBe('superseded');
  expect(onEdgesChange).not.toHaveBeenCalled();
  state.destroy();
});
