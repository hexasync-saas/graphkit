import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { bindWorkflowCanvasKeymap } from '../canvas-keymap.js';
import { createWorkflowShortcutsDialog } from '../shortcuts-dialog.js';

describe('shortcuts dialog', () => {
  it('updates key labels and translations, omits disabled actions, and restores focus on Escape', () => {
    const dom = new JSDOM('<button id="before">Before</button><div id="host"></div>'); const doc = dom.window.document;
    const host = doc.querySelector<HTMLElement>('#host')!; const before = doc.querySelector<HTMLButtonElement>('#before')!;
    const keymap = bindWorkflowCanvasKeymap(host, () => false); const changes: boolean[] = [];
    const dialog = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys(), onOpenChange: value => changes.push(value) });
    try {
      before.focus(); dialog.setOpen(true); const element = host.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(doc.activeElement).toBe(element); const label = doc.getElementById(element.getAttribute('aria-labelledby') ?? ''); expect(label && element.contains(label)).toBe(true); expect(label!.textContent?.trim()).toBe('Keyboard shortcuts'); expect(element.textContent).toContain('Next node');
      keymap.setKeys({ next: 'mod+k', find: null, help: 'h' });
      dialog.update({ keys: keymap.getKeys(), texts: { title: 'Phím tắt', description: 'Các phím và thao tác trong sơ đồ.', close: 'Đóng', actions: { next: 'Nút tiếp theo' } }, onOpenChange: value => changes.push(value) });
      expect(doc.getElementById(element.getAttribute('aria-labelledby')!)?.textContent?.trim()).toBe('Phím tắt'); expect(element.textContent).toContain('Nút tiếp theo'); expect(element.textContent).toContain('Ctrl/⌘ + k'); expect(element.textContent).not.toContain('Find a node');
      expect(doc.getElementById(element.getAttribute('aria-describedby')!)?.textContent).toBe('Các phím và thao tác trong sơ đồ.');
      element.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(dialog.isOpen()).toBe(false); expect(doc.activeElement).toBe(before); expect(changes).toEqual([true, false]);
    } finally { dialog.destroy(); keymap.destroy(); dom.window.close(); }
  });
  it('closes with its configured help key and returns focus after an outside focus attempt', () => {
    const dom = new JSDOM('<button id="outside">Outside</button><div id="host"></div>'); const doc = dom.window.document;
    const host = doc.querySelector<HTMLElement>('#host')!; const outside = doc.querySelector<HTMLButtonElement>('#outside')!;
    const keymap = bindWorkflowCanvasKeymap(host, () => false, { keys: { help: 'h' } }); const dialog = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys() });
    try {
      outside.focus(); dialog.setOpen(true); const element = host.querySelector<HTMLElement>('[role="dialog"]')!;
      element.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'h', bubbles: true })); expect(dialog.isOpen()).toBe(false);
      dialog.setOpen(true); outside.focus(); expect(element.contains(doc.activeElement)).toBe(true); dialog.setOpen(false); expect(doc.activeElement).toBe(outside);
    } finally { dialog.destroy(); keymap.destroy(); dom.window.close(); }
  });
  it('collapses the four Shift+arrow moves into one source-style row, and lists keys when modifiers differ or a move is off', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const keymap = bindWorkflowCanvasKeymap(host, () => false); const dialog = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys() });
    const moveRows = () => [...host.querySelectorAll('dd')].filter(item => item.textContent === 'Move selected nodes' && item.previousElementSibling?.textContent !== 'Drag').map(item => item.previousElementSibling!);
    try {
      dialog.setOpen(true);
      expect(moveRows()).toHaveLength(1); expect(moveRows()[0]!.textContent).toBe('Shift + ↑ ↓ ← →'); expect(moveRows()[0]!.querySelectorAll('kbd')).toHaveLength(1);
      expect(host.textContent).not.toContain('Move up');
      keymap.setKeys({ moveLeft: 'alt+arrowleft', moveRight: null }); dialog.update({ keys: keymap.getKeys(), texts: { move: 'Di chuyển' } });
      const row = [...host.querySelectorAll('dd')].find(item => item.textContent === 'Di chuyển')!.previousElementSibling!;
      expect(row.textContent).toBe('Shift + ↑ / Shift + ↓ / Alt + ←'); expect(row.querySelectorAll('kbd')).toHaveLength(3);
      keymap.setKeys({ moveUp: null, moveDown: null, moveLeft: null, moveRight: null }); dialog.update({ keys: keymap.getKeys(), texts: { move: 'Di chuyển' } });
      expect(host.textContent).not.toContain('Di chuyển');
    } finally { dialog.destroy(); keymap.destroy(); dom.window.close(); }
  });
  it('allows translated key and pointer gesture names without changing bindings', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const keymap = bindWorkflowCanvasKeymap(host, () => false, { keys: { next: 'mod+k' } });
    const dialog = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys(), texts: { keys: { mod: 'Điều khiển', backspace: 'Xóa lùi' }, gestures: { drag: 'Kéo', shiftDrag: 'Shift và kéo', modClick: 'Điều khiển và nhấn', backArrow: 'Alt và trái' } } });
    try {
      dialog.setOpen(true); const text = host.textContent!;
      expect(text).toContain('Điều khiển + k'); expect(text).toContain('Kéo'); expect(text).toContain('Shift và kéo'); expect(text).toContain('Điều khiển và nhấn'); expect(text).toContain('Xóa lùi'); expect(text).toContain('Alt và trái');
      expect(keymap.getKeys().next).toEqual(['mod+k']);
    } finally { dialog.destroy(); keymap.destroy(); dom.window.close(); }
  });
  it('traps Tab and Shift+Tab with multiple, one, or no focusable controls', () => {
    const dom = new JSDOM('<button id="before">Before</button><div id="host"></div>'); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
    const before = doc.querySelector<HTMLButtonElement>('#before')!; const map = bindWorkflowCanvasKeymap(host, () => false); const dialog = createWorkflowShortcutsDialog(host, { keys: map.getKeys() });
    const tab = (target: Element, shiftKey = false) => { const event = new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }); target.dispatchEvent(event); return event.defaultPrevented; };
    try {
      before.focus(); dialog.setOpen(true); const modal = host.querySelector<HTMLElement>('[role="dialog"]')!; const close = modal.querySelector<HTMLButtonElement>('button')!;
      const extra = doc.createElement('button'); extra.textContent = 'Extra'; modal.append(extra);
      for (const modifier of ['ctrlKey', 'metaKey', 'altKey'] as const) for (const shiftKey of [false, true]) {
        close.focus(); const event = new dom.window.KeyboardEvent('keydown', { key: 'Tab', [modifier]: true, shiftKey, bubbles: true, cancelable: true }); close.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false); expect(doc.activeElement).toBe(close);
      }
      close.focus(); expect(tab(close, true)).toBe(true); expect(doc.activeElement).toBe(extra);
      expect(tab(extra)).toBe(true); expect(doc.activeElement).toBe(close);
      extra.disabled = true; expect(tab(close)).toBe(true); expect(doc.activeElement).toBe(close);
      close.disabled = true; expect(tab(close)).toBe(true); expect(doc.activeElement).toBe(modal);
      before.focus(); expect(doc.activeElement).toBe(modal);
      modal.blur(); doc.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(dialog.isOpen()).toBe(false); expect(doc.activeElement).toBe(before);
    } finally { dialog.destroy(); map.destroy(); dom.window.close(); }
  });
  it('traps only the top dialog and restores focus through out-of-order closure', () => {
    const dom = new JSDOM('<button id="before">Before</button><div id="a"></div><div id="b"></div>'); const doc = dom.window.document;
    const before = doc.querySelector<HTMLButtonElement>('#before')!; const a = doc.querySelector<HTMLElement>('#a')!; const b = doc.querySelector<HTMLElement>('#b')!; const map = bindWorkflowCanvasKeymap(a, () => false);
    const first = createWorkflowShortcutsDialog(a, { keys: map.getKeys() }); const second = createWorkflowShortcutsDialog(b, { keys: map.getKeys() });
    try {
      before.focus(); first.setOpen(true); const firstModal = a.querySelector<HTMLElement>('[role="dialog"]')!;
      second.setOpen(true); const secondModal = b.querySelector<HTMLElement>('[role="dialog"]')!;
      firstModal.focus(); expect(secondModal.contains(doc.activeElement)).toBe(true);
      second.setOpen(false); expect(firstModal.contains(doc.activeElement)).toBe(true);
      second.setOpen(true); first.setOpen(false); expect(secondModal.contains(doc.activeElement)).toBe(true);
      second.setOpen(false); expect(doc.activeElement).toBe(before);
    } finally { first.destroy(); second.destroy(); map.destroy(); dom.window.close(); }
  });
  it('keeps instances independent and cleans up even if a close observer throws', () => {
    const dom = new JSDOM('<div id="a"></div><div id="b"></div>'); const doc = dom.window.document;
    const a = doc.querySelector<HTMLElement>('#a')!; const b = doc.querySelector<HTMLElement>('#b')!; const map = bindWorkflowCanvasKeymap(a, () => false);
    const first = createWorkflowShortcutsDialog(a, { keys: map.getKeys(), onOpenChange: open => { if (!open) throw new Error('close failed'); } });
    const second = createWorkflowShortcutsDialog(b, { keys: map.getKeys() });
    try {
      first.setOpen(true); expect(second.isOpen()).toBe(false); second.setOpen(true);
      expect(a.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby')).not.toBe(b.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby'));
      expect(a.querySelector('[role="dialog"]')?.getAttribute('aria-describedby')).not.toBe(b.querySelector('[role="dialog"]')?.getAttribute('aria-describedby'));
      expect(() => first.destroy()).toThrow('close failed'); expect(a.querySelector('[role="dialog"]')).toBeNull(); expect(second.isOpen()).toBe(true);
      expect(() => first.setOpen(true)).toThrow(/disposed/i);
    } finally { first.destroy(); second.destroy(); map.destroy(); dom.window.close(); }
  });
  it('isolates canvas background, locks scroll, and restores original host state across nested dialogs', () => {
    const dom = new JSDOM('<div class="graphkit-canvas"><button id="trigger">Open</button><div id="already" inert="host" aria-hidden="false"></div><div id="a"></div><div id="b"></div></div><aside id="outside">Other app</aside>'); const doc = dom.window.document;
    doc.documentElement.style.setProperty('overflow', 'scroll', 'important'); const originalPriority = doc.documentElement.style.getPropertyPriority('overflow'); doc.body.style.overflow = 'auto';
    const a = doc.querySelector<HTMLElement>('#a')!; const b = doc.querySelector<HTMLElement>('#b')!; const trigger = doc.querySelector<HTMLButtonElement>('#trigger')!; const already = doc.querySelector<HTMLElement>('#already')!; const outside = doc.querySelector<HTMLElement>('#outside')!;
    const map = bindWorkflowCanvasKeymap(a, () => false); const first = createWorkflowShortcutsDialog(a, { keys: map.getKeys() }); const second = createWorkflowShortcutsDialog(b, { keys: map.getKeys() });
    try {
      trigger.focus(); first.setOpen(true);
      expect(trigger.hasAttribute('inert')).toBe(true); expect(trigger.getAttribute('aria-hidden')).toBe('true'); expect(outside.hasAttribute('inert')).toBe(false);
      expect(doc.documentElement.style.overflow).toBe('hidden'); expect(doc.body.style.overflow).toBe('hidden');
      second.setOpen(true); expect(b.hasAttribute('inert')).toBe(false); expect(a.querySelector('[data-workflow-shortcuts]')?.getAttribute('aria-hidden')).toBe('true');
      first.destroy(); expect(trigger.hasAttribute('inert')).toBe(true); expect(doc.body.style.overflow).toBe('hidden');
      second.destroy(); expect(trigger.hasAttribute('inert')).toBe(false); expect(trigger.hasAttribute('aria-hidden')).toBe(false);
      expect(already.getAttribute('inert')).toBe('host'); expect(already.getAttribute('aria-hidden')).toBe('false');
      expect(doc.documentElement.style.getPropertyValue('overflow')).toBe('scroll'); expect(doc.documentElement.style.getPropertyPriority('overflow')).toBe(originalPriority); expect(doc.body.style.overflow).toBe('auto'); expect(doc.activeElement).toBe(trigger);
    } finally { first.destroy(); second.destroy(); map.destroy(); dom.window.close(); }
  });
  it('isolates newly added canvas content and preserves host changes made while open', async () => {
    const dom = new JSDOM('<div class="graphkit-canvas"><button id="target">Target</button><div id="host"></div></div>'); const doc = dom.window.document;
    const host = doc.querySelector<HTMLElement>('#host')!; const root = host.parentElement!; const target = doc.querySelector<HTMLElement>('#target')!;
    const map = bindWorkflowCanvasKeymap(host, () => false); const dialog = createWorkflowShortcutsDialog(host, { keys: map.getKeys() });
    try {
      dialog.setOpen(true); const added = doc.createElement('button'); root.append(added); await Promise.resolve();
      expect(added.hasAttribute('inert')).toBe(true); expect(added.getAttribute('aria-hidden')).toBe('true');
      target.setAttribute('aria-hidden', 'false'); doc.body.style.overflow = 'clip'; dialog.destroy();
      expect(target.getAttribute('aria-hidden')).toBe('false'); expect(target.hasAttribute('inert')).toBe(false); expect(added.hasAttribute('inert')).toBe(false); expect(doc.body.style.overflow).toBe('clip');
    } finally { dialog.destroy(); map.destroy(); dom.window.close(); }
  });
});

