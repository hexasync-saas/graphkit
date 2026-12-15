import { equivalentSelection, type GraphDeletion, type GraphState } from './graph-state.js';
import { copyValue } from './graph-value.js';
import { applyPathEdit, type PathEditPlan } from './path-editing.js';
import { createWhiteboardAnnotation, whiteboardEraserHitsPath, whiteboardEraserHitsRect, createWhiteboardLassoEvaluator, validateWhiteboardRect, type WhiteboardRect } from './whiteboard-geometry.js';
import { createWorkflowWhiteboardSession, type WhiteboardOutcome, type WhiteboardPoint, type WhiteboardSession } from './whiteboard-session.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from './canvas.js';
import { copyWhiteboardAnnotationStyle, type WhiteboardAnnotationStyle } from './whiteboard-style.js';
import { whiteboardAnnotationAxisScale } from './whiteboard-annotation-geometry.js';

export interface WorkflowWhiteboardOptions {
  state: GraphState<WorkflowCanvasNode, WorkflowCanvasEdge>;
  /** Return graph-space bounds for visible, hit-testable nodes; null excludes hidden/offscreen nodes. */
  bounds(node: Readonly<WorkflowCanvasNode>): WhiteboardRect | null;
  createId(): string;
  /** Localized persisted node label for a newly drawn annotation. */
  annotationLabel?(kind: 'rectangle' | 'freehand'): string;
  /** Snapshot the brush style at the beginning of an annotation gesture. */
  annotationStyle?(kind: 'rectangle' | 'freehand'): WhiteboardAnnotationStyle | undefined;
  request(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): 'accept' | 'reject' | 'defer';
  /** Optional host-owned commit strategy for path edits; graph erase uses prepared deletion. */
  apply?(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): WhiteboardOutcome;
  confirmErase(nodes: readonly WorkflowCanvasNode[], signal: AbortSignal): boolean | Promise<boolean>;
  /** Unexpected errors from host work that rejects after cancellation. */
  onLateError?(error: unknown): void;
  /** Host can wrap one commit in its history transaction. Must execute operation synchronously. */
  transact?(operation: () => WhiteboardOutcome): WhiteboardOutcome;
  /** Optional opt-in for erasing non-annotation nodes. */
  canErase?(node: Readonly<WorkflowCanvasNode>): boolean;
  /** Opt in to graph deletion with complete confirmation of incident edges and descendants. */
  graphErase?: {
    /** Return a graph-space polyline for a visible edge, or null when it is not hit-testable. */
    edgePath?(edge: Readonly<WorkflowCanvasEdge>): readonly WhiteboardPoint[] | null;
    /** Exact or host-defined hit test for rendered custom geometry, in graph coordinates. */
    edgeIntersectsStroke?(edge: Readonly<WorkflowCanvasEdge>, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number): boolean;
    /** Asynchronous override; takes precedence over the synchronous edge callback. */
    edgeIntersectsStrokeAsync?(edge: Readonly<WorkflowCanvasEdge>, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, signal: AbortSignal): Promise<boolean>;
    confirm(selection: GraphDeletion<WorkflowCanvasNode, WorkflowCanvasEdge>, signal: AbortSignal): boolean | Promise<boolean>;
  };
  lassoMode?: 'full' | 'partial';
  /** Radius is in graph-space; update it when the viewport changes. */
  eraserRadius?: () => number;
  /** Optional graph-space half-width of an annotation stroke, resolved at commit. */
  annotationStrokeRadius?(node: Readonly<WorkflowCanvasNode>): number;
  /** Override annotation hit testing. Radius is the eraser radius only; the host owns rendered geometry and stroke width. */
  annotationIntersectsStroke?(node: Readonly<WorkflowCanvasNode>, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, bounds: Readonly<WhiteboardRect>): boolean;
  /** Asynchronous override; takes precedence over the synchronous annotation callback. */
  annotationIntersectsStrokeAsync?(node: Readonly<WorkflowCanvasNode>, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, bounds: Readonly<WhiteboardRect>, signal: AbortSignal): Promise<boolean>;
}

