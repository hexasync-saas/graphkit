import { equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import type { WorkflowViewport } from './persistence.js';
import { copyValue } from './graph-value.js';

export interface WorkflowFlowSnapshot<N extends GraphStateNode, E extends GraphStateEdge> { nodes: N[]; edges: E[]; viewport: WorkflowViewport }
export type WorkflowFlowResetPlan<N extends GraphStateNode, E extends GraphStateEdge, C = never> = {
  before: WorkflowFlowSnapshot<N, E>; after: WorkflowFlowSnapshot<N, E>;
} & ([C] extends [never] ? object : { configuration: { before: C; after: C } });
/** Host defines how its configuration is captured, detached, and compared. */
export interface WorkflowFlowResetConfiguration<C> {
  get(): C;
  defaults(): C;
  clone(value: C): C;
  equals(left: C, right: C): boolean;
}
export type WorkflowFlowResetOutcome = 'committed' | 'proposed' | 'cancelled';
export interface WorkflowFlowLifecycle<N extends GraphStateNode, E extends GraphStateEdge, C = never> {
  /** Detached graph/viewport data, preserving opaque host values under graph-state's copy contract. */
  toObject(): WorkflowFlowSnapshot<N, E>;
  /** The host owns the complete reset transaction, including controlled state. */
  reset(request: (plan: WorkflowFlowResetPlan<N, E, C>) => WorkflowFlowResetOutcome): WorkflowFlowResetOutcome;
}

/** Vue Flow reset clears the graph and returns to the configured default viewport. */
export function createWorkflowFlowLifecycle<N extends GraphStateNode, E extends GraphStateEdge, C = never>(options: {
  state: GraphState<N, E>;
  getViewport(): WorkflowViewport;
  defaultViewport?: WorkflowViewport | (() => WorkflowViewport);
  configuration?: WorkflowFlowResetConfiguration<C>;
}): WorkflowFlowLifecycle<N, E, C> {
  const checkedViewport = (value: WorkflowViewport): WorkflowViewport => {
    if (!value || ![value.x, value.y, value.zoom].every(Number.isFinite) || value.zoom <= 0) throw new TypeError('Invalid workflow viewport.');
    return { x: value.x, y: value.y, zoom: value.zoom };
  };
  const initialViewport = typeof options.defaultViewport === 'function' ? undefined : checkedViewport(options.defaultViewport ?? { x: 0, y: 0, zoom: 1 });
  const defaultViewport = () => checkedViewport(typeof options.defaultViewport === 'function' ? options.defaultViewport() : initialViewport!);
  const read = (): WorkflowFlowSnapshot<N, E> => {
    // Viewport belongs to the host; reading it may synchronously update graph state.
    // Do not return a graph/viewport pair assembled across two graph revisions.
    const revision = options.state.getRevision?.();
    const graph = options.state.getSnapshot();
    const viewport = checkedViewport(options.getViewport());
    const current = revision === undefined
      ? equivalentSelection(graph, options.state.getSnapshot())
      : options.state.getRevision?.() === revision;
    if (!current) throw new Error('Flow changed during snapshot.');
    return { ...graph, viewport };
  };
  const clone = (value: WorkflowFlowSnapshot<N, E>): WorkflowFlowSnapshot<N, E> => copyValue(value, new WeakMap());
  let resetting = false;
  return {
    toObject: read,
    reset(request) {
      if (resetting) throw new Error('Flow reset is already in progress.');
      if (typeof request !== 'function') throw new TypeError('Flow reset requires a host transaction.');
      resetting = true;
      try {
        const before = read();
        const config = options.configuration;
        const configBefore = config ? config.clone(config.get()) : undefined;
        const after: WorkflowFlowSnapshot<N, E> = { nodes: [], edges: [], viewport: defaultViewport() };
        const configAfter = config ? config.clone(config.defaults()) : undefined;
        const plan = { before: clone(before), after: clone(after), ...(config ? { configuration: { before: config.clone(configBefore as C), after: config.clone(configAfter as C) } } : {}) } as WorkflowFlowResetPlan<N, E, C>;
        if (config && !config.equals(config.get(), configBefore as C)) throw new Error('Flow changed before reset.');
        if (!equivalentSelection(read(), before)) throw new Error('Flow changed before reset.');
        const outcome = request(plan);
        if (!['committed', 'proposed', 'cancelled'].includes(outcome)) throw new TypeError('Invalid flow reset outcome.');
        const expected = outcome === 'committed' ? after : before;
        const expectedConfig = outcome === 'committed' ? configAfter : configBefore;
        const actual = read();
        const revision = options.state.getRevision?.();
        const configurationMatches = !config || config.equals(config.get(), expectedConfig as C);
        // Configuration accessors may synchronously update the graph. Check after
        // running them so a previously read snapshot cannot certify a stale commit.
        const graphMatches = revision === undefined
          ? equivalentSelection(options.state.getSnapshot(), { nodes: actual.nodes, edges: actual.edges })
          : options.state.getRevision?.() === revision;
        if (!equivalentSelection(actual, expected) || !configurationMatches || !graphMatches) {
          if (outcome === 'committed') throw new Error('Flow reset reported a commit without applying the complete reset.');
          throw new Error('Flow changed during an uncommitted reset.');
        }
        return outcome;
      } finally { resetting = false; }
    },
  };
}
