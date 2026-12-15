/** Match the built-in freehand renderer's SVG viewBox scaling for one axis. */
export function whiteboardAnnotationAxisScale(rendered: number, original?: number | null): number {
  if (!Number.isFinite(rendered) || rendered < 0 || (original != null && (!Number.isFinite(original) || original < 0))) throw new TypeError('Invalid annotation dimensions.');
  return rendered / Math.max(original ?? rendered, 1);
}
