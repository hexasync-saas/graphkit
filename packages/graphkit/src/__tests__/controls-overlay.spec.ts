// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowControlsOverlay } from '../controls-overlay.js';

const geometry = { bounds: { x: 10, y: 20, width: 80, height: 40 }, zIndex: 5 };
afterEach(() => { document.body.replaceChildren(); });

it('adopts the real control, preserving focus and listeners while geometry changes', () => {
  const scene = document.createElement('div'); const button = document.createElement('button');
  document.body.append(scene, button); button.textContent = 'Resize'; button.focus();
  const click = vi.fn(); button.addEventListener('click', click);
  const manager = createWorkflowControlsOverlay(scene);
  manager.mount('node', 'resize', button, geometry);
  const wrapper = scene.querySelector<HTMLElement>('[data-workflow-control-owner="node"]')!;
  expect(wrapper.firstElementChild).toBe(button); expect(document.activeElement).toBe(button);
  expect(wrapper.parentElement!.style.pointerEvents).toBe('none'); expect(wrapper.style.pointerEvents).toBe('none'); expect(button.style.pointerEvents).toBe('auto');
  expect(manager.update('node', 'resize', { bounds: { x: -4, y: 60, width: 30, height: 40 }, zIndex: 8 })).toBe(true);
  expect(wrapper.style.left).toBe('-4px'); expect(wrapper.style.top).toBe('60px'); expect(wrapper.style.zIndex).toBe('8');
  expect(wrapper.firstElementChild).toBe(button); expect(document.activeElement).toBe(button);
  button.click(); expect(click).toHaveBeenCalledOnce(); manager.destroy();
});

it('moves focus before hiding or removal and restores inline pointer style', () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); const button = document.createElement('button');
  document.body.append(scene, fallback, button); button.style.setProperty('pointer-events', 'none', 'important'); const initialPriority = button.style.getPropertyPriority('pointer-events');
  const manager = createWorkflowControlsOverlay(scene, { focusFallback: () => fallback });
  manager.mount('a', 'b', button, geometry); button.focus();
  manager.update('a', 'b', { ...geometry, visible: false }); expect(document.activeElement).toBe(fallback);
  manager.update('a', 'b', geometry); button.focus(); expect(manager.remove('a', 'b')).toBe(true);
  expect(document.activeElement).toBe(fallback); expect(button.isConnected).toBe(false);
  expect(button.style.getPropertyValue('pointer-events')).toBe('none'); expect(button.style.getPropertyPriority('pointer-events')).toBe(initialPriority);
  expect(manager.remove('a', 'b')).toBe(false); manager.destroy(); manager.destroy();
});

it('moves focus when initially mounting a focused control hidden', () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); const button = document.createElement('button');
  document.body.append(scene, fallback, button); button.focus();
  const manager = createWorkflowControlsOverlay(scene, { focusFallback: () => fallback });
  manager.mount('a', 'b', button, { ...geometry, visible: false });
  expect(document.activeElement).toBe(fallback); expect(button.parentElement!.hidden).toBe(true); manager.destroy();
});

it('rejects invalid updates atomically and rejects nested or duplicate controls', () => {
  const scene = document.createElement('div'); const button = document.createElement('button'); document.body.append(scene, button);
  const manager = createWorkflowControlsOverlay(scene); manager.mount('a', 'b', button, geometry);
  expect(() => manager.update('a', 'b', { ...geometry, bounds: { ...geometry.bounds, width: -1 } })).toThrow();
  expect(button.parentElement!.style.left).toBe('10px');
  expect(() => manager.mount('a', 'b', document.createElement('button'), geometry)).toThrow();
  expect(() => manager.mount('x', 'y', button.parentElement!, geometry)).toThrow();
  manager.destroy(); expect(() => manager.update('a', 'b', geometry)).toThrow();
});

it('cleans every control if a focus fallback throws during disposal', () => {
  const scene = document.createElement('div'); const button = document.createElement('button'); const other = document.createElement('button'); document.body.append(scene, button, other);
  const manager = createWorkflowControlsOverlay(scene, { focusFallback: () => { throw new Error('focus failed'); } });
  manager.mount('a', 'a', button, geometry); manager.mount('b', 'b', other, geometry); button.focus();
  expect(() => manager.destroy()).toThrow('focus failed'); expect(scene.children.length).toBe(0);
  expect(button.style.pointerEvents).toBe(''); expect(other.style.pointerEvents).toBe(''); expect(() => manager.destroy()).not.toThrow();
});
it.each(['open', 'closed'] as const)('preserves and restores control focus in a %s shadow root', mode => {
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode }); const scene = document.createElement('div'); const fallback = document.createElement('button'); const button = document.createElement('button'); shadow.append(scene, fallback, button); button.focus();
  const manager = createWorkflowControlsOverlay(scene, { focusFallback: () => fallback }); manager.mount('a', 'b', button, geometry); expect(shadow.activeElement).toBe(button); expect(document.activeElement).toBe(host);
  manager.update('a', 'b', { ...geometry, visible: false }); expect(shadow.activeElement).toBe(fallback); manager.update('a', 'b', geometry); button.focus(); expect(manager.remove('a', 'b')).toBe(true); expect(shadow.activeElement).toBe(fallback); manager.destroy();
});
