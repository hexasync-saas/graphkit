import { describe, expect, test } from 'vitest'
import type { JumpEdge as GraphEdge } from '../jump-links.js'
type EdgeVariant = 'default' | 'failure'
import { mainArrows } from '../jump-links.js'

const nodes = (...ids: string[]) => ids.map((id) => ({ id }))

const edge = (source: string, target: string, variant: EdgeVariant = 'default'): GraphEdge => ({
  id: `${source}->${target}${variant === 'failure' ? ':failure' : ''}`,
  source,
  target,
  variant,
})

const sorted = (set: ReadonlySet<string>) => [...set].sort()

/** For every node, the node reached by following main arrows backwards until there is none. */
function chainEnds(ids: readonly string[], edges: readonly GraphEdge[], main: ReadonlySet<string>): Set<string> {
  const into = new Map(edges.filter((e) => main.has(e.id)).map((e) => [e.target, e.source]))
  const ends = new Set<string>()
  for (const id of ids) {
    let at = id
    // More steps than nodes means the main arrows loop.
    for (let steps = 0; into.has(at) && steps <= ids.length; steps++) at = into.get(at)!
    ends.add(into.has(at) ? `loop at ${at}` : at)
  }
  return ends
}

describe('mainArrows (story 7.2)', () => {
  test('single and none — 8 (a): only incoming edge, roots, a self-loop and a ghost edge', () => {
    // A has no incoming edge: a root. D's only incoming edge is A->D. B and C form a cycle that only S can join.
    // S's own incoming edges are a self-loop and one from an unknown node: neither counts, so S is a root and S->B
    // joins the cycle. Were either counted, S would not be a root, nothing would reach the cycle, and B — first in
    // definition order — would become a root instead, so S->B would not be a main arrow.
    const edges = [
      edge('A', 'D'),
      edge('B', 'C'),
      edge('C', 'B'),
      edge('S', 'S'),
      edge('ghost', 'S', 'failure'),
      edge('S', 'B'),
    ]
    const main = mainArrows(nodes('A', 'B', 'C', 'S', 'D'), edges)
    expect(sorted(main)).toEqual(['A->D', 'B->C', 'S->B'])
  })

  test('fan-in — 8 (b): closest non-failure in definition order, first listed on a tie; failure only when all are', () => {
    // n3 has 4 incoming edges: n2's failure edge is the closest (1) but loses; n5 and n1 tie at 2, n5 listed first;
    // n0 is listed first of all but is the farthest (3). n6 has only failure edges: n1's listed first (5 apart),
    // n4's closer (2 apart). Every source is reached from n0 without n3 or n6, so preference alone decides.
    const edges = [
      edge('n0', 'n1'),
      edge('n1', 'n2'),
      edge('n2', 'n4'),
      edge('n4', 'n5'),
      edge('n0', 'n3'),
      edge('n2', 'n3', 'failure'),
      edge('n5', 'n3'),
      edge('n1', 'n3'),
      edge('n1', 'n6', 'failure'),
      edge('n4', 'n6', 'failure'),
    ]
    const main = mainArrows(nodes('n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6'), edges)
    expect(sorted(main)).toEqual(['n0->n1', 'n1->n2', 'n2->n4', 'n4->n5', 'n4->n6:failure', 'n5->n3'])
  })

  test('cut-off cycle — 8 (c): repaired by the per-node best edge from a reached node', () => {
    // R's only incoming edge comes from the later Y, and Y prefers X->Y (2 apart) over A->Y (4): R, X, Y form a cycle
    // cut off from S. Of the edges into it from reached nodes, Y's best is A->Y — B->Y is closer (1) but a failure.
    const ids = ['S', 'A', 'R', 'X', 'B', 'Y']
    const edges = [
      edge('S', 'A'),
      edge('A', 'B'),
      edge('R', 'X'),
      edge('X', 'Y'),
      edge('Y', 'R'),
      edge('A', 'Y'),
      edge('B', 'Y', 'failure'),
    ]
    const main = mainArrows(nodes(...ids), edges)
    expect(sorted(main)).toEqual(['A->B', 'A->Y', 'R->X', 'S->A', 'Y->R'])
    expect(chainEnds(ids, edges, main)).toEqual(new Set(['S']))
  })

  test('repair tie — two cut-off nodes at the same span: the one earlier in definition order is joined first', () => {
    // S is the only root and prefers nothing; A and B prefer each other. The repair can join A or B from S at span 1
    // each. A is earlier, so S->A joins first and A->B follows. Joining the later target would give {S->B, B->A}
    // (post-impl QA P-7.2-1, injection 12).
    const edges = [edge('A', 'B'), edge('B', 'A'), edge('S', 'A', 'failure'), edge('S', 'B', 'failure')]
    expect(sorted(mainArrows(nodes('A', 'S', 'B'), edges))).toEqual(['A->B', 'S->A:failure'])
  })

  test('an overlay is never a main arrow: the laid-out edge into its target is', () => {
    const edges = [edge('a', 't'), { ...edge('x', 't'), layout: false }]
    // x → t is closer in definition order, so it would win the fan-in if it counted.
    expect(sorted(mainArrows(nodes('a', 'x', 't'), edges))).toEqual(['a->t'])
  })
})
