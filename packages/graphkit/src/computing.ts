import type { GraphState, GraphStateEdge, GraphStateNode, GraphStateSnapshot } from './graph-state.js';

export interface ComputingEdge extends GraphStateEdge { sourceHandle?: string | null; targetHandle?: string | null }
export interface ComputingInput<E, V> {
  readonly edge: E;
  readonly sourceHandle: string | null;
  readonly targetHandle: string | null;
  readonly value: V;
}
export type ComputingOutcome = 'published' | 'cancelled' | 'failed';
export interface WorkflowComputing {
  /** Start an initial or explicit recomputation. Later graph changes schedule one automatically. */
  refresh(): Promise<ComputingOutcome>;
  /** Abort work and unsubscribe. Safe to call repeatedly. */
  destroy(): void;
}

/**
 * Evaluate a snapshot in dependency order and hand its results to the host in one synchronous
 * publication. The host owns graph writes and must label writes derived from this publication
 * with `source` via state.sync; those writes are ignored by this instance to prevent feedback.
 * Other sources, including mixed-source commits, trigger a fresh run. The host decides which
 * edges are dependencies; excluded edges carry no input. Remaining cycles are reported as an
 * error, so domains with feedback must explicitly choose their own cycle/iteration policy.
 *
 * Outputs are keyed by source handle (null is the default handle). Every included edge must
 * find its source handle in the source node's output map. Parallel edges remain separate inputs.
 * `publish` must finish synchronously; asynchronous host writes need their own stale-write check.
 * A normally returned publication reports `published` if it changes the graph. Disposal during
 * publication or a thrown publication reports `failed`; host writes already made are not rolled back.
 * A returned thenable is a contract error and reports `failed` immediately. Its later rejection
 * is reported to `onError` while this instance is alive if a rejection handler can be attached;
 * after destruction it is consumed. A throwing Promise species getter can prevent registration,
 * in which case the host's original Promise may still reject unhandled.
 * Any async host operation has already started and cannot be cancelled or rolled back here.
 * An aborted compute settles refresh as cancelled even if the host ignores its signal; unexpected
 * late errors are reported while the computing instance is alive, never after destruction.
 */
