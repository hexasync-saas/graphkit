import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';
import { exactSegmentsWithinDistance } from './whiteboard-axis-butt-hit.js';

/** Coordinates are graph-space; points inside an annotation are local to its top-left. */
export interface WhiteboardPoint { x: number; y: number }
export interface WhiteboardRect extends WhiteboardPoint { width: number; height: number }
export interface WhiteboardAnnotation extends WhiteboardRect { kind: 'rectangle' | 'freehand'; points: WhiteboardPoint[] }

const finite = (point: WhiteboardPoint) => Number.isFinite(point.x) && Number.isFinite(point.y);
const checkPoints = (points: readonly WhiteboardPoint[]) => { if (!points.every(finite)) throw new TypeError('Whiteboard points must have finite coordinates.'); };
const cross = (a: WhiteboardPoint, b: WhiteboardPoint, c: WhiteboardPoint) => {
  // Only the sign is used. Scale each axis independently before multiplying,
  // including when a difference between two finite coordinates overflows.
  const delta = (p: number, q: number, origin: number): [number, number] => {
    const first = p - origin; const second = q - origin;
    if (Number.isFinite(first) && Number.isFinite(second)) {
      const scale = Math.max(Math.abs(first), Math.abs(second));
      return scale ? [first / scale, second / scale] : [0, 0];
    }
    const scale = Math.max(Math.abs(p), Math.abs(q), Math.abs(origin));
    return [p / scale - origin / scale, q / scale - origin / scale];
  };
  const [bx, cx] = delta(b.x, c.x, a.x); const [by, cy] = delta(b.y, c.y, a.y);
  return bx * cy - by * cx;
};
const onSegment = (a: WhiteboardPoint, b: WhiteboardPoint, p: WhiteboardPoint) => cross(a, b, p) === 0 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
const intersects = (a: WhiteboardPoint, b: WhiteboardPoint, c: WhiteboardPoint, d: WhiteboardPoint) => {
  const abC = cross(a, b, c); const abD = cross(a, b, d); const cdA = cross(c, d, a); const cdB = cross(c, d, b);
  return ((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0)) || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
};
const pointInside = (p: WhiteboardPoint, polygon: readonly WhiteboardPoint[]) => {
  if (polygon.length === 1) return p.x === polygon[0]!.x && p.y === polygon[0]!.y;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j]!; const b = polygon[i]!;
    if (onSegment(a, b, p)) return true;
    // Compare orientation instead of computing the intersection coordinate,
    // whose intermediate products can overflow even for finite inputs.
    if ((a.y > p.y) !== (b.y > p.y) && (b.y > a.y ? cross(a, b, p) > 0 : cross(a, b, p) < 0)) inside = !inside;
  }
  return inside;
};
const rectCorners = (r: WhiteboardRect): WhiteboardPoint[] => [{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y }, { x: r.x + r.width, y: r.y + r.height }, { x: r.x, y: r.y + r.height }];
const checkRect = (r: WhiteboardRect) => { if (!finite(r) || !Number.isFinite(r.width) || !Number.isFinite(r.height) || r.width < 0 || r.height < 0 || !Number.isFinite(r.x + r.width) || !Number.isFinite(r.y + r.height)) throw new TypeError('Invalid whiteboard rectangle.'); };

/** A rectangle can be drawn in any direction; a stroke must contain at least one point. */
export function createWhiteboardAnnotation(kind: 'rectangle' | 'freehand', points: readonly WhiteboardPoint[]): WhiteboardAnnotation {
  if ((kind !== 'rectangle' && kind !== 'freehand') || points.length === 0 || (kind === 'rectangle' && points.length !== 2)) throw new TypeError('Invalid annotation input.');
  checkPoints(points);
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of points) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const result = { kind, x: minX, y: minY, width: maxX - minX, height: maxY - minY, points: kind === 'freehand' ? points.map(p => ({ x: p.x - minX, y: p.y - minY })) : [] };
  checkRect(result); checkPoints(result.points); return result;
}

/** An odd-covered lasso segment in the open rectangle separates inside from outside.
 * Group collinear segments and XOR endpoint intervals, so retraced strokes cancel.
 * The orientation predicate shares the finite floating-point limits of `cross`.
 */
