import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { chooseWorkflowPaneGesture, createWorkflowGestureKeys, isWorkflowGestureTarget, matchesWorkflowGestureBinding, resolveWorkflowGesturePolicy, workflowGestureExcluded, workflowGestureEventExcluded, workflowSelectionThresholdReached } from '../gesture-policy.js';

describe('gesture policy', () => {
  it('scopes custom opt-out classes to the canvas and validates their names', () => {
    const dom = new JSDOM('<div class="outside"><div id="root"><div class="no-wheel"><span id="child"></span></div></div></div>');
    const root = dom.window.document.querySelector<HTMLElement>('#root')!; const child = root.querySelector('#child')!;
    expect(workflowGestureExcluded(child, root, 'no-wheel')).toBe(true);
    expect(workflowGestureExcluded(child, root, 'outside')).toBe(false);
    expect(workflowGestureExcluded(dom.window.document.body, root, 'outside')).toBe(false);
    expect(resolveWorkflowGesturePolicy().noWheelClassName).toBe('nowheel');
    expect(resolveWorkflowGesturePolicy({ noWheelClassName: 'custom-wheel' }).noWheelClassName).toBe('custom-wheel');
    expect(() => resolveWorkflowGesturePolicy({ noWheelClassName: 'two classes' })).toThrow();
    dom.window.close();
  });
  it('resolves platform defaults and isolates/validates partial overrides', () => {
    expect(resolveWorkflowGesturePolicy().multiSelectionKey).toBe('Control'); expect(resolveWorkflowGesturePolicy({}, 'mac').zoomActivationKey).toBe('Meta');
    const buttons = [0, 2]; const keys = ['Shift', 'Alt']; const policy = resolveWorkflowGesturePolicy({ panOnDrag: buttons, selectionKey: keys, selectionMode: 'partial', paneDragThreshold: 4 });
    buttons.push(1); keys.push('A'); expect(policy.panOnDrag).toEqual([0, 2]); expect(policy.selectionKey).toEqual(['Shift', 'Alt']); expect(Object.isFrozen(policy)).toBe(true);
    expect(() => resolveWorkflowGesturePolicy({ paneDragThreshold: -1 })).toThrow(); expect(() => resolveWorkflowGesturePolicy({ selectionOnDrag: null } as never)).toThrow(); expect(() => resolveWorkflowGesturePolicy({ panOnDrag: [0, 0] })).toThrow(); expect(() => resolveWorkflowGesturePolicy({ selectionKey: 'Control+' })).toThrow();
  });
  it('matches alternatives, held chords, aliases and disabled bindings', () => {
    const keys = new Set(['Shift', 'KeyA']); expect(matchesWorkflowGestureBinding(['Meta', 'Shift+KeyA'], keys)).toBe(true); expect(matchesWorkflowGestureBinding('Control', keys)).toBe(false); expect(matchesWorkflowGestureBinding(null, keys)).toBe(false);
    expect(matchesWorkflowGestureBinding('Space', new Set([' ']))).toBe(true);
  });
  it('tracks scoped keys without intercepting text, controls or browser shortcuts', () => {
    const dom = new JSDOM('<div id="root" tabindex="0"><input><button>Action</button><div id="pane" tabindex="0"></div></div>'); const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!;
    const tracker = createWorkflowGestureKeys(root); const pane = doc.querySelector<HTMLElement>('#pane')!; const input = doc.querySelector('input')!;
    const key = (target: Element, type: string, key: string, options: KeyboardEventInit = {}) => { const event = new dom.window.KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...options }); target.dispatchEvent(event); return event; };
    root.addEventListener('keydown', event => tracker.keyDown(event)); root.addEventListener('keyup', event => tracker.keyUp(event));
    const shift = key(pane, 'keydown', 'Shift'); expect(tracker.matches('Shift')).toBe(true); expect(shift.defaultPrevented).toBe(false);
    key(pane, 'keyup', 'Shift'); key(input, 'keydown', ' '); expect(tracker.matches('Space')).toBe(false); expect(isWorkflowGestureTarget(doc.querySelector('button'), root)).toBe(false);
    key(pane, 'keydown', 'Control', { ctrlKey: true }); const browser = key(pane, 'keydown', 'f', { ctrlKey: true }); expect(tracker.matches('Control+f')).toBe(false); expect(browser.defaultPrevented).toBe(false);
    tracker.reset(); expect(tracker.matches('Control')).toBe(false); dom.window.close();
  });
  it('chooses pane pan or selection respecting touch, selection precedence and buttons', () => {
    const base = { button: 0, pointerType: 'mouse', primary: true, onPane: true, selectionPressed: false, panPressed: false, selectable: true };
    const policy = resolveWorkflowGesturePolicy({ selectionOnDrag: true, panOnDrag: [0, 2] });
    expect(workflowSelectionThresholdReached(1, policy, false)).toBe(false); expect(workflowSelectionThresholdReached(2, policy, false)).toBe(true); expect(workflowSelectionThresholdReached(0, policy, true)).toBe(false); expect(workflowSelectionThresholdReached(.1, policy, true)).toBe(true);
    expect(chooseWorkflowPaneGesture(policy, base)).toBe('selection'); expect(chooseWorkflowPaneGesture(policy, { ...base, pointerType: 'touch' })).toBe('pan');
    expect(chooseWorkflowPaneGesture(policy, { ...base, selectionPressed: true, onPane: false })).toBe('selection');
    expect(chooseWorkflowPaneGesture(policy, { ...base, button: 2 })).toBe('pan'); expect(chooseWorkflowPaneGesture(policy, { ...base, primary: false })).toBeNull();
    expect(chooseWorkflowPaneGesture(resolveWorkflowGesturePolicy({ panOnDrag: false }), { ...base, panPressed: true })).toBe('pan');
  });
});

