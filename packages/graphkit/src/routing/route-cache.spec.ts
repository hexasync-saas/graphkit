import { expect, it, vi } from 'vitest';
import { createWorkflowRouteCache } from './route-cache.js';
import * as routing from './route-edges.js';
import type { Rect } from './types.js';

it('reuses only identical ordered core inputs and protects cached routes from mutation', () => {
  const spy = vi.spyOn(routing, 'routeEdgesFromSnapshot');
  const cache = createWorkflowRouteCache();
  const rects: Rect[] = [{ id: 'a', x: 0, y: 0, w: 100, h: 50 }, { id: 'b', x: 300, y: 0, w: 100, h: 50 }];
  const edges = [{ id: 'e', source: 'a', target: 'b' }];
  try {
    const first = cache.prepare(rects, edges); const expected = routing.routeEdges(rects, edges);
    expect(first.routes).toEqual(expected); first.commit();
    first.routes.get('e')!.geometry.start.x = 9999;
    const hit = cache.prepare(rects, edges); expect(hit.routes).toEqual(expected); expect(spy).toHaveBeenCalledTimes(1);
    const moved = rects.map((rect, i) => i ? { ...rect, x: 400 } : rect);
    const changed = cache.prepare(moved, edges); expect(changed.routes).toEqual(routing.routeEdges(moved, edges)); expect(spy).toHaveBeenCalledTimes(2);
    // Uncommitted work cannot evict the last completed snapshot.
    cache.prepare(rects, edges); expect(spy).toHaveBeenCalledTimes(2);
    changed.commit(); cache.prepare([...moved].reverse(), edges); expect(spy).toHaveBeenCalledTimes(3);
    cache.clear(); cache.prepare(moved, edges); expect(spy).toHaveBeenCalledTimes(4);
  } finally { spy.mockRestore(); }
});

it('invalidates endpoint anchors, parent, outline, envelope and edge ordering', () => {
  const spy = vi.spyOn(routing, 'routeEdgesFromSnapshot'); const cache = createWorkflowRouteCache();
  const rects: Rect[] = [{ id: 'a', x: 0, y: 0, w: 100, h: 50 }, { id: 'b', x: 300, y: 0, w: 100, h: 50 }];
  const edges = [{ id: 'e', source: 'a', target: 'b' }, { id: 'f', source: 'a', target: 'b' }];
  try {
    cache.prepare(rects, edges).commit();
    const variants: [Rect[], Parameters<typeof cache.prepare>[1]][] = [
      [rects, [...edges].reverse()],
      [[{ ...rects[0]!, shape: 'ellipse' }, rects[1]!], edges],
      [[{ ...rects[0]!, parent: 'b' }, rects[1]!], edges],
      [[{ ...rects[0]!, envelope: { x: 0, y: 0, w: 101, h: 50 } }, rects[1]!], edges],
      [rects, [{ ...edges[0]!, sourceAnchor: { x: 100, y: 25, side: 'right' } }, edges[1]!]],
    ];
    for (const [boxes, links] of variants) { expect(cache.prepare(boxes, links).routes).toEqual(routing.routeEdges(boxes, links)); }
    expect(spy).toHaveBeenCalledTimes(variants.length + 1);
  } finally { spy.mockRestore(); }
});
