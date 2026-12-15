import { expect, it, vi } from 'vitest';
import { routeEdges, routeEdgesFromSnapshot, type RoutableEdge } from './route-edges.js';
import * as obstacleIndex from './obstacle-index.js';
import type { Rect } from './types.js';

it('preserves full routing across ordered and reversed nested stand-ins and index fallback', () => {
  const boxes: Rect[] = [
    { id: 'a', x: 0, y: 0, w: 120, h: 120 },
    { id: 'a', x: 0, y: 0, w: 120, h: 120 },
    { id: 'inside-a', parent: 'a', x: 20, y: 20, w: 20, h: 20 },
    { id: 'b', x: 280, y: 0, w: 120, h: 120 },
    { id: 'inside-b', parent: 'b', x: 300, y: 60, w: 20, h: 20 },
    { id: 'obstacle', x: 180, y: 18, w: 25, h: 44 },
    { id: 'far', x: 1400, y: 1400, w: 20, h: 20 },
  ];
  const edges: RoutableEdge[] = [
    { id: 'ab', source: 'inside-a', target: 'inside-b' },
    { id: 'parallel', source: 'inside-a', target: 'inside-b', sourcePort: 'right', targetPort: 'left' },
    { id: 'reverse', source: 'inside-b', target: 'inside-a' },
    { id: 'loop', source: 'inside-a', target: 'inside-a' },
    { id: 'lane', source: 'inside-a', target: 'inside-b', sourcePort: 'left', targetPort: 'left' },
  ];
  const create = obstacleIndex.createObstacleOrdinalIndex;
  let queries = 0;
  const spy = vi.spyOn(obstacleIndex, 'createObstacleOrdinalIndex').mockImplementation(list => {
    const query = create(list);
    return query && (geometry => {
      const found = query(geometry);
      if (found) {
        queries++;
        expect(found).toEqual([...new Set(found)].sort((a, b) => a - b));
      }
      return found;
    });
  });
  try {
    for (const ordered of [boxes, [...boxes].reverse()]) {
      for (const inputEdges of [edges, [...edges].reverse()]) {
        expect([...routeEdgesFromSnapshot(ordered, inputEdges)]).toEqual([...routeEdges(ordered, inputEdges)]);
        const fallback = [...ordered, { id: 'overflow', x: Number.MAX_VALUE, y: 0, w: Number.MAX_VALUE, h: 20 }];
        expect([...routeEdgesFromSnapshot(fallback, inputEdges)]).toEqual([...routeEdges(fallback, inputEdges)]);
      }
    }
    expect(queries).toBeGreaterThan(0);
  } finally { spy.mockRestore(); }
});
