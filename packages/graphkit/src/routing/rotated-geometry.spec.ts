import { expect, it, vi } from 'vitest';
import { createWorkflowRotatedGeometry } from './rotated-geometry.js';
import type { RouteGeometry } from './geometry.js';

const box = { x: 0, y: 0, width: 100, height: 40 };
const line = (a: { x: number; y: number }, b: { x: number; y: number }): RouteGeometry => ({ start: a, segments: [{ type: 'L', to: b }] });

it.each(['rect', 'ellipse', 'diamond'] as const)('rotates %s geometry and its vectors around the center', kind => {
  const shape = createWorkflowRotatedGeometry(box, 90, kind);
  expect(shape.bounds).toEqual({ x: 30, y: -30, width: 40, height: 100 });
  expect(shape.transform.toWorld({ x: 100, y: 20 })).toEqual({ x: 50, y: 70 });
  expect(shape.transform.toLocal({ x: 50, y: 70 })).toEqual({ x: 100, y: 20 });
  expect(shape.transform.vectorToWorld({ x: 1, y: 0 })).toEqual({ x: 0, y: 1 });
});

it('uses shape-tight bounds instead of treating a rotated diamond or ellipse as a rectangle', () => {
  const rectangle = createWorkflowRotatedGeometry(box, 45, 'rect').bounds;
  const diamond = createWorkflowRotatedGeometry(box, 45, 'diamond').bounds;
  const ellipse = createWorkflowRotatedGeometry(box, 45, 'ellipse').bounds;
  expect(rectangle.width).toBeGreaterThan(ellipse.width); expect(ellipse.width).toBeGreaterThan(diamond.width);
  expect(ellipse.width).toBeCloseTo(2 * Math.hypot(50 / Math.sqrt(2), 20 / Math.sqrt(2)));
});

it.each(['rect', 'ellipse', 'diamond'] as const)('matches local %s path intersection under rotation for lines and cubic curves', kind => {
  const identity = createWorkflowRotatedGeometry(box, 0, kind); const rotated = createWorkflowRotatedGeometry(box, 45, kind);
  const geometries: RouteGeometry[] = [line({ x: -20, y: 20 }, { x: 120, y: 20 }), line({ x: -20, y: -10 }, { x: 120, y: -10 }), { start: { x: -20, y: 20 }, segments: [{ type: 'C', control1: { x: 10, y: 10 }, control2: { x: 90, y: 30 }, to: { x: 120, y: 20 } }] }];
  for (const geometry of geometries) {
    const world: RouteGeometry = { start: rotated.transform.toWorld(geometry.start), segments: geometry.segments.map(segment => segment.type === 'L' ? { type: 'L', to: rotated.transform.toWorld(segment.to) } : segment.type === 'Q' ? { type: 'Q', control: rotated.transform.toWorld(segment.control), to: rotated.transform.toWorld(segment.to) } : { type: 'C', control1: rotated.transform.toWorld(segment.control1), control2: rotated.transform.toWorld(segment.control2), to: rotated.transform.toWorld(segment.to) }) };
    expect(rotated.intersects(world)).toBe(identity.intersects(geometry));
  }
});

it('treats a tangent as outside an open outline, and delegates custom exactness explicitly', () => {
  const shape = createWorkflowRotatedGeometry(box, 0, 'rect'); expect(shape.intersects(line({ x: -10, y: 0 }, { x: 110, y: 0 }))).toBe(false);
  const intersectsLocal = vi.fn(() => true); const custom = createWorkflowRotatedGeometry(box, 90, { bounds: () => ({ x: 30, y: -30, width: 40, height: 100 }), intersectsLocal });
  expect(custom.intersects(line({ x: 50, y: -100 }, { x: 50, y: 100 }))).toBe(true); expect(intersectsLocal).toHaveBeenCalled();
  expect(() => createWorkflowRotatedGeometry(box, 0, { bounds: () => ({ x: NaN, y: 0, width: 1, height: 1 }), intersectsLocal })).toThrow();
});

it.each(['rect', 'ellipse', 'diamond'] as const)('queries the actual rotated %s, not just its AABB', kind => {
  const shape = createWorkflowRotatedGeometry(box, 45, kind); const bounds = shape.bounds;
  expect(shape.intersectsRect({ x: bounds.x + 0.1, y: bounds.y + bounds.height - 1.1, width: 1, height: 1 })).toBe(false);
  expect(shape.intersectsRect({ x: 49, y: 19, width: 2, height: 2 }, 'partial')).toBe(true);
  expect(shape.intersectsRect({ x: 49, y: 19, width: 2, height: 2 }, 'rect-inside')).toBe(true);
  expect(shape.intersectsRect({ x: bounds.x - 1, y: bounds.y - 1, width: bounds.width + 2, height: bounds.height + 2 }, 'shape-inside')).toBe(true);
  expect(shape.intersectsRect({ x: bounds.x - 1, y: bounds.y - 1, width: bounds.width + 2, height: bounds.height + 2 }, 'rect-inside')).toBe(false);
});

it('does not infer custom shape rectangle intersections from its bounds', () => {
  const shape = createWorkflowRotatedGeometry(box, 0, { bounds: () => box, intersectsLocal: () => false });
  expect(() => shape.intersectsRect(box)).toThrow(/does not provide/);
  const provider = vi.fn(() => true);
  const supported = createWorkflowRotatedGeometry(box, 0, { bounds: () => box, intersectsLocal: () => false, intersectsRect: provider });
  expect(supported.intersectsRect(box, 'rect-inside')).toBe(true); expect(provider).toHaveBeenCalledOnce();
});