type ParityGroup = { a: WhiteboardPoint; b: WhiteboardPoint; useX: boolean; endpoints: { value: number; point: WhiteboardPoint }[]; sortedEndpoints?: { value: number; point: WhiteboardPoint }[] };
function prepareParityGroups(segments: readonly (readonly [WhiteboardPoint, WhiteboardPoint])[]): ParityGroup[] {
  const groups: ParityGroup[] = [];
  for (const [a, b] of segments) {
    if (a.x === b.x && a.y === b.y) continue;
    let group = groups.find(item => cross(item.a, item.b, a) === 0 && cross(item.a, item.b, b) === 0);
    if (!group) { group = { a, b, useX: a.x !== b.x, endpoints: [] }; groups.push(group); }
    group.endpoints.push({ value: group.useX ? a.x : a.y, point: a }, { value: group.useX ? b.x : b.y, point: b });
  }
  return groups;
}
function hasInteriorParityBoundary(segments: readonly (readonly [WhiteboardPoint, WhiteboardPoint])[], rect: WhiteboardRect, corners: readonly WhiteboardPoint[], prepared?: () => readonly ParityGroup[]): boolean {
  if (rect.width === 0 || rect.height === 0) return false;
  const groups = prepared ? prepared() : prepareParityGroups(segments);
  const intersectsInterior = (a: WhiteboardPoint, b: WhiteboardPoint) => {
    const right = rect.x + rect.width; const bottom = rect.y + rect.height;
    if (Math.max(a.x, b.x) <= rect.x || Math.min(a.x, b.x) >= right || Math.max(a.y, b.y) <= rect.y || Math.min(a.y, b.y) >= bottom) return false;
    let positive = false; let negative = false;
    for (const corner of corners) { const side = cross(a, b, corner); positive ||= side > 0; negative ||= side < 0; }
    return positive && negative;
  };
  for (const group of groups) {
    // The prepared groups belong to one detached gesture. Sort each group
    // only when first visited, preserving the stable order of equal endpoints.
    const sortEndpoints = (items: ParityGroup['endpoints']) => items.sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0);
    const endpoints = prepared ? group.sortedEndpoints ??= sortEndpoints(group.endpoints.slice()) : sortEndpoints(group.endpoints);
    let odd = false; let previous: WhiteboardPoint | undefined;
    for (let i = 0; i < endpoints.length;) {
      const endpoint = endpoints[i]!;
      if (odd && previous && intersectsInterior(previous, endpoint.point)) return true;
      let end = i + 1; while (end < endpoints.length && endpoints[end]!.value === endpoint.value) end++;
      if ((end - i) % 2) odd = !odd;
      previous = endpoint.point; i = end;
    }
  }
  return false;
}

