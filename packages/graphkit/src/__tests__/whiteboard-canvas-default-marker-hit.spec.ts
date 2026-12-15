import { beforeAll, describe, expect, it, vi } from 'vitest';
import { WORKFLOW_DEFAULT_END_MARKER, whiteboardEraserHitsCanvasDefaultMarker as hits } from '../whiteboard-oriented-marker-hit.js';
import type { WhiteboardGeometryWorkerJob } from '../whiteboard-geometry-worker.js';
import type { RouteGeometry } from '../routing/geometry.js';

const p = (x: number, y: number) => ({ x, y });
const line = (x0: number, y0: number, x1: number, y1: number): RouteGeometry => ({ start: p(x0, y0), segments: [{ type: 'L', to: p(x1, y1) }] });
const nextUp = (value: number) => { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value); view.setBigInt64(0, view.getBigInt64(0) + (value >= 0 ? 1n : -1n)); return view.getFloat64(0); };
const nextDown = (value: number) => -nextUp(-value);
const at = (geometry: RouteGeometry, x: number, y: number, size: number, radius = 0, outline = false) => hits(p(x, y), p(x, y), geometry, radius, size, outline);

// The worker module registers one message listener on its global scope and replies with postMessage.
type Job = WhiteboardGeometryWorkerJob | Record<string, unknown>;
let listener: ((event: { data: Job }) => void) | undefined;
const replies: { hit: boolean }[] = [];
beforeAll(async () => {
  vi.stubGlobal('addEventListener', (_type: string, callback: (event: { data: Job }) => void) => { listener = callback; });
  vi.stubGlobal('postMessage', (value: { hit: boolean }) => { replies.push(value); });
  await import('../whiteboard-geometry-worker.js');
});
const run = (job: Job) => { replies.length = 0; listener!({ data: job }); expect(replies).toHaveLength(1); return replies[0]!.hit; };

