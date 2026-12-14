/*
 * Adapted from @xyflow/system and @xyflow/vue (MIT).
 * Copyright (c) 2019-2025 webkid GmbH
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import { pathOf, type PathSegment } from './routing/geometry.js';
import type { Point, Side } from './routing/types.js';
import type { WorkflowBuiltinEdgeGeometry, WorkflowBuiltinEdgeType, WorkflowEdgeEndpoints, WorkflowVueEdgeGeometryOptions } from './edge-presentation.js';

const directions: Record<Side, Point> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };
const horizontal = (side: Side) => side === 'left' || side === 'right';

function cubicControl(point: Point, other: Point, side: Side, curvature: number, simple: boolean): Point {
  if (simple) return horizontal(side) ? { x: (point.x + other.x) / 2, y: point.y } : { x: point.x, y: (point.y + other.y) / 2 };
  const vector = directions[side]; const distance = (other.x - point.x) * vector.x + (other.y - point.y) * vector.y;
  const offset = distance >= 0 ? distance * .5 : curvature * 25 * Math.sqrt(-distance);
  return { x: point.x + vector.x * offset, y: point.y + vector.y * offset };
}

function stepPoints(ends: WorkflowEdgeEndpoints, offset: number, stepPosition: number, centerX?: number, centerY?: number): { points: Point[]; label: Point } {
  const { source, target, sourceSide, targetSide } = ends; const aDir = directions[sourceSide]; const bDir = directions[targetSide];
  const a = { x: source.x + aDir.x * offset, y: source.y + aDir.y * offset }; const b = { x: target.x + bDir.x * offset, y: target.y + bDir.y * offset };
  const axis: 'x' | 'y' = horizontal(sourceSide) ? 'x' : 'y'; const cross = axis === 'x' ? 'y' : 'x'; const direction = a[axis] < b[axis] ? 1 : -1;
  const aOffset = { x: 0, y: 0 }; const bOffset = { x: 0, y: 0 }; let middle: Point[]; let label: Point;
  if (aDir[axis] * bDir[axis] === -1) {
    const x = centerX ?? (axis === 'x' ? a.x + (b.x - a.x) * stepPosition : (a.x + b.x) / 2);
    const y = centerY ?? (axis === 'y' ? a.y + (b.y - a.y) * stepPosition : (a.y + b.y) / 2);
    const vertical = [{ x, y: a.y }, { x, y: b.y }]; const horizontalSplit = [{ x: a.x, y }, { x: b.x, y }];
    middle = aDir[axis] === direction ? (axis === 'x' ? vertical : horizontalSplit) : (axis === 'x' ? horizontalSplit : vertical);
    label = { x, y };
  } else {
    const sourceTarget = [{ x: a.x, y: b.y }]; const targetSource = [{ x: b.x, y: a.y }];
    middle = axis === 'x' ? (aDir.x === direction ? targetSource : sourceTarget) : (aDir.y === direction ? sourceTarget : targetSource);
    if (sourceSide === targetSide) {
      const diff = Math.abs(source[axis] - target[axis]);
      if (diff <= offset) { const gap = Math.min(offset - 1, offset - diff); if (aDir[axis] === direction) aOffset[axis] = (a[axis] > source[axis] ? -1 : 1) * gap; else bOffset[axis] = (b[axis] > target[axis] ? -1 : 1) * gap; }
    } else {
      const same = aDir[axis] === bDir[cross]; const greater = a[cross] > b[cross]; const less = a[cross] < b[cross];
      if (aDir[axis] === 1 ? (!same && greater || same && less) : (!same && less || same && greater)) middle = axis === 'x' ? sourceTarget : targetSource;
    }
    const aa = { x: a.x + aOffset.x, y: a.y + aOffset.y }; const bb = { x: b.x + bOffset.x, y: b.y + bOffset.y }; const corner = middle[0]!;
    label = Math.max(Math.abs(aa.x - corner.x), Math.abs(bb.x - corner.x)) >= Math.max(Math.abs(aa.y - corner.y), Math.abs(bb.y - corner.y)) ? { x: (aa.x + bb.x) / 2, y: corner.y } : { x: corner.x, y: (aa.y + bb.y) / 2 };
  }
  const points: Point[] = [];
  for (const p of [source, { x: a.x + aOffset.x, y: a.y + aOffset.y }, ...middle, { x: b.x + bOffset.x, y: b.y + bOffset.y }, target]) {
    const previous = points.at(-1); const before = points.at(-2);
    if (before && previous && ((before.x === previous.x && previous.x === p.x && (previous.y - before.y) * (p.y - previous.y) >= 0) || (before.y === previous.y && previous.y === p.y && (previous.x - before.x) * (p.x - previous.x) >= 0))) points.pop();
    points.push({ ...p });
  }
  return { points, label };
}

export function buildVueWorkflowEdgeGeometry(type: WorkflowBuiltinEdgeType, ends: WorkflowEdgeEndpoints, options: WorkflowVueEdgeGeometryOptions): WorkflowBuiltinEdgeGeometry {
  const { source, target, sourceSide, targetSide } = ends;
  const values = [options.curvature, options.offset, options.borderRadius, options.stepPosition, options.centerX, options.centerY];
  if (values.some(value => value !== undefined && !Number.isFinite(value))) throw new TypeError('Invalid edge geometry options.');
  let segments: PathSegment[]; let label: Point;
  if (type === 'straight') { segments = [{ type: 'L', to: { ...target } }]; label = { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }; }
  else if (type === 'bezier' || type === 'simplebezier') {
    const c1 = cubicControl(source, target, sourceSide, options.curvature ?? .25, type === 'simplebezier'); const c2 = cubicControl(target, source, targetSide, options.curvature ?? .25, type === 'simplebezier');
    segments = [{ type: 'C', control1: c1, control2: c2, to: { ...target } }]; label = { x: (source.x + 3 * c1.x + 3 * c2.x + target.x) / 8, y: (source.y + 3 * c1.y + 3 * c2.y + target.y) / 8 };
  } else if (type === 'step' || type === 'smoothstep') {
    const result = stepPoints(ends, options.offset ?? 20, options.stepPosition ?? .5, options.centerX, options.centerY); label = result.label; segments = [];
    for (let i = 1; i < result.points.length - 1; i++) {
      const a = result.points[i - 1]!; const b = result.points[i]!; const c = result.points[i + 1]!;
      if (a.x === b.x && b.x === c.x || a.y === b.y && b.y === c.y || type === 'step') { segments.push({ type: 'L', to: b }); continue; }
      const radius = Math.min(Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2, options.borderRadius ?? 5);
      const before = { x: b.x + Math.sign(a.x - b.x) * radius, y: b.y + Math.sign(a.y - b.y) * radius }; const after = { x: b.x + Math.sign(c.x - b.x) * radius, y: b.y + Math.sign(c.y - b.y) * radius };
      segments.push({ type: 'L', to: before }, { type: 'Q', control: b, to: after });
    }
    segments.push({ type: 'L', to: { ...target } });
  } else throw new TypeError('Unknown built-in edge type.');
  const geometry = { start: { ...source }, segments }; return { geometry, path: pathOf(geometry), label };
}
