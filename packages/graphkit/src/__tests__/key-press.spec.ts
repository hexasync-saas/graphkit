// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowKeyPress } from '../key-press.js';
const key = (type: string, key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init });

it('respects editable and native control semantics across shadow roots', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const openHost = document.createElement('div'); openHost.setAttribute('role', 'textbox'); scope.append(openHost);
  const open = openHost.attachShadow({ mode: 'open' }); const openInner = document.createElement('span'); open.append(openInner);
  const closedHost = document.createElement('div'); closedHost.setAttribute('role', 'textbox'); scope.append(closedHost);
  const closed = closedHost.attachShadow({ mode: 'closed' }); const closedInner = document.createElement('span'); closed.append(closedInner);
  const blocked = createWorkflowKeyPress('Control+a', { target: scope, actInsideInputWithModifier: false, preventDefault: true });
  for (const inner of [openInner, closedInner]) {
    const event = key('keydown', 'a', { code: 'KeyA', ctrlKey: true, composed: true }); inner.dispatchEvent(event);
    expect(blocked.get()).toBe(false); expect(event.defaultPrevented).toBe(false);
  }
  blocked.destroy();
  const allowed = createWorkflowKeyPress('Control+a', { target: scope });
  openInner.dispatchEvent(key('keydown', 'a', { code: 'KeyA', ctrlKey: true, composed: true })); expect(allowed.get()).toBe(true);
  openInner.dispatchEvent(key('keyup', 'a', { code: 'KeyA', ctrlKey: true, composed: true })); allowed.destroy();
  const buttonHost = document.createElement('div'); buttonHost.setAttribute('role', 'button'); scope.append(buttonHost);
  const buttonRoot = buttonHost.attachShadow({ mode: 'open' }); const icon = document.createElement('span'); buttonRoot.append(icon);
  const native = createWorkflowKeyPress('space', { target: scope, preventDefault: true });
  const space = key('keydown', ' ', { code: 'Space', composed: true }); icon.dispatchEvent(space);
  expect(native.get()).toBe(true); expect(space.defaultPrevented).toBe(false); native.destroy();
  const ordinary = document.createElement('div'); ordinary.setAttribute('contenteditable', 'false'); scope.append(ordinary);
  const local = createWorkflowKeyPress('a', { target: scope, preventDefault: true }); const a = key('keydown', 'a', { code: 'KeyA' }); ordinary.dispatchEvent(a);
  expect(local.get()).toBe(true); expect(a.defaultPrevented).toBe(true); local.destroy(); scope.remove();
});

it('observes scoped chords, aliases and alternatives without cancelling browser behavior', () => {
  const scope = document.createElement('div');
  const child = document.createElement('span');
  scope.append(child);
  document.body.append(scope);
  const observer = createWorkflowKeyPress(['Control+a', 'Shift+b'], {
    target: scope,
  });
  const events: unknown[] = [];
  observer.subscribe((event) => events.push(event));
  const outside = key('keydown', 'a', { code: 'KeyA', ctrlKey: true });
  document.body.dispatchEvent(outside);
  expect(observer.get()).toBe(false);
  const a = key('keydown', 'a', { code: 'KeyA', ctrlKey: true });
  child.dispatchEvent(a);
  expect(observer.get()).toBe(true);
  expect(a.defaultPrevented).toBe(false);
  child.dispatchEvent(key('keyup', 'a', { code: 'KeyA', ctrlKey: true }));
  expect(observer.get()).toBe(false);
  child.dispatchEvent(key('keydown', 'B', { code: 'KeyB', shiftKey: true }));
  expect(observer.get()).toBe(true);
  child.dispatchEvent(key('keyup', 'B', { code: 'KeyB', shiftKey: true }));
  expect(observer.get()).toBe(false);
  expect(
    events.map((event) => (event as { pressed: boolean }).pressed),
  ).toEqual([true, false, true, false]);
  observer.destroy();
  scope.remove();
});