describe('canvas default end marker in the geometry worker', () => {
  const horizontal = line(0, 0, 100, 0);
  // A 1.5 graph-unit edge stroke with a round cap, as rendered by the canvas default edge.
  const edge = { type: 'route', geometry: horizontal, radius: 0, strokeRadius: 0.75 } as const;

  it('hits the tip and wing of a 16-unit arrow where the legacy 7×7 model at stroke 1.5 misses', () => {
    // 16-unit tip ends at 100 + 16/11 ≈ 101.45; the legacy 7×7 tip at stroke 1.5 ends at 101.05.
    // (89, 5) is inside the 16-unit wing, but behind the legacy arrow, whose back edge is at x = 90.55.
    for (const [from, to] of [[p(101.3, 0), p(101.3, 0)], [p(101.3, -20), p(101.3, 20)], [p(89, 5), p(89, 5)]] as const) {
      const job = { ...edge, from, to };
      expect(run({ ...job, canvasDefaultEndMarker: { size: 16 } })).toBe(true);
      expect(run({ ...job, canvasDefaultEndMarker: { size: 16, outline: true } })).toBe(true);
      expect(run({ ...job, orientedDefaultEndMarkerStrokeWidth: 1.5 })).toBe(false);
      expect(run({ ...job, axisDefaultEndMarkerStrokeWidth: 1.5 })).toBe(false);
      expect(run(job)).toBe(false);
    }
  });

  it('misses a brush just outside the 16-unit triangle and its painted outline', () => {
    expect(run({ ...edge, from: p(101.46, 0), to: p(101.46, 0), canvasDefaultEndMarker: { size: 16, outline: false } })).toBe(false);
    expect(run({ ...edge, from: p(101.45, 0), to: p(101.45, 0), canvasDefaultEndMarker: { size: 16, outline: false } })).toBe(true);
    // The back corners are at 100 - 144/11 ≈ 86.91 with a half height of 80/11 ≈ 7.27.
    expect(run({ ...edge, from: p(70, 7.3), to: p(110, 7.3), canvasDefaultEndMarker: { size: 16, outline: false } })).toBe(false);
    expect(run({ ...edge, from: p(70, 7.2), to: p(110, 7.2), canvasDefaultEndMarker: { size: 16, outline: false } })).toBe(true);
    // The outline is clipped by the 16-unit marker box: tip at 100 + 1.5 × 16/11 ≈ 102.18, sides at y = ±8.
    expect(run({ ...edge, from: p(102.19, 0), to: p(102.19, 0), canvasDefaultEndMarker: { size: 16, outline: true } })).toBe(false);
    expect(run({ ...edge, from: p(102.18, 0), to: p(102.18, 0), canvasDefaultEndMarker: { size: 16, outline: true } })).toBe(true);
    expect(run({ ...edge, from: p(102.18, 0), to: p(102.18, 0), canvasDefaultEndMarker: { size: 16, outline: false } })).toBe(false);
    // Without `outline`, the job models the arrow the canvas paints: fill plus outline.
    expect(run({ ...edge, from: p(102.18, 0), to: p(102.18, 0), canvasDefaultEndMarker: { size: 16 } })).toBe(true);
    expect(run({ ...edge, from: p(70, nextUp(8)), to: p(110, nextUp(8)), canvasDefaultEndMarker: { size: 16, outline: true } })).toBe(false);
    expect(run({ ...edge, from: p(70, 8), to: p(110, 8), canvasDefaultEndMarker: { size: 16, outline: true } })).toBe(true);
  });

  it('combines the arrow with the route stroke mode instead of replacing it', () => {
    const butt = { ...edge, strokeMode: 'axis-butt', canvasDefaultEndMarker: { size: 16 } } as const;
    expect(run({ ...butt, from: p(50, 0.75), to: p(50, 0.75) })).toBe(true);
    expect(run({ ...butt, from: p(50, 0.76), to: p(50, 0.76) })).toBe(false);
    expect(run({ ...butt, from: p(101, 0), to: p(101, 0) })).toBe(true);
    // A dash gap near the end is still painted by the arrow.
    const dashed = { ...edge, from: p(96, 0.5), to: p(96, 0.5), strokeMode: 'axis-dash', dash: { length: 5, gap: 5, offset: 0 } } as const;
    expect(run(dashed)).toBe(false);
    expect(run({ ...dashed, canvasDefaultEndMarker: { size: 16 } })).toBe(true);
  });

  it('rejects a size that is not finite and positive', () => {
    for (const marker of [{ size: 0 }, { size: -16 }, { size: Number.NaN }, { size: Number.POSITIVE_INFINITY }, { size: '16' }, {}, null, 16, { size: 16, outline: 'yes' }]) {
      expect(() => run({ ...edge, from: p(0, 0), to: p(0, 0), canvasDefaultEndMarker: marker })).toThrow(new TypeError('Invalid canvas default marker geometry.'));
    }
  });

  it('is mutually exclusive with the legacy and explicit marker options', () => {
    const job = { ...edge, from: p(0, 0), to: p(0, 0), canvasDefaultEndMarker: { size: 16 } };
    for (const other of [{ axisDefaultEndMarkerStrokeWidth: 1.5 }, { orientedDefaultEndMarkerStrokeWidth: 1.5 }, { orientedExplicitEndMarker: { edgeStrokeWidth: 1.5, closed: true } }]) {
      expect(() => run({ ...job, ...other })).toThrow(new TypeError('Select one end marker geometry.'));
    }
    expect(() => run({ ...job, orientedDefaultEndMarkerOutline: true })).toThrow(new TypeError('Marker outline requires an edge stroke width.'));
  });

  it('keeps the legacy 7×7 and explicit marker options unchanged', () => {
    const marker = { type: 'route', from: p(100, 70), to: p(100, 70), geometry: line(0, 110, 220, 110), radius: 0, axisDefaultEndMarkerStrokeWidth: 20 } as const;
    expect(run(marker)).toBe(true);
    expect(run({ ...marker, axisDefaultEndMarkerStrokeWidth: undefined })).toBe(false);
    expect(run({ ...marker, from: p(164, 68), to: p(164, 68) })).toBe(false);
    expect(run({ ...marker, from: p(164, 68), to: p(164, 68), axisDefaultEndMarkerOutline: true })).toBe(true);
    const diagonal = { type: 'route', from: p(3, -171), to: p(3, -171), geometry: line(0, 0, 3, 4), radius: 0, orientedDefaultEndMarkerStrokeWidth: 50 } as const;
    expect(run(diagonal)).toBe(false);
    expect(run({ ...diagonal, orientedDefaultEndMarkerOutline: true })).toBe(true);
    const explicit = { type: 'route', from: p(97.5, 0.7), to: p(97.5, 0.7), geometry: line(0, 0, 100, 0), radius: 0, orientedExplicitEndMarker: { edgeStrokeWidth: 2, closed: true } } as const;
    expect(run(explicit)).toBe(true);
    expect(run({ ...explicit, orientedExplicitEndMarker: { edgeStrokeWidth: 2, closed: false } })).toBe(false);
    expect(() => run({ ...marker, orientedDefaultEndMarkerStrokeWidth: 20 })).toThrow(new TypeError('Select one default marker geometry.'));
  });
});