/** Boundary contact counts as intersection. Full mode includes boundary and checks concave notches. */
type LassoSideBatch = (queries: readonly WhiteboardPoint[], segments: readonly (readonly [WhiteboardPoint, WhiteboardPoint])[], horizontal: boolean) => readonly boolean[];
type LassoSegment = readonly [WhiteboardPoint, WhiteboardPoint];
const lassoSegments = (polygon: readonly WhiteboardPoint[]): readonly LassoSegment[] => polygon.length === 1 ? [[polygon[0]!, polygon[0]!] as const] : polygon.map((p, i) => [p, polygon[(i + 1) % polygon.length]!] as const);
function evaluateLassoHitsRect(polygon: readonly WhiteboardPoint[], rect: WhiteboardRect, mode: 'full' | 'partial', boundary?: { intersectsInterior(rect: Readonly<WhiteboardRect>): boolean }, pointIndex?: { contains(point: Readonly<WhiteboardPoint>): boolean }, sideBatch?: LassoSideBatch, preparedSegments?: readonly LassoSegment[], preparedGroups?: () => readonly ParityGroup[]): boolean {
  if (!preparedSegments) checkPoints(polygon); checkRect(rect);
  if (mode !== 'full' && mode !== 'partial') throw new TypeError('Invalid lasso mode.');
  if (!polygon.length) return false;
  const contains = pointIndex ? (point: WhiteboardPoint) => pointIndex.contains(point) : (point: WhiteboardPoint) => pointInside(point, polygon);
  const corners = rectCorners(rect); const cornersIn = corners.map(contains);
  const inRect = (p: WhiteboardPoint) => p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height;
  const segments = preparedSegments ?? lassoSegments(polygon);
  if (mode === 'partial') return cornersIn.some(Boolean) || polygon.some(inRect) || segments.some(([a, b]) => corners.some((c, i) => intersects(a, b, c, corners[(i + 1) % 4]!)));
  if (!cornersIn.every(Boolean)) return false;
  // Split each rectangle edge at lasso crossings and check all resulting intervals.
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!; const b = corners[(i + 1) % 4]!; const ts = [0, 1];
    for (const [c, d] of segments) {
      const normalized = (origin: number, first: number, second: number, third: number) => {
        const differences = [first - origin, second - origin, third - origin];
        if (differences.every(Number.isFinite)) {
          const scale = Math.max(...differences.map(Math.abs)) || 1;
          return differences.map(value => value / scale);
        }
        const scale = Math.max(Math.abs(origin), Math.abs(first), Math.abs(second), Math.abs(third)) || 1;
        return [first / scale - origin / scale, second / scale - origin / scale, third / scale - origin / scale];
      };
      const [dx, cx, dx2] = normalized(a.x, b.x, c.x, d.x) as [number, number, number];
      const [dy, cy, dy2] = normalized(a.y, b.y, c.y, d.y) as [number, number, number];
      const ex = dx2 - cx; const ey = dy2 - cy; const den = dx * ey - dy * ex;
      if (den !== 0) { const t = (cx * ey - cy * ex) / den; const u = (cx * dy - cy * dx) / den; if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t); }
    }
    ts.sort((x, y) => x - y);
    if (sideBatch) {
      const points: WhiteboardPoint[] = [];
      for (let j = 1; j < ts.length; j++) { const t = (ts[j - 1]! + ts[j]!) / 2; points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
      if (sideBatch(points, segments, i % 2 === 0).some(value => !value)) return false;
    } else {
      for (let j = 1; j < ts.length; j++) { const t = (ts[j - 1]! + ts[j]!) / 2; if (!contains({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return false; }
    }
  }
  return !(boundary ? boundary.intersectsInterior(rect) : hasInteriorParityBoundary(segments, rect, corners, preparedGroups));
}

export function whiteboardLassoHitsRect(polygon: readonly WhiteboardPoint[], rect: WhiteboardRect, mode: 'full' | 'partial' = 'partial'): boolean {
  return evaluateLassoHitsRect(polygon, rect, mode);
}

/** Internal evaluator for one detached gesture; host rectangles are checked on every call. */
export function createWhiteboardLassoEvaluator(polygon: readonly WhiteboardPoint[]): (rect: WhiteboardRect, mode?: 'full' | 'partial') => boolean {
  const snapshot = polygon.map(point => ({ x: point.x, y: point.y }));
  checkPoints(snapshot);
  const segments = lassoSegments(snapshot);
  // Build only if a full-containment rectangle reaches the boundary check.
  // Grouping is quadratic in the worst case and is shared across rectangles;
  // no mutable host rectangle or callback result is retained here.
  let groups: ParityGroup[] | undefined;
  const preparedGroups = () => groups ??= prepareParityGroups(segments);
  return (rect, mode = 'partial') => evaluateLassoHitsRect(snapshot, rect, mode, undefined, undefined, undefined, segments, preparedGroups);
}

/** Internal full-mode evaluator for a boundary prepared from the same plain polygon snapshot. */
export function whiteboardLassoFullHitsRectWithBoundary(polygon: readonly WhiteboardPoint[], rect: WhiteboardRect, boundary: { intersectsInterior(rect: Readonly<WhiteboardRect>): boolean }, pointIndex?: { contains(point: Readonly<WhiteboardPoint>): boolean }, sideBatch?: LassoSideBatch): boolean {
  return evaluateLassoHitsRect(polygon, rect, 'full', boundary, pointIndex, sideBatch);
}

/** Internal frame evaluator. Its boundary, point index and batch evaluator must use this same immutable polygon. */
export function createWhiteboardLassoFullEvaluator(polygon: readonly WhiteboardPoint[], boundary: { intersectsInterior(rect: Readonly<WhiteboardRect>): boolean }, pointIndex?: { contains(point: Readonly<WhiteboardPoint>): boolean }, sideBatch?: LassoSideBatch): (rect: WhiteboardRect) => boolean {
  const snapshot = polygon.map(point => ({ x: point.x, y: point.y }));
  checkPoints(snapshot);
  const segments = lassoSegments(snapshot);
  return rect => evaluateLassoHitsRect(snapshot, rect, 'full', boundary, pointIndex, sideBatch, segments);
}

/** Snapshot each point occurrence once; radius is in graph coordinates. The caller converts screen pixels by viewport zoom. */
export function whiteboardEraserHitsPath(from: WhiteboardPoint, to: WhiteboardPoint, path: readonly WhiteboardPoint[], radius = 0): boolean {
  // Read each host value once, retaining the established from/to/path order and
  // validating the complete path before an early hit.
  const points:WhiteboardPoint[]=[];
  for(const point of [from,to,...path]){const x=point.x;if(!Number.isFinite(x))throw new TypeError('Whiteboard points must have finite coordinates.');const y=point.y;if(!Number.isFinite(y))throw new TypeError('Whiteboard points must have finite coordinates.');points.push({x,y});}
  if(!Number.isFinite(radius)||radius<0)throw new TypeError('Invalid eraser radius.');
  if(points.length===2)return false;
  const first=points[0]!,last=points[1]!,stroke=points.slice(2);
  const bits=new DataView(new ArrayBuffer(8));
  const nextUp=(value:number):number=>{
    if(value===Infinity)return value;
    if(value===0)return Number.MIN_VALUE;
    bits.setFloat64(0,value);let encoded=bits.getBigUint64(0);encoded=value>0?encoded+1n:encoded-1n;bits.setBigUint64(0,encoded);return bits.getFloat64(0);
  };
  // IEEE addition is rounded once. One outward representable step contains
  // the exact expanded brush AABB, including overflow and subnormal values.
  const right=nextUp(Math.max(first.x,last.x)+radius),bottom=nextUp(Math.max(first.y,last.y)+radius);
  const left=-nextUp(-Math.min(first.x,last.x)+radius),top=-nextUp(-Math.min(first.y,last.y)+radius);
  const candidate=(a:WhiteboardPoint,b:WhiteboardPoint)=>{
    if(Math.max(a.x,b.x)<left||Math.min(a.x,b.x)>right||Math.max(a.y,b.y)<top||Math.min(a.y,b.y)>bottom)return false;
    const [ax,ay,bx,by,cx,cy,dx,dy,r]=dyadicIntegers([first.x,first.y,last.x,last.y,a.x,a.y,b.x,b.y,radius]) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
    return exactSegmentsWithinDistance([ax,ay],[bx,by],[cx,cy],[dx,dy],r);
  };
  if(stroke.length===1)return candidate(stroke[0]!,stroke[0]!);
  for(let i=1;i<stroke.length;i++)if(candidate(stroke[i-1]!,stroke[i]!))return true;
  return false;
}
export function whiteboardEraserHitsRect(from: WhiteboardPoint, to: WhiteboardPoint, rect: WhiteboardRect, radius = 0): boolean {
  checkRect(rect); checkPoints([from, to]); if (!Number.isFinite(radius) || radius < 0) throw new TypeError('Invalid eraser radius.');
  const inside = (p: WhiteboardPoint) => p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height;
  const corners = rectCorners(rect); return inside(from) || inside(to) || whiteboardEraserHitsPath(from, to, [...corners, corners[0]!], radius);
}

// Shared internal predicates keep incremental and full lasso evaluation identical.
export { cross as lassoCross, onSegment as lassoOnSegment, intersects as lassoIntersects, rectCorners as lassoRectCorners, checkRect as validateWhiteboardRect };
