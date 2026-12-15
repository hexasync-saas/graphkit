import { expect, it } from 'vitest';
import { createGraphState, type GraphStateSnapshot } from '../graph-state.js';

type Node = { id: string; label: string; data: Map<string, unknown> };
type Edge = { id: string; source: string; target: string; data: Map<string, unknown> };

it('keeps private proposals, validation views and event listeners isolated while preserving cyclic cross-record aliases', () => {
  const shared = new Map<string, unknown>(); shared.set('self', shared); const graph = { nodes: [{ id: 'a', label: 'A', data: shared }, { id: 'b', label: 'B', data: shared }], edges: [{ id: 'ab', source: 'a', target: 'b', data: shared }] };
  let validations = 0; let retained: GraphStateSnapshot<Node, Edge> | undefined; const calls: string[] = [];
  const state = createGraphState<Node, Edge>(graph, {
    validate(view) { validations++; view.nodes[0]!.data.set('validator', true); },
    onChange(snapshot) { retained = snapshot; snapshot.nodes[0]!.data.set('proposal', true); },
  });
  state.subscribeChanges(event => { calls.push(event.after.nodes[0]!.label); event.after.nodes[0]!.data.set('first-listener', true); });
  state.subscribeChanges(event => { expect(event.after.nodes[0]!.data.has('first-listener')).toBe(false); });
  state.updateNode('a', { label: 'Updated' });
  expect(validations).toBe(3); expect(calls).toEqual(['Updated']); retained!.nodes[0]!.data.set('late', true);
  const result = state.getSnapshot(); const map = result.nodes[0]!.data;
  expect(map).toBe(result.nodes[1]!.data); expect(map).toBe(result.edges[0]!.data); expect(map.get('self')).toBe(map);
  for (const key of ['validator', 'proposal', 'late', 'first-listener']) expect(map.has(key)).toBe(false);
  expect(shared.has('late')).toBe(false); state.destroy();
});

it('does not retain public batch drafts or accept stale controlled and reentrant proposals', () => {
  const data = new Map<string, unknown>([['value', 1]]); let draft: GraphStateSnapshot<Node, Edge> | undefined;
  const graph = { nodes: [{ id: 'a', label: 'A', data }], edges: [] as Edge[] }; const local = createGraphState<Node, Edge>(graph);
  local.batch(value => { draft = value; value.nodes[0]!.label = 'B'; }); draft!.nodes[0]!.data.set('later', true); expect(local.getNode('a')!.data.has('later')).toBe(false);
  let controlled!: ReturnType<typeof createGraphState<Node, Edge>>; controlled = createGraphState<Node, Edge>(graph, { controlled: { nodes: true }, onChange(proposal) { controlled.sync({ ...proposal, nodes: [{ ...proposal.nodes[0]!, label: 'Host' }] }); } });
  controlled.updateNode('a', { label: 'Proposed' }); expect(controlled.getNode('a')!.label).toBe('Host');
  const events: string[] = []; let nested = false; local.subscribeChanges(event => { events.push(event.after.nodes[0]!.label); if (!nested) { nested = true; local.updateNode('a', { label: 'D' }); } });
  local.updateNode('a', { label: 'C' }); expect(events).toEqual(['C', 'D']); expect(local.getNode('a')!.label).toBe('D'); local.destroy(); controlled.destroy();
});
