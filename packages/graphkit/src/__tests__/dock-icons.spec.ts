// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowDockIcons, type WorkflowDockIcons } from '../dock-icons.js';

it('keeps a nested icon replacement and disposes a superseded mount', () => {
  const button = document.createElement('button'); document.body.append(button); const manager = createWorkflowDockIcons({ find: button }); const stale = vi.fn(); const current = vi.fn(); let nested = false;
  const replacement: WorkflowDockIcons = { find(slot) { slot.textContent = 'new'; return { update() {}, dispose: current }; } };
  manager.set({ find(slot) { slot.textContent = 'old'; if (!nested) { nested = true; manager.set(replacement); } return { update() {}, dispose: stale }; } });
  expect(button.querySelector('[data-workflow-dock-icon]')?.textContent).toBe('new'); expect(stale).toHaveBeenCalledOnce(); manager.destroy(); expect(current).toHaveBeenCalledOnce(); button.remove();
});

it('attempts every icon disposal and removes every icon when one cleanup fails', () => {
  const first = document.createElement('button'); const second = document.createElement('button'); document.body.append(first, second); const called = vi.fn();
  const manager = createWorkflowDockIcons({ find: first, back: second }); manager.set({ find() { return { update() {}, dispose() { throw new Error('failed'); } }; }, back() { return { update() {}, dispose: called }; } });
  expect(() => manager.destroy()).toThrow(); expect(called).toHaveBeenCalledOnce(); expect(first.childElementCount).toBe(0); expect(second.childElementCount).toBe(0); first.remove(); second.remove();
});

it('switches interactive icons without replacing the button and cleans up both renderers', () => {
  const button = document.createElement('button'); button.setAttribute('aria-label', 'Toggle interaction'); document.body.append(button);
  const manager = createWorkflowDockIcons({ interactive: button }); const disposeOn = vi.fn(); const disposeOff = vi.fn(); const click = vi.fn(); button.addEventListener('click', click);
  manager.set({ interactive(slot) { slot.textContent = 'unlocked'; return { update() {}, dispose: disposeOn }; }, nonInteractive(slot) { slot.textContent = 'locked'; return { update() {}, dispose: disposeOff }; } });
  expect(button.textContent).toBe('unlocked'); button.click(); expect(click).toHaveBeenCalledOnce();
  manager.setInteractive(false); expect(button.textContent).toBe('locked'); expect(button.getAttribute('aria-label')).toBe('Toggle interaction'); expect(disposeOn).toHaveBeenCalledOnce();
  manager.setInteractive(true); expect(button.textContent).toBe('unlocked'); expect(disposeOff).toHaveBeenCalledOnce();
  manager.destroy(); expect(disposeOn).toHaveBeenCalledTimes(2); expect(button.isConnected).toBe(true); expect(() => manager.setInteractive(false)).toThrow(/destroyed/); button.remove();
});

it('retains a nested interactive state change made by an icon factory', () => {
  const button = document.createElement('button'); const stale = vi.fn(); const manager = createWorkflowDockIcons({ interactive: button });
  manager.set({ interactive() { manager.setInteractive(false); return { update() {}, dispose: stale }; }, nonInteractive(slot) { slot.textContent = 'locked'; return { update() {}, dispose() {} }; } });
  expect(button.textContent).toBe('locked'); expect(stale).toHaveBeenCalledOnce(); manager.destroy();
});
