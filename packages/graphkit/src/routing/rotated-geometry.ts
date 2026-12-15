import { geometryEntersEllipse, geometryEntersHalfPlanes, geometryEntersObstacles, type RouteGeometry } from './geometry.js';
import type { Point } from './types.js';

export interface WorkflowRotatedBox { x: number; y: number; width: number; height: number }
export interface WorkflowRotationTransform {
  readonly box: Readonly<WorkflowRotatedBox>;
  readonly angle: number;
  toWorld(point: Readonly<Point>): Point;
  toLocal(point: Readonly<Point>): Point;
  vectorToWorld(vector: Readonly<Point>): Point;
}
/** Provider owns the actual outline and must return its tight world bounds and an exact local-path predicate. */
export interface WorkflowCustomVisualShape {
  bounds(transform: WorkflowRotationTransform): WorkflowRotatedBox;
  intersectsLocal(geometry: Readonly<RouteGeometry>, box: Readonly<WorkflowRotatedBox>): boolean;
  /** Optional precise world-space rectangle query; no AABB fallback is inferred. */
  intersectsRect?(rect: Readonly<WorkflowRotatedBox>, mode: 'partial' | 'shape-inside' | 'rect-inside', transform: WorkflowRotationTransform): boolean;
}
export type WorkflowRotatedShapeKind = 'rect' | 'ellipse' | 'diamond' | WorkflowCustomVisualShape;

/**
 * Create a rotated shape around the box center. Intersection concerns the open
 * shape interior, with no clearance margin. Custom providers own their precision.
 */
