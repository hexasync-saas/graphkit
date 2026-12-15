// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowResponsivePanelSurface } from '../responsive-panel-surface.js';

afterEach(() => { vi.restoreAllMocks(); document.documentElement.style.removeProperty('--bh-breakpoint-lg'); document.documentElement.style.removeProperty('--bh-breakpoint-xl'); document.body.replaceChildren(); });
const tokens = () => { document.documentElement.style.setProperty('--bh-breakpoint-lg', '1024px'); document.documentElement.style.setProperty('--bh-breakpoint-xl', '1440px'); };

it('leaves modified Tab to the browser while trapping ordinary Tab in the fallback panel', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px');
  const surface = createWorkflowResponsivePanelSurface(root, { onDismiss() {} }); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost, 'showModal', { value: undefined }); Object.defineProperty(surface.panelHost, 'showPopover', { value: undefined });
  const first = document.createElement('button'); const last = document.createElement('button'); surface.panelHost.append(first, last); surface.setOpen(true);
  try {
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey'] as const) for (const shiftKey of [false, true]) {
      first.focus(); const event = new KeyboardEvent('keydown', { key: 'Tab', [modifier]: true, shiftKey, bubbles: true, cancelable: true }); first.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false); expect(document.activeElement).toBe(first);
    }
    const backwards = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }); first.dispatchEvent(backwards);
    expect(backwards.defaultPrevented).toBe(true); expect(document.activeElement).toBe(last);
    const forwards = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }); last.dispatchEvent(forwards);
    expect(forwards.defaultPrevented).toBe(true); expect(document.activeElement).toBe(first);
  } finally { surface.destroy(); }
});

it('uses desktop grid columns and reports the measured canvas inset', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1200); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px'); const onInset = vi.fn(); const surface = createWorkflowResponsivePanelSurface(root, { onDismiss() {}, onInset }); document.body.append(surface.wrapper);
  vi.spyOn(surface.wrapper, 'getBoundingClientRect').mockReturnValue({ width: 900 } as DOMRect); vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ width: 600 } as DOMRect); surface.setOpen(true); surface.refresh();
  expect(root.style.gridColumn).toContain('panel-columns-default'); expect(surface.panelHost.open).toBe(true); expect(onInset).toHaveBeenLastCalledWith(300); surface.setOpen(false); expect(onInset).toHaveBeenLastCalledWith(0); surface.destroy();
});

it('uses the native modal on mobile and routes cancel to the controlled owner', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px'); const onDismiss = vi.fn(); const surface = createWorkflowResponsivePanelSurface(root, { onDismiss }); document.body.append(surface.wrapper);
  const show = vi.fn(() => surface.panelHost.setAttribute('open', '')); Object.defineProperty(surface.panelHost, 'showModal', { value: show }); surface.setOpen(true);
  expect(show).toHaveBeenCalledOnce(); const event = new Event('cancel', { cancelable: true }); surface.panelHost.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(onDismiss).toHaveBeenCalledOnce(); expect(surface.panelHost.open).toBe(true); surface.destroy();
});

it('reports an unavailable top layer once while keeping the panel reachable', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px'); const unsupported = vi.fn(); const surface = createWorkflowResponsivePanelSurface(root, { onDismiss() {}, onUnsupported: unsupported }); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost, 'showModal', { value: undefined }); surface.setOpen(true); surface.refresh(); expect(unsupported).toHaveBeenCalledOnce(); expect(surface.panelHost.open).toBe(true); surface.destroy();
});

