import { matchesWorkflowControl, closestWorkflowControl } from './interactive-roles.js';
/** Ordered actions: when bindings collide, the first action wins. */
export const WORKFLOW_KEY_ACTIONS = ['next', 'previous', 'prevSibling', 'nextSibling', 'open', 'toggleGroup', 'clear', 'delete', 'find', 'help', 'zoomIn', 'zoomOut', 'resetView', 'fit', 'legend', 'traceIn', 'traceOut', 'traceBoth', 'depthDown', 'depthUp', 'depthAll', 'moveUp', 'moveDown', 'moveLeft', 'moveRight'] as const;
export type WorkflowKeyAction = typeof WORKFLOW_KEY_ACTIONS[number];
export type WorkflowKeyBinding = string | readonly string[] | null;
export type WorkflowKeymap = Partial<Record<WorkflowKeyAction, WorkflowKeyBinding>>;
export const WORKFLOW_DEFAULT_KEYS: Readonly<Record<WorkflowKeyAction, WorkflowKeyBinding>> = Object.freeze({
  next: 'arrowdown', previous: 'arrowup', prevSibling: 'arrowleft', nextSibling: 'arrowright', open: 'enter', toggleGroup: 'shift+enter', clear: 'escape', delete: 'delete', find: '/', help: '?', zoomIn: Object.freeze(['+', '=']), zoomOut: '-', resetView: '0', fit: '1', legend: 'l', traceIn: 'i', traceOut: 'o', traceBoth: 'b', depthDown: '[', depthUp: ']', depthAll: 'a', moveUp: 'shift+arrowup', moveDown: 'shift+arrowdown', moveLeft: 'shift+arrowleft', moveRight: 'shift+arrowright',
});

type KeyInput = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>;
/** Match KeyboardEvent.key and exact modifiers. `mod` accepts Ctrl or Meta; `ctrl`/`control` and `meta`/`cmd` are aliases; `space` names the space key. */
export function workflowShortcutMatches(event: KeyInput, shortcut: string): boolean {
  const text = shortcut.toLowerCase(); const plus = text.endsWith('+');
  const parts = (plus ? text.slice(0, -1) : text).split('+');
  const key = plus ? '+' : parts.pop(); const modifiers = parts.filter(Boolean).map(part => part === 'control' ? 'ctrl' : part === 'cmd' ? 'meta' : part);
  if (!key || modifiers.some(part => !['mod', 'ctrl', 'meta', 'alt', 'shift'].includes(part))) return false;
  if (typeof event.key !== 'string' || event.key.toLowerCase() !== (key === 'space' ? ' ' : key)) return false;
  const mod = modifiers.includes('mod'); const ctrl = modifiers.includes('ctrl'); const meta = modifiers.includes('meta');
  if ((ctrl && !event.ctrlKey) || (meta && !event.metaKey) || (mod && !event.ctrlKey && !event.metaKey)) return false;
  if ((event.ctrlKey && !ctrl && !mod) || (event.metaKey && !meta && !mod) || event.altKey !== modifiers.includes('alt')) return false;
  const symbol = /^[^\p{L}\p{N}\s]$/u.test(key);
  return modifiers.includes('shift') ? event.shiftKey : !event.shiftKey || symbol;
}

function resolvedKeys(keys: WorkflowKeymap): Readonly<Record<WorkflowKeyAction, readonly string[]>> {
  const result = {} as Record<WorkflowKeyAction, readonly string[]>;
  for (const action of WORKFLOW_KEY_ACTIONS) {
    const binding = keys[action] === undefined ? WORKFLOW_DEFAULT_KEYS[action] : keys[action];
    result[action] = Object.freeze(binding == null ? [] : typeof binding === 'string' ? [binding] : [...binding]);
  }
  return Object.freeze(result);
}

