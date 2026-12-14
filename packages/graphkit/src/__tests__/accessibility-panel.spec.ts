// @vitest-environment jsdom
// Ported from the extension's `test/taskFlow/taskFlowA11y.spec.ts` with neutral names. The panel has no built-in
// text: the host injects every word, so these cases pass the English texts the extension used.
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { createWorkflowAccessibilityPanel, type WorkflowAccessibilityPanelCallbacks, type WorkflowAccessibilityPanelTexts } from '../accessibility-panel.js';

const TEXTS: WorkflowAccessibilityPanelTexts = { navigator: 'Graph navigator', settings: 'Accessibility settings', search: 'Search nodes', relationships: 'Relationships', source: 'Source', type: 'Type', target: 'Target', close: 'Close', scope: 'Settings apply to this view.', highContrast: 'High contrast', reducedMotion: 'Reduced motion', largeText: 'Large text', increasedSpacing: 'Increased spacing', developerMode: 'Developer accessibility details', saveFailed: 'Accessibility preferences could not be saved.', systemMotion: 'Reduced motion is required by your system settings.' };
const KEY = 'graphkit.test.accessibility';
const create = (root: HTMLElement, controls: HTMLElement, callbacks: WorkflowAccessibilityPanelCallbacks, texts = TEXTS) => createWorkflowAccessibilityPanel(root, controls, callbacks, { texts, storageKey: KEY });
const mount = () => { const root = document.createElement('div'), controls = document.createElement('div'); root.append(controls); document.body.append(root); return { root, controls }; };

const originalShow = HTMLDialogElement.prototype.showModal, originalClose = HTMLDialogElement.prototype.close;
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
afterEach(() => { document.body.replaceChildren(); localStorage.clear(); });
afterAll(() => { HTMLDialogElement.prototype.showModal = originalShow; HTMLDialogElement.prototype.close = originalClose; });

it('navigates the current graph via a scoped keyboard dialog and restores focus', () => {
  const { root, controls } = mount();
  const activate = vi.fn(), apply = vi.fn();
  const graph = { nodes: [{ id: 'a', label: 'Alpha', position: { x: 0, y: 0 } }, { id: 'b', label: 'Beta', position: { x: 0, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', label: 'Depends' }] };
  const api = create(root, controls, { graph: () => graph, activate, apply });
  api.navigatorButton.focus(); api.navigatorButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', altKey: true, bubbles: true, cancelable: true }));
  const dialog = root.querySelector('dialog[open]')!, search = dialog.querySelector('input')!;
  expect(document.activeElement).toBe(search); expect(dialog.textContent).toContain('Alpha'); expect(dialog.textContent).toContain('Depends');
  search.value = 'bet'; search.dispatchEvent(new Event('input', { bubbles: true }));
  expect([...dialog.querySelectorAll('[role=listitem]')].map(row => row.textContent)).toEqual(['Beta']);
  dialog.dispatchEvent(new Event('cancel', { cancelable: true })); expect(document.activeElement).toBe(api.navigatorButton);
  api.navigatorButton.click(); [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Beta')!.click();
  expect(activate).toHaveBeenCalledWith('b'); expect(dialog.hasAttribute('open')).toBe(false);
  api.destroy();
});

it('applies and persists meaningful settings and updates labels without resetting choices', () => {
  const { root, controls } = mount();
  const apply = vi.fn(); const api = create(root, controls, { graph: () => ({ nodes: [], edges: [] }), activate: () => {}, apply });
  api.settingsButton.click(); const dialog = root.querySelector('dialog[open]')!;
  const checkbox = dialog.querySelector('input')!; checkbox.click(); expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ highContrast: true }));
  expect(localStorage.getItem(KEY)).toContain('"highContrast":true');
  api.setTexts({ ...TEXTS, settings: 'Trợ năng', highContrast: 'Tương phản cao' }); expect(dialog.textContent).toContain('Tương phản cao'); expect(checkbox.checked).toBe(true);
  api.destroy(); const second = create(root, controls, { graph: () => undefined, activate: () => {}, apply });
  expect(second.getPreferences().highContrast).toBe(true); second.destroy();
});

it('follows system reduced-motion changes and releases the listener', () => {
  const old = window.matchMedia; let listener: ((event: MediaQueryListEvent) => void) | undefined;
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: (_type: string, handler: typeof listener) => { listener = handler; }, removeEventListener: (_type: string, handler: typeof listener) => { if (handler === listener) listener = undefined; } })) as unknown as typeof window.matchMedia;
  const { root, controls } = mount();
  const apply = vi.fn(); const api = create(root, controls, { graph: () => undefined, activate: () => {}, apply });
  expect(api.getPreferences().reducedMotion).toBe(true);
  api.settingsButton.click(); const reduced = [...root.querySelectorAll('label')].find(row => row.textContent?.includes('Reduced motion'))!.querySelector('input')!;
  expect(reduced.disabled).toBe(true); expect(root.textContent).toContain('required by your system');
  listener?.({ matches: false } as MediaQueryListEvent); expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ reducedMotion: false }));
  expect(reduced.disabled).toBe(false); expect(reduced.checked).toBe(false);
  api.destroy(); expect(listener).toBeUndefined(); window.matchMedia = old;
});

it('restores the user motion preference after a temporary system override', () => {
  localStorage.setItem(KEY, JSON.stringify({ reducedMotion: true }));
  const old = window.matchMedia; let listener: ((event: MediaQueryListEvent) => void) | undefined;
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: (_type: string, handler: typeof listener) => { listener = handler; }, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  const { root, controls } = mount();
  const api = create(root, controls, { graph: () => undefined, activate: () => {}, apply: () => {} });
  listener?.({ matches: false } as MediaQueryListEvent); expect(api.getPreferences().reducedMotion).toBe(true);
  expect(JSON.parse(localStorage.getItem(KEY)!).reducedMotion).toBe(true);
  api.destroy(); window.matchMedia = old;
});

it('shows only words the host injected, and marks its own buttons for host styling', () => {
  const marked = Object.fromEntries(Object.keys(TEXTS).map(key => [key, `«${key}»`])) as unknown as WorkflowAccessibilityPanelTexts;
  const { root, controls } = mount();
  const api = createWorkflowAccessibilityPanel(root, controls, { graph: () => undefined, activate: () => {}, apply: () => {} }, { texts: marked, storageKey: KEY, buttonAttributes: { 'data-host-button': 'panel' } });
  api.navigatorButton.click(); api.settingsButton.click();
  const words: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (walker.nextNode()) if (walker.currentNode.textContent!.trim()) words.push(walker.currentNode.textContent!.trim());
  for (const element of root.querySelectorAll('[aria-label], [placeholder]')) words.push(...['aria-label', 'placeholder'].flatMap(name => element.getAttribute(name) ?? []));
  expect(words.length).toBeGreaterThan(10);
  expect(words.filter(word => !/^«\w+»(: \d+)?$/.test(word))).toEqual([]);
  expect([...root.querySelectorAll('[data-host-button="panel"]')].map(button => button.textContent)).toEqual(['«navigator»', '«settings»', '«close»', '«close»']);
  expect(root.querySelectorAll('[data-graphkit-panel-button]')).toHaveLength(4);
  api.destroy();
  expect(root.querySelectorAll('dialog, [data-graphkit-panel-button]')).toHaveLength(0);
});
