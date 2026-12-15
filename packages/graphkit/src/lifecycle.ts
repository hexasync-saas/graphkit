import { registerWorkflowLifecycleMeasurementUpdates } from './lifecycle-internal.js';
import type { WorkflowMeasurementSummary } from './measurement-ledger.js';

/** Host-supplied measurement status. Hidden nodes do not delay visible-node readiness. */
export interface WorkflowNodeMeasurement {
  id: string;
  hidden?: boolean;
  width?: number;
  height?: number;
  /** True only after the host has resolved handle bounds, including an empty handle set. */
  handleBoundsResolved?: boolean;
}
export interface WorkflowLifecycleSnapshot {
  readonly phase: 'created' | 'mounted' | 'disposed';
  /** Latched once after a mounted viewport first has positive finite dimensions. */
  readonly viewportReady: boolean;
  /** Current size; null means the viewport is hidden or its dimensions are invalid. */
  readonly viewport: Readonly<{ width: number; height: number }> | null;
  /** True only after measurements and handle bounds for every visible node are available. */
  readonly nodesMeasured: boolean;
}
export interface WorkflowDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly stage: string;
  readonly elementId?: string;
}
export type WorkflowLifecycleEvent =
  | { readonly type: 'snapshot' | 'mounted' | 'viewportReady' | 'nodesMeasured' | 'changed' | 'disposed'; readonly snapshot: WorkflowLifecycleSnapshot }
  | { readonly type: 'error'; readonly snapshot: WorkflowLifecycleSnapshot; readonly diagnostic: WorkflowDiagnostic };
export interface WorkflowLifecycle {
  getSnapshot(): WorkflowLifecycleSnapshot;
  /** Current readiness; optionally require hidden nodes to have real measurements too. */
  getNodesInitialized?(options?: { includeHiddenNodes?: boolean }): boolean;
  /** Replay provides the current snapshot, not historical transient errors or events. */
  subscribe(listener: (event: WorkflowLifecycleEvent) => void, options?: { replay?: boolean }): () => void;
  mount(): void;
  setViewportSize(width: number, height: number): void;
  /** Replace the full measurement set whenever graph membership, visibility or measurement changes. */
  setNodeMeasurements(nodes: readonly WorkflowNodeMeasurement[]): void;
  reportError(diagnostic: WorkflowDiagnostic): void;
  dispose(): void;
}