it('keeps gesture keys out of shadow editors while tracking ordinary canvas input and releases', () => {
  const dom = new JSDOM('<div id="root" tabindex="0"></div>'); const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!;
  const keys = createWorkflowGestureKeys(root); root.addEventListener('keydown', event => keys.keyDown(event)); root.addEventListener('keyup', event => keys.keyUp(event));
  const host = doc.createElement('div'); root.append(host); const shadow = host.attachShadow({ mode: 'open' }); const input = doc.createElement('input'); shadow.append(input);
  const send = (target: Element, type: string, key: string, code: string) => target.dispatchEvent(new dom.window.KeyboardEvent(type, { key, code, bubbles: true, composed: true }));
  send(input, 'keydown', ' ', 'Space'); expect(keys.matches('space')).toBe(false); send(input, 'keyup', ' ', 'Space');
  const closedHost = doc.createElement('div'); closedHost.className = 'nokey'; root.append(closedHost); const closed = closedHost.attachShadow({ mode: 'closed' }); const child = doc.createElement('span'); closed.append(child);
  send(child, 'keydown', ' ', 'Space'); expect(keys.matches('space')).toBe(false); send(child, 'keyup', ' ', 'Space');
  const ordinary = doc.createElement('div'); ordinary.setAttribute('contenteditable', 'false'); root.append(ordinary);
  send(ordinary, 'keydown', ' ', 'Space'); expect(keys.matches('space')).toBe(true); send(ordinary, 'keyup', ' ', 'Space'); expect(keys.matches('space')).toBe(false);
  send(ordinary, 'keydown', ' ', 'Space'); keys.reset(); expect(keys.matches('space')).toBe(false); dom.window.close();
});

it('resolves gesture opt-out classes through composed paths without including outside ancestors', () => {
  const dom = new JSDOM('<div class="nodrag"><div id="root"></div></div>'); const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!;
  const host = doc.createElement('div'); root.append(host); const shadow = host.attachShadow({ mode: 'open' }); const wrapper = doc.createElement('div'); wrapper.className = 'nodrag nowheel'; const inner = doc.createElement('span'); wrapper.append(inner); shadow.append(wrapper);
  const seen: boolean[] = []; root.addEventListener('pointerdown', event => seen.push(workflowGestureEventExcluded(event, root, 'nodrag'), workflowGestureEventExcluded(event, root, 'nowheel'), workflowGestureEventExcluded(event, root, 'nopan')));
  inner.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, composed: true })); expect(seen).toEqual([true, true, false]);
  wrapper.className = ''; seen.length = 0; inner.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, composed: true })); expect(seen).toEqual([false, false, false]);
  const closedHost = doc.createElement('div'); closedHost.className = 'nopan'; root.append(closedHost); const closed = closedHost.attachShadow({ mode: 'closed' }); const child = doc.createElement('span'); closed.append(child);
  seen.length = 0; child.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, composed: true })); expect(seen).toEqual([false, false, true]);
  dom.window.close();
});

it('accepts literal space as a pan activation binding and tracks actual key events', () => {
  const dom = new JSDOM('<div id="root" tabindex="0"><span id="pane"></span></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!; const pane = root.querySelector('#pane')!;
  const policy = resolveWorkflowGesturePolicy({ panActivationKey: ' ', panOnDrag: false });
  expect(policy.panActivationKey).toBe(' ');
  expect(resolveWorkflowGesturePolicy({ panActivationKey: [' ', 'Alt'] }).panActivationKey).toEqual([' ', 'Alt']);
  expect(() => resolveWorkflowGesturePolicy({ panActivationKey: '  ' })).toThrow(/binding/);
  const tracker = createWorkflowGestureKeys(root);
  root.addEventListener('keydown', event => tracker.keyDown(event)); root.addEventListener('keyup', event => tracker.keyUp(event));
  pane.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
  expect(tracker.matches(policy.panActivationKey)).toBe(true);
  expect(chooseWorkflowPaneGesture(policy, { button: 0, pointerType: 'mouse', primary: true, onPane: true, selectionPressed: false, panPressed: tracker.matches(policy.panActivationKey), selectable: true })).toBe('pan');
  pane.dispatchEvent(new dom.window.KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true })); expect(tracker.matches(policy.panActivationKey)).toBe(false);
  dom.window.close();
});