it('preserves native editing, optionally observes modified input, and releases on blur', () => {
  const scope = document.createElement('div');
  const input = document.createElement('input');
  scope.append(input);
  document.body.append(scope);
  const observer = createWorkflowKeyPress('Control+a', { target: scope });
  const native = key('keydown', 'a', { code: 'KeyA' });
  input.dispatchEvent(native);
  expect(observer.get()).toBe(false);
  expect(native.defaultPrevented).toBe(false);
  const modified = key('keydown', 'a', { code: 'KeyA', ctrlKey: true });
  input.dispatchEvent(modified);
  expect(observer.get()).toBe(true);
  expect(modified.defaultPrevented).toBe(false);
  window.dispatchEvent(new Event('blur'));
  expect(observer.get()).toBe(false);
  observer.destroy();
  const disabled = createWorkflowKeyPress('Control+a', {
    target: scope,
    actInsideInputWithModifier: false,
  });
  input.dispatchEvent(modified);
  expect(disabled.get()).toBe(false);
  disabled.destroy();
  scope.remove();
});

it('supports boolean, predicate, runtime filter, unsubscribe and disposal', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  const observer = createWorkflowKeyPress(true, { target: scope });
  const listener = vi.fn();
  const stop = observer.subscribe(listener);
  expect(observer.get()).toBe(true);
  observer.setFilter((event) => event.key === '?');
  expect(observer.get()).toBe(false);
  const press = key('keydown', '?', { code: 'Slash', shiftKey: true });
  scope.dispatchEvent(press);
  expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', '?', { code: 'Slash' }));
  expect(observer.get()).toBe(false);
  observer.setFilter('KeyQ');
  scope.dispatchEvent(key('keydown', 'q', { code: 'KeyQ' }));
  expect(observer.get()).toBe(true);
  stop();
  observer.reset();
  const calls = listener.mock.calls.length;
  observer.destroy();
  scope.dispatchEvent(key('keydown', 'q', { code: 'KeyQ' }));
  expect(listener).toHaveBeenCalledTimes(calls);
  expect(() => observer.setFilter(false)).toThrow(/destroyed/);
  scope.remove();
});

it('resets state on focus leaving its element scope and on Meta release', () => {
  const scope = document.createElement('div');
  const child = document.createElement('span');
  scope.append(child);
  document.body.append(scope);
  const observer = createWorkflowKeyPress('Meta+k', { target: scope });
  child.dispatchEvent(key('keydown', 'k', { code: 'KeyK', metaKey: true }));
  expect(observer.get()).toBe(true);
  child.dispatchEvent(key('keyup', 'Meta', { code: 'MetaLeft' }));
  expect(observer.get()).toBe(false);
  child.dispatchEvent(key('keydown', 'k', { code: 'KeyK', metaKey: true }));
  child.dispatchEvent(
    new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }),
  );
  expect(observer.get()).toBe(false);
  observer.destroy();
  scope.remove();
});

it('requires exact chords and releases a predicate key while another key remains down', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  const observer = createWorkflowKeyPress('Control+a', { target: scope });
  scope.dispatchEvent(key('keydown', 'x', { code: 'KeyX' }));
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA', ctrlKey: true }));
  expect(observer.get()).toBe(false);
  observer.setFilter((event) => event.key === 'a');
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  scope.dispatchEvent(key('keydown', 'x', { code: 'KeyX' }));
  expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' }));
  expect(observer.get()).toBe(false);
  observer.destroy();
  scope.remove();
});

it('does not deliver stale notifications after a subscriber changes the filter or resets', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  const later: boolean[] = [];
  observer.subscribe((event) => {
    if (event.pressed) observer.setFilter(null);
  });
  observer.subscribe((event) => later.push(event.pressed));
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  expect(observer.get()).toBe(false);
  expect(later).toEqual([false]);
  observer.destroy();
  scope.remove();
  const secondScope = document.createElement('div');
  document.body.append(secondScope);
  const second = createWorkflowKeyPress('a', { target: secondScope });
  const values: boolean[] = [];
  second.subscribe((event) => {
    if (event.pressed) second.reset();
  });
  second.subscribe((event) => values.push(event.pressed));
  secondScope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  expect(values).toEqual([false]);
  second.destroy();
  secondScope.remove();
});