/** Headless lifecycle; the mounting host owns observers, async work and their cleanup. */
export function createWorkflowLifecycle(): WorkflowLifecycle & Required<Pick<WorkflowLifecycle, 'getNodesInitialized'>> {
  let snapshot: WorkflowLifecycleSnapshot = Object.freeze({ phase: 'created', viewportReady: false, viewport: null, nodesMeasured: false });
  let allNodesMeasured = false;
  const listeners = new Set<(event: WorkflowLifecycleEvent) => void>();
  const queue: { event: WorkflowLifecycleEvent; recipients: ((event: WorkflowLifecycleEvent) => void)[]; clearAfter: boolean }[] = [];
  let notifying = false;
  let cursor = 0;
  const ensureActive = () => { if (snapshot.phase === 'disposed') throw new Error('Workflow lifecycle has been disposed.'); };
  const ensureMounted = () => { ensureActive(); if (snapshot.phase !== 'mounted') throw new Error('Workflow lifecycle is not mounted.'); };
  const emit = (event: WorkflowLifecycleEvent, clearAfter = false) => {
    queue.push({ event: Object.freeze(event), recipients: [...listeners], clearAfter });
    if (notifying) return;
    notifying = true;
    let failure: unknown;
    let failed = false;
    try {
      for (cursor = 0; cursor < queue.length; cursor++) {
        const entry = queue[cursor]!;
        for (const listener of entry.recipients) {
          if (snapshot.phase === 'disposed' && entry.event.type !== 'disposed') break;
          if (!listeners.has(listener)) continue;
          try { listener(entry.event); } catch (error) { if (!failed) { failed = true; failure = error; } }
        }
        if (entry.clearAfter) listeners.clear();
      }
    } finally { queue.length = 0; notifying = false; }
    if (failed) throw failure;
  };
  const update = (next: WorkflowLifecycleSnapshot, type: 'mounted' | 'viewportReady' | 'nodesMeasured' | 'changed') => {
    snapshot = Object.freeze(next);
    emit({ type, snapshot });
  };
  const applySummary = (summary: WorkflowMeasurementSummary) => {
    ensureMounted();
    const measured = summary.total > 0 && summary.visibleUnready === 0;
    const allMeasured = summary.total > 0 && summary.allUnready === 0;
    const changed = allNodesMeasured !== allMeasured;
    allNodesMeasured = allMeasured;
    if (measured === snapshot.nodesMeasured && !changed) return;
    update({ ...snapshot, nodesMeasured: measured }, measured && !snapshot.nodesMeasured ? 'nodesMeasured' : 'changed');
  };
  const lifecycle: WorkflowLifecycle & Required<Pick<WorkflowLifecycle, 'getNodesInitialized'>> = {
    getSnapshot: () => snapshot,
    getNodesInitialized: (options = {}) => {
      if (options.includeHiddenNodes !== undefined && typeof options.includeHiddenNodes !== 'boolean') throw new TypeError('Invalid hidden-node measurement policy.');
      return snapshot.phase === 'mounted' && (options.includeHiddenNodes ? allNodesMeasured : snapshot.nodesMeasured);
    },
    subscribe: (listener, options) => {
      ensureActive();
      listeners.add(listener);
      try { if (options?.replay) listener(Object.freeze({ type: 'snapshot', snapshot })); }
      catch (error) { listeners.delete(listener); throw error; }
      return () => { listeners.delete(listener); };
    },
    mount: () => {
      ensureActive();
      if (snapshot.phase === 'mounted') throw new Error('Workflow lifecycle is already mounted.');
      update({ ...snapshot, phase: 'mounted' }, 'mounted');
    },
    setViewportSize: (width, height) => {
      ensureMounted();
      const viewport = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? Object.freeze({ width, height }) : null;
      if (snapshot.viewport?.width === viewport?.width && snapshot.viewport?.height === viewport?.height) return;
      const ready = snapshot.viewportReady || viewport !== null;
      update({ ...snapshot, viewport, viewportReady: ready }, ready && !snapshot.viewportReady ? 'viewportReady' : 'changed');
    },
    setNodeMeasurements: (nodes) => {
      ensureMounted();
      const ids = new Set<string>();
      for (const node of nodes) {
        if (!node.id || ids.has(node.id)) throw new Error(`Duplicate or empty node id: '${node.id}'.`);
        ids.add(node.id);
      }
      const ready = (node: WorkflowNodeMeasurement) => typeof node.width === 'number' && Number.isFinite(node.width) && node.width > 0 && typeof node.height === 'number' && Number.isFinite(node.height) && node.height > 0 && node.handleBoundsResolved === true;
      const measured = nodes.length > 0 && nodes.every(node => node.hidden || ready(node));
      const allMeasured = nodes.length > 0 && nodes.every(ready);
      applySummary({ total: nodes.length, visibleUnready: measured ? 0 : 1, allUnready: allMeasured ? 0 : 1 });
    },
    reportError: (diagnostic) => {
      ensureActive();
      if (!diagnostic.code || !diagnostic.message || !diagnostic.stage) throw new TypeError('Diagnostic code, message and stage are required.');
      emit({ type: 'error', snapshot, diagnostic: Object.freeze({ ...diagnostic }) });
    },
    dispose: () => {
      if (snapshot.phase === 'disposed') return;
      allNodesMeasured = false;
      snapshot = Object.freeze({ ...snapshot, phase: 'disposed', viewport: null, nodesMeasured: false });
      if (notifying) queue.splice(cursor + 1);
      emit({ type: 'disposed', snapshot }, true);
    },
  };
  registerWorkflowLifecycleMeasurementUpdates(lifecycle, applySummary);
  return lifecycle;
}
