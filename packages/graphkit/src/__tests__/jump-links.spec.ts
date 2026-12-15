import { describe, expect, it } from 'vitest';
import { classifyJumps, classifyJumpsFromSnapshot, createJumpHistory, fitJumpViewport, groupJumpLinks, jumpViewport, revealedJumpLinks } from '../jump-links.js';

describe('jump links', () => {
  it('keeps jump passes and protected edges identical for internal snapshot routing', () => {
    const rects = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 0, y: 300, w: 100, h: 100 }, { id: 'wall', x: -200, y: 150, w: 500, h: 50 }];
    const nodes = rects.map(({ id }) => ({ id }));
    const edges = [{ id: 'main', source: 'a', target: 'b', sourcePort: 'bottom' as const, targetPort: 'top' as const }, { id: 'parallel', source: 'a', target: 'b', sourcePort: 'bottom' as const, targetPort: 'top' as const }, { id: 'loop', source: 'b', target: 'b' }];
    expect(classifyJumpsFromSnapshot(nodes, rects, edges, 1000)).toEqual(classifyJumps(nodes, rects, edges, 1000));
  });
  it('protects main arrows and jump:false, while keeping all other long links reachable in counters', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }];
    const rects = [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }, { id: 'b', x: 900, y: 0, w: 100, h: 60 }];
    const edges = [
      { id: 'main', source: 'a', target: 'b' },
      { id: 'protected', source: 'a', target: 'b', jump: false },
      ...Array.from({ length: 20 }, (_, i) => ({ id: `jump-${i}`, source: 'a', target: 'b' })),
    ];
    const result = classifyJumps(nodes, rects, edges, 100);
    expect(result.noJump).toEqual(new Set(['main', 'protected']));
    expect(result.jumps.size).toBe(20);
    const links = groupJumpLinks(edges, result.jumps);
    expect(links.outgoing.get('a')).toHaveLength(20);
    expect(links.incoming.get('b')).toHaveLength(20);
    expect(revealedJumpLinks(edges, result.jumps, 'b')).toEqual(result.jumps);
    expect(revealedJumpLinks(edges, result.jumps, null, new Set(['jump-3']))).toEqual(new Set(['jump-3']));
  });

  it('keeps blocked protected arrows and classifies blocked unprotected arrows', () => {
    const rects = [
      { id: 'a', x: 0, y: 0, w: 100, h: 100 },
      { id: 'b', x: 0, y: 300, w: 100, h: 100 },
      { id: 'wall', x: -1000, y: 150, w: 2100, h: 50 },
    ];
    const edges = [
      { id: 'main', source: 'a', target: 'b', sourcePort: 'bottom' as const, targetPort: 'top' as const },
      { id: 'blocked', source: 'a', target: 'b', sourcePort: 'bottom' as const, targetPort: 'top' as const },
    ];
    const result = classifyJumps(rects, rects, edges, 1000);
    expect(result.noJump.has('main')).toBe(true);
    expect(result.jumps.has('main')).toBe(false);
    expect(result.jumps.has('blocked')).toBe(true);
  });

  it('centers a jump and supports independent copied back history', () => {
    const start = { x: 10, y: 20, zoom: 0.5 };
    const history = createJumpHistory();
    const other = createJumpHistory();
    history.push(start);
    start.x = 999;
    expect(jumpViewport({ id: 'a', x: 100, y: 200, w: 100, h: 100 }, start, { width: 800, height: 600 }, { minZoom: 0.2, maxZoom: 2 })).toEqual({ x: 250, y: 50, zoom: 1 });
    expect(history.back()).toEqual({ x: 10, y: 20, zoom: 0.5 });
    expect(history.back()).toBeUndefined();
    expect(other.back()).toBeUndefined();
    history.push(start);
    history.clear();
    expect(history.back()).toBeUndefined();
  });

  it('fits all bounds and reserves space above the graph for controls', () => {
    const rects = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 0, y: 5000, w: 100, h: 100 }];
    const result = fitJumpViewport(rects, { width: 800, height: 600 }, { inset: 30, bar: 40 })!;
    expect(result.y).toBeGreaterThanOrEqual(70);
    expect(result.y + 5100 * result.zoom).toBeLessThanOrEqual(600);
    expect(fitJumpViewport([], { width: 800, height: 600 })).toBeNull();
  });
});