it('uses a top-layer popover, isolates background and cleans up', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px');
  const unsupported = vi.fn(); const surface = createWorkflowResponsivePanelSurface(root, { onDismiss() {}, onUnsupported: unsupported }); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost, 'showModal', { value: undefined }); const show = vi.fn(); const hide = vi.fn(); Object.defineProperty(surface.panelHost, 'showPopover', { value: show }); Object.defineProperty(surface.panelHost, 'hidePopover', { value: hide });
  surface.setOpen(true); expect(show).toHaveBeenCalledOnce(); expect(surface.panelHost.getAttribute('popover')).toBe('manual'); expect(unsupported).not.toHaveBeenCalled(); expect(root.hasAttribute('inert')).toBe(true); expect(surface.panelHost.getAttribute('aria-modal')).toBe('true');
  surface.setOpen(false); expect(root.hasAttribute('inert')).toBe(false); expect(hide).toHaveBeenCalledOnce(); expect(surface.panelHost.hasAttribute('popover')).toBe(false); surface.destroy();
});

it('keeps the panel reachable if the popover cannot be shown', () => {
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px');
  const unsupported = vi.fn(); const surface = createWorkflowResponsivePanelSurface(root, { onDismiss() {}, onUnsupported: unsupported }); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost, 'showModal', { value: undefined }); Object.defineProperty(surface.panelHost, 'showPopover', { value: () => { throw new Error('unavailable'); } }); Object.defineProperty(surface.panelHost, 'hidePopover', { value: vi.fn() });
  surface.setOpen(true); expect(surface.panelHost.open).toBe(true); expect(surface.panelHost.hasAttribute('popover')).toBe(false); expect(unsupported).toHaveBeenCalledOnce(); surface.destroy();
});

it('shares modal isolation with a nested shortcuts dialog and restores focus', async () => {
  const { createWorkflowShortcutsDialog } = await import('../shortcuts-dialog.js'); const { bindWorkflowCanvasKeymap } = await import('../canvas-keymap.js');
  tokens(); vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600); const before = document.createElement('button'); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px');
  const surface = createWorkflowResponsivePanelSurface(root, { onDismiss() {} }); document.body.append(before, surface.wrapper); Object.defineProperty(surface.panelHost, 'showModal', { value: undefined }); Object.defineProperty(surface.panelHost, 'showPopover', { value: vi.fn() }); Object.defineProperty(surface.panelHost, 'hidePopover', { value: vi.fn() });
  const inside = document.createElement('button'); const host = document.createElement('div'); surface.panelHost.append(inside, host); const keymap = bindWorkflowCanvasKeymap(host, () => false); const shortcuts = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys() });
  before.focus(); surface.setOpen(true); expect(document.activeElement).toBe(inside); expect(before.hasAttribute('inert')).toBe(true);
  shortcuts.setOpen(true); expect(inside.hasAttribute('inert')).toBe(true); expect(host.querySelector('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
  shortcuts.setOpen(false); expect(inside.hasAttribute('inert')).toBe(false); expect(document.activeElement).toBe(inside); surface.setOpen(false); expect(before.hasAttribute('inert')).toBe(false); expect(document.activeElement).toBe(before);
  shortcuts.destroy(); keymap.destroy(); surface.destroy();
});

it('isolates and restores focus in the no-top-layer fallback and cleans up on desktop transition', () => {
  tokens(); let width=600;vi.spyOn(window,'innerWidth','get').mockImplementation(()=>width);
  const before=document.createElement('button'),root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');root.style.setProperty('--bh-breakpoint-xl','1440px');
  const unsupported=vi.fn(),dismiss=vi.fn(),surface=createWorkflowResponsivePanelSurface(root,{onDismiss:dismiss,onUnsupported:unsupported});document.body.append(before,surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  const inside=document.createElement('button');surface.panelHost.append(inside);before.focus();surface.setOpen(true);
  expect(unsupported).toHaveBeenCalledOnce();expect(before.hasAttribute('inert')).toBe(true);expect(root.hasAttribute('inert')).toBe(true);expect(surface.panelHost.getAttribute('aria-modal')).toBe('true');expect(document.activeElement).toBe(inside);
  inside.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(dismiss).toHaveBeenCalledOnce();
  width=1200;surface.refresh();expect(before.hasAttribute('inert')).toBe(false);expect(root.hasAttribute('inert')).toBe(false);expect(surface.panelHost.hasAttribute('aria-modal')).toBe(false);
  surface.setOpen(false);surface.destroy();expect(before.hasAttribute('inert')).toBe(false);
});

it('restores prior focus and background attributes when fallback closes',()=>{
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const before=document.createElement('button'),root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');
  const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){}});document.body.append(before,surface.wrapper);Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  const inside=document.createElement('button');surface.panelHost.append(inside);before.focus();surface.setOpen(true);surface.setOpen(false);
  expect(document.activeElement).toBe(before);expect(before.hasAttribute('inert')).toBe(false);expect(root.hasAttribute('aria-hidden')).toBe(false);surface.destroy();
});

