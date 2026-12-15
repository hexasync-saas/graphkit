/** What the hover card of an edge says. The host supplies every word. */
export interface WorkflowEdgeHoverContent {
  /** First line, in bold. */
  readonly title: string;
  /** Optional qualifier shown after the title in parentheses. */
  readonly category?: string;
  /** Second line, for example the two nodes the edge joins. */
  readonly detail: string;
}

export interface WorkflowEdgeHoverCardOptions {
  /** Class of the card element. Defaults to `graphkit-edge-hover-card`, which `theme.css` styles. */
  readonly className?: string;
}

/**
 * Show a card for the edge under the pointer, 14 px below and right of the pointer and kept inside the viewport. The
 * card is decorative (`aria-hidden`): an edge keeps its own accessible name. It hides when the pointer leaves the
 * viewport, goes down, or moves over anything that is not an edge with content. Returns a function that removes the
 * card and its listeners.
 */
export function attachWorkflowEdgeHoverCard(viewport: HTMLElement, contentOf: (edgeId: string) => WorkflowEdgeHoverContent | undefined, options: WorkflowEdgeHoverCardOptions = {}): () => void {
  const doc = viewport.ownerDocument; const card = doc.createElement('div'); card.className = options.className ?? 'graphkit-edge-hover-card'; card.hidden = true; card.setAttribute('aria-hidden', 'true');
  const title = doc.createElement('strong'); const detail = doc.createElement('span'); card.append(title, detail); viewport.append(card);
  let current = '';
  const hide = () => { current = ''; card.hidden = true; };
  const move = (event: PointerEvent) => {
    const target = (event.target as Element | null)?.closest?.('[data-edge-hit], [data-edge-id]');
    const id = target?.getAttribute('data-edge-hit') ?? target?.getAttribute('data-edge-id') ?? '';
    const content = id ? contentOf(id) : undefined;
    if (!content) { if (current) hide(); return; }
    if (id !== current) { current = id; title.textContent = [content.title, content.category && `(${content.category})`].filter(Boolean).join(' '); detail.textContent = content.detail; card.hidden = false; }
    const box = viewport.getBoundingClientRect(); const x = event.clientX - box.left + 14; const y = event.clientY - box.top + 14;
    card.style.left = `${Math.min(x, Math.max(0, box.width - card.offsetWidth - 8))}px`; card.style.top = `${Math.min(y, Math.max(0, box.height - card.offsetHeight - 8))}px`;
  };
  viewport.addEventListener('pointermove', move); viewport.addEventListener('pointerleave', hide); viewport.addEventListener('pointerdown', hide);
  return () => { viewport.removeEventListener('pointermove', move); viewport.removeEventListener('pointerleave', hide); viewport.removeEventListener('pointerdown', hide); card.remove(); };
}
