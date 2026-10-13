/**
 * A memoised, once-only loader for a module the extension must NOT evaluate at activation.
 *
 * ⛔ WHY THIS EXISTS, MEASURED (AD-38 cold-activation work, 2026-09-30). `dist/extension.node.js` is
 * bundled CJS, so every STATIC import in `extension.node.ts` is evaluated before `activate()` is
 * called. Timed on the built bundle with a stub host: `require()` cost 365–388 ms while `activate()`
 * itself cost 2.4 ms — i.e. >99% of cold activation was module evaluation the extension did not need
 * yet. The bridges behind the registered commands drag the playground barrel, and through it `vue`,
 * `@vue-flow/core`, `react-dom` and `@xyflow/react`: ~1.6 MiB of renderer code in a host that never
 * renders. Story 4.5's `mcpBridge.node.ts` already proved a runtime `await import` works in this
 * bundle; this is the same move applied to the five bridge factories.
 *
 * ⛔ WHAT MUST NOT CHANGE, and what this helper is shaped to preserve. Story 4.1's contract requires
 * every command REGISTERED at activation and the three capability context keys PUBLISHED at
 * activation — the frozen `when` clauses in `contracts.ts` read them — and AC-4 requires the release
 * cohort evaluated eagerly and failing closed. None of that moves: `activation.ts` still registers
 * all thirteen handlers and awaits all three `setContext` calls, and a port is still PRESENT (the gate
 * tests `commandId in ports`) the moment activation returns. Only the module BEHIND a port is
 * deferred, to the first invocation of that command.
 *
 * `peek()` is the other half of the contract: a shutdown hook for a module that was never loaded
 * must be a no-op, not a load. Disposing something to tear it straight down would reintroduce the
 * whole cost at deactivation.
 */
export type LazyModule<T> = Readonly<{
  /** Loads on first call, and returns the SAME instance thereafter — including under concurrency. */
  get(): Promise<T>;
  /** The instance if it has finished loading, otherwise `undefined`. Never triggers a load. */
  peek(): T | undefined;
}>;

export const lazyModule = <T>(load: () => Promise<T>): LazyModule<T> => {
  let instance: T | undefined;
  // ⛔ THE PROMISE IS MEMOISED, not the settled value alone. Two commands invoked before the first
  // import resolves would otherwise each construct a bridge, and the playground bridge owns a child
  // process — two of them is a second listener on one port.
  let pending: Promise<T> | undefined;
  return Object.freeze({
    get: async (): Promise<T> => {
      // ⛔ A REJECTION IS NOT MEMOISED. Memoising the promise is what keeps two concurrent callers
      // on one instance, but memoising a FAILED import turns one transient load error — a disk
      // hiccup, a partially written bundle, an out-of-memory spike — into a command that can never
      // work again for the life of the window. The pending slot is cleared on failure so the next
      // invocation retries, while the resolved slot is still assigned exactly once.
      pending ??= load().then((loaded) => {
        instance = loaded;
        return loaded;
      }, (error: unknown) => {
        pending = undefined;
        throw error;
      });
      return pending;
    },
    peek: () => instance,
  });
};
