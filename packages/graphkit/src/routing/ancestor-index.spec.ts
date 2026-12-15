import { expect, it } from 'vitest'
import { ancestorIn, containerOf } from './hierarchy.js'
import { obstacleSets } from './route-edges.js'
import type { Rect } from './types.js'

function reference(boxes: readonly Rect[], byId: ReadonlyMap<string, Rect>) {
  const parents = new Map<string, string>()
  for (const r of boxes) if (r.parent !== undefined && byId.has(r.parent)) parents.set(r.id, r.parent)
  if (!parents.size) return (_source: string, _target: string) => ({ boxes, container: undefined })
  const siblings = new Map<string | undefined, Rect[]>()
  for (const box of boxes) { const key = parents.get(box.id); const list = siblings.get(key) ?? []; list.push(box); siblings.set(key, list) }
  return (source: string, target: string) => {
    const container = containerOf(parents, source, target)
    const held = new Map<string, Rect>()
    for (const end of [source, target]) { const holder = ancestorIn(parents, end, container); if (holder !== undefined && holder !== end) held.set(holder, byId.get(end)!) }
    const list = siblings.get(container) ?? []
    return { container, boxes: held.size ? list.map(box => held.get(box.id) ?? box) : list }
  }
}

it('matches the original containment algorithm for all directed pairs in a mixed forest', () => {
  const parents: Array<string | undefined> = [undefined, '0', '1', '2', '1', '4', '0', undefined, '7', '8', 'missing', '10']
  const boxes = parents.map((parent, id) => ({ id: String(id), x: id * 20, y: id * 10, w: 10, h: 10, ...(parent === undefined ? {} : { parent }) }))
  const byId = new Map(boxes.map(box => [box.id, box])); const actual = obstacleSets(boxes, byId); const expected = reference(boxes, byId)
  for (const source of boxes) for (const target of boxes) {
    expect(actual(source.id, target.id)).toEqual(expected(source.id, target.id))
    expect(actual(source.id, target.id)).toEqual(expected(source.id, target.id))
  }
  expect(actual('absent', '3')).toEqual(expected('absent', '3'))
})

it('keeps the parent snapshot while public byId and node objects change between requests', () => {
  const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'b', parent: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'c', parent: 'b', x: 0, y: 0, w: 1, h: 1 }, { id: 'd', x: 0, y: 0, w: 1, h: 1 }]
  const byId = new Map(boxes.map(box => [box.id, box])); const actual = obstacleSets(boxes, byId); const expected = reference(boxes, byId)
  boxes[2]!.parent = 'd'; byId.set('c', { ...boxes[2]!, x: 7 })
  expect(actual('c', 'd')).toEqual(expected('c', 'd'))
  expect(actual('a', 'c')).toEqual(expected('a', 'c'))
})

it('retains self-loop behavior for a cyclic host hierarchy without traversing the cycle', () => {
  const boxes: Rect[] = [{ id: 'a', parent: 'b', x: 0, y: 0, w: 1, h: 1 }, { id: 'b', parent: 'a', x: 1, y: 0, w: 1, h: 1 }]
  const byId = new Map(boxes.map(box => [box.id, box]))
  expect(obstacleSets(boxes, byId)('a', 'a')).toEqual(reference(boxes, byId)('a', 'a'))
})

it('keeps holder lookup order and host mutations observable between endpoints', () => {
  const make = () => {
    const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'b', parent: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'c', parent: 'b', x: 0, y: 0, w: 1, h: 1 }, { id: 'd', x: 0, y: 0, w: 1, h: 1 }, { id: 'e', parent: 'd', x: 0, y: 0, w: 1, h: 1 }, { id: 'f', parent: 'e', x: 0, y: 0, w: 1, h: 1 }]
    const reads: string[] = []
    class ObservedMap extends Map<string, Rect> {
      override get(id: string) { reads.push(id); if (id === 'c') super.set('f', { ...super.get('f')!, x: 9 }); return super.get(id) }
    }
    return { boxes, byId: new ObservedMap(boxes.map(box => [box.id, box])), reads }
  }
  const first = make(); const second = make()
  const actual = obstacleSets(first.boxes, first.byId); const expected = reference(second.boxes, second.byId)
  expect(actual('c', 'f')).toEqual(expected('c', 'f'))
  expect(first.reads).toEqual(second.reads)
})