describe('whiteboardEraserHitsCanvasDefaultMarker', () => {
  const horizontal = line(0, 0, 100, 0);

  it('decides exact contact at the vertices and edges of an 11-unit arrow', () => {
    // Size 11 maps one viewBox unit to one graph unit: tip (101, 0), back corners (91, ±5).
    expect(at(horizontal, 101, 0, 11)).toBe(true);
    expect(at(horizontal, nextUp(101), 0, 11)).toBe(false);
    expect(at(horizontal, 96, -2.5, 11)).toBe(true);
    expect(at(horizontal, 96, nextDown(-2.5), 11)).toBe(false);
    expect(at(horizontal, 91, 5, 11)).toBe(true);
    expect(at(horizontal, nextDown(91), 3, 11)).toBe(false);
    expect(at(horizontal, 103, 0, 11, 2)).toBe(true);
    expect(at(horizontal, 103, 0, 11, nextDown(2))).toBe(false);
    // The size is exact too: a box one ulp smaller pulls the tip below 101.
    expect(at(horizontal, 101, 0, nextDown(11))).toBe(false);
  });

  it('decides exact contact with the clipped outline of an 11-unit arrow', () => {
    // The viewport clip [-0.5, 10.5]² puts the outline tip at x = 101.5, the back at x = 90.5 and the sides at y = ±5.5.
    expect(at(horizontal, 101.5, 0, 11, 0, true)).toBe(true);
    expect(at(horizontal, nextUp(101.5), 0, 11, 0, true)).toBe(false);
    expect(at(horizontal, 101.5, 0, 11)).toBe(false);
    expect(at(horizontal, 90.5, -5.5, 11, 0, true)).toBe(true);
    expect(at(horizontal, 90.5, nextDown(-5.5), 11, 0, true)).toBe(false);
    expect(at(horizontal, nextDown(90.5), 0, 11, 0, true)).toBe(false);
    // The tip clip edge spans y = ±(√5/4 − 1/4) ≈ ±0.309; the miter apex beyond it at x ≈ 102.118 is not painted.
    expect(at(horizontal, 101.5, 0.309, 11, 0, true)).toBe(true);
    expect(at(horizontal, 101.5, 0.3091, 11, 0, true)).toBe(false);
    expect(at(horizontal, 102, 0, 11, 0, true)).toBe(false);
    // The back corner is clipped to (90.5 + (√5/2 − 1/2), -5.5) ≈ (91.118, -5.5) along the top side.
    expect(at(horizontal, 91.118, -5.5, 11, 0, true)).toBe(true);
    expect(at(horizontal, 91.1181, -5.5, 11, 0, true)).toBe(false);
  });

  it('orients the arrow along a rotated 3-4-5 route with exact vertices', () => {
    // Size 55 on direction (3, 4)/5 maps m - ref to [3 -4; 4 3](m - ref): tip (33, 44), back edge midpoint (3, 4).
    const diagonal = line(0, 0, 30, 40);
    expect(at(diagonal, 33, 44, 55)).toBe(true);
    expect(at(diagonal, 36, 48, 55, 5)).toBe(true);
    expect(at(diagonal, 36, 48, 55, nextDown(5))).toBe(false);
    expect(at(diagonal, 23, -11, 55)).toBe(true);
    expect(at(diagonal, -17, 19, 55)).toBe(true);
    expect(at(diagonal, 0, 0, 55, 5)).toBe(true);
    expect(at(diagonal, 0, 0, 55, nextDown(5))).toBe(false);
  });

  it('gives the same answer after an exact quarter or half turn of the scene', () => {
    const turns = [
      { geometry: line(0, 0, 0, 100), map: (x: number, y: number) => p(-y, x) },
      { geometry: line(0, 0, -100, 0), map: (x: number, y: number) => p(-x, -y) },
      { geometry: line(0, 0, 0, -100), map: (x: number, y: number) => p(y, -x) },
    ];
    let inside = 0;
    for (let x = 84; x <= 103; x += 0.75) for (let y = -9; y <= 9; y += 0.75) {
      for (const outline of [false, true]) {
        const reference = at(horizontal, x, y, 16, 0, outline);
        if (reference) inside++;
        for (const { geometry, map } of turns) { const q = map(x, y); expect(at(geometry, q.x, q.y, 16, 0, outline)).toBe(reference); }
      }
    }
    expect(inside).toBeGreaterThan(300);
  });

  it('agrees with a floating-point reference on an irrational orientation away from the boundary', () => {
    const geometry = line(0, 0, 100, 100), size = 16, scale = size / 11, c = Math.SQRT1_2, k = Math.sqrt(5) / 4;
    const fill = WORKFLOW_DEFAULT_END_MARKER.vertices;
    const outline = [[-0.5, -0.5], [2 * k - 1, -0.5], [10.5, 5.25 - k], [10.5, 4.75 + k], [2 * k - 1, 10.5], [-0.5, 10.5]] as const;
    for (const [shape, painted] of [[fill, false], [outline, true]] as const) {
      const corners = shape.map(([x, y]) => { const u = (x - 9) * scale, v = (y - 5) * scale; return p(100 + c * u - c * v, 100 + c * u + c * v); });
      const margin = (q: { x: number; y: number }) => Math.min(...corners.map((a, i) => { const b = corners[(i + 1) % corners.length]!, len = Math.hypot(b.x - a.x, b.y - a.y); return ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / len; }));
      let compared = 0, inside = 0;
      for (let x = 80; x <= 104; x += 0.75) for (let y = 80; y <= 104; y += 0.75) {
        const value = margin(p(x, y));
        if (Math.abs(value) < 1e-6) continue;
        compared++; if (value > 0) inside++;
        expect(at(geometry, x, y, size, 0, painted)).toBe(value > 0);
      }
      expect(compared).toBeGreaterThan(1000);
      expect(inside).toBeGreaterThan(150);
    }
    expect(at(geometry, 100.7, 100.7, 11)).toBe(true);
    expect(at(geometry, 100.71, 100.71, 11)).toBe(false);
  });

  it('uses the SVG terminal direction of Q and C routes and +x for a route without one', () => {
    const cubic: RouteGeometry = { start: p(0, 110), segments: [{ type: 'C', control1: p(100, 110), control2: p(220, 110), to: p(220, 110) }] };
    expect(at(cubic, 221, 110, 11)).toBe(true);
    expect(at(cubic, nextUp(221), 110, 11)).toBe(false);
    const quadratic: RouteGeometry = { start: p(0, 0), segments: [{ type: 'Q', control: p(100, 0), to: p(100, 100) }] };
    expect(at(quadratic, 100, 101, 11)).toBe(true);
    expect(at(quadratic, 100, nextUp(101), 11)).toBe(false);
    // Across the shaft at the ref, the vertical arrow is 0.5 units wide each side.
    expect(at(quadratic, 100.5, 100, 11)).toBe(true);
    expect(at(quadratic, nextUp(100.5), 100, 11)).toBe(false);
    // (92, 0) is inside only when the arrow points +x.
    for (const geometry of [{ start: p(100, 0), segments: [] }, line(100, 0, 100, 0)]) {
      expect(at(geometry, 92, 0, 11)).toBe(true);
      expect(at(geometry, 108, 0, 11)).toBe(false);
    }
  });

  it('handles extreme dyadic magnitudes without rounding', () => {
    expect(at(line(-1, 0, 0, 0), Number.MIN_VALUE, 0, 11 * Number.MIN_VALUE)).toBe(true);
    expect(at(line(-1, 0, 0, 0), 2 * Number.MIN_VALUE, 0, 11 * Number.MIN_VALUE)).toBe(false);
    expect(at(line(0, 0, 1e300, 0), 1.09e300, 0, 1e300)).toBe(true);
    expect(at(line(0, 0, 1e300, 0), 1.1e300, 0, 1e300)).toBe(false);
  });

  it('validates the brush, route and size', () => {
    expect(() => at(horizontal, 0, 0, 0)).toThrow(new TypeError('Invalid canvas default marker geometry.'));
    expect(() => at(horizontal, 0, 0, Number.NaN)).toThrow(TypeError);
    expect(() => at(horizontal, 0, 0, 16, -1)).toThrow(new TypeError('Invalid canvas default marker geometry.'));
    expect(() => hits(p(0, 0), p(0, 0), horizontal, 0, 16, 1 as never)).toThrow(new TypeError('Invalid canvas default marker geometry.'));
    expect(() => at({ start: p(0, 0), segments: [{ type: 'Z' } as never] }, 0, 0, 16)).toThrow(new TypeError('Invalid canvas default marker segment.'));
  });

  it('exports frozen geometry that matches the canvas default arrow', () => {
    expect(WORKFLOW_DEFAULT_END_MARKER).toEqual({ viewBox: [-0.5, -0.5, 11, 11], path: 'M 0 0 L 10 5 L 0 10 z', vertices: [[0, 0], [10, 5], [0, 10]], refX: 9, refY: 5, orient: 'auto', markerUnits: 'userSpaceOnUse', outlineWidth: 1, sizeProperty: '--bh-flow-edge-marker', defaultSize: 16 });
    expect(Object.isFrozen(WORKFLOW_DEFAULT_END_MARKER) && Object.isFrozen(WORKFLOW_DEFAULT_END_MARKER.viewBox) && Object.isFrozen(WORKFLOW_DEFAULT_END_MARKER.vertices[1])).toBe(true);
  });
});