it('stops notifications after reentrant destroy and clears on prevented keyup or outside context menu', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  const later = vi.fn();
  observer.subscribe((event) => {
    if (event.pressed) observer.destroy();
  });
  observer.subscribe(later);
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  expect(later).not.toHaveBeenCalled();
  scope.remove();
  const next = document.createElement('div');
  document.body.append(next);
  const active = createWorkflowKeyPress('a', { target: next });
  next.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  const up = key('keyup', 'a', { code: 'KeyA' });
  up.preventDefault();
  next.dispatchEvent(up);
  expect(active.get()).toBe(false);
  next.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  document.body.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
  expect(active.get()).toBe(false);
  active.destroy();
  next.remove();
});

it('optionally prevents matched local keys while preserving browser and editable defaults', () => {
  const scope = document.createElement('div');
  const input = document.createElement('input');
  const button = document.createElement('button');
  scope.append(input, button);
  document.body.append(scope);
  const observer = createWorkflowKeyPress(['a', 'Control+f', 'Shift+a'], {
    target: scope,
    preventDefault: true,
  });
  const local = key('keydown', 'a', { code: 'KeyA' });
  scope.dispatchEvent(local);
  expect(local.defaultPrevented).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' }));
  const browser = key('keydown', 'f', { code: 'KeyF', ctrlKey: true });
  scope.dispatchEvent(browser);
  expect(observer.get()).toBe(true);
  expect(browser.defaultPrevented).toBe(false);
  scope.dispatchEvent(key('keyup', 'f', { code: 'KeyF', ctrlKey: true }));
  const editing = key('keydown', 'A', { code: 'KeyA', shiftKey: true });
  input.dispatchEvent(editing);
  expect(observer.get()).toBe(true);
  expect(editing.defaultPrevented).toBe(false);
  input.dispatchEvent(key('keyup', 'A', { code: 'KeyA' }));
  const nativeButton = key('keydown', 'a', { code: 'KeyA' });
  button.dispatchEvent(nativeButton);
  expect(nativeButton.defaultPrevented).toBe(false);
  observer.destroy();
  scope.remove();
});

it('snapshots filter arrays during creation and setFilter', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  const first = ['a'];
  const observer = createWorkflowKeyPress(first, { target: scope });
  first[0] = 'b';
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' }));
  const second = ['b'];
  observer.setFilter(second);
  second[0] = 'c';
  scope.dispatchEvent(key('keydown', 'b', { code: 'KeyB' }));
  expect(observer.get()).toBe(true);
  observer.destroy();
  scope.remove();
});


it('tracks a single key while unrelated keys and modifiers are held', () => {
  const scope = document.createElement('div');
  const input = document.createElement('input');
  scope.append(input);
  document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  scope.dispatchEvent(key('keydown', 'x', { code: 'KeyX' }));
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA', ctrlKey: true }));
  expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'x', { code: 'KeyX', ctrlKey: true }));
  expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA', ctrlKey: true }));
  expect(observer.get()).toBe(false);
  input.dispatchEvent(key('keydown', 'A', { code: 'KeyA', shiftKey: true }));
  expect(observer.get()).toBe(true);
  input.dispatchEvent(key('keyup', 'A', { code: 'KeyA', shiftKey: true }));
  expect(observer.get()).toBe(false);
  observer.destroy();
  const excluded = createWorkflowKeyPress('a', { target: scope, actInsideInputWithModifier: false });
  input.dispatchEvent(key('keydown', 'A', { code: 'KeyA', shiftKey: true }));
  expect(excluded.get()).toBe(false);
  excluded.destroy();
  scope.remove();
});

