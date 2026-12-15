import type { WorkflowResizeConstraints, WorkflowResizeHandle, WorkflowResizeRect } from './resize-session.js';

type Axis = 'horizontal' | 'vertical';
interface ResizeAxisFrameInput {
  initial: WorkflowResizeRect;
  previous: WorkflowResizeRect;
  childOffset: Readonly<{ x: number; y: number }>;
  delta: Readonly<{ x: number; y: number }>;
  handle: WorkflowResizeHandle;
  axis: Axis;
  origin: readonly [number, number];
  constraints: WorkflowResizeConstraints;
  /** Direct child rectangles which constrain the parent, in the initial rectangle's coordinate space. */
  constrainedChildren: readonly WorkflowResizeRect[];
  constrainedBounds?: { left: number; top: number; right: number; bottom: number };
  expandParent?: boolean;
  preserveChildren?: boolean;
  reference?: WorkflowResizeRect;
  bounds?: { left: number; top: number; right: number; bottom: number };
}

/** Prepare a detached source-style axis candidate. The caller decides whether to accept it. */
export function planResizeAxisFrame(input: ResizeAxisFrameInput) {
  const { initial, previous, origin, handle, axis } = input;
  const limits = { ...input.constraints, aspectRatioAnchor: 'vue-flow' as const };
  const aspect = !!limits.keepAspectRatio;
  let childLeft = input.constrainedBounds?.left ?? Infinity; let childTop = input.constrainedBounds?.top ?? Infinity; let childRight = input.constrainedBounds?.right ?? -Infinity; let childBottom = input.constrainedBounds?.bottom ?? -Infinity;
  for (const child of input.constrainedChildren) {
    childLeft = Math.min(childLeft, child.x); childTop = Math.min(childTop, child.y);
    childRight = Math.max(childRight, child.x + child.width); childBottom = Math.max(childBottom, child.y + child.height);
  }
  const delta = { x: Math.floor(input.delta.x), y: Math.floor(input.delta.y) };
  let raw: WorkflowResizeRect;
  const ext = limits.extent;
  const extent = ext || input.bounds ? {
    left: Math.max(ext?.x ?? -Infinity, input.bounds?.left ?? -Infinity), top: Math.max(ext?.y ?? -Infinity, input.bounds?.top ?? -Infinity),
    right: Math.min(ext ? ext.x + ext.width : Infinity, input.bounds?.right ?? Infinity), bottom: Math.min(ext ? ext.y + ext.height : Infinity, input.bounds?.bottom ?? Infinity),
  } : undefined;
  const ratio = initial.width / initial.height;
  {
    // The strongest correction wins, including when limits conflict.
    const horizontal = /[ew]/.test(handle); const vertical = /[ns]/.test(handle);
    let affectsX = handle.includes('w'); let affectsY = handle.includes('n');
    let dx = horizontal ? delta.x : 0; let dy = vertical ? delta.y : 0;
    const rawWidth = initial.width + (affectsX ? -dx : dx); const rawHeight = initial.height + (affectsY ? -dy : dy);
    let cx = Math.max(0, (limits.minWidth ?? 0) - rawWidth, rawWidth - (limits.maxWidth ?? Number.MAX_VALUE));
    let cy = Math.max(0, (limits.minHeight ?? 0) - rawHeight, rawHeight - (limits.maxHeight ?? Number.MAX_VALUE));
    if (extent) {
      if (affectsX && dx < 0) cx = Math.max(cx, extent.left - initial.x - dx);
      else if (!affectsX && dx > 0) cx = Math.max(cx, initial.x + rawWidth - extent.right);
      if (affectsY && dy < 0) cy = Math.max(cy, extent.top - initial.y - dy);
      else if (!affectsY && dy > 0) cy = Math.max(cy, initial.y + rawHeight - extent.bottom);
    }
    if (input.constrainedChildren.length || input.constrainedBounds) {
      if (affectsX && dx > 0) cx = Math.max(cx, initial.x + dx - childLeft);
      else if (!affectsX && dx < 0) cx = Math.max(cx, childRight - initial.x - rawWidth);
      if (affectsY && dy > 0) cy = Math.max(cy, initial.y + dy - childTop);
      else if (!affectsY && dy < 0) cy = Math.max(cy, childBottom - initial.y - rawHeight);
    }
    if (aspect) {
      if (horizontal) {
        cx = Math.max(cx, ((limits.minHeight ?? 0) - rawWidth / ratio) * ratio, (rawWidth / ratio - (limits.maxHeight ?? Number.MAX_VALUE)) * ratio);
        if (extent) cx = Math.max(cx, ((!affectsX && !affectsY) || (affectsX && !affectsY && vertical)) ? (initial.y + rawWidth / ratio - extent.bottom) * ratio : (extent.top - initial.y - (affectsX ? dx : -dx) / ratio) * ratio);
        if (input.constrainedChildren.length || input.constrainedBounds) cx = Math.max(cx, ((!affectsX && !affectsY) || (affectsX && !affectsY && vertical)) ? (childBottom - initial.y - rawWidth / ratio) * ratio : (initial.y + (affectsX ? dx : -dx) / ratio - childTop) * ratio);
      }
      if (vertical) {
        cy = Math.max(cy, ((limits.minWidth ?? 0) - rawHeight * ratio) / ratio, (rawHeight * ratio - (limits.maxWidth ?? Number.MAX_VALUE)) / ratio);
        if (extent) cy = Math.max(cy, ((!affectsX && !affectsY) || (affectsY && !affectsX && horizontal)) ? (initial.x + rawHeight * ratio - extent.right) / ratio : (extent.left - initial.x - (affectsY ? dy : -dy) * ratio) / ratio);
        if (input.constrainedChildren.length || input.constrainedBounds) cy = Math.max(cy, ((!affectsX && !affectsY) || (affectsY && !affectsX && horizontal)) ? (childRight - initial.x - rawHeight * ratio) / ratio : (initial.x + (affectsY ? dy : -dy) * ratio - childLeft) / ratio);
      }
    }
    dx += dx < 0 ? cx : -cx; dy += dy < 0 ? cy : -cy;
    if (aspect) {
      if (horizontal && vertical) {
        if (rawWidth > rawHeight * ratio) dy = (affectsX !== affectsY ? -dx : dx) / ratio;
        else dx = (affectsX !== affectsY ? -dy : dy) * ratio;
      } else if (horizontal) { dy = dx / ratio; affectsY = affectsX; }
      else { dx = dy * ratio; affectsX = affectsY; }
    }
    raw = { x: initial.x + (affectsX ? dx : 0), y: initial.y + (affectsY ? dy : 0), width: initial.width + (affectsX ? -dx : dx), height: initial.height + (affectsY ? -dy : dy) };
  }
  const widthChanged = raw.width !== previous.width; const heightChanged = raw.height !== previous.height;
  if (!widthChanged && !heightChanged) return null;
  const previousX = previous.x + origin[0] * previous.width; const previousY = previous.y + origin[1] * previous.height;
  const rawX = raw.x + origin[0] * raw.width; const rawY = raw.y + origin[1] * raw.height;
  let x = widthChanged && rawX !== previousX ? rawX : previousX;
  let y = heightChanged && rawY !== previousY ? rawY : previousY;
  const width = axis === 'horizontal' && widthChanged ? raw.width : previous.width;
  const height = axis === 'vertical' && heightChanged ? raw.height : previous.height;
  const updateChildren = x !== previousX || y !== previousY || origin[0] === 1 || origin[1] === 1;
  const childOffset = { x: input.childOffset.x + (updateChildren ? -(rawX - previousX) + origin[0] * (raw.width - previous.width) : 0), y: input.childOffset.y + (updateChildren ? -(rawY - previousY) + origin[1] * (raw.height - previous.height) : 0) };
  const nextInitial = { ...initial };
  if (input.expandParent) {
    const xLimit = origin[0] * width; const yLimit = origin[1] * height;
    if (x && x < xLimit) { nextInitial.x -= x - xLimit; x = xLimit; }
    if (y && y < yLimit) { nextInitial.y -= y - yLimit; y = yLimit; }
  }
  const sign = (value: number): -1 | 0 | 1 => value > 0 ? 1 : value < 0 ? -1 : 0;
  const rect = { x: x - origin[0] * width, y: y - origin[1] * height, width, height };
  let extentAdjusted = false;
  if (extent) {
    const extentWidth = extent.right - extent.left; const extentHeight = extent.bottom - extent.top;
    if ((axis === 'vertical' && rect.width > extentWidth) || (axis === 'horizontal' && rect.height > extentHeight)) throw new RangeError('The unchanged resize dimension cannot fit the extent.');
    const nextWidth = axis === 'horizontal' ? Math.min(rect.width, extentWidth) : rect.width;
    const nextHeight = axis === 'vertical' ? Math.min(rect.height, extentHeight) : rect.height;
    const nextX = Math.min(Math.max(rect.x, extent.left), extent.right - nextWidth);
    const nextY = Math.min(Math.max(rect.y, extent.top), extent.bottom - nextHeight);
    extentAdjusted = nextX !== rect.x || nextY !== rect.y || nextWidth !== rect.width || nextHeight !== rect.height;
    childOffset.x += rect.x - nextX; childOffset.y += rect.y - nextY;
    Object.assign(rect, { x: nextX, y: nextY, width: nextWidth, height: nextHeight });
  }
  let childAdjusted = false;
  if (input.constrainedChildren.length || input.constrainedBounds) {
    const childShiftX = input.preserveChildren ? 0 : rect.x - initial.x + childOffset.x;
    const childShiftY = input.preserveChildren ? 0 : rect.y - initial.y + childOffset.y;
    const left = Math.max(extent?.left ?? -Infinity, childRight + childShiftX - rect.width);
    const right = Math.min((extent?.right ?? Infinity) - rect.width, childLeft + childShiftX);
    const top = Math.max(extent?.top ?? -Infinity, childBottom + childShiftY - rect.height);
    const bottom = Math.min((extent?.bottom ?? Infinity) - rect.height, childTop + childShiftY);
    if (left > right || top > bottom) throw new RangeError('The resized node cannot contain its constrained children within the extent.');
    const nextX = Math.min(Math.max(rect.x, left), right); const nextY = Math.min(Math.max(rect.y, top), bottom);
    childAdjusted = nextX !== rect.x || nextY !== rect.y;
    childOffset.x += rect.x - nextX; childOffset.y += rect.y - nextY;
    rect.x = nextX; rect.y = nextY;
  }
  if (input.preserveChildren) { const reference = input.reference ?? initial; const x = reference.x - rect.x; const y = reference.y - rect.y; childAdjusted ||= x !== childOffset.x || y !== childOffset.y; childOffset.x = x; childOffset.y = y; }
  return { rect, childOffset, initial: nextInitial, extentAdjusted, childAdjusted, direction: [sign((rect.width - previous.width) * (handle.includes('w') ? -1 : 1)), sign((rect.height - previous.height) * (handle.includes('n') ? -1 : 1))] as const };
}
