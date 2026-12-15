/** Follow the rendered ancestry where it is exposed by the DOM. */
function ancestors(element: Element): { elements: Element[]; parents: Node[]; slots: HTMLSlotElement[]; discovery: ShadowRoot[] } {
  const elements: Element[] = []; const parents: Node[] = []; const slots: HTMLSlotElement[] = []; const discovery = new Set<ShadowRoot>(); const seen = new Set<Node>();
  let current: Element | null = element;
  while (current && !seen.has(current)) {
    seen.add(current); elements.push(current);
    if (current.parentNode) parents.push(current.parentNode);
    if (current.parentElement?.shadowRoot) discovery.add(current.parentElement.shadowRoot);
    const slot: HTMLSlotElement | null = (current as HTMLElement).assignedSlot;
    if (slot) { slots.push(slot); current = slot; continue; }
    if (current.parentElement) { current = current.parentElement; continue; }
    const tree = current.getRootNode();
    if (tree.nodeType === 11 && 'host' in tree) { current = (tree as ShadowRoot).host; }
    else current = null;
  }
  return { elements, parents, slots, discovery: [...discovery] };
}

export function hasReducedMotionClass(element: Element): boolean {
  return ancestors(element).elements.some(item => item.classList.contains('bh-motion-reduced'));
}

export function prefersReducedMotion(element: Element): boolean {
  return hasReducedMotionClass(element) || !!element.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

type Entry = { element: HTMLElement; elements: Element[]; parents: Node[]; slots: HTMLSlotElement[]; discovery: ShadowRoot[]; slotListener: EventListener; dead: boolean; reduced?: boolean; onChange?: (reduced: boolean) => void };
type Manager = { entries: Set<Entry>; observer: MutationObserver | undefined; media?: MediaQueryList; mediaListener?: EventListener; scheduled: boolean; refresh(): void; schedule(): void };
const managers = new WeakMap<Document, Manager>();

/** One observer per document; no per-edge listeners or observers. */
export function observeReducedMotionClass(element: HTMLElement, onChange?: (reduced: boolean) => void): { refresh(): void; destroy(): void } {
  const doc = element.ownerDocument; let manager = managers.get(doc);
  if (!manager) {
    const entries = new Set<Entry>();
    const value: Manager = {
      entries, observer: undefined, scheduled: false,
      schedule() { if (value.scheduled) return; value.scheduled = true; queueMicrotask(() => { value.scheduled = false; if (entries.size) value.refresh(); }); },
      refresh() {
        value.observer?.disconnect();
        const failures: unknown[] = [];
        for (const entry of [...entries]) {
          if (entry.dead || !entries.has(entry)) continue;
          for (const slot of entry.slots) slot.removeEventListener('slotchange', entry.slotListener);
          for (const root of entry.discovery) root.removeEventListener('slotchange', entry.slotListener);
          const path = ancestors(entry.element); entry.elements = path.elements; entry.parents = path.parents; entry.slots = path.slots; entry.discovery = path.discovery;
          const fromClass = path.elements.some(item => item.classList.contains('bh-motion-reduced'));
          entry.element.toggleAttribute('data-workflow-reduced-motion', fromClass);
          const reduced = fromClass || !!value.media?.matches; const previous = entry.reduced; entry.reduced = reduced;
          if (previous !== undefined && previous !== reduced) try { entry.onChange?.(reduced); } catch (error) { failures.push(error); }
          if (entry.dead || !entries.has(entry)) continue;
          const latest = ancestors(entry.element);
          const same = (left: readonly Node[], right: readonly Node[]) => left.length === right.length && left.every((item, index) => item === right[index]);
          if (!same(path.elements, latest.elements) || !same(path.parents, latest.parents) || !same(path.slots, latest.slots) || !same(path.discovery, latest.discovery) || (latest.elements.some(item => item.classList.contains('bh-motion-reduced')) || !!value.media?.matches) !== entry.reduced) value.schedule();
          for (const slot of entry.slots) slot.addEventListener('slotchange', entry.slotListener);
          for (const root of entry.discovery) root.addEventListener('slotchange', entry.slotListener);
        }
        if (!value.observer || !entries.size) { if (failures.length) throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Motion preference listeners failed.'); return; }
        const allElements = new Set<Element>(); const allParents = new Set<Node>(); const discovery = new Set<ShadowRoot>();
        for (const entry of entries) { for (const item of entry.elements) allElements.add(item); for (const parent of entry.parents) allParents.add(parent); for (const root of entry.discovery) discovery.add(root); }
        // Ancestor relocation changes a direct parent's child list. Observe whole
        // document only while detached, when the future parent is not yet known.
        const detached = [...entries].some(entry => !entry.element.isConnected);
        if (detached) value.observer.observe(doc, { childList: true, subtree: true });
        for (const parent of allParents) {
          if (parent === doc && detached) continue;
          value.observer.observe(parent, allElements.has(parent as Element) ? { childList: true, attributes: true, attributeFilter: ['class'], subtree: discovery.has(parent as ShadowRoot) } : { childList: true, subtree: discovery.has(parent as ShadowRoot) });
        }
        for (const root of discovery) if (!allParents.has(root)) value.observer.observe(root, { childList: true, subtree: true });
        for (const item of allElements) if (!allParents.has(item)) value.observer.observe(item, { attributes: true, attributeFilter: ['class'] });
        if (failures.length) throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Motion preference listeners failed.');
      },
    };
    const Observer = doc.defaultView?.MutationObserver;
    if (Observer) value.observer = new Observer(records => {
      for (const record of records) for (const entry of entries) {
        if (record.type === 'attributes') { if (entry.elements.includes(record.target as Element)) { value.schedule(); return; } continue; }
        if (entry.element === record.target || entry.element.contains(record.target)) continue;
        if (entry.discovery.some(root => root === record.target || root.contains(record.target))) {
          const slotsChanged = [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && ((node as Element).localName === 'slot' || !!(node as Element).querySelector('slot')));
          if (slotsChanged) { value.schedule(); return; }
        }
        for (const changed of [...record.addedNodes, ...record.removedNodes]) if (entry.elements.some(item => changed === item || changed.contains(item))) { value.schedule(); return; }
      }
    });
    value.media = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    value.mediaListener = () => value.schedule();
    value.media?.addEventListener?.('change', value.mediaListener);
    manager = value; managers.set(doc, value);
  }
  const shared = manager; const entry: Entry = { element, elements: [], parents: [], slots: [], discovery: [], dead: false, onChange, slotListener: () => shared.schedule() };
  const destroy = () => {
    if (entry.dead) return; entry.dead = true; shared.entries.delete(entry);
    for (const slot of entry.slots) slot.removeEventListener('slotchange', entry.slotListener);
    for (const root of entry.discovery) root.removeEventListener('slotchange', entry.slotListener);
    entry.element.removeAttribute('data-workflow-reduced-motion');
    if (!shared.entries.size) { shared.observer?.disconnect(); if (shared.mediaListener) shared.media?.removeEventListener?.('change', shared.mediaListener); managers.delete(doc); } else shared.refresh();
  };
  shared.entries.add(entry);
  try { shared.refresh(); } catch (error) {
    try { destroy(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Motion observer initialization and cleanup failed.'); }
    throw error;
  }
  return { refresh() { if (!entry.dead) shared.refresh(); }, destroy };
}
