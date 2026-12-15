import type { RouteGeometry } from './routing/geometry.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers, rational, subtract, multiply, divide, trim, remainder, type Rational, type Polynomial } from './whiteboard-exact-arithmetic.js';

const zero = (): Rational => [0n, 1n];
const add = (a: Rational, b: Rational): Rational => subtract(a, [-b[0], b[1]]);
const negative = (a: Polynomial): Polynomial => a.map(([n, d]) => [-n, d]);
function sum(a: Polynomial, b: Polynomial): Polynomial {
  return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => add(a[i] ?? zero(), b[i] ?? zero())));
}
const difference = (a: Polynomial, b: Polynomial) => sum(a, negative(b));
function product(a: Polynomial, b: Polynomial): Polynomial {
  const result: Polynomial = Array.from({ length: a.length + b.length - 1 }, zero);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) result[i + j] = add(result[i + j]!, multiply(a[i]!, b[j]!));
  return trim(result);
}
const scale = (a: Polynomial, n: Rational): Polynomial => trim(a.map(value => multiply(value, n)));
function quotient(dividend: Polynomial, divisor: Polynomial): Polynomial {
  const value = dividend.slice(), out: Polynomial = Array.from({ length: Math.max(1, value.length - divisor.length + 1) }, zero);
  while (value.length >= divisor.length && value.at(-1)![0] !== 0n) {
    const offset = value.length - divisor.length, factor = divide(value.at(-1)!, divisor.at(-1)!); out[offset] = factor;
    for (let i = 0; i < divisor.length; i++) value[offset + i] = subtract(value[offset + i]!, multiply(factor, divisor[i]!));
    trim(value);
  }
  return trim(out);
}
const isZero = (p: Polynomial) => p.length === 1 && p[0]![0] === 0n;
function polynomialGcd(left: Polynomial, right: Polynomial): Polynomial {
  let a = left, b = right;
  while (!isZero(b)) { const r = remainder(a, b); a = b; b = r; }
  return isZero(a) ? [zero()] : scale(a, divide(rational(1n), a.at(-1)!));
}
const derivative = (a: Polynomial): Polynomial => trim(a.slice(1).map((v, i) => multiply(v, rational(BigInt(i + 1))))); 
function evaluate(p: Polynomial, x: Rational): Rational {
  let result = zero(); for (let i = p.length - 1; i >= 0; i--) result = add(multiply(result, x), p[i]!); return result;
}
function sturm(p: Polynomial): Polynomial[] {
  if (p.length === 1) return [p];
  const chain = [p, derivative(p)];
  while (!isZero(chain.at(-1)!)) {
    const next = negative(remainder(chain.at(-2)!, chain.at(-1)!));
    if (isZero(next)) break; chain.push(next);
  }
  return chain;
}
function changes(chain: Polynomial[], x: Rational): number {
  let previous = 0, count = 0;
  for (const p of chain) { const n = evaluate(p, x)[0]; const sign = n > 0n ? 1 : n < 0n ? -1 : 0; if (sign && previous && sign !== previous) count++; if (sign) previous = sign; }
  return count;
}
const openCount = (chain: Polynomial[], p: Polynomial, a: Rational, b: Rational) => changes(chain, a) - changes(chain, b) - (evaluate(p, b)[0] === 0n ? 1 : 0);
/** Determine whether every polynomial is nonnegative at some t in [0,1]. */
function feasible(inputs: Polynomial[]): boolean {
  const polys = inputs.filter(p => !isZero(p));
  if (!polys.length) return true;
  const satisfies = (t: Rational) => polys.every(p => evaluate(p, t)[0] >= 0n);
  const zeroPoint = rational(0n), one = rational(1n);
  if (satisfies(zeroPoint) || satisfies(one)) return true;
  let boundaries: Polynomial = [one];
  for (const p of polys) if (p.length > 1) boundaries = product(boundaries, p);
  if (boundaries.length === 1) return false;
  boundaries = quotient(boundaries, polynomialGcd(boundaries, derivative(boundaries)));
  const chain = sturm(boundaries);
  const stack: Array<{ a: Rational; b: Rational; count: number }> = [{ a: zeroPoint, b: one, count: openCount(chain, boundaries, zeroPoint, one) }];
  while (stack.length) {
    const { a, b, count } = stack.pop()!;
    if (!count) continue;
    if (count === 1 && evaluate(boundaries, a)[0] !== 0n && evaluate(boundaries, b)[0] !== 0n) {
      if (satisfies(a) || satisfies(b)) return true;
      let all = true;
      for (const p of polys) {
        const common = polynomialGcd(boundaries, p);
        if (common.length > 1 && openCount(sturm(common), common, a, b) > 0) continue;
        if (evaluate(p, a)[0] < 0n) { all = false; break; }
      }
      if (all) return true;
      continue;
    }
    const mid = divide(add(a, b), rational(2n));
    if (evaluate(boundaries, mid)[0] === 0n && satisfies(mid)) return true;
    stack.push({ a, b: mid, count: openCount(chain, boundaries, a, mid) }, { a: mid, b, count: openCount(chain, boundaries, mid, b) });
  }
  return false;
}
function bezier(values: bigint[]): Polynomial {
  const [a,b,c,d] = values;
  if (values.length === 2) return [rational(a!), rational(b! - a!)];
  if (values.length === 3) return [rational(a!), rational(2n * (b! - a!)), rational(a! - 2n * b! + c!)];
  return [rational(a!), rational(3n * (b! - a!)), rational(3n * (a! - 2n * b! + c!)), rational(-a! + 3n * b! - 3n * c! + d!)];
}
/**
 * Opt-in intersection of an authoritative L/Q/C centerline and the full
 * eraser segment, expanded by a nonnegative isotropic radius. The host owns
 * stroke width, caps, clipping, markers, dashes and transforms. Numbers are
 * treated as exact dyadics. This synchronous exact algorithm can be expensive
 * for nearly coincident roots and extreme exponents; there is no cancellation
 * during a call. Hosts needing responsiveness should run it in a worker.
 */
