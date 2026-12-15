import { expect, it } from 'vitest'
import { resolveWorkflowStacking } from '../stacking.js'
import { createWorkflowStackingProjection } from '../stacking-projection.js'

it('retains the complete stacking order and host overlay ranks for item-by-item commits', () => {
  const stack = resolveWorkflowStacking([{ id: 'parent' }, { id: 'child', parentId: 'parent', selected: true }, { id: 'other', zIndex: -3 }], [{ id: 'edge', source: 'child', target: 'other' }], { mode: 'auto' })
  const overlays = [-20, 4, 2000]; const projection = createWorkflowStackingProjection(stack, overlays)
  const levels = [...new Set([...stack.nodes.values(), ...stack.edges.values(), ...overlays])].sort((a, b) => a - b)
  for (const [id, level] of stack.nodes) expect(projection.nodeRank(id)).toBe(levels.indexOf(level) * 2 + 2)
  for (const [id, level] of stack.edges) expect(projection.edgeRank(id)).toBe(levels.indexOf(level) * 2 + 1)
  expect(projection.nodeRank('missing')).toBeUndefined(); expect(projection.edgeRank('missing')).toBeUndefined()
})
