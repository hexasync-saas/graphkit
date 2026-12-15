import type { WhiteboardPoint } from './whiteboard-geometry.js';

/** Authoritative, unclipped filled ellipse in the same coordinates as the eraser. */
export interface WhiteboardFilledEllipse {
  readonly center: Readonly<WhiteboardPoint>;
  /** First column of the nonsingular transform from the unit circle. */
  readonly axisX: Readonly<WhiteboardPoint>;
  /** Second column of the nonsingular transform from the unit circle. */
  readonly axisY: Readonly<WhiteboardPoint>;
  /** Radius of an isotropic solid stroke in the same coordinates; defaults to zero. */
  readonly strokeRadius?: number;
}

import { dyadicIntegers, squarePolynomial, realRootCount } from './whiteboard-exact-arithmetic.js';

/** Compare a√s−b with zero without rounding a square root. */
function radicalNonnegative(a: bigint, b: bigint, s: bigint): boolean {
  if (a === 0n) return b <= 0n;
  if (a > 0n && b <= 0n) return true;
  if (a < 0n && b >= 0n) return false;
  return a > 0n ? a * a * s >= b * b : a * a * s <= b * b;
}
function nextUp(value: number): number {
  if (value === Infinity) return value;
  if (value === 0) return Number.MIN_VALUE;
  const bits = new DataView(new ArrayBuffer(8)); bits.setFloat64(0, value, false);
  const raw = bits.getBigUint64(0, false); bits.setBigUint64(0, value > 0 ? raw + 1n : raw - 1n, false);
  return bits.getFloat64(0, false);
}
const nextDown = (value: number) => -nextUp(-value);

/**
 * Tests the complete eraser segment against a filled, unclipped ellipse plus
 * its isotropic solid stroke. Coordinates, axes and both radii share one space.
 * The host supplies authoritative geometry; this function does not inspect DOM,
 * clipping, paint, visibility or nonuniform screen-space stroke transforms.
 *
 * A conservative AABB rejects clear misses. The narrow phase evaluates the
 * segment/ellipse quadratic, an exact support-point test, and at most two
 * quartic Sturm chains for the endpoint disks. Finite input doubles are treated
 * as exact dyadic values, including their two radii separately, so tangency and
 * sums beyond Number.MAX_VALUE do not rely on a fixed epsilon. Polynomial degree
 * and geometric operation count are constant; BigInt bit-cost depends on input
 * exponents and root coefficients. No graph-size limit or benchmark is implied.
 */
