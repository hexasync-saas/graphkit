import type { GraphState, GraphStateEdge, GraphStateNode, GraphStateSnapshot } from './graph-state.js';
import type { WhiteboardPoint, WhiteboardSession, WhiteboardSessionEvent } from './whiteboard-session.js';
import type { WhiteboardRect } from './whiteboard-geometry.js';
import { createObstacleOrdinalIndex } from './routing/obstacle-index.js';

/** A conservative graph-space bound may accelerate queries; omit it for arbitrary host geometry. */
export interface WhiteboardErasePreviewTarget {
  readonly id: string;
  readonly kind: 'node' | 'edge';
  readonly bounds?: WhiteboardRect;
  intersects(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number): boolean;
  /** Takes precedence over intersects; receives the lifetime signal for the gesture. */
  intersectsAsync?(from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, signal: AbortSignal): Promise<boolean>;
}
export interface WhiteboardErasePreview { readonly nodes: readonly string[]; readonly edges: readonly string[] }

/**
 * Optional, advisory feedback only. Host callbacks execute during the gesture and
 * must supply conservative bounds. Deletion is independently recalculated at end.
 */
export function bindWhiteboardErasePreview<N extends GraphStateNode, E extends GraphStateEdge>(options: {
  session: WhiteboardSession;
  state: GraphState<N, E>;
  targets(snapshot: GraphStateSnapshot<N, E>): readonly WhiteboardErasePreviewTarget[];
  radius(): number;
  onChange(preview: WhiteboardErasePreview): void;
  onError?(error: unknown): void;
}): { destroy(): void } {
  const { session, state } = options;
  let active = false; let disposed = false; let generation = 0;
  let controller: AbortController | undefined;
  let previous: WhiteboardPoint | undefined;
  let targets: readonly WhiteboardErasePreviewTarget[] = [];
  let indexed: WhiteboardErasePreviewTarget[] = []; let fallback: WhiteboardErasePreviewTarget[] = [];
  let index: ReturnType<typeof createObstacleOrdinalIndex>;
  const nodes = new Set<string>(); const edges = new Set<string>();
  const clear = () => {
    const oldController = controller; controller = undefined;
    const current = ++generation; const had = active || nodes.size > 0 || edges.size > 0;
    active = false; previous = undefined; targets = []; indexed = []; fallback = []; index = undefined; nodes.clear(); edges.clear();
    oldController?.abort();
    if (had && !disposed && generation === current) options.onChange({ nodes: [], edges: [] });
  };
  const unsubscribeChanges = state.subscribeChanges(() => { if (!disposed && active) clear(); });
  const processEvent = (event: WhiteboardSessionEvent) => {
    let owner = generation;
    try {
    if (disposed) return;
    if (event.type === 'end' || event.type === 'cancel') { clear(); return; }
    if (event.tool !== 'erase') return;
    if (event.type === 'start') {
      const beforeClear = generation; clear();
      if (disposed || generation !== beforeClear + 1) return;
      active = true; controller = new AbortController(); const current = ++generation; owner = current; const revision = state.getRevision?.();
      const snapshot = state.getSnapshot(); const supplied = options.targets(snapshot);
      if (!active || current !== generation) return;
      if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
      targets = [...supplied]; indexed = []; fallback = [];
      for (const target of targets) {
        const b = target.bounds;
        if (b && [b.x,b.y,b.width,b.height,b.x+b.width,b.y+b.height].every(Number.isFinite) && b.width >= 0 && b.height >= 0) indexed.push(target);
        else fallback.push(target);
      }
      index = createObstacleOrdinalIndex(indexed.map(target => ({ id: target.id, x: target.bounds!.x, y: target.bounds!.y, w: target.bounds!.width, h: target.bounds!.height })));
      if (!index) { fallback = targets.slice(); indexed = []; }
      previous = { ...event.point };
    }
    if (!active || !previous) return;
    const current = generation; const revision = state.getRevision?.(); const from = previous; const to = { ...event.point };
    const radius = options.radius();
    if (!active || generation !== current) return;
    if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
    if (!Number.isFinite(radius) || radius < 0) throw new TypeError('Invalid erase preview radius.');
    // A host hit test can synchronously emit another progress event. Publish
    // this segment's endpoint before callbacks so nested moves extend it.
    previous = to;
    const minX = Math.min(from.x,to.x)-radius, minY = Math.min(from.y,to.y)-radius;
    const maxX = Math.max(from.x,to.x)+radius, maxY = Math.max(from.y,to.y)+radius;
    const candidates = index?.({ start: { x:minX, y:minY }, segments: [{ type:'L', to:{ x:maxX,y:maxY } }] });
    const checks = candidates ? [...candidates.map(i => indexed[i]!), ...fallback] : targets;
    let changed = false;
    for (const target of checks) {
      const set = target.kind === 'node' ? nodes : edges;
      if (set.has(target.id)) continue;
      if (target.intersectsAsync) {
        const signal = controller!.signal;
        const pending = target.intersectsAsync({ ...from }, { ...to }, radius, signal);
        Promise.resolve(pending).then(hit => {
          if (signal.aborted || !active || generation !== current) return;
          if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
          if (typeof hit !== 'boolean') throw new TypeError('Erase preview hit test must return a boolean.');
          if (hit && !set.has(target.id)) { set.add(target.id); options.onChange({ nodes: [...nodes], edges: [...edges] }); }
        }).catch(error => {
          if (signal.aborted && error instanceof Error && error.name === 'AbortError') return;
          let failure = error;
          if (active && generation === current) {
            try { clear(); } catch (cleanup) { failure = new AggregateError([failure, cleanup], 'Erase preview and cleanup failed.'); }
          }
          if (options.onError) {
            try { options.onError(failure); } catch (notification) { queueMicrotask(() => { throw notification; }); }
          } else queueMicrotask(() => { throw failure; });
        });
        if (!active || generation !== current) return;
        if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
        continue;
      }
      if (typeof target.intersects !== 'function') throw new TypeError('Erase preview target requires a hit test.');
      const hit = target.intersects({ ...from }, { ...to }, radius);
      if (!active || generation !== current) return;
      if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
      if (typeof hit !== 'boolean') throw new TypeError('Erase preview hit test must return a boolean.');
      if (hit) { set.add(target.id); changed = true; }
    }
    if (changed) options.onChange({ nodes: [...nodes], edges: [...edges] });
    } catch (error) {
      if (generation === owner) {
        queue.length = 0; head = 0;
        try { clear(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Erase preview and cleanup failed.'); }
      }
      throw error;
    }
  };
  const queue: WhiteboardSessionEvent[] = [];
  let head = 0;
  let processing = false;
  const unsubscribeSession = session.subscribe(event => {
    // Cancellation must invalidate in-flight callbacks immediately; an abort
    // listener may start a replacement gesture, which is queued independently.
    if (processing && (event.type === 'end' || event.type === 'cancel')) {
      queue.length = 0; head = 0; clear(); return;
    }
    queue.push(event);
    if (processing) return;
    processing = true;
    let failed = false; let failure: unknown;
    try {
      while (head < queue.length) {
        try { processEvent(queue[head++]!); }
        catch (error) { failure = failed ? new AggregateError([failure, error], 'Erase preview event failures.') : error; failed = true; }
      }
      if (failed) throw failure;
    }
    finally { queue.length = 0; head = 0; processing = false; }
  });
  return { destroy() {
    if (disposed) return;
    const notify = active || nodes.size > 0 || edges.size > 0; disposed = true;
    let failed = false; let failure: unknown;
    const run = (action: () => void) => { try { action(); } catch (error) { failure = failed ? new AggregateError([failure, error], 'Erase preview destroy failed.') : error; failed = true; } };
    run(unsubscribeSession); run(unsubscribeChanges); run(clear);
    if (notify) run(() => options.onChange({ nodes: [], edges: [] }));
    if (failed) throw failure;
  } };
}