it.each(['open', 'closed'] as const)('traps and restores dialog focus in a %s shadow root', mode => {
  const dom = new JSDOM('<div id="outer"></div><button id="outside">Outside</button>'); const doc = dom.window.document;
  const shadow = doc.querySelector<HTMLElement>('#outer')!.attachShadow({ mode }); const before = doc.createElement('button'); const host = doc.createElement('div'); shadow.append(before, host);
  const keys = bindWorkflowCanvasKeymap(host, () => false); const dialog = createWorkflowShortcutsDialog(host, { keys: keys.getKeys() });
  try {
    before.focus(); dialog.setOpen(true); const modal = host.querySelector<HTMLElement>('[role=dialog]')!; const close = modal.querySelector<HTMLButtonElement>('button')!;
    const extra = doc.createElement('button'); modal.append(extra); extra.focus(); expect(shadow.activeElement).toBe(extra);
    extra.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true })); expect(shadow.activeElement).toBe(close);
    close.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, composed: true, cancelable: true })); expect(shadow.activeElement).toBe(extra);
    doc.querySelector<HTMLButtonElement>('#outside')!.focus(); expect(modal.contains(shadow.activeElement)).toBe(true);
    dialog.setOpen(false); expect(shadow.activeElement).toBe(before);
  } finally { dialog.destroy(); keys.destroy(); dom.window.close(); }
});

