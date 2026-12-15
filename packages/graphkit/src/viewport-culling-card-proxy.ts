/** Build an accessibility-only copy of the built-in card without loading its images twice. */
export function createWorkflowCulledCardProxy(element: HTMLElement, onFocus: (target: HTMLElement) => void): HTMLElement | null {
  const card = element.querySelector<HTMLElement>('[data-builtin-node-card] [data-workflow-node-card]')
  if (!card) return null
  const doc = element.ownerDocument
  const copy = (source: Node): Node | null => {
    if (source.nodeType === 3) return doc.createTextNode(source.textContent ?? '')
    // A decorative icon (the default look's card icon) has nothing to announce: the copy leaves it out.
    if (source instanceof doc.defaultView!.SVGElement && source.getAttribute('aria-hidden') === 'true') return doc.createTextNode('')
    if (!(source instanceof doc.defaultView!.HTMLElement) || !['DIV', 'SPAN', 'IMG'].includes(source.tagName) || source.shadowRoot) return null
    const target = doc.createElement(source.tagName === 'IMG' ? 'span' : source.tagName.toLowerCase())
    const presentation = doc.defaultView!.getComputedStyle(source)
    if (presentation.display === 'none') target.hidden = true
    if (presentation.visibility) target.style.visibility = presentation.visibility
    for (const attribute of [...source.attributes]) if (attribute.name === 'role' || attribute.name === 'hidden' || attribute.name === 'id' || attribute.name === 'title' || attribute.name === 'lang' || attribute.name === 'dir' || attribute.name.startsWith('aria-')) target.setAttribute(attribute.name, attribute.value)
    if (source.tagName === 'IMG') {
      const alt = source.getAttribute('alt') ?? ''
      if (alt && !target.hasAttribute('aria-label')) { target.setAttribute('role', 'img'); target.setAttribute('aria-label', alt) }
      else if (!alt && !target.hasAttribute('aria-label')) target.setAttribute('aria-hidden', 'true')
    }
    if (source.tabIndex >= 0) { target.tabIndex = source.tabIndex; target.addEventListener('focus', () => onFocus(source)) }
    for (const child of [...source.childNodes]) { const clone = copy(child); if (!clone) return null; target.append(clone) }
    return target
  }
  const result = copy(card)
  return result instanceof doc.defaultView!.HTMLElement ? result : null
}
