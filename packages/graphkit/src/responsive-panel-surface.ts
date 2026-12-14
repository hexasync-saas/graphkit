import { modalStacks, syncModalIsolation, type ModalEntry } from './modal-isolation.js';

/** Responsive panel shell. A native modal is used when the runtime supports the top layer. */
export function createWorkflowResponsivePanelSurface(root: HTMLElement, options: {
  onDismiss(): void;
  onInset?(width: number): void;
  onUnsupported?(): void;
  /** Host-owned same-document portal for the non-top-layer fallback. The host supplies theme, stacking and clipping context. */
  fallbackHost?: HTMLElement;
}) {
  const doc = root.ownerDocument; const view = doc.defaultView; if (!view) throw new Error('A browser window is required.');
  const wrapper = doc.createElement('div'); wrapper.dataset.workflowPanelSplit = '';
  Object.assign(wrapper.style, { position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', width: '100%', height: '100%', minWidth: '0', minHeight: '0' });
  root.style.minWidth = '0'; root.style.minHeight = '0'; root.style.gridColumn = '1 / -1'; wrapper.append(root);
  const dialog = doc.createElement('dialog'); dialog.hidden = true; dialog.dataset.workflowPanelSurface = ''; dialog.setAttribute('aria-label', 'Details');
  Object.assign(dialog.style, { boxSizing: 'border-box', padding: '0', border: '0', minWidth: '0', overflow: 'hidden' }); wrapper.append(dialog);
  let returnFocus: Element | null = null;
  const activeElement = () => { const tree = dialog.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const entry: ModalEntry = { returnFocus: null, backdrop: dialog, scope: doc.body };
  let observers: MutationObserver[] = []; let shadowRoots: ShadowRoot[] = []; let isolating = false; let redirecting = false;
  const stack = () => { let entries = modalStacks.get(doc); if (!entries) { entries = []; modalStacks.set(doc, entries); } return entries; };
  const isTop = () => modalStacks.get(doc)?.at(-1) === entry;
  const focusables = () => [...dialog.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]')].filter(element => { if (element.tabIndex < 0 || element.matches(':disabled') || element.closest('[hidden],[inert],[aria-hidden="true"]')) return false; for (let current: HTMLElement | null = element; current && current !== dialog; current = current.parentElement) { const style = view.getComputedStyle(current); if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false; } return true; });
  const focusInside = (last = false) => { const elements = focusables(); (last ? elements.at(-1) : elements[0])?.focus({ preventScroll: true }); if (!elements.length) dialog.focus({ preventScroll: true }); };
  const focusGuard = (event: Event) => { const path = event.composedPath(); if (!isolating || !isTop() || redirecting || path.includes(dialog)) return; if (shadowRoots.some(root => path.includes(root.host) && !path.includes(root))) return; redirecting = true; try { focusInside(); } finally { redirecting = false; } };
  const keys = (event: KeyboardEvent) => {
    if (!isolating || !isTop() || event.defaultPrevented || event.isComposing) return;
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    const items = focusables();
    const index = items.indexOf(activeElement() as HTMLElement); if (!items.length || index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === items.length - 1)) { event.preventDefault(); focusInside(event.shiftKey); }
  };
  const editorOwnsEvent = (event: KeyboardEvent) => {
    for (const target of event.composedPath()) {
      if (target === dialog) break;
      if (target instanceof view.Element && target.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[data-workflow-no-keys],.nokey')) return true;
    }
    return false;
  };
  const escape = (event: KeyboardEvent) => {
    if (!isolating || !isTop() || event.defaultPrevented || event.isComposing || event.key !== 'Escape' || editorOwnsEvent(event)) return;
    event.preventDefault(); event.stopPropagation(); options.onDismiss();
  };
  let nativeEscapeOwnedByEditor = false;
  const observeEscape = (event: KeyboardEvent) => { nativeEscapeOwnedByEditor = event.key === 'Escape' && (event.isComposing || editorOwnsEvent(event)); };
  const releaseEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') nativeEscapeOwnedByEditor = false; };
  const clearEscape = () => { nativeEscapeOwnedByEditor = false; };
  dialog.addEventListener('keydown', observeEscape, true); doc.addEventListener('keyup', releaseEscape, true); view.addEventListener('blur', clearEscape);
  const stopIsolation = () => { if (!isolating) return; isolating = false; observers.forEach(observer => observer.disconnect()); observers = []; doc.removeEventListener('focusin', focusGuard, true); doc.removeEventListener('keydown', keys, true); doc.removeEventListener('keydown', escape); shadowRoots.forEach(shadow => shadow.removeEventListener('focusin', focusGuard, true)); shadowRoots = []; const entries = stack(); const index = entries.indexOf(entry); if (index >= 0) { for (const later of entries.slice(index + 1)) if (later.returnFocus && dialog.contains(later.returnFocus)) later.returnFocus = entry.returnFocus; entries.splice(index, 1); } syncModalIsolation(doc, entries); if (!entries.length) modalStacks.delete(doc); dialog.removeAttribute('aria-modal'); };
  const rebindIsolationRoots = () => {
    observers.forEach(observer => observer.disconnect()); observers = [];
    shadowRoots.forEach(shadow => shadow.removeEventListener('focusin', focusGuard, true)); shadowRoots = [];
    let tree: Node = dialog.getRootNode();
    while (tree.nodeType === 11 && 'host' in tree) { const shadow = tree as ShadowRoot; shadowRoots.push(shadow); shadow.addEventListener('focusin', focusGuard, true); tree = shadow.host.getRootNode(); }
    for (const target of [doc.documentElement, ...shadowRoots]) { const observer = new view.MutationObserver(reconcileIsolation); observer.observe(target, { childList: true, subtree: true }); observers.push(observer); }
  };
  const startIsolation = () => {
    entry.returnFocus = returnFocus instanceof view.HTMLElement ? returnFocus : null; isolating = true; dialog.setAttribute('aria-modal', 'true'); dialog.tabIndex = -1;
    const entries = stack(); entries.push(entry); syncModalIsolation(doc, entries); rebindIsolationRoots();
    doc.addEventListener('focusin', focusGuard, true); doc.addEventListener('keydown', keys, true); doc.addEventListener('keydown', escape);
    if (!dialog.contains(activeElement())) focusInside();
  };
  let open = false; let modal = false; let popover = false; let renderedMode: 'mobile' | 'desktop' | undefined; let disposed = false; let unsupportedReported = false; let lastInset = -1;
  const breakpoint = (name: string) => { const value = Number.parseFloat(view.getComputedStyle(root).getPropertyValue(name)); return Number.isFinite(value) ? value : Infinity; };
  const mobile = () => view.innerWidth < breakpoint('--bh-breakpoint-lg');
  const emitInset = () => {
    if (disposed) return; const size = !open || mobile() ? 0 : Math.max(0, Math.round(wrapper.getBoundingClientRect().width - root.getBoundingClientRect().width));
    if (size !== lastInset) { lastInset = size; options.onInset?.(size); }
  };
  const moveDialog = (target: HTMLElement) => {
    if (dialog.parentElement === target) return;
    const focused = activeElement(); const owned = focused instanceof view.HTMLElement && dialog.contains(focused);
    let redirected = false;
    const focusChanged = (event: FocusEvent) => { const next = event.target; if (next instanceof view.Element && next !== doc.body && next !== doc.documentElement && !dialog.contains(next)) redirected = true; };
    doc.addEventListener('focusin', focusChanged, true);
    try {
      const movable = target as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
      if (dialog.isConnected && target.isConnected && typeof movable.moveBefore === 'function') movable.moveBefore(dialog, null); else target.append(dialog);
    } finally { doc.removeEventListener('focusin', focusChanged, true); }
    const current = activeElement();
    if (owned && !redirected && focused.isConnected && (!current || current === doc.body || current === doc.documentElement)) focused.focus({ preventScroll: true });
  };
  function reconcileIsolation() {
    if (!isolating || disposed) return;
    if (!wrapper.isConnected) {
      closeDialog(); dialog.hidden = true; open = false; renderedMode = undefined; returnFocus = null;
      return;
    }
    if (!dialog.isConnected && options.fallbackHost) {
      moveDialog(wrapper);
      rebindIsolationRoots();
      syncModalIsolation(doc, modalStacks.get(doc) ?? []);
      if (isTop() && !dialog.contains(activeElement())) focusInside();
      return;
    }
    let tree: Node = dialog.getRootNode(); let index = 0; let rootsChanged = false;
    while (tree.nodeType === 11 && 'host' in tree) {
      const shadow = tree as ShadowRoot; if (shadowRoots[index++] !== shadow) rootsChanged = true;
      tree = shadow.host.getRootNode();
    }
    if (index !== shadowRoots.length) rootsChanged = true;
    if (rootsChanged) rebindIsolationRoots();
    syncModalIsolation(doc, modalStacks.get(doc) ?? []);
  }
  const closeDialog = () => { clearEscape(); stopIsolation(); if (popover) { popover = false; dialog.hidePopover(); dialog.removeAttribute('popover'); } if (!dialog.open) return; if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); modal = false; };
  const render = () => {
    if (disposed) return; const narrow = mobile(); const large = view.innerWidth >= breakpoint('--bh-breakpoint-xl');
    if (!open) { const focused = activeElement(); const restore = (!isolating || isTop()) && !!focused && (focused === dialog || dialog.contains(focused)); const target = returnFocus; closeDialog(); dialog.hidden = true; moveDialog(wrapper); if (restore && target instanceof view.HTMLElement && target.isConnected) target.focus({ preventScroll: true }); returnFocus = null; renderedMode = undefined; root.style.gridColumn = '1 / -1'; dialog.style.display = 'none'; emitInset(); return; }
    dialog.hidden = false;
    if (narrow) {
      root.style.gridColumn = '1 / -1'; Object.assign(dialog.style, { display: 'block', position: 'fixed', inset: '0', width: '100vw', height: '100vh', maxWidth: 'none', maxHeight: 'none', margin: '0', gridColumn: '' });
      if (renderedMode !== 'mobile') {
        const focused = activeElement(); if (!focused || !dialog.contains(focused)) returnFocus = focused;
        closeDialog();
        let shown = false;
        if (typeof dialog.showModal === 'function') { try { dialog.showModal(); modal = true; shown = true; } catch { /* Fall back to the reachable nonmodal surface and report the limitation. */ } }
        if (!shown) {
          dialog.setAttribute('open', '');
          if (typeof dialog.showPopover === 'function' && typeof dialog.hidePopover === 'function') {
            dialog.setAttribute('popover', 'manual');
            try { dialog.showPopover(); popover = true; startIsolation(); } catch { if (popover) { try { dialog.hidePopover(); } finally { popover = false; stopIsolation(); } } dialog.removeAttribute('popover'); }
          }
          // Without a top layer the surface can still isolate background focus,
          // though an ancestor may clip or cover it; continue reporting that limit.
          if (!popover) {
            try {
              const target = options.fallbackHost;
              if (target) {
                if (target.ownerDocument !== doc || !target.isConnected || wrapper.contains(target) || dialog.contains(target)) throw new TypeError('Panel fallback host must be a connected external element in the same document.');
                moveDialog(target);
              }
              startIsolation();
              if (!unsupportedReported) { unsupportedReported = true; options.onUnsupported?.(); }
            } catch (error) {
              const failures: unknown[] = [error];
              try { stopIsolation(); } catch (cleanup) { failures.push(cleanup); }
              try { dialog.hidden = true; dialog.removeAttribute('open'); moveDialog(wrapper); } catch (cleanup) { failures.push(cleanup); }
              open = false; renderedMode = undefined; returnFocus = null;
              if (failures.length === 1) throw error;
              throw new AggregateError(failures, 'Panel fallback and cleanup failed.');
            }
          }
        }
        if (focused instanceof view.HTMLElement && focused.isConnected && dialog.contains(focused) && (!activeElement() || activeElement() === returnFocus || activeElement() === doc.body)) focused.focus({ preventScroll: true });
      }
    } else {
      const focused = activeElement();
      if (modal || popover || isolating) closeDialog();
      moveDialog(wrapper);
      root.style.gridColumn = large ? 'span calc(12 - var(--bh-layout-panel-columns-large))' : 'span calc(12 - var(--bh-layout-panel-columns-default))';
      Object.assign(dialog.style, { display: 'block', position: 'relative', inset: 'auto', width: '100%', height: '100%', maxWidth: 'none', maxHeight: '100%', margin: '0', gridColumn: large ? 'span var(--bh-layout-panel-columns-large)' : 'span var(--bh-layout-panel-columns-default)' });
      if (!dialog.open) dialog.setAttribute('open', '');
      if (focused instanceof view.HTMLElement && focused.isConnected && dialog.contains(focused) && (!activeElement() || activeElement() === returnFocus || activeElement() === doc.body)) focused.focus({ preventScroll: true });
    }
    renderedMode = narrow ? 'mobile' : 'desktop'; emitInset();
  };
  const cancel = (event: Event) => { const preserve = nativeEscapeOwnedByEditor; nativeEscapeOwnedByEditor = false; event.preventDefault(); if (!disposed && open && (!preserve || !event.cancelable)) options.onDismiss(); };
  dialog.addEventListener('cancel', cancel); const resize = () => render(); view.addEventListener('resize', resize);
  const Observer = view.ResizeObserver; const observer = Observer ? new Observer(emitInset) : undefined; observer?.observe(wrapper); observer?.observe(root);
  render();
  return {
    wrapper, panelHost: dialog,
    setOpen(next: boolean) { if (disposed) throw new Error('Panel surface is disposed.'); if (open !== next) { open = next; render(); } },
    setLabel(label: string) { if (disposed) throw new Error('Panel surface is disposed.'); dialog.setAttribute('aria-label', label); },
    refresh: render,
    destroy() { if (disposed) return; disposed = true; observer?.disconnect(); view.removeEventListener('resize', resize); dialog.removeEventListener('cancel', cancel); dialog.removeEventListener('keydown', observeEscape, true); doc.removeEventListener('keyup', releaseEscape, true); view.removeEventListener('blur', clearEscape); try { closeDialog(); } finally { dialog.remove(); wrapper.remove(); } },
  };
}
