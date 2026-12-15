import type { WorkflowCanvas, WorkflowCanvasGraph, WorkflowCanvasNode } from './canvas.js';
import { createWorkflowNodeToolbar, type WorkflowNodeToolbarContext, type WorkflowNodeToolbarPlacement } from './node-toolbar.js';
import type { WorkflowOverlayRendererFactory } from './overlay-renderer.js';
import { equivalentSelection } from './graph-state.js';
import { snapshotWorkflowEventData } from './graph-value.js';

export interface WorkflowNodeToolbarBindingOptions {
  visible?: boolean;
  position?: WorkflowNodeToolbarPlacement['position'];
  align?: WorkflowNodeToolbarPlacement['align'];
  offset?: number;
}
interface Registry { add(callback: () => void): () => void; snapshot(): { nodes: ReadonlyMap<string, WorkflowCanvasNode>; selectedCount: number } }
const registries = new WeakMap<WorkflowCanvas, Registry>();

/** One set of subscriptions per canvas, with graph indexing shared by all toolbars. */
function registryFor(canvas: WorkflowCanvas): Registry {
  const existing = registries.get(canvas); if (existing) return existing;
  const callbacks = new Set<() => void>(); let queued = false; let active = true;
  let nodes = new Map<string, WorkflowCanvasNode>(); let selectedCount = 0;
  const capture = (graph: WorkflowCanvasGraph) => { nodes = new Map(graph.nodes.map(node => [node.id, node])); selectedCount = graph.nodes.reduce((count, node) => count + (node.selected ? 1 : 0), 0); };
  capture(canvas.getSnapshot());
  const schedule = () => {
    if (queued || !active) return; queued = true;
    queueMicrotask(() => {
      queued = false; if (!active) return;
      const failures: unknown[] = [];
      for (const callback of [...callbacks]) {
        if (!active) break;
        if (!callbacks.has(callback)) continue;
        try { callback(); } catch (error) { failures.push(error); }
      }
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, 'Node toolbar updates failed.');
    });
  };
  const stops: (() => void)[] = [];
  try { stops.push(canvas.on('change', graph => { capture(graph); schedule(); })); stops.push(canvas.on('viewportChange', schedule)); stops.push(canvas.onNodeGeometryChange(schedule)); }
  catch (error) { for (const stop of stops) stop(); throw error; }
  let registry: Registry;
  registry = {
    snapshot: () => ({ nodes, selectedCount }),
    add(callback) { callbacks.add(callback); let attached = true; return () => { if (!attached) return; attached = false; callbacks.delete(callback); if (!callbacks.size) { active = false; for (const stop of stops) stop(); if (registries.get(canvas) === registry) registries.delete(canvas); } }; },
  };
  registries.set(canvas, registry); return registry;
}

/** Binds host-owned content to current node bounds, selection, stacking and viewport zoom. */
export function bindWorkflowNodeToolbar(canvas: WorkflowCanvas, input: string | readonly string[], factory: WorkflowOverlayRendererFactory<readonly Readonly<WorkflowCanvasNode>[]>, initial: WorkflowNodeToolbarBindingOptions = {}) {
  const nodeIds = (value: string | readonly string[]) => { const ids = typeof value === 'string' ? [value] : value; if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id)) throw new TypeError('Node toolbar requires node IDs.'); return [...ids]; };
  const validate = (value: WorkflowNodeToolbarBindingOptions) => { if (!value || (value.visible !== undefined && typeof value.visible !== 'boolean') || !['top', 'right', 'bottom', 'left'].includes(value.position ?? 'top') || !['start', 'center', 'end'].includes(value.align ?? 'center') || !Number.isFinite(value.offset ?? 10)) throw new TypeError('Invalid node toolbar options.'); };
  if (typeof factory !== 'function') throw new TypeError('Node toolbar renderer factory is required.');
  let ids = nodeIds(input); validate(initial); let options = { ...initial }; let disposed = false; let mounted = false; let updating = false; let dirty = false;
  let previous: { nodes: readonly WorkflowCanvasNode[]; placement: WorkflowNodeToolbarPlacement } | undefined;
  const overlay = canvas.createOverlayRenderer<WorkflowNodeToolbarContext<readonly Readonly<WorkflowCanvasNode>[]>>(); const toolbar = createWorkflowNodeToolbar(overlay); const owner = ids[0] ?? 'node-toolbar'; const key = 'node-toolbar';
  let registry: Registry; try { registry = registryFor(canvas); } catch (error) { try { overlay.destroy(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Node toolbar setup and cleanup failed.'); } throw error; } let stop = () => {};
  const destroy = () => { if (disposed) return; disposed = true; stop(); overlay.destroy(); };
  const sync = () => {
    if (disposed) return; dirty = true; if (updating) return; updating = true;
    try { while (dirty && !disposed) {
      dirty = false; const snapshot = registry.snapshot(); let resolved: { node: WorkflowCanvasNode; bounds: NonNullable<ReturnType<WorkflowCanvas['getNodeAbsoluteBounds']>>; zIndex: number | undefined }[];
      try { if (!ids.length) canvas.getNodeAbsoluteBounds(''); resolved = ids.flatMap(id => { const node = snapshot.nodes.get(id); const bounds = canvas.getNodeAbsoluteBounds(id); return node && bounds ? [{ node, bounds, zIndex: canvas.getNodeStackingLevel(id) }] : []; }); }
      catch (error) { if (error instanceof Error && error.message === 'Workflow canvas has been destroyed.') { destroy(); return; } throw error; }
      const context = resolved.map(item => item.node); const placement: WorkflowNodeToolbarPlacement = { nodes: resolved.map(item => ({ id: item.node.id, bounds: item.bounds, selected: item.node.selected, zIndex: item.zIndex ?? item.node.zIndex })), selectedCount: snapshot.selectedCount, zoom: canvas.getViewport().zoom, ...options };
      if (previous && equivalentSelection(previous, { nodes: context, placement })) continue;
      const stableContext = snapshotWorkflowEventData(context); const next = snapshotWorkflowEventData({ nodes: context, placement });
      if (!mounted) { toolbar.mount(owner, key, factory, stableContext, placement); mounted = true; }
      else toolbar.update(owner, key, stableContext, placement);
      if (!disposed) previous = next;
    } } finally { updating = false; }
  };
  try { stop = registry.add(sync); sync(); } catch (error) { try { destroy(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Node toolbar binding and cleanup failed.'); } throw error; }
  return {
    setOptions(next: WorkflowNodeToolbarBindingOptions): void { if (disposed) throw new Error('Node toolbar binding is destroyed.'); validate(next); options = { ...next }; sync(); },
    setNodeIds(next: string | readonly string[]): void { if (disposed) throw new Error('Node toolbar binding is destroyed.'); ids = nodeIds(next); sync(); },
    destroy,
  };
}
