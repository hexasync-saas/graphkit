import { describe, expect, it } from 'vitest'
import { geometryEntersEllipse, geometryEntersHalfPlanes, geometryEntersObstacles, type RouteGeometry } from './geometry.js'

describe('open obstacle intersections', () => {
  const box = [{ x0: 500_035, y0: 0, x1: 500_037, y1: 20 }]
  it('detects a tiny obstacle along very long line, quadratic and cubic segments', () => {
    const start = { x: 0, y: 10 }; const end = { x: 1_000_000, y: 10 }
    const geometries: RouteGeometry[] = [
      { start, segments: [{ type: 'L', to: end }] },
      { start, segments: [{ type: 'Q', control: { x: 300_000, y: 10 }, to: end }] },
      { start, segments: [{ type: 'C', control1: { x: 20, y: 10 }, control2: { x: 999_980, y: 10 }, to: end }] },
    ]
    for (const geometry of geometries) expect(geometryEntersObstacles(geometry, box)).toBe(true)
  })
  it('does not mark a boundary touch or a curve remaining outside as blocked', () => {
    const boundary: RouteGeometry = { start: { x: 0, y: 0 }, segments: [{ type: 'L', to: { x: 1_000_000, y: 0 } }] }
    const tangent: RouteGeometry = { start: { x: 0, y: -10 }, segments: [{ type: 'Q', control: { x: 500_000, y: 10 }, to: { x: 1_000_000, y: -10 } }] }
    expect(geometryEntersObstacles(boundary, box)).toBe(false)
    expect(geometryEntersObstacles(tangent, [{ x0: 499_999, y0: 0, x1: 500_001, y1: 20 }])).toBe(false)
  })
  it('detects an intersection after a curve reverses direction', () => {
    const geometry: RouteGeometry = { start: { x: 0, y: 10 }, segments: [{ type: 'C', control1: { x: 1_000_000, y: 10 }, control2: { x: -1_000_000, y: 10 }, to: { x: 0, y: 10 } }] }
    expect(geometryEntersObstacles(geometry, [{ x0: 200_001, y0: 5, x1: 200_002, y1: 15 }])).toBe(true)
  })
  it('detects a narrow intersection and leaves a nearby open boundary clear', () => {
    const geometry: RouteGeometry = { start: { x: 0, y: 10 }, segments: [{ type: 'C', control1: { x: 0, y: 10 }, control2: { x: 1_000_000, y: 10 }, to: { x: 1_000_000, y: 10 } }] }
    expect(geometryEntersObstacles(geometry, [{ x0: 500_035, y0: 9.999999, x1: 500_035.000001, y1: 10.000001 }])).toBe(true)
    expect(geometryEntersObstacles(geometry, [{ x0: 500_035, y0: 10, x1: 500_035.000001, y1: 11 }])).toBe(false)
  })
  it('detects long geometry entering an ellipse and ignores a tangent', () => {
    const crossing: RouteGeometry = { start: { x: -1_000_000, y: 0 }, segments: [{ type: 'C', control1: { x: -999_980, y: 0 }, control2: { x: 999_980, y: 0 }, to: { x: 1_000_000, y: 0 } }] }
    const tangent: RouteGeometry = { start: { x: -1_000_000, y: 1 }, segments: [{ type: 'L', to: { x: 1_000_000, y: 1 } }] }
    expect(geometryEntersEllipse(crossing, { x: 35, y: 0 }, 1, 1)).toBe(true)
    expect(geometryEntersEllipse(tangent, { x: 35, y: 0 }, 1, 1)).toBe(false)
  })
  it('detects repeated ellipse entries and linear half-plane intersections', () => {
    const reverse: RouteGeometry = { start: { x: 0, y: 0 }, segments: [{ type: 'C', control1: { x: 1_000, y: 0 }, control2: { x: -1_000, y: 0 }, to: { x: 0, y: 0 } }] }
    expect(geometryEntersEllipse(reverse, { x: 200, y: 0 }, 1, 1)).toBe(true)
    const planes = [(p: { x: number; y: number }) => p.x - 200, (p: { x: number; y: number }) => 201 - p.x, (p: { x: number; y: number }) => 1 - p.y, (p: { x: number; y: number }) => p.y + 1]
    expect(geometryEntersHalfPlanes(reverse, planes)).toBe(true)
  })
  it('detects long crossings of diamond and hexagon half-planes while preserving tangent boundaries', () => {
    const path: RouteGeometry = { start: { x: -1_000_000, y: 0 }, segments: [{ type: 'C', control1: { x: -900_000, y: 0 }, control2: { x: 900_000, y: 0 }, to: { x: 1_000_000, y: 0 } }] }
    const diamond = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => (p: { x: number; y: number }) => 1 - sx * p.x - sy * p.y))
    const hexagon = [(p: { x: number; y: number }) => p.y + 1, (p: { x: number; y: number }) => 1 - p.y,
      ...[-1, 1].map((sign) => (p: { x: number; y: number }) => p.x + 2 - sign * p.y),
      ...[-1, 1].map((sign) => (p: { x: number; y: number }) => 2 - p.x - sign * p.y)]
    expect(geometryEntersHalfPlanes(path, diamond)).toBe(true)
    expect(geometryEntersHalfPlanes(path, hexagon)).toBe(true)
    const tangent: RouteGeometry = { start: { x: -1_000_000, y: 1 }, segments: [{ type: 'L', to: { x: 1_000_000, y: 1 } }] }
    expect(geometryEntersHalfPlanes(tangent, diamond)).toBe(false)
    expect(geometryEntersHalfPlanes(tangent, hexagon)).toBe(false)
  })
  it('detects a tiny ellipse crossed by finite extreme coordinates without overflow', () => {
    const line: RouteGeometry = { start: { x: -1e300, y: 0 }, segments: [{ type: 'L', to: { x: 1e300, y: 0 } }] }
    expect(geometryEntersEllipse(line, { x: 0, y: 0 }, 1e-300, 1e-300)).toBe(true)
    expect(geometryEntersEllipse(line, { x: 1e290, y: 0 }, 1e-300, 1e-300)).toBe(true)
    const tangent: RouteGeometry = { start: { x: -1e300, y: 1e-300 }, segments: [{ type: 'L', to: { x: 1e300, y: 1e-300 } }] }
    expect(geometryEntersEllipse(tangent, { x: 0, y: 0 }, 1e-300, 1e-300)).toBe(false)
  })
})
