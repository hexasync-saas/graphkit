import { expect, it } from 'vitest'
import { createWorkflowOverflowDirtySet } from '../overflow-dirty-set.js'

it('coalesces changed nodes, while a full invalidation dominates a pending batch', () => {
  const dirty = createWorkflowOverflowDirtySet()
  dirty.invalidate(['a', 'b']); dirty.invalidate(['b', 'c'])
  expect(dirty.take()).toEqual(['a', 'b', 'c'])
  dirty.invalidate(['a']); dirty.invalidateAll(); dirty.invalidate(['c'])
  expect(dirty.take()).toBeUndefined()
  dirty.invalidate(['later']); expect(dirty.take()).toEqual(['later'])
  dirty.invalidateAll(); dirty.clear(); expect(dirty.take()).toEqual([])
})