/** Validate a partial result against the complete planned graph, including shared metadata. */
function isWhiteboardPartial(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>, actual: { nodes: WorkflowCanvasNode[]; edges: WorkflowCanvasEdge[] }): boolean {
  let applied = false; let pending = false;
  const project = <T extends { id: string }>(before: readonly T[], after: readonly T[], received: readonly T[]): T[] | null => {
    const old = new Map(before.map(item => [item.id, item])); const next = new Map(after.map(item => [item.id, item]));
    const current = new Map(received.map(item => [item.id, item]));
    if (current.size !== received.length) return null;
    const values = new Map<string, T>();
    const ids = new Set([...old.keys(), ...next.keys(), ...current.keys()]);
    for (const id of ids) {
      const first = old.get(id), last = next.get(id), value = current.get(id);
      // Whiteboard plans reuse unchanged records; the final graph comparison
      // validates them together and visits shared metadata only once.
      if (first && first === last) { if (!value) return null; values.set(id, first); continue; }
      const changed = !equivalentSelection(first, last);
      if (equivalentSelection(value, first)) {
        if (changed) pending = true;
        if (first) values.set(id, first);
      } else if (changed && equivalentSelection(value, last)) {
        applied = true;
        if (last) values.set(id, last);
      } else return null;
    }
    // Existing whiteboard plans add, remove or update records; compare each
    // surviving subset against both source orders rather than silently reorder.
    const sameOrder = (source: readonly T[]) => {
      const order = source.filter(item => current.has(item.id)).map(item => item.id);
      const receivedOrder = received.filter(item => source === before ? old.has(item.id) : next.has(item.id)).map(item => item.id);
      return order.length === receivedOrder.length && order.every((id, i) => id === receivedOrder[i]);
    };
    if (!sameOrder(before) || !sameOrder(after)) return null;
    return received.map(item => values.get(item.id)!);
  };
  const nodes = project(plan.before.nodes, plan.after.nodes, actual.nodes); if (!nodes) return false;
  const edges = project(plan.before.edges, plan.after.edges, actual.edges); if (!edges) return false;
  return applied && pending && equivalentSelection({nodes, edges}, actual);
}

