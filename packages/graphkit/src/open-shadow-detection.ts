/** Detect known shadow subtrees before serializing a live light-DOM clone.
 * Closed roots are intentionally opaque; hosts must declare and snapshot those renderers.
 */
export function hasWorkflowOpenShadow(root: Element): boolean {
  const pending = [root];
  while (pending.length) {
    const element = pending.pop()!;
    if (element.shadowRoot) return true;
    for (const child of element.children) pending.push(child);
  }
  return false;
}
