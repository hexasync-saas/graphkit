import { matchesWorkflowControl, closestWorkflowControl, isWorkflowEdgeHitForRoot, getWorkflowEdgeResolver } from './interactive-roles.js';
import type { WorkflowCanvas } from './canvas.js';

export const WORKFLOW_NODE_MIME = 'application/x-graphkit-node+json';
export type WorkflowContextTarget = { kind: 'node'; id: string } | { kind: 'edge'; id: string } | { kind: 'selection'; ids: string[]; edgeIds?: string[] } | { kind: 'pane' };
export interface WorkflowMenuAction { id: string; label: string; disabled?: boolean; run(target: WorkflowContextTarget): void | Promise<void> }
export interface WorkflowExternalNode { version: 1; type: string; data?: unknown }
export type WorkflowExternalDropOutcome = 'committed' | 'proposed' | 'cancelled';
export interface WorkflowEditorInteractions {
  openMenu(target: WorkflowContextTarget, anchor?: { x: number; y: number }): void;
  drop(payload: unknown, screenPoint: { x: number; y: number }, edgeId?: string): Promise<WorkflowExternalDropOutcome>;
  /** Bind a palette element for touch dragging; mouse and pen remain host-owned. */
  bindTouchSource(source: HTMLElement, options: { payload(): unknown; threshold?: number; onPreview?(point: { x: number; y: number } | null): void }): () => void;
  destroy(): void;
}

const menuStyles = new WeakMap<Node, {style:HTMLStyleElement;users:number}>();
// Event paths hide closed-shadow descendants from ancestor listeners. Sharing
// ownership between installed controls preserves native propagation while the
// innermost control handles its own interaction.
const interactionOwners = new WeakMap<Event, { root: HTMLElement; generation: number }>();
const interactionGenerations = new WeakMap<Event, number>();
const touchOwners = new WeakMap<Event, HTMLElement>();
const touchDispatchOwners = new WeakMap<Event, HTMLElement>();
type PendingPointerDrop = { generation: number; owner?: { root: HTMLElement; edgeId?: string; blocked: boolean } };
const pendingPointerDrops = new WeakMap<Event, Set<PendingPointerDrop>>();
const pointerDropGenerations = new WeakMap<Event, number>();
const pointerDropDocuments = new WeakMap<Document, { users: number; mark: (event: Event) => void }>();
const touchSources = new WeakMap<HTMLElement, { users: number; value: string; priority: string; bindings: Map<HTMLElement, Set<symbol>> }>();
function acquireTouchSource(source: HTMLElement, root: HTMLElement): { isLeader(): boolean; release(): void } {
  let entry = touchSources.get(source);
  if (!entry) { entry = { users: 0, value: source.style.getPropertyValue('touch-action'), priority: source.style.getPropertyPriority('touch-action'), bindings: new Map() }; source.style.setProperty('touch-action', 'none', 'important'); touchSources.set(source, entry); }
  const token = Symbol('touch source binding'); let group = entry.bindings.get(root); if (!group) { group = new Set(); entry.bindings.set(root, group); } group.add(token);
  entry.users++; const owned = entry; const ownedGroup = group; let released = false;
  return { isLeader: () => !released && ownedGroup.values().next().value === token, release: () => { if (released) return; released = true; ownedGroup.delete(token); if (!ownedGroup.size) owned.bindings.delete(root); if (--owned.users !== 0) return; touchSources.delete(source); if (source.style.getPropertyValue('touch-action') === 'none' && source.style.getPropertyPriority('touch-action') === 'important') { if (owned.value) source.style.setProperty('touch-action', owned.value, owned.priority); else source.style.removeProperty('touch-action'); } } };
}
function acquirePointerDropDocument(doc: Document): () => void {
  let entry = pointerDropDocuments.get(doc);
  if (!entry) { const mark = (event: Event) => { pointerDropGenerations.set(event, (pointerDropGenerations.get(event) ?? 0) + 1); }; entry = { users: 0, mark }; pointerDropDocuments.set(doc, entry); doc.addEventListener('pointerup', mark, true); }
  entry.users++; const owned = entry; let released = false;
  return () => { if (released) return; released = true; if (--owned.users === 0) { doc.removeEventListener('pointerup', owned.mark, true); pointerDropDocuments.delete(doc); } };
}
function rememberInteraction(event: Event, root: HTMLElement): void {
  if (!interactionOwners.has(event)) queueMicrotask(() => { interactionOwners.delete(event); interactionGenerations.delete(event); });
  interactionOwners.set(event, { root, generation: interactionGenerations.get(event) ?? 0 });
}
function acquireEditorMenuStyles(host: HTMLElement): () => void {
  const tree=host.getRootNode(); const parent=tree.nodeType===9 ? (tree as Document).head : tree.nodeType===11 ? tree : host;
  let entry=menuStyles.get(parent);
  if (!entry) {
    const style=host.ownerDocument.createElement('style');style.dataset.workflowEditorMenuStyle='';
    style.textContent='[data-workflow-editor-menu]>[role=menuitem]{box-sizing:border-box;min-width:var(--bh-size-target-minimum,1.5rem);min-height:var(--bh-size-control-default,2rem)}@media(any-pointer:coarse){[data-workflow-editor-menu]>[role=menuitem]{min-width:max(44px,var(--bh-size-target-touch,2.75rem));min-height:max(44px,var(--bh-size-target-touch,2.75rem))}}';
    parent.appendChild(style);entry={style,users:0};menuStyles.set(parent,entry);
  }
  entry.users++;const owned=entry;let released=false;
  return () => {if(released)return;released=true;if(--owned.users===0){owned.style.remove();menuStyles.delete(parent);}};
}

