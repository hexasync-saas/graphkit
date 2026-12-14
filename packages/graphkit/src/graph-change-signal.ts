const signals = new WeakSet<object>();

/** Internal: marks a change listener that only needs to know that something changed, so that no event is copied for it. */
export function graphChangeSignal(listener: () => void): () => void { signals.add(listener); return listener; }
export const isGraphChangeSignal = (listener: object): boolean => signals.has(listener);
