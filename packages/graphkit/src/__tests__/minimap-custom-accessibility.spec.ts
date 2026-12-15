// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowMinimap, type MinimapState, type WorkflowMinimapNodeFactory } from '../minimap.js';

it('respects custom interactive controls and nopan while preserving graphic pan and host propagation', () => {
  const host = document.createElement('div'); document.body.append(host); const change = vi.fn(); const bubbled = vi.fn();
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange: change, nodeRenderers: { custom: renderer(() => {}) } });
  const root = host.firstElementChild as HTMLElement; const svg = root.querySelector('svg')!;
  svg.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120, toJSON() {} });
  root.setPointerCapture = () => {}; host.addEventListener('pointerdown', bubbled);
  const down = (target: Element) => { const event = new MouseEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, button: 0, clientX: 20, clientY: 20 }); Object.defineProperty(event, 'pointerId', { value: 1 }); target.dispatchEvent(event); return event; };
  try {
    const button = root.querySelector('button')!; expect(down(button).defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled();
    const details = document.createElement('details'); const summary = document.createElement('summary'); details.append(summary); button.parentElement!.append(details);
    expect(down(summary).defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled();
    const label = document.createElement('label'); button.parentElement!.append(label); expect(down(label).defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled();
    const textarea = document.createElement('textarea'); button.parentElement!.append(textarea); const wheelHost = vi.fn(); host.addEventListener('wheel', wheelHost);
    const wheel = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaY: 30 }); textarea.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled(); expect(wheelHost).toHaveBeenCalledOnce();
    const scrollArea = document.createElement('div'); scrollArea.className = 'nowheel'; button.parentElement!.append(scrollArea); const customWheel = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaY: 30 }); scrollArea.dispatchEvent(customWheel); expect(customWheel.defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled();
    const mapWheel = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaY: 30, clientX: 20, clientY: 20 }); root.dispatchEvent(mapWheel); expect(mapWheel.defaultPrevented).toBe(true); expect(change).toHaveBeenCalledOnce(); change.mockClear();
    const shadowHost = document.createElement('span'); shadowHost.className = 'nopan'; const shadow = shadowHost.attachShadow({ mode: 'closed' }); const slider = document.createElement('input'); slider.type = 'range'; shadow.append(slider); button.parentElement!.append(shadowHost);
    expect(down(slider).defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled();
    const customSlider = document.createElement('span'); customSlider.setAttribute('role', 'slider'); button.parentElement!.append(customSlider);
    const key = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }); customSlider.dispatchEvent(key); expect(key.defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled();
    expect(down(root.querySelector('[data-minimap-node="custom"]')!).defaultPrevented).toBe(true); expect(change).toHaveBeenCalledOnce(); expect(bubbled).toHaveBeenCalledTimes(5);
  } finally { minimap.destroy(); host.remove(); }
});
const state: MinimapState = { nodes: [{ id: 'custom', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'builtin', position: { x: 200, y: 0 }, width: 100, height: 50 }], viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 } };
it.each(['default', 'vue-flow'] as const)('leaves horizontal wheel to the host in %s mode', mode => {
  const host = document.createElement('div'); document.body.append(host); const change = vi.fn(); const hostWheel = vi.fn();
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, zoomable: true, onViewportChange: change, ...(mode === 'vue-flow' ? { interactionMode: 'vue-flow' as const } : {}) });
  const root = host.firstElementChild as HTMLElement; host.addEventListener('wheel', hostWheel);
  root.querySelector('svg')!.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120, toJSON() {} });
  try {
    const horizontal = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 60 });
    root.dispatchEvent(horizontal);
    expect(horizontal.defaultPrevented).toBe(false); expect(change).not.toHaveBeenCalled(); expect(hostWheel).toHaveBeenCalledOnce();
    const prevented = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }); prevented.preventDefault(); root.dispatchEvent(prevented);
    expect(change).not.toHaveBeenCalled(); expect(hostWheel).toHaveBeenCalledTimes(2);
    const vertical = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30, ctrlKey: true, shiftKey: true }); root.dispatchEvent(vertical);
    expect(vertical.defaultPrevented).toBe(true); expect(change).toHaveBeenCalledOnce(); expect(hostWheel).toHaveBeenCalledTimes(2);
  } finally { minimap.destroy(); host.remove(); }
});
it.each(['invalid', 'getter'] as const)('continues rendering after a caught %s option update', failure => {
  const host = document.createElement('div'); document.body.append(host);
  let rejectUpdate = false; let minimap: ReturnType<typeof createWorkflowMinimap>;
  const nodeRenderer: WorkflowMinimapNodeFactory = (group, context) => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.textContent = String(context.node.position.x); group.append(text);
    return { update(next) { text.textContent = String(next.node.position.x); if (rejectUpdate && next.node.id === 'custom') {
      const options = failure === 'invalid' ? { width: -1 } : { get width(): number { throw new Error('getter failed'); } };
      expect(() => minimap.setOptions(options)).toThrow();
    } }, dispose() {} };
  };
  minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderer });
  try {
    rejectUpdate = true;
    minimap.update({ ...state, nodes: state.nodes.map(node => ({ ...node, position: { ...node.position, x: node.position.x + 10 } })) });
    expect([...host.querySelectorAll('text')].map(element => element.textContent)).toEqual(['10', '210']);
  } finally { minimap.destroy(); host.remove(); }
});
function renderer(dispose: () => void): WorkflowMinimapNodeFactory { return group => { const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); const button = document.createElement('button'); button.textContent = 'Custom map action'; fo.append(button); group.append(fo); return { update() {}, dispose }; }; }
it('exposes custom minimap content while keeping built-in graphics decorative, then restores focus when removed', () => {
  const host = document.createElement('div'); document.body.append(host); const dispose = vi.fn();
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderers: { custom: renderer(dispose) } });
  try {
    const root = host.firstElementChild as HTMLElement; const svg = root.querySelector('svg')!;
    expect(svg.hasAttribute('aria-hidden')).toBe(false); expect(svg.getAttribute('role')).toBe('presentation');
    expect(svg.querySelector('[data-minimap-node="builtin"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelector('[data-minimap-node="custom"]')?.hasAttribute('aria-hidden')).toBe(false);
    expect(svg.querySelector('[data-minimap-mask]')?.getAttribute('aria-hidden')).toBe('true');
    const button = svg.querySelector<HTMLButtonElement>('button')!; button.focus(); expect(document.activeElement).toBe(button);
    minimap.setOptions({ nodeRenderers: null }); expect(document.activeElement).toBe(root); expect(svg.getAttribute('aria-hidden')).toBe('true'); expect(dispose).toHaveBeenCalledOnce();
  } finally { minimap.destroy(); host.remove(); }
});

