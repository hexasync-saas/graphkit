export type WorkflowViewerAction = 'resetView' | 'relayout' | 'fullscreen' | 'exportPng';
export interface WorkflowViewerActionTexts {
  resetView: string;
  relayout: string;
  fullscreen: string;
  exitFullscreen: string;
  exportPng: string;
  failed: (action: string) => string;
}
export interface WorkflowDockContext { readonly fullscreenActive: boolean; readonly layoutPending: boolean }
export interface WorkflowDockRenderer { update(context: WorkflowDockContext): void; dispose(): void }
export type WorkflowDockControlSlot = 'top' | 'zoomIn' | 'zoomOut' | 'fitView' | 'interactive';
export type WorkflowDockControlSlots = Readonly<Record<WorkflowDockControlSlot, HTMLElement>>;
export interface WorkflowDockControlSlotVisibility { showZoom: boolean; showFitView: boolean; showInteractive: boolean }
export type WorkflowDockRendererFactory = (container: HTMLElement, context: WorkflowDockContext, slots?: WorkflowDockControlSlots) => WorkflowDockRenderer;
export interface WorkflowViewerActionsOptions {
  resetView?: () => void | Promise<void>;
  relayout?: () => void | Promise<void>;
  /** The host performs the transition and supplies the current state via setFullscreen. */
  fullscreen?: (enter: boolean) => void | Promise<void>;
  exportPng?: () => void | Promise<void>;
  onError?: (error: unknown, action: WorkflowViewerAction) => void;
  texts?: Partial<WorkflowViewerActionTexts>;
  fullscreenActive?: boolean;
  layoutPending?: boolean;
  /** Optional host content appended to the existing controls. */
  dockRenderer?: WorkflowDockRendererFactory;
  /** Optional direct-child anchors for source-style control slots, supplied by the canvas. */
  controlSlotAnchors?: Readonly<Record<WorkflowDockControlSlot, HTMLElement>>;
  controlSlotVisibility?: WorkflowDockControlSlotVisibility;
  /** Supply a native button with host-owned icon/content, if desired. */
  createButton?: (action: WorkflowViewerAction, document: Document) => HTMLButtonElement;
}
const defaults: WorkflowViewerActionTexts = { resetView: 'Reset view', relayout: 'Auto layout', fullscreen: 'Fullscreen', exitFullscreen: 'Exit fullscreen', exportPng: 'Export PNG', failed: action => `${action} failed` };

const viewerStyles = new WeakMap<Node, { style: HTMLStyleElement; users: number }>();
function acquireViewerStyles(host: HTMLElement): () => void {
  const tree=host.getRootNode(); const parent=tree.nodeType===9 ? (tree as Document).head : tree.nodeType===11 ? tree : host;
  let entry=viewerStyles.get(parent);
  if (!entry) {
    const style=host.ownerDocument.createElement('style'); style.dataset.workflowViewerStyle='';
    // A canvas dock button (`.graphkit-dock-button`) takes the dock's look instead; elsewhere a viewer action is a secondary button.
    const own=':not(.graphkit-dock-button)';
    style.textContent=`[data-workflow-viewer-action]${own}{box-sizing:border-box;min-width:var(--bh-size-target-minimum,1.5rem);min-height:var(--bh-size-target-minimum,1.5rem)}[data-workflow-viewer-action]${own}:focus-visible{outline:var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus);outline-offset:var(--bh-state-focus-offset)}@media(any-pointer:coarse){[data-workflow-viewer-action]${own}{min-width:max(44px,var(--bh-size-target-touch,2.75rem));min-height:max(44px,var(--bh-size-target-touch,2.75rem))}}`;
    style.textContent+=`:where([data-workflow-viewer-action][data-workflow-viewer-default-look]${own}){font:inherit;color:var(--bh-diagram-node-title);background:var(--bh-diagram-node-fill);border:var(--bh-border-width-default) solid var(--bh-diagram-node-border);border-radius:var(--bh-radius-100);padding:var(--bh-space-050) var(--bh-space-100)}`;
    parent.appendChild(style); entry={style,users:0}; viewerStyles.set(parent,entry);
  }
  entry.users++; const owned=entry; let released=false;
  return () => {if(released)return;released=true;if(--owned.users===0){owned.style.remove();viewerStyles.delete(parent);}};
}

