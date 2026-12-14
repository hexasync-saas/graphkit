import type { WorkflowViewport } from './persistence.js';
import { snapWorkflowCoordinate } from './coordinate-snap.js';

export type WorkflowCoordinateTransform = readonly [translateX: number, translateY: number, scale: number];
export interface WorkflowCoordinatePoint { x: number; y: number }

/** Convert pane-relative screen coordinates to flow coordinates, optionally snapping to a flow-space grid. */
export function pointToRendererPoint(point: WorkflowCoordinatePoint, [translateX, translateY, scale]: WorkflowCoordinateTransform, snapToGrid = false, snapGrid: readonly [number, number] = [1, 1]): WorkflowCoordinatePoint {
  const x = (point.x - translateX) / scale; const y = (point.y - translateY) / scale;
  return snapToGrid ? { x: snapWorkflowCoordinate(x, snapGrid[0]), y: snapWorkflowCoordinate(y, snapGrid[1]) } : { x, y };
}

/** Convert flow coordinates to pane-relative screen coordinates. */
export function rendererPointToPoint(point: WorkflowCoordinatePoint, [translateX, translateY, scale]: WorkflowCoordinateTransform): WorkflowCoordinatePoint {
  return { x: point.x * scale + translateX, y: point.y * scale + translateY };
}

let viewportControllerSequence = 0;

export interface ViewportProposalContext { readonly proposalId: string }
export type ViewportOutcome = 'committed' | 'proposed' | 'cancelled';
export type ViewportEvent = Readonly<{
  type: 'start' | 'change' | 'end' | 'cancel';
  session: number;
  viewport: Readonly<WorkflowViewport>;
  /** Proposed value can differ from viewport when the host controls acceptance. */
  proposed?: Readonly<WorkflowViewport>;
  outcome?: ViewportOutcome;
  nativeEvent: Event | null;
  /** Identity of this proposal or its host acknowledgment, when available. */
  proposalId?: string;
}>;
export interface ViewportPolicy {
  minZoom: number;
  maxZoom: number;
  translateExtent?: { minX: number; minY: number; maxX: number; maxY: number };
}
export interface ViewportPolicyUpdate {
  minZoom?: number;
  maxZoom?: number;
  /** Null removes a previously configured extent; undefined leaves it unchanged. */
  translateExtent?: ViewportPolicy['translateExtent'] | null;
}
export interface ViewportController {
  get(): WorkflowViewport;
  /** Constrain a hypothetical viewport using the current or supplied pane without changing state or emitting events. */
  normalize(viewport: WorkflowViewport, pane?: { width: number; height: number }): WorkflowViewport;
  /** Host-authoritative state; interrupts an active gesture unless it synchronously accepts its proposal. */
  sync(viewport: WorkflowViewport, options?: { proposalId?: string }): void;
  setPane(size: { width: number; height: number }): void;
  getPolicy(): ViewportPolicy;
  /** Host-authoritative update; atomically validates policy and reclamps the viewport. */
  setPolicy(update: ViewportPolicyUpdate, options?: { pane?: { width: number; height: number }; beforeNotify?: (change: { policyChanged: boolean; viewportChanged: boolean }) => void }): void;
  begin(nativeEvent?: Event | null): number;
  propose(session: number, viewport: WorkflowViewport, nativeEvent?: Event | null): ViewportOutcome;
  end(session: number, nativeEvent?: Event | null): boolean;
  /** Cancellation does not undo changes already committed during a gesture. */
  cancel(session: number, nativeEvent?: Event | null): boolean;
  subscribe(listener: (event: ViewportEvent) => void): () => void;
  destroy(): void;
}
export interface ViewportControllerOptions {
  initial?: WorkflowViewport;
  minZoom?: number;
  maxZoom?: number;
  /** Bounds in flow coordinates. Viewports larger than the extent are centered on that axis. */
  translateExtent?: { minX: number; minY: number; maxX: number; maxY: number };
  pane?: { width: number; height: number };
  controlled?: boolean;
  request?: (viewport: Readonly<WorkflowViewport>, context: ViewportProposalContext) => 'accept' | 'reject' | 'defer';
}

