/** The document reports the shadow host as focused; inspect the element's own tree. */
export function workflowCullingContainsFocus(element: Element): boolean {
  const tree = element.getRootNode();
  const active = 'activeElement' in tree ? (tree as Document | ShadowRoot).activeElement : element.ownerDocument.activeElement;
  return !!active && element.contains(active);
}
