/** Snap one coordinate while keeping the graph's zero serializable. */
export function snapWorkflowCoordinate(value: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return snapped === 0 ? 0 : snapped;
}
