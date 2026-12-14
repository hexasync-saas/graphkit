/** Geometry index for one synchronized point-editor frame; no graph size is rejected. */
export interface WorkflowPointHit { id: string; index: number; x: number; y: number; button: HTMLButtonElement }
export function createWorkflowPointHitIndex(points: readonly WorkflowPointHit[], size: number) {
  const cells = new Map<number, Map<number, WorkflowPointHit[]>>(); const order = new Map(points.map((point, index) => [point, index] as const)); let indexed = Number.isFinite(size) && size > 0;
  const cell = (value: number) => Math.floor(value / size);
  if (indexed) for (const point of points) {
    const x = cell(point.x); const y = cell(point.y);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || Math.abs(x) >= Number.MAX_SAFE_INTEGER || Math.abs(y) >= Number.MAX_SAFE_INTEGER) { indexed = false; cells.clear(); break; }
    let column = cells.get(x); if (!column) { column = new Map(); cells.set(x, column); }
    let bucket = column.get(y); if (!bucket) { bucket = []; column.set(y, bucket); } bucket.push(point);
  }
  return {
    nearest(x: number, y: number, eligible: ReadonlySet<HTMLButtonElement>): WorkflowPointHit[] {
      const cx = cell(x); const cy = cell(y); let candidates: readonly WorkflowPointHit[] = points;
      if (indexed && Number.isSafeInteger(cx) && Number.isSafeInteger(cy) && Math.abs(cx) < Number.MAX_SAFE_INTEGER && Math.abs(cy) < Number.MAX_SAFE_INTEGER) {
        const local: WorkflowPointHit[] = [];
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const item of cells.get(cx + dx)?.get(cy + dy) ?? []) local.push(item);
        candidates = local;
      }
      let best = Infinity; const result: WorkflowPointHit[] = [];
      for (const point of candidates) {
        const dx = point.x - x; const dy = point.y - y;
        if (!eligible.has(point.button) || Math.abs(dx) > size / 2 || Math.abs(dy) > size / 2) continue;
        const distance = Math.hypot(dx, dy);
        if (distance < best) { best = distance; result.length = 0; result.push(point); }
        else if (distance === best) result.push(point);
      }
      // Grid traversal must not change the graph/point ordering of tied points.
      if (result.length > 1) result.sort((a, b) => order.get(a)! - order.get(b)!);
      return result;
    },
  };
}
