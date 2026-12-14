// First known concrete role in WAI-ARIA 1.2; UA-specific extensions may differ.
const concreteRoles = new Set(('alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img insertion link list listbox listitem log main marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong subscript superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem').split(' '));
const interactiveRoles = new Set('button slider textbox checkbox switch combobox radio tab menuitem spinbutton link menuitemcheckbox menuitemradio searchbox option gridcell treeitem scrollbar'.split(' '));
const canvasNodeWrappers = new WeakSet<Element>();
const canvasEdgeHits = new WeakMap<Element, Element>();
const canvasEdgeResolvers = new WeakMap<Element, (element: Element) => string | undefined>();
export const registerWorkflowEdgeResolver = (root: Element, resolve: (element: Element) => string | undefined) => { canvasEdgeResolvers.set(root, resolve); };
export const unregisterWorkflowEdgeResolver = (root: Element) => { canvasEdgeResolvers.delete(root); };
export const getWorkflowEdgeResolver = (root: Element) => canvasEdgeResolvers.get(root);
export const registerWorkflowEdgeHit = (element: Element, root: Element) => { canvasEdgeHits.set(element, root); };
export const unregisterWorkflowEdgeHit = (element: Element) => { canvasEdgeHits.delete(element); };
export const isWorkflowEdgeHitForRoot = (element: Element, root: Element) => canvasEdgeHits.get(element) === root;
export const registerWorkflowNodeWrapper = (element: Element) => { canvasNodeWrappers.add(element); };
export const unregisterWorkflowNodeWrapper = (element: Element) => { canvasNodeWrappers.delete(element); };
export function workflowInteractiveRole(element: Element): string | undefined {
  // Node wrapper roles describe the canvas's own graph object, not host content.
  if (canvasNodeWrappers.has(element)) return undefined;
  const value = element.getAttribute('role'); if (!value) return;
  for (const raw of value.split(/[\t\n\f\r ]+/)) {
    const token = raw.replace(/[A-Z]/g, letter => letter.toLowerCase());
    if (concreteRoles.has(token)) {
      // A separator is a widget only when it is focusable. An explicit negative
      // tabindex is still programmatically focusable; a missing or invalid one
      // on a plain element leaves a decorative separator to the canvas.
      const tabindex = token === 'separator' ? element.getAttribute('tabindex') : null;
      return interactiveRoles.has(token) || (tabindex !== null && /^[\t\n\f\r ]*[+-]?[0-9]/.test(tabindex)) ? token : undefined;
    }
  }
  return undefined;
}
export const hasWorkflowInteractiveRole = (element: Element) => workflowInteractiveRole(element) !== undefined;
/** A label is interactive only when it activates an associated form control. */
export const isWorkflowControlLabel = (element: Element) => element.nodeType === 1 && element.namespaceURI === 'http://www.w3.org/1999/xhtml' && element.localName === 'label' && (element as HTMLLabelElement).control !== null;
export const matchesWorkflowControl = (element: Element, nativeSelector: string) => element.matches(nativeSelector) || hasWorkflowInteractiveRole(element);
export function closestWorkflowControl(element: Element | null, nativeSelector: string, ignoreRoleOn?: Element): Element | null {
  for (let current = element; current; current = current.parentElement) if (current.matches(nativeSelector) || (current !== ignoreRoleOn && hasWorkflowInteractiveRole(current))) return current;
  return null;
}
