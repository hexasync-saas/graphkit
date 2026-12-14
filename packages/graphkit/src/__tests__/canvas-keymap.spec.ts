// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindWorkflowCanvasKeymap, workflowShortcutMatches } from '../canvas-keymap.js';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { document.body.replaceChildren(); });
describe('canvas keymap', () => {
  it('passes a keydown without key through the focused canvas', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, {nodes:[],edges:[]}, {jumps:false});
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const errors = vi.fn((event: ErrorEvent) => event.preventDefault()); const propagated = vi.fn();
    window.addEventListener('error', errors); host.addEventListener('keydown', propagated);
    const event = new KeyboardEvent('keydown', {bubbles:true,cancelable:true}); Object.defineProperty(event, 'key', {value:undefined});
    const keyup = new KeyboardEvent('keyup', {bubbles:true,cancelable:true}); Object.defineProperty(keyup, 'key', {value:undefined});
    try { root.focus(); root.dispatchEvent(event); root.dispatchEvent(keyup); expect(errors).not.toHaveBeenCalled(); expect(propagated).toHaveBeenCalledOnce(); expect(event.defaultPrevented).toBe(false); expect(keyup.defaultPrevented).toBe(false); }
    finally { window.removeEventListener('error', errors); canvas.destroy(); }
  });
  it('respects opted-out and native control hosts across open and closed shadow roots', () => {
    const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root);
    const handle = vi.fn(() => true); const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: 'mod+alt+k' } });
    const key = (target: HTMLElement, value: string, init: KeyboardEventInit = {}) => {
      target.focus(); const event = new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true, ...init }); target.dispatchEvent(event); return event;
    };
    const openHost = document.createElement('div'); openHost.setAttribute('role', 'button'); root.append(openHost);
    const open = openHost.attachShadow({ mode: 'open' }); const openInner = document.createElement('span'); openInner.tabIndex = 0; open.append(openInner);
    expect(key(openInner, 'l').defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled();
    const closedHost = document.createElement('div'); closedHost.dataset.workflowNoKeys = ''; root.append(closedHost);
    const closed = closedHost.attachShadow({ mode: 'closed' }); const closedInner = document.createElement('span'); closedInner.tabIndex = 0; closed.append(closedInner);
    expect(key(closedInner, 'l').defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled();
    const regular = document.createElement('span'); regular.tabIndex = 0; regular.contentEditable = 'false'; root.append(regular);
    expect(key(regular, 'l').defaultPrevented).toBe(true); expect(handle).toHaveBeenLastCalledWith('legend', expect.any(KeyboardEvent));
    expect(key(regular, 'k', { ctrlKey: true, altKey: true }).defaultPrevented).toBe(true); expect(handle).toHaveBeenLastCalledWith('find', expect.any(KeyboardEvent));
    expect(key(regular, 'l', { ctrlKey: true }).defaultPrevented).toBe(false);
    binding.destroy();
  });
  it('uses exact modifiers and supports symbol, plus, space and mod bindings', () => {
    const event = (key: string, options: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key, ...options });
    expect(workflowShortcutMatches(event('+', { shiftKey: true }), '+')).toBe(true);
    expect(workflowShortcutMatches(event('+', { ctrlKey: true, shiftKey: true }), 'mod++')).toBe(true);
    expect(workflowShortcutMatches(event(' ', {}), 'space')).toBe(true);
    expect(workflowShortcutMatches(event('ArrowLeft', { altKey: true }), 'arrowleft')).toBe(false);
    expect(workflowShortcutMatches(event('l', { ctrlKey: true }), 'l')).toBe(false);
  });
  it('handles only the focused canvas and leaves editable fields and native controls alone', () => {
    document.body.innerHTML = '<div tabindex="0" id="one"><input><button>OK</button><span tabindex="0"></span></div><div tabindex="0" id="two"></div>';
    const first = document.querySelector<HTMLElement>('#one')!; const second = document.querySelector<HTMLElement>('#two')!;
    const one = vi.fn(() => true); const two = vi.fn(() => true);
    const a = bindWorkflowCanvasKeymap(first, one); const b = bindWorkflowCanvasKeymap(second, two);
    const key = (target: HTMLElement, k: string, init: KeyboardEventInit = {}) => { target.focus(); const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }); target.dispatchEvent(e); return e; };
    expect(key(first, 'l').defaultPrevented).toBe(true); expect(one).toHaveBeenCalledWith('legend', expect.any(KeyboardEvent)); expect(two).not.toHaveBeenCalled();
    key(second, 'i'); expect(two).toHaveBeenCalledWith('traceIn', expect.any(KeyboardEvent));
    expect(key(first.querySelector('input')!, 'l').defaultPrevented).toBe(false);
    expect(key(first.querySelector('button')!, 'Enter').defaultPrevented).toBe(false);
    expect(key(first, 'ArrowLeft', { altKey: true }).defaultPrevented).toBe(false);
    expect(key(first, '=', { ctrlKey: true }).defaultPrevented).toBe(false);
    a.setKeys({ legend: 'mod+p' }); expect(key(first, 'p', { ctrlKey: true }).defaultPrevented).toBe(false);
    a.destroy(); b.destroy();
  });
  it('replaces remaps at runtime, honors null and collisions, and stops on destroy', () => {
    const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus();
    const handle = vi.fn(() => true); const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { legend: null, find: ['x', 'mod+alt+k'], help: 'x' } });
    const key = (k: string, init: KeyboardEventInit = {}) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }); root.dispatchEvent(e); return e; };
    expect(key('l').defaultPrevented).toBe(false); key('x'); expect(handle).toHaveBeenLastCalledWith('find', expect.any(KeyboardEvent));
    key('k', { ctrlKey: true, altKey: true }); expect(handle).toHaveBeenLastCalledWith('find', expect.any(KeyboardEvent));
    binding.setKeys({ find: null, legend: 'x' }); key('x'); expect(handle).toHaveBeenLastCalledWith('legend', expect.any(KeyboardEvent));
    binding.destroy(); expect(key('x').defaultPrevented).toBe(false);
  });
  it('leaves keys unconsumed when the host cannot act or composition is active', () => {
    const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus();
    const handle = vi.fn(() => false); const binding = bindWorkflowCanvasKeymap(root, handle);
    const key = new KeyboardEvent('keydown', { key: 'l', bubbles: true, cancelable: true }); root.dispatchEvent(key); expect(key.defaultPrevented).toBe(false);
    const composition = new KeyboardEvent('keydown', { key: 'l', isComposing: true, bubbles: true, cancelable: true }); root.dispatchEvent(composition); expect(handle).toHaveBeenCalledTimes(1); expect(composition.defaultPrevented).toBe(false);
    binding.destroy();
  });
});

