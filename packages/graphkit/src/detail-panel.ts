import { createWorkflowChromeIcon, installWorkflowChromeFocusRing } from './chrome-icons.js';
import { workflowSourceToneColor } from './source-tone.js';
import { resolveWorkflowNodeCardTone } from './node-card.js';

export interface WorkflowDetailHeaderLook { title?: string; kindLabel?: string; icon?: string; tone?: string }

/** Actions supplied to a mounted form. Close requests follow the panel's controlled policy. */
export interface WorkflowDetailFormContext { close(): void }

/** The host owns node values and the contents rendered inside the panel. */
export interface WorkflowDetailRenderer<N> {
  update(node: N): void;
  destroy(): void;
}
export interface WorkflowDetailPanelOptions<N> {
  mount(container: HTMLElement, node: N, context: WorkflowDetailFormContext): WorkflowDetailRenderer<N>;
  controlled?: boolean;
  initialNode?: N | null;
  onNodeChange?: (node: N | null) => void;
  texts?: { title?: string; close?: string };
  focusOnOpen?: boolean;
  /** Remount the form when this identity changes; null or omitted reuses the renderer. */
  nodeKey?: ((node: Readonly<N>) => unknown) | null;
  /** Optional node-specific heading; absent preserves the configured panel title. */
  headerLook?: (node: Readonly<N>) => WorkflowDetailHeaderLook;
  /** Decorative icon mounted per heading update; return null to keep the glyph. */
  headerIcon?: (container: HTMLElement, node: Readonly<N>) => { dispose(): void } | null;
  headerTones?: Readonly<Record<string, { background: string; color: string }>>;
  /** Used when the element that opened the panel no longer exists. */
  focusFallback?: () => HTMLElement | null;
}
export interface WorkflowDetailPanel<N> {
  getNode(): N | null;
  /** Focus the first visible form control, or the panel when no control is visible. */
  focusContent(): boolean;
  /** Request a user-facing selection; controlled hosts must call sync to accept it. */
  select(node: N | null): void;
  /** Apply the host's authoritative selection without proposing another change. */
  sync(node: N | null): void;
  setTexts(texts: { title?: string; close?: string }): void;
  destroy(): void;
}

let detailHeadingSequence = 0;

