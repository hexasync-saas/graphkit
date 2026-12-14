import { describe, expect, it } from 'vitest';
import { planWorkflowNodeNavigation, type WorkflowNavigationMemory } from '../keyboard-navigation.js';

const graph = { nodes: ['a', 'b', 'c', 'd'].map(id => ({ id })), edges: [{ source: 'a', target: 'b' }, { source: 'a', target: 'c' }, { source: 'b', target: 'd' }, { source: 'c', target: 'd' }] };

describe('keyboard graph navigation planner', () => {
  it('remembers the chosen branch across forward and backward moves without mutating input memory', () => {
    const initial: WorkflowNavigationMemory = { parent: new Map(), child: new Map() };
    const down = planWorkflowNodeNavigation(graph, 'a', 'next', initial); expect(down.nodeId).toBe('b'); expect(initial.child.size).toBe(0);
    const sibling = planWorkflowNodeNavigation(graph, 'b', 'nextSibling', down.memory); expect(sibling.nodeId).toBe('c');
    const join = planWorkflowNodeNavigation(graph, 'c', 'next', sibling.memory); expect(join.nodeId).toBe('d');
    const back = planWorkflowNodeNavigation(graph, 'd', 'previous', join.memory); expect(back.nodeId).toBe('c');
    const parent = planWorkflowNodeNavigation(graph, 'c', 'previous', back.memory); expect(parent.nodeId).toBe('a');
    expect(planWorkflowNodeNavigation(graph, 'a', 'next', parent.memory).nodeId).toBe('c');
    expect(planWorkflowNodeNavigation(graph, 'a', 'next', initial).nodeId).toBe('b');
  });
  it('cycles root and child siblings in graph edge order, ignoring duplicate and self edges', () => {
    const nodes = ['root2', 'root1', 'b', 'a'].map(id => ({ id }));
    const edges = [{ source: 'root1', target: 'b' }, { source: 'root1', target: 'b' }, { source: 'root1', target: 'a' }, { source: 'root2', target: 'b' }, { source: 'a', target: 'a' }];
    expect(planWorkflowNodeNavigation({ nodes, edges }, 'root2', 'nextSibling').nodeId).toBe('root1');
    expect(planWorkflowNodeNavigation({ nodes, edges }, 'root2', 'prevSibling').nodeId).toBe('root1');
    const fromParent = planWorkflowNodeNavigation({ nodes, edges }, 'root1', 'next');
    expect(fromParent.nodeId).toBe('b'); expect(planWorkflowNodeNavigation({ nodes, edges }, 'b', 'prevSibling', fromParent.memory).nodeId).toBe('a');
  });
  it('ignores hidden nodes, hidden edges and dangling endpoints and falls back from stale branch memory', () => {
    const old = planWorkflowNodeNavigation(graph, 'c', 'previous');
    const changed = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c', hidden: true }], edges: [{ source: 'a', target: 'missing' }, { source: 'a', target: 'c' }, { source: 'a', target: 'b', hidden: true }] };
    expect(planWorkflowNodeNavigation(changed, 'a', 'next', old.memory).nodeId).toBeNull();
    const visible = { ...changed, edges: [...changed.edges, { source: 'a', target: 'b' }] };
    expect(planWorkflowNodeNavigation(visible, 'a', 'next', old.memory).nodeId).toBe('b');
    expect(planWorkflowNodeNavigation(visible, 'c', 'previous', old.memory, 'b').nodeId).toBe('b');
  });
  it('uses entry or first node for missing current and returns null for empty or isolated moves', () => {
    expect(planWorkflowNodeNavigation(graph, null, 'next', undefined, 'c').nodeId).toBe('c');
    expect(planWorkflowNodeNavigation(graph, 'missing', 'previous', undefined, 'missing').nodeId).toBe('a');
    expect(planWorkflowNodeNavigation({ nodes: [], edges: [] }, null, 'next').nodeId).toBeNull();
    expect(planWorkflowNodeNavigation({ nodes: [{ id: 'x' }], edges: [{ source: 'x', target: 'x' }] }, 'x', 'nextSibling').nodeId).toBeNull();
  });
  it('allows cyclic traversal without recursion and rejects unknown actions', () => {
    const cycle = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }] };
    const first = planWorkflowNodeNavigation(cycle, 'a', 'next'); expect(first.nodeId).toBe('b'); expect(planWorkflowNodeNavigation(cycle, 'b', 'next', first.memory).nodeId).toBe('a');
    expect(() => planWorkflowNodeNavigation(cycle, 'a', 'invalid' as never)).toThrow(TypeError);
  });
});