it('keeps a replacement renderer requested reentrantly while moving focus from the old renderer', () => {
  const host = document.createElement('div'); document.body.append(host); const oldDispose = vi.fn(); const nextDispose = vi.fn();
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderers: { custom: renderer(oldDispose) } }); const root = host.firstElementChild as HTMLElement;
  try {
    root.querySelector<HTMLButtonElement>('button')!.focus(); root.addEventListener('focus', () => minimap.setOptions({ nodeRenderers: { custom: renderer(nextDispose) } }), { once: true });
    minimap.setOptions({ nodeRenderers: null }); expect(oldDispose).toHaveBeenCalledOnce(); expect(nextDispose).not.toHaveBeenCalled(); expect(root.querySelector('button')).not.toBeNull(); expect(root.querySelector('svg')!.hasAttribute('aria-hidden')).toBe(false);
  } finally { minimap.destroy(); host.remove(); }
});

it('preserves host focus redirection when removing the focused custom renderer', () => {
  const host = document.createElement('div'); const outside = document.createElement('button'); document.body.append(host, outside);
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderers: { custom: renderer(() => {}) } }); const root = host.firstElementChild as HTMLElement;
  try {
    root.querySelector<HTMLButtonElement>('button')!.focus(); root.addEventListener('focus', () => outside.focus(), { once: true }); minimap.setOptions({ nodeRenderers: null }); expect(document.activeElement).toBe(outside);
  } finally { minimap.destroy(); host.remove(); outside.remove(); }
});

