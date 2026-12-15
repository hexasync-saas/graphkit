import { describe, expect, it } from 'vitest';
import { createForceSpatialIndex } from '../layout-force-spatial.js';

type Box = { x: number; y: number; width: number; height: number };

function matches(a: Box, b: Box, gap: number, kind: 'force' | 'place') {
  if (kind === 'place') return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
  const dx = (a.x + a.width / 2) - (b.x + b.width / 2);
  const dy = (a.y + a.height / 2) - (b.y + b.height / 2);
  return !((a.width + b.width) / 2 + gap - Math.abs(dx) <= 0 || (a.height + b.height) / 2 + gap - Math.abs(dy) <= 0);
}

describe('force layout spatial index', () => {
  it('keeps insertion order after a previously indexed body moves', () => {
    const boxes = Array.from({ length: 9 }, (_, i) => ({ x: i * 20, y: 0, width: 10, height: 10 }));
    const index = createForceSpatialIndex<Box>(0);
    boxes.forEach(box => index.add(box));
    boxes[4]!.x = 21;
    index.update(4);
    for (const kind of ['force', 'place'] as const) {
      const query = { x: 20, y: 0, width: 10, height: 10 };
      const found: number[] = [];
      let cursor = 0;
      while (cursor < boxes.length) {
        const search = index.search(cursor, query, kind);
        let result = search.step();
        while (!result.done) result = search.step();
        if (!result.found) break;
        found.push(result.found.key);
        cursor = result.found.key + 1;
      }
      expect(found).toEqual(boxes.flatMap((box, i) => matches(query, box, 0, kind) ? [i] : []));
      expect(found).toEqual([1, 4]);
    }
  });

  it('does not prune matches when intermediate arithmetic overflows or underflows', () => {
    const boxes = [
      { x: 1e308, y: 0, width: 1e308, height: 1 },
      { x: -1e308, y: 0, width: 1e308, height: 1 },
      { x: 0, y: 0, width: Number.MIN_VALUE, height: Number.MIN_VALUE },
    ];
    const index = createForceSpatialIndex<Box>(0);
    boxes.forEach(box => index.add(box));
    for (const kind of ['force', 'place'] as const) for (const query of boxes) {
      let cursor = 0;
      const found: number[] = [];
      while (cursor < boxes.length) {
        const search = index.search(cursor, query, kind);
        let result = search.step();
        while (!result.done) result = search.step();
        if (!result.found) break;
        found.push(result.found.key);
        cursor = result.found.key + 1;
      }
      expect(found).toEqual(boxes.flatMap((box, i) => matches(query, box, 0, kind) ? [i] : []));
    }
  });
});
