/** Canvas PNG supplies a fixed outer SVG wrapper; standalone captures do not. */
const canvasCaptures = new WeakSet<object>();

export function markWorkflowCanvasCapture(options: object): void {
  canvasCaptures.add(options);
}

export function isWorkflowCanvasCapture(options: object): boolean {
  return canvasCaptures.has(options);
}