/** Host-owned decisions; no DOM, timer, animation or graph-size policy. */
export function createViewportController(options: ViewportControllerOptions = {}): ViewportController {
  const validatePolicy = (value: ViewportPolicy): void => {
    if (!Number.isFinite(value.minZoom) || value.minZoom <= 0 || !Number.isFinite(value.maxZoom) || value.maxZoom < value.minZoom) throw new TypeError('Invalid viewport zoom bounds.');
    const extent = value.translateExtent;
    if (extent && (![extent.minX, extent.minY, extent.maxX, extent.maxY].every(Number.isFinite) || extent.minX > extent.maxX || extent.minY > extent.maxY)) throw new TypeError('Invalid viewport translate extent.');
  };
  let policy: ViewportPolicy = { minZoom: options.minZoom ?? Number.MIN_VALUE, maxZoom: options.maxZoom ?? Number.MAX_VALUE, ...(options.translateExtent ? { translateExtent: { ...options.translateExtent } } : {}) };
  validatePolicy(policy);
  let pane = { ...(options.pane ?? { width: 0, height: 0 }) };
  const checkPane = (size: typeof pane) => { if (![size.width, size.height].every(Number.isFinite) || size.width < 0 || size.height < 0) throw new TypeError('Invalid viewport pane size.'); };
  checkPane(pane);
  const normalize = (input: WorkflowViewport, paneOverride?: { width: number; height: number }, policyOverride = policy): WorkflowViewport => {
    if (!input || ![input.x, input.y, input.zoom].every(Number.isFinite) || input.zoom <= 0) throw new TypeError('Invalid workflow viewport.');
    if (paneOverride !== undefined) checkPane(paneOverride);
    const currentPane = paneOverride ?? pane;
    const zoom = Math.max(policyOverride.minZoom, Math.min(policyOverride.maxZoom, input.zoom));
    const extent = policyOverride.translateExtent;
    if (!extent) return { x: input.x, y: input.y, zoom };
    const axis = (value: number, min: number, max: number, size: number) => {
      const low = size - max * zoom; const high = -min * zoom;
      const result = low > high ? low / 2 + high / 2 : Math.max(low, Math.min(high, value));
      if (!Number.isFinite(result)) throw new RangeError('Viewport extent exceeds the supported numeric range.');
      return result === 0 ? 0 : result;
    };
    return { x: axis(input.x, extent.minX, extent.maxX, currentPane.width), y: axis(input.y, extent.minY, extent.maxY, currentPane.height), zoom };
  };
  let viewport = normalize(options.initial ?? { x: 0, y: 0, zoom: 1 });
  const controllerId = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${++viewportControllerSequence}`;
  let disposed = false; let revision = 0; let sequence = 0; let proposalSequence = 0;
  let lastSyncProposalId: string | undefined;
  let active: { id: number; input: Event | null } | undefined;
  let requesting = 0;
  const listeners = new Set<(event: ViewportEvent) => void>();
  const pending: { event: ViewportEvent; listeners: ((event: ViewportEvent) => void)[] }[] = []; let notifying = false;
  const ensure = () => { if (disposed) throw new Error('Viewport controller is disposed.'); };
  const equal = (a: WorkflowViewport, b: WorkflowViewport) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;
  const equalExtent = (a: ViewportPolicy['translateExtent'], b: ViewportPolicy['translateExtent']) => a === b || (!!a && !!b && a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY);
  const emit = (type: ViewportEvent['type'], session: number, input: Event | null, proposed?: WorkflowViewport, outcome?: ViewportOutcome, proposalId?: string) => {
    const event = Object.freeze({ type, session, viewport: Object.freeze({ ...viewport }), nativeEvent: input, ...(proposed ? { proposed: Object.freeze({ ...proposed }) } : {}), ...(outcome ? { outcome } : {}), ...(proposalId === undefined ? {} : { proposalId }) });
    pending.push({ event, listeners: [...listeners] }); if (notifying) return;
    notifying = true; let failed = false; let failure: unknown;
    const failedStarts = new Set<number>(); const cleanupFailures: unknown[] = [];
    try {
      for (let index = 0; index < pending.length; index++) {
        const next = pending[index]!; let startFailed = false;
        for (const listener of next.listeners) if (!disposed && listeners.has(listener)) try { listener(next.event); } catch (error) {
          if (!failed) { failed = true; failure = error; }
          else if (next.event.type === 'cancel' && failedStarts.has(next.event.session)) cleanupFailures.push(error);
          if (next.event.type === 'start') startFailed = true;
        }
        // A reentrant begin can queue a start notification. Cancel only the
        // session whose start failed, leaving any newer session untouched.
        if (startFailed && active?.id === next.event.session) { failedStarts.add(next.event.session); cancelActive(next.event.nativeEvent); }
      }
    }
    finally { pending.length = 0; notifying = false; }
    if (failed) throw cleanupFailures.length ? new AggregateError([failure, ...cleanupFailures], 'Viewport start and cleanup failed.') : failure;
  };
  const cancelActive = (input: Event | null) => { const previous = active; if (!previous) return false; active = undefined; emit('cancel', previous.id, input, undefined, 'cancelled'); return true; };
  const notifyCommittedViewport = (appliedRevision: number, proposalId?: string) => {
    const failures: unknown[] = [];
    try { cancelActive(null); } catch (error) { failures.push(error); }
    if (revision === appliedRevision && !disposed) {
      try { emit('change', 0, null, undefined, 'committed', proposalId); } catch (error) { failures.push(error); }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Viewport notification failed.');
  };
  return {
    get: () => ({ ...viewport }),
    normalize(next, paneOverride) { ensure(); return normalize(next, paneOverride); },
    sync(next, metadata) { ensure(); if (metadata?.proposalId !== undefined && (typeof metadata.proposalId !== 'string' || !metadata.proposalId)) throw new TypeError('Invalid viewport proposal id.'); const value = normalize(next); if (equal(value, viewport)) return; if (requesting) lastSyncProposalId = metadata?.proposalId; viewport = value; revision++; if (!requesting) notifyCommittedViewport(revision, metadata?.proposalId); },
    getPolicy() { ensure(); return { ...policy, ...(policy.translateExtent ? { translateExtent: { ...policy.translateExtent } } : {}) }; },
    setPolicy(update, settings = {}) {
      ensure();
      if (!update || typeof update !== 'object' || Array.isArray(update)) throw new TypeError('Invalid viewport policy update.');
      const extent = update.translateExtent === undefined ? policy.translateExtent : update.translateExtent ?? undefined;
      if (extent !== undefined && (typeof extent !== 'object' || Array.isArray(extent))) throw new TypeError('Invalid viewport translate extent.');
      const nextPolicy: ViewportPolicy = { minZoom: update.minZoom === undefined ? policy.minZoom : update.minZoom, maxZoom: update.maxZoom === undefined ? policy.maxZoom : update.maxZoom, ...(extent ? { translateExtent: { ...extent } } : {}) };
      validatePolicy(nextPolicy);
      if (settings.pane !== undefined) checkPane(settings.pane);
      const nextPane = settings.pane ? { ...settings.pane } : pane;
      const nextViewport = normalize(viewport, nextPane, nextPolicy);
      const changed = policy.minZoom !== nextPolicy.minZoom || policy.maxZoom !== nextPolicy.maxZoom || !equalExtent(policy.translateExtent, nextPolicy.translateExtent);
      const viewportChanged = !equal(viewport, nextViewport);
      const paneChanged = pane.width !== nextPane.width || pane.height !== nextPane.height;
      if (!changed && !paneChanged) return;
      policy = nextPolicy; pane = nextPane; viewport = nextViewport;
      if (!changed && !viewportChanged) return;
      revision++; proposalSequence++;
      const appliedRevision = revision;
      settings.beforeNotify?.({ policyChanged: changed, viewportChanged });
      if (revision !== appliedRevision || disposed) return;
      let failure: unknown; let failed = false;
      try { cancelActive(null); } catch (error) { failed = true; failure = error; }
      if (viewportChanged && revision === appliedRevision && !disposed) {
        try { emit('change', 0, null, undefined, 'committed'); } catch (error) { if (!failed) { failed = true; failure = error; } }
      }
      if (failed) throw failure;
    },
    setPane(size) { ensure(); checkPane(size); const previous = pane; pane = { ...size }; let next: WorkflowViewport; try { next = normalize(viewport); } catch (error) { pane = previous; throw error; } if (!equal(next, viewport)) { viewport = next; revision++; notifyCommittedViewport(revision); } },
    begin(input = null) { ensure(); if (active) cancelActive(input); ensure(); const id = ++sequence; active = { id, input }; emit('start', id, input); return id; },
    propose(id, next, input = null) {
      ensure(); if (!active || active.id !== id) return 'cancelled';
      const proposed = normalize(next); const before = revision; const attempt = ++proposalSequence;
      const proposalId = `${controllerId}:${attempt}`;
      let decision: 'accept' | 'reject' | 'defer';
      lastSyncProposalId = undefined; requesting++;
      try { decision = options.request?.(Object.freeze({ ...proposed }), Object.freeze({ proposalId })) ?? 'accept'; }
      catch (error) { if (active?.id === id) cancelActive(input); if (revision !== before) emit('change', 0, null, undefined, 'committed'); throw error; }
      finally { requesting--; }
      // Disposing during the host request cancels this in-flight proposal;
      // calls made after disposal still fail at the entry guard above.
      if (disposed) return 'cancelled';
      if (!['accept', 'reject', 'defer'].includes(decision)) throw new TypeError('Invalid viewport decision.');
      if (!active || active.id !== id || proposalSequence !== attempt) return 'cancelled';
      if (revision !== before && (!equal(viewport, proposed) || decision !== 'accept' || (lastSyncProposalId !== undefined && lastSyncProposalId !== proposalId))) { cancelActive(input); emit('change', 0, null, undefined, 'committed'); return 'cancelled'; }
      const outcome: ViewportOutcome = decision === 'reject' ? 'cancelled' : decision === 'defer' || (options.controlled && revision === before && !equal(viewport, proposed)) ? 'proposed' : 'committed';
      if (outcome === 'committed' && revision === before && !equal(viewport, proposed)) { viewport = proposed; revision++; }
      emit('change', id, input, proposed, outcome, proposalId);
      return outcome;
    },
    end(id, input = null) { ensure(); if (!active || active.id !== id) return false; active = undefined; emit('end', id, input); return true; },
    cancel(id, input = null) { ensure(); return active?.id === id ? cancelActive(input) : false; },
    subscribe(listener) { ensure(); listeners.add(listener); return () => { listeners.delete(listener); }; },
    destroy() { if (disposed) return; disposed = true; active = undefined; listeners.clear(); pending.length = 0; },
  };
}
