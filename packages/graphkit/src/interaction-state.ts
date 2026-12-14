export interface WorkflowInteractionFlags {
  nodesDraggable: boolean;
  nodesConnectable: boolean;
  elementsSelectable: boolean;
}
export interface WorkflowInteractionState {
  get(): Readonly<WorkflowInteractionFlags>;
  /** Sets all three flags together, matching the source setInteractive action. */
  setInteractive(enabled: boolean): void;
  setFlags(flags: Partial<WorkflowInteractionFlags>): void;
  /** Returns false when selection is disabled; explicit graph removal remains available. */
  resetSelection(graph: { removeSelectedNodes(): void; removeSelectedEdges(): void }): boolean;
  subscribe(listener: (flags: Readonly<WorkflowInteractionFlags>) => void): () => void;
  destroy(): void;
}

/** Per-host interaction policy, independent of graph size and rendering framework. */
export function createWorkflowInteractionState(initial: Partial<WorkflowInteractionFlags> = {}): WorkflowInteractionState {
  const keys = ['nodesDraggable', 'nodesConnectable', 'elementsSelectable'] as const;
  const validate = (value: Partial<WorkflowInteractionFlags>) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid interaction flags.');
    for (const key of Object.keys(value)) if (!keys.includes(key as typeof keys[number]) || typeof value[key as keyof WorkflowInteractionFlags] !== 'boolean') throw new TypeError(`Invalid interaction flag '${key}'.`);
  };
  validate(initial);
  let flags: WorkflowInteractionFlags = { nodesDraggable: true, nodesConnectable: true, elementsSelectable: true, ...initial };
  let disposed = false; let notifying = false;
  const listeners = new Set<(value: Readonly<WorkflowInteractionFlags>) => void>();
  const pending: { flags: Readonly<WorkflowInteractionFlags>; listeners: ((value: Readonly<WorkflowInteractionFlags>) => void)[] }[] = [];
  const ensure = () => { if (disposed) throw new Error('Interaction state is disposed.'); };
  const update = (patch: Partial<WorkflowInteractionFlags>) => {
    ensure(); validate(patch);
    const next = { ...flags, ...patch }; if (keys.every(key => next[key] === flags[key])) return;
    flags = next; pending.push({ flags: Object.freeze({ ...next }), listeners: [...listeners] }); if (notifying) return;
    notifying = true; let failed = false; let failure: unknown;
    try { for (let i = 0; i < pending.length; i++) for (const listener of pending[i]!.listeners) if (!disposed && listeners.has(listener)) try { listener(pending[i]!.flags); } catch (error) { if (!failed) { failure = error; failed = true; } } }
    finally { pending.length = 0; notifying = false; }
    if (failed) throw failure;
  };
  return {
    get: () => Object.freeze({ ...flags }),
    setInteractive(enabled) { if (typeof enabled !== 'boolean') throw new TypeError('Interactive state must be boolean.'); update({ nodesDraggable: enabled, nodesConnectable: enabled, elementsSelectable: enabled }); },
    setFlags: update,
    resetSelection(graph) { ensure(); if (!flags.elementsSelectable) return false; graph.removeSelectedNodes(); graph.removeSelectedEdges(); return true; },
    subscribe(listener) { ensure(); listeners.add(listener); return () => { listeners.delete(listener); }; },
    destroy() { if (disposed) return; disposed = true; listeners.clear(); pending.length = 0; },
  };
}