it('keeps the top dialog in control across nested closed shadow roots', () => {
  const dom = new JSDOM('<div id="outer"></div>'); const doc = dom.window.document;
  const shadow = doc.querySelector<HTMLElement>('#outer')!.attachShadow({ mode: 'closed' }); const before = doc.createElement('button'); const host = doc.createElement('div'); shadow.append(before, host);
  const keys = bindWorkflowCanvasKeymap(host, () => false); const first = createWorkflowShortcutsDialog(host, { keys: keys.getKeys() });
  try {
    before.focus(); first.setOpen(true); const firstModal = host.querySelector<HTMLElement>('[role=dialog]')!; const nestedHost = doc.createElement('div'); firstModal.append(nestedHost);
    const inner = nestedHost.attachShadow({ mode: 'closed' }); const secondHost = doc.createElement('div'); inner.append(secondHost);
    const second = createWorkflowShortcutsDialog(secondHost, { keys: keys.getKeys() });
    try { second.setOpen(true); const secondModal = secondHost.querySelector<HTMLElement>('[role=dialog]')!; expect(inner.activeElement).toBe(secondModal); firstModal.focus(); expect(inner.activeElement).toBe(secondModal.querySelector('button')); second.setOpen(false); expect(shadow.activeElement).toBe(firstModal); }
    finally { second.destroy(); }
    first.setOpen(false); expect(shadow.activeElement).toBe(before);
  } finally { first.destroy(); keys.destroy(); dom.window.close(); }
});

