// @vitest-environment jsdom
// Hide any dock action button through the controls policy, and edgePresentation.reducedMotion keeping edges still.
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, resolveWorkflowControlsPolicy, type WorkflowCanvasOptions } from '../index.js';

afterEach(() => { document.body.replaceChildren(); });
const graph = () => ({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', animated: true }] });
// jsdom has no Fullscreen API and no object URLs, so the host supplies the fullscreen and export paths.
const withActions = (extra: WorkflowCanvasOptions = {}): WorkflowCanvasOptions => ({ ...extra, viewerActions: { fullscreen: vi.fn(), onExport: vi.fn(), ...extra.viewerActions } });
const mount = (options?: WorkflowCanvasOptions) => { const host = document.createElement('div'); document.body.append(host); return { host, canvas: createWorkflowCanvas(host, graph(), options) }; };
const action = (host: HTMLElement, name: string) => host.querySelector<HTMLButtonElement>(`[data-workflow-viewer-action="${name}"]`);
const actions = ['resetView', 'relayout', 'fullscreen', 'exportPng'] as const;
const flags = { resetView: 'showResetView', relayout: 'showRelayout', fullscreen: 'showFullscreen', exportPng: 'showExport' } as const;

it('shows all four action buttons by default', () => {
  const { host, canvas } = mount(withActions());
  try { for (const name of actions) expect(action(host, name)?.hidden, name).toBe(false); } finally { canvas.destroy(); }
  expect(resolveWorkflowControlsPolicy({})).not.toHaveProperty('showResetView');
});

it.each(actions)('hides %s at creation and leaves the other actions shown', name => {
  const { host, canvas } = mount(withActions({ controlsPolicy: { [flags[name]]: false } }));
  try { for (const other of actions) expect(action(host, other)!.hidden, other).toBe(other === name); } finally { canvas.destroy(); }
});

it('hides and shows each action at runtime with the existing merge semantics', () => {
  const { host, canvas } = mount(withActions({ controlsPolicy: { showZoomIn: false } }));
  try {
    canvas.setControlsPolicy({ showResetView: false, showExport: false });
    expect(actions.map(name => action(host, name)!.hidden)).toEqual([true, false, false, true]);
    // A later update keeps earlier fields, as for showZoomIn.
    canvas.setControlsPolicy({ showRelayout: false, showFullscreen: false });
    expect(actions.map(name => action(host, name)!.hidden)).toEqual([true, true, true, true]);
    expect(host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!.hidden).toBe(true);
    canvas.setControlsPolicy({ showResetView: true, showRelayout: true, showFullscreen: true, showExport: true });
    expect(actions.map(name => action(host, name)!.hidden)).toEqual([false, false, false, false]);
    expect(() => canvas.setControlsPolicy({ showExport: 'no' as unknown as boolean })).toThrow(TypeError);
    expect(action(host, 'exportPng')!.hidden).toBe(false);
  } finally { canvas.destroy(); }
});

it('keeps export absent when exportButton is false, whatever showExport says', () => {
  const { host, canvas } = mount(withActions({ viewerActions: { exportButton: false, onExport: vi.fn() }, controlsPolicy: { showExport: true } }));
  try {
    expect(action(host, 'exportPng')).toBeNull();
    canvas.setControlsPolicy({ showExport: true }); expect(action(host, 'exportPng')).toBeNull();
    canvas.setControlsPolicy({ showExport: false }); expect(action(host, 'exportPng')).toBeNull();
    expect(action(host, 'resetView')!.hidden).toBe(false);
  } finally { canvas.destroy(); }
});

it('keeps fullscreen absent when it is unsupported, whatever showFullscreen says', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph(), { controlsPolicy: { showFullscreen: true } });
  try { expect(action(host, 'fullscreen')).toBeNull(); canvas.setControlsPolicy({ showFullscreen: true }); expect(action(host, 'fullscreen')).toBeNull(); } finally { canvas.destroy(); }
});

it('moves focus from a button it hides to the canvas', () => {
  const { host, canvas } = mount(withActions());
  try {
    const reset = action(host, 'resetView')!; reset.focus(); expect(document.activeElement).toBe(reset);
    canvas.setControlsPolicy({ showResetView: false });
    expect(reset.hidden).toBe(true); expect(document.activeElement).toBe(host.querySelector('.graphkit-canvas'));
  } finally { canvas.destroy(); }
});

it('keeps edges static and hides the pause button when edgePresentation.reducedMotion is true', () => {
  const { host, canvas } = mount({ edgePresentation: { reducedMotion: true } });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    expect(root.hasAttribute('data-workflow-static-edges')).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('[data-workflow-animation-pause]')!.hidden).toBe(true);
    expect(host.querySelector('[data-edge-id="e"][data-workflow-animated="true"]')).not.toBeNull();
    const css = [...root.querySelectorAll('style')].map(style => style.textContent).join('\n');
    expect(css).toMatch(/\.graphkit-canvas\[data-workflow-static-edges\] \[data-edge-id\][^{]*\{ animation: none !important; transition: none !important; \}/);
  } finally { canvas.destroy(); }
});

it('leaves animation and the pause button unchanged by default', () => {
  for (const options of [undefined, { edgePresentation: { reducedMotion: false } }]) {
    const { host, canvas } = mount(options);
    try {
      expect(host.querySelector('.graphkit-canvas')!.hasAttribute('data-workflow-static-edges')).toBe(false);
      const pause = host.querySelector<HTMLButtonElement>('[data-workflow-animation-pause]')!;
      expect(pause.hidden).toBe(false); pause.click(); expect(pause.getAttribute('aria-pressed')).toBe('true');
    } finally { canvas.destroy(); }
  }
});
