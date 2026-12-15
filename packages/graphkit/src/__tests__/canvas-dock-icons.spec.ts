// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import type { WorkflowDockIconFactory } from '../dock-icons.js';

it('keeps dock buttons and focus when icons and labels change, and disposes old icons', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn();
  const icon: WorkflowDockIconFactory = (slot, context) => { slot.textContent = `icon-${context.icon}`; return { update() {}, dispose: disposed }; };
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { dockIcons: { find: icon, fitView: icon } });
  try {
    const find = host.querySelector<HTMLButtonElement>('button[aria-label="Find a node"]')!; find.focus(); const slot = find.querySelector('[data-workflow-dock-icon]');
    canvas.setTexts({ find: { label: 'Tìm bước' } }); expect(document.activeElement).toBe(find); expect(find.getAttribute('aria-label')).toBe('Tìm bước'); expect(find.querySelector('[data-workflow-dock-icon]')).toBe(slot);
    canvas.setDockIcons({ find: icon }); expect(host.querySelector('button[aria-label="Tìm bước"]')).toBe(find); expect(document.activeElement).toBe(find); expect(disposed).toHaveBeenCalledOnce();
    // Without a host icon the default look draws the built-in one; null keeps the text label alone.
    canvas.setDockIcons({}); expect(disposed).toHaveBeenCalledTimes(2); expect(find.querySelector('[data-workflow-dock-icon="find"] svg[data-graphkit-icon="find"]')).not.toBeNull();
    canvas.setDockIcons({ find: null }); expect(find.querySelector('[data-workflow-dock-icon]')).toBeNull(); expect(find.querySelector('[data-workflow-control-label]')?.textContent).toBe('Tìm bước'); expect(document.activeElement).toBe(find);
  } finally { canvas.destroy(); host.remove(); }
});

it('replaces fullscreen icon when the host reports a fullscreen state change', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn(); const icon: WorkflowDockIconFactory = (slot, context) => { slot.textContent = context.icon; return { update() {}, dispose: disposed }; };
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { viewerActions: { fullscreen() {} }, dockIcons: { fullscreen: icon, exitFullscreen: icon } });
  try { const button = host.querySelector<HTMLButtonElement>('[data-workflow-viewer-action=fullscreen]')!; button.focus(); expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('fullscreen'); canvas.setViewerState({ fullscreenActive: true }); expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('exitFullscreen'); expect(document.activeElement).toBe(button); expect(disposed).toHaveBeenCalledOnce(); }
  finally { canvas.destroy(); host.remove(); }
});

it('cleans up the canvas when an initial dock icon factory fails', () => {
  const host = document.createElement('div'); document.body.append(host); const error = new Error('icon mount failed');
  expect(() => createWorkflowCanvas(host, { nodes: [], edges: [] }, { dockIcons: { find() { throw error; } } })).toThrow(error);
  expect(host.querySelector('.graphkit-canvas')).toBeNull(); host.remove();
});

it('shows the icon for committed initial and changed interaction flags without replacing the control', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn();
  const icon: WorkflowDockIconFactory = (slot, context) => { slot.textContent = context.icon; return { update() {}, dispose: disposed }; };
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { controlsPolicy: { showInteractive: true }, interaction: { nodesDraggable: false, nodesConnectable: false, elementsSelectable: false }, dockIcons: { interactive: icon, nonInteractive: icon } });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!; button.focus();
    expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('nonInteractive');
    button.click(); expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('interactive'); expect(document.activeElement).toBe(button);
    canvas.interaction.setInteractive(false); expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('nonInteractive');
    expect(disposed).toHaveBeenCalledTimes(2);
  } finally { canvas.destroy(); expect(disposed).toHaveBeenCalledTimes(3); host.remove(); }
});

it('keeps the newer interaction state if an icon factory changes it during mounting', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { controlsPolicy: { showInteractive: true } });
  try {
    canvas.setDockIcons({ interactive() { canvas.interaction.setInteractive(false); return { update() {}, dispose: disposed }; }, nonInteractive(slot) { slot.textContent = 'locked'; return { update() {}, dispose() {} }; } });
    const button = host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!;
    expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('locked'); expect(button.getAttribute('aria-pressed')).toBe('false'); expect(disposed).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it('draws the built-in icon in every dock button by default, with the label as accessible name and tooltip', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [{ id: 'e', source: 'a', target: 'b', animated: true }] }, { controlsPolicy: { showInteractive: true }, viewerActions: { relayout() {}, fullscreen() {}, onExport() {} } });
  try {
    const dock = host.querySelector<HTMLElement>('.graphkit-dock')!;
    const buttons = [...dock.querySelectorAll<HTMLButtonElement>(':scope > button')];
    expect(buttons.length).toBeGreaterThanOrEqual(12);
    for (const button of buttons) {
      expect(button.classList.contains('graphkit-dock-button')).toBe(true);
      expect(button.querySelector('[data-workflow-dock-icon][aria-hidden="true"] > svg[aria-hidden="true"]')).not.toBeNull();
      expect(button.title).toBe(button.getAttribute('aria-label'));
    }
    expect(dock.querySelector('[data-workflow-zoom-menu] > button')?.classList.contains('graphkit-dock-button')).toBe(true);
    const pause = dock.querySelector<HTMLButtonElement>('[data-workflow-animation-pause]')!;
    expect(pause.querySelector('[data-workflow-dock-icon]')?.getAttribute('data-workflow-dock-icon')).toBe('pauseMotion');
    pause.click(); expect(pause.querySelector('[data-workflow-dock-icon]')?.getAttribute('data-workflow-dock-icon')).toBe('resumeMotion');
    canvas.setTexts({ find: { label: 'Search steps' } });
    const find = dock.querySelector<HTMLButtonElement>('button[aria-label="Search steps"]')!; expect(find.title).toBe('Search steps');
  } finally { canvas.destroy(); host.remove(); }
});

it('rejects a dock icon that is neither a factory nor null', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] });
  try { expect(() => canvas.setDockIcons({ find: 'search' as never })).toThrow(TypeError); }
  finally { canvas.destroy(); host.remove(); }
});
