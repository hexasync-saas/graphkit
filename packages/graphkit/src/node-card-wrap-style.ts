// D11: built-in card text-wrap defaults as zero-specificity rules on `data-card-wrap`, so plain consumer CSS (or the
// --graphkit-card-text-white-space / --graphkit-card-text-wrap properties) can choose clip, ellipsis or no-break without !important.
// Internal module: not re-exported from index.ts.
export const workflowNodeCardWrapCss = `:where([data-workflow-node-card] [data-card-field][data-card-wrap]) { min-width: 0; max-width: 100%; white-space: var(--graphkit-card-text-white-space, normal); overflow-wrap: var(--graphkit-card-text-wrap, anywhere); }
:where([data-workflow-node-card] [data-card-field][data-card-wrap="break-word"]) { overflow-wrap: var(--graphkit-card-text-wrap, break-word); }
:where([data-workflow-node-card] [data-card-field="subtitle"], [data-workflow-node-card] [data-card-field="caption"]) { min-width: revert; max-width: revert; white-space: revert; }`;

const shared = new WeakMap<Node, { style: HTMLStyleElement; users: number }>();

/** Share one wrap stylesheet per connected document or shadow root; returns its release. A detached container gets
 * none here: inside a canvas the canvas stylesheet already carries the same rules. */
export function acquireWorkflowNodeCardWrapStyle(container: Element): () => void {
  if (!container.isConnected) return () => {};
  const tree = container.getRootNode();
  const parent = tree.nodeType === 9 ? (tree as Document).head : tree.nodeType === 11 ? tree : undefined;
  if (!parent) return () => {};
  let entry = shared.get(parent);
  if (!entry) {
    const style = container.ownerDocument.createElement('style'); style.dataset.workflowNodeCardWrapStyle = ''; style.textContent = workflowNodeCardWrapCss;
    parent.appendChild(style); entry = { style, users: 0 }; shared.set(parent, entry);
  }
  // The host may have removed the shared element while users remain: restore the same element (its users still count).
  else if (!entry.style.isConnected || entry.style.parentNode !== parent) parent.appendChild(entry.style);
  entry.users++; const owned = entry; let released = false;
  return () => { if (released) return; released = true; if (--owned.users === 0) { owned.style.remove(); if (shared.get(parent) === owned) shared.delete(parent); } };
}
