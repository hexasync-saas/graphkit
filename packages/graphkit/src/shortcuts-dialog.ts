import { formatWorkflowShortcut } from './shortcut-label.js';
import { createWorkflowChromeIcon, installWorkflowChromeFocusRing } from './chrome-icons.js';
import { modalStacks, syncModalIsolation, type ModalEntry } from './modal-isolation.js';
import { isWorkflowBrowserShortcut, workflowShortcutMatches, type WorkflowKeyAction } from './canvas-keymap.js';

export interface WorkflowShortcutGroup { title: string; rows: readonly { actions: WorkflowKeyAction | readonly WorkflowKeyAction[]; label: string }[] }
export interface WorkflowShortcutsTexts {
  title: string; description: string; close: string; nodes: string; view: string; trace: string; pointer: string; builtIn: string;
  pan: string; boxSelect: string; toggleSelect: string; moveSelection: string; back: string;
  /** Label of the one keyboard row for moveUp/moveDown/moveLeft/moveRight. Defaults to `moveSelection`. */
  move?: string;
  actions: Partial<Record<WorkflowKeyAction, string>>;
  /** Names used to display keys and built-in pointer gestures; bindings are unchanged. */
  keys: Partial<Record<'shift' | 'ctrl' | 'meta' | 'mod' | 'alt' | 'escape' | 'space' | 'enter' | 'backspace', string>>;
  gestures: Partial<Record<'drag' | 'shiftDrag' | 'modClick' | 'backArrow', string>>;
}
export interface WorkflowShortcutsOptions {
  /** Resolved keymap, e.g. WorkflowKeymapBinding.getKeys(). Empty arrays disable actions. */
  keys: Readonly<Record<WorkflowKeyAction, readonly string[]>>;
  /** Background isolation boundary. Defaults to the enclosing canvas, or the host itself. */
  scope?: HTMLElement;
  texts?: Partial<Omit<WorkflowShortcutsTexts, 'actions' | 'keys' | 'gestures'>> & Pick<Partial<WorkflowShortcutsTexts>, 'actions' | 'keys' | 'gestures'>;
  groups?: readonly WorkflowShortcutGroup[];
  onOpenChange?(open: boolean): void;
}
export interface WorkflowShortcutsDialog {
  isOpen(): boolean;
  setOpen(open: boolean): void;
  update(options: WorkflowShortcutsOptions): void;
  destroy(): void;
}

