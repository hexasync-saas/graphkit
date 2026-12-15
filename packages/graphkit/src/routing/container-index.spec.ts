import { expect, test } from 'vitest'
import { createWorkflowContainerIndex } from './container-index.js'
import { containerOf } from './hierarchy.js'

test('matches the router hierarchy for every pair including self, roots and missing endpoints', () => {
  const parents = new Map([['a', 'root'], ['b', 'root'], ['deep', 'a'], ['deeper', 'deep'], ['other', 'other-root']])
  const ids = ['root', 'a', 'b', 'deep', 'deeper', 'other', 'other-root', 'missing', 'missing2']
  const find = createWorkflowContainerIndex(parents, ids)!
  for (const source of ids) for (const target of ids) expect(find(source, target), `${source} -> ${target}`).toBe(containerOf(parents, source, target))
})

test('rejects cyclic parent snapshots for full-pass fallback', () => {
  expect(createWorkflowContainerIndex(new Map([['a', 'b'], ['b', 'a']]), ['a'])).toBeUndefined()
  expect(createWorkflowContainerIndex(new Map([['a', 'a']]), ['a'])).toBeUndefined()
})