/** Install host-provided context actions and typed external drops without owning graph mutations. */
export function installWorkflowEditorInteractions(options: {
  root: HTMLElement; canvas: Pick<WorkflowCanvas, 'getSelectedNodes' | 'screenToFlowPosition'> & Partial<Pick<WorkflowCanvas, 'getSelectedEdges' | 'getInternalNode'>>;
  actions(target: WorkflowContextTarget): readonly WorkflowMenuAction[];
  onDrop(payload: WorkflowExternalNode, position: { x: number; y: number }, edgeId?: string): WorkflowExternalDropOutcome | Promise<WorkflowExternalDropOutcome>;
  onError(error: unknown): void;
}): WorkflowEditorInteractions {
  const { root, canvas } = options; const doc = root.ownerDocument; const view = doc.defaultView;
  if (!view || !root.isConnected) throw new Error('A mounted canvas root is required.');
  const releaseStyles=acquireEditorMenuStyles(root);
  const releasePointerDocument = acquirePointerDropDocument(doc);
  let destroyed = false; let menuRevision = 0; let menu: HTMLElement | undefined; let restoreFocus: HTMLElement | undefined; let shadowRoots: ShadowRoot[] = [];
  const activeElement = (): Element | null => { let tree = root.getRootNode(); while (tree.nodeType === 11 && 'host' in tree) { const shadow = tree as ShadowRoot; if (shadow.activeElement) return shadow.activeElement; tree = shadow.host.getRootNode(); } return doc.activeElement; };
  const close = (restore = false, invalidate = true) => { if (invalidate) menuRevision++; for (const shadow of shadowRoots) shadow.removeEventListener('pointerdown', outside); shadowRoots = []; menu?.remove(); menu = undefined; const target = restoreFocus; restoreFocus = undefined; if (restore && target?.isConnected) target.focus({ preventScroll: true }); };
  const targetFrom = (element: Element | null): WorkflowContextTarget => {
    const selectedNodes = canvas.getSelectedNodes(); const selectedEdges = canvas.getSelectedEdges?.() ?? [];
    const selection = (): WorkflowContextTarget => ({ kind: 'selection', ids: selectedNodes.map((item) => item.id), ...(selectedEdges.length ? { edgeIds: selectedEdges.map((item) => item.id) } : {}) });
    const owner = element?.closest<HTMLElement>('[data-workflow-control-owner]');
    const edgeToolbar = element?.closest('[data-workflow-edge-toolbar]');
    if (owner && edgeToolbar && root.contains(owner) && owner.contains(edgeToolbar)) {
      const id = owner.dataset.workflowControlOwner;
      if (id) return selectedNodes.length + selectedEdges.length > 1 && selectedEdges.some(item => item.id === id) ? selection() : { kind: 'edge', id };
    }
    const node = element?.closest<HTMLElement>('[data-node-id]');
    const ownerId = owner && root.contains(owner) ? owner.dataset.workflowControlOwner : undefined;
    const ownerExists = ownerId && (canvas.getInternalNode ? !!canvas.getInternalNode(ownerId) : [...root.querySelectorAll<HTMLElement>('[data-node-id]')].some(item => item.dataset.nodeId === ownerId));
    const id = ownerExists ? ownerId : node && root.contains(node) ? node.dataset.nodeId : undefined;
    if (id) {
      return selectedNodes.length + selectedEdges.length > 1 && selectedNodes.some((item) => item.id === id) ? selection() : { kind: 'node', id };
    }
    const edge = element?.closest<SVGElement>('[data-edge-hit], [data-edge-id], [data-edge-label], [data-edge-label-background], [data-renderer-edge], [data-renderer-edge-label]');
    if (edge && root.contains(edge)) {
      const id = edge.dataset.edgeHit ?? edge.dataset.edgeId ?? edge.dataset.edgeLabel ?? edge.dataset.edgeLabelBackground ?? edge.dataset.rendererEdge ?? edge.dataset.rendererEdgeLabel!;
      return selectedNodes.length + selectedEdges.length > 1 && selectedEdges.some((item) => item.id === id) ? selection() : { kind: 'edge', id };
    }
    return { kind: 'pane' };
  };
  const openMenu = (target: WorkflowContextTarget, anchor?: { x: number; y: number }, isCurrent: () => boolean = () => true) => {
    if (destroyed) throw new Error('Editor interactions are disposed.');
    const attempt = ++menuRevision; close(true, false);
    if (destroyed || attempt !== menuRevision || !isCurrent()) return;
    let actions: readonly WorkflowMenuAction[];
    try { actions = options.actions(target); } catch (error) { options.onError(error); return; }
    if (destroyed || attempt !== menuRevision || !isCurrent() || !actions.length) return;
    const active = activeElement(); restoreFocus = active instanceof view.HTMLElement ? active : root;
    const popup = doc.createElement('div'); popup.dataset.workflowNoKeys = ''; popup.dataset.workflowEditorMenu = ''; popup.setAttribute('role', 'menu'); popup.setAttribute('aria-label', 'Workflow actions');
    const supportsPopover = typeof popup.showPopover === 'function' && typeof popup.hidePopover === 'function'; if (supportsPopover) popup.setAttribute('popover', 'manual');
    Object.assign(popup.style, { position: 'fixed', left: `${anchor?.x ?? root.getBoundingClientRect().left}px`, top: `${anchor?.y ?? root.getBoundingClientRect().top}px`, zIndex: 'var(--bh-z-index-overlay)', margin: '0', inset: 'auto', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--bh-color-surface-overlay)', borderRadius: 'var(--bh-radius-overlay)', padding: 'var(--bh-space-overlay)', boxShadow: 'var(--bh-elevation-shadow-overlay)' });
    const buttons: HTMLButtonElement[] = [];
    for (const action of actions) {
      const button = doc.createElement('button'); button.type = 'button'; button.setAttribute('role', 'menuitem'); button.tabIndex = -1; button.textContent = action.label;
      if (action.disabled) button.setAttribute('aria-disabled', 'true');
      Object.assign(button.style, { display: 'block', width: '100%', background: 'transparent', color: action.disabled ? 'var(--bh-color-text-disabled)' : 'var(--bh-color-text)', border: '0', textAlign: 'left', paddingInline: 'var(--bh-space-100)' });
      button.addEventListener('focus', () => { button.style.outline = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus)'; button.style.outlineOffset = 'var(--bh-state-focus-offset)'; });
      button.addEventListener('blur', () => { button.style.outline = ''; button.style.outlineOffset = ''; });
      button.addEventListener('click', () => {
        if (action.disabled) return;
        const previous = restoreFocus;
        close(true);
        const restoreAfterRemoval = () => { if (!destroyed && previous && !previous.isConnected && (activeElement() === doc.body || activeElement() === null) && root.isConnected) root.focus(); };
        try {
          Promise.resolve(action.run(target)).then(restoreAfterRemoval, (error: unknown) => { restoreAfterRemoval(); if (!destroyed) options.onError(error); });
        } catch (error) { restoreAfterRemoval(); if (!destroyed) options.onError(error); }
      });
      popup.append(button); buttons.push(button);
    }
    popup.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || typeof event.key !== 'string') return;
      if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
      if (event.key === 'Tab') { close(true); return; }
      const enabled = buttons.filter((button) => button.getAttribute('aria-disabled') !== 'true'); if (!enabled.length) return;
      const current = enabled.indexOf(activeElement() as HTMLButtonElement); let next = -1;
      if (event.key === 'ArrowDown') next = (current + 1) % enabled.length;
      else if (event.key === 'ArrowUp') next = (current - 1 + enabled.length) % enabled.length;
      else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = enabled.length - 1;
      else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) { const text = event.key.toLocaleLowerCase(); for (let offset = 1; offset <= enabled.length; offset++) { const i = (current + offset) % enabled.length; if (enabled[i]!.textContent?.trim().toLocaleLowerCase().startsWith(text)) { next = i; break; } } }
      if (next >= 0) { event.preventDefault(); enabled[next]!.focus(); }
    });
    if (destroyed || attempt !== menuRevision || !isCurrent()) return;
    root.append(popup); menu = popup; let native = false;
    if (supportsPopover) { try { popup.showPopover(); native = true; } catch { popup.removeAttribute('popover'); } }
    if (menu === popup && !isCurrent()) { close(); return; }
    if (destroyed || attempt !== menuRevision || menu !== popup) { popup.remove(); return; }
    let tree = root.getRootNode(); while (tree.nodeType === 11 && 'host' in tree) { const shadow = tree as ShadowRoot; shadowRoots.push(shadow); shadow.addEventListener('pointerdown', outside); tree = shadow.host.getRootNode(); }
    const surface = native ? null : root.getBoundingClientRect(); const scaleX = surface && root.offsetWidth ? surface.width / root.offsetWidth : 1; const scaleY = surface && root.offsetHeight ? surface.height / root.offsetHeight : 1;
    const left = surface?.left ?? 0; const top = surface?.top ?? 0; const width = surface?.width || view.innerWidth; const height = surface?.height || view.innerHeight;
    popup.style.position = native ? 'fixed' : 'absolute'; popup.style.maxWidth = `${width / (scaleX || 1)}px`; popup.style.maxHeight = `${height / (scaleY || 1)}px`;
    const rect = popup.getBoundingClientRect(); const desiredX = anchor?.x ?? left; const desiredY = anchor?.y ?? top;
    popup.style.left = `${(Math.max(left, Math.min(desiredX, left + width - rect.width)) - left) / (scaleX || 1) + (native ? 0 : root.scrollLeft)}px`;
    popup.style.top = `${(Math.max(top, Math.min(desiredY, top + height - rect.height)) - top) / (scaleY || 1) + (native ? 0 : root.scrollTop)}px`;
    (buttons.find((button) => button.getAttribute('aria-disabled') !== 'true') ?? buttons[0])?.focus();
  };
  const targetElement = (target: EventTarget | null) => target instanceof view.Element ? target : null;
  const belongsToRoot = (element: Element | null) => !root.classList.contains('graphkit-canvas') || element?.closest('.graphkit-canvas') === root;
  const isEditable = (element: Element | null) => {
    for (let current = element; current; current = current.parentElement) {
      const value = current.getAttribute('contenteditable')?.toLowerCase();
      if (value === '' || value === 'true' || value === 'plaintext-only') return true;
      if (value === 'false') return false;
    }
    return false;
  };
  const nativeContext = (element: Element | null) => !!element?.closest('input,textarea,select,option,a[href]') || isEditable(element);
  const pathMatches = (event: Event, predicate: (element: Element) => boolean) => {
    const path = event.composedPath(); const index = path.indexOf(root);
    return index >= 0 && path.slice(0, index + 1).some(item => item instanceof view.Element && predicate(item));
  };
  const hasNativeContext = (event: Event, element: Element | null) => {
    const path = event.composedPath(); const index = path.indexOf(root);
    if (index < 0) return nativeContext(element);
    let editable: boolean | undefined;
    for (const item of path.slice(0, index + 1)) if (item instanceof view.Element) {
      if (item.matches('input,textarea,select,option,a[href]')) return true;
      if (editable === undefined) {
        const value = item.getAttribute('contenteditable')?.toLowerCase();
        if (value === '' || value === 'true' || value === 'plaintext-only') editable = true;
        else if (value === 'false') editable = false;
      }
    }
    return editable ?? isEditable(root.parentElement);
  };
  const eventTarget = (event: Event) => { const path = event.composedPath(); const end = path.indexOf(root); if (end < 0) return targetElement(event.target); return path.slice(0, end + 1).find(item => item instanceof view.Element && item.matches('[data-workflow-edge-toolbar], [data-workflow-control-owner], [data-node-id], [data-edge-hit], [data-edge-id], [data-edge-label], [data-edge-label-background], [data-renderer-edge], [data-renderer-edge-label]')) as Element | undefined ?? targetElement(event.target); };
  const ownsEvent = (event: Event) => { const path = event.composedPath(); const end = path.indexOf(root); return end >= 0 && !path.slice(0, end).some(item => item instanceof view.Element && item.classList.contains('graphkit-canvas')); };
  const markDispatch = (event: Event) => { interactionGenerations.set(event, (interactionGenerations.get(event) ?? 0) + 1); };
  const claimBubblingEvent = (event: Event) => { if (!ownsEvent(event) || interactionOwners.get(event)?.generation === interactionGenerations.get(event)) return false; rememberInteraction(event, root); return true; };
  const interactiveEdgeLabel = (event: Event) => {
    const path = event.composedPath(); const end = path.indexOf(root); if (end < 0) return false;
    let interactive = false;
    for (const item of path.slice(0, end)) if (item instanceof view.Element) {
      if (item.hasAttribute('data-renderer-edge-label') || item.hasAttribute('data-workflow-edge-toolbar')) return interactive;
      if (matchesWorkflowControl(item, `button,input,select,textarea,a[href],summary,[contenteditable]:not([contenteditable="false"]),[data-no-drag]`)) interactive = true;
    }
    return false;
  };
  const interactiveDrop = (event: Event) => hasNativeContext(event, eventTarget(event)) || pathMatches(event, item => !isWorkflowEdgeHitForRoot(item, root) && matchesWorkflowControl(item, 'button,select,option,summary,[data-no-drag]'));
  const edgeAtEvent = (event: Event) => {
    const resolve = getWorkflowEdgeResolver(root);
    if (resolve) {
      for (const item of event.composedPath()) {
        if (item === root) break;
        if (item instanceof view.Element) { const id = resolve(item); if (id !== undefined) return id; }
      }
      return undefined;
    }
    const edge = eventTarget(event)?.closest<SVGElement>('[data-edge-hit], [data-edge-id], [data-edge-label], [data-edge-label-background], [data-renderer-edge], [data-renderer-edge-label]');
    return edge && root.contains(edge) ? edge.dataset.edgeHit ?? edge.dataset.edgeId ?? edge.dataset.edgeLabel ?? edge.dataset.edgeLabelBackground ?? edge.dataset.rendererEdge ?? edge.dataset.rendererEdgeLabel : undefined;
  };
  // Capture runs outer-to-inner, including inside closed roots. The innermost
  // installed editor owns the real pointerup without stopping propagation.
  const capturePointerDrop = (event: PointerEvent) => { const pending = pendingPointerDrops.get(event); if (!pending) return; const generation = pointerDropGenerations.get(event); const owner = { root, edgeId: edgeAtEvent(event), blocked: interactiveDrop(event) || interactiveEdgeLabel(event) }; for (const item of pending) if (item.generation === generation) item.owner = owner; };
  const context = (event: MouseEvent) => { if (event.defaultPrevented || !claimBubblingEvent(event)) return; const element = eventTarget(event); if (!belongsToRoot(element) || hasNativeContext(event, element) || interactiveEdgeLabel(event)) return; event.preventDefault(); openMenu(targetFrom(element), { x: event.clientX, y: event.clientY }); };
  const keydown = (event: KeyboardEvent) => { if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return; if (!claimBubblingEvent(event)) return; const element = eventTarget(event); if (!belongsToRoot(element) || hasNativeContext(event, element) || interactiveEdgeLabel(event)) return; event.preventDefault(); event.stopPropagation(); const box = element?.getBoundingClientRect() ?? root.getBoundingClientRect(); openMenu(targetFrom(element), { x: box.left, y: box.bottom }); };
  const outside = (event: Event) => { if (!menu) return; const path = event.composedPath(); if (path.includes(menu) || shadowRoots.some(shadow => path.includes(shadow.host) && !path.includes(shadow))) return; close(); };
  const parse = (payload: unknown): WorkflowExternalNode => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new TypeError('External node must be an object.');
    const value = payload as Record<string, unknown>;
    if (value.version !== 1 || typeof value.type !== 'string' || !value.type.trim()) throw new TypeError('External node requires version 1 and a nonempty type.');
    return { version: 1, type: value.type, ...(Object.hasOwn(value, 'data') ? { data: value.data } : {}) };
  };
  const drop = async (payload: unknown, point: { x: number; y: number }, edgeId?: string) => {
    if (destroyed) throw new Error('Editor interactions are disposed.');
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Invalid screen drop coordinates.');
    const position = canvas.screenToFlowPosition(point); const node = parse(payload);
    const result = await (edgeId === undefined ? options.onDrop(node, position) : options.onDrop(node, position, edgeId));
    if (!['committed', 'proposed', 'cancelled'].includes(result)) throw new TypeError('Invalid external drop outcome.');
    return result;
  };
  let hold: { timer: number; x: number; y: number; pointerId: number; event: PointerEvent } | undefined;
  const activeTouches = new Map<number, object>();
  let holdGeneration = 0;
  const cancelHold = () => { holdGeneration++; if (hold) { view.clearTimeout(hold.timer); if (touchOwners.get(hold.event) === root) touchOwners.delete(hold.event); } hold = undefined; };
  const holdStart = (event: PointerEvent) => {
    if (event.defaultPrevented || event.pointerType !== 'touch' || typeof event.pointerId !== 'number' || !ownsEvent(event)) return;
    touchDispatchOwners.set(event, root);
    const pointerId = event.pointerId;
    const otherActive = activeTouches.size > (activeTouches.has(pointerId) ? 1 : 0);
    const lease = {};
    activeTouches.set(pointerId, lease);
    queueMicrotask(() => {
      if ((event.defaultPrevented || touchDispatchOwners.get(event) !== root) && activeTouches.get(pointerId) === lease) activeTouches.delete(pointerId);
    });
    if (hold && event.pointerId !== hold.pointerId) {
      // A second contact in this canvas may become a pinch. Let nested editors
      // claim the event and hosts cancel it before invalidating this hold.
      const pending = hold;
      queueMicrotask(() => {
        if (!destroyed && hold === pending && touchDispatchOwners.get(event) === root && !event.defaultPrevented) cancelHold();
      });
      return;
    }
    if (otherActive) return;
    cancelHold();
    const generation = holdGeneration;
    touchOwners.set(event, root);
    const element = eventTarget(event);
    const toolbar = element?.closest('[data-workflow-edge-toolbar]');
    const toolbarOwner = toolbar?.closest<HTMLElement>('[data-workflow-control-owner]');
    const toolbarOwnerId = toolbarOwner?.dataset.workflowControlOwner;
    const toolbarIsCurrent = () => !toolbar || !!toolbarOwner && root.contains(toolbarOwner) && toolbar.closest('[data-workflow-control-owner]') === toolbarOwner && toolbarOwner.dataset.workflowControlOwner === toolbarOwnerId && !!element && toolbar.contains(element);
    const interactive = (item: Element) => !!closestWorkflowControl(item, `button,select,option,summary,[data-no-drag]`);
    if (hasNativeContext(event, element) || (element && interactive(element)) || pathMatches(event, interactive)) { touchOwners.delete(event); return; }
    const x = event.clientX; const y = event.clientY;
    hold = { x, y, pointerId, event, timer: view.setTimeout(() => {
      hold = undefined;
      if (destroyed || touchOwners.get(event) !== root) return;
      if (event.defaultPrevented) { touchOwners.delete(event); return; }
      const validTarget = toolbarIsCurrent();
      touchOwners.delete(event);
      // The canvas has already received pointerdown and may own an active gesture.
      const cancellation = new view.Event('pointercancel', { bubbles: true });
      Object.defineProperty(cancellation, 'pointerId', { value: pointerId });
      root.dispatchEvent(cancellation);
      if (destroyed || generation !== holdGeneration || !validTarget || !toolbarIsCurrent()) return;
      const target = targetFrom(element);
      if (destroyed || generation !== holdGeneration || !toolbarIsCurrent()) return;
      openMenu(target, { x, y }, () => generation === holdGeneration && toolbarIsCurrent());
    }, 600) };
  };
  const holdMove = (event: PointerEvent) => { if (hold && hold.pointerId === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 8) cancelHold(); };
  const clearTouch = (event: PointerEvent) => { if (typeof event.pointerId === 'number') activeTouches.delete(event.pointerId); };
  const holdEnd = (event: PointerEvent) => { if (hold && hold.pointerId === event.pointerId) cancelHold(); };
  const clearTouchesOnBlur = () => { activeTouches.clear(); cancelHold(); };
  const dragover = (event: DragEvent) => { if (!event.defaultPrevented && claimBubblingEvent(event) && !interactiveDrop(event) && !interactiveEdgeLabel(event) && event.dataTransfer?.types.includes(WORKFLOW_NODE_MIME)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } };
  const ondrop = (event: DragEvent) => { if (event.defaultPrevented || !claimBubblingEvent(event) || interactiveDrop(event) || interactiveEdgeLabel(event) || !event.dataTransfer?.types.includes(WORKFLOW_NODE_MIME)) return; event.preventDefault(); try { const raw = event.dataTransfer.getData(WORKFLOW_NODE_MIME); if (!raw) throw new TypeError('Unsupported or empty external node data.'); void drop(JSON.parse(raw) as unknown, { x: event.clientX, y: event.clientY }, edgeAtEvent(event)).catch((error: unknown) => { if (!destroyed) options.onError(error); }); } catch (error) { if (!destroyed) options.onError(error); } };
  const touchBindings = new Set<() => void>();
  const bindTouchSource: WorkflowEditorInteractions['bindTouchSource'] = (source, config) => {
    if (destroyed) throw new Error('Editor interactions are disposed.');
    if (!(source instanceof view.HTMLElement) || source.ownerDocument !== doc || !source.isConnected || !config || typeof config.payload !== 'function' || (config.onPreview !== undefined && typeof config.onPreview !== 'function') || (config.threshold !== undefined && (!Number.isFinite(config.threshold) || config.threshold < 0))) throw new TypeError('Invalid touch drag source.');
    const sourceLease = acquireTouchSource(source, root);
    let disposed = false; let generation = 0;
    let active: { id: number; x: number; y: number; moved: boolean; released: boolean; downEvent: PointerEvent } | undefined;
    let observer: MutationObserver | undefined;
    const stop = () => { doc.removeEventListener('pointermove', move, true); doc.removeEventListener('pointerup', up, true); doc.removeEventListener('pointercancel', cancelEvent, true); doc.removeEventListener('pointerdown', otherPointer, true); view.removeEventListener('blur', cancel); source.removeEventListener('lostpointercapture', lost); observer?.disconnect(); observer = undefined; active = undefined; };
    const preview = (point: { x: number; y: number } | null) => { try { config.onPreview?.(point); return true; } catch (error) { options.onError(error); return false; } };
    const cancel = () => { const moved = active?.moved; generation++; stop(); if (moved) preview(null); };
    const cancelEvent = (event: PointerEvent) => { if (active?.id === event.pointerId) cancel(); };
    const otherPointer = (event: PointerEvent) => { if (active && active.id !== event.pointerId) cancel(); };
    const lost = (event: PointerEvent) => { if (active?.id === event.pointerId && !active.released) cancel(); };
    const move = (event: PointerEvent) => {
      const state = active; if (!state || state.id !== event.pointerId) return;
      if (state.downEvent.defaultPrevented) { cancel(); return; }
      if (!source.isConnected || !root.isConnected) { cancel(); return; }
      if (!state.moved && Math.hypot(event.clientX - state.x, event.clientY - state.y) < (config.threshold ?? 5)) return;
      if (!state.moved) {
        state.moved = true; state.released = true;
        try { if (source.hasPointerCapture?.(state.id)) source.releasePointerCapture(state.id); }
        catch (error) { cancel(); options.onError(error); return; }
      }
      try { if (!preview({ x: event.clientX, y: event.clientY }) && active === state) cancel(); }
      catch (error) { if (active === state) { generation++; stop(); } throw error; }
    };
    const up = (event: PointerEvent) => {
      const state = active; if (!state || state.id !== event.pointerId) return;
      if (state.downEvent.defaultPrevented) { cancel(); return; }
      const current = generation; const point = { x: event.clientX, y: event.clientY }; const moved = state.moved;
      stop();
      if (!moved) return;
      const pending: PendingPointerDrop = { generation: pointerDropGenerations.get(event) ?? 0 }; let pendingSet = pendingPointerDrops.get(event); if (!pendingSet) { pendingSet = new Set(); pendingPointerDrops.set(event, pendingSet); } pendingSet.add(pending);
      view.setTimeout(() => {
        const owner = pending.owner; pendingSet.delete(pending); if (!pendingSet.size && pendingPointerDrops.get(event) === pendingSet) pendingPointerDrops.delete(event);
        if (disposed || destroyed || generation !== current) return;
        if (!preview(null) || disposed || destroyed || generation !== current || event.defaultPrevented || !source.isConnected || !root.isConnected || owner?.root !== root || owner.blocked) return;
        try { const value = config.payload(); if (disposed || destroyed || generation !== current || !source.isConnected || !root.isConnected) return; void drop(value, point, owner.edgeId).catch(error => { if (!disposed && !destroyed) options.onError(error); }); }
        catch (error) { if (!disposed && !destroyed) options.onError(error); }
      }, 0);
    };
    const down = (event: PointerEvent) => {
      if (disposed || destroyed || event.defaultPrevented || !sourceLease.isLeader() || event.pointerType !== 'touch' || typeof event.pointerId !== 'number' || event.isPrimary === false || active) return;
      active = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, released: false, downEvent: event }; generation++;
      doc.addEventListener('pointermove', move, true); doc.addEventListener('pointerup', up, true); doc.addEventListener('pointercancel', cancelEvent, true); doc.addEventListener('pointerdown', otherPointer, true); view.addEventListener('blur', cancel); source.addEventListener('lostpointercapture', lost);
      observer = new view.MutationObserver(() => { if (!source.isConnected || !root.isConnected) cancel(); }); observer.observe(doc, { childList: true, subtree: true });
      for (const tree of [source.getRootNode(), root.getRootNode()]) if (tree !== doc) observer.observe(tree, { childList: true, subtree: true });
    };
    const dispose = () => { if (disposed) return; disposed = true; try { cancel(); } finally { source.removeEventListener('pointerdown', down); sourceLease.release(); touchBindings.delete(dispose); } };
    source.addEventListener('pointerdown', down); touchBindings.add(dispose); return dispose;
  };
  root.addEventListener('pointerdown', holdStart, true); doc.addEventListener('pointermove', holdMove, true); doc.addEventListener('pointerup', clearTouch, true); doc.addEventListener('pointercancel', clearTouch, true); doc.addEventListener('pointerup', holdEnd, true); doc.addEventListener('pointercancel', holdEnd, true); view.addEventListener('blur', clearTouchesOnBlur);
  for (const type of ['contextmenu', 'keydown', 'dragover', 'drop']) root.addEventListener(type, markDispatch, true);
  root.addEventListener('contextmenu', context); root.addEventListener('keydown', keydown); root.addEventListener('dragover', dragover); root.addEventListener('drop', ondrop); root.addEventListener('pointerup', capturePointerDrop, true); doc.addEventListener('pointerdown', outside);
  return { openMenu, drop, bindTouchSource, destroy() { if (destroyed) return; destroyed = true; const failures: unknown[] = []; for (const dispose of [...touchBindings]) try { dispose(); } catch (error) { failures.push(error); } try { cancelHold(); activeTouches.clear(); close(); } catch (error) { failures.push(error); } root.removeEventListener('pointerdown', holdStart, true); root.removeEventListener('pointerup', capturePointerDrop, true); doc.removeEventListener('pointermove', holdMove, true); doc.removeEventListener('pointerup', clearTouch, true); doc.removeEventListener('pointercancel', clearTouch, true); doc.removeEventListener('pointerup', holdEnd, true); doc.removeEventListener('pointercancel', holdEnd, true); view.removeEventListener('blur', clearTouchesOnBlur); for (const type of ['contextmenu', 'keydown', 'dragover', 'drop']) root.removeEventListener(type, markDispatch, true); root.removeEventListener('contextmenu', context); root.removeEventListener('keydown', keydown); root.removeEventListener('dragover', dragover); root.removeEventListener('drop', ondrop); doc.removeEventListener('pointerdown', outside); releasePointerDocument(); releaseStyles(); if (failures.length === 1) throw failures[0]; if (failures.length) throw new AggregateError(failures, 'Editor interaction cleanup failed.'); } };
}