it('uses Beehexa target and focus tokens on the dialog close control', () => {
  const dom=new JSDOM('<button id="before">Before</button><div id="host"></div>');const doc=dom.window.document;const host=doc.querySelector<HTMLElement>('#host')!;
  const keymap=bindWorkflowCanvasKeymap(host,()=>false);const dialog=createWorkflowShortcutsDialog(host,{keys:keymap.getKeys()});
  try {
    doc.querySelector<HTMLButtonElement>('#before')!.focus();dialog.setOpen(true);const button=host.querySelector<HTMLButtonElement>('[role=dialog] button')!;
    expect(button.style.minWidth).toContain('--bh-size-target-touch');expect(button.style.minHeight).toContain('--bh-size-target-touch');
    button.focus();expect(button.getAttribute('aria-label')).toBeTruthy();button.click();expect(dialog.isOpen()).toBe(false);expect(doc.activeElement?.id).toBe('before');
  } finally {dialog.destroy();keymap.destroy();dom.window.close();}
});

it('leaves wheel scrolling and browser zoom available inside the shortcuts dialog', () => {
  const dom=new JSDOM('<div id="host"></div>');const doc=dom.window.document;const host=doc.querySelector<HTMLElement>('#host')!;let bubbled=0;host.addEventListener('wheel',()=>bubbled++);
  const keymap=bindWorkflowCanvasKeymap(host,()=>false);const dialog=createWorkflowShortcutsDialog(host,{keys:keymap.getKeys()});
  try {dialog.setOpen(true);const surface=host.querySelector<HTMLElement>('[role=dialog]')!;for(const ctrlKey of [false,true]) {const event=new dom.window.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:30,ctrlKey});surface.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);} expect(bubbled).toBe(0);}
  finally {dialog.destroy();keymap.destroy();dom.window.close();}
});

