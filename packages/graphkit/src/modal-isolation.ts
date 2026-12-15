export interface ModalEntry { returnFocus: HTMLElement | null; backdrop: HTMLElement; scope: HTMLElement; observer?: MutationObserver }
export const modalStacks = new WeakMap<Document, ModalEntry[]>();
interface SavedAttributes { inert: string | null; hidden: string | null }
interface SavedOverflow { element: HTMLElement; value: string; priority: string }
interface ModalIsolation { elements: Map<Element, SavedAttributes>; overflow: SavedOverflow[] }
const isolations = new WeakMap<Document, ModalIsolation>();

/** Reconcile nested dialogs without hiding the currently active modal's ancestor chain. */
export function syncModalIsolation(doc: Document, entries: readonly ModalEntry[]): void {
  let state = isolations.get(doc);
  if (!state && entries.length) {
    const elements = [doc.documentElement, doc.body].filter((element): element is HTMLElement => !!element);
    state = { elements: new Map(), overflow: elements.map(element => ({ element, value: element.style.getPropertyValue('overflow'), priority: element.style.getPropertyPriority('overflow') })) };
    for (const { element } of state.overflow) element.style.setProperty('overflow', 'hidden');
    isolations.set(doc, state);
  }
  if (!state) return;
  const desired = new Set<Element>(); const top = entries.at(-1);
  const composedContains = (ancestor: Element, descendant: Element): boolean => {
    let current: Node | null = descendant;
    while (current) { if (current === ancestor) return true; const parent: Node | null = current.parentNode; current = parent ?? (current.nodeType === 11 && 'host' in current ? (current as ShadowRoot).host : null); }
    return false;
  };
  if (top) for (const entry of entries) {
    if (!composedContains(entry.scope, entry.backdrop)) continue;
    let current: Element = entry.backdrop;
    while (current !== entry.scope) {
      const parent: Node | null = current.parentNode; if (!parent) break;
      if ('children' in parent) for (const sibling of Array.from((parent as Element | ShadowRoot).children)) if (sibling !== current && !composedContains(sibling, top.backdrop)) desired.add(sibling);
      if (parent.nodeType === 1) current = parent as Element;
      else if (parent.nodeType === 11 && 'host' in parent) current = (parent as ShadowRoot).host;
      else break;
    }
    if (entry !== top && composedContains(entry.backdrop, top.backdrop)) {
      let nested: Element = top.backdrop;
      while (nested !== entry.backdrop) {
        const parent: Node | null = nested.parentNode; if (!parent) break;
        if ('children' in parent) for (const sibling of Array.from((parent as Element | ShadowRoot).children)) if (sibling !== nested && !composedContains(sibling, top.backdrop)) desired.add(sibling);
        if (parent.nodeType === 1) nested = parent as Element;
        else if (parent.nodeType === 11 && 'host' in parent) nested = (parent as ShadowRoot).host;
        else break;
      }
    } else if (entry !== top) desired.add(entry.backdrop);
  }
  for (const [element, saved] of state.elements) if (!desired.has(element)) {
    if (element.getAttribute('inert') === '') { if (saved.inert === null) element.removeAttribute('inert'); else element.setAttribute('inert', saved.inert); }
    if (element.getAttribute('aria-hidden') === 'true') { if (saved.hidden === null) element.removeAttribute('aria-hidden'); else element.setAttribute('aria-hidden', saved.hidden); }
    state.elements.delete(element);
  }
  for (const element of desired) if (!state.elements.has(element)) {
    state.elements.set(element, { inert: element.getAttribute('inert'), hidden: element.getAttribute('aria-hidden') });
    element.setAttribute('inert', ''); element.setAttribute('aria-hidden', 'true');
  }
  if (!entries.length) {
    for (const { element, value, priority } of state.overflow) if (element.style.getPropertyValue('overflow') === 'hidden' && !element.style.getPropertyPriority('overflow')) { if (value) element.style.setProperty('overflow', value, priority); else element.style.removeProperty('overflow'); }
    isolations.delete(doc);
  }
}