/** Append only the supplied actions to a host-owned controls container. */
export function mountWorkflowViewerActions(container: HTMLElement, options: WorkflowViewerActionsOptions) {
  const doc = container.ownerDocument; const view = doc.defaultView;
  if (!view || !options || typeof options !== 'object') throw new TypeError('Viewer actions require a document and options.');
  for (const key of ['resetView', 'relayout', 'fullscreen', 'exportPng', 'onError', 'createButton', 'dockRenderer'] as const) if (options[key] !== undefined && typeof options[key] !== 'function') throw new TypeError(`Invalid viewer action ${key}.`);
  const buttons = new Map<WorkflowViewerAction, HTMLButtonElement>(); const busy = new Set<WorkflowViewerAction>();
  let texts = { ...defaults, ...options.texts }; let fullscreen = options.fullscreenActive ?? false; let pending = options.layoutPending ?? false; let destroyed = false;
  const slotNames: readonly WorkflowDockControlSlot[] = ['top', 'zoomIn', 'zoomOut', 'fitView', 'interactive'];
  const anchors = options.controlSlotAnchors;
  if (anchors && slotNames.some(name => anchors[name]?.parentElement !== container)) throw new TypeError('Dock control slot anchors must be children of the controls container.');
  const validateSlotVisibility = (value: WorkflowDockControlSlotVisibility) => { if (!value || [value.showZoom, value.showFitView, value.showInteractive].some(flag => typeof flag !== 'boolean')) throw new TypeError('Invalid dock control slot visibility.'); };
  if (options.controlSlotVisibility !== undefined) validateSlotVisibility(options.controlSlotVisibility);
  let slotVisibility = { showZoom: true, showFitView: true, showInteractive: true, ...options.controlSlotVisibility }; let slotVisibilityRevision = 0;
  let lastError: WorkflowViewerAction | undefined; let dock: { slot: HTMLElement; slots?: WorkflowDockControlSlots; instance: WorkflowDockRenderer } | undefined; let dockRevision = 0;
  const context = (): WorkflowDockContext => ({ fullscreenActive: fullscreen, layoutPending: pending });
  const activeElement = (): Element | null => { const tree = container.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const removeDock = (entry: NonNullable<typeof dock>) => {
    const activeBefore = activeElement();
    const wasFocused = entry.slot.contains(activeBefore) || (entry.slots && slotNames.some(name => entry.slots![name].contains(activeBefore)));
    try { entry.instance.dispose(); } finally {
      entry.slot.remove(); if (entry.slots) for (const name of slotNames) entry.slots[name].remove(); const active = activeElement(); const fallback = container.closest<HTMLElement>('.graphkit-canvas');
      if (wasFocused && (!active || active === doc.body) && fallback?.isConnected) fallback.focus({ preventScroll: true });
    }
  };
  const status = doc.createElement('span'); status.setAttribute('role', 'alert');
  const name = (action: WorkflowViewerAction) => action === 'fullscreen' && fullscreen ? texts.exitFullscreen : texts[action];
  const update = () => {
    for (const [action, button] of buttons) {
      const label = name(action); button.setAttribute('aria-label', label); button.title = label;
      if (!options.createButton) button.querySelector<HTMLElement>('[data-workflow-control-label]')!.textContent = label;
      if (action === 'fullscreen') button.setAttribute('aria-pressed', String(fullscreen));
      button.disabled = busy.has(action) || (pending && (action === 'resetView' || action === 'relayout'));
      if (busy.has(action)) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
    }
    status.textContent = lastError ? texts.failed(name(lastError)) : '';
    dock?.instance.update(context());
  };
  const run = async (action: WorkflowViewerAction) => {
    if (destroyed || busy.has(action) || (pending && (action === 'resetView' || action === 'relayout'))) return;
    busy.add(action); lastError = undefined;
    let failure: unknown; let failed = false;
    try {
      update();
      if (destroyed) return;
      if (action === 'fullscreen') await options.fullscreen!(!fullscreen);
      else await options[action]!();
    } catch (error) { failure = error; failed = true; }
    finally {
      busy.delete(action);
      if (!destroyed) {
        if (failed) lastError = action;
        try { update(); } catch (error) {
          failure = failed ? new AggregateError([failure, error], 'Viewer action and control update failed.') : error; failed = true;
        }
        if (failed) options.onError?.(failure, action);
      }
    }
  };
  const setDockRenderer = (factory: WorkflowDockRendererFactory | null) => {
    if (destroyed) throw new Error('Viewer actions are destroyed.'); if (factory !== null && typeof factory !== 'function') throw new TypeError('Invalid dock renderer.');
    const attempt = ++dockRevision; let next: typeof dock;
    if (factory) {
      const slot = doc.createElement('div'); slot.dataset.workflowDockExtension = ''; Object.assign(slot.style, { display: 'flex', flexWrap: 'wrap', gap: 'var(--bh-space-050)' });
      const makeSlot = (name: WorkflowDockControlSlot) => { const element = doc.createElement('div'); element.dataset.workflowDockControlSlot = name; return element; };
      const slots: WorkflowDockControlSlots | undefined = anchors ? { top: makeSlot('top'), zoomIn: makeSlot('zoomIn'), zoomOut: makeSlot('zoomOut'), fitView: makeSlot('fitView'), interactive: makeSlot('interactive') } : undefined;
      const instance = factory(slot, context(), slots);
      if (!instance || typeof instance.update !== 'function' || typeof instance.dispose !== 'function') { if (instance && typeof instance.dispose === 'function') instance.dispose(); throw new TypeError('Dock renderer must provide update and dispose.'); }
      next = { slot, slots, instance };
      if (destroyed || attempt !== dockRevision) { removeDock(next); return; }
    }
    if (next) {
      let cleanupStarted = false;
      try {
        if (next.slots && anchors) for (const name of slotNames) {
          const visible = name === 'zoomIn' || name === 'zoomOut' ? slotVisibility.showZoom : name === 'fitView' ? slotVisibility.showFitView : name === 'interactive' ? slotVisibility.showInteractive : true;
          next.slots[name].style.display = visible ? 'contents' : 'none'; container.insertBefore(next.slots[name], anchors[name]);
          if (destroyed || attempt !== dockRevision) { cleanupStarted = true; removeDock(next); return; }
        }
        container.insertBefore(next.slot, status);
        if (destroyed || attempt !== dockRevision) { cleanupStarted = true; removeDock(next); return; }
      } catch (error) { if (cleanupStarted) throw error; try { removeDock(next); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Dock mount and cleanup failed.'); } throw error; }
    }
    const old = dock;
    dock = next; if (old) removeDock(old);
  };
  const listeners = new Map<HTMLButtonElement, () => void>(); let releaseStyles: (() => void) | undefined;
  try {
    releaseStyles = acquireViewerStyles(container);
    for (const action of ['resetView', 'relayout', 'fullscreen', 'exportPng'] as const) {
      if (!options[action]) continue;
      const button = options.createButton?.(action, doc) ?? doc.createElement('button');
      if (!(button instanceof view.HTMLButtonElement) || button.ownerDocument !== doc || button.isConnected || [...buttons.values()].includes(button)) throw new TypeError('Viewer action requires a new detached button.');
      button.type = 'button'; button.dataset.workflowViewerAction = action;
      if (!options.createButton) { const label = doc.createElement('span'); label.dataset.workflowControlLabel = ''; button.append(label); }
      if (!options.createButton) button.dataset.workflowViewerDefaultLook = '';
      const click = () => { void run(action); }; button.addEventListener('click', click); listeners.set(button, click); buttons.set(action, button); container.append(button);
    }
    container.append(status); update(); if (options.dockRenderer) setDockRenderer(options.dockRenderer);
  } catch (error) { for (const [button, listener] of listeners) { button.removeEventListener('click', listener); button.remove(); } status.remove(); releaseStyles?.(); throw error; }
  return {
    getButton(action: WorkflowViewerAction): HTMLButtonElement | undefined { return buttons.get(action); },
    getControlSlots(): WorkflowDockControlSlots | undefined { return dock?.slots; },
    setDockRenderer,
    setControlSlotVisibility(next: WorkflowDockControlSlotVisibility): void {
      if (destroyed) throw new Error('Viewer actions are destroyed.');
      validateSlotVisibility(next);
      slotVisibility = { ...next }; const attempt = ++slotVisibilityRevision;
      const slots = dock?.slots; if (!slots) return;
      const before = activeElement();
      const hidden = slotNames.filter(name => (name === 'zoomIn' || name === 'zoomOut') ? !next.showZoom : name === 'fitView' ? !next.showFitView : name === 'interactive' ? !next.showInteractive : false);
      const wasFocused = hidden.some(name => slots[name].contains(before));
      for (const name of slotNames) { slots[name].style.display = hidden.includes(name) ? 'none' : 'contents'; if (destroyed || attempt !== slotVisibilityRevision || slots !== dock?.slots) return; }
      const active = activeElement(); const fallback = container.closest<HTMLElement>('.graphkit-canvas');
      if (wasFocused && (active === before || !active || active === doc.body) && fallback?.isConnected) fallback.focus({ preventScroll: true });
    },
    /**
     * Show or hide mounted action buttons; an action left out is shown. A hidden button leaves the layout and the tab
     * order. When the hidden button had focus, focus moves to the enclosing canvas, as when a dock slot is hidden.
     */
    setActionVisibility(visibility: Readonly<Partial<Record<WorkflowViewerAction, boolean>>>): void {
      if (destroyed) throw new Error('Viewer actions are destroyed.');
      if (!visibility || typeof visibility !== 'object' || Object.entries(visibility).some(([key, flag]) => !(['resetView', 'relayout', 'fullscreen', 'exportPng'] as string[]).includes(key) || (flag !== undefined && typeof flag !== 'boolean'))) throw new TypeError('Invalid viewer action visibility.');
      const before = activeElement(); let wasFocused = false;
      for (const [action, button] of buttons) { const hidden = visibility[action] === false; if (hidden && button.contains(before)) wasFocused = true; button.hidden = hidden; }
      const active = activeElement(); const fallback = container.closest<HTMLElement>('.graphkit-canvas');
      if (wasFocused && (active === before || !active || active === doc.body) && fallback?.isConnected) fallback.focus({ preventScroll: true });
    },
    setTexts(next: Partial<WorkflowViewerActionTexts>): void { if (destroyed) throw new Error('Viewer actions are destroyed.'); texts = { ...defaults, ...next }; update(); },
    setFullscreen(active: boolean): void { if (destroyed) throw new Error('Viewer actions are destroyed.'); fullscreen = active; update(); },
    setLayoutPending(active: boolean): void { if (destroyed) throw new Error('Viewer actions are destroyed.'); pending = active; update(); },
    destroy(): void { if (destroyed) return; destroyed = true; dockRevision++; const old = dock; dock = undefined; try { if (old) removeDock(old); } finally { for (const [button, listener] of listeners) { button.removeEventListener('click', listener); button.remove(); } status.remove(); releaseStyles?.(); } },
  };
}
