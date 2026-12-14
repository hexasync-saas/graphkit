import { expect, test } from 'vitest'
import { createLaneSpanIndex } from './lane-span-index.js'

test('finds strict overlapping spans in original insertion order after tree rotations', () => {
  const spans = [[10, 20], [0, 10], [5, 15], [5, 6], [-10, -5], [30, 40], [20, 30], [5, 5], [-0, 3], [50, 60], [-20, -10]] as const
  const index = createLaneSpanIndex()
  spans.forEach(([start, end], ordinal) => index.insert(start, end, ordinal))
  for (const [start, end] of [[-0, 5], [5, 5], [10, 20], [-10, -5], [40, 50], [100, 101]] as const) {
    const expected = spans.flatMap(([y0, y1], ordinal) => y0 < end && y1 > start ? [ordinal] : [])
    expect(index.overlap(start, end, 100)).toEqual(expected)
  }
})

test('requests a full scan for dense, invalid and nonfinite spans without restricting the input', () => {
  const index = createLaneSpanIndex()
  index.insert(0, 20, 0); index.insert(0, 20, 1); index.insert(0, 20, 2)
  expect(index.overlap(1, 2, 3)).toBeUndefined()
  expect(index.overlap(NaN, 2, 3)).toBeUndefined()
  expect(index.overlap(-Infinity, 2, 3)).toBeUndefined()
  index.insert(30, 20, 3)
  expect(index.overlap(1, 2, 4)).toBeUndefined()
})

test('matches inclusive overlap oracle throughout rotations and removals', () => {
  const index = createLaneSpanIndex();
  const spans = new Map<number, { low: number; high: number }>();
  const queries = [[-Number.MAX_VALUE, -1], [-1, 0], [-0, 0], [0, Number.MIN_VALUE], [1, Number.MAX_VALUE]] as const;
  const check = () => {
    for (const [low, high] of queries) {
      const expected = [...spans].filter(([, span]) => span.low <= high && span.high >= low).map(([id]) => id).sort((a, b) => a - b);
      expect(index.overlapInclusive(low, high)?.sort((a, b) => a - b)).toEqual(expected);
    }
  };
  for (let id = 0; id < 90; id++) {
    const low = (id * 37 % 19) - 9; const high = low + id % 5;
    index.insert(low, high, id); spans.set(id, { low, high }); check();
    if (id % 3 === 0 && id > 0) { const remove = id - 1; const old = spans.get(remove)!; index.remove(old.low, remove); spans.delete(remove); check(); }
  }
  for (const [id, span] of [...spans]) { index.remove(span.low, id); spans.delete(id); check(); }
  expect(index.overlapInclusive(NaN, 0)).toBeUndefined();
});
