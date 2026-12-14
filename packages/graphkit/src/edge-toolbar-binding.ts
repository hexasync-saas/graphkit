import type { WorkflowCanvas, WorkflowCanvasEdge } from './canvas.js';
import { createWorkflowEdgeToolbar, type WorkflowEdgeToolbarContext, type WorkflowEdgeToolbarPlacement } from './edge-toolbar.js';
import type { WorkflowOverlayRendererFactory } from './overlay-renderer.js';
import { equivalentSelection } from './graph-state.js';

export interface WorkflowEdgeToolbarBindingOptions {
  /** Overrides the selected-edge visibility policy when provided. */
  visible?: boolean;
  /** Optional explicit anchor in flow coordinates; omit to follow the current route label. */
  anchor?: Readonly<{ x: number; y: number }>;
  alignX?: WorkflowEdgeToolbarPlacement['alignX'];
  alignY?: WorkflowEdgeToolbarPlacement['alignY'];
}
/** Set at binding creation; the renderer must accept an absent edge throughout the binding's lifetime. */
export interface WorkflowEdgeToolbarMissingOptions extends WorkflowEdgeToolbarBindingOptions { allowMissing: true }

type Group = { callbacks: Set<() => void>; edge: WorkflowCanvasEdge | undefined; route: { x: number; y: number } | undefined; level: number | undefined };
interface Registry { add(id: string, sync: () => void): () => void }
const registries = new WeakMap<WorkflowCanvas, Registry>();