it('does not consume a browser shortcut configured as the help key while open', () => {
  const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
  const keymap = bindWorkflowCanvasKeymap(host, () => false, { keys: { help: 'ctrl+f' } });
  const dialog = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys() });
  try {
    dialog.setOpen(true); const focused = dom.window.document.activeElement!;
    const event = new dom.window.KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }); focused.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false); expect(host.querySelector('[role="dialog"]')?.hasAttribute('hidden')).toBe(false);
  } finally { dialog.destroy(); keymap.destroy(); dom.window.close(); }
});

it('leaves prevented, composing and modified Escape to the host while preserving explicit help bindings', () => {
  const dom = new JSDOM('<button id="before">Before</button><div id="host"></div>'); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!; const before = doc.querySelector<HTMLButtonElement>('#before')!;
  const keymap = bindWorkflowCanvasKeymap(host, () => false); const prevent = (event: KeyboardEvent) => event.preventDefault(); let bubbled = 0;
  doc.addEventListener('keydown', () => { bubbled++; }); doc.addEventListener('keydown', prevent, true);
  const dialog = createWorkflowShortcutsDialog(host, { keys: keymap.getKeys() });
  try {
    before.focus(); dialog.setOpen(true); const element = host.querySelector<HTMLElement>('[role="dialog"]')!;
    const key = (options: KeyboardEventInit = {}) => { const event = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...options }); element.dispatchEvent(event); return event; };
    // A host-prevented Escape is left to the host: the dialog stays open and keeps focus.
    key(); expect(dialog.isOpen()).toBe(true); expect(doc.activeElement).toBe(element); doc.removeEventListener('keydown', prevent, true);
    for (const modifiers of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) expect(key(modifiers).defaultPrevented).toBe(false);
    expect(dialog.isOpen()).toBe(true); expect(doc.activeElement).toBe(element); expect(bubbled).toBe(6);
    expect(key().defaultPrevented).toBe(true); expect(dialog.isOpen()).toBe(false); expect(doc.activeElement).toBe(before); expect(bubbled).toBe(6);
    keymap.setKeys({ help: 'ctrl+escape' }); dialog.update({ keys: keymap.getKeys() }); dialog.setOpen(true);
    expect(key({ ctrlKey: true }).defaultPrevented).toBe(true); expect(dialog.isOpen()).toBe(false);
  } finally { dialog.destroy(); keymap.destroy(); dom.window.close(); }
});

it.each(['light', 'open'] as const)('lets host capture prevent dialog keys in %s DOM', mode => {
  const dom = new JSDOM('<div id="mount"></div>'); const doc = dom.window.document; const mount = doc.querySelector<HTMLElement>('#mount')!;
  const tree = mode === 'light' ? mount : mount.attachShadow({ mode }); const host = doc.createElement('div'); tree.append(host);
  const map = bindWorkflowCanvasKeymap(host, () => false, { keys: { help: 'h' } }); const prevent = (event: KeyboardEvent) => event.preventDefault(); let captures = 0; const onKey = (event: KeyboardEvent) => { captures++; prevent(event); };
  host.addEventListener('keydown', onKey, true); const dialog = createWorkflowShortcutsDialog(host, { keys: map.getKeys() });
  try {
    dialog.setOpen(true); const element = host.querySelector<HTMLElement>('[role="dialog"]')!; const close = element.querySelector<HTMLButtonElement>('button')!; const extra = doc.createElement('button'); element.append(extra); close.focus();
    const key = (value: string, target: HTMLElement = close) => { const event = new dom.window.KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true }); target.dispatchEvent(event); return event; };
    key('Escape'); expect(dialog.isOpen()).toBe(true);
    key('h'); expect(dialog.isOpen()).toBe(true);
    extra.focus(); key('Tab', extra); expect((mode === 'light' ? doc.activeElement : (tree as ShadowRoot).activeElement)).toBe(close); expect(captures).toBe(3);
    host.removeEventListener('keydown', onKey, true); key('Escape'); expect(dialog.isOpen()).toBe(false);
  } finally { dialog.destroy(); map.destroy(); dom.window.close(); }
});

