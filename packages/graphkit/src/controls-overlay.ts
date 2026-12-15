export interface WorkflowControlBounds { x: number; y: number; width: number; height: number }
export interface WorkflowOverlayControlOptions { bounds: WorkflowControlBounds; zIndex: number; visible?: boolean }
export interface WorkflowControlsOverlay {
  /** Adopt the existing element once; create it before an active pointer capture begins. */
  mount(ownerId: string, key: string, element: HTMLElement, options: WorkflowOverlayControlOptions): void;
  /** Update geometry and visibility without moving or replacing the element. */
  update(ownerId: string, key: string, options: WorkflowOverlayControlOptions): boolean;
  /** Detach the element and restore its original inline pointer-events value. */
  remove(ownerId: string, key: string): boolean;
  destroy(): void;
}

/**
 * Mount interactive controls above graph layers in a scene that already applies the viewport
 * transform. Coordinates are absolute flow coordinates. The caller owns control creation,
 * gesture cancellation, focus fallback choice and updates whenever node geometry changes.
 * A control must be mounted before pointer capture: moving an active captured element is unsafe.
 */
export function createWorkflowControlsOverlay(scene: HTMLElement, options: { focusFallback?: (ownerId: string, key: string) => HTMLElement | null | undefined; /** @internal Shared only by overlays owned by the same canvas. */ controlOwners?: WeakMap<Element, string> } = {}): WorkflowControlsOverlay {
  const doc = scene.ownerDocument; const view = doc.defaultView; if (!view) throw new Error('A browser window is required for controls overlay.');
  const controlOwners = options.controlOwners ?? new WeakMap<Element, string>();
  const root = doc.createElement('div'); root.dataset.workflowControlsOverlay = '';
  Object.assign(root.style, { position: 'absolute', inset: '0', pointerEvents: 'none' }); scene.append(root);
  type Entry = { ownerId: string; key: string; element: HTMLElement; wrapper: HTMLElement; pointer: string; pointerPriority: string };
  const entries = new Map<string, Entry>(); const elements = new WeakMap<HTMLElement, string>(); const removing = new Set<string>(); let disposed = false;
  const keyOf = (ownerId: string, key: string) => JSON.stringify([ownerId, key]);
  const checkKey = (ownerId: string, key: string) => { if (typeof ownerId !== 'string' || !ownerId || typeof key !== 'string' || !key) throw new TypeError('Control owner and key are required.'); };
  const checked = (input: WorkflowOverlayControlOptions) => {
    if (!input || !input.bounds || ![input.bounds.x, input.bounds.y, input.bounds.width, input.bounds.height, input.zIndex].every(Number.isFinite) || input.bounds.width < 0 || input.bounds.height < 0 || !Number.isSafeInteger(input.zIndex) || (input.visible !== undefined && typeof input.visible !== 'boolean')) throw new TypeError('Invalid control overlay geometry, level or visibility.');
    return { bounds: { ...input.bounds }, zIndex: input.zIndex, visible: input.visible ?? true };
  };
  const apply = (entry: Entry, value: ReturnType<typeof checked>) => {
    const { x, y, width, height } = value.bounds;
    Object.assign(entry.wrapper.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, zIndex: String(value.zIndex) });
    entry.wrapper.hidden = !value.visible;
  };
  const activeElement = (element: Element): Element | null => { const tree = element.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const moveFocus = (entry: Entry) => {
    if (!entry.element.contains(activeElement(entry.element))) return;
    const fallback = options.focusFallback?.(entry.ownerId, entry.key);
    if (fallback?.isConnected && !entry.wrapper.contains(fallback)) fallback.focus({ preventScroll: true });
  };
  const remove = (ownerId: string, key: string) => {
    checkKey(ownerId, key); const id = keyOf(ownerId, key); const entry = entries.get(id); if (!entry || removing.has(id)) return false;
    removing.add(id);
    try {
      moveFocus(entry); entries.delete(id); elements.delete(entry.element); controlOwners.delete(entry.wrapper);
      if (entry.pointer) entry.element.style.setProperty('pointer-events', entry.pointer, entry.pointerPriority); else entry.element.style.removeProperty('pointer-events');
      entry.element.remove(); entry.wrapper.remove(); return true;
    } finally { removing.delete(id); }
  };
  return {
    mount(ownerId, key, element, settings) {
      if (disposed) throw new Error('Controls overlay is disposed.'); checkKey(ownerId, key); const value = checked(settings); const id = keyOf(ownerId, key);
      if (!(element instanceof view.HTMLElement) || element.ownerDocument !== doc || element === scene || element.contains(scene) || element.contains(root) || root.contains(element)) throw new TypeError('A compatible control element is required.');
      if (entries.has(id) || elements.has(element)) throw new Error('Control owner and key or element is already mounted.');
      const wrapper = doc.createElement('div'); wrapper.dataset.workflowControlOwner = ownerId; wrapper.dataset.workflowControlKey = key;
      Object.assign(wrapper.style, { position: 'absolute', pointerEvents: 'none' });
      const entry: Entry = { ownerId, key, element, wrapper, pointer: element.style.getPropertyValue('pointer-events'), pointerPriority: element.style.getPropertyPriority('pointer-events') };
      apply(entry, value); const active = activeElement(element); const focused = element.contains(active) && active instanceof view.HTMLElement ? active : null;
      if (focused && !value.visible) moveFocus(entry);
      if (disposed) throw new Error('Controls overlay is disposed.');
      if (entries.has(id) || elements.has(element)) throw new Error('Control owner and key or element is already mounted.');
      root.append(wrapper); wrapper.append(element); element.style.setProperty('pointer-events', 'auto'); entries.set(id, entry); elements.set(element, id); controlOwners.set(wrapper, ownerId);
      if (focused?.isConnected && value.visible && activeElement(focused) !== focused) focused.focus({ preventScroll: true });
    },
    update(ownerId, key, settings) {
      if (disposed) throw new Error('Controls overlay is disposed.'); checkKey(ownerId, key); const value = checked(settings); const entry = entries.get(keyOf(ownerId, key)); if (!entry) return false;
      if (!value.visible) moveFocus(entry);
      if (entries.get(keyOf(ownerId, key)) !== entry || disposed) return false;
      apply(entry, value); return true;
    },
    remove(ownerId, key) { if (disposed) return false; return remove(ownerId, key); },
    destroy() {
      if (disposed) return;
      disposed = true;
      let failure: unknown;
      for (const entry of [...entries.values()]) {
        try { remove(entry.ownerId, entry.key); } catch (error) {
          failure ??= error;
          entries.delete(keyOf(entry.ownerId, entry.key)); elements.delete(entry.element); controlOwners.delete(entry.wrapper);
          if (entry.pointer) entry.element.style.setProperty('pointer-events', entry.pointer, entry.pointerPriority); else entry.element.style.removeProperty('pointer-events');
          entry.element.remove(); entry.wrapper.remove();
        }
      }
      root.remove();
      if (failure) throw failure;
    },
  };
}
