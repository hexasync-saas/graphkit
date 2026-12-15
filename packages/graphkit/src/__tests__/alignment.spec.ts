import { describe, expect, it } from 'vitest';
import { findWorkflowAlignment, alignWorkflowRects } from '../alignment.js';

describe('alignment guides', () => {
  it('finds the nearest horizontal and vertical anchors and returns snap offsets', () => {
    const result = findWorkflowAlignment(
      { x: 98, y: 203, width: 20, height: 20 },
      [{ id: 'a', x: 100, y: 80, width: 20, height: 20 }, { id: 'b', x: 300, y: 200, width: 20, height: 20 }],
      { tolerance: 5, zoom: 1 },
    );
    expect(result.x).toMatchObject({ delta: 2, coordinate: 100, targetId: 'a' });
    expect(result.y).toMatchObject({ delta: -3, coordinate: 200, targetId: 'b' });
  });
  it('scales screen-pixel tolerance by zoom and leaves distant anchors unsnapped', () => {
    const moved = { x: 98, y: 100, width: 10, height: 10 };
    const other = [{ id: 'a', x: 100, y: 300, width: 10, height: 10 }];
    expect(findWorkflowAlignment(moved, other, { tolerance: 3, zoom: 2 }).x).toBeUndefined();
    expect(findWorkflowAlignment(moved, other, { tolerance: 3, zoom: 1 }).x?.delta).toBe(2);
  });
  it('rejects invalid geometry without altering candidates', () => {
    const candidate = [{ id: 'a', x: 0, y: 0, width: 10, height: 10 }];
    expect(() => findWorkflowAlignment({ x: 0, y: 0, width: -1, height: 1 }, candidate, { tolerance: 5, zoom: 1 })).toThrow();
    expect(() => findWorkflowAlignment({ x: 0, y: 0, width: 1, height: 1 }, candidate, { tolerance: 5, zoom: 0 })).toThrow();
    expect(candidate).toEqual([{ id: 'a', x: 0, y: 0, width: 10, height: 10 }]);
  });
  it('aligns selected rectangles by their common right edge without changing sizes', () => {
    const rects = [{ id: 'a', x: 10, y: 20, width: 30, height: 10 }, { id: 'b', x: 60, y: 40, width: 20, height: 15 }];
    expect(alignWorkflowRects(rects, 'right')).toEqual([{ id: 'a', rect: { x: 50, y: 20, width: 30, height: 10 } }, { id: 'b', rect: { x: 60, y: 40, width: 20, height: 15 } }]);
    expect(rects[0]!.x).toBe(10);
  });
});