it('removes fallback isolation if the unsupported callback fails',()=>{
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const before=document.createElement('button'),root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');
  const error=Error('diagnostic failed'),surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},onUnsupported(){throw error}});document.body.append(before,surface.wrapper);Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  expect(()=>surface.setOpen(true)).toThrow(error);expect(before.hasAttribute('inert')).toBe(false);expect(root.hasAttribute('inert')).toBe(false);surface.destroy();
});

it('uses a host-provided fallback portal only when the top layer is unavailable and restores the desktop panel', () => {
  tokens(); let width = 600; vi.spyOn(window,'innerWidth','get').mockImplementation(()=>width);
  const host = document.createElement('div'); const root = document.createElement('div'); const before = document.createElement('button');
  root.style.setProperty('--bh-breakpoint-lg','1024px'); document.body.append(before,host);
  const surface = createWorkflowResponsivePanelSurface(root,{onDismiss(){}, fallbackHost:host}); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined}); Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  const button = document.createElement('button'); surface.panelHost.append(button); before.focus(); surface.setOpen(true);
  expect(surface.panelHost.parentElement).toBe(host); expect(document.activeElement).toBe(button); expect(surface.wrapper.hasAttribute('inert')).toBe(true);
  width = 1200; surface.refresh(); expect(surface.panelHost.parentElement).toBe(surface.wrapper); expect(document.activeElement).toBe(button); expect(surface.wrapper.hasAttribute('inert')).toBe(false);
  surface.setOpen(false); surface.destroy(); expect(host.childElementCount).toBe(0);
});

it('keeps the native top-layer path when a fallback portal is provided', () => {
  tokens(); vi.spyOn(window,'innerWidth','get').mockReturnValue(600); const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg','1024px');
  const host=document.createElement('div'); document.body.append(host); const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:host}); document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:vi.fn()}); surface.setOpen(true);
  expect(surface.panelHost.parentElement).toBe(surface.wrapper); expect(host.childElementCount).toBe(0); surface.destroy();
});

it('rejects an unavailable or foreign-document portal instead of moving panel into it', () => {
  tokens(); vi.spyOn(window,'innerWidth','get').mockReturnValue(600); const foreign=document.implementation.createHTMLDocument('other');
  for (const host of [document.createElement('div'), foreign.body]) {
    const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:host});document.body.append(surface.wrapper);
    Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
    expect(()=>surface.setOpen(true)).toThrow(/same document/);expect(surface.panelHost.parentElement).toBe(surface.wrapper);expect(root.hasAttribute('inert')).toBe(false);surface.destroy();
  }
});

it('returns a portaled panel and clears isolation if fallback diagnostics throw', () => {
  tokens(); vi.spyOn(window,'innerWidth','get').mockReturnValue(600); const root=document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg','1024px');
  const host=document.createElement('div');document.body.append(host);const failure=new Error('diagnostic');
  const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:host,onUnsupported(){throw failure;}});document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  expect(()=>surface.setOpen(true)).toThrow(failure);expect(host.childElementCount).toBe(0);expect(surface.panelHost.parentElement).toBe(surface.wrapper);expect(surface.panelHost.hidden).toBe(true);expect(surface.wrapper.hasAttribute('inert')).toBe(false);surface.destroy();
});

