import { describe, expect, test } from 'vitest'
import { loopEdges, searchNodes, type NodeTrace, traceNodes } from '../graph-query.js'

/** Nodes from ids, edges from `"A>B"` strings; an edge's id is its string. */
function graph(ids: string, arrows: string[]) {
  const nodes = ids.split('').map((id) => ({ id }))
  const edges = arrows.map((a) => {
    const [source, target] = a.split('>') as [string, string]
    return { id: a, source, target }
  })
  return { nodes, edges }
}

const sorted = (s: ReadonlySet<string>) => [...s].sort()
const shape = (t: NodeTrace | null) => t && { nodes: sorted(t.nodes), edges: sorted(t.edges) }

describe('loopEdges (story 3.1 condition 1)', () => {
  test('A→B→C with C→B: the loop is C→B', () => {
    const { nodes, edges } = graph('ABC', ['A>B', 'B>C', 'C>B'])
    expect(sorted(loopEdges(nodes, edges))).toEqual(['C>B'])
  })

  test('an entry defined after the nodes it leads to gives the same set as when defined first', () => {
    const { nodes, edges } = graph('ABC', ['A>B', 'B>C', 'C>B'])
    const entryLast = [...nodes.slice(1), nodes[0]!]
    expect(sorted(loopEdges(entryLast, edges))).toEqual(['C>B'])
  })

  // Post-implementation QA (main thread): with B, C, A the first node's walk finds the same loop, so a walk rooted at
  // the first node passed the test above. Defined C, A, B, a walk from C would mark B→C; from the entry A it is C→B.
  test('the walk starts at the entry, not at the first node defined', () => {
    const { nodes, edges } = graph('CAB', ['A>B', 'B>C', 'C>B'])
    expect(sorted(loopEdges(nodes, edges))).toEqual(['C>B'])
  })
})

describe('numeric depth (story 3.1 condition 3)', () => {
  const chain = graph('ABCD', ['A>B', 'B>C', 'C>D'])

  test('B, both, 1 → {A, B, C}, {A→B, B→C}', () => {
    expect(shape(traceNodes(chain.nodes, chain.edges, 'B', { direction: 'both', depth: 1 }))).toEqual({
      nodes: ['A', 'B', 'C'],
      edges: ['A>B', 'B>C'],
    })
  })

  test('B, out, 2 → {B, C, D}', () => {
    expect(sorted(traceNodes(chain.nodes, chain.edges, 'B', { direction: 'out', depth: 2 })!.nodes)).toEqual([
      'B',
      'C',
      'D',
    ])
  })

  test('a numeric depth follows a loop edge: C, out, 1 on A→B→C, C→B includes C→B and B', () => {
    const { nodes, edges } = graph('ABC', ['A>B', 'B>C', 'C>B'])
    expect(shape(traceNodes(nodes, edges, 'C', { direction: 'out', depth: 1 }))).toEqual({
      nodes: ['B', 'C'],
      edges: ['C>B'],
    })
  })
})

describe("'all' and loops (story 3.1 condition 4)", () => {
  const { nodes, edges } = graph('ABC', ['A>B', 'B>C', 'C>B'])

  test("A, out, 'all' follows no loop edge", () => {
    expect(sorted(traceNodes(nodes, edges, 'A', { direction: 'out', depth: 'all' })!.edges)).toEqual(['A>B', 'B>C'])
  })

  test("C, in, 'all' keeps the loop edge touching C", () => {
    expect(sorted(traceNodes(nodes, edges, 'C', { direction: 'in', depth: 'all' })!.edges)).toEqual([
      'A>B',
      'B>C',
      'C>B',
    ])
  })

  test('a self-loop on the traced node is in its trace for every depth', () => {
    const g = graph('AB', ['A>B', 'B>B'])
    for (const direction of ['in', 'out', 'both'] as const) {
      for (const depth of [1, 3, 'all'] as const) {
        expect(traceNodes(g.nodes, g.edges, 'B', { direction, depth })!.edges.has('B>B')).toBe(true)
      }
    }
  })
})

describe('unknown node and depth floor (story 3.1 condition 5)', () => {
  const chain = graph('ABCD', ['A>B', 'B>C', 'C>D'])

  test('an unknown node gives null', () => {
    expect(traceNodes(chain.nodes, chain.edges, 'Z', { direction: 'both', depth: 1 })).toBeNull()
  })

  test('a depth of 0, −3, 1.7 or NaN traces as 1', () => {
    const one = shape(traceNodes(chain.nodes, chain.edges, 'B', { direction: 'both', depth: 1 }))
    expect(one).toEqual({ nodes: ['A', 'B', 'C'], edges: ['A>B', 'B>C'] })
    for (const depth of [0, -3, 1.7, Number.NaN]) {
      expect(shape(traceNodes(chain.nodes, chain.edges, 'B', { direction: 'both', depth }))).toEqual(one)
    }
  })
})


describe('searchNodes', () => {
  test('returns every match in ranked, stable and case-insensitive order', () => {
    const nodes = [{ id: 'x-ab', label: '' }, { id: 'AB-1', label: '' }, { id: 'other', label: 'Ab' }, ...Array.from({ length: 20 }, (_, i) => ({ id: `ab-${i}`, label: '' }))]
    const result = searchNodes(nodes, '  aB ', { text: (node) => node.label })
    expect(result).toHaveLength(nodes.length)
    expect(result[0]?.id).toBe('AB-1')
    expect(result.at(-2)?.id).toBe('x-ab')
    expect(result.at(-1)?.id).toBe('other')
    expect(searchNodes(nodes, '')).toEqual(nodes)
    expect(searchNodes(nodes, 'none')).toEqual([])
  })
})

test('retains observable second adjacency reads for an all-depth trace with host accessors', () => {
  let reads = 0;
  const edge = { id: 'ab', get source() { if (++reads === 2) throw new Error('second adjacency read'); return 'a'; }, target: 'b' };
  expect(() => traceNodes([{ id: 'a' }, { id: 'b' }], [edge], 'a', { direction: 'out', depth: 'all' })).toThrow('second adjacency read');
  expect(reads).toBe(2);
});


test('snapshot trace preserves cycle, parallel-edge, disconnected and invalid-edge results', async () => {
  const { traceNodesFromSafeSnapshot } = await import('../graph-query.js');
  const nodes = ['a','b','c','d'].map(id => ({id}));
  const edges = [
    {id:'ab1',source:'a',target:'b'}, {id:'ab2',source:'a',target:'b'},
    {id:'bc',source:'b',target:'c'}, {id:'ca',source:'c',target:'a'},
    {id:'cc',source:'c',target:'c'}, {id:'dd',source:'d',target:'d'},
    {id:'invalid',source:'a',target:'missing'},
  ];
  for (const node of nodes) for (const direction of ['in','out','both'] as const) for (const depth of [1,2,'all'] as const) {
    expect(shape(traceNodesFromSafeSnapshot(nodes, edges, node.id, {direction,depth})))
      .toEqual(shape(traceNodes(nodes, edges, node.id, {direction,depth})));
  }
});
