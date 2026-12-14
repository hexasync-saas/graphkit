/** Convert a native SVG click to minimap flow coordinates, including viewport and CSS transforms. */
export function minimapClickPosition(svg: SVGSVGElement, event: MouseEvent): { x: number; y: number } | undefined {
  const matrix = svg.getScreenCTM?.();
  if (!matrix || typeof svg.createSVGPoint !== 'function') return undefined;
  const point = svg.createSVGPoint();
  point.x = event.clientX; point.y = event.clientY;
  const transformed = point.matrixTransform(matrix.inverse());
  return Number.isFinite(transformed.x) && Number.isFinite(transformed.y) ? { x: transformed.x, y: transformed.y } : undefined;
}
