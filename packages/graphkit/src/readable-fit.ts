import type { WorkflowCanvas } from './canvas.js';

/** Card text stays legible at this zoom (a 13 px title draws at about 10 px); a larger graph is panned instead. */
export const READABLE_WORKFLOW_ZOOM = 0.75;
export const READABLE_WORKFLOW_FIT_PADDING = 24;

/** `fitView` options to use with `readableWorkflowFit`, for example to wait until a hidden box gets a size. */
export const readableWorkflowFitOptions = { padding: READABLE_WORKFLOW_FIT_PADDING, minZoom: READABLE_WORKFLOW_ZOOM, maxZoom: 1 } as const;

export interface ReadableWorkflowFitOptions {
  /** Space kept clear at the top, for notices drawn over the canvas. Defaults to 0. */
  readonly topInset?: number;
  /** Padding around the chart, in screen pixels. Defaults to 24. */
  readonly padding?: number;
  /** Smallest zoom at which cards stay readable. Defaults to 0.75. */
  readonly readableZoom?: number;
}

/**
 * Fit for reading: the whole chart, centred, when it fits at a readable zoom (never above 1:1); otherwise the chart's
 * width (never below the readable zoom, never above 1:1) from its top, so the rest is a pan or a scroll away, as in a
 * long list. Measures the visible top-level nodes (missing sizes count as 240 × 64) and the viewport's client box.
 * Returns false, and leaves the viewport alone, when there is no visible top-level node or the box has no size.
 */
export function readableWorkflowFit(canvas: Pick<WorkflowCanvas, 'getSnapshot' | 'setViewport'>, viewport: HTMLElement, options: ReadableWorkflowFitOptions = {}): boolean {
  const readable = options.readableZoom ?? READABLE_WORKFLOW_ZOOM;
  const nodes = canvas.getSnapshot().nodes.filter(node => node.parentId === undefined && !node.hidden);
  const width = viewport.clientWidth; const height = viewport.clientHeight;
  if (!nodes.length || !width || !height) return false;
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (const node of nodes) { left = Math.min(left, node.position.x); top = Math.min(top, node.position.y); right = Math.max(right, node.position.x + (node.width ?? 240)); bottom = Math.max(bottom, node.position.y + (node.height ?? 64)); }
  const pad = options.padding ?? READABLE_WORKFLOW_FIT_PADDING; const head = pad + (options.topInset ?? 0);
  const across = (width - 2 * pad) / Math.max(1, right - left); const down = (height - head - pad) / Math.max(1, bottom - top);
  const whole = Math.min(across, down, 1);
  const zoom = whole >= readable ? whole : Math.min(1, Math.max(readable, across));
  const x = (right - left) * zoom <= width - 2 * pad ? (width - (right - left) * zoom) / 2 - left * zoom : pad - left * zoom;
  const y = whole >= readable ? head + (height - head - pad - (bottom - top) * zoom) / 2 - top * zoom : head - top * zoom;
  canvas.setViewport({ x, y, zoom });
  return true;
}