/** One graph, route and viewport subscription per canvas; dispatch only changed edge ids. */
function registryFor(canvas: WorkflowCanvas): Registry {
  const existing = registries.get(canvas); if (existing) return existing;
  const entries = new Map<string, Group>();
  let registry: Registry;
  const notify = (callbacks: readonly (() => void)[]) => {
    const failures: unknown[] = [];
    for (const callback of callbacks) {
      try { callback(); } catch (error) { failures.push(error); }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Edge toolbar updates failed.');
  };
  const stops = [
    canvas.on('change', graph => {
      const indexed = new Map(graph.edges.filter(edge => entries.has(edge.id)).map(edge => [edge.id, edge]));
      const changed: (() => void)[] = [];
      for (const [id, group] of entries) {
        const edge = indexed.get(id);
        const level = canvas.getEdgeStackingLevel(id);
        if (!equivalentSelection(group.edge, edge) || group.level !== level) { group.edge = edge; group.level = level; for (const callback of group.callbacks) changed.push(callback); }
      }
      notify(changed);
    }),
    canvas.onRoutesChange(routes => {
      const changed: (() => void)[] = [];
      for (const [id, group] of entries) {
        const point = routes.get(id)?.label;
        const level = canvas.getEdgeStackingLevel(id);
        if (group.route?.x !== point?.x || group.route?.y !== point?.y || group.level !== level) {
          group.route = point && { ...point }; group.level = level; for (const callback of group.callbacks) changed.push(callback);
        }
      }
      notify(changed);
    }),
    canvas.on('viewportChange', () => { const callbacks: (() => void)[] = []; for (const group of entries.values()) for (const callback of group.callbacks) callbacks.push(callback); notify(callbacks); }),
  ];
  registry = {
    add(id, sync) {
      let group = entries.get(id);
      if (!group) {
        const point = canvas.getEdgeRoute(id)?.label;
        group = { callbacks: new Set(), edge: canvas.graphState.getEdge(id), route: point && { ...point }, level: canvas.getEdgeStackingLevel(id) };
        entries.set(id, group);
      }
      const bound = group; bound.callbacks.add(sync);
      let active = true;
      return () => {
        if (!active) return; active = false; bound.callbacks.delete(sync);
        if (!bound.callbacks.size && entries.get(id) === bound) entries.delete(id);
        if (!entries.size) { for (const stop of stops) stop(); if (registries.get(canvas) === registry) registries.delete(canvas); }
      };
    },
  };
  registries.set(canvas, registry); return registry;
}


/** Binds a host renderer to committed graph, route and viewport; allowMissing keeps an anchored toolbar alive without an edge. */
export function bindWorkflowEdgeToolbar(canvas: WorkflowCanvas, edgeId: string, factory: WorkflowOverlayRendererFactory<Readonly<WorkflowCanvasEdge> | undefined>, initial: WorkflowEdgeToolbarMissingOptions): ReturnType<typeof createEdgeToolbarBinding>;
export function bindWorkflowEdgeToolbar(canvas: WorkflowCanvas, edgeId: string, factory: WorkflowOverlayRendererFactory<Readonly<WorkflowCanvasEdge>>, initial?: WorkflowEdgeToolbarBindingOptions & { allowMissing?: false }): ReturnType<typeof createEdgeToolbarBinding>;
export function bindWorkflowEdgeToolbar(canvas: WorkflowCanvas, edgeId: string, factory: WorkflowOverlayRendererFactory<Readonly<WorkflowCanvasEdge>> | WorkflowOverlayRendererFactory<Readonly<WorkflowCanvasEdge> | undefined>, initial: WorkflowEdgeToolbarBindingOptions | WorkflowEdgeToolbarMissingOptions = {}) {
  return createEdgeToolbarBinding(canvas, edgeId, factory as WorkflowOverlayRendererFactory<Readonly<WorkflowCanvasEdge> | undefined>, initial);
}

function createEdgeToolbarBinding(canvas: WorkflowCanvas, edgeId: string, factory: WorkflowOverlayRendererFactory<Readonly<WorkflowCanvasEdge> | undefined>, initial: WorkflowEdgeToolbarBindingOptions | WorkflowEdgeToolbarMissingOptions) {
  if (!edgeId || typeof edgeId !== 'string' || typeof factory !== 'function') throw new TypeError('An edge id and toolbar renderer are required.');
  const validate = (value: WorkflowEdgeToolbarBindingOptions) => {
    if (!value || (value.visible !== undefined && typeof value.visible !== 'boolean') || (value.anchor !== undefined && (!value.anchor || !Number.isFinite(value.anchor.x) || !Number.isFinite(value.anchor.y))) || !['left', 'center', 'right'].includes(value.alignX ?? 'center') || !['top', 'center', 'bottom'].includes(value.alignY ?? 'center')) throw new TypeError('Invalid edge toolbar options.');
  };
  const copyOptions = (value: WorkflowEdgeToolbarBindingOptions) => ({ ...value, ...(value.anchor ? { anchor: { ...value.anchor } } : {}) });
  validate(initial);
  const allowMissing = 'allowMissing' in initial && initial.allowMissing === true;
  if (!allowMissing && !canvas.graphState.getEdge(edgeId)) throw new Error(`Unknown edge '${edgeId}'.`);
  let options = copyOptions(initial); let disposed = false; let mounted = false; let updating = false; let dirty = false;
  const stops: (() => void)[] = [];
  const overlay = canvas.createOverlayRenderer<WorkflowEdgeToolbarContext<Readonly<WorkflowCanvasEdge> | undefined>>();
  const toolbar = createWorkflowEdgeToolbar(overlay);
  const key = 'edge-toolbar';
  const destroy = () => {
    if (disposed) return; disposed = true;
    for (const stop of stops.splice(0)) stop();
    overlay.destroy(); mounted = false;
  };
  const sync = () => {
    if (disposed) return;
    dirty = true;
    if (updating) return;
    updating = true;
    try {
      while (dirty && !disposed) {
        dirty = false;
        const edge = canvas.graphState.getEdge(edgeId);
        if (!edge && !allowMissing) { destroy(); break; }
        const route = canvas.getEdgeRoute(edgeId);
        const point = options.anchor ?? route?.label;
        if (!edge && !mounted && (!options.anchor || options.visible !== true)) continue;
        const placement: WorkflowEdgeToolbarPlacement = {
          x: point?.x ?? 0, y: point?.y ?? 0, zoom: canvas.getViewport().zoom,
          selected: edge?.selected, visible: point && (edge ? (options.anchor || !edge.hidden) : options.anchor) ? options.visible : false,
          zIndex: canvas.getEdgeStackingLevel(edgeId) ?? edge?.zIndex ?? 0, alignX: options.alignX, alignY: options.alignY,
        };
        if (!mounted) { toolbar.mount(edgeId, key, factory, edge, placement); mounted = true; }
        else toolbar.update(edgeId, key, edge, placement);
      }
    } finally { updating = false; }
  };
  try {
    stops.push(registryFor(canvas).add(edgeId, sync));
    sync();
  } catch (error) { try { destroy(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Toolbar binding and cleanup failed.'); } throw error; }
  return {
    setOptions(next: WorkflowEdgeToolbarBindingOptions): void { if (disposed) throw new Error('Edge toolbar binding is destroyed.'); validate(next); options = copyOptions(next); sync(); },
    destroy,
  };
}
