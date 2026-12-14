import { expect, it } from 'vitest';
import { createWorkflowRotatedEllipseClearance } from './ellipse-clearance.js';
import type { RouteGeometry } from './geometry.js';

const box = { x: 0, y: 0, width: 100, height: 40 };
const line = (x: number, y0: number, y1: number): RouteGeometry => ({ start: { x, y: y0 }, segments: [{ type: 'L', to: { x, y: y1 } }] });

it('distinguishes a clear square-bound corner from the ellipse clearance interior', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  expect(shape.classify(line(-4, -4, -3))).toBe('clear');
  expect(shape.classify(line(50, -50, 80))).toBe('blocked');
  expect(shape.intersects(line(-4, -4, -3))).toBe(false);
});

it('does not report a rotated ellipse AABB corner as blocked when the path is outside its clearance', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 45, 5); const bounds = shape.bounds;
  expect(shape.classify(line(bounds.x + 0.1, bounds.y + 0.1, bounds.y + 0.2))).toBe('clear');
  expect(shape.classify(line(50, -100, 100))).toBe('blocked');
});

it('does not report uncertain tangency or degenerate ellipses as clear', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  expect(shape.classify(line(-5, 0, 40))).not.toBe('clear');
  expect(shape.intersects(line(-5, 0, 40))).toBe(true);
  const degenerate = createWorkflowRotatedEllipseClearance({ ...box, width: 0 }, 0, 5);
  expect(degenerate.classify(line(0, -10, 60))).toBe('indeterminate');
});

it('bounds quadratic and cubic paths without unbounded sampling', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 45, 5);
  expect(shape.classify({ start: { x: -100, y: -100 }, segments: [{ type: 'Q', control: { x: 50, y: 20 }, to: { x: 200, y: 100 } }] })).toBe('blocked');
  expect(shape.classify({ start: { x: -100, y: -100 }, segments: [{ type: 'C', control1: { x: -80, y: -100 }, control2: { x: -60, y: -90 }, to: { x: -50, y: -80 } }] })).toBe('clear');
});

it('never reports clear for analytically intersecting axis-aligned vertical segments', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  for (const x of [-4, 0, 20, 50, 80, 100, 104]) {
    const distanceX = Math.max(0, Math.abs(x - 50) - 5);
    const span = 5 + 20 * Math.sqrt(1 - (distanceX / 50) ** 2);
    const center = 20;
    const intersects = line(x, center - span / 2, center + span / 2);
    expect(shape.classify(intersects)).not.toBe('clear');
    const outside = line(x, center + span + 10, center + span + 20);
    expect(shape.classify(outside)).toBe('clear');
  }
});

it('agrees with the analytic horizontal cross-section away from the boundary', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  const horizontal = (y: number, x0: number, x1: number): RouteGeometry => ({ start: { x: x0, y }, segments: [{ type: 'L', to: { x: x1, y } }] });
  for (const y of [-4, 0, 10, 20, 30, 40, 44]) {
    const distanceY = Math.max(0, Math.abs(y - 20) - 5);
    const span = 5 + 50 * Math.sqrt(1 - (distanceY / 20) ** 2);
    expect(shape.classify(horizontal(y, 50 - span / 2, 50 + span / 2))).not.toBe('clear');
    expect(shape.classify(horizontal(y, 50 + span + 10, 50 + span + 20))).toBe('clear');
  }
  expect(shape.classify(horizontal(-5 - 1e-7, 40, 60))).toBe('clear');
  expect(shape.classify(horizontal(-5 + 1e-7, 40, 60))).not.toBe('clear');
});

it('does not report clear for numerically uncertain extreme crossings', () => {
  const shape = createWorkflowRotatedEllipseClearance({ x: 1e300, y: 0, width: 1e290, height: 1e290 }, 45, 0);
  const middle = 1e300 + 5e289;
  expect(shape.classify(line(middle, -1e290, 2e290))).not.toBe('clear');
  expect(shape.classify(line(-1e300, -1e290, 2e290))).toBe('clear');
});

it('preserves square-clearance classification under an exact quarter turn', () => {
  const base = createWorkflowRotatedEllipseClearance(box, 0, 5); const rotated = createWorkflowRotatedEllipseClearance(box, 90, 5);
  const rotate = (point: { x: number; y: number }) => ({ x: 50 - (point.y - 20), y: 20 + (point.x - 50) });
  for (const source of [line(50, -50, 80), line(-4, -4, -3), line(106, -20, 60)]) {
    const target: RouteGeometry = { start: rotate(source.start), segments: source.segments.map(segment => ({ type: 'L', to: rotate(segment.to) })) };
    expect(rotated.classify(target)).toBe(base.classify(source));
  }
});

