// @vitest-environment jsdom
// F16 source rule E3 (workflow-canvas/src/vue/navigation.ts:270-274 `isActiveCanvas`): the focused canvas gets the keys;
// with focus in no canvas, the canvas under the pointer gets them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindWorkflowCanvasKeymap } from '../canvas-keymap.js';

const bindings: { destroy(): void }[] = [];
afterEach(() => { for (const b of bindings.splice(0)) b.destroy(); document.body.replaceChildren(); });
const canvas = (parent: HTMLElement = document.body) => {
  const root = document.createElement('div'); root.tabIndex = 0; parent.append(root);
  const onAction = vi.fn((_action: string, _event: KeyboardEvent) => true); bindings.push(bindWorkflowCanvasKeymap(root, onAction)); return { root, onAction };
};
const press = (key = '=') => { const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); document.body.dispatchEvent(event); return event; };
const enter = (el: HTMLElement) => el.dispatchEvent(new Event('pointerenter'));
const leave = (el: HTMLElement) => el.dispatchEvent(new Event('pointerleave'));

describe('canvas keymap pointer fallback', () => {
  it('routes a key to the canvas under the pointer when no canvas holds focus', () => {
    const a = canvas(), b = canvas(); enter(b.root);
    const event = press();
    expect(b.onAction).toHaveBeenCalledOnce(); expect(b.onAction.mock.calls[0][0]).toBe('zoomIn');
    expect(a.onAction).not.toHaveBeenCalled(); expect(event.defaultPrevented).toBe(true);
  });
  it('does nothing when the pointer left every canvas', () => {
    const a = canvas(); enter(a.root); leave(a.root); press();
    expect(a.onAction).not.toHaveBeenCalled();
  });
  it('keeps the focused canvas as owner even when the pointer is over another one', () => {
    const a = canvas(), b = canvas(); enter(b.root); a.root.focus();
    a.root.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true, cancelable: true }));
    expect(a.onAction).toHaveBeenCalledOnce(); expect(b.onAction).not.toHaveBeenCalled();
  });
  it('does not act when focus is in a non-canvas element', () => {
    const a = canvas(); const input = document.createElement('button'); document.body.append(input); input.focus(); enter(a.root);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true, cancelable: true }));
    expect(a.onAction).not.toHaveBeenCalled();
  });
  it('lets only the innermost hovered canvas act', () => {
    const outer = canvas(); const inner = canvas(outer.root); enter(outer.root); enter(inner.root); press();
    expect(inner.onAction).toHaveBeenCalledOnce(); expect(outer.onAction).not.toHaveBeenCalled();
  });
  it('leaves Escape to a host listener added later while a host pointer gesture is pressed', () => {
    const a = canvas(); enter(a.root); const seen: boolean[] = [];
    const host = (event: KeyboardEvent) => { if (event.key === 'Escape') seen.push(event.defaultPrevented); };
    document.addEventListener('keydown', host, true);
    try {
      const down = new Event('pointerdown', { bubbles: true }) as PointerEvent; Object.defineProperty(down, 'pointerId', { value: 7 }); a.root.dispatchEvent(down);
      const event = press('Escape');
      expect(a.onAction).not.toHaveBeenCalled(); expect(event.defaultPrevented).toBe(false); expect(seen).toEqual([false]);
      const up = new Event('pointerup', { bubbles: true }) as PointerEvent; Object.defineProperty(up, 'pointerId', { value: 7 }); a.root.dispatchEvent(up);
      press('Escape'); expect(a.onAction).toHaveBeenCalledOnce(); expect(a.onAction.mock.calls[0][0]).toBe('clear');
    } finally { document.removeEventListener('keydown', host, true); }
  });
  it('removes the fallback on destroy', () => {
    const a = canvas(); enter(a.root); bindings.splice(0).forEach(b => b.destroy()); press();
    expect(a.onAction).not.toHaveBeenCalled();
  });
});
