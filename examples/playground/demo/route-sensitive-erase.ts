import type { RouteGeometry, WhiteboardPoint, WhiteboardSession, WorkflowCanvas } from '@beehexa/graphkit';

const samePoint = (a: WhiteboardPoint, b: WhiteboardPoint) => a.x === b.x && a.y === b.y;
function sameGeometry(a: RouteGeometry | undefined, b: RouteGeometry | undefined): boolean {
  if (!a || !b) return a === b;
  if (!samePoint(a.start,b.start) || a.segments.length !== b.segments.length) return false;
  for (let i=0;i<a.segments.length;i++) {
    const left=a.segments[i]!, right=b.segments[i]!;
    if (left.type !== right.type || !samePoint(left.to,right.to)) return false;
    if (left.type === 'Q' && (right.type !== 'Q' || !samePoint(left.control,right.control))) return false;
    if (left.type === 'C' && (right.type !== 'C' || !samePoint(left.control1,right.control1) || !samePoint(left.control2,right.control2))) return false;
  }
  return true;
}
/** Cancel an erase if one of its candidate routes changes without a graph revision. */
export function bindRouteSensitiveErase(canvas: WorkflowCanvas, session: WhiteboardSession): () => void {
  let baseline: Map<string, RouteGeometry | undefined> | undefined;
  let baselineRevision: number | undefined;
  let disposed = false;
  const offSession = session.subscribe(event => {
    if (event.type === 'start' && event.tool === 'erase') {
      baselineRevision = canvas.graphState.getRevision?.();
      baseline = new Map(canvas.graphState.getSnapshot().edges.filter(edge => !edge.hidden && edge.deletable !== false).map(edge => [edge.id,canvas.getEdgeRoute(edge.id)?.geometry]));
    } else if (event.type === 'cancel' || event.type === 'end') { baseline = undefined; baselineRevision = undefined; }
  });
  const offRoutes = canvas.onRoutesChange(routes => {
    if (!baseline) return;
    // Graph changes are handled by the whiteboard transaction's own revision
    // checks. In particular, its successful deletion also changes the routes.
    if (baselineRevision !== undefined && canvas.graphState.getRevision?.() !== baselineRevision) { baseline = undefined; baselineRevision = undefined; return; }
    for (const [id, geometry] of baseline) if (!sameGeometry(geometry,routes.get(id)?.geometry)) {
      baseline = undefined; session.cancel(); return;
    }
  });
  return () => {
    if (disposed) return; disposed = true; baseline = undefined;
    let failed = false; let failure: unknown;
    for (const stop of [offRoutes,offSession]) try { stop(); } catch (error) { failure = failed ? new AggregateError([failure,error], 'Route erase cleanup failed.') : error; failed = true; }
    if (failed) throw failure;
  };
}