it.each(['open', 'closed'] as const)('routes shortcuts to the focused canvas inside a %s shadow root', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode });
  const first = document.createElement('div'); first.tabIndex = 0; const second = document.createElement('div'); second.tabIndex = 0; shadow.append(first, second);
  const one = vi.fn(() => true); const two = vi.fn(() => true); const a = bindWorkflowCanvasKeymap(first, one); const b = bindWorkflowCanvasKeymap(second, two);
  try {
    first.focus(); first.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true })); expect(one).toHaveBeenCalledWith('legend', expect.any(KeyboardEvent)); expect(two).not.toHaveBeenCalled();
    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true })); expect(two).not.toHaveBeenCalled();
    const nestedHost = document.createElement('span'); first.append(nestedHost); const nested = nestedHost.attachShadow({ mode: 'closed' }); const target = document.createElement('span'); target.tabIndex = 0; nested.append(target); target.focus();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true })); expect(one).toHaveBeenCalledTimes(2);
    const input = document.createElement('input'); nested.append(input); input.focus(); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true }));
    // A closed custom control must mark its host as an opt-out when its internals are hidden.
    nestedHost.dataset.workflowNoKeys = ''; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true })); expect(one).toHaveBeenCalledTimes(3);
    second.focus(); second.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true, composed: true, cancelable: true })); expect(two).toHaveBeenCalledWith('traceIn', expect.any(KeyboardEvent));
  } finally { a.destroy(); b.destroy(); outer.remove(); }
});

it.each(['direct', 'open', 'closed'] as const)('routes shortcuts to the innermost focused canvas with %s nesting', mode => {
  const outer = document.createElement('div'); outer.tabIndex = 0; document.body.append(outer); const holder = document.createElement('div'); outer.append(holder);
  const tree = mode === 'direct' ? holder : holder.attachShadow({ mode }); const inner = document.createElement('div'); inner.tabIndex = 0; tree.append(inner);
  const outerAction = vi.fn(() => true); const innerAction = vi.fn(() => true); const a = bindWorkflowCanvasKeymap(outer, outerAction); const b = bindWorkflowCanvasKeymap(inner, innerAction);
  try {
    inner.focus(); inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true }));
    expect(innerAction).toHaveBeenCalledWith('legend', expect.any(KeyboardEvent)); expect(outerAction).not.toHaveBeenCalled();
    outer.focus(); outer.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true, cancelable: true })); expect(outerAction).toHaveBeenCalledTimes(1);
  } finally { b.destroy(); a.destroy(); outer.remove(); }
});

it('retains the focused inner keymap when an outer keymap is mounted afterward', () => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode: 'closed' }); const inner = document.createElement('div'); inner.tabIndex = 0; shadow.append(inner);
  const innerAction = vi.fn(() => true); const outerAction = vi.fn(() => true); const innerBinding = bindWorkflowCanvasKeymap(inner, innerAction); inner.focus(); const outerBinding = bindWorkflowCanvasKeymap(outer, outerAction);
  try { inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, composed: true })); expect(innerAction).toHaveBeenCalledOnce(); expect(outerAction).not.toHaveBeenCalled(); }
  finally { innerBinding.destroy(); outerBinding.destroy(); outer.remove(); }
});

