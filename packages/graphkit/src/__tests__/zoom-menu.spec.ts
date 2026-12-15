// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowZoomMenu } from '../zoom-menu.js';

afterEach(() => document.body.replaceChildren());
it('keeps the newer zoom texts when a localization callback updates the menu', () => {
  const host = document.createElement('div'); document.body.append(host);
  const base = { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} };
  const menu = createWorkflowZoomMenu(host, base);
  try {
    menu.update({ ...base, zoom: 1.25, texts: { fit: 'Old fit', zoomLevel: percent => {
      menu.update({ ...base, zoom: 1.5, texts: { fit: 'New fit', zoomLevel: value => `New ${value}` } });
      return `Old ${percent}`;
    } } });
    expect(host.querySelector('[aria-haspopup=menu]')?.getAttribute('aria-label')).toBe('New 150');
    expect(host.querySelector('[aria-haspopup=menu]')?.textContent).toBe('150 %');
    expect([...host.querySelectorAll('[role=menuitem]')].at(-1)?.textContent).toBe('New fit');
  } finally { menu.destroy(); }
});
it('keeps a reentrant update made while a fallback change restores focus', () => {
  const surface = document.createElement('div'); const host = document.createElement('div'); surface.append(host); document.body.append(surface);
  const base = { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} };
  const menu = createWorkflowZoomMenu(host, base); const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
  try {
    menu.setOpen(true);
    trigger.addEventListener('focus', () => menu.update({ ...base, zoom: 1.5 }), { once: true });
    menu.update({ ...base, zoom: 1.25, fallbackSurface: surface });
    expect(trigger.textContent).toBe('150 %');
  } finally { menu.destroy(); }
});
it.each(['open', 'closed'] as const)('uses the nearest shadow-host language for menu typeahead (%s)', mode => {
  const previous = document.documentElement.lang; document.documentElement.lang = 'en';
  const outer = document.createElement('div'); outer.lang = 'tr'; document.body.append(outer);
  const shadow = outer.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {}, texts: { fit: 'Işık' } });
  try {
    menu.setOpen(true); const first = host.querySelector<HTMLButtonElement>('[role=menuitem]')!;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ı', bubbles: true, cancelable: true }));
    expect(shadow.activeElement?.textContent).toBe('Işık');
  } finally { menu.destroy(); document.documentElement.lang = previous; }
});
it('uses a slot language and respects a nearer language override', () => {
  const outer = document.createElement('div'); outer.lang = 'en'; document.body.append(outer);
  const shadow = outer.attachShadow({ mode: 'open' }); const slot = document.createElement('slot'); slot.lang = 'tr'; shadow.append(slot);
  const host = document.createElement('div'); outer.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {}, texts: { fit: 'Işık' } });
  try {
    menu.setOpen(true); let first = host.querySelector<HTMLButtonElement>('[role=menuitem]')!;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ı', bubbles: true, cancelable: true }));
    expect(document.activeElement?.textContent).toBe('Işık');
    menu.setOpen(false); host.lang = 'en'; menu.setOpen(true); first = host.querySelector<HTMLButtonElement>('[role=menuitem]')!;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ı', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);
  } finally { menu.destroy(); }
});
it('scrolls only the menu to reveal keyboard focus and stops when focus closes it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const control = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} });
  const popup = host.querySelector<HTMLElement>('[role=menu]')!;
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
  Object.defineProperties(popup, { offsetHeight: { value: 100 }, clientHeight: { value: 90 }, clientTop: { value: 5 } });
  vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 100, height: 100 } as DOMRect);
  vi.spyOn(buttons[5]!, 'getBoundingClientRect').mockReturnValue({ top: 110, bottom: 130, height: 20 } as DOMRect);
  try {
    control.setOpen(true); popup.scrollTop = 0; buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(buttons[5]); expect(popup.scrollTop).toBe(35);
    popup.scrollTop = 0; buttons[0]!.focus(); buttons[5]!.addEventListener('focus', () => control.setOpen(false), { once: true });
    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })); expect(popup.scrollTop).toBe(0);
  } finally { control.destroy(); }
});
it.each(['open', 'closed'] as const)('closes when keyboard focus leaves the menu in %s shadow without stealing focus', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode });
  const host = document.createElement('div'); const outside = document.createElement('button'); shadow.append(host, outside);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} });
  const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!; trigger.click();
  const items = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
  items[1]!.focus(); expect(trigger.getAttribute('aria-expanded')).toBe('true');
  outside.focus(); expect(shadow.activeElement).toBe(outside); expect(trigger.getAttribute('aria-expanded')).toBe('false');
  menu.destroy();
});
it('offers controlled presets, keyboard navigation and localized runtime updates', () => {
  const host = document.createElement('div'); document.body.append(host); const zoom = vi.fn(); const fit = vi.fn();
  const options = { zoom: 1, minZoom: .75, maxZoom: 1.5, onZoomTo: zoom, onFit: fit, onError: vi.fn() };
  const menu = createWorkflowZoomMenu(host, options); const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
  expect(trigger.textContent).toBe('100 %'); trigger.click(); const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
  expect(buttons.map(button => button.disabled)).toEqual([true, false, false, false, true, false]); expect(document.activeElement).toBe(buttons[1]);
  buttons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); expect(document.activeElement).toBe(buttons[2]);
  buttons[2]!.click(); expect(zoom).toHaveBeenCalledWith(1, { duration: 200 }); expect(document.activeElement).toBe(trigger); expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(trigger.textContent).toBe('100 %'); menu.update({ ...options, zoom: 1.25, reducedMotion: true, texts: { zoomLevel: percent => `Thu phóng ${percent} %`, fit: 'Vừa khung' } });
  expect(trigger.getAttribute('aria-label')).toBe('Thu phóng 125 %'); trigger.click(); expect(buttons.at(-1)!.textContent).toBe('Vừa khung'); buttons.at(-1)!.click(); expect(fit).toHaveBeenCalledWith({ duration: 0 });
  menu.destroy(); expect(host.children).toHaveLength(0);
});