it('does not activate a modifier from keyup when the matching input keydown was ignored', () => {
  const scope = document.createElement('div'); const input = document.createElement('input'); scope.append(input); document.body.append(scope);
  const observer = createWorkflowKeyPress('control', { target: scope, actInsideInputWithModifier: false }); const events = vi.fn(); observer.subscribe(events);
  input.dispatchEvent(key('keydown', 'a', { code: 'KeyA', ctrlKey: true })); input.dispatchEvent(key('keyup', 'a', { code: 'KeyA', ctrlKey: true }));
  expect(observer.get()).toBe(false); expect(events).not.toHaveBeenCalled(); observer.destroy(); scope.remove();
});
it('ignores untracked prevented keydown but recognizes a modifier already held on a valid keydown', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('control', { target: scope });
  const ignored = key('keydown', 'a', { code: 'KeyA', ctrlKey: true }); ignored.preventDefault(); scope.dispatchEvent(ignored);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA', ctrlKey: true })); expect(observer.get()).toBe(false);
  scope.dispatchEvent(key('keydown', 'b', { code: 'KeyB', ctrlKey: true })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'Control', { code: 'ControlLeft', ctrlKey: false })); expect(observer.get()).toBe(false);
  observer.destroy(); scope.remove();
});
it('can activate a tracked chord after an extra tracked key is released', () => {
  const scope = document.createElement('div'); document.body.append(scope); const observer = createWorkflowKeyPress('control+a', { target: scope });
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA', ctrlKey: true })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keydown', 'b', { code: 'KeyB', ctrlKey: true })); expect(observer.get()).toBe(false);
  scope.dispatchEvent(key('keyup', 'b', { code: 'KeyB', ctrlKey: true })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA', ctrlKey: true })); expect(observer.get()).toBe(false); observer.destroy(); scope.remove();
});

it.each(['disable', 'reset', 'destroy'] as const)('does not apply stale predicate results after %s', action => {
  const scope = document.createElement('div'); document.body.append(scope); const events: boolean[] = [];
  const observer = createWorkflowKeyPress(() => { if (action === 'disable') observer.setFilter(null); else if (action === 'reset') observer.reset(); else observer.destroy(); return true; }, { target: scope, preventDefault: true });
  observer.subscribe(event => events.push(event.pressed)); const event = key('keydown', 'a', { code: 'KeyA' }); scope.dispatchEvent(event);
  expect(observer.get()).toBe(false); expect(events).toEqual([]); expect(event.defaultPrevented).toBe(false); observer.destroy(); scope.remove();
});

it('keeps the nested key event result when the predicate dispatches it reentrantly', () => {
  const scope = document.createElement('div'); document.body.append(scope); let nested = false; const events: boolean[] = [];
  const observer = createWorkflowKeyPress(event => { if (!nested) { nested = true; scope.dispatchEvent(key('keydown', 'b', { code: 'KeyB' })); return true; } return event.key === 'b'; }, { target: scope });
  observer.subscribe(event => events.push(event.pressed)); scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  expect(observer.get()).toBe(true); expect(events).toEqual([true]); scope.dispatchEvent(key('keyup', 'b', { code: 'KeyB' })); expect(observer.get()).toBe(false); observer.destroy(); scope.remove();
});

it('supports an iframe Window scope and removes listeners on destroy', () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const view = frame.contentWindow! as Window & typeof globalThis;
  const observer = createWorkflowKeyPress('a', { target: view });
  view.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'a', code: 'KeyA' })); expect(observer.get()).toBe(true);
  view.dispatchEvent(new view.Event('blur')); expect(observer.get()).toBe(false);
  observer.destroy(); view.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'a', code: 'KeyA' })); expect(observer.get()).toBe(false); frame.remove();
});

