import type { WorkflowCanvasGraph } from './canvas.js';

/** Every word the panel shows. The host supplies all of them, in the reader's language. */
export interface WorkflowAccessibilityPanelTexts {
  /** The navigator button, dialog name and heading. */
  navigator: string;
  /** The settings button, dialog name and heading. */
  settings: string;
  /** Placeholder and name of the navigator's search field. */
  search: string;
  /** Precedes the number of edges: `<relationships>: <count>`. */
  relationships: string;
  /** Column headings of the edge table. */
  source: string; type: string; target: string;
  close: string;
  /** A note on what the settings apply to. */
  scope: string;
  highContrast: string; reducedMotion: string; largeText: string; increasedSpacing: string; developerMode: string;
  /** Shown when the preferences cannot be saved. */
  saveFailed: string;
  /** Shown while the system requires reduced motion. */
  systemMotion: string;
}

export interface WorkflowAccessibilityPreferences { highContrast: boolean; reducedMotion: boolean; largeText: boolean; increasedSpacing: boolean; developerMode: boolean }

export interface WorkflowAccessibilityPanelCallbacks {
  /** The currently drawn graph, read whenever the navigator lists it. */
  graph(): WorkflowCanvasGraph | undefined;
  /** Bring a node into focus on the canvas; called after the navigator closes. */
  activate(id: string): void;
  /** Apply the preferences; called on start, on every change, and when the system motion setting changes. */
  apply(value: WorkflowAccessibilityPreferences): void;
}

export interface WorkflowAccessibilityPanelOptions {
  texts: WorkflowAccessibilityPanelTexts;
  /** `localStorage` key under which the preferences are kept. */
  storageKey: string;
  /** Attributes added to the panel's own buttons (the two openers and the two close buttons), for host styling. */
  buttonAttributes?: Readonly<Record<string, string>>;
}

export interface WorkflowAccessibilityPanel {
  readonly navigatorButton: HTMLButtonElement;
  readonly settingsButton: HTMLButtonElement;
  /** List the current graph again. */
  update(): void;
  /** Replace every text. */
  setTexts(texts: WorkflowAccessibilityPanelTexts): void;
  getPreferences(): WorkflowAccessibilityPreferences;
  destroy(): void;
}

const initial: WorkflowAccessibilityPreferences = { highContrast: false, reducedMotion: false, largeText: false, increasedSpacing: false, developerMode: false };
let instanceSequence = 0;
const buttonStyle = { font: 'inherit', color: 'var(--bh-diagram-node-title)', background: 'var(--bh-diagram-node-fill)', border: 'var(--bh-border-width-default) solid var(--bh-diagram-node-border)', borderRadius: 'var(--bh-radius-100)', padding: 'var(--bh-space-050) var(--bh-space-100)' };

/**
 * Two buttons appended to `controls` and two modal dialogs appended to `root`, scoped to this instance:
 *
 * - a graph navigator (Alt+N): a searchable list of the graph's nodes (a click activates one) and a table of its edges;
 * - accessibility settings (Alt+A): high contrast, reduced motion, large text, increased spacing and developer details,
 *   kept in `localStorage` under `storageKey`. A system reduced-motion preference forces reduced motion while it lasts,
 *   and the user's own choice returns when it ends.
 *
 * Escape closes a dialog and returns focus to where it was. The shortcuts ignore typing in a field. No text is built
 * in: every word comes from `options.texts`.
 */