it('closes on Escape or outside input, restores focus only when appropriate and reports errors', async () => {
  const host = document.createElement('div'); const outside = document.createElement('button'); document.body.append(host, outside);
  const error = new Error('zoom failed'); const onError = vi.fn();
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo: () => Promise.reject(error), onFit() {}, onError });
  const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!; trigger.click();
  const first = host.querySelector<HTMLButtonElement>('[role=menuitem]')!;
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); expect(document.activeElement).toBe(trigger);
  trigger.click(); outside.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); expect(trigger.getAttribute('aria-expanded')).toBe('false');
  trigger.click(); first.click(); await Promise.resolve(); await Promise.resolve(); expect(onError).toHaveBeenCalledWith(error);
  menu.destroy(); expect(() => menu.setOpen(true)).toThrow(/destroyed/);
});

it('distinguishes inside and outside pointer events through nested closed shadow roots', () => {
  const outerHost = document.createElement('div'); document.body.append(outerHost); const outer = outerHost.attachShadow({ mode: 'closed' });
  const innerHost = document.createElement('div'); const sibling = document.createElement('button'); outer.append(innerHost, sibling);
  const inner = innerHost.attachShadow({ mode: 'closed' }); const host = document.createElement('div'); inner.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} });
  const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!; trigger.click();
  const first = host.querySelector<HTMLButtonElement>('[role=menuitem]')!;
  first.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); expect(trigger.getAttribute('aria-expanded')).toBe('true');
  sibling.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); expect(trigger.getAttribute('aria-expanded')).toBe('false');
  trigger.click(); first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })); expect(inner.activeElement).toBe(trigger);
  menu.destroy(); outerHost.remove();
});

it('uses a same-tree fallback surface, clamps placement and restores focus without Popover API', () => {
  const surface = document.createElement('div'); const controls = document.createElement('div'); surface.append(controls); document.body.append(surface);
  Object.defineProperties(surface, { offsetWidth: { value: 300 }, offsetHeight: { value: 200 }, clientWidth: { value: 300 }, clientHeight: { value: 200 } });
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, right: 310, bottom: 220, width: 300, height: 200 } as DOMRect);
  vi.spyOn(controls, 'getBoundingClientRect').mockReturnValue({ left: 170, top: 190, right: 300, bottom: 215, width: 130, height: 25 } as DOMRect);
  const menu = createWorkflowZoomMenu(controls, { zoom: 1, minZoom: .5, maxZoom: 2, fallbackSurface: surface, onZoomTo() {}, onFit() {}, onError() {} });
  const trigger = controls.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!; const popup = controls.querySelector<HTMLElement>('[role=menu]')!;
  expect(typeof popup.showPopover).toBe('undefined');
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({ left: 250, top: 190, right: 290, bottom: 215, width: 40, height: 25 } as DOMRect);
  vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 80, bottom: 100, width: 80, height: 100 } as DOMRect);
  trigger.click(); expect(popup.parentElement).toBe(surface); expect(popup.style.left).toBe('220px'); expect(popup.style.top).toBe('66px');
  expect(menu.containsFocus()).toBe(true); popup.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(trigger); expect(controls.contains(popup)).toBe(true); menu.destroy(); surface.remove();
});