it('supports shadow-root and document-fragment scopes with owner-document realm', () => {
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode: 'open' }); const child = document.createElement('span'); shadow.append(child);
  const shadowObserver = createWorkflowKeyPress('a', { target: shadow }); child.dispatchEvent(key('keydown', 'a', { code: 'KeyA', composed: true })); expect(shadowObserver.get()).toBe(true);
  child.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })); expect(shadowObserver.get()).toBe(false); shadowObserver.destroy(); host.remove();
  const fragment = document.createDocumentFragment(); const item = document.createElement('span'); fragment.append(item); const fragmentObserver = createWorkflowKeyPress('b', { target: fragment }); item.dispatchEvent(key('keydown', 'b', { code: 'KeyB' })); expect(fragmentObserver.get()).toBe(true); fragmentObserver.destroy();
});

it('supports an arbitrary EventTarget with an explicit owning window and cleans up', () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const view = frame.contentWindow! as Window & typeof globalThis;
  const scope = new view.EventTarget(); const observer = createWorkflowKeyPress('a', { target: scope, window: view });
  scope.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'a', code: 'KeyA' })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(new view.FocusEvent('focusout')); expect(observer.get()).toBe(true);
  view.dispatchEvent(new view.Event('blur')); expect(observer.get()).toBe(false); observer.destroy();
  scope.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'a', code: 'KeyA' })); expect(observer.get()).toBe(false); frame.remove();
});

it('uses the browser window for a generic EventTarget when no realm is supplied', () => {
  const scope = new EventTarget(); const observer = createWorkflowKeyPress('a', { target: scope });
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true); observer.destroy();
});

it('updates target and native policy without losing subscribers or held-key cleanup', () => {
  const first = document.createElement('div'); const second = document.createElement('div'); document.body.append(first, second);
  const events: boolean[] = []; const observer = createWorkflowKeyPress('a', { target: first }); observer.subscribe(event => events.push(event.pressed));
  first.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true);
  observer.setOptions({ target: second, preventDefault: true }); expect(observer.get()).toBe(false);
  first.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(false);
  const event = key('keydown', 'a', { code: 'KeyA' }); second.dispatchEvent(event); expect(observer.get()).toBe(true); expect(event.defaultPrevented).toBe(true); expect(events).toEqual([true, false, true]);
  observer.destroy(); first.remove(); second.remove();
});

it('does not apply an old predicate event when the predicate changes target', () => {
  const first = document.createElement('div'); const second = document.createElement('div'); document.body.append(first, second); const events: boolean[] = [];
  const observer = createWorkflowKeyPress(() => { observer.setOptions({ target: second }); return true; }, { target: first, preventDefault: true }); observer.subscribe(event => events.push(event.pressed));
  const event = key('keydown', 'a', { code: 'KeyA' }); first.dispatchEvent(event); expect(observer.get()).toBe(false); expect(events).toEqual([]); expect(event.defaultPrevented).toBe(false); observer.destroy(); first.remove(); second.remove();
});

it('keeps the old scope when a replacement EventTarget rejects listener registration', () => {
  const scope = document.createElement('div'); document.body.append(scope); const observer = createWorkflowKeyPress('a', { target: scope });
  class FailingTarget extends EventTarget { override addEventListener(...args: Parameters<EventTarget['addEventListener']>) { if (args[0] === 'keyup') throw new Error('registration failed'); super.addEventListener(...args); } }
  expect(() => observer.setOptions({ target: new FailingTarget() })).toThrow('registration failed');
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true); observer.destroy(); scope.remove();
});

it('preserves the latest options when a replacement EventTarget reenters setOptions during registration', () => {
  const scope = document.createElement('div'); const latest = document.createElement('div'); document.body.append(scope, latest); const observer = createWorkflowKeyPress('a', { target: scope }); let reentered = false;
  class ReentrantTarget extends EventTarget { override addEventListener(...args: Parameters<EventTarget['addEventListener']>) { super.addEventListener(...args); if (!reentered) { reentered = true; observer.setOptions({ target: latest }); } } }
  observer.setOptions({ target: new ReentrantTarget() }); latest.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true); observer.destroy(); scope.remove(); latest.remove();
});