it('accepts native modifier names in user-configured shortcuts without intercepting browser commands', () => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus();
  const handle = vi.fn(() => true); const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: ['Control+alt+k', 'Cmd+k'] } });
  try {
    const ctrl = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }); root.dispatchEvent(ctrl);
    const meta = new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }); root.dispatchEvent(meta);
    expect(handle).toHaveBeenCalledTimes(2); expect(ctrl.defaultPrevented).toBe(true); expect(meta.defaultPrevented).toBe(true);
    binding.setKeys({ find: 'Control+l' }); const browser = new KeyboardEvent('keydown', { key: 'l', ctrlKey: true, bubbles: true, cancelable: true }); root.dispatchEvent(browser);
    expect(browser.defaultPrevented).toBe(false); expect(handle).toHaveBeenCalledTimes(2);
  } finally { binding.destroy(); root.remove(); }
});


it.each([{ key: 'k', ctrlKey: true }, { key: 'e', ctrlKey: true }, { key: 'g', ctrlKey: true }, { key: 'g', ctrlKey: true, shiftKey: true }, { key: 'g', metaKey: true }])('preserves browser search shortcut $key with modifiers', input => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const chord = `${input.ctrlKey ? 'ctrl' : 'meta'}+${input.shiftKey ? 'shift+' : ''}${input.key}`;
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: chord } });
  try { const event = new KeyboardEvent('keydown', { ...input, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled(); }
  finally { binding.destroy(); root.remove(); }
});

it('allows remapped Ctrl+Alt shortcuts without consuming known browser chords', () => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: ['Control+Alt+f', 'Control+Alt+l'] } });
  try {
    for (const key of ['f', 'l']) { const event = new KeyboardEvent('keydown', { key, ctrlKey: true, altKey: true, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); }
    expect(handle).toHaveBeenCalledTimes(2);
    binding.setKeys({ find: ['Control+f', 'Cmd+Alt+i'] });
    for (const input of [{ key: 'f', ctrlKey: true }, { key: 'i', metaKey: true, altKey: true }]) { const event = new KeyboardEvent('keydown', { ...input, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); }
    expect(handle).toHaveBeenCalledTimes(2);
  } finally { binding.destroy(); root.remove(); }
});

it.each([{ key: 'b', ctrlKey: true, shiftKey: true }, { key: 'b', metaKey: true, shiftKey: true }, { key: 'i', metaKey: true, altKey: true }, { key: 'y', metaKey: true }])('preserves another documented browser chord $key', input => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const chord = `${input.ctrlKey ? 'ctrl' : 'meta'}+${input.altKey ? 'alt+' : ''}${input.shiftKey ? 'shift+' : ''}${input.key}`;
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: chord } });
  try { const event = new KeyboardEvent('keydown', { ...input, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled(); }
  finally { binding.destroy(); root.remove(); }
});

it.each([{ key: '1', ctrlKey: true }, { key: '9', ctrlKey: true }, { key: '3', metaKey: true }, { key: 'b', metaKey: true, altKey: true }])('preserves browser tab or bookmark shortcut $key', input => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const chord = `${input.ctrlKey ? 'ctrl' : 'meta'}+${input.altKey ? 'alt+' : ''}${input.key}`;
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: chord } });
  try { const event = new KeyboardEvent('keydown', { ...input, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled(); }
  finally { binding.destroy(); root.remove(); }
});

it('allows a custom Ctrl+Shift+F shortcut instead of treating all shifted chords as browser commands', () => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: 'ctrl+shift+f' } });
  try { const event = new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(handle).toHaveBeenCalledWith('find', event); }
  finally { binding.destroy(); root.remove(); }
});

it('ignores keyboard events without a key without preventing their native behavior', () => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: 'ctrl+f' } });
  try {
    const event = new KeyboardEvent('keydown', { ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'key', { value: undefined });
    expect(workflowShortcutMatches(event, 'ctrl+f')).toBe(false);
    expect(() => root.dispatchEvent(event)).not.toThrow(); expect(event.defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled();
  } finally { binding.destroy(); root.remove(); }
});

it.each([{ key: 'F3' }, { key: 'F3', shiftKey: true }, { key: 'F5' }, { key: 'F5', shiftKey: true }, { key: 'F6' }, { key: 'F6', ctrlKey: true }, { key: 'F11' }, { key: 'F12' }])('preserves documented browser function shortcut $key', input => {
  const root = document.createElement('div'); root.tabIndex = 0; document.body.append(root); root.focus(); const handle = vi.fn(() => true);
  const chord = `${input.ctrlKey ? 'ctrl+' : ''}${input.shiftKey ? 'shift+' : ''}${input.key}`;
  const binding = bindWorkflowCanvasKeymap(root, handle, { keys: { find: chord } });
  try { const event = new KeyboardEvent('keydown', { ...input, bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(handle).not.toHaveBeenCalled(); }
  finally { binding.destroy(); root.remove(); }
});
