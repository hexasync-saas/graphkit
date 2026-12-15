import { describe, expect, it } from 'vitest';
import { createGraphState, type GraphState } from '../graph-state.js';

const graph = () => ({ nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 0, y: 0 } }], edges: [] });
type TestNode = ReturnType<typeof graph>['nodes'][number];
type TestEdge = { id: string; source: string; target: string };

describe.each(['uncontrolled', 'controlled'] as const)('validation lifecycle: %s', mode => {
  it('does not publish a draft or report success when validation destroys the state', () => {
    let calls = 0; let state!: GraphState<TestNode, TestEdge>;
    const target = mode === 'uncontrolled' ? 3 : 2;
    state = createGraphState<TestNode, TestEdge>(graph(), { controlled: mode === 'controlled' ? { nodes: true, edges: true } : undefined, validate() { if (++calls === target) state.destroy(); } });
    const events: unknown[] = []; state.subscribeChanges(event => events.push(event));
    const update = () => mode === 'uncontrolled' ? state.updateNode('a', { position: { x: 42, y: 0 } }) : state.sync({ ...graph(), nodes: [{ ...graph().nodes[0]!, position: { x: 42, y: 0 } }, graph().nodes[1]!] });
    expect(update).toThrow(/destroyed/i); expect(state.getSnapshot().nodes[0]!.position.x).toBe(0); expect(events).toEqual([]);
  });
  it('preserves a nested committed update when validation changes the graph', () => {
    let calls = 0; let state!: GraphState<TestNode, TestEdge>;
    const target = mode === 'uncontrolled' ? 3 : 2;
    state = createGraphState<TestNode, TestEdge>(graph(), { controlled: mode === 'controlled' ? { nodes: true, edges: true } : undefined, validate() {
      if (++calls === target) {
        if (mode === 'uncontrolled') state.updateNode('b', { position: { x: 99, y: 0 } });
        else state.sync({ ...graph(), nodes: [graph().nodes[0]!, { ...graph().nodes[1]!, position: { x: 99, y: 0 } }] });
      }
    } });
    const update = () => mode === 'uncontrolled' ? state.updateNode('a', { position: { x: 42, y: 0 } }) : state.sync({ ...graph(), nodes: [{ ...graph().nodes[0]!, position: { x: 42, y: 0 } }, graph().nodes[1]!] });
    expect(update).toThrow(/changed/i); expect(state.getSnapshot().nodes.map(node => node.position.x)).toEqual([0, 99]); state.destroy();
  });
});

it('preserves a nested update during draft validation and accepts a later independent update', () => {
  let calls = 0; let state!: GraphState<TestNode, TestEdge>;
  state = createGraphState<TestNode, TestEdge>(graph(), { validate() { if (++calls === 2) state.updateNode('b', { position: { x: 99, y: 0 } }); } });
  expect(() => state.updateNode('a', { position: { x: 42, y: 0 } })).toThrow(/changed/i);
  expect(state.getSnapshot().nodes.map(node => node.position.x)).toEqual([0, 99]);
  state.updateNode('a', { position: { x: 42, y: 0 } });
  expect(state.getSnapshot().nodes.map(node => node.position.x)).toEqual([42, 99]); state.destroy();
});