export function createWorkflowComputing<N extends GraphStateNode, E extends ComputingEdge, V>(options: {
  state: GraphState<N, E>;
  dependency?: (edge: Readonly<E>, snapshot: Readonly<GraphStateSnapshot<N, E>>) => boolean;
  compute(node: Readonly<N>, inputs: readonly ComputingInput<Readonly<E>, V>[], signal: AbortSignal): ReadonlyMap<string | null, V> | Promise<ReadonlyMap<string | null, V>>;
  publish(results: ReadonlyMap<string, ReadonlyMap<string | null, V>>, snapshot: GraphStateSnapshot<N, E>, source: symbol): void;
  onError(error: unknown): void;
}): WorkflowComputing {
  const source = Symbol('workflow-computation');
  let revision = 0; let destroyed = false; let active: AbortController | undefined; let queued = false;
  const invalidate = () => { revision++; active?.abort(); };
  const awaitCompute = (pending: ReadonlyMap<string | null, V> | Promise<ReadonlyMap<string | null, V>>, signal: AbortSignal): Promise<{ status: 'cancelled' } | { status: 'value'; value: ReadonlyMap<string | null, V> }> => new Promise((resolve, reject) => {
    let settled = false;
    const abort = () => { if (settled) return; settled = true; signal.removeEventListener('abort', abort); resolve({ status:'cancelled' }); };
    signal.addEventListener('abort', abort, {once:true}); if (signal.aborted) abort();
    Promise.resolve(pending).then(value => {
      if (settled) return; settled = true; signal.removeEventListener('abort', abort); resolve({status:'value', value});
    }, error => {
      if (settled) {
        if (destroyed || error === signal.reason || (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')) return;
        try { options.onError(error); } catch (reportError) { queueMicrotask(() => { throw reportError; }); }
        return;
      }
      settled = true; signal.removeEventListener('abort', abort); reject(error);
    });
  });
  const run = async (): Promise<ComputingOutcome> => {
    if (destroyed) return 'cancelled';
    invalidate(); const runRevision = revision; const controller = new AbortController(); active = controller;
    const stale = () => destroyed || controller.signal.aborted || revision !== runRevision;
    const cancelledRead = Symbol('cancelled computation read');
    const readCurrent = <T>(read: () => T): T => { const value = read(); if (stale()) throw cancelledRead; return value; };
    let publishing = false;
    try {
      const snapshot = readCurrent(() => options.state.getSnapshot());
      const nodes = new Map(snapshot.nodes.map(node => [readCurrent(() => node.id), node]));
      const incoming = new Map(snapshot.nodes.map(node => [readCurrent(() => node.id), [] as E[]]));
      const outgoing = new Map(snapshot.nodes.map(node => [readCurrent(() => node.id), [] as E[]]));
      for (const edge of snapshot.edges) {
        if (stale()) return 'cancelled';
        const dependency = readCurrent(() => options.dependency);
        // Observe invalid returned promises even if the callback invalidates or
        // destroys this run before returning them.
        const included = dependency == null ? undefined : Reflect.apply(dependency, options, [edge, snapshot]);
        if (included !== undefined && typeof included !== 'boolean') {
          if (included !== null && (typeof included === 'object' || typeof included === 'function')) {
            // A synchronous dependency decision cannot use a Promise. Consume
            // a later rejection and report it without treating the Promise as true.
            void Promise.resolve(included).then(undefined, error => {
              if (destroyed) return;
              const diagnostic = Object.assign(new Error('Computing dependency rejected asynchronously.', { cause: error }), { code: 'COMPUTING_DEPENDENCY_ASYNC_REJECTED' });
              try { options.onError(diagnostic); } catch (reportError) { queueMicrotask(() => { throw reportError; }); }
            });
          }
          if (stale()) return 'cancelled';
          throw new TypeError('Computing dependency must return a synchronous boolean.');
        }
        if (stale()) return 'cancelled';
        if (included === false) continue;
        if (!nodes.has(readCurrent(() => edge.source)) || !nodes.has(readCurrent(() => edge.target))) throw new Error(`Computing edge '${readCurrent(() => edge.id)}' has a missing endpoint.`);
        incoming.get(readCurrent(() => edge.target))!.push(edge); outgoing.get(readCurrent(() => edge.source))!.push(edge);
      }
      const pending = new Map([...incoming].map(([id, edges]) => [id, edges.length]));
      const ready = snapshot.nodes.filter(node => pending.get(readCurrent(() => node.id)) === 0).map(node => readCurrent(() => node.id));
      const results = new Map<string, ReadonlyMap<string | null, V>>();
      for (let index = 0; index < ready.length; index++) {
        if (stale()) return 'cancelled';
        const id = ready[index]!;
        const inputs: ComputingInput<E, V>[] = [];
        for (const edge of incoming.get(id)!) {
          const handle = readCurrent(() => edge.sourceHandle) ?? null; const output = results.get(readCurrent(() => edge.source))!;
          const has = output.has;
          if (stale()) return 'cancelled';
          const present = Reflect.apply(has, output, [handle]);
          if (stale()) return 'cancelled';
          if (!present) throw new Error(`Computing edge '${readCurrent(() => edge.id)}' has no output for its source handle.`);
          const get = output.get;
          if (stale()) return 'cancelled';
          const value = Reflect.apply(get, output, [handle])!;
          if (stale()) return 'cancelled';
          inputs.push({ edge, sourceHandle: handle, targetHandle: readCurrent(() => edge.targetHandle) ?? null, value });
        }
        if (stale()) return 'cancelled';
        const compute = readCurrent(() => options.compute);
        const pendingOutput = Reflect.apply(compute, options, [nodes.get(id)!, inputs, controller.signal]);
        const computed = await awaitCompute(pendingOutput, controller.signal);
        if (computed.status === 'cancelled' || stale()) return 'cancelled';
        const output = computed.value;
        if (!output) throw new TypeError(`Invalid computing output for node '${id}'.`);
        const get = output.get;
        if (stale()) return 'cancelled';
        if (typeof get !== 'function') throw new TypeError(`Invalid computing output for node '${id}'.`);
        const has = output.has;
        if (stale()) return 'cancelled';
        if (typeof has !== 'function') throw new TypeError(`Invalid computing output for node '${id}'.`);
        results.set(id, output);
        for (const edge of outgoing.get(id)!) { const remaining = pending.get(readCurrent(() => edge.target))! - 1; pending.set(readCurrent(() => edge.target), remaining); if (remaining === 0) ready.push(readCurrent(() => edge.target)); }
      }
      if (results.size !== nodes.size) throw new Error('Computing dependencies contain a cycle; the host must select a feedback policy.');
      if (stale()) return 'cancelled';
      const publish = readCurrent(() => options.publish);
      publishing = true;
      const publication: unknown = Reflect.apply(publish, options, [results, snapshot, source]);
      const then = publication !== null && (typeof publication === 'object' || typeof publication === 'function') ? (publication as { then?: unknown }).then : undefined;
      if (typeof then === 'function') {
        const rejected = (error: unknown) => {
          if (destroyed) return;
          try { options.onError(error); } catch (reportError) { queueMicrotask(() => { throw reportError; }); }
        };
        if (then === Promise.prototype.then) {
          try { void Reflect.apply(then, publication, [undefined, rejected]); }
          catch (error) { queueMicrotask(() => rejected(error)); }
        } else {
          const wrapper = { then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) => { Reflect.apply(then, publication, [resolve, reject]); } };
          void Promise.resolve(wrapper as PromiseLike<unknown>).then(undefined, rejected);
        }
        throw new TypeError('Computing publication must be synchronous; asynchronous host work may already have started and was not rolled back.');
      }
      if (destroyed) throw new Error('Computing was disposed during publication; host changes may already have been written and were not rolled back.');
      return 'published';
    } catch (error) {
      if (!publishing && stale()) return 'cancelled';
      options.onError(error); return 'failed';
    } finally { if (active === controller) active = undefined; }
  };
  const unsubscribe = options.state.subscribeChanges(event => {
    if (destroyed || (event.sources.length > 0 && event.sources.every(item => item === source))) return;
    invalidate();
    if (!queued) { queued = true; queueMicrotask(() => { if (!queued || destroyed) return; queued = false; void run(); }); }
  });
  return {
    refresh() { if (destroyed) return Promise.resolve('cancelled'); queued = false; return run(); },
    destroy() { if (destroyed) return; destroyed = true; queued = false; invalidate(); unsubscribe(); },
  };
}