export function whiteboardEraserHitsRoute(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, geometry: Readonly<RouteGeometry>, radius = 0, strokeRadius = 0): boolean {
  if (!from || !to || !geometry || !geometry.start || !Array.isArray(geometry.segments) || !Number.isFinite(radius) || radius < 0 || !Number.isFinite(strokeRadius) || strokeRadius < 0) throw new TypeError('Invalid eraser route geometry.');
  const valid = (point: Readonly<WhiteboardPoint>) => point && Number.isFinite(point.x) && Number.isFinite(point.y);
  if (!valid(from) || !valid(to) || !valid(geometry.start)) throw new TypeError('Invalid eraser route point.');
  // Validate the complete route before an early hit, matching path validation.
  for (const segment of geometry.segments) {
    if (!segment || !valid(segment.to) || (segment.type !== 'L' && segment.type !== 'Q' && segment.type !== 'C') || (segment.type === 'Q' && !valid(segment.control)) || (segment.type === 'C' && (!valid(segment.control1) || !valid(segment.control2)))) throw new TypeError('Invalid eraser route segment.');
  }
  let start = geometry.start;
  for (const segment of geometry.segments) {
    if (!segment || !valid(segment.to)) throw new TypeError('Invalid eraser route segment.');
    const points = segment.type === 'L' ? [start, segment.to] : segment.type === 'Q' && valid(segment.control) ? [start, segment.control, segment.to] : segment.type === 'C' && valid(segment.control1) && valid(segment.control2) ? [start, segment.control1, segment.control2, segment.to] : undefined;
    if (!points) throw new TypeError('Invalid eraser route segment.');
    const values = dyadicIntegers([from.x,from.y,to.x,to.y,radius,strokeRadius,...points.flatMap(p => [p.x,p.y])]);
    const [ax,ay,bx,by,eraser,stroke] = values as [bigint,bigint,bigint,bigint,bigint,bigint]; const r = eraser + stroke;
    // A Bézier is contained in its control-point convex hull. Test its AABB
    // using exact integers before performing root isolation.
    const coordinates = (axis: number) => points.map((_, i) => values[6 + 2 * i + axis]!);
    const separated = (first: bigint, last: bigint, coords: bigint[]) => {
      let lo = coords[0]!, hi = lo;
      for (const value of coords) { if (value < lo) lo = value; if (value > hi) hi = value; }
      return hi + r < (first < last ? first : last) || lo - r > (first > last ? first : last);
    };
    if (separated(ax, bx, coordinates(0)) || separated(ay, by, coordinates(1))) { start = segment.to; continue; }
    const x = bezier(points.map((_, i) => values[6 + 2*i]!)); const y = bezier(points.map((_, i) => values[7 + 2*i]!));
    const dx = bx - ax, dy = by - ay, rr = r * r;
    const disk = (cx: bigint, cy: bigint) => { const u = difference(x, [rational(cx)]), v = difference(y, [rational(cy)]); return difference([rational(rr)], sum(product(u,u), product(v,v))); };
    if (feasible([disk(ax,ay)]) || feasible([disk(bx,by)])) return true;
    const length = dx*dx + dy*dy;
    if (length !== 0n) {
      const ux = difference(x, [rational(ax)]), uy = difference(y, [rational(ay)]);
      const projection = sum(scale(ux,rational(dx)),scale(uy,rational(dy)));
      const cross = difference(scale(ux,rational(dy)),scale(uy,rational(dx)));
      if (feasible([projection, difference([rational(length)],projection), difference([rational(rr*length)],product(cross,cross))])) return true;
    }
    start = segment.to;
  }
  return false;
}