const actionLabels: Record<WorkflowKeyAction, string> = {
  next: 'Next node', previous: 'Previous node', prevSibling: 'Previous sibling', nextSibling: 'Next sibling', open: 'Open node', toggleGroup: 'Toggle group', clear: 'Clear selection and trace', delete: 'Delete selected elements', find: 'Find a node', help: 'Show shortcuts', zoomIn: 'Zoom in', zoomOut: 'Zoom out', resetView: 'Reset view', fit: 'Fit graph', legend: 'Toggle legend', traceIn: 'Trace in', traceOut: 'Trace out', traceBoth: 'Trace both', depthDown: 'Decrease trace depth', depthUp: 'Increase trace depth', depthAll: 'Trace all', moveUp: 'Move up', moveDown: 'Move down', moveLeft: 'Move left', moveRight: 'Move right',
};
const defaults: WorkflowShortcutsTexts = { title: 'Keyboard shortcuts', description: 'Available keyboard shortcuts and pointer gestures for this canvas.', close: 'Close', nodes: 'Nodes', view: 'Find and view', trace: 'Trace', pointer: 'Mouse', builtIn: 'Built in', pan: 'Pan the view', boxSelect: 'Select nodes in a box', toggleSelect: 'Toggle selection', moveSelection: 'Move selected nodes', back: 'Back', actions: actionLabels, keys: { shift: 'Shift', ctrl: 'Ctrl', meta: 'Meta', mod: 'Ctrl/⌘', alt: 'Alt', escape: 'Esc', space: 'Space', enter: 'Enter', backspace: 'Backspace' }, gestures: { drag: 'Drag', shiftDrag: 'Shift + drag', modClick: 'Ctrl/⌘ + click', backArrow: 'Alt + ←' } };
let sequence = 0;
/** Independent dialog. The host routes its own help command to setOpen and supplies current keys. */
export function createWorkflowShortcutsDialog(host: HTMLElement, initial: WorkflowShortcutsOptions): WorkflowShortcutsDialog {
  const doc = host.ownerDocument; const view = doc.defaultView; if (!view) throw new Error('A browser window is required for shortcuts.');
  const scope = initial.scope ?? host.closest<HTMLElement>('.graphkit-canvas') ?? host;
  if (!scope.contains(host) || scope.ownerDocument !== doc) throw new Error('Shortcuts scope must contain the dialog host.');
  let options = initial; let destroyed = false; let open = false;
  const backdrop = doc.createElement('div'); backdrop.dataset.workflowShortcuts = ''; backdrop.hidden = true;
  const dialog = doc.createElement('section'); const titleId = `workflow-shortcuts-title-${++sequence}`; const descriptionId = `${titleId}-description`;
  dialog.addEventListener('wheel', event => { if (!destroyed) event.stopPropagation(); });
  dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', titleId); dialog.setAttribute('aria-describedby', descriptionId); dialog.dataset.workflowNoKeys = ''; dialog.tabIndex = -1;
  const title = doc.createElement('h2'); title.id = titleId; const description = doc.createElement('p'); description.id = descriptionId; const close = doc.createElement('button'); close.type = 'button'; close.append(createWorkflowChromeIcon(doc, 'close')); installWorkflowChromeFocusRing(close); const groups = doc.createElement('div');
  Object.assign(close.style, { minWidth:'max(44px, var(--bh-size-target-touch, 2.75rem))', minHeight:'max(44px, var(--bh-size-target-touch, 2.75rem))', boxSizing:'border-box', font:'inherit', color:'var(--bh-diagram-node-title)', background:'var(--bh-diagram-node-fill)', border:'var(--bh-border-width-default) solid var(--bh-diagram-node-border)', borderRadius:'var(--bh-radius-050)', padding:'var(--bh-space-050) var(--bh-space-100)' });
  close.addEventListener('focus', () => { if (close.matches(':focus-visible')) { close.style.outline='var(--graphkit-focus-outline, var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus))'; close.style.outlineOffset='var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))'; } });
  close.addEventListener('blur', () => { close.style.outline=''; close.style.outlineOffset=''; });
  const header = doc.createElement('div'); header.append(title, close); dialog.append(header, description, groups);
  const shadowStyle = doc.createElement('style'); shadowStyle.textContent = ':where([data-workflow-shortcuts] > [role=dialog]) { box-shadow: 0 24px 60px -16px var(--graphkit-shortcuts-shadow); }';
  backdrop.append(dialog, shadowStyle); host.append(backdrop);
  Object.assign(backdrop.style, { position: 'absolute', inset: '0', background: 'var(--graphkit-shortcuts-backdrop, var(--bh-color-surface-scrim))', zIndex: '20' });
  Object.assign(dialog.style, { position: 'absolute', inset: 'var(--bh-space-200)', overflow: 'auto', background: 'var(--graphkit-shortcuts-bg, var(--bh-diagram-panel-bg))', color: 'var(--graphkit-shortcuts-fg, var(--bh-diagram-node-title))', border: 'var(--bh-border-width-default) solid var(--graphkit-shortcuts-border, var(--bh-diagram-panel-border))', borderRadius: 'var(--graphkit-chrome-radius, var(--bh-radius-150))', fontSize:'var(--graphkit-chrome-font-size, inherit)', padding: 'var(--bh-space-200)' });
  const token: ModalEntry = { returnFocus: null, backdrop, scope }; let restoringFocus = false; let shadowRoots: ShadowRoot[] = [];
  const currentShadowRoots = () => { const roots: ShadowRoot[] = []; let tree = dialog.getRootNode(); while (tree.nodeType === 11 && 'host' in tree) { const shadow = tree as ShadowRoot; roots.push(shadow); tree = shadow.host.getRootNode(); } return roots; };
  const activeElement = (): Element | null => { for (const shadow of currentShadowRoots()) if (shadow.activeElement) return shadow.activeElement; return doc.activeElement; };
  const stack = () => { let value = modalStacks.get(doc); if (!value) { value = []; modalStacks.set(doc, value); } return value; };
  const isTop = () => modalStacks.get(doc)?.at(-1) === token;
  const focusables = () => [...dialog.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]')].filter(element => {
    if (element.tabIndex < 0 || element.matches(':disabled') || element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    for (let current: HTMLElement | null = element; current && current !== dialog; current = current.parentElement) { const style = view.getComputedStyle(current); if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false; }
    return true;
  });
  const focusInside = (last = false) => { const items = focusables(); ((last ? items.at(-1) : items[0]) ?? dialog).focus({ preventScroll: true }); };
  const trapTab = (event: KeyboardEvent) => {
    if (!open || !isTop() || event.defaultPrevented || event.isComposing) return;
    if (!event.repeat && !isWorkflowBrowserShortcut(event) && ((event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) || options.keys.help.some(key => workflowShortcutMatches(event, key)))) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    const items = focusables(); const current = activeElement(); const index = items.findIndex(item => item === current);
    if (!items.length) { event.preventDefault(); dialog.focus({ preventScroll: true }); return; }
    if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === items.length - 1)) { event.preventDefault(); focusInside(event.shiftKey); }
  };
  const trapFocus = (event: Event) => {
    const path = event.composedPath();
    if (!open || !isTop() || restoringFocus || path.includes(dialog)) return;
    // A closed shadow boundary hides its descendants at outer listeners. Its own listener decides.
    if (shadowRoots.some(shadow => path.includes(shadow.host) && !path.includes(shadow))) return;
    restoringFocus = true; try { focusInside(); } finally { restoringFocus = false; }
  };
  // Keep Tab at document capture so a stopped event cannot escape the focus
  // trap. Other keys can respect ancestor capture in observable light/open DOM.
  // A closed root hides the dialog path, so retain document capture there.
  const opaqueModal = () => shadowRoots.some(shadow => shadow.mode === 'closed');
  const documentKey = (event: KeyboardEvent) => { if (event.key !== 'Tab' && !opaqueModal() && event.composedPath().includes(dialog)) return; trapTab(event); };
  const dialogKey = (event: KeyboardEvent) => { if (event.key !== 'Tab' && !opaqueModal()) trapTab(event); };
  doc.addEventListener('keydown', documentKey, true); dialog.addEventListener('keydown', dialogKey, true); doc.addEventListener('focusin', trapFocus, true);
  const render = () => {
    const words = { ...defaults, ...options.texts, actions: { ...actionLabels, ...options.texts?.actions }, keys: { ...defaults.keys, ...options.texts?.keys }, gestures: { ...defaults.gestures, ...options.texts?.gestures } };
    const labelKey = (key: string) => formatWorkflowShortcut(key, words.keys);
    title.textContent = words.title; description.textContent = words.description; close.setAttribute('aria-label', words.close); close.title = words.close;
    const presets: WorkflowShortcutGroup[] = [
      { title: words.nodes, rows: [...(['next', 'previous', 'prevSibling', 'nextSibling', 'open', 'toggleGroup', 'clear', 'delete'] as const).map(action => ({ actions: action, label: words.actions[action] })), { actions: ['moveUp', 'moveDown', 'moveLeft', 'moveRight'] as const, label: words.move ?? words.moveSelection }] },
      { title: words.view, rows: (['find', 'zoomIn', 'zoomOut', 'resetView', 'fit', 'legend', 'help'] as const).map(action => ({ actions: action, label: words.actions[action] })) },
      { title: words.trace, rows: (['traceIn', 'traceOut', 'traceBoth', 'depthDown', 'depthUp', 'depthAll'] as const).map(action => ({ actions: action, label: words.actions[action] })) },
    ];
    const output = doc.createDocumentFragment();
    const group = (name: string, rows: { keys: readonly string[]; label: string }[]) => {
      if (!rows.length) return; const section = doc.createElement('section'); const heading = doc.createElement('h3'); heading.textContent = name; heading.style.color='var(--graphkit-shortcuts-muted, inherit)'; const list = doc.createElement('dl');
      for (const row of rows) {
        const dt = doc.createElement('dt'); const dd = doc.createElement('dd');
        row.keys.forEach((key, index) => {
          if (index) dt.append(doc.createTextNode(' / '));
          const cap = doc.createElement('kbd'); cap.textContent = key;
          Object.assign(cap.style, { font:'inherit', fontFamily:'var(--graphkit-font-mono, inherit)', fontWeight:'var(--graphkit-kbd-font-weight, inherit)', padding:'var(--graphkit-kbd-padding, 0)', background:'var(--graphkit-kbd-fill, var(--graphkit-kbd-bg, transparent))', color:'var(--graphkit-kbd-fg, inherit)', borderStyle:'solid', borderColor:'var(--graphkit-kbd-border, var(--bh-color-border))', borderWidth:'var(--graphkit-kbd-border-width, 0)' });
          dt.append(cap);
        });
        dd.textContent = row.label; list.append(dt, dd);
      }
      section.append(heading, list); output.append(section);
    };
    for (const item of options.groups ?? presets) {
      const rows = item.rows.flatMap(row => {
        const actions = typeof row.actions === 'string' ? [row.actions] : row.actions;
        const lists = actions.map(action => (options.keys[action] ?? []).map(labelKey)).filter(list => list.length > 0);
        if (!lists.length) return [];
        // Source parity: several actions with one key each and one shared modifier prefix read as one key, `Shift + ↑ ↓ ← →`.
        if (lists.length > 1 && lists.every(list => list.length === 1)) {
          const parts = lists.map(([label]) => { const at = label!.lastIndexOf(' + '); return at < 0 ? ['', label!] : [label!.slice(0, at), label!.slice(at + 3)]; });
          const prefix = parts[0]![0]!;
          if (prefix && parts.every(([head]) => head === prefix)) return [{ keys: [`${prefix} + ${parts.map(([, key]) => key).join(' ')}`], label: row.label }];
        }
        return [{ keys: lists.flat(), label: row.label }];
      });
      group(item.title, rows);
    }
    group(words.pointer, [{ keys: [words.gestures.drag!], label: words.pan }, { keys: [words.gestures.shiftDrag!], label: words.boxSelect }, { keys: [words.gestures.modClick!], label: words.toggleSelect }, { keys: [words.gestures.drag!], label: words.moveSelection }]);
    group(words.builtIn, [{ keys: [words.keys.backspace!, words.gestures.backArrow!], label: words.back }]);
    groups.replaceChildren(output);
  };
  const setOpen = (next: boolean) => {
    if (destroyed) throw new Error('Shortcuts dialog is disposed.');
    if (typeof next !== 'boolean') throw new TypeError('Shortcuts visibility must be boolean.');
    if (next === open) return;
    if (next) {
      const current = activeElement(); token.returnFocus = current instanceof view.HTMLElement && current !== doc.body ? current : null;
      shadowRoots = currentShadowRoots(); for (const shadow of shadowRoots) shadow.addEventListener('focusin', trapFocus, true);
      open = true; backdrop.hidden = false; const modalStack = stack(); modalStack.push(token); syncModalIsolation(doc, modalStack);
      token.observer = new view.MutationObserver(() => syncModalIsolation(doc, modalStacks.get(doc) ?? [])); token.observer.observe(scope, { childList: true, subtree: true });
      render(); dialog.focus({ preventScroll: true });
    } else {
      const current = activeElement(); const top = isTop(); const restore = top && (!current || current === doc.body || dialog.contains(current));
      open = false; backdrop.hidden = true; for (const shadow of shadowRoots) shadow.removeEventListener('focusin', trapFocus, true); shadowRoots = []; token.observer?.disconnect(); token.observer = undefined;
      const modalStack = stack(); const index = modalStack.indexOf(token);
      if (index >= 0) { for (const later of modalStack.slice(index + 1)) if (later.returnFocus && dialog.contains(later.returnFocus)) later.returnFocus = token.returnFocus; modalStack.splice(index, 1); }
      syncModalIsolation(doc, modalStack); if (!modalStack.length) modalStacks.delete(doc);
      const target = token.returnFocus; token.returnFocus = null; if (restore && target?.isConnected) target.focus({ preventScroll: true });
    }
    options.onOpenChange?.(next);
  };
  close.addEventListener('click', () => { if (!destroyed) setOpen(false); });
  backdrop.addEventListener('click', event => { if (!destroyed && event.target === backdrop) setOpen(false); });
  render();
  return { isOpen: () => open, setOpen, update(next) { if (destroyed) throw new Error('Shortcuts dialog is disposed.'); if (next.scope && next.scope !== scope) throw new Error('Shortcuts scope cannot change after creation.'); options = next; render(); }, destroy() { if (destroyed) return; try { if (open) setOpen(false); } finally { destroyed = true; token.observer?.disconnect(); doc.removeEventListener('keydown', documentKey, true); dialog.removeEventListener('keydown', dialogKey, true); doc.removeEventListener('focusin', trapFocus, true); backdrop.remove(); } } };
}