export function whiteboardEraserHitsFilledEllipse(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, ellipse: Readonly<WhiteboardFilledEllipse>, eraserRadius = 0): boolean {
  if (!from || !to || !ellipse || !ellipse.center || !ellipse.axisX || !ellipse.axisY) throw new TypeError('Ellipse and eraser coordinates are required.');
  const { x: x0, y: y0 } = from; const { x: x1, y: y1 } = to;
  const { x: cx, y: cy } = ellipse.center; const { x: m11, y: m21 } = ellipse.axisX; const { x: m12, y: m22 } = ellipse.axisY;
  const strokeRadius = ellipse.strokeRadius === undefined ? 0 : ellipse.strokeRadius;
  const values = [cx, cy, m11, m12, m21, m22, x0, y0, x1, y1, eraserRadius, strokeRadius];
  if (!values.every(Number.isFinite) || eraserRadius < 0 || strokeRadius < 0) throw new TypeError('Ellipse and eraser values must be finite, with nonnegative radii.');
  let integers: bigint[] | undefined;
  const determinant = m11 * m22 - m12 * m21;
  if (!Number.isFinite(determinant) || determinant === 0) {
    integers = dyadicIntegers(values);
    if (integers[2]! * integers[5]! - integers[3]! * integers[4]! === 0n) throw new TypeError('Ellipse axes must form a nonsingular transform.');
  }
  // Every arithmetic step expands outward, including overflow to infinity.
  const radiusBound = nextUp(eraserRadius + strokeRadius);
  const extentX = nextUp(Math.abs(m11) + Math.abs(m12)); const extentY = nextUp(Math.abs(m21) + Math.abs(m22));
  const separates = (a: number, b: number, center: number, extent: number) => nextUp(center + extent) < nextDown(Math.min(a, b) - radiusBound) || nextDown(center - extent) > nextUp(Math.max(a, b) + radiusBound);
  if (separates(x0, x1, cx, extentX) || separates(y0, y1, cy, extentY)) return false;

  const [C0, C1, M11, M12, M21, M22, A0, A1, B0, B1, R0, R1] = integers ?? dyadicIntegers(values);
  const c0 = C0!, c1 = C1!, m00 = M11!, m01 = M12!, m10 = M21!, m11i = M22!;
  const a0 = A0!, a1 = A1!, b0 = B0!, b1 = B1!, radius = R0! + R1!;
  const det = m00 * m11i - m01 * m10;
  const endpointHits = (p0: bigint, p1: bigint): boolean => {
    const dx = c0 - p0; const dy = c1 - p1;
    const u = m11i * dx - m01 * dy; const v = -m10 * dx + m00 * dy;
    if (u * u + v * v <= det * det) return true;
    // Rational parameterization of the transformed circle yields a quartic;
    // a real root is a boundary contact. The omitted t=∞ point is checked by
    // the leading coefficient, and a negative endpoint means it is already in.
    const x = [dx + m00, 2n * m01, dx - m00]; const y = [dy + m10, 2n * m11i, dy - m10];
    const xx = squarePolynomial(x), yy = squarePolynomial(y), unit = [1n, 0n, 2n, 0n, 1n];
    const coefficients = xx.map((value, index) => value + yy[index]! - radius * radius * unit[index]!);
    return coefficients[0]! <= 0n || coefficients[4]! <= 0n || realRootCount(coefficients) > 0;
  };
  const dx = b0 - a0; const dy = b1 - a1; const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0n) return endpointHits(a0, a1);
  // Test segment against the filled ellipse by minimizing its quadratic in t.
  const x = a0 - c0, y = a1 - c1;
  const px = m11i * x - m01 * y, py = -m10 * x + m00 * y;
  const ex = m11i * dx - m01 * dy, ey = -m10 * dx + m00 * dy;
  const q = ex * ex + ey * ey, p = 2n * (px * ex + py * ey), h = px * px + py * py - det * det;
  if (h <= 0n || q + p + h <= 0n || (p < 0n && -p < 2n * q && 4n * q * h - p * p <= 0n)) return true;
  // If the supporting line is outside the ellipse, its nearest ellipse point
  // is given by the support map. Compare its gap and projection exactly.
  const ux = -dy, uy = dx;
  const qxx = m00 * m00 + m01 * m01, qxy = m00 * m10 + m01 * m11i, qyy = m10 * m10 + m11i * m11i;
  const offset = ux * (c0 - a0) + uy * (c1 - a1);
  const supportSquared = qxx * ux * ux + 2n * qxy * ux * uy + qyy * uy * uy;
  if (offset * offset > supportSquared) {
    const gap = offset * offset - supportSquared - radius * radius * lengthSquared;
    if (gap <= 0n || gap * gap <= 4n * supportSquared * radius * radius * lengthSquared) {
      const projection = (c0 - a0) * dx + (c1 - a1) * dy;
      const sign = offset < 0n ? -1n : 1n;
      const shift = sign * ((qxx * ux + qxy * uy) * dx + (qxy * ux + qyy * uy) * dy);
      if (radicalNonnegative(projection, shift, supportSquared) && radicalNonnegative(lengthSquared - projection, -shift, supportSquared)) return true;
    }
  }
  return endpointHits(a0, a1) || endpointHits(b0, b1);
}
