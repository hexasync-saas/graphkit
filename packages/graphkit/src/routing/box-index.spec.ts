import { expect, it } from 'vitest';
import { seeded } from '../__tests__/routing-graphs.js';
import { createBoxIndex, type BoxBounds } from './box-index.js';
import { bezierAt } from './geometry.js';
import { measureRoutingWork } from './routing-work.js';
import type { Point } from './types.js';

/** Reads of the plain search that stops at the fifth box, at most: a few children on each level. */
const STOPPED_SEARCH = 8 * 5;

const boxesOf = (random: () => number, count: number, scale: number): BoxBounds[] => Array.from({ length: count }, () => {
  const x0 = (random() - 0.5) * scale; const y0 = (random() - 0.5) * scale;
  return { x0, y0, x1: x0 + random() * scale / 8, y1: y0 + random() * scale / 8 };
});

it('returns every box whose bounds meet the search bounds, in input order', () => {
  for (let seed = 0; seed < 60; seed++) {
    const random = seeded(seed); const boxes = boxesOf(random, seed * 3, 1000); const index = createBoxIndex(boxes);
    const line: Point[] = Array.from({ length: 2 }, () => ({ x: (random() - 0.5) * 1000, y: (random() - 0.5) * 1000 }));
    const [x0, x1] = [line[0]!.x, line[1]!.x].sort((a, b) => a - b) as [number, number]; const [y0, y1] = [line[0]!.y, line[1]!.y].sort((a, b) => a - b) as [number, number];
    expect(index.searchBounds([line])).toEqual(boxes.flatMap((box, i) => box.x0 <= x1 && box.x1 >= x0 && box.y0 <= y1 && box.y1 >= y0 ? [i] : []));
  }
});

it('never loses a box that a line or curve passes through, at ordinary and extreme scales', () => {
  let narrowed = 0;
  for (let seed = 0; seed < 120; seed++) {
    const random = seeded(seed); const scale = [1e-6, 1000, 1e9, 2 ** 40, 1e15][seed % 5]!;
    const boxes = boxesOf(random, 40, scale); const index = createBoxIndex(boxes);
    const points = Array.from({ length: 2 + seed % 3 }, () => ({ x: (random() - 0.5) * scale, y: (random() - 0.5) * scale }));
    const found = index.searchPaths([points]); const wide = index.searchBounds([points]);
    expect(found).toEqual([...found].sort((a, b) => a - b));
    expect(wide).toEqual(expect.arrayContaining(found));
    narrowed += wide.length - found.length;
    const [a, b, c, d] = points as [Point, Point, Point?, Point?];
    for (let i = 0; i <= 200; i++) {
      const t = i / 200; const between = (p: Point, q: Point) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      const at = d ? bezierAt(a, b, c!, d, t) : c ? between(between(a, b), between(b, c)) : between(a, b);
      boxes.forEach((box, ordinal) => { if (at.x > box.x0 && at.x < box.x1 && at.y > box.y0 && at.y < box.y1) expect(found).toContain(ordinal); });
    }
  }
  expect(narrowed).toBeGreaterThan(0);
});

it('finds nothing in an empty list and reads at most every node and box when all boxes overlap', () => {
  expect(createBoxIndex([]).searchBounds([[{ x: 0, y: 0 }]])).toEqual([]);
  const boxes = Array.from({ length: 1000 }, (_, i) => ({ x0: -i, y0: -i, x1: i, y1: i })); const index = createBoxIndex(boxes);
  const { boxesVisited } = measureRoutingWork(() => { expect(index.searchPaths([[{ x: 0, y: 0 }, { x: 0, y: 0 }]])).toHaveLength(1000); });
  expect(boxesVisited).toBeLessThanOrEqual(1000 * 8 / 7 + 4 + STOPPED_SEARCH);
});