it('keeps an iframe realm and stops old-window listeners when options change', () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const view = frame.contentWindow! as Window & typeof globalThis; const first = document.createElement('div'); document.body.append(first);
  const observer = createWorkflowKeyPress('a', { target: first }); observer.setOptions({ target: view });
  view.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'a', code: 'KeyA' })); expect(observer.get()).toBe(true);
  window.dispatchEvent(new Event('blur')); expect(observer.get()).toBe(true); view.dispatchEvent(new view.Event('blur')); expect(observer.get()).toBe(false); observer.destroy(); first.remove(); frame.remove();
});

it('removes a staged listener even if the host registers it and then throws', () => {
  const scope = document.createElement('div'); document.body.append(scope); const observer = createWorkflowKeyPress('a', { target: scope });
  class FailingTarget extends EventTarget { removes: string[] = []; override addEventListener(...args: Parameters<EventTarget['addEventListener']>) { super.addEventListener(...args); if (args[0] === 'keyup') throw new Error('late registration failure'); } override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { this.removes.push(args[0]); super.removeEventListener(...args); } }
  const target = new FailingTarget(); expect(() => observer.setOptions({ target })).toThrow('late registration failure'); expect(target.removes).toEqual(['keydown', 'keyup']); observer.destroy(); scope.remove();
});

it('clears held keys and reports a failing old-target cleanup after switching scope', () => {
  class CleanupFailure extends EventTarget { override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { super.removeEventListener(...args); if (args[0] === 'keyup') throw new Error('cleanup failed'); } }
  const old = new CleanupFailure(); const next = document.createElement('div'); document.body.append(next); const observer = createWorkflowKeyPress('a', { target: old });
  old.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true); expect(() => observer.setOptions({ target: next })).toThrow('cleanup failed'); expect(observer.get()).toBe(false);
  next.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true); observer.destroy(); next.remove();
});

it('accepts the literal KeyboardEvent space key in filters and runtime alternatives', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress(' ', { target: scope });
  try {
    scope.dispatchEvent(key('keydown', ' ', { code: 'Space' })); expect(observer.get()).toBe(true);
    scope.dispatchEvent(key('keyup', ' ', { code: 'Space' })); expect(observer.get()).toBe(false);
    observer.setFilter(['x', ' ']); scope.dispatchEvent(key('keydown', ' ', { code: 'Space' })); expect(observer.get()).toBe(true);
    scope.dispatchEvent(key('keyup', ' ', { code: 'Space' })); expect(observer.get()).toBe(false);
    expect(() => observer.setFilter('  ')).toThrow(/Invalid key press filter/);
  } finally { observer.destroy(); scope.remove(); }
});

it('matches and releases a key when either native key or code is missing', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  for (const missing of ['key', 'code'] as const) {
    const observer = createWorkflowKeyPress(missing === 'key' ? 'KeyA' : 'a', { target: scope });
    const change = vi.fn(); observer.subscribe(change);
    const event = (type: string) => {
      const result = key(type, 'a', { code: 'KeyA', ctrlKey: true });
      Object.defineProperty(result, missing, { value: undefined });
      return result;
    };
    scope.dispatchEvent(event('keydown')); expect(observer.get()).toBe(true);
    scope.dispatchEvent(event('keyup')); expect(observer.get()).toBe(false);
    scope.dispatchEvent(event('keydown')); expect(observer.get()).toBe(true);
    window.dispatchEvent(new Event('blur')); expect(observer.get()).toBe(false);
    expect(change).toHaveBeenCalledTimes(4); observer.destroy();
  }
  scope.remove();
});