it.each(['open', 'closed'] as const)('moves to first and last enabled zoom items with Home and End in %s shadow', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({mode});
  const host = document.createElement('div'); shadow.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .75, maxZoom: 1.5, onZoomTo() {}, onFit() {}, onError() {} });
  host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!.click();
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
  const end = new KeyboardEvent('keydown', {key:'End', bubbles:true, composed:true, cancelable:true}); buttons[1]!.dispatchEvent(end);
  expect(end.defaultPrevented).toBe(true); expect(shadow.activeElement).toBe(buttons.at(-1));
  const home = new KeyboardEvent('keydown', {key:'Home', bubbles:true, composed:true, cancelable:true}); buttons.at(-1)!.dispatchEvent(home);
  expect(home.defaultPrevented).toBe(true); expect(shadow.activeElement).toBe(buttons[1]); menu.destroy();
});

it('leaves modified navigation keys to the browser while the zoom menu is open', () => {
  const host = document.createElement('div'); document.body.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} });
  try {
    host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!.click();
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')]; buttons[1]!.focus();
    for (const init of [{ key: 'Home', ctrlKey: true }, { key: 'End', metaKey: true }, { key: 'ArrowUp', altKey: true }, { key: 'ArrowDown', shiftKey: true }]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }); buttons[1]!.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false); expect(document.activeElement).toBe(buttons[1]);
    }
  } finally { menu.destroy(); host.remove(); }
});

it('opens with ArrowDown and finds the localized action by letter without capturing modified keys', () => {
  vi.useFakeTimers();
  try {
    const schedule = vi.spyOn(window, 'setTimeout'); const cancel = vi.spyOn(window, 'clearTimeout');
    const host = document.createElement('div'); host.lang = 'vi'; document.body.append(host); const fit = vi.fn();
    const menu = createWorkflowZoomMenu(host, {zoom:1, minZoom:.5, maxZoom:2, onZoomTo() {}, onFit:fit, onError() {}, texts:{fit:'Vừa khung'}});
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
    const open = new KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true, cancelable:true}); trigger.dispatchEvent(open);
    const items = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')]; expect(open.defaultPrevented).toBe(true); expect(document.activeElement).toBe(items[0]);
    const letter = new KeyboardEvent('keydown', {key:'v', bubbles:true, cancelable:true}); items[0]!.dispatchEvent(letter);
    expect(letter.defaultPrevented).toBe(true); expect(document.activeElement).toBe(items.at(-1));
    const modified = new KeyboardEvent('keydown', {key:'v', ctrlKey:true, bubbles:true, cancelable:true}); items.at(-1)!.dispatchEvent(modified); expect(modified.defaultPrevented).toBe(false);
    const composing = new KeyboardEvent('keydown', {key:'v', isComposing:true, bubbles:true, cancelable:true}); items.at(-1)!.dispatchEvent(composing); expect(composing.defaultPrevented).toBe(false);
    vi.advanceTimersByTime(701); const upper = new KeyboardEvent('keydown', {key:'V', bubbles:true, cancelable:true}); items[0]!.dispatchEvent(upper); expect(document.activeElement).toBe(items.at(-1));
    const typeaheadTimer = schedule.mock.results.at(-1)!.value;
    menu.destroy(); expect(cancel).toHaveBeenCalledWith(typeaheadTimer); expect(fit).not.toHaveBeenCalled();
  } finally { vi.restoreAllMocks(); vi.useRealTimers(); }
});

