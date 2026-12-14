export interface WorkflowContentRect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export interface WorkflowNodeOverflowMeasurement {
  readonly id: string;
  /** The actual shape's axis-aligned bounds in the same coordinates as content. */
  readonly bounds: WorkflowContentRect | null;
  /** Each measured visible content box; null means measurement is not ready. */
  readonly content: readonly WorkflowContentRect[] | null;
  /** True for points inside or on the measured outline. Must use the same coordinates as bounds. */
  readonly containsPoint?: (point: Readonly<{ x: number; y: number }>) => boolean;
}
export interface WorkflowNodeOverflowResult {
  readonly id: string;
  readonly status: 'unresolved' | 'fits' | 'overflow';
  readonly bounds: WorkflowContentRect | null;
  /** Union of measured content boxes; null if unmeasured or empty. */
  readonly contentBounds: WorkflowContentRect | null;
}

function checkedRect(value: WorkflowContentRect): WorkflowContentRect {
  if (![value.x, value.y, value.width, value.height].every(Number.isFinite) || value.width < 0 || value.height < 0 || !Number.isFinite(value.x + value.width) || !Number.isFinite(value.y + value.height)) throw new TypeError('Invalid node overflow measurement.');
  return Object.freeze({ x: value.x, y: value.y, width: value.width, height: value.height });
}

/**
 * Classify host-provided measurements without changing geometry. Checking each
 * content rectangle's corners is conservative for a convex node outline; it can
 * report overflow for empty space inside a text line's bounding rectangle.
 * A missing outline or measurement is unresolved, never treated as a fit.
 */
export function measureWorkflowNodeOverflow(input: WorkflowNodeOverflowMeasurement): WorkflowNodeOverflowResult {
  if (typeof input.id !== 'string' || !input.id) throw new TypeError('Node overflow measurement requires an id.');
  const bounds = input.bounds === null ? null : checkedRect(input.bounds);
  const content = input.content === null ? null : input.content.map(checkedRect);
  let contentBounds: WorkflowContentRect | null = null;
  if (content?.length) {
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
    for (const rect of content) { left = Math.min(left, rect.x); top = Math.min(top, rect.y); right = Math.max(right, rect.x + rect.width); bottom = Math.max(bottom, rect.y + rect.height); }
    contentBounds = checkedRect({ x: left, y: top, width: right - left, height: bottom - top });
  }
  let status: WorkflowNodeOverflowResult['status'] = 'unresolved';
  if (bounds && bounds.width > 0 && bounds.height > 0 && content && typeof input.containsPoint === 'function') {
    let overflow = false;
    for (const rect of content) {
      for (const point of [{ x: rect.x, y: rect.y }, { x: rect.x + rect.width, y: rect.y }, { x: rect.x, y: rect.y + rect.height }, { x: rect.x + rect.width, y: rect.y + rect.height }]) {
        if (point.x < bounds.x || point.x > bounds.x + bounds.width || point.y < bounds.y || point.y > bounds.y + bounds.height) { overflow = true; continue; }
        const inside = input.containsPoint(Object.freeze(point));
        if (typeof inside !== 'boolean') throw new TypeError('Outline measurement must return a boolean.');
        if (!inside) overflow = true;
      }
    }
    status = overflow ? 'overflow' : 'fits';
  }
  return Object.freeze({ id: input.id, status, bounds, contentBounds });
}

/** Independent change tracker; hosts own measurement scheduling, presentation and any resize decisions. */
export function createWorkflowNodeOverflowAdvisory(onChange: (result: WorkflowNodeOverflowResult) => void) {
  const previous = new Map<string, { signature: string }>(); let destroyed = false;
  return {
    update(measurement: WorkflowNodeOverflowMeasurement): WorkflowNodeOverflowResult {
      if (destroyed) throw new Error('Node overflow advisory has been destroyed.');
      const result = measureWorkflowNodeOverflow(measurement); const signature = JSON.stringify(result);
      const prior = previous.get(result.id);
      if (prior?.signature !== signature) {
        const current = { signature }; previous.set(result.id, current);
        try { onChange(result); }
        catch (error) {
          if (!destroyed && previous.get(result.id) === current) {
            if (prior) previous.set(result.id, prior); else previous.delete(result.id);
          }
          throw error;
        }
      }
      return result;
    },
    remove(id: string) { if (destroyed) throw new Error('Node overflow advisory has been destroyed.'); previous.delete(id); },
    destroy() { if (!destroyed) { destroyed = true; previous.clear(); } },
  };
}
