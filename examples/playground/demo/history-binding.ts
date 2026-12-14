import { createWorkflowHistory, equivalentSelection, type ClipboardOutcome, type PathEditPlan, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode, type WorkflowHistoryDecision, type WorkflowHistoryOutcome, type WorkflowHistoryRequest } from '@beehexa/graphkit';

/** Accept only a removal-only subset of the requested cut, including shared metadata. */
function isPartialCut(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>, actual: typeof plan.before): boolean {
  if (equivalentSelection(actual, plan.before) || equivalentSelection(actual, plan.after)) return false;
  const project = <T extends { id: string }>(before: readonly T[], after: readonly T[], result: readonly T[]): T[] | null => {
    const original = new Map(before.map(item => [item.id, item])); const planned = new Set(after.map(item => item.id)); const remaining = new Set(result.map(item => item.id));
    if (remaining.size !== result.length || [...planned].some(id => !remaining.has(id))) return null;
    for (const item of after) if (!original.has(item.id) || !equivalentSelection(item, original.get(item.id))) return null;
    const projected = before.filter(item => remaining.has(item.id));
    if (projected.length !== result.length || projected.some((item, index) => item.id !== result[index]?.id)) return null;
    return projected;
  };
  const nodes=project(plan.before.nodes,plan.after.nodes,actual.nodes);if(!nodes)return false;
  const edges=project(plan.before.edges,plan.after.edges,actual.edges);if(!edges)return false;
  return equivalentSelection({nodes,edges},actual);
}

/** Bind committed canvas gesture boundaries to one history entry per gesture. */
export function bindWorkflowHistory(canvas: WorkflowCanvas, options?: { transientMeasurements?: boolean }) {
  const history = createWorkflowHistory(canvas.graphState, options?.transientMeasurements ? { measurementSource: canvas.measurementSource } : undefined);
  let active: 'move' | 'resize' | 'edge' | undefined;
  const begin = (kind: NonNullable<typeof active>) => { history.begin(); active = kind; };
  const finish = (kind: NonNullable<typeof active>, committed: boolean) => {
    if (active !== kind) return;
    active = undefined;
    if (committed) history.commit(); else history.cancel();
  };
  const off = [
    canvas.on('move', event => { if (event.type === 'start') begin('move'); else if (event.type === 'end' || event.type === 'cancel') finish('move', event.type === 'end'); }),
    canvas.on('resize', event => { if (event.type === 'resizeStart') begin('resize'); else if (event.type === 'resizeEnd') finish('resize', event.outcome === 'committed'); }),
    canvas.on('edgeGeometry', event => { if (event.type === 'start') begin('edge'); else if (event.type === 'end' || event.type === 'cancel') finish('edge', event.type === 'end' && event.outcome === 'committed'); }),
  ];
  return {
    history,
    edit<T>(operation: () => T): T {
      history.begin();
      try { const result = operation(); history.commit(); return result; }
      catch (error) { if (history.getStatus().recording) history.cancel(); throw error; }
    },
    async editAsync(operation: (request: (plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>) => WorkflowHistoryDecision) => Promise<ClipboardOutcome>, decide: () => WorkflowHistoryDecision): Promise<ClipboardOutcome> {
      // Never keep an open history transaction across an asynchronous clipboard call.
      // Track every intervening graph change, then start immediately before sync.
      let revision = 0;
      let recording = false;
      let expected: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge> | undefined;
      const unsubscribe = canvas.graphState.subscribeChanges(event => {
        revision++;
        if (!recording || !expected) return;
        recording = false;
        if (equivalentSelection(event.before, expected.before) && (equivalentSelection(event.after, expected.after) || isPartialCut(expected, event.after)) && equivalentSelection(canvas.graphState.getSnapshot(), event.after)) history.commit();
        else history.cancel();
      });
      try {
        const outcome = await operation(plan => {
          if (revision) throw new Error('Graph changed while clipboard operation was pending.');
          const decision = decide();
          if (revision) throw new Error('Graph changed during clipboard decision.');
          if (decision === 'accept') { history.begin(); recording = true; expected = plan; }
          return decision;
        });
        if (recording) { recording = false; history.cancel(); }
        return outcome;
      } finally {
        unsubscribe();
        if (recording) history.cancel();
      }
    },
    undo(decide: (request: WorkflowHistoryRequest<WorkflowCanvasNode, WorkflowCanvasEdge>) => WorkflowHistoryDecision): WorkflowHistoryOutcome { return history.undo(decide); },
    redo(decide: (request: WorkflowHistoryRequest<WorkflowCanvasNode, WorkflowCanvasEdge>) => WorkflowHistoryDecision): WorkflowHistoryOutcome { return history.redo(decide); },
    dispose() { for (const stop of off) stop(); if (active) { active = undefined; history.cancel(); } history.dispose(); },
  };
}