export function createWorkflowRotatedGeometry(box: WorkflowRotatedBox, angle: number, shape: WorkflowRotatedShapeKind) {
  if (!box || ![box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height, angle].every(Number.isFinite) || box.width < 0 || box.height < 0) throw new TypeError('Invalid rotated geometry.');
  if (shape !== 'rect' && shape !== 'ellipse' && shape !== 'diamond' && (!shape || typeof shape !== 'object' || typeof shape.bounds !== 'function' || typeof shape.intersectsLocal !== 'function')) throw new TypeError('Invalid custom visual shape.');
  box = Object.freeze({ x: box.x, y: box.y, width: box.width, height: box.height });
  const local = Object.freeze({ x: 0, y: 0, width: box.width, height: box.height });
  const normalized = ((angle % 360) + 360) % 360;
  const exact = normalized % 90 === 0;
  const cosine = exact ? [1, 0, -1, 0][normalized / 90]! : Math.cos(normalized * Math.PI / 180);
  const sine = exact ? [0, 1, 0, -1][normalized / 90]! : Math.sin(normalized * Math.PI / 180);
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  const checked = (x: number, y: number): Point => { if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Rotated geometry exceeds finite coordinates.'); return { x, y }; };
  const toWorld = (point: Readonly<Point>): Point => { const x = point.x - box.width / 2; const y = point.y - box.height / 2; return checked(cx + x * cosine - y * sine, cy + x * sine + y * cosine); };
  const toLocal = (point: Readonly<Point>): Point => { const x = point.x - cx; const y = point.y - cy; return checked(box.width / 2 + x * cosine + y * sine, box.height / 2 - x * sine + y * cosine); };
  const transform: WorkflowRotationTransform = Object.freeze({ box: local, angle, toWorld, toLocal, vectorToWorld: (vector: Readonly<Point>) => checked(vector.x * cosine - vector.y * sine, vector.x * sine + vector.y * cosine) });
  let bounds: WorkflowRotatedBox;
  if (typeof shape === 'object') bounds = shape.bounds(transform);
  else if (shape === 'ellipse') {
    const rx = box.width / 2; const ry = box.height / 2; const dx = Math.hypot(rx * cosine, ry * sine); const dy = Math.hypot(rx * sine, ry * cosine);
    bounds = { x: cx - dx, y: cy - dy, width: 2 * dx, height: 2 * dy };
  } else {
    const points = shape === 'diamond' ? [{ x: box.width / 2, y: 0 }, { x: box.width, y: box.height / 2 }, { x: box.width / 2, y: box.height }, { x: 0, y: box.height / 2 }] : [{ x: 0, y: 0 }, { x: box.width, y: 0 }, { x: box.width, y: box.height }, { x: 0, y: box.height }];
    const rotated = points.map(toWorld); const xs = rotated.map(point => point.x); const ys = rotated.map(point => point.y);
    const x = Math.min(...xs); const y = Math.min(...ys); bounds = { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height, bounds.x + bounds.width, bounds.y + bounds.height].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0) throw new TypeError('Invalid visual shape bounds.');
  const worldBounds = Object.freeze({ ...bounds });
  const intersects = (geometry: Readonly<RouteGeometry>): boolean => {
    const input: RouteGeometry = { start: toLocal(geometry.start), segments: geometry.segments.map(segment => segment.type === 'L' ? { type: 'L', to: toLocal(segment.to) } : segment.type === 'Q' ? { type: 'Q', control: toLocal(segment.control), to: toLocal(segment.to) } : { type: 'C', control1: toLocal(segment.control1), control2: toLocal(segment.control2), to: toLocal(segment.to) }) };
    if (typeof shape === 'object') { const result = shape.intersectsLocal(input, local); if (typeof result !== 'boolean') throw new TypeError('Custom visual intersection must return a boolean.'); return result; }
    if (shape === 'rect') return geometryEntersObstacles(input, [{ x0: 0, y0: 0, x1: box.width, y1: box.height }]);
    if (shape === 'ellipse') return geometryEntersEllipse(input, { x: box.width / 2, y: box.height / 2 }, box.width / 2, box.height / 2);
    if (!(box.width > 0 && box.height > 0)) return false;
    return geometryEntersHalfPlanes(input, [-1, 1].flatMap(sx => [-1, 1].map(sy => point => 1 - sx * (point.x - box.width / 2) / (box.width / 2) - sy * (point.y - box.height / 2) / (box.height / 2))));
  };
  const intersectsRect = (rect: Readonly<WorkflowRotatedBox>, mode: 'partial' | 'shape-inside' | 'rect-inside' = 'partial'): boolean => {
    if (!rect || ![rect.x, rect.y, rect.width, rect.height, rect.x + rect.width, rect.y + rect.height].every(Number.isFinite) || rect.width < 0 || rect.height < 0 || !['partial', 'shape-inside', 'rect-inside'].includes(mode)) throw new TypeError('Invalid visual intersection query.');
    if (typeof shape === 'object') {
      if (!shape.intersectsRect) throw new Error('Custom visual shape does not provide rectangle intersection.');
      const result = shape.intersectsRect(Object.freeze({ ...rect }), mode, transform);
      if (typeof result !== 'boolean') throw new TypeError('Custom visual rectangle query must return a boolean.');
      return result;
    }
    if (mode === 'shape-inside') return worldBounds.x >= rect.x && worldBounds.y >= rect.y && worldBounds.x + worldBounds.width <= rect.x + rect.width && worldBounds.y + worldBounds.height <= rect.y + rect.height;
    const corners = [{ x: rect.x, y: rect.y }, { x: rect.x + rect.width, y: rect.y }, { x: rect.x + rect.width, y: rect.y + rect.height }, { x: rect.x, y: rect.y + rect.height }];
    const contains = (point: Point, strict: boolean) => {
      const p = toLocal(point); if (!(box.width > 0 && box.height > 0)) return false;
      if (shape === 'rect') return strict ? p.x > 0 && p.y > 0 && p.x < box.width && p.y < box.height : p.x >= 0 && p.y >= 0 && p.x <= box.width && p.y <= box.height;
      const x = (p.x - box.width / 2) / (box.width / 2); const y = (p.y - box.height / 2) / (box.height / 2);
      const value = shape === 'ellipse' ? x * x + y * y : Math.abs(x) + Math.abs(y);
      return strict ? value < 1 : value <= 1;
    };
    if (mode === 'rect-inside') return corners.every(point => contains(point, false));
    if (!(rect.width > 0 && rect.height > 0 && box.width > 0 && box.height > 0)) return false;
    if (worldBounds.x >= rect.x + rect.width || worldBounds.x + worldBounds.width <= rect.x || worldBounds.y >= rect.y + rect.height || worldBounds.y + worldBounds.height <= rect.y) return false;
    if (corners.some(point => contains(point, true))) return true;
    if (cx > rect.x && cx < rect.x + rect.width && cy > rect.y && cy < rect.y + rect.height) return true;
    return corners.some((start, index) => intersects({ start, segments: [{ type: 'L', to: corners[(index + 1) % corners.length]! }] }));
  };
  return { transform, bounds: worldBounds, intersects, intersectsRect };
}