it('keeps closed-shadow dialog and outside-host Escape on the document capture path', () => {
  const dom = new JSDOM('<div id="outer"></div>'); const doc = dom.window.document; const outer = doc.querySelector<HTMLElement>('#outer')!; const shadow = outer.attachShadow({ mode: 'closed' }); const host = doc.createElement('div'); shadow.append(host);
  const map = bindWorkflowCanvasKeymap(host, () => false); let calls = 0; outer.addEventListener('keydown', () => { calls++; }); const dialog = createWorkflowShortcutsDialog(host, { keys: map.getKeys() });
  try { dialog.setOpen(true); const event = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }); outer.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(calls).toBe(0); expect(dialog.isOpen()).toBe(false); }
  finally { dialog.destroy(); map.destroy(); dom.window.close(); }
});

it('lets the top modal host prevent Escape without activating the lower modal', () => {
  const dom = new JSDOM('<button id="before">Before</button><div id="a"></div><div id="b"></div>'); const doc = dom.window.document; const a = doc.querySelector<HTMLElement>('#a')!; const b = doc.querySelector<HTMLElement>('#b')!;
  const map = bindWorkflowCanvasKeymap(a, () => false); const first = createWorkflowShortcutsDialog(a, { keys: map.getKeys() }); const prevent = (event: KeyboardEvent) => event.preventDefault(); b.addEventListener('keydown', prevent, true); const second = createWorkflowShortcutsDialog(b, { keys: map.getKeys() });
  try {
    first.setOpen(true); const lower = a.querySelector<HTMLElement>('[role="dialog"]')!; second.setOpen(true); const top = b.querySelector<HTMLElement>('[role="dialog"]')!;
    const escape = () => top.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    escape(); expect(first.isOpen()).toBe(true); expect(second.isOpen()).toBe(true); expect(doc.activeElement).toBe(top);
    b.removeEventListener('keydown', prevent, true); escape(); expect(second.isOpen()).toBe(false); expect(first.isOpen()).toBe(true); expect(doc.activeElement).toBe(lower);
  } finally { second.destroy(); first.destroy(); map.destroy(); dom.window.close(); }
});

it.each(['light', 'open'] as const)('retains document capture for Escape outside the %s modal', mode => {
  const dom = new JSDOM('<button id="outside">Outside</button><div id="mount"></div>'); const doc = dom.window.document; const outside = doc.querySelector<HTMLButtonElement>('#outside')!; const mount = doc.querySelector<HTMLElement>('#mount')!; const tree = mode === 'light' ? mount : mount.attachShadow({ mode }); const host = doc.createElement('div'); tree.append(host);
  const map = bindWorkflowCanvasKeymap(host, () => false); const dialog = createWorkflowShortcutsDialog(host, { keys: map.getKeys() }); let calls = 0; outside.addEventListener('keydown', () => { calls++; });
  try { dialog.setOpen(true); const event = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }); outside.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(calls).toBe(0); expect(dialog.isOpen()).toBe(false); }
  finally { dialog.destroy(); map.destroy(); dom.window.close(); }
});

it('renders shortcut alternatives as semantic keycaps with unchanged text and host-fit variables', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;
  const keymap=bindWorkflowCanvasKeymap(host,()=>false);keymap.setKeys({find:['mod+k','/']});
  const dialog=createWorkflowShortcutsDialog(host,{keys:keymap.getKeys(),groups:[{title:'Find',rows:[{actions:'find',label:'Find a node'}]}]});
  try {dialog.setOpen(true);const row=[...host.querySelectorAll('dt')].find(item=>item.textContent?.includes('Ctrl/⌘ + k'))!;
    expect(row.textContent).toBe('Ctrl/⌘ + k / /');expect(row.querySelectorAll('kbd')).toHaveLength(2);
    const cap=row.querySelector<HTMLElement>('kbd')!;expect(cap.style.fontFamily).toContain('--graphkit-font-mono');expect(cap.style.background).toContain('--graphkit-kbd-fill');expect(cap.style.borderWidth).toContain('--graphkit-kbd-border-width');
  } finally {dialog.destroy();keymap.destroy();dom.window.close();}
});