it('retains the focused form control when an open desktop panel moves to the fallback portal', () => {
  tokens(); let width=1200;vi.spyOn(window,'innerWidth','get').mockImplementation(()=>width);
  const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');const host=document.createElement('div');document.body.append(host);
  const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:host});document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  const first=document.createElement('button'),second=document.createElement('button');surface.panelHost.append(first,second);surface.setOpen(true);second.focus();
  width=600;surface.refresh();expect(surface.panelHost.parentElement).toBe(host);expect(document.activeElement).toBe(second);surface.destroy();
});

it('returns the panel to the canvas when its fallback host is removed while open', async () => {
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');
  const host=document.createElement('div');document.body.append(host);const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:host});document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});const inside=document.createElement('button');surface.panelHost.append(inside);surface.setOpen(true);
  host.remove();await Promise.resolve();expect(surface.panelHost.parentElement).toBe(surface.wrapper);expect(surface.panelHost.isConnected).toBe(true);expect(document.activeElement).toBe(inside);surface.destroy();
});

it('cleans modal isolation if the canvas wrapper is removed while its portal is open', async () => {
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');const before=document.createElement('button'),host=document.createElement('div');document.body.append(before,host);
  const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:host});document.body.append(surface.wrapper);Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});surface.setOpen(true);
  expect(before.hasAttribute('inert')).toBe(true);surface.wrapper.remove();await Promise.resolve();expect(before.hasAttribute('inert')).toBe(false);expect(surface.panelHost.hidden).toBe(true);surface.destroy();
});

it('rebinds the focus trap to a closed shadow tree after its external portal is removed', async () => {
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const container=document.createElement('div'),portal=document.createElement('div');document.body.append(container,portal);const shadow=container.attachShadow({mode:'closed'});
  const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:portal});shadow.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});const first=document.createElement('button'),second=document.createElement('button');surface.panelHost.append(first,second);surface.setOpen(true);
  portal.remove();await Promise.resolve();second.focus();expect(shadow.activeElement).toBe(second);surface.destroy();
});

it('preserves nested modal ordering when a fallback portal disappears', async () => {
  const {modalStacks} = await import('../modal-isolation.js'); const {createWorkflowShortcutsDialog} = await import('../shortcuts-dialog.js'); const {bindWorkflowCanvasKeymap} = await import('../canvas-keymap.js');
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');const portal=document.createElement('div');document.body.append(portal);
  const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:portal});document.body.append(surface.wrapper);Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});
  const host=document.createElement('div');surface.panelHost.append(host);const keymap=bindWorkflowCanvasKeymap(host,()=>false);const shortcuts=createWorkflowShortcutsDialog(host,{keys:keymap.getKeys()});
  surface.setOpen(true);shortcuts.setOpen(true);const before=[...modalStacks.get(document)!];expect(before).toHaveLength(2);
  portal.remove();await Promise.resolve();expect(modalStacks.get(document)).toEqual(before);
  shortcuts.destroy();keymap.destroy();surface.destroy();
});

it('rebinds focus guards when a connected portal moves into a closed shadow root', async () => {
  tokens();vi.spyOn(window,'innerWidth','get').mockReturnValue(600);const container=document.createElement('div'),portal=document.createElement('div');document.body.append(container,portal);const shadow=container.attachShadow({mode:'closed'});
  const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1024px');const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:portal});document.body.append(surface.wrapper);
  Object.defineProperty(surface.panelHost,'showModal',{value:undefined});Object.defineProperty(surface.panelHost,'showPopover',{value:undefined});const first=document.createElement('button'),second=document.createElement('button');surface.panelHost.append(first,second);surface.setOpen(true);
  shadow.append(portal);await Promise.resolve();second.focus();expect(shadow.activeElement).toBe(second);surface.destroy();
});