export function createWorkflowWhiteboard(options: WorkflowWhiteboardOptions): WhiteboardSession & { getAnnotationStyle(): WhiteboardAnnotationStyle | undefined } {
  const { state } = options;
  const commit = (plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>, signal: AbortSignal): WhiteboardOutcome => {
    if (signal.aborted || !equivalentSelection(state.getSnapshot(), plan.before)) return 'cancelled';
    const operation = (): WhiteboardOutcome => {
      if (signal.aborted) return 'cancelled';
      if (options.apply) {
        const revision = state.getRevision?.();
        const decision = options.request(copyValue(plan, new WeakMap()));
        if (signal.aborted) return 'cancelled';
        if ((revision !== undefined && state.getRevision?.() !== revision) || !equivalentSelection(state.getSnapshot(), plan.before)) throw new Error('Graph changed during whiteboard request.');
        if (decision === 'reject') return 'cancelled';
        if (decision === 'defer') return 'proposed';
        if (decision !== 'accept') throw new TypeError('Invalid path edit decision.');
        return applyHost(plan);
      }
      const result = applyPathEdit(state, plan, proposal => {
        if (signal.aborted) return 'reject';
        const decision = options.request(proposal);
        return signal.aborted ? 'reject' : decision;
      });
      if (result === 'committed' && !equivalentSelection(state.getSnapshot(), plan.after)) throw new Error('Graph changed during whiteboard commit.');
      return result;
    };
    return transact(operation);
  };
  const applyHost = (plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): WhiteboardOutcome => {
    const outcome = options.apply!(copyValue(plan, new WeakMap()));
    if (outcome !== 'committed' && outcome !== 'partial' && outcome !== 'proposed' && outcome !== 'cancelled') throw new TypeError('Invalid whiteboard apply outcome.');
    const revision = state.getRevision?.(); const snapshot = state.getSnapshot();
    const before = equivalentSelection(snapshot, plan.before); const after = equivalentSelection(snapshot, plan.after);
    if (outcome === 'committed' && !after) throw new Error('Whiteboard apply reported a commit without applying the graph.');
    if (outcome === 'partial' && (before || after || !isWhiteboardPartial(plan, snapshot))) throw new Error('Whiteboard apply reported a partial commit outside its planned changes.');
    if ((outcome === 'proposed' || outcome === 'cancelled') && !before) throw new Error('Whiteboard apply changed the graph without reporting a commit.');
    if (revision !== undefined && state.getRevision?.() !== revision) throw new Error('Graph changed while validating whiteboard apply.');
    return outcome;
  };
  const transact = (operation: () => WhiteboardOutcome): WhiteboardOutcome => {
    if (!options.transact) return operation();
    let active = true; let called = false; let completed = false; let repeated = false; let result: WhiteboardOutcome | undefined; let failure: unknown;
    const guarded = (): WhiteboardOutcome => {
      if (!active || called) { repeated = true; throw new Error('Whiteboard transaction must execute once synchronously.'); }
      called = true;
      try { result = operation(); completed = true; return result; }
      catch (error) { failure = error; throw error; }
    };
    try {
      const outcome = options.transact(guarded);
      if (called && !completed) throw failure;
      if (repeated || !called || outcome !== result) throw new Error('Whiteboard transaction must return its synchronous operation outcome exactly once.');
      return outcome;
    } finally { active = false; }
  };
  let baseline: ReturnType<typeof state.getSnapshot> | undefined;
  let baselineRevision: number | undefined;
  let annotationStyle: WhiteboardAnnotationStyle | undefined;
  let styleEpoch = 0;
  const session = createWorkflowWhiteboardSession({ onLateError: options.onLateError, onCommit(gesture, signal) {
    const before = baseline; const revisionAtStart = baselineRevision;
    if (!before || !equivalentSelection(state.getSnapshot(), before)) return 'cancelled';
    const current = () => !signal.aborted && (revisionAtStart === undefined ? equivalentSelection(state.getSnapshot(), before) : state.getRevision?.() === revisionAtStart);
    if (!current()) return 'cancelled';
    if (gesture.tool === 'rectangle' || gesture.tool === 'freehand') {
      const points = gesture.tool === 'rectangle' ? [gesture.points[0]!, gesture.points.at(-1)!] : gesture.points;
      const geometry = createWhiteboardAnnotation(gesture.tool, points); const id = options.createId();
      if (!id || before.nodes.some(node => node.id === id)) throw new Error('Whiteboard annotation ID must be unique.');
      const label = options.annotationLabel ? options.annotationLabel(geometry.kind) : geometry.kind === 'rectangle' ? 'Rectangle annotation' : 'Freehand annotation';
      if (typeof label !== 'string' || !label.trim()) throw new TypeError('Whiteboard annotation label must be a nonempty string.');
      const width = Math.max(geometry.width, 1); const height = Math.max(geometry.height, 1);
      const node: WorkflowCanvasNode = { id, type: `whiteboard-${geometry.kind}`, label, position: { x: geometry.x, y: geometry.y }, origin: [0, 0], width, height, connectable: false, resizable: true, data: { whiteboard: { kind: geometry.kind, points: geometry.points, originalWidth: width, originalHeight: height, ...(annotationStyle !== undefined ? { style: { ...annotationStyle } } : {}) } } };
      return commit({ before, after: { ...before, nodes: [...before.nodes, node] } }, signal);
    }
    let radius = 0;
    if (gesture.tool === 'erase') {
      radius = options.eraserRadius?.() ?? 0;
      if (!current()) return 'cancelled';
      if (!Number.isFinite(radius) || radius < 0) throw new TypeError('Invalid eraser radius.');
    }
    const rects: { node: WorkflowCanvasNode; rect: WhiteboardRect }[] = [];
    for (const node of before.nodes) {
      if (node.hidden) continue;
      const rect = options.bounds(copyValue(node, new WeakMap()));
      if (!current()) return 'cancelled';
      if (rect !== null) rects.push({ node, rect });
    }
    if (gesture.tool === 'lasso') {
      let evaluate: ReturnType<typeof createWhiteboardLassoEvaluator> | undefined;
      const hit = new Set(rects.filter(({ node, rect }) => {
        if (node.selectable === false) return false;
        const mode = options.lassoMode;
        evaluate ??= createWhiteboardLassoEvaluator(gesture.points);
        return evaluate(rect, mode);
      }).map(({ node }) => node.id));
      const nodes = before.nodes.map(node => {
        const selected = hit.has(node.id) || (gesture.additive && !!node.selected);
        return !!node.selected === selected ? node : { ...node, selected };
      });
      const edges = gesture.additive ? before.edges : before.edges.map(edge => edge.selected ? { ...edge, selected: false } : edge);
      if (equivalentSelection(nodes, before.nodes) && equivalentSelection(edges, before.edges)) return 'cancelled';
      return commit({ before, after: { ...before, nodes, edges } }, signal);
    }
    const points = gesture.points;
    const performErase = (asyncNodes?: Map<string, boolean>, asyncEdges?: Map<string, boolean>): WhiteboardOutcome | Promise<WhiteboardOutcome> => {
    const touched = new Set<string>();
    for (const { node, rect } of rects) {
      if ((node as WorkflowCanvasNode & { deletable?: boolean }).deletable === false) continue;
      if (node.type !== 'whiteboard-rectangle' && node.type !== 'whiteboard-freehand') {
        const allowed = options.canErase?.(copyValue(node, new WeakMap()));
        if (!current()) return 'cancelled';
        if (allowed !== true) continue;
      }
      const isAnnotation = node.type === 'whiteboard-rectangle' || node.type === 'whiteboard-freehand';
      const asyncHit = isAnnotation && asyncNodes?.has(node.id) ? asyncNodes.get(node.id) : undefined;
      if (asyncHit !== undefined) { if (asyncHit) touched.add(node.id); continue; }
      const customHit = isAnnotation ? options.annotationIntersectsStroke : undefined;
      if (!current()) return 'cancelled';
      if (customHit !== undefined) {
        if (typeof customHit !== 'function') throw new TypeError('Annotation stroke hit test must be a function.');
        const nodeView = copyValue(node, new WeakMap());
        const hitBounds = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        if (!current()) return 'cancelled';
        validateWhiteboardRect(hitBounds);
        for (let i = 0; i < points.length; i++) {
          const from = points[Math.max(0, i - 1)]!; const to = points[i]!;
          const hit = customHit(nodeView, { ...from }, { ...to }, radius, { ...hitBounds });
          if (!current()) return 'cancelled';
          if (typeof hit !== 'boolean') throw new TypeError('Annotation stroke hit test must return a boolean.');
          if (hit) { touched.add(node.id); break; }
        }
        continue;
      }
      const data = node.data as { whiteboard?: { kind?: string; points?: { x: number; y: number }[]; originalWidth?: number; originalHeight?: number } } | undefined;
      const info = data?.whiteboard;
      const path = info?.kind === 'freehand' && Array.isArray(info.points) ? (() => {
        const sx = whiteboardAnnotationAxisScale(rect.width, info.originalWidth); const sy = whiteboardAnnotationAxisScale(rect.height, info.originalHeight);
        return info.points!.map(p => ({ x: rect.x + p.x * sx, y: rect.y + p.y * sy }));
      })() : null;
      const extra = isAnnotation ? options.annotationStrokeRadius?.(copyValue(node, new WeakMap())) ?? 0 : 0;
      if (!current()) return 'cancelled';
      if (!Number.isFinite(extra) || extra < 0 || !Number.isFinite(radius + extra)) throw new TypeError('Invalid annotation stroke radius.');
      const hitRadius = radius + extra;
      for (let i = 0; i < points.length; i++) {
        const from = points[Math.max(0, i - 1)]!; const to = points[i]!;
        if (path ? whiteboardEraserHitsPath(from, to, path, hitRadius) : whiteboardEraserHitsRect(from, to, rect, hitRadius)) { touched.add(node.id); break; }
      }
    }
    if (options.graphErase) {
      const edgeIds: string[] = [];
      for (const edge of before.edges) {
        if (edge.hidden || edge.deletable === false) continue;
        if (asyncEdges?.has(edge.id)) { if (asyncEdges.get(edge.id)) edgeIds.push(edge.id); continue; }
        const edgeView = copyValue(edge, new WeakMap());
        const path = options.graphErase.edgeIntersectsStroke ? undefined : options.graphErase.edgePath?.(edgeView);
        if (!current()) return 'cancelled';
        for (let i = 0; i < points.length; i++) {
          const from = points[Math.max(0, i - 1)]!; const to = points[i]!;
          const hit = options.graphErase.edgeIntersectsStroke
            ? options.graphErase.edgeIntersectsStroke(edgeView, { ...from }, { ...to }, radius)
            : path ? whiteboardEraserHitsPath(from, to, path, radius) : false;
          if (options.graphErase.edgeIntersectsStroke && !current()) return 'cancelled';
          if (typeof hit !== 'boolean') throw new TypeError('Edge stroke hit test must return a boolean.');
          if (hit) { edgeIds.push(edge.id); break; }
        }
      }
      if (!current() || (!touched.size && !edgeIds.length)) return 'cancelled';
      if (!state.prepareDeletion) throw new Error('Graph erase requires a graph state supporting prepared deletion.');
      return Promise.resolve(state.prepareDeletion({ nodes: [...touched], edges: edgeIds })).then(async prepared => {
        if (!prepared || !current()) return 'cancelled';
        const selection = prepared.selection;
        const nodeIds = new Set(selection.nodes.map(node => node.id));
        const deletedEdges = new Set(selection.edges.map(edge => edge.id));
        const confirmed: unknown = await options.graphErase!.confirm(selection, signal);
        if (!current()) return 'cancelled';
        if (typeof confirmed !== 'boolean') throw new TypeError('Graph erase confirmation must return a boolean.');
        if (!confirmed) return 'cancelled';
        const after = { ...before, nodes: before.nodes.filter(node => !nodeIds.has(node.id)), edges: before.edges.filter(edge => !deletedEdges.has(edge.id)) };
        return transact(() => {
          if (!current()) return 'cancelled';
          const revision = state.getRevision?.();
          const decision = options.request(copyValue({ before, after }, new WeakMap()));
          if (signal.aborted) return 'cancelled';
          if ((revision !== undefined && state.getRevision?.() !== revision) || !equivalentSelection(state.getSnapshot(), before)) throw new Error('Graph changed during whiteboard request.');
          if (decision === 'reject') return 'cancelled';
          if (decision === 'defer') return 'proposed';
          if (decision !== 'accept') throw new TypeError('Invalid path edit decision.');
          const result = prepared.commit();
          return result.status;
        });
      });
    }
    // Do not silently remove incident edges or descendants; only independently deletable hits qualify.
    for (const edge of before.edges) { touched.delete(edge.source); touched.delete(edge.target); }
    for (const node of before.nodes) if (node.parentId) touched.delete(node.parentId);
    const targets = before.nodes.filter(node => touched.has(node.id));
    if (!targets.length) return 'cancelled';
    const complete = (confirmed: boolean): WhiteboardOutcome => {
      if (!confirmed || !current()) return 'cancelled';
      return commit({ before, after: { ...before, nodes: before.nodes.filter(node => !touched.has(node.id)) } }, signal);
    };
    if (!current()) return 'cancelled';
    const confirmation = options.confirmErase(targets, signal);
    return typeof confirmation === 'boolean' ? complete(confirmation) : Promise.resolve(confirmation).then(complete);
    };
    const asyncNodeHit = options.annotationIntersectsStrokeAsync;
    const asyncEdgeHit = options.graphErase?.edgeIntersectsStrokeAsync;
    if (!asyncNodeHit && !asyncEdgeHit) return performErase();
    return (async () => {
      const workerController = new AbortController();
      const abort = () => workerController.abort();
      signal.addEventListener('abort', abort, { once: true });
      const unsubscribe = state.subscribeChanges(() => { if (!current()) abort(); });
      const cancelled = Symbol('cancelled');
      const cancellation = new Promise<typeof cancelled>(resolve => {
        workerController.signal.addEventListener('abort', () => resolve(cancelled), { once: true });
      });
      const wait = async (work: Promise<boolean>): Promise<boolean | typeof cancelled> => {
        const guarded = Promise.resolve(work).catch((error): typeof cancelled => {
          if (!workerController.signal.aborted) throw error;
          if (!(error instanceof Error && error.name === 'AbortError')) {
            if (options.onLateError) options.onLateError(error); else queueMicrotask(() => { throw error; });
          }
          return cancelled;
        });
        return Promise.race([guarded, cancellation]);
      };
      try {
      if (!current()) return 'cancelled';
      const nodeHits = new Map<string, boolean>(); const edgeHits = new Map<string, boolean>();
      if (asyncNodeHit) for (const { node, rect } of rects) {
        if (node.deletable === false || (node.type !== 'whiteboard-rectangle' && node.type !== 'whiteboard-freehand')) continue;
        validateWhiteboardRect(rect); let found = false;
        for (let i = 0; i < points.length; i++) {
          if (!current()) return 'cancelled';
          const result: unknown = await wait(asyncNodeHit(copyValue(node, new WeakMap()), { ...points[Math.max(0, i - 1)]! }, { ...points[i]! }, radius, { ...rect }, workerController.signal));
          if (!current()) return 'cancelled';
          if (typeof result !== 'boolean') throw new TypeError('Annotation stroke hit test must return a boolean.');
          if (result) { found = true; break; }
        }
        nodeHits.set(node.id, found);
      }
      if (asyncEdgeHit) for (const edge of before.edges) {
        if (edge.hidden || edge.deletable === false) continue;
        let found = false;
        for (let i = 0; i < points.length; i++) {
          if (!current()) return 'cancelled';
          const result: unknown = await wait(asyncEdgeHit(copyValue(edge, new WeakMap()), { ...points[Math.max(0, i - 1)]! }, { ...points[i]! }, radius, workerController.signal));
          if (!current()) return 'cancelled';
          if (typeof result !== 'boolean') throw new TypeError('Edge stroke hit test must return a boolean.');
          if (result) { found = true; break; }
        }
        edgeHits.set(edge.id, found);
      }
      return current() ? performErase(nodeHits, edgeHits) : 'cancelled';
      } finally {
        unsubscribe(); signal.removeEventListener('abort', abort);
      }
    })();
  } });
  session.subscribe(event => { if (event.type === 'start') { const epoch = ++styleEpoch; baseline = state.getSnapshot(); baselineRevision = state.getRevision?.(); const style = event.tool === 'rectangle' || event.tool === 'freehand' ? copyWhiteboardAnnotationStyle(options.annotationStyle?.(event.tool)) : undefined; if (styleEpoch === epoch) annotationStyle = style; } else if (event.type === 'cancel' || event.type === 'end') { styleEpoch++; annotationStyle = undefined; } });
  return Object.assign(session, { getAnnotationStyle: () => copyWhiteboardAnnotationStyle(annotationStyle) });
}
