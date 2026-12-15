/** Move the existing content while preserving focus when the browser supports state-preserving moves. */
export function moveDemoNodeContent(content: HTMLElement, target: Element): void {
  if (content.parentElement === target) return;
  const document = content.ownerDocument;
  const active = document.activeElement;
  let focused = active;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
  const owned = !!active && content.contains(active);
  const movable = target as Element & { moveBefore?: (node: Node, child: Node | null) => void };
  let redirected = false;
  const onFocus = (event: FocusEvent) => { const next = event.target; if (next instanceof document.defaultView!.Element && next !== document.body && next !== document.documentElement && !content.contains(next)) redirected = true; };
  document.addEventListener('focusin', onFocus, true);
  try {
    if (content.isConnected && target.isConnected && content.ownerDocument === target.ownerDocument && typeof movable.moveBefore === 'function') movable.moveBefore(content, null);
    else target.append(content);
  } finally { document.removeEventListener('focusin', onFocus, true); }
  // A focusout handler may intentionally move focus elsewhere during fallback.
  const current = document.activeElement;
  if (owned && !redirected && focused instanceof document.defaultView!.HTMLElement && focused.isConnected && (!current || current === document.body || current === document.documentElement)) focused.focus({ preventScroll: true });
}