/** Browser navigation and browser-level commands stay with the browser even when explicitly mapped. */
export function isWorkflowBrowserShortcut(event: KeyboardEvent): boolean {
  if (typeof event.key !== 'string') return false;
  const key = event.key.toLowerCase();
  if (!event.ctrlKey && !event.metaKey && !event.altKey && ((!event.shiftKey && ['f1', 'f3', 'f5', 'f6', 'f7', 'f10', 'f11', 'f12'].includes(key)) || (event.shiftKey && ['f3', 'f5', 'f6'].includes(key)))) return true;
  if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && key === 'f6') return true;
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (key === 'arrowleft' || key === 'arrowright')) return true;
  if (event.ctrlKey === event.metaKey) return false;
  if (event.altKey) {
    // Chrome's documented Cmd+Option commands; Shift+Cmd+Option+I is feedback.
    return event.metaKey && ((!event.shiftKey && ['b', 'f', 'i', 'j', 'p', 'arrowleft', 'arrowright'].includes(key)) || (event.shiftKey && key === 'i'));
  }
  if (event.shiftKey) {
    return (event.ctrlKey && ['b', 'd', 'g', 'j', 'm', 'n', 'o', 'r', 't', 'w'].includes(key)) ||
      (event.metaKey && ['b', 'g', 'i', 'j', 'm', 'n', 'r', 't', 'w'].includes(key)) || key === '+';
  }
  if (/^[0-9]$/.test(key)) return true;
  if (['+', '=', '-', 'd', 'f', 'g', 'h', 'l', 'n', 'o', 'p', 'r', 's', 't', 'u', 'w'].includes(key)) return true;
  return event.ctrlKey ? ['e', 'j', 'k'].includes(key) : ['e', 'm', 'q', 'y', ',', '[', ']', 'arrowleft', 'arrowright'].includes(key);
}

export interface WorkflowKeymapBinding {
  /** Replace overrides; unspecified actions return to defaults. Null disables an action. */
  setKeys(keys: WorkflowKeymap): void;
  getKeys(): Readonly<Record<WorkflowKeyAction, readonly string[]>>;
  destroy(): void;
}

// Capture focus from outer to inner roots so the innermost bound canvas owns keys,
// including when a closed shadow root hides it from the outer event path.
const focusedCanvas = new WeakMap<Document, HTMLElement>();
// Canvases the pointer is inside, per document. Source rule E3 (workflow-canvas navigation.ts `isActiveCanvas`): with
// focus in no canvas, the canvas under the pointer gets the keys. Only the innermost hovered canvas acts, so two
// canvases (or an outer and a nested one) never both handle one key.
const hoveredCanvases = new WeakMap<Document, Set<HTMLElement>>();

/** Find the innermost registered canvas that still owns keyboard focus. */
export function workflowFocusedCanvas(doc: Document): HTMLElement | undefined {
  const root = focusedCanvas.get(doc); if (!root?.isConnected) return undefined;
  const tree = root.getRootNode(); const active = tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement;
  return root.contains(active) ? root : undefined;
}
/** Focus as observed from the canvas tree, including a closed shadow host. */
export function workflowCanvasActiveElement(root: HTMLElement): Element | null {
  const tree = root.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : root.ownerDocument.activeElement;
}

