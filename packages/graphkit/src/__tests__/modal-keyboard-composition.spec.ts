// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowResponsivePanelSurface } from '../responsive-panel-surface.js';
import { createWorkflowShortcutsDialog } from '../shortcuts-dialog.js';
import { bindWorkflowCanvasKeymap } from '../canvas-keymap.js';
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
function panel(native = false) {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px');
  const onDismiss = vi.fn(); const surface = createWorkflowResponsivePanelSurface(root, { onDismiss }); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost, 'showModal', { value: native ? () => surface.panelHost.setAttribute('open', '') : undefined }); Object.defineProperty(surface.panelHost, 'showPopover', { value: () => {} }); Object.defineProperty(surface.panelHost, 'hidePopover', { value: () => {} });
  const input = document.createElement('input'); const button = document.createElement('button'); surface.panelHost.append(input, button); surface.setOpen(true); return { surface, onDismiss, input, button };
}
function escape(target: Element, composing = false) { const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, isComposing: composing }); target.dispatchEvent(e); return e; }
it('allows Escape from an IME or input in a mobile popover, but closes from a non-editable control', () => {
  const f = panel(); try {
    f.input.focus(); expect(escape(f.input, true).defaultPrevented).toBe(false); expect(f.onDismiss).not.toHaveBeenCalled();
    expect(escape(f.input).defaultPrevented).toBe(false); expect(f.onDismiss).not.toHaveBeenCalled();
    f.button.focus(); expect(escape(f.button).defaultPrevented).toBe(true); expect(f.onDismiss).toHaveBeenCalledOnce();
  } finally { f.surface.destroy(); }
});
it('keeps the shortcuts dialog open for an IME Escape and closes for an ordinary Escape', () => {
  const host = document.createElement('div'); document.body.append(host); const keys = bindWorkflowCanvasKeymap(host, () => false); const dialog = createWorkflowShortcutsDialog(host, { keys: keys.getKeys() });
  try { dialog.setOpen(true); const target = host.querySelector<HTMLElement>('[role=dialog]')!; expect(escape(target, true).defaultPrevented).toBe(false); expect(dialog.isOpen()).toBe(true); expect(escape(target).defaultPrevented).toBe(true); expect(dialog.isOpen()).toBe(false); }
  finally { dialog.destroy(); keys.destroy(); }
});
it('lets nested popups consume Escape and honors shadow-host keyboard opt-outs', () => {
  const f = panel(); try {
    const popup = document.createElement('button'); f.surface.panelHost.append(popup); popup.addEventListener('keydown', event => { if (event.key === 'Escape') event.preventDefault(); });
    popup.focus(); expect(escape(popup).defaultPrevented).toBe(true); expect(f.onDismiss).not.toHaveBeenCalled();
    const shadowHost = document.createElement('div'); shadowHost.dataset.workflowNoKeys = ''; const editor = document.createElement('input'); shadowHost.attachShadow({ mode: 'closed' }).append(editor); f.surface.panelHost.append(shadowHost);
    editor.focus(); expect(escape(editor).defaultPrevented).toBe(false); expect(f.onDismiss).not.toHaveBeenCalled();
  } finally { f.surface.destroy(); }
});
it('clears native Escape ownership on document keyup, subsequent keydown, close and noncancelable cancel', () => {
  const f = panel(true);
  const cancel = (cancelable = true) => { const event = new Event('cancel', { cancelable }); f.surface.panelHost.dispatchEvent(event); return event; };
  try {
    escape(f.input, true); expect(cancel().defaultPrevented).toBe(true); expect(f.onDismiss).not.toHaveBeenCalled();
    escape(f.input); document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true })); cancel(); expect(f.onDismiss).toHaveBeenCalledTimes(1);
    escape(f.input); escape(f.button); cancel(); expect(f.onDismiss).toHaveBeenCalledTimes(2);
    escape(f.input); f.surface.setOpen(false); f.surface.setOpen(true); cancel(); expect(f.onDismiss).toHaveBeenCalledTimes(3);
    escape(f.input); cancel(false); expect(f.onDismiss).toHaveBeenCalledTimes(4);
  } finally { f.surface.destroy(); }
});
