// Ported from the extension's `test/taskFlow/taskFlowProjection.spec.ts` ("resolves an edge site to its deepest
// visible ancestor"), with neutral names; the node and group queries pin the rest of the moved source.
import { describe, expect, it } from 'vitest';
import { createWorkflowNestedQueries, type WorkflowNestedGraph } from '../nested-graph-query.js';

interface Node { id: string; kind: 'card' | 'frame' | 'member'; parent?: string }
const queries = createWorkflowNestedQueries<Node>(node => node.kind === 'frame');

/** Counts how often the subgraphs are walked, to show the index is built once per graph. */
class CountingMap<K, V> extends Map<K, V> {
  walks = 0;
  override [Symbol.iterator]() { this.walks++; return super[Symbol.iterator](); }
}
const graphOf = (): WorkflowNestedGraph<Node> & { subflows: CountingMap<string, { nodes: Node[] }> } => ({
  nodes: [{ id: 'card', kind: 'card' }, { id: 'group', kind: 'card' }],
  subflows: new CountingMap([['group', { nodes: [
    { id: 'frame', kind: 'frame', parent: 'group' }, { id: 'step', kind: 'member', parent: 'frame' }, { id: 'loose', kind: 'member', parent: 'group' },
  ] }]]),
});

describe('nested graph queries', () => {
  it('resolves an edge site to its deepest drawn ancestor', () => {
    const graph = graphOf();
    expect(queries.edgeEnd(graph, 'group', 'step', new Set())).toBe('group');
    expect(queries.edgeEnd(graph, 'group', 'step', new Set(['group']))).toBe('frame');
    expect(queries.edgeEnd(graph, 'group', 'step', new Set(['group', 'frame']))).toBe('step');
    expect(queries.edgeEnd(graph, 'group', 'loose', new Set(['group']))).toBe('loose');
    expect(queries.edgeEnd(graph, 'group', 'frame', new Set(['group']))).toBe('frame');
  });

  it('keeps the end when there is no site, or the site belongs to another node or to no subgraph', () => {
    const graph = graphOf();
    expect(queries.edgeEnd(graph, 'group', undefined, new Set(['group']))).toBe('group');
    expect(queries.edgeEnd(graph, 'card', 'step', new Set(['card', 'group', 'frame']))).toBe('card');
    expect(queries.edgeEnd(graph, 'group', 'missing', new Set(['group']))).toBe('group');
  });

  it('finds only drawn nodes', () => {
    const graph = graphOf(); const ids = ['card', 'group', 'frame', 'step', 'loose', 'missing'];
    const drawn = (expanded: string[]) => ids.filter(id => queries.nodeById(graph, id, new Set(expanded)));
    expect(drawn([])).toEqual(['card', 'group']);
    expect(drawn(['group'])).toEqual(['card', 'group', 'frame', 'loose']);
    expect(drawn(['group', 'frame'])).toEqual(['card', 'group', 'frame', 'step', 'loose']);
    expect(drawn(['frame'])).toEqual(['card', 'group']);
    expect(queries.nodeById(graph, 'step', new Set(['group', 'frame']))).toBe(graph.subflows.get('group')!.nodes[1]);
  });

  it('knows which nodes can expand', () => {
    const graph = graphOf();
    expect(['card', 'group', 'frame', 'step', 'loose', 'missing'].filter(id => queries.isGroup(graph, id))).toEqual(['group', 'frame']);
  });

  it('indexes each graph once, on its first query', () => {
    const graph = graphOf();
    for (let round = 0; round < 50; round++) { queries.nodeById(graph, 'step', new Set(['group', 'frame'])); queries.edgeEnd(graph, 'group', 'step', new Set(['group'])); queries.isGroup(graph, 'frame'); }
    expect(graph.subflows.walks).toBe(1);
    const other = graphOf(); queries.isGroup(other, 'frame');
    expect([graph.subflows.walks, other.subflows.walks]).toEqual([1, 1]);
  });
});