export function createWorkflowDetailPanel<N>(host: HTMLElement, options: WorkflowDetailPanelOptions<N>, hooks: { onVisibilityChange?(open: boolean): void } = {}): WorkflowDetailPanel<N> {
  if ((options.headerLook !== undefined && typeof options.headerLook !== 'function') || (options.headerIcon !== undefined && typeof options.headerIcon !== 'function') || (options.nodeKey != null && typeof options.nodeKey !== 'function')) throw new TypeError('Invalid detail header options.');
  const doc = host.ownerDocument;
  const panel = doc.createElement('section'); panel.dataset.workflowDetailPanel = ''; panel.hidden = true; panel.tabIndex = -1;
  panel.addEventListener('wheel', event => event.stopPropagation());
  Object.assign(panel.style, { boxSizing:'border-box', minWidth:'0', maxWidth:'100%', overflowWrap:'anywhere', background: 'var(--graphkit-panel-bg, var(--bh-diagram-panel-bg))', color: 'var(--graphkit-panel-fg, var(--bh-diagram-node-title))', border: 'var(--bh-border-width-default) solid var(--graphkit-panel-border, var(--bh-diagram-panel-border))' });
  const managedSurface = host.hasAttribute('data-workflow-panel-surface');
  if (managedSurface) Object.assign(panel.style, {height:'100%', flexDirection:'column'});
  const setHidden = (hidden: boolean) => { panel.hidden = hidden; if (managedSurface) panel.style.display = hidden ? 'none' : 'flex'; };
  if (managedSurface) setHidden(true);
  const title = doc.createElement('strong'); title.id = `workflow-detail-heading-${++detailHeadingSequence}`; Object.assign(title.style, { minWidth:'0', overflowWrap:'anywhere', font:'var(--bh-font-heading-xsmall)' });
  const close = doc.createElement('button'); close.type = 'button'; close.append(createWorkflowChromeIcon(doc, 'close')); installWorkflowChromeFocusRing(close);
  Object.assign(close.style, { display:'inline-grid', flexShrink:'0', placeItems:'center', width:'var(--bh-size-target-touch)', height:'var(--bh-size-target-touch)', padding:'0', border:'0', borderRadius:'var(--graphkit-panel-radius, var(--bh-radius-050))', color:'var(--graphkit-panel-muted, var(--bh-color-icon))', background:'transparent', cursor:'pointer' });
  close.addEventListener('mouseenter', () => { close.style.background = 'var(--graphkit-panel-hover, var(--bh-color-surface-overlay-hover))'; close.style.color = 'var(--graphkit-panel-fg, var(--bh-color-icon))'; });
  close.addEventListener('mouseleave', () => { close.style.background = 'transparent'; close.style.color = 'var(--graphkit-panel-muted, var(--bh-color-icon))'; });
  close.addEventListener('focus', () => { if (close.matches(':focus-visible')) { close.style.outline = 'var(--graphkit-focus-outline, var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus))'; close.style.outlineOffset = 'var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))'; } });
  close.addEventListener('blur', () => { close.style.outline = ''; close.style.outlineOffset = ''; });
  const header = doc.createElement('div'); Object.assign(header.style, {display:'flex', alignItems:'center', gap:'var(--bh-space-100)', padding:'var(--graphkit-panel-head-padding, var(--bh-space-150) var(--bh-space-150) var(--bh-space-150) var(--bh-space-200))', borderBottom:'var(--bh-border-width-default) solid var(--graphkit-panel-border, var(--bh-color-border))'});
  const headingBlock = doc.createElement('div'); Object.assign(headingBlock.style, {display:'grid', flex:'1 1 auto', minWidth:'0'});
  const iconHost = doc.createElement('span'); iconHost.dataset.workflowDetailIcon = ''; iconHost.setAttribute('aria-hidden', 'true'); iconHost.hidden = true;
  const kind = doc.createElement('span'); Object.assign(kind.style, { minWidth:'0', overflowWrap:'anywhere', font:'var(--bh-font-body-small)', color:'var(--graphkit-panel-muted, var(--bh-color-text-subtle))' }); kind.dataset.workflowDetailKind = ''; kind.hidden = true;
  const content = doc.createElement('div'); Object.assign(content.style, { boxSizing:'border-box', minWidth:'0', maxWidth:'100%', padding:'var(--bh-space-200)' }); content.dataset.workflowDetailContent = '';
  if (managedSurface) {
    Object.assign(header.style, {flex:'none', boxSizing:'border-box', minHeight:'0', maxHeight:'50%', overflow:'hidden'});
    Object.assign(headingBlock.style, {maxHeight:'100%', minHeight:'0', overflowY:'auto'});
    Object.assign(content.style, {flex:'1 1 auto', minHeight:'0', overflowY:'auto'});
  }
  headingBlock.append(title, kind); header.append(iconHost, headingBlock, close); panel.append(header, content); host.append(panel);
  const Resize = doc.defaultView?.ResizeObserver;
  const syncHeadingFocus = () => {
    if (!managedSurface) return;
    if (!Resize || headingBlock.scrollHeight > headingBlock.clientHeight) { headingBlock.tabIndex = 0; headingBlock.setAttribute('role', 'region'); headingBlock.setAttribute('aria-labelledby', title.id); }
    else { headingBlock.removeAttribute('tabindex'); headingBlock.removeAttribute('role'); headingBlock.removeAttribute('aria-labelledby'); }
  };
  let headingObserver: ResizeObserver | undefined;
  try {
    headingObserver = managedSurface && Resize ? new Resize(syncHeadingFocus) : undefined;
    headingObserver?.observe(headingBlock); syncHeadingFocus();
  } catch (error) {
    try { headingObserver?.disconnect(); } catch (cleanup) { panel.remove(); throw new AggregateError([error, cleanup], 'Detail heading setup and cleanup failed.'); }
    panel.remove(); throw error;
  }
  let texts = options.texts ?? {}; let node: N | null = null; let renderer: WorkflowDetailRenderer<N> | undefined;
  let returnFocus: HTMLElement | null = null; let destroyed = false; let disposing = false; let revision = 0; let rendererHost: HTMLElement | undefined;
  let headerIcon: { dispose(): void } | undefined; let heading: string | undefined; let currentKey: unknown;
  type FormLease = { context: WorkflowDetailFormContext; activate(): void; retire(): void };
  let formLease: FormLease | undefined;
  const createFormLease = (slot: HTMLElement): FormLease => {
    let phase: 'staging' | 'active' | 'retired' = 'staging'; let pendingClose = false;
    const lease: FormLease = {
      context: { close() { if (destroyed || disposing || phase === 'retired') return; if (phase === 'staging') { pendingClose = true; return; } if (formLease === lease && rendererHost === slot) select(null); } },
      activate() { if (phase !== 'staging') return; phase = 'active'; if (pendingClose) { pendingClose = false; lease.context.close(); } },
      retire() { phase = 'retired'; pendingClose = false; },
    };
    return lease;
  };
  const activeElement = (): Element | null => { const tree = panel.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const updateTexts = () => { title.textContent = heading ?? texts.title ?? 'Details'; panel.setAttribute('aria-label', texts.title ?? 'Details'); close.setAttribute('aria-label', texts.close ?? 'Close details'); close.title = texts.close ?? 'Close details'; syncHeadingFocus(); };
  const updateHeader = (next: N, attempt: number) => {
    const look = options.headerLook?.(next) ?? {};
    if (typeof look !== 'object' || Array.isArray(look)) throw new TypeError('Invalid detail header look.');
    for (const value of [look.title, look.kindLabel, look.icon, look.tone]) if (value !== undefined && typeof value !== 'string') throw new TypeError('Invalid detail header look.');
    if (destroyed || disposing || revision !== attempt) return;
    const slot = doc.createElement('span'); let mounted: { dispose(): void } | null = null; let committed = false;
    try {
      if (options.headerIcon) {
        mounted = options.headerIcon(slot, next);
        if (mounted !== null && (!mounted || typeof mounted.dispose !== 'function')) throw new TypeError('Detail header icon renderer must provide dispose.');
      }
      if (destroyed || disposing || revision !== attempt) { const stale = mounted; mounted = null; stale?.dispose(); return; }
      if (!mounted && look.icon) slot.textContent = look.icon;
      const tone = resolveWorkflowNodeCardTone(look.tone, options.headerTones);
      if (destroyed || disposing || revision !== attempt) { const stale = mounted; mounted = null; stale?.dispose(); return; }
      Object.assign(slot.style, { color:`var(--graphkit-panel-badge-fg, ${workflowSourceToneColor(look.tone, 'fg', tone?.color ?? 'var(--bh-color-icon)', options.headerTones)})`, background:`var(--graphkit-panel-badge-bg, ${workflowSourceToneColor(look.tone, 'bg', tone?.background ?? 'var(--bh-diagram-tile-bg)', options.headerTones)})`, borderRadius:'var(--graphkit-panel-radius, var(--bh-radius-050))' });
      const previous = headerIcon; headerIcon = mounted ?? undefined; committed = true;
      try {
        heading = look.title || undefined; kind.textContent = look.kindLabel ?? ''; kind.hidden = !look.kindLabel;
        iconHost.replaceChildren(slot);
        if (!destroyed && revision === attempt) { iconHost.hidden = !mounted && !look.icon; updateTexts(); }
      } catch (error) {
        try { previous?.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Detail header update and cleanup failed.'); }
        throw error;
      }
      previous?.dispose();
    } catch (error) {
      if (!committed) try { mounted?.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Detail header render and cleanup failed.'); }
      throw error;
    }
  };
  const apply = (next: N | null, duringDispose = false) => {
    if (destroyed || (disposing && !duringDispose)) return;
    const attempt = ++revision;
    if (next === null) {
      if (node === null && !rendererHost) return;
      const restore = panel.contains(activeElement());
      const target = returnFocus?.isConnected ? returnFocus : options.focusFallback?.() ?? null;
      if (destroyed || revision !== attempt) return;
      const old = renderer; const oldHost = rendererHost; const oldLease = formLease; formLease = undefined; oldLease?.retire();
      node = null; renderer = undefined; rendererHost = undefined; currentKey = undefined; returnFocus = null; setHidden(true);
      const previousIcon = headerIcon; headerIcon = undefined; iconHost.replaceChildren(); iconHost.hidden = true; kind.hidden = true; kind.textContent = ''; heading = undefined; updateTexts();
      const failures: unknown[] = [];
      try { old?.destroy(); } catch (error) { failures.push(error); }
      try { previousIcon?.dispose(); } catch (error) { failures.push(error); }
      oldHost?.remove();
      if (!destroyed && revision === attempt) try { hooks.onVisibilityChange?.(false); } catch (error) { failures.push(error); }
      const focused = activeElement(); if (!destroyed && revision === attempt && restore && target?.isConnected && (!focused || focused === doc.body || panel.contains(focused))) target.focus({ preventScroll: true });
      if (failures.length === 1) throw failures[0];
      if (failures.length) throw new AggregateError(failures, 'Detail surface and renderer cleanup failed.');
      return;
    }
    const nextKey = options.nodeKey?.(next);
    if (destroyed || disposing || revision !== attempt) return;
    if (renderer && options.nodeKey && !Object.is(currentKey, nextKey)) {
      // Stage a new connected form before replacing the old one. Host callbacks
      // may re-enter, so commit only while this attempt still owns the panel.
      const previous = renderer; const previousHost = rendererHost; const previousLease = formLease;
      const hadFocus = !!previousHost && previousHost.contains(activeElement());
      const slot = doc.createElement('div'); slot.dataset.workflowDetailRenderer = ''; content.append(slot);
      const lease = createFormLease(slot); let mounted: WorkflowDetailRenderer<N>;
      try { mounted = options.mount(slot, next, lease.context); } catch (error) { lease.retire(); slot.remove(); throw error; }
      if (destroyed || revision !== attempt || renderer !== previous || rendererHost !== previousHost) {
        lease.retire(); try { mounted.destroy(); } finally { slot.remove(); } return;
      }
      renderer = mounted; rendererHost = slot; formLease = lease; previousLease?.retire(); node = next; currentKey = nextKey;
      let failure: unknown; let failed = false;
      try { previous.destroy(); } catch (error) { failed = true; failure = error; } finally { previousHost?.remove(); }
      if (!destroyed && revision === attempt && renderer === mounted) {
        try { updateHeader(next, attempt); } catch (error) { failure = failed ? new AggregateError([failure, error], 'Detail form replacement and header update failed.') : error; failed = true; }
        const focused = activeElement();
        if (!destroyed && revision === attempt && hadFocus && (!focused || focused === doc.body)) close.focus({ preventScroll: true });
      }
      if (!destroyed && revision === attempt && renderer === mounted) try { lease.activate(); } catch (error) { failure = failed ? new AggregateError([failure, error], 'Detail form replacement and close request failed.') : error; failed = true; }
      if (failed) throw failure;
      return;
    }
    if (!renderer) {
      if (node === null) {
        const active = activeElement(); returnFocus = active instanceof doc.defaultView!.HTMLElement ? active : null;
      }
      const slot = doc.createElement('div'); slot.dataset.workflowDetailRenderer = '';
      rendererHost = slot; node = next; setHidden(false); content.append(slot);
      const lease = createFormLease(slot); let mounted: WorkflowDetailRenderer<N>;
      try {
        hooks.onVisibilityChange?.(true);
        if (destroyed || revision !== attempt || rendererHost !== slot) { lease.retire(); slot.remove(); return; }
        mounted = options.mount(slot, next, lease.context);
      } catch (error) {
        lease.retire(); slot.remove();
        if (!destroyed && revision === attempt) { rendererHost = undefined; node = null; setHidden(true); returnFocus = null; try { hooks.onVisibilityChange?.(false); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Detail panel mount and surface cleanup failed.'); } }
        throw error;
      }
      if (destroyed || revision !== attempt || rendererHost !== slot) {
        lease.retire(); try { mounted.destroy(); } finally { slot.remove(); }
        return;
      }
      renderer = mounted; formLease = lease; currentKey = nextKey;
      updateHeader(next, attempt);
      if (!destroyed && revision === attempt && options.focusOnOpen) close.focus();
      if (!destroyed && revision === attempt && renderer === mounted) lease.activate();
    } else {
      const current = renderer;
      current.update(next);
      if (!destroyed && revision === attempt && renderer === current) { node = next; updateHeader(next, attempt); }
    }
  };
  const select = (next: N | null) => { if (destroyed || disposing) return; const before = revision; if (!options.controlled) { apply(next); if (destroyed || disposing || revision !== before + 1) return; } options.onNodeChange?.(next); };
  close.addEventListener('click', () => select(null));
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    // Inspect the composed path so editors inside open shadow roots retain their
    // Escape key. The panel itself is excluded from host opt-out markers.
    const view = doc.defaultView!;
    for (const target of event.composedPath()) {
      if (target === panel) break;
      if (target instanceof view.Element && target.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[data-workflow-no-keys],.nokey')) return;
    }
    event.preventDefault(); event.stopPropagation(); select(null);
  });
  updateTexts();
  try { apply(options.initialNode ?? null); } catch (error) {
    const failures: unknown[] = [error];
    formLease?.retire();
    try { renderer?.destroy(); } catch (cleanup) { failures.push(cleanup); }
    try { headerIcon?.dispose(); } catch (cleanup) { failures.push(cleanup); }
    try { headingObserver?.disconnect(); } catch (cleanup) { failures.push(cleanup); }
    panel.remove(); if (failures.length > 1) throw new AggregateError(failures, 'Detail panel mount and cleanup failed.'); throw error;
  }
  return {
    getNode: () => node,
    focusContent() {
      if (destroyed || panel.hidden) return false;
      const attempt = revision; const current = () => !destroyed && !panel.hidden && revision === attempt;
      const parent = (part: Node): Node | null => (part instanceof doc.defaultView!.Element && part.assignedSlot) || part.parentNode || ('host' in part ? (part as ShadowRoot).host : null);
      const contains = (ancestor: Node, element: Node) => { for (let part: Node | null = element; part; part = parent(part)) if (part === ancestor) return true; return false; };
      const deepActive = () => { let active = activeElement(); while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement; return active; };
      const inert = (element: Element) => {
        for (let part: Node | null = element; part; part = parent(part)) {
          if (part instanceof doc.defaultView!.Element && part.hasAttribute('inert')) return true;
        }
        return false;
      };
      const selector = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[contenteditable]:not([contenteditable=false]),[tabindex]:not([tabindex="-1"])';
      const candidates: HTMLElement[] = []; const stack: Node[] = [...content.childNodes].reverse();
      while (stack.length) {
        const item = stack.pop()!; if (!(item instanceof doc.defaultView!.Element)) continue;
        if (item.matches(selector)) candidates.push(item as HTMLElement);
        const children = item.localName === 'slot' && 'assignedNodes' in item ? (item as HTMLSlotElement).assignedNodes() : item.shadowRoot ? [...item.shadowRoot.childNodes] : [...item.childNodes];
        const next = item.localName === 'slot' && children.length === 0 ? [...item.childNodes] : children;
        for (let index = next.length - 1; index >= 0; index--) stack.push(next[index]!);
      }
      for (const element of candidates) {
        if (!current()) return false;
        if (!element.isConnected || !contains(content, element) || element.matches(':disabled') || inert(element) || !element.getClientRects().length || ['hidden', 'collapse'].includes(doc.defaultView!.getComputedStyle(element).visibility)) continue;
        if (!current()) return false;
        const before = deepActive(); let focused = false;
        const observeFocus = (event: Event) => { if (event.composedPath().includes(element)) focused = true; };
        const focusRoot = panel.getRootNode(); focusRoot.addEventListener('focus', observeFocus, true);
        try { element.focus(); } finally { focusRoot.removeEventListener('focus', observeFocus, true); }
        if (!current()) return false;
        const after = deepActive();
        if (after === element || (after && contains(element, after))) return true;
        if (focused || after !== before) return !!after && contains(panel, after);
      }
      if (!current() || inert(panel)) return false;
      panel.focus(); return current() && activeElement() === panel;
    },
    select,
    sync: next => apply(next),
    setTexts(next) { if (!destroyed) { texts = next; updateTexts(); } },
    destroy() { if (destroyed || disposing) return; disposing = true; try { apply(null, true); } finally { destroyed = true; disposing = false; try { headingObserver?.disconnect(); } finally { panel.remove(); } } },
  };
}
