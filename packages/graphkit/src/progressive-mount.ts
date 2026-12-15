import { copyValue } from './graph-value.js';

/** A node and edge retain their original order through their supplied index. */
export interface WorkflowProgressiveNode { readonly id: string; readonly parentId?: string }
export interface WorkflowProgressiveEdge { readonly id: string; readonly source: string; readonly target: string }
export interface WorkflowProgressiveGraph<N extends WorkflowProgressiveNode, E extends WorkflowProgressiveEdge> { readonly nodes: readonly N[]; readonly edges: readonly E[] }
export type WorkflowProgressiveOutcome = 'complete' | 'incomplete' | 'cancelled' | 'failed';
export type WorkflowProgressiveDiagnostic = { type: 'missing-parent'; nodeId: string; parentId: string } | { type: 'parent-cycle'; nodeIds: string[] } | { type: 'missing-endpoint'; edgeId: string };
/** schedule invokes callbacks asynchronously and returns an idempotent cancellation function. */
export interface WorkflowProgressiveClock { now(): number; schedule(callback: () => void): () => void }

/** Schedule with animation frames while visible and a timer while hidden. */
export function createWorkflowProgressiveClock(doc: Document): WorkflowProgressiveClock {
  const view = doc.defaultView; if (!view) throw new Error('A browser window is required.');
  return {
    now: () => view.performance.now(),
    schedule(callback) {
      let frame: number | undefined; let timer: number | undefined; let finished = false;
      const clear = () => { if (frame !== undefined) view.cancelAnimationFrame(frame); if (timer !== undefined) view.clearTimeout(timer); frame = undefined; timer = undefined; doc.removeEventListener('visibilitychange', reschedule); };
      const run = () => { if (finished) return; finished = true; clear(); callback(); };
      const reschedule = () => { if (frame !== undefined) view.cancelAnimationFrame(frame); if (timer !== undefined) view.clearTimeout(timer); frame = undefined; timer = undefined; if (doc.hidden || typeof view.requestAnimationFrame !== 'function') timer = view.setTimeout(run, 0); else frame = view.requestAnimationFrame(run); };
      doc.addEventListener('visibilitychange', reschedule); reschedule();
      return () => { if (!finished) { finished = true; clear(); } };
    },
  };
}