/** Dispatches only while this canvas contains focus. The host returns true only when it handled an action. */
export function bindWorkflowCanvasKeymap(root: HTMLElement, onAction: (action: WorkflowKeyAction, event: KeyboardEvent) => boolean, options: { keys?: WorkflowKeymap } = {}): WorkflowKeymapBinding {
  let keys = resolvedKeys(options.keys ?? {}); let destroyed = false;
  const activeElement = () => workflowCanvasActiveElement(root);
  const markFocus = () => {
    if (!root.contains(activeElement())) return;
    const owner = focusedCanvas.get(root.ownerDocument);
    if (owner && owner !== root && owner.isConnected) {
      let current: Node = owner; let nested = false;
      while (true) { if (root.contains(current)) { nested = true; break; } const tree = current.getRootNode(); if (tree.nodeType !== 11 || !('host' in tree)) break; current = (tree as ShadowRoot).host; }
      const ownerTree = owner.getRootNode(); const ownerActive = ownerTree.nodeType === 11 && 'activeElement' in ownerTree ? (ownerTree as ShadowRoot).activeElement : owner.ownerDocument.activeElement;
      if (nested && owner.contains(ownerActive)) return;
    }
    focusedCanvas.set(root.ownerDocument, root);
  };
  markFocus();
  const doc = root.ownerDocument;
  const hovered = () => { let set = hoveredCanvases.get(doc); if (!set) { set = new Set(); hoveredCanvases.set(doc, set); } return set; };
  const onPointerEnter = () => { if (!destroyed) hovered().add(root); };
  const onPointerLeave = () => { hoveredCanvases.get(doc)?.delete(root); };
  const listener = (event: KeyboardEvent) => {
    const active = activeElement();
    if (destroyed || event.defaultPrevented || event.isComposing || isWorkflowBrowserShortcut(event) || !root.contains(active)) return;
    const owner = focusedCanvas.get(root.ownerDocument); if (owner && owner !== root && owner.isConnected) return;
    dispatch(event);
  };
  // Pointer fallback: focus on body or nowhere, no canvas holds focus, the pointer is inside this canvas and inside no
  // other hovered canvas nested in it. The focus path above is unchanged and wins whenever a canvas holds focus.
  // A pressed pointer belongs to a gesture whose owner may need the key (Escape cancels a host erase or drag); the
  // hover fallback, which only stands in for focus, never takes a key from it. The focus path above is unaffected.
  const pressedPointers = new Set<number>();
  const onPointerPress = (event: PointerEvent) => { pressedPointers.add(event.pointerId); };
  const onPointerRelease = (event: PointerEvent) => { pressedPointers.delete(event.pointerId); };
  const documentListener = (event: KeyboardEvent) => {
    if (destroyed || event.defaultPrevented || event.isComposing || isWorkflowBrowserShortcut(event) || !root.isConnected || pressedPointers.size) return;
    const set = hoveredCanvases.get(doc); if (!set?.has(root)) return;
    const active = doc.activeElement; if (active && active !== doc.body && active !== doc.documentElement) return;
    if (workflowFocusedCanvas(doc)) return;
    for (const other of set) if (other !== root && other.isConnected && root.contains(other)) return;
    dispatch(event);
  };
  const dispatch = (event: KeyboardEvent) => {
    const path = event.composedPath(); const target = path[0];
    const blocked = `input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-workflow-no-keys],button,a[href]`;
    const Element = root.ownerDocument.defaultView!.Element;
    // closest() alone stops at a shadow boundary; host controls and opt-out
    // markers must be respected along the entire composed event path too.
    const blockedTarget = target instanceof Element && !!closestWorkflowControl(target, blocked);
    const rootIndex = path.indexOf(root); const scopedPath = rootIndex < 0 ? path : path.slice(0, rootIndex);
    const blockedPath = scopedPath.some(item => item instanceof Element && item !== root && matchesWorkflowControl(item, blocked));
    const edgeTarget = target instanceof Element && target.hasAttribute('data-edge-hit');
    for (const action of WORKFLOW_KEY_ACTIONS) {
      if (!keys[action].some(shortcut => workflowShortcutMatches(event, shortcut))) continue;
      if ((blockedTarget || blockedPath) && !(action === 'delete' && edgeTarget && !scopedPath.some(item => item instanceof Element && item !== target && item !== root && matchesWorkflowControl(item, blocked)))) return;
      if (onAction(action, event)) { event.preventDefault(); event.stopPropagation(); }
      return;
    }
  };
  root.addEventListener('focusin', markFocus, true); root.addEventListener('keydown', listener, true);
  root.addEventListener('pointerenter', onPointerEnter); root.addEventListener('pointerleave', onPointerLeave);
  doc.addEventListener('keydown', documentListener, true);
  doc.addEventListener('pointerdown', onPointerPress, true); doc.addEventListener('pointerup', onPointerRelease, true); doc.addEventListener('pointercancel', onPointerRelease, true);
  return {
    setKeys(next) { if (!destroyed) keys = resolvedKeys(next); },
    getKeys: () => keys,
    destroy() { if (!destroyed) { destroyed = true; root.removeEventListener('focusin', markFocus, true); root.removeEventListener('keydown', listener, true); root.removeEventListener('pointerenter', onPointerEnter); root.removeEventListener('pointerleave', onPointerLeave); doc.removeEventListener('keydown', documentListener, true); doc.removeEventListener('pointerdown', onPointerPress, true); doc.removeEventListener('pointerup', onPointerRelease, true); doc.removeEventListener('pointercancel', onPointerRelease, true); pressedPointers.clear(); hoveredCanvases.get(doc)?.delete(root); if (focusedCanvas.get(root.ownerDocument) === root) focusedCanvas.delete(root.ownerDocument); } },
  };
}
