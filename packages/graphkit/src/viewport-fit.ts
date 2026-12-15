export interface WorkflowFitBounds { left: number; top: number; right: number; bottom: number }
export interface WorkflowFitOptions {
  /** Existing workflow opening reserves a 0.12 total padding ratio on each axis. */
  paddingRatio?: number;
  /** Top overlay inset and pinned trace height are screen pixels, measured by the host. */
  topInset?: number;
  traceBarHeight?: number;
  traceBarMargin?: number;
  traceBarGap?: number;
  maxZoom?: number;
}
export interface WorkflowFitPlan { x: number; y: number; zoom: number; padding: { top: number; right: number; bottom: number; left: number } }

/**
 * Calculate a contain-fit in the actual pane, with an asymmetric safe area for top overlays.
 * The host measures overlays and applies the result through its viewport controller. This
 * function never increases a fit zoom to a minimum that would crop the graph. Returns null
 * when the pane or the unobscured area has no drawable size; malformed inputs throw.
 */
export function planWorkflowViewportFit(bounds: WorkflowFitBounds, pane: { width: number; height: number }, options: WorkflowFitOptions = {}): WorkflowFitPlan | null {
  const ratio = options.paddingRatio ?? 0.12; const inset = options.topInset ?? 0;
  const trace = options.traceBarHeight ?? 0; const margin = options.traceBarMargin ?? 15; const gap = options.traceBarGap ?? 8;
  const maximum = options.maxZoom ?? 1;
  if (![bounds?.left, bounds?.top, bounds?.right, bounds?.bottom, pane?.width, pane?.height, ratio, inset, trace, margin, gap, maximum].every(Number.isFinite) || bounds.right < bounds.left || bounds.bottom < bounds.top || pane.width < 0 || pane.height < 0 || ratio < 0 || inset < 0 || trace < 0 || margin < 0 || gap < 0 || maximum <= 0) throw new TypeError('Invalid viewport fit inputs.');
  if (pane.width === 0 || pane.height === 0) return null;
  const horizontal = Math.floor((pane.width - pane.width / (1 + ratio)) / 2);
  const vertical = Math.floor((pane.height - pane.height / (1 + ratio)) / 2);
  const traceClearance = trace > 0 ? margin + trace + gap : 0;
  const padding = { left: horizontal, right: horizontal, top: Math.ceil(inset + Math.max(vertical, traceClearance)), bottom: vertical };
  const availableWidth = pane.width - padding.left - padding.right; const availableHeight = pane.height - padding.top - padding.bottom;
  if (!(availableWidth > 0 && availableHeight > 0)) return null;
  const halfWidth = Math.max(0.5, bounds.right / 2 - bounds.left / 2); const halfHeight = Math.max(0.5, bounds.bottom / 2 - bounds.top / 2);
  const zoom = Math.min(maximum, (availableWidth / 2) / halfWidth, (availableHeight / 2) / halfHeight);
  const x = padding.left + availableWidth / 2 - (bounds.left / 2 + bounds.right / 2) * zoom;
  const y = padding.top + availableHeight / 2 - (bounds.top / 2 + bounds.bottom / 2) * zoom;
  if (![x, y, zoom].every(Number.isFinite) || zoom <= 0) return null;
  return { x, y, zoom, padding };
}
