/** Calculate pane/2 - center*zoom while avoiding avoidable intermediate overflow. */
export function centeredViewportOffset(pane: number, center: number, zoom: number): number {
  const half = pane / 2; const direct = half - center * zoom;
  return Number.isFinite(direct) ? direct : (half / 2 - (center / 2) * zoom) * 2;
}