it('disposes the custom renderer even when returning its focus fails', () => {
  const host = document.createElement('div'); document.body.append(host); const dispose = vi.fn(); const failure = new Error('focus failed');
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderers: { custom: renderer(dispose) } }); const root = host.firstElementChild as HTMLElement;
  try {
    root.querySelector<HTMLButtonElement>('button')!.focus(); root.focus = () => { throw failure; };
    expect(() => minimap.setOptions({ nodeRenderers: null })).toThrow(failure); expect(dispose).toHaveBeenCalledOnce(); expect(root.querySelector('button')).toBeNull();
  } finally { minimap.destroy(); host.remove(); }
});

it('removes the minimap and disposes renderers even when focus restoration fails', () => {
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0; const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
  const dispose = vi.fn(); const change = vi.fn(); const failure = new Error('focus failed');
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange: change, nodeRenderers: { custom: renderer(dispose) } }); const root = host.firstElementChild as HTMLElement;
  root.querySelector<HTMLButtonElement>('button')!.focus(); canvas.focus = () => { throw failure; };
  try {
    expect(() => minimap.destroy()).toThrow(failure); expect(dispose).toHaveBeenCalledOnce(); expect(root.isConnected).toBe(false);
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); expect(change).not.toHaveBeenCalled();
    expect(() => minimap.destroy()).not.toThrow(); expect(dispose).toHaveBeenCalledOnce();
  } finally { canvas.remove(); }
});

it('preserves focus, pointer release and renderer failures while completing teardown', () => {
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0; const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
  const focusFailure = new Error('focus failed'); const disposeFailure = new Error('dispose failed'); const dispose = vi.fn(() => { throw disposeFailure; });
  const minimap = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderers: { custom: renderer(dispose) } }); const root = host.firstElementChild as HTMLElement;
  const svg = root.querySelector('svg')!; svg.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120, toJSON() {} });
  root.setPointerCapture = () => {}; root.hasPointerCapture = () => true; root.releasePointerCapture = () => { throw undefined; };
  const down = new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 30, clientY: 30 }); Object.defineProperty(down, 'pointerId', { value: 7 }); root.dispatchEvent(down);
  root.querySelector<HTMLButtonElement>('button')!.focus(); canvas.focus = () => { throw focusFailure; };
  let failure: unknown; try { minimap.destroy(); } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(AggregateError); const errors = (failure as AggregateError).errors; expect(errors[0]).toBe(focusFailure); expect(errors[1]).toBeUndefined(); expect(errors[2]).toBeInstanceOf(AggregateError); expect((errors[2] as AggregateError).errors).toEqual([disposeFailure]);
  expect(root.isConnected).toBe(false); expect(dispose).toHaveBeenCalledOnce(); expect(() => minimap.destroy()).not.toThrow(); canvas.remove();
});
it.each(['radio','tab','menuitem','spinbutton','link','menuitemcheckbox','menuitemradio','searchbox','option','gridcell','treeitem','scrollbar'])('leaves %s pointer and wheel to minimap host content', role => {
  const host=document.createElement('div');document.body.append(host);const change=vi.fn();const minimap=createWorkflowMinimap(host,state,{autoHide:false,onViewportChange:change,nodeRenderers:{custom:renderer(()=>{})}});
  try {const target=document.createElement('span');target.setAttribute('role',role);host.querySelector('button')!.parentElement!.append(target);const received=vi.fn();target.addEventListener('pointerdown',received);
    const down=new MouseEvent('pointerdown',{bubbles:true,composed:true,cancelable:true,button:0});Object.defineProperty(down,'pointerId',{value:1});target.dispatchEvent(down);
    const wheel=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:20});target.dispatchEvent(wheel);
    expect(down.defaultPrevented).toBe(false);expect(wheel.defaultPrevented).toBe(false);expect(received).toHaveBeenCalledOnce();expect(change).not.toHaveBeenCalled();
  } finally {minimap.destroy();host.remove();}
});
