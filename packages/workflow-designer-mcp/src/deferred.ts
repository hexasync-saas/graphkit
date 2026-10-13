/**
 * `Promise.withResolvers`, as a function this package OWNS.
 *
 * ⛔ WHY THIS EXISTS RATHER THAN THE BUILT-IN. `Promise.withResolvers` landed in V8 12.0 and reached
 * Node in 22.0 — it does NOT exist on Node 20.x. The extension that stages this server declares
 * `engines.vscode ^1.90.0`, and a VS Code 1.90 desktop host spawns its children from an Electron 29
 * `process.execPath` reporting `process.versions.node === '20.9.0'`. Electron 29 carries Chromium
 * 122 / V8 12.2, so the built-in HAPPENS to be present there — but plain Node 20.9, which is what
 * `engines.node` is a statement about and what a remote/server host or an `npx` user actually runs,
 * does not have it (measured on node v20.19.0 and v20.20.2: `typeof Promise.withResolvers` is
 * `undefined`). Depending on the Electron uplift would make `engines.node` a claim this package
 * cannot honour off-Electron, so the six former call sites call this instead and the declared floor
 * is true on every runtime in range.
 *
 * ⚠️ NOT a global polyfill. Nothing here touches `Promise`; assigning `Promise.withResolvers` on a
 * shared intrinsic from inside a library is a side effect on the embedder's realm, and in the
 * extension host that realm is shared with every other extension.
 */
export type Deferred<T> = Readonly<{
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}>;

export const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((settle, fail) => {
    resolve = settle;
    reject = fail;
  });
  return { promise, resolve, reject };
};