/** Host callbacks synchronously commit one item or throw before committing. Graph storage stays host-owned. */
export function createWorkflowProgressiveMount<N extends WorkflowProgressiveNode, E extends WorkflowProgressiveEdge>(options: {
  clock: WorkflowProgressiveClock;
  budgetMs?: number;
  hasNode(id: string): boolean;
  hasEdge(id: string): boolean;
  mountNode(node: N, index: number): void;
  mountEdge(edge: E, index: number): void;
  onDiagnostic?(diagnostic: WorkflowProgressiveDiagnostic): void;
  onError(error: unknown): void;
}) {
  const budget = options.budgetMs ?? 6;
  if (!Number.isFinite(budget) || budget <= 0 || !options.clock || typeof options.clock.now !== 'function' || typeof options.clock.schedule !== 'function' || typeof options.hasNode !== 'function' || typeof options.hasEdge !== 'function' || typeof options.mountNode !== 'function' || typeof options.mountEdge !== 'function' || typeof options.onError !== 'function') throw new TypeError('Invalid progressive mount options.');
  type NodeEntry = { node: N; index: number; parent?: string };
  type EdgeEntry = { edge: E; index: number; remaining: number };
  let mounting = new Set<string>(); let nodes = new Map<string, NodeEntry>(); let adjacency = new Map<string, EdgeEntry[]>(); let mounted = new Set<string>(); let priority: string[] = []; let priorityQueued = new Set<string>(); let normal: string[] = []; let edges: EdgeEntry[] = [];
  let diagnostics: WorkflowProgressiveDiagnostic[] = []; let priorityCursor = 0; let normalCursor = 0; let edgeCursor = 0; let epoch = 0; let destroyed = false; let cancelFrame: (() => void) | undefined; let settled = true;
  let done: Promise<WorkflowProgressiveOutcome> = Promise.resolve('complete'); let settle: ((result: WorkflowProgressiveOutcome) => void) | undefined;
  const finish = (result: WorkflowProgressiveOutcome) => { if (settled) return; settled = true; cancelFrame?.(); cancelFrame = undefined; settle?.(result); settle = undefined; };
  const fail = (error: unknown) => { finish('failed'); options.onError(error); };
  const enqueueAncestors = (id: string, into: string[], queued: Set<string>) => { const path: string[] = []; let at: string | undefined = id; while (at !== undefined && nodes.has(at) && !mounted.has(at) && !queued.has(at)) { queued.add(at); path.push(at); at = nodes.get(at)!.parent; } for (let i = path.length - 1; i >= 0; i--) into.push(path[i]!); };
  const mountOne = (id: string, current: number) => {
    if (mounted.has(id) || mounting.has(id)) return; const entry = nodes.get(id); if (!entry) return;
    const activeMounts = mounting; activeMounts.add(id);
    try { options.mountNode(entry.node, entry.index); } finally { activeMounts.delete(id); }
    if (destroyed || epoch !== current) return;
    mounted.add(id); for (const edge of adjacency.get(id) ?? []) if (--edge.remaining === 0) edges.push(edge);
  };
  const drainNode = () => { while (priorityCursor < priority.length) { const id = priority[priorityCursor++]!; priorityQueued.delete(id); if (!mounted.has(id)) return id; } while (normalCursor < normal.length) { const id = normal[normalCursor++]!; if (!mounted.has(id)) return id; } return undefined; };
  const schedule = () => { if (destroyed || settled || cancelFrame) return; const current = epoch; cancelFrame = options.clock.schedule(() => { cancelFrame = undefined; if (destroyed || settled || epoch !== current) return; run(current); }); };
  const run = (current: number) => {
    const start = options.clock.now(); let worked = false;
    try {
      while (!destroyed && !settled && epoch === current) {
        if (worked && options.clock.now() - start >= budget) break;
        if (edgeCursor < edges.length) { const edge = edges[edgeCursor++]!; options.mountEdge(edge.edge, edge.index); worked = true; continue; }
        const id = drainNode(); if (id === undefined) { finish(diagnostics.length ? 'incomplete' : 'complete'); return; }
        mountOne(id, current); worked = true;
      }
      if (!destroyed && !settled && epoch === current) schedule();
    } catch (error) { if (!destroyed && epoch === current) fail(error); else throw error; }
  };
  return {
    replace(graph: WorkflowProgressiveGraph<N, E>, priorityIds: readonly string[] = []) {
      if (destroyed) throw new Error('Progressive mount is destroyed.');
      finish('cancelled'); const current = ++epoch; nodes = new Map(); adjacency = new Map(); mounted = new Set(); mounting = new Set(); priority = []; priorityQueued = new Set(); normal = []; edges = []; priorityCursor = normalCursor = edgeCursor = 0; diagnostics = []; settled = false; done = new Promise(resolve => { settle = resolve; });
      try {
        const snapshot = copyValue(graph, new WeakMap());
        for (const [index, node] of snapshot.nodes.entries()) { if (!node.id || nodes.has(node.id)) throw new TypeError('Invalid progressive node ID.'); nodes.set(node.id, { node, index, parent: node.parentId }); }
        for (const entry of nodes.values()) if (entry.parent !== undefined && !nodes.has(entry.parent)) { diagnostics.push({ type: 'missing-parent', nodeId: entry.node.id, parentId: entry.parent }); entry.parent = undefined; }
        const doneNodes = new Set<string>();
        for (const id of nodes.keys()) {
          if (doneNodes.has(id)) continue; const path: string[] = []; const local = new Map<string, number>(); let at: string | undefined = id;
          while (at !== undefined && !doneNodes.has(at) && !local.has(at)) { local.set(at, path.length); path.push(at); at = nodes.get(at)?.parent; }
          if (at !== undefined && local.has(at)) { const cycle = path.slice(local.get(at)!); diagnostics.push({ type: 'parent-cycle', nodeIds: cycle }); for (const member of cycle) nodes.get(member)!.parent = undefined; }
          for (const member of path) doneNodes.add(member);
        }
        for (const id of nodes.keys()) { if (options.hasNode(id)) mounted.add(id); if (destroyed || epoch !== current) return; }
        const ids = new Set<string>();
        for (const [index, edge] of snapshot.edges.entries()) {
          if (!edge.id || ids.has(edge.id)) throw new TypeError('Invalid progressive edge ID.'); ids.add(edge.id);
          if (!nodes.has(edge.source) || !nodes.has(edge.target)) { diagnostics.push({ type: 'missing-endpoint', edgeId: edge.id }); continue; }
          const exists = options.hasEdge(edge.id); if (destroyed || epoch !== current) return; if (exists) continue;
          const endpoints = edge.source === edge.target ? [edge.source] : [edge.source, edge.target]; const entry: EdgeEntry = { edge, index, remaining: 0 };
          for (const id of endpoints) if (!mounted.has(id)) { entry.remaining++; const list = adjacency.get(id) ?? []; list.push(entry); adjacency.set(id, list); }
          if (entry.remaining === 0) edges.push(entry);
        }
        for (const id of priorityIds) enqueueAncestors(id, priority, priorityQueued); const queued = new Set(priorityQueued); for (const id of nodes.keys()) enqueueAncestors(id, normal, queued);
        for (const diagnostic of diagnostics) { options.onDiagnostic?.(diagnostic); if (destroyed || epoch !== current) return; }
        schedule();
      } catch (error) { if (!destroyed && epoch === current) fail(error); else throw error; }
    },
    prioritize(id: string) { if (destroyed) throw new Error('Progressive mount is destroyed.'); if (settled || !nodes.has(id)) return; enqueueAncestors(id, priority, priorityQueued); schedule(); },
    /** Mount an explicitly requested node and ancestors now, so focus need not wait for a frame. */
    materializeNode(id: string): boolean {
      if (destroyed) throw new Error('Progressive mount is destroyed.'); if (!nodes.has(id)) return false; const current = epoch; const queue: string[] = []; enqueueAncestors(id, queue, new Set());
      try { for (const member of queue) { if (mounting.has(member)) return false; mountOne(member, current); if (destroyed || epoch !== current) return false; } schedule(); return mounted.has(id); }
      catch (error) { if (!destroyed && epoch === current) fail(error); throw error; }
    },
    getProgress() { return { mounted: mounted.size, total: nodes.size, pending: !settled }; },
    getDiagnostics(): WorkflowProgressiveDiagnostic[] { return diagnostics.map(item => item.type === 'parent-cycle' ? { ...item, nodeIds: [...item.nodeIds] } : { ...item }); },
    whenComplete(signal?: AbortSignal): Promise<WorkflowProgressiveOutcome> {
      if (!signal) return done; if (signal.aborted) return Promise.resolve('cancelled');
      return new Promise(resolve => { const abort = () => { signal.removeEventListener('abort', abort); resolve('cancelled'); }; signal.addEventListener('abort', abort, { once: true }); void done.then(result => { signal.removeEventListener('abort', abort); resolve(result); }); });
    },
    cancel() { if (destroyed) return; epoch++; finish('cancelled'); },
    destroy() { if (destroyed) return; destroyed = true; epoch++; finish('cancelled'); nodes.clear(); adjacency.clear(); mounted.clear(); priority = []; priorityQueued.clear(); normal = []; edges = []; },
  };
}
