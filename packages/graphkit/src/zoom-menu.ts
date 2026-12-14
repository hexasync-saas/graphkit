import { prefersReducedMotion } from './motion-context.js';
export interface WorkflowZoomMenuTexts {
  zoomLevel(percent: number): string;
  fit: string;
}
export interface WorkflowZoomMenuOptions {
  /** Host-owned committed viewport and supported zoom range. */
  zoom: number;
  minZoom: number;
  maxZoom: number;
  /** The host owns viewport transitions and acceptance. */
  onZoomTo(zoom: number, options: { duration: number }): void | Promise<void>;
  onFit(options: { duration: number }): void | Promise<void>;
  onError(error: unknown): void;
  /** Positioned same-tree ancestor overlay sharing the control’s theme, for browsers without Popover API. */
  fallbackSurface?: HTMLElement;
  /** When omitted, current page and system motion preferences are checked for each action. */
  reducedMotion?: boolean;
  texts?: Partial<WorkflowZoomMenuTexts>;
}
export interface WorkflowZoomMenu {
  update(options: WorkflowZoomMenuOptions): void;
  setOpen(open: boolean): void;
  containsFocus(): boolean;
  destroy(): void;
}

const levels = [50, 75, 100, 150, 200] as const;
const defaults: WorkflowZoomMenuTexts = { zoomLevel: percent => `Zoom level ${percent} %`, fit: 'Fit view' };
let sequence = 0;

const zoomStyles = new WeakMap<Node, { style: HTMLStyleElement; users: number }>();
function acquireZoomStyles(host: HTMLElement): () => void {
  const tree=host.getRootNode(); const parent=tree.nodeType===9 ? (tree as Document).head : tree.nodeType===11 ? tree : host;
  let entry=zoomStyles.get(parent);
  if (!entry) {
    const style=host.ownerDocument.createElement('style'); style.dataset.workflowZoomStyle='';
    style.textContent=':is([data-workflow-zoom-menu]>button,[data-workflow-zoom-options]>button){box-sizing:border-box;min-width:var(--bh-size-target-minimum,1.5rem);min-height:var(--bh-size-target-minimum,1.5rem)}@media(any-pointer:coarse){:is([data-workflow-zoom-menu]>button,[data-workflow-zoom-options]>button){min-width:max(44px,var(--bh-size-target-touch,2.75rem));min-height:max(44px,var(--bh-size-target-touch,2.75rem))}}';
    style.textContent += ':where([data-workflow-zoom-menu]>button:not(.graphkit-dock-button)){font:inherit;color:var(--bh-diagram-node-title);background:var(--bh-diagram-panel-bg);border:var(--bh-border-width-default) solid var(--bh-diagram-panel-border);border-radius:var(--bh-radius-100);padding:var(--bh-space-050) var(--bh-space-100)}';
    style.textContent += '[data-workflow-zoom-options]>button{background:transparent;border:0;border-radius:var(--bh-radius-050);color:var(--graphkit-list-fg,var(--bh-color-text));text-align:start;cursor:pointer}[data-workflow-zoom-options]>button:not(:disabled):is(:hover,:focus-visible){background:var(--graphkit-list-hover,var(--bh-color-surface-overlay-hover))}[data-workflow-zoom-options]>button:disabled{color:var(--bh-color-text-disabled);cursor:not-allowed}';
    parent.appendChild(style); entry={style,users:0}; zoomStyles.set(parent,entry);
  }
  entry.users++; const owned=entry; let released=false;
  return () => {if(released)return;released=true;if(--owned.users===0){owned.style.remove();zoomStyles.delete(parent);}};
}