export function createWorkflowAccessibilityPanel(root: HTMLElement, controls: HTMLElement, callbacks: WorkflowAccessibilityPanelCallbacks, options: WorkflowAccessibilityPanelOptions): WorkflowAccessibilityPanel {
  const key = options.storageKey;
  let texts = { ...options.texts }; let previous: HTMLElement | null = null; let destroyed = false;
  let preferences = { ...initial };
  try { const raw = root.ownerDocument.defaultView?.localStorage.getItem(key); const value = raw && JSON.parse(raw); if (value && typeof value === 'object') for (const name of Object.keys(initial) as (keyof WorkflowAccessibilityPreferences)[]) if (typeof value[name] === 'boolean') preferences[name] = value[name]; } catch { /* Availability is reported on an attempted save. */ }
  const doc = root.ownerDocument;
  const motion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  let userMotion = preferences.reducedMotion;
  let systemMotion = !!motion?.matches;
  if (systemMotion) preferences.reducedMotion = true;
  const decorate = (button: HTMLButtonElement) => { button.type = 'button'; button.setAttribute('data-graphkit-panel-button', ''); for (const [name, value] of Object.entries(options.buttonAttributes ?? {})) button.setAttribute(name, value); };
  const navigatorButton = doc.createElement('button'), settingsButton = doc.createElement('button');
  for (const item of [navigatorButton, settingsButton]) { decorate(item); item.setAttribute('aria-haspopup', 'dialog'); item.setAttribute('aria-expanded', 'false'); controls.append(item); }
  navigatorButton.setAttribute('aria-keyshortcuts', 'Alt+N'); settingsButton.setAttribute('aria-keyshortcuts', 'Alt+A');
  const navigator = doc.createElement('dialog'), settings = doc.createElement('dialog');
  for (const dialog of [navigator, settings]) { Object.assign(dialog.style, { width: 'min(36rem, 90vw)', maxHeight: '85vh', overflow: 'auto', color: 'var(--bh-diagram-node-title)', background: 'var(--bh-diagram-node-fill)', border: 'var(--bh-border-width-default) solid var(--bh-diagram-node-border)', padding: 'var(--bh-space-200)' }); root.append(dialog); }
  const title = doc.createElement('h2'), search = doc.createElement('input'), list = doc.createElement('div'), summary = doc.createElement('p'), table = doc.createElement('table'), closeNavigator = doc.createElement('button');
  search.type = 'search'; list.setAttribute('role', 'list'); decorate(closeNavigator);
  navigator.append(title, search, list, summary, table, closeNavigator);
  const settingsTitle = doc.createElement('h2'), note = doc.createElement('p'), systemNote = doc.createElement('p'), fieldset = doc.createElement('fieldset'), warning = doc.createElement('p'), closeSettings = doc.createElement('button');
  systemNote.id = `graphkit-system-motion-${++instanceSequence}`;
  warning.setAttribute('role', 'status'); decorate(closeSettings); settings.append(settingsTitle, note, fieldset, systemNote, warning, closeSettings);
  const names: (keyof WorkflowAccessibilityPreferences)[] = ['highContrast', 'reducedMotion', 'largeText', 'increasedSpacing', 'developerMode'];
  const inputs = new Map<keyof WorkflowAccessibilityPreferences, { input: HTMLInputElement; label: HTMLSpanElement }>();
  for (const name of names) {
    const row = doc.createElement('label'), input = doc.createElement('input'), label = doc.createElement('span'); input.type = 'checkbox';
    Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: 'var(--bh-space-100)', marginBlock: 'var(--bh-space-100)' }); row.append(input, label); fieldset.append(row); inputs.set(name, { input, label });
    input.addEventListener('change', () => {
      if (name === 'reducedMotion') userMotion = input.checked;
      preferences = { ...preferences, [name]: input.checked }; callbacks.apply({ ...preferences });
      try { const storage = doc.defaultView?.localStorage; if (!storage) throw new Error('Storage unavailable'); storage.setItem(key, JSON.stringify({ ...preferences, reducedMotion: userMotion })); warning.textContent = ''; } catch { warning.textContent = texts.saveFailed; }
      renderGraph();
    });
  }
  const renderGraph = () => {
    const active = doc.activeElement instanceof HTMLElement && list.contains(doc.activeElement) ? doc.activeElement.dataset.navigatorNode : undefined;
    const graph = callbacks.graph(); const nodes = graph?.nodes ?? []; const edges = graph?.edges ?? []; const query = search.value.trim().toLocaleLowerCase(); const namesById = new Map(nodes.map(node => [node.id, node.label || node.id]));
    const rows = doc.createDocumentFragment();
    for (const node of nodes) {
      if (query && !(node.label || node.id).toLocaleLowerCase().includes(query)) continue;
      const row = doc.createElement('div'); row.setAttribute('role', 'listitem'); const action = doc.createElement('button'); action.type = 'button'; action.dataset.navigatorNode = node.id; action.textContent = preferences.developerMode ? `${node.label || node.id} (${node.id})` : node.label || node.id; Object.assign(action.style, buttonStyle); action.addEventListener('click', () => { close(navigator, false); callbacks.activate(node.id); }); row.append(action); rows.append(row);
    }
    list.replaceChildren(rows);
    if (active) { const replacement = [...list.querySelectorAll<HTMLButtonElement>('button')].find(item => item.dataset.navigatorNode === active); (replacement ?? search).focus(); }
    summary.textContent = `${texts.relationships}: ${edges.length}`;
    const head = doc.createElement('thead'), header = doc.createElement('tr'); for (const value of [texts.source, texts.type, texts.target]) { const cell = doc.createElement('th'); cell.scope = 'col'; cell.textContent = value; header.append(cell); } head.append(header);
    const body = doc.createElement('tbody'); for (const edge of edges) { const row = doc.createElement('tr'); for (const value of [namesById.get(edge.source) ?? edge.source, edge.label ?? edge.type ?? '', namesById.get(edge.target) ?? edge.target]) { const cell = doc.createElement('td'); cell.textContent = value; row.append(cell); } body.append(row); } table.replaceChildren(head, body);
  };
  const close = (dialog: HTMLDialogElement, restore = true) => { if (dialog.open) dialog.close(); navigatorButton.setAttribute('aria-expanded', 'false'); settingsButton.setAttribute('aria-expanded', 'false'); if (restore && previous?.isConnected) previous.focus(); previous = null; };
  const open = (dialog: HTMLDialogElement, trigger: HTMLButtonElement) => { if (destroyed || dialog.open) return; const active = doc.activeElement; if (navigator.open) close(navigator, false); if (settings.open) close(settings, false); previous = active instanceof HTMLElement && active.isConnected ? active : trigger; dialog.showModal(); trigger.setAttribute('aria-expanded', 'true'); if (dialog === navigator) { renderGraph(); search.focus(); } else inputs.get('highContrast')?.input.focus(); };
  for (const dialog of [navigator, settings]) dialog.addEventListener('cancel', event => { event.preventDefault(); close(dialog); });
  closeNavigator.addEventListener('click', () => close(navigator)); closeSettings.addEventListener('click', () => close(settings)); navigatorButton.addEventListener('click', () => open(navigator, navigatorButton)); settingsButton.addEventListener('click', () => open(settings, settingsButton)); search.addEventListener('input', renderGraph);
  const keyboard = (event: KeyboardEvent) => { const target = event.target as HTMLElement | null; if (event.defaultPrevented || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || target?.closest('input,textarea,select,[contenteditable="true"]')) return; const name = event.key.toLowerCase(); if (name === 'n' || name === 'a') { event.preventDefault(); open(name === 'n' ? navigator : settings, name === 'n' ? navigatorButton : settingsButton); } };
  root.addEventListener('keydown', keyboard);
  const updateTexts = (next: WorkflowAccessibilityPanelTexts) => { texts = { ...next }; navigatorButton.textContent = texts.navigator; settingsButton.textContent = texts.settings; navigator.setAttribute('aria-label', texts.navigator); settings.setAttribute('aria-label', texts.settings); title.textContent = texts.navigator; search.placeholder = texts.search; search.setAttribute('aria-label', texts.search); settingsTitle.textContent = texts.settings; note.textContent = texts.scope; systemNote.textContent = texts.systemMotion; closeNavigator.textContent = closeSettings.textContent = texts.close; for (const name of names) inputs.get(name)!.label.textContent = texts[name]; renderGraph(); };
  const applySystemMotion = () => {
    const input = inputs.get('reducedMotion')!.input;
    preferences = { ...preferences, reducedMotion: systemMotion || userMotion };
    input.checked = preferences.reducedMotion; input.disabled = systemMotion; systemNote.hidden = !systemMotion;
    if (systemMotion) input.setAttribute('aria-describedby', systemNote.id); else input.removeAttribute('aria-describedby');
    callbacks.apply({ ...preferences });
  };
  const motionChanged = (event: MediaQueryListEvent) => { systemMotion = event.matches; applySystemMotion(); };
  if (motion?.addEventListener) motion.addEventListener('change', motionChanged);
  else motion?.addListener?.(motionChanged);
  updateTexts(texts); for (const name of names) inputs.get(name)!.input.checked = preferences[name]; applySystemMotion();
  return {
    navigatorButton, settingsButton, update: renderGraph, setTexts: updateTexts, getPreferences: () => ({ ...preferences }),
    destroy() { if (destroyed) return; destroyed = true; root.removeEventListener('keydown', keyboard); if (motion?.removeEventListener) motion.removeEventListener('change', motionChanged); else motion?.removeListener?.(motionChanged); if (navigator.open) navigator.close(); if (settings.open) settings.close(); navigator.remove(); settings.remove(); navigatorButton.remove(); settingsButton.remove(); },
  };
}