it('finds numeric zoom presets by typing their visible labels', () => {
  vi.useFakeTimers();
  const host = document.createElement('div'); document.body.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .75, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} });
  try {
    menu.setOpen(true);
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
    const send = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      (document.activeElement as HTMLElement).dispatchEvent(event); return event;
    };
    expect(send('2').defaultPrevented).toBe(true); expect(document.activeElement).toBe(buttons[4]);
    vi.advanceTimersByTime(701);
    expect(send('1').defaultPrevented).toBe(true); expect(document.activeElement).toBe(buttons[2]);
    expect(send('5').defaultPrevented).toBe(true); expect(document.activeElement).toBe(buttons[3]);
    vi.advanceTimersByTime(701);
    expect(send('5').defaultPrevented).toBe(false); expect(document.activeElement).toBe(buttons[3]);
    expect(send('7', { ctrlKey: true }).defaultPrevented).toBe(false); expect(document.activeElement).toBe(buttons[3]);
  } finally { menu.destroy(); host.remove(); vi.useRealTimers(); }
});

it('shares Beehexa target styles with zoom menus moved to a same-tree fallback surface', () => {
  const surface=document.createElement('div'); const a=document.createElement('div'); const b=document.createElement('div'); surface.append(a,b); document.body.append(surface);
  const options={zoom:1,minZoom:.5,maxZoom:2,onZoomTo(){},onFit(){},onError(){},fallbackSurface:surface};
  const first=createWorkflowZoomMenu(a,options); const second=createWorkflowZoomMenu(b,options);
  const styles=document.head.querySelectorAll<HTMLStyleElement>('[data-workflow-zoom-style]'); expect(styles).toHaveLength(1);
  expect(styles[0]!.textContent).toContain('--bh-size-target-minimum'); expect(styles[0]!.textContent).toContain('--bh-size-target-touch'); expect(styles[0]!.textContent).toContain('[data-workflow-zoom-options]>button');
  first.setOpen(true); expect(surface.querySelector('[data-workflow-zoom-options] [role=menuitem]')).not.toBeNull();
  first.destroy(); expect(document.head.querySelectorAll('[data-workflow-zoom-style]')).toHaveLength(1);
  second.destroy(); expect(document.head.querySelectorAll('[data-workflow-zoom-style]')).toHaveLength(0); surface.remove();
});

it('does not reopen or invoke actions from retained controls after destroy', () => {
  const host = document.createElement('div'); document.body.append(host); const onZoomTo = vi.fn(); const onFit = vi.fn();
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo, onFit, onError: vi.fn() });
  const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!; const item = host.querySelector<HTMLButtonElement>('[role=menuitem]')!;
  const hostListener = vi.fn(); trigger.addEventListener('click', hostListener); menu.destroy();
  const listen = vi.spyOn(document, 'addEventListener'); trigger.click(); item.click();
  expect(hostListener).toHaveBeenCalledOnce(); expect(trigger.getAttribute('aria-expanded')).toBe('false'); expect(onZoomTo).not.toHaveBeenCalled(); expect(onFit).not.toHaveBeenCalled(); expect(listen).not.toHaveBeenCalled(); listen.mockRestore();
});

it('leaves modified, composing and host-prevented Escape to the host', () => {
  const host = document.createElement('div'); document.body.append(host);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError() {} });
  const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
  const bubble = vi.fn(); host.addEventListener('keydown', bubble);
  try {
    menu.setOpen(true);
    const item = host.querySelector<HTMLButtonElement>('[role=menuitem]:not([disabled])')!; item.focus();
    const send = (options: KeyboardEventInit = {}) => { const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...options }); item.dispatchEvent(event); return event; };
    const prevent = (event: KeyboardEvent) => event.preventDefault(); host.addEventListener('keydown', prevent, true);
    expect(send().defaultPrevented).toBe(true); host.removeEventListener('keydown', prevent, true);
    for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) expect(send(options).defaultPrevented).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true'); expect(document.activeElement).toBe(item); expect(bubble).toHaveBeenCalledTimes(6);
    expect(send().defaultPrevented).toBe(true); expect(trigger.getAttribute('aria-expanded')).toBe('false'); expect(document.activeElement).toBe(trigger); expect(bubble).toHaveBeenCalledTimes(6);
  } finally { menu.destroy(); host.remove(); }
});
