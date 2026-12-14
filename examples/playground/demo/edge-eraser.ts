import type { RouteGeometry, WhiteboardPoint } from '@beehexa/graphkit';

/** A native-exact interior sample on a horizontal or vertical sweep, if available. */
export function axisAlignedSweepMidpoint(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>): WhiteboardPoint | undefined {
  if (![from.x, from.y, to.x, to.y].every(Number.isFinite) || (from.x !== to.x && from.y !== to.y)) return;
  const x = from.x / 2 + to.x / 2; const y = from.y / 2 + to.y / 2;
  if (![x, y].every(value => Number.isFinite(value) && Math.fround(value) === value) || x < Math.min(from.x, to.x) || x > Math.max(from.x, to.x) || y < Math.min(from.y, to.y) || y > Math.max(from.y, to.y)) return;
  return { x, y };
}

const floatBits = new DataView(new ArrayBuffer(8));
export const nextUp = (value: number): number => {
  if (value === Infinity) return value;
  if (value === 0) return Number.MIN_VALUE;
  floatBits.setFloat64(0, value, false); const bits = floatBits.getBigUint64(0, false);
  floatBits.setBigUint64(0, value > 0 ? bits + 1n : bits - 1n, false); return floatBits.getFloat64(0, false);
};
export const nextDown = (value: number) => -nextUp(-value);

/** Outward bound for the explicit arrow, including its round marker stroke. */
export const explicitMarkerBroadRadius = (size: number, scale: number) => nextUp(nextUp(size * scale) / 2);

/** Conservative route hull rejection; uncertain or invalid inputs continue to the worker. */
export function routeMayIntersectEraser(geometry: RouteGeometry, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, strokeRadius = 0): boolean {
  if (![from.x,from.y,to.x,to.y,radius,strokeRadius].every(Number.isFinite) || radius < 0 || strokeRadius < 0) return true;
  const valid = (point: Readonly<WhiteboardPoint>) => point && Number.isFinite(point.x) && Number.isFinite(point.y);
  if (!geometry || !valid(geometry.start) || !Array.isArray(geometry.segments)) return true;
  // Each Bézier lies within its control-point hull. Round the swept-box bounds
  // outward so a floating-point subtraction cannot omit a tangent.
  let x = geometry.start.x, y = geometry.start.y, right = x, bottom = y;
  const include = (point: WhiteboardPoint) => { x = Math.min(x, point.x); y = Math.min(y, point.y); right = Math.max(right, point.x); bottom = Math.max(bottom, point.y); };
  for (const segment of geometry.segments) {
    if (!segment || !valid(segment.to) || (segment.type !== 'L' && segment.type !== 'Q' && segment.type !== 'C') || (segment.type === 'Q' && !valid(segment.control)) || (segment.type === 'C' && (!valid(segment.control1) || !valid(segment.control2)))) return true;
    if (segment.type === 'Q') include(segment.control);
    if (segment.type === 'C') { include(segment.control1); include(segment.control2); }
    include(segment.to);
  }
  const total = nextUp(radius + strokeRadius);
  return !(nextUp(Math.max(from.x,to.x) + total) < x || nextDown(Math.min(from.x,to.x) - total) > right || nextUp(Math.max(from.y,to.y) + total) < y || nextDown(Math.min(from.y,to.y) - total) > bottom);
}

/** True only when a solid, regular single segment's end caps cannot be touched. */
export function canUseInteriorStroke(geometry: RouteGeometry, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, strokeRadius: number): boolean {
  if (!geometry || geometry.segments.length !== 1 || ![from.x,from.y,to.x,to.y,radius,strokeRadius].every(Number.isFinite) || radius < 0 || strokeRadius <= 0) return false;
  const segment = geometry.segments[0]!; const start = geometry.start; const end = segment.to;
  if (![start.x,start.y,end.x,end.y].every(Number.isFinite)) return false;
  if (segment.type === 'C') {
    const monotone = (a: number, b: number, c: number, d: number) => [a,b,c,d].every(Number.isFinite) && ((a < d && a <= b && b <= c && c <= d) || (a > d && a >= b && b >= c && c >= d));
    if (!monotone(start.x,segment.control1.x,segment.control2.x,end.x) && !monotone(start.y,segment.control1.y,segment.control2.y,end.y)) return false;
  } else if (segment.type !== 'L' || (start.x === end.x && start.y === end.y)) return false;
  const total = nextUp(radius + strokeRadius);
  const mayTouchEndpoint = (point: WhiteboardPoint) => nextDown(Math.min(from.x,to.x) - total) <= point.x && nextUp(Math.max(from.x,to.x) + total) >= point.x && nextDown(Math.min(from.y,to.y) - total) <= point.y && nextUp(Math.max(from.y,to.y) + total) >= point.y;
  return !mayTouchEndpoint(start) && !mayTouchEndpoint(end);
}

/** Accept only an exact absolute L/Q/C computed path matching the routed data. */
export function computedPathMatchesRoute(computed: string, geometry: RouteGeometry): boolean {
  const match = /^path\("([^"\\]*)"\)$/.exec(computed);
  if (!match || !geometry || !geometry.start || !Array.isArray(geometry.segments)) return false;
  const input = match[1]!; const pattern = /[MLQC]|[-+]?(?:(?:\d+\.?\d*)|(?:\.\d+))(?:[eE][-+]?\d+)?/g;
  const tokens: (string | number)[] = []; let last = 0; let found: RegExpExecArray | null;
  while ((found = pattern.exec(input))) {
    if (!/^[\s,]*$/.test(input.slice(last,found.index))) return false;
    const value = found[0]; tokens.push(/^[MLQC]$/.test(value) ? value : Number(value)); last = pattern.lastIndex;
  }
  if (!/^[\s,]*$/.test(input.slice(last))) return false;
  const expected: (string | number)[] = ['M',geometry.start.x,geometry.start.y];
  for (const segment of geometry.segments) {
    if (segment.type === 'L') expected.push('L',segment.to.x,segment.to.y);
    else if (segment.type === 'Q') expected.push('Q',segment.control.x,segment.control.y,segment.to.x,segment.to.y);
    else if (segment.type === 'C') expected.push('C',segment.control1.x,segment.control1.y,segment.control2.x,segment.control2.y,segment.to.x,segment.to.y);
    else return false;
  }
  return tokens.length === expected.length && tokens.every((value,index) => value === expected[index]);
}
