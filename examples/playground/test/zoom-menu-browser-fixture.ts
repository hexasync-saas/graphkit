import { createWorkflowCanvas } from '../../../packages/graphkit/src/canvas.js';

function inspect(vertical: 'top' | 'bottom', shadow: boolean, fallback: boolean) {
  // The menu is a list surface: it takes the Beehexa overlay token (--bh-color-surface-overlay), overridable by
  // --graphkit-list-bg, as find-control and jump-controls do (zoom-menu.ts:60). Panel bg differs so a regression back to it fails.
  const wrapper = document.createElement('div'); wrapper.style.cssText = 'position:relative;width:400px;height:240px;overflow:hidden;transform:translateZ(0);--bh-diagram-panel-bg:rgb(1, 2, 3);--bh-color-surface-overlay:rgb(11, 22, 33);--bh-diagram-node-title:white;'; document.body.append(wrapper);
  const tree = shadow ? wrapper.attachShadow({ mode: 'open' }) : wrapper;
  const host = document.createElement('div'); host.style.cssText = 'width:100%;height:100%'; tree.append(host);
  const prototype = HTMLElement.prototype; const show = Object.getOwnPropertyDescriptor(prototype, 'showPopover'); const hide = Object.getOwnPropertyDescriptor(prototype, 'hidePopover');
  if (fallback) { Object.defineProperty(prototype, 'showPopover', { configurable: true, value: undefined }); Object.defineProperty(prototype, 'hidePopover', { configurable: true, value: undefined }); }
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { composition: { controls: { placement: { vertical } } } });
  if (fallback) { if (show) Object.defineProperty(prototype, 'showPopover', show); else delete (prototype as Partial<HTMLElement>).showPopover; if (hide) Object.defineProperty(prototype, 'hidePopover', hide); else delete (prototype as Partial<HTMLElement>).hidePopover; }
  const trigger = tree.querySelector<HTMLButtonElement>('[data-workflow-zoom-menu] [aria-haspopup=menu]')!; trigger.click();
  const menu = tree.querySelector<HTMLElement>('[role=menu]')!; const controls = trigger.parentElement!.parentElement!;
  const box = menu.getBoundingClientRect(); const bar = controls.getBoundingClientRect();
  const menuActive = tree instanceof ShadowRoot ? tree.activeElement : document.activeElement;
  const result = { fallback, nativeOpen: menu.matches(':popover-open'), open: !menu.hidden, inViewport: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight, avoidsControls: box.bottom <= bar.top || box.top >= bar.bottom, color: getComputedStyle(menu).backgroundColor, focusedItem: menu.contains(menuActive) };
  menuActive?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
  const focusAfterEscape = (tree instanceof ShadowRoot ? tree.activeElement : document.activeElement) === trigger;
  trigger.click(); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })); const closedOutside = menu.hidden;
  trigger.click(); canvas.destroy(); const cleaned = !menu.isConnected; wrapper.remove();
  return { ...result, focusAfterEscape, closedOutside, cleaned };
}
const output = [inspect('bottom', false, false), inspect('top', true, false), inspect('bottom', false, true), inspect('top', true, true)];
document.querySelector('pre')!.textContent = JSON.stringify(output);