it('proves a diagonal segment clear using a separating line without clearing crossings or tangency', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  const segment = (x0: number, y0: number, x1: number, y1: number): RouteGeometry => ({ start: { x: x0, y: y0 }, segments: [{ type: 'L', to: { x: x1, y: y1 } }] });
  expect(shape.classify(segment(-30, -30, 0, 50))).toBe('clear');
  expect(shape.classify(segment(0, 50, -30, -30))).toBe('clear');
  expect(shape.classify(segment(-30, -30, 50, 50))).not.toBe('clear');
  expect(shape.classify(segment(-5, 0, -5, 40))).not.toBe('clear');
});

it.each([0, 30, 45, 90])('classifies rotated ellipse lines using independent support geometry at %s degrees', angle => {
  const shape = createWorkflowRotatedEllipseClearance(box, angle, 5);
  const rotation = angle * Math.PI / 180; const c = Math.cos(rotation); const s = Math.sin(rotation);
  for (const direction of [0, 31, 90, 145]) {
    const radians = direction * Math.PI / 180; const nx = Math.cos(radians); const ny = Math.sin(radians);
    const support = Math.hypot(50 * (c * nx + s * ny), 20 * (-s * nx + c * ny)) + 5 * (Math.abs(nx) + Math.abs(ny));
    const parallel = (offset: number): RouteGeometry => ({ start: { x: 50 + nx * offset - ny * 200, y: 20 + ny * offset + nx * 200 }, segments: [{ type: 'L', to: { x: 50 + nx * offset + ny * 200, y: 20 + ny * offset - nx * 200 } }] });
    expect(shape.classify(parallel(support + 1)), `outside at ${direction}`).toBe('clear');
    expect(shape.classify(parallel(support - 1)), `crossing at ${direction}`).not.toBe('clear');
    expect(shape.classify(parallel(support)), `tangent at ${direction}`).not.toBe('clear');
  }
});

it('proves separated quadratic and cubic control hulls clear and retains the narrow phase for intersecting hulls', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  const quadratic: RouteGeometry = { start: { x: -30, y: -30 }, segments: [{ type: 'Q', control: { x: -20, y: 10 }, to: { x: 0, y: 50 } }] };
  const cubic: RouteGeometry = { start: { x: -30, y: -30 }, segments: [{ type: 'C', control1: { x: -24, y: -10 }, control2: { x: -12, y: 25 }, to: { x: 0, y: 50 } }] };
  expect(shape.classify(quadratic)).toBe('clear'); expect(shape.classify(cubic)).toBe('clear');
  const crossing: RouteGeometry = { start: { x: -10, y: -10 }, segments: [{ type: 'Q', control: { x: 20, y: 20 }, to: { x: -10, y: 50 } }] };
  expect(shape.classify(crossing)).not.toBe('clear');
  // Its control hull crosses the clearance, while the curve stays left of x=-5.5.
  const clearCurve: RouteGeometry = { start: { x: -10, y: -10 }, segments: [{ type: 'Q', control: { x: -1, y: 20 }, to: { x: -10, y: 50 } }] };
  expect(shape.classify(clearCurve)).toBe('clear');
});

it('keeps subdivision conservative at ellipse clearance boundaries', () => {
  const shape = createWorkflowRotatedEllipseClearance(box, 0, 5);
  const curve = (controlX: number): RouteGeometry => ({ start: { x: -10, y: -10 }, segments: [{ type: 'Q', control: { x: controlX, y: 20 }, to: { x: -10, y: 50 } }] });
  expect(shape.classify(curve(0))).not.toBe('clear'); // tangent at (-5, 20)
  expect(shape.classify(curve(0.01))).not.toBe('clear');
  expect(shape.classify(curve(-0.01))).toBe('clear');
  const cubic: RouteGeometry = { start: { x: -10, y: -10 }, segments: [{ type: 'C', control1: { x: -4, y: 10 }, control2: { x: -4, y: 30 }, to: { x: -10, y: 50 } }] };
  expect(shape.classify(cubic)).toBe('clear');
});
