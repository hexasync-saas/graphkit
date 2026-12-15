/** Renderer-owned content lives inside the supplied container; the canvas owns that container. */
export type WorkflowRendererKind = 'node' | 'edge' | 'edge-label' | 'handle';
export interface WorkflowRendererContext<State = unknown, Geometry = unknown, Commands = unknown> {
  readonly id: string;
  readonly type: string;
  readonly state: Readonly<State>;
  readonly geometry: Readonly<Geometry>;
  readonly commands: Commands;
}
export interface WorkflowRendererInstance<C extends WorkflowRendererContext> {
  update(context: C): void;
  dispose(): void;
}
export type WorkflowRendererFactory<C extends WorkflowRendererContext> = (container: Element, context: C) => WorkflowRendererInstance<C>;
export interface WorkflowRendererError {
  readonly kind: WorkflowRendererKind;
  readonly type: string;
  readonly id: string;
  readonly phase: 'mount' | 'update' | 'dispose';
  readonly error: unknown;
}
export interface WorkflowRendererHandle<C extends WorkflowRendererContext> {
  readonly failed: boolean;
  update(context: C): void;
  dispose(): void;
}
export interface WorkflowRendererRegistry<C extends WorkflowRendererContext> {
  /** Replacing a type notifies subscribers; failed notifications roll back when not superseded. */
  register(kind: WorkflowRendererKind, type: string, factory: WorkflowRendererFactory<C>): () => void;
  has(kind: WorkflowRendererKind, type: string): boolean;
  subscribe(listener: (change: { kind: WorkflowRendererKind; type: string }) => void): () => void;
  mount(kind: WorkflowRendererKind, type: string, container: Element, context: C): WorkflowRendererHandle<C>;
}

/** Per-instance renderer registrations and lifecycle. Hosts choose when to remount on registry changes. */
export function createWorkflowRendererRegistry<C extends WorkflowRendererContext>(onError: (failure: WorkflowRendererError) => void): WorkflowRendererRegistry<C> {
  if (typeof onError !== 'function') throw new TypeError('A renderer error handler is required.');
  const registrations = new Map<WorkflowRendererKind, Map<string, { factory: WorkflowRendererFactory<C> }>>();
  const revisions = new Map<WorkflowRendererKind, Map<string, number>>();
  let sequence = 0;
  const listeners = new Set<(change: { kind: WorkflowRendererKind; type: string }) => void>();
  const notify = (kind: WorkflowRendererKind, type: string) => {
    let failure: unknown; let failed = false;
    for (const listener of [...listeners]) if (listeners.has(listener)) {
      try { listener({ kind, type }); } catch (error) { if (!failed) { failure = error; failed = true; } }
    }
    if (failed) throw failure;
  };
  const entry = (kind: WorkflowRendererKind, type: string) => registrations.get(kind)?.get(type);
  const transact = (kind: WorkflowRendererKind, type: string, apply: () => void, rollback: () => void, isPresent: () => boolean) => {
    let group = revisions.get(kind);
    if (!group) { group = new Map(); revisions.set(kind, group); }
    const revision = ++sequence;
    apply(); group.set(type, revision);
    try {
      notify(kind, type);
    } catch (error) {
      // A nested registration may have intentionally replaced this one; never undo it.
      if (group.get(type) === revision) {
        rollback();
        const rollbackRevision = ++sequence;
        group.set(type, rollbackRevision);
        try { notify(kind, type); }
        catch (rollbackError) { throw new AggregateError([error, rollbackError], 'Renderer registration and rollback notification failed.'); }
        finally { if (!isPresent() && group.get(type) === rollbackRevision) group.delete(type); }
      }
      throw error;
    } finally {
      if (!isPresent() && group.get(type) === revision) group.delete(type);
    }
  };
  return {
    register(kind, type, factory) {
      if (!['node', 'edge', 'edge-label', 'handle'].includes(kind) || !type || typeof factory !== 'function') throw new TypeError('Renderer kind, type and factory are required.');
      let group = registrations.get(kind);
      if (!group) { group = new Map(); registrations.set(kind, group); }
      const registration = { factory };
      const previous = group.get(type);
      transact(kind, type, () => group!.set(type, registration), () => { if (previous) group!.set(type, previous); else group!.delete(type); }, () => group!.has(type));
      return () => {
        if (group!.get(type) !== registration) return;
        transact(kind, type, () => group!.delete(type), () => group!.set(type, registration), () => group!.has(type));
      };
    },
    has: (kind, type) => !!entry(kind, type),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    mount(kind, type, container, context) {
      const registration = entry(kind, type);
      if (!registration) throw new Error(`No ${kind} renderer is registered for '${type}'.`);
      if (!context.id || context.type !== type) throw new TypeError('Renderer context must have an ID and match the registered type.');
      const id = context.id;
      let instance: WorkflowRendererInstance<C> | undefined;
      let disposed = false;
      let failed = false;
      const fallback = () => {
        const doc = container.ownerDocument;
        const element = container.namespaceURI === 'http://www.w3.org/2000/svg'
          ? doc.createElementNS('http://www.w3.org/2000/svg', 'text')
          : doc.createElement('span');
        element.setAttribute('role', 'alert');
        element.textContent = `Unable to display ${kind} ${id}.`;
        container.replaceChildren(element);
      };
      const report = (phase: WorkflowRendererError['phase'], error: unknown) => onError({ kind, type, id, phase, error });
      try {
        instance = registration.factory(container, context);
        if (!instance || typeof instance.update !== 'function' || typeof instance.dispose !== 'function') throw new TypeError('Renderer must provide update and dispose functions.');
      } catch (error) {
        const previous = instance; instance = undefined; failed = true;
        let disposalError: unknown; let disposalFailed = false;
        try { if (typeof previous?.dispose === 'function') previous.dispose(); } catch (failure) { disposalError = failure; disposalFailed = true; }
        fallback(); report('mount', error);
        if (disposalFailed) report('dispose', disposalError);
      }
      return {
        get failed() { return failed; },
        update(next) {
          if (disposed) throw new Error('Renderer has been disposed.');
          if (failed) throw new Error('Renderer failed; remount it before updating.');
          if (next.id !== id || next.type !== type) throw new TypeError('Renderer updates must preserve ID and type.');
          try { instance!.update(next); } catch (error) {
            if (disposed) { report('update', error); return; }
            const previous = instance; instance = undefined; failed = true;
            let disposalError: unknown; let disposalFailed = false;
            try { previous!.dispose(); } catch (failure) { disposalError = failure; disposalFailed = true; }
            if (!disposed) fallback();
            report('update', error);
            if (disposalFailed) report('dispose', disposalError);
          }
        },
        dispose() {
          if (disposed) return;
          disposed = true;
          const previous = instance; instance = undefined;
          try { previous?.dispose(); } catch (error) { report('dispose', error); throw error; }
          finally { container.replaceChildren(); }
        },
      };
    },
  };
}