it('releases a uniquely tracked key when code is missing or appears only on keyup', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  const down = key('keydown', 'a', { code: 'KeyA' }); scope.dispatchEvent(down);
  const up = key('keyup', 'a'); Object.defineProperty(up, 'code', { value: undefined }); scope.dispatchEvent(up); expect(observer.get()).toBe(false);
  const missing = key('keydown', 'a'); Object.defineProperty(missing, 'code', { value: undefined }); scope.dispatchEvent(missing);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(false);
  observer.destroy(); scope.remove();
});

it('does not guess which physical key was released when a missing code is ambiguous', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' })); scope.dispatchEvent(key('keydown', 'a', { code: 'Numpad1' }));
  const up = key('keyup', 'a'); Object.defineProperty(up, 'code', { value: undefined }); scope.dispatchEvent(up); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'Numpad1' })); expect(observer.get()).toBe(false);
  observer.destroy(); scope.remove();
});

it('does not prefer a key-only entry when another physical key has the same key', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  scope.dispatchEvent(key('keydown', 'a')); scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  scope.dispatchEvent(key('keyup', 'a')); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a')); expect(observer.get()).toBe(false);
  observer.destroy(); scope.remove();
});

it('does not release a different known physical code with the same key', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  scope.dispatchEvent(key('keyup', 'a', { code: 'Numpad1' })); expect(observer.get()).toBe(true);
  scope.dispatchEvent(key('keyup', 'a', { code: 'KeyA' })); expect(observer.get()).toBe(false);
  observer.destroy(); scope.remove();
});

it.each(['MetaLeft', 'MetaRight'])('clears held keys when %s is released without key', code => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('a', { target: scope });
  scope.dispatchEvent(key('keydown', 'Meta', { code, metaKey: true }));
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA', metaKey: true })); expect(observer.get()).toBe(true);
  const release = key('keyup', 'Meta', { code }); Object.defineProperty(release, 'key', { value: undefined });
  scope.dispatchEvent(release); expect(observer.get()).toBe(false);
  observer.destroy(); scope.remove();
});

it.each(['light', 'open', 'closed'] as const)('observes summary Space without cancelling its native action in %s DOM', location => {
  const scope = document.createElement('div'); document.body.append(scope);
  const tree = location === 'light' ? scope : scope.attachShadow({ mode: location });
  const details = document.createElement('details'); const summary = document.createElement('summary'); const child = document.createElement('span');
  summary.append(child); details.append(summary); tree.append(details);
  // A closed shadow root must own the listener to expose its internal event path.
  const observer = createWorkflowKeyPress('space', { target: location === 'closed' ? tree : document, preventDefault: true });
  const propagated = vi.fn(); tree.addEventListener('keydown', propagated);
  for (const shiftKey of [false, true]) {
    const down = key('keydown', ' ', { code: 'Space', composed: true, shiftKey }); child.dispatchEvent(down);
    expect(observer.get()).toBe(true); expect(down.defaultPrevented).toBe(false);
    child.dispatchEvent(key('keyup', ' ', { code: 'Space', composed: true, shiftKey })); expect(observer.get()).toBe(false);
  }
  expect(propagated).toHaveBeenCalledTimes(2); observer.destroy(); scope.remove();
});

it('does not cancel ordinary Space when preventDefault is explicitly false', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('space', { target: scope, preventDefault: false });
  const event = key('keydown', ' ', { code: 'Space' }); scope.dispatchEvent(event);
  expect(observer.get()).toBe(true); expect(event.defaultPrevented).toBe(false); observer.destroy(); scope.remove();
});

it('requires distinct physical keys for each part of a chord', () => {
  const scope = document.createElement('div'); document.body.append(scope);
  const observer = createWorkflowKeyPress('a+KeyA', { target: scope });
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyA' }));
  scope.dispatchEvent(key('keydown', 'b', { code: 'KeyB' }));
  expect(observer.get()).toBe(false);
  scope.dispatchEvent(key('keyup', 'b', { code: 'KeyB' }));
  scope.dispatchEvent(key('keydown', 'a', { code: 'KeyB' }));
  expect(observer.get()).toBe(true);
  observer.destroy(); scope.remove();
});
