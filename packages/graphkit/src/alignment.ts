export interface WorkflowAlignmentRect { x: number; y: number; width: number; height: number }
export interface WorkflowAlignmentCandidate extends WorkflowAlignmentRect { id: string }
export interface WorkflowAlignmentGuide { coordinate: number; delta: number; from: number; to: number; targetId: string }
export interface WorkflowAlignment { x?: WorkflowAlignmentGuide; y?: WorkflowAlignmentGuide }
export type WorkflowAlignMode = 'left' | 'center-x' | 'right' | 'top' | 'center-y' | 'bottom';

/** Align absolute rectangles against the bounds of the whole selection. */
export function alignWorkflowRects(rects: readonly WorkflowAlignmentCandidate[], mode: WorkflowAlignMode): { id: string; rect: WorkflowAlignmentRect }[] {
  if (!['left', 'center-x', 'right', 'top', 'center-y', 'bottom'].includes(mode)) throw new TypeError('Invalid alignment mode.');
  let left = Infinity; let right = -Infinity; let top = Infinity; let bottom = -Infinity;
  const ids = new Set<string>();
  for (const rect of rects) {
    if (!rect.id || ids.has(rect.id) || ![rect.x, rect.y, rect.width, rect.height, rect.x + rect.width, rect.y + rect.height].every(Number.isFinite) || rect.width < 0 || rect.height < 0) throw new TypeError('Invalid alignment rectangle.');
    ids.add(rect.id); left = Math.min(left, rect.x); right = Math.max(right, rect.x + rect.width); top = Math.min(top, rect.y); bottom = Math.max(bottom, rect.y + rect.height);
  }
  const centerX = left / 2 + right / 2; const centerY = top / 2 + bottom / 2;
  return rects.map(({ id, x, y, width, height }) => ({ id, rect: {
    x: mode === 'left' ? left : mode === 'center-x' ? centerX - width / 2 : mode === 'right' ? right - width : x,
    y: mode === 'top' ? top : mode === 'center-y' ? centerY - height / 2 : mode === 'bottom' ? bottom - height : y,
    width, height,
  } }));
}

/** Find nearest guide anchors in graph coordinates using a tolerance in screen pixels. */
export function findWorkflowAlignment(moving: WorkflowAlignmentRect, candidates: readonly WorkflowAlignmentCandidate[], options: { tolerance: number; zoom: number }): WorkflowAlignment {
  const valid = (rect: WorkflowAlignmentRect) => [rect.x, rect.y, rect.width, rect.height, rect.x + rect.width, rect.y + rect.height].every(Number.isFinite) && rect.width >= 0 && rect.height >= 0;
  if (!valid(moving) || !Number.isFinite(options.tolerance) || options.tolerance < 0 || !Number.isFinite(options.zoom) || options.zoom <= 0) throw new TypeError('Invalid alignment geometry or options.');
  const tolerance = options.tolerance / options.zoom;
  if (!Number.isFinite(tolerance)) throw new RangeError('Alignment tolerance exceeds the supported coordinate range.');
  const anchors = (start: number, size: number) => [start, start + size / 2, start + size];
  const movingX = anchors(moving.x, moving.width); const movingY = anchors(moving.y, moving.height);
  const result: WorkflowAlignment = {};
  for (const candidate of candidates) {
    if (!candidate.id || !valid(candidate)) throw new TypeError('Invalid alignment candidate.');
    for (const axis of ['x', 'y'] as const) {
      const other = axis === 'x' ? anchors(candidate.x, candidate.width) : anchors(candidate.y, candidate.height);
      const own = axis === 'x' ? movingX : movingY;
      for (const coordinate of other) for (const anchor of own) {
        const delta = coordinate - anchor;
        if (Math.abs(delta) > tolerance || (result[axis] && Math.abs(delta) >= Math.abs(result[axis]!.delta))) continue;
        const start = axis === 'x' ? Math.min(moving.y, candidate.y) : Math.min(moving.x, candidate.x);
        const end = axis === 'x' ? Math.max(moving.y + moving.height, candidate.y + candidate.height) : Math.max(moving.x + moving.width, candidate.x + candidate.width);
        result[axis] = { coordinate, delta, from: start, to: end, targetId: candidate.id };
      }
    }
  }
  return result;
}