/** Independently mounted zoom preset control; viewport changes remain host-owned. */
export function createWorkflowZoomMenu(host: HTMLElement, initial: WorkflowZoomMenuOptions): WorkflowZoomMenu {
  const doc = host.ownerDocument; const view = doc.defaultView;
  if (!view) throw new Error('A browser window is required for zoom controls.');
  const validate = (value: WorkflowZoomMenuOptions) => {
    if (!value || ![value.zoom, value.minZoom, value.maxZoom].every(Number.isFinite) || value.zoom <= 0 || value.minZoom <= 0 || value.maxZoom < value.minZoom || typeof value.onZoomTo !== 'function' || typeof value.onFit !== 'function' || typeof value.onError !== 'function' || (value.reducedMotion !== undefined && typeof value.reducedMotion !== 'boolean') || (value.fallbackSurface !== undefined && (!(value.fallbackSurface instanceof view.HTMLElement) || value.fallbackSurface.ownerDocument !== doc || (host.isConnected && !value.fallbackSurface.contains(host))))) throw new TypeError('Invalid zoom menu options.');
  };
  validate(initial); let options = initial; let optionsRevision = 0; let open = false; let destroyed = false; let disposing = false;
  const id = `workflow-zoom-menu-${++sequence}`;
  const root = doc.createElement('div'); root.dataset.workflowNoKeys = ''; root.dataset.workflowZoomMenu = ''; root.style.position = 'relative';
  const trigger = doc.createElement('button'); trigger.type = 'button'; trigger.id = `${id}-button`; trigger.setAttribute('aria-haspopup', 'menu'); trigger.setAttribute('aria-expanded', 'false');
  const menu = doc.createElement('div'); menu.dataset.workflowNoKeys = ''; menu.dataset.workflowZoomOptions = ''; menu.id = `${id}-menu`; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-labelledby', trigger.id); menu.hidden = true;
  const supportsPopover = typeof menu.showPopover === 'function' && typeof menu.hidePopover === 'function'; let usingPopover = false; let fallbackSurface: HTMLElement | undefined;
  if (supportsPopover) menu.setAttribute('popover', 'manual');
  Object.assign(menu.style, { position: supportsPopover ? 'fixed' : 'absolute', inset: 'auto', top: '100%', left: '0', margin: '0', zIndex: '11', overflowY: 'auto', boxSizing: 'border-box', flexDirection: 'column', alignItems: 'stretch', background: 'var(--graphkit-list-bg, var(--bh-color-surface-overlay))', color: 'var(--graphkit-list-fg, var(--bh-color-text))', border: 'var(--bh-border-width-default) solid var(--graphkit-list-border, var(--bh-color-border))', borderRadius: 'var(--bh-radius-overlay)', padding: 'var(--bh-space-overlay)', boxShadow: 'var(--graphkit-chrome-shadow, var(--bh-elevation-shadow-overlay))' });
  const buttons = levels.map(level => { const button = doc.createElement('button'); button.type = 'button'; button.tabIndex = -1; button.setAttribute('role', 'menuitem'); button.textContent = `${level} %`; menu.append(button); return button; });
  const fit = doc.createElement('button'); fit.type = 'button'; fit.tabIndex = -1; fit.setAttribute('role', 'menuitem'); menu.append(fit);
  for (const button of [trigger, ...buttons, fit]) {
    // The trigger's look is the stylesheet's, so the canvas dock can restyle it; the menu items keep theirs inline.
    if (button !== trigger) Object.assign(button.style, { font: 'inherit', padding: 'var(--bh-space-050) var(--bh-space-100)' });
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) { button.style.outline = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus)'; button.style.outlineOffset = 'var(--bh-state-focus-offset)'; } });
    button.addEventListener('blur', () => { button.style.outline = ''; button.style.outlineOffset = ''; });
  }
  root.append(trigger, menu); host.append(root);
  let shadowRoots: ShadowRoot[] = [];
  const currentShadowRoots = () => { const result: ShadowRoot[] = []; let tree: Node = root.getRootNode(); while (tree instanceof view.ShadowRoot) { result.push(tree); tree = tree.host.getRootNode(); } return result; };
  const locale = () => {
    let current: Node | null = root;
    while (current) {
      if (current instanceof view.Element) {
        if (current.hasAttribute('lang')) return current.getAttribute('lang') || undefined;
        current = current.assignedSlot ?? current.parentNode;
      } else if (current instanceof view.ShadowRoot) current = current.host;
      else current = current.parentNode;
    }
    return doc.documentElement.lang || undefined;
  };
  const activeElement = () => { const tree = root.getRootNode(); return tree instanceof view.ShadowRoot ? tree.activeElement : doc.activeElement; };
  const containsFocus = () => { const active = activeElement(); return !!active && (root.contains(active) || menu.contains(active)); };
  const items = () => [...buttons, fit].filter(button => !button.disabled);
  const duration = (value: number) => (options.reducedMotion === true || prefersReducedMotion(root)) ? 0 : value;
  let visibilityRevision = 0;
  // Scroll only the menu: focusing a menu item must not move the canvas or page.
  const revealItem = (item: HTMLButtonElement) => {
    if (!open || destroyed || activeElement() !== item) return;
    const outer = menu.getBoundingClientRect();
    const target = item.getBoundingClientRect();
    const scale = menu.offsetHeight ? outer.height / menu.offsetHeight : 0;
    if (!(scale > 0 && Number.isFinite(scale))) return;
    const top = outer.top + menu.clientTop * scale;
    const bottom = top + menu.clientHeight * scale;
    if (target.top < top) menu.scrollTop -= (top - target.top) / scale;
    else if (target.bottom > bottom) menu.scrollTop += (target.bottom - bottom) / scale;
  };
  const focusItem = (item: HTMLButtonElement | undefined) => {
    if (!item) return;
    const revision = visibilityRevision;
    item.focus({ preventScroll: true });
    if (revision === visibilityRevision) revealItem(item);
  };

  let observer: ResizeObserver | undefined;
  let typeahead = ''; let typeaheadTimer: number | undefined;
  const clearTypeahead = () => { typeahead = ''; if (typeaheadTimer !== undefined) view.clearTimeout(typeaheadTimer); typeaheadTimer = undefined; };
  const close = (restore: boolean) => {
    if (!open) return;
    visibilityRevision++;
    clearTypeahead(); open = false; if (usingPopover) { if (menu.matches(':popover-open')) menu.hidePopover(); usingPopover = false; } menu.hidden = true; menu.style.display = ''; trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls'); doc.removeEventListener('pointerdown', outside, true); for (const shadow of shadowRoots) shadow.removeEventListener('pointerdown', outside, true); view.removeEventListener('resize', position); view.removeEventListener('scroll', onScroll, true); host.removeEventListener('scroll', onScroll, true); fallbackSurface?.removeEventListener('scroll', onScroll, true); observer?.disconnect(); observer = undefined;
    if (fallbackSurface) { root.append(menu); fallbackSurface = undefined; menu.style.position = 'absolute'; menu.style.top = '100%'; menu.style.left = '0'; menu.style.removeProperty('max-height'); menu.style.removeProperty('max-width'); }
    if (restore && trigger.isConnected) trigger.focus({ preventScroll: true });
  };
  const outside = (event: Event) => {
    const path = event.composedPath();
    if (path.includes(root) || path.includes(menu)) return;
    // At the document boundary a closed shadow root hides its internal path;
    // its own capture listener makes the decision for events inside that tree.
    if (shadowRoots.some(shadow => path.includes(shadow.host) && !path.includes(shadow))) return;
    close(false);
  };
  const focusOut = (event: FocusEvent) => {
    if (!open) return;
    const next = event.relatedTarget;
    if (next instanceof view.Node && (root.contains(next) || menu.contains(next))) return;
    close(false);
  };
  root.addEventListener('focusout', focusOut);
  menu.addEventListener('focusout', focusOut);
  const position = () => {
    if (!open || (!usingPopover && !fallbackSurface)) return;
    const button = trigger.getBoundingClientRect(); const bar = host.getBoundingClientRect(); const gap = 4;
    const surface = fallbackSurface?.getBoundingClientRect();
    const scaleX = fallbackSurface && surface ? surface.width / fallbackSurface.offsetWidth : 1;
    const scaleY = fallbackSurface && surface ? surface.height / fallbackSurface.offsetHeight : 1;
    if (!(scaleX > 0 && scaleY > 0 && Number.isFinite(scaleX) && Number.isFinite(scaleY))) return;
    // Absolutely positioned children use the surface's padding box, while
    // getBoundingClientRect includes borders (and potentially scrollbars).
    const leftEdge = surface && fallbackSurface ? surface.left + fallbackSurface.clientLeft * scaleX : 0;
    const topEdge = surface && fallbackSurface ? surface.top + fallbackSurface.clientTop * scaleY : 0;
    const width = fallbackSurface ? fallbackSurface.clientWidth * scaleX : view.innerWidth;
    const height = fallbackSurface ? fallbackSurface.clientHeight * scaleY : view.innerHeight;
    if (!(width > 0 && height > 0)) return;
    menu.style.maxWidth = `${width / scaleX}px`; menu.style.maxHeight = `${height / scaleY}px`;
    const size = menu.getBoundingClientRect(); const above = Math.max(0, bar.top - topEdge - gap); const below = Math.max(0, topEdge + height - bar.bottom - gap);
    const placeAbove = above >= size.height || above > below;
    const available = Math.max(0, placeAbove ? above : below);
    menu.style.maxHeight = `${(available || height) / scaleY}px`;
    const usedHeight = Math.min(size.height, available || height);
    const screenLeft = Math.max(leftEdge, Math.min(button.left, leftEdge + width - size.width));
    const screenTop = Math.max(topEdge, Math.min(topEdge + height - usedHeight, placeAbove ? bar.top - gap - usedHeight : bar.bottom + gap));
    menu.style.left = `${(screenLeft - leftEdge) / scaleX + (fallbackSurface?.scrollLeft ?? 0)}px`;
    menu.style.top = `${(screenTop - topEdge) / scaleY + (fallbackSurface?.scrollTop ?? 0)}px`;
    const active = activeElement();
    if (active instanceof view.HTMLButtonElement && menu.contains(active)) revealItem(active);
  };
  const onScroll = (event: Event) => { if (event.target !== menu && !(event.target instanceof view.Node && menu.contains(event.target))) position(); };
  const show = () => {
    if (open || destroyed || disposing) return;
    if (options.fallbackSurface && (!options.fallbackSurface.contains(host) || options.fallbackSurface.getRootNode() !== root.getRootNode())) throw new Error('Zoom fallback surface must contain the control in the same tree.');
    shadowRoots = currentShadowRoots(); visibilityRevision++; open = true; menu.hidden = false; menu.style.display = 'flex';
    if (supportsPopover) {
      try { menu.showPopover(); usingPopover = true; }
      catch { menu.removeAttribute('popover'); menu.style.position = 'absolute'; menu.style.top = '100%'; }
    }
    if (!usingPopover && options.fallbackSurface) { fallbackSurface = options.fallbackSurface; fallbackSurface.append(menu); menu.style.position = 'absolute'; }
    trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', menu.id); doc.addEventListener('pointerdown', outside, true); for (const shadow of shadowRoots) shadow.addEventListener('pointerdown', outside, true); view.addEventListener('resize', position); view.addEventListener('scroll', onScroll, true); host.addEventListener('scroll', onScroll, true); fallbackSurface?.addEventListener('scroll', onScroll, true);
    if ((usingPopover || fallbackSurface) && view.ResizeObserver) { observer = new view.ResizeObserver(position); observer.observe(host); observer.observe(trigger); if (fallbackSurface) observer.observe(fallbackSurface); }
    position(); focusItem(items()[0]);
  };
  const setOpen = (value: boolean) => { if (destroyed) throw new Error('Zoom menu is destroyed.'); if (typeof value !== 'boolean') throw new TypeError('Invalid zoom menu visibility.'); if (value) show(); else close(false); };
  const render = () => {
    const revision = optionsRevision; const texts = { ...defaults, ...options.texts }; const percent = Math.round(options.zoom * 100); const name = texts.zoomLevel(percent);
    if (destroyed || revision !== optionsRevision) return;
    trigger.textContent = `${percent} %`; trigger.title = name; trigger.setAttribute('aria-label', name); fit.textContent = texts.fit;
    levels.forEach((level, index) => { buttons[index]!.disabled = level / 100 < options.minZoom - 1e-6 || level / 100 > options.maxZoom + 1e-6; });
    const active = activeElement(); if (open && menu.contains(active) && (active as HTMLButtonElement).disabled) focusItem(items()[0]);
    if (!destroyed && revision === optionsRevision) position();
  };
  const invoke = (action: () => void | Promise<void>) => {
    if (destroyed || disposing) return;
    close(true);
    if (destroyed || disposing) return;
    try { const result = action(); void Promise.resolve(result).catch(error => { if (!destroyed) options.onError(error); }); }
    catch (error) { if (!destroyed) options.onError(error); }
  };
  levels.forEach((level, index) => buttons[index]!.addEventListener('click', () => { if (!buttons[index]!.disabled) invoke(() => options.onZoomTo(level / 100, { duration: duration(200) })); }));
  fit.addEventListener('click', () => invoke(() => options.onFit({ duration: duration(300) })));
  trigger.addEventListener('click', () => { if (open) close(false); else show(); });
  trigger.addEventListener('keydown', event => {
    if (destroyed || disposing) return;
    if (event.key !== 'ArrowDown' || event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault(); event.stopPropagation(); if (!open) show(); else focusItem(items()[0]);
  });
  menu.addEventListener('keydown', event => {
    if (destroyed || disposing) return;
    if (event.isComposing || event.defaultPrevented) return;
    if (event.key === 'Escape') { if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return; event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      if (event.ctrlKey || event.metaKey || event.altKey || !/^[\p{L}\p{Nd}]$/u.test(event.key)) return;
      const language = locale();
      const fold = (value: string) => { try { return value.toLocaleLowerCase(language); } catch (error) { if (!(error instanceof RangeError)) throw error; return value.toLocaleLowerCase(); } };
      const character = fold(event.key); const previous = typeahead;
      typeahead = previous && [...previous].every(value => value === character) ? character : previous + character;
      if (typeaheadTimer !== undefined) view.clearTimeout(typeaheadTimer);
      typeaheadTimer = view.setTimeout(clearTypeahead, 700);
      const available = items(); const index = available.indexOf(activeElement() as HTMLButtonElement);
      for (let offset = 1; offset <= available.length; offset++) {
        const button = available[(index + offset) % available.length]!;
        if (fold((button.textContent ?? '').trim()).startsWith(typeahead)) { event.preventDefault(); event.stopPropagation(); focusItem(button); break; }
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault(); event.stopPropagation(); const available = items(); if (!available.length) return;
    if (event.key === 'Home' || event.key === 'End') { focusItem(available[event.key === 'Home' ? 0 : available.length - 1]); return; }
    const index = available.indexOf(activeElement() as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? available.length - 1 : index - 1;
    focusItem(available[(next + available.length) % available.length]);
  });
  menu.addEventListener('wheel', event => { if (!destroyed) event.stopPropagation(); });
  let releaseStyles: (() => void) | undefined;
  try { releaseStyles=acquireZoomStyles(host); render(); } catch(error) { releaseStyles?.(); root.remove(); throw error; }
  return {
    update(next) { if (destroyed) throw new Error('Zoom menu is destroyed.'); validate(next); const revision = ++optionsRevision; if (open && next.fallbackSurface !== options.fallbackSurface) close(containsFocus()); if (destroyed || revision !== optionsRevision) return; options = next; render(); },
    setOpen,
    containsFocus,
    destroy() { if (destroyed || disposing) return; disposing = true; try { close(menu.contains(activeElement())); } finally { destroyed = true; disposing = false; root.remove(); releaseStyles?.(); } },
  };
}
