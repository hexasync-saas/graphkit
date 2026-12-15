import { describe, expect, it } from 'vitest';
import { whiteboardEraserHitsFilledEllipse, type WhiteboardFilledEllipse } from '../whiteboard-ellipse-hit.js';
import type { WhiteboardPoint } from '../whiteboard-geometry.js';

const ellipse = (a: number, b: number, strokeRadius = 0): WhiteboardFilledEllipse => ({ center: { x: 0, y: 0 }, axisX: { x: a, y: 0 }, axisY: { x: 0, y: b }, strokeRadius });
const point = (x: number, y: number): WhiteboardPoint => ({ x, y });

describe('eraser intersection with an authoritative filled ellipse', () => {
  it('finds swept intersections, endpoint containment and support on the segment', () => {
    const shape = ellipse(10, 1);
    expect(whiteboardEraserHitsFilledEllipse(point(-15, 0), point(15, 0), shape, 0)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(0, 0), point(0, 0), shape, 0)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(-5, 2), point(5, 2), shape, 1)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(20, 2), point(30, 2), shape, 1)).toBe(false);
    expect(whiteboardEraserHitsFilledEllipse(point(11, 0), point(20, 0), shape, 1)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(20, 0), point(30, 0), shape, 1)).toBe(false);
    expect(whiteboardEraserHitsFilledEllipse(point(5, 2), point(-5, 2), shape, 1)).toBe(true);
  });
  it('includes contact but distinguishes the next IEEE-754 value outside it', () => {
    const shape = ellipse(10, 1, 0.25);
    expect(whiteboardEraserHitsFilledEllipse(point(-5, 1.5), point(5, 1.5), shape, 0.25)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(-5, 1.5000000000000002), point(5, 1.5000000000000002), shape, 0.25)).toBe(false);
    expect(whiteboardEraserHitsFilledEllipse(point(0, 1.5), point(0, 1.5), shape, 0.25)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(0, 5), point(0, 5), shape, 0.25)).toBe(false);
  });
  it('honors rotation and shear in the supplied transformed unit-circle axes', () => {
    const rotated: WhiteboardFilledEllipse = { center: point(0, 0), axisX: point(0, 10), axisY: point(-1, 0) };
    expect(whiteboardEraserHitsFilledEllipse(point(1.5, -5), point(1.5, 5), rotated, 0.5)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(1.5000000000000002, -5), point(1.5000000000000002, 5), rotated, 0.5)).toBe(false);
    const shear: WhiteboardFilledEllipse = { center: point(0, 0), axisX: point(1, 0), axisY: point(2, 1) };
    expect(whiteboardEraserHitsFilledEllipse(point(2, 1), point(2, 1), shear, 0)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(-3, -2), point(3, 2), shear, 0)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(20, 20), point(21, 21), shear, 1)).toBe(false);
  });
  it('keeps extreme and subnormal finite input and a radius sum beyond Number.MAX_VALUE', () => {
    const min = Number.MIN_VALUE;
    expect(whiteboardEraserHitsFilledEllipse(point(2 * min, 0), point(2 * min, 0), ellipse(min, min), min)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(3 * min, 0), point(3 * min, 0), ellipse(min, min), min)).toBe(false);
    expect(whiteboardEraserHitsFilledEllipse(point(-1e308, 2 * min), point(1e308, 2 * min), ellipse(1e308, min), min)).toBe(true);
    const huge = Number.MAX_VALUE;
    expect(whiteboardEraserHitsFilledEllipse(point(huge, huge), point(huge, huge), ellipse(1, 1, huge), huge)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(huge, huge), point(huge, huge), { center: point(-huge, -huge), axisX: point(1, 0), axisY: point(0, 1), strokeRadius: huge }, huge / 2)).toBe(false);
  });
  it('rejects non-finite, negative-radius and singular geometry', () => {
    const a = point(0, 0); const b = point(1, 1);
    expect(() => whiteboardEraserHitsFilledEllipse(a, b, ellipse(1, 1), NaN)).toThrow(TypeError);
    expect(() => whiteboardEraserHitsFilledEllipse(a, b, ellipse(1, 1, -1), 1)).toThrow(TypeError);
    expect(() => whiteboardEraserHitsFilledEllipse(a, point(Infinity, 0), ellipse(1, 1), 1)).toThrow(TypeError);
    expect(() => whiteboardEraserHitsFilledEllipse(a, b, ellipse(1, 0), 1)).toThrow(TypeError);
  });
});

it('respects the support point projection onto the finite segment for sheared and reflected ellipses', () => {
  // The upper support point of either ellipse is (2, 1). A radius-0.5
  // horizontal segment at y=1.5 touches only when it contains x=2.
  for (const axisX of [point(1, 0), point(-1, 0)]) {
    const shape: WhiteboardFilledEllipse = { center: point(0, 0), axisX, axisY: point(2, 1) };
    expect(whiteboardEraserHitsFilledEllipse(point(1.9, 1.5), point(2.1, 1.5), shape, 0.5)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(2.1, 1.5), point(1.9, 1.5), shape, 0.5)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(-2.1, 1.5), point(-1.9, 1.5), shape, 0.5)).toBe(false);
    expect(whiteboardEraserHitsFilledEllipse(point(-1.9, 1.5), point(-2.1, 1.5), shape, 0.5)).toBe(false);
    expect(whiteboardEraserHitsFilledEllipse(point(1, 1), point(3, 1), shape, 0)).toBe(true);
    expect(whiteboardEraserHitsFilledEllipse(point(1, 1.0000000000000002), point(3, 1.0000000000000002), shape, 0)).toBe(false);
  }
});
