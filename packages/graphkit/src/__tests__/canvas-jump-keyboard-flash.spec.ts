// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';

type Decision = 'accept' | 'reject' | 'defer';
const mounted: Array<{ canvas: WorkflowCanvas; host: HTMLElement }> = [];
function fixture(controlled = false) {
  let decision: Decision = 'accept'; let canvas: WorkflowCanvas | undefined;
  const requests: Array<{ viewport: { x: number; y: number; zoom: number }; proposalId: string }> = [];
  const host = document.createElement('div'); host.className = 'bh-motion-reduced'; document.body.append(host);
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 }, { id: 'c', label: 'C', position: { x: 900, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'main', source: 'a', target: 'b' }, { id: 'jump', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] }, {
    jumpThreshold: 100,
    navigation: { controlled, request(viewport, context) { requests.push({ viewport: { ...viewport }, proposalId: context.proposalId }); if (controlled && decision === 'accept') canvas?.setViewport(viewport, context); return decision; } },
  });
  mounted.push({ canvas, host });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800, configurable: true }, clientHeight: { value: 600, configurable: true } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  return { canvas, host, root, requests, setDecision(next: Decision) { decision = next; } };
}
function key(target: EventTarget, name: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options }); target.dispatchEvent(event); return event;
}
afterEach(() => { for (const { canvas, host } of mounted.splice(0)) { canvas.destroy(); host.remove(); } vi.useRealTimers(); document.body.replaceChildren(); });

describe('jump navigation keyboard and flash', () => {
  it.each([{ key: 'Backspace', options: {} }, { key: 'ArrowLeft', options: { altKey: true } }])('returns through jump history using $key and leaves an empty history to the browser', ({ key: name, options }) => {
    const f = fixture(); const before = f.canvas.getViewport(); f.canvas.focusNode('b');
    expect(f.canvas.getViewport()).not.toEqual(before); f.root.focus();
    expect(key(f.root, name, options).defaultPrevented).toBe(true);
    expect(f.canvas.getViewport()).toEqual(before);
    expect(key(f.root, name, options).defaultPrevented).toBe(false);
  });
  it('ignores text controls, contenteditable and nokey descendants even with history', () => {
    const f = fixture(); f.canvas.focusNode('b'); const current = f.canvas.getViewport();
    for (const element of [document.createElement('input'), document.createElement('textarea'), document.createElement('select'), document.createElement('div'), document.createElement('div')]) {
      if (element.tagName === 'DIV' && !f.root.querySelector('[contenteditable]')) element.setAttribute('contenteditable', 'true');
      else if (element.tagName === 'DIV') { element.className = 'nokey'; element.tabIndex = 0; }
      f.root.append(element); element.focus(); expect(key(element, 'ArrowLeft', { altKey: true }).defaultPrevented).toBe(false); expect(f.canvas.getViewport()).toEqual(current);
    }
  });
  it.each(['open', 'closed'] as const)('does not intercept a %s shadow editor inside an excluded host', mode => {
    const f = fixture(); f.canvas.focusNode('b'); const jumped = f.canvas.getViewport();
    const container = document.createElement('div'); container.className = 'nokey'; f.root.append(container);
    const shadowHost = document.createElement('div'); container.append(shadowHost);
    const shadow = shadowHost.attachShadow({ mode }); const editor = document.createElement('input'); shadow.append(editor); editor.focus();
    expect(key(editor, 'Backspace', { composed: true }).defaultPrevented).toBe(false);
    expect(f.canvas.getViewport()).toEqual(jumped);
  });
  it('respects an exclusion on a shadow host and an input exposed by an open shadow root', () => {
    const f = fixture(); f.canvas.focusNode('b'); const jumped = f.canvas.getViewport();
    const shadowHost = document.createElement('div'); shadowHost.setAttribute('data-workflow-no-keys', ''); f.root.append(shadowHost);
    const shadow = shadowHost.attachShadow({ mode: 'open' }); const element = document.createElement('div'); element.tabIndex = 0; shadow.append(element); element.focus();
    expect(key(element, 'ArrowLeft', { altKey: true, composed: true }).defaultPrevented).toBe(false);
    shadowHost.removeAttribute('data-workflow-no-keys'); const input = document.createElement('input'); shadow.append(input); input.focus();
    expect(key(input, 'Backspace', { composed: true }).defaultPrevented).toBe(false); expect(f.canvas.getViewport()).toEqual(jumped);
  });
  it('allows Back from contenteditable=false as the canvas keymap does', () => {
    const f = fixture(); const initial = f.canvas.getViewport(); f.canvas.focusNode('b');
    const element = document.createElement('div'); element.setAttribute('contenteditable', 'false'); element.tabIndex = 0; f.root.append(element); element.focus();
    expect(key(element, 'Backspace').defaultPrevented).toBe(true); expect(f.canvas.getViewport()).toEqual(initial);
  });
  it('routes Back to the focused canvas ahead of a different hovered canvas', () => {
    const a = fixture(); const b = fixture(); a.canvas.focusNode('b'); b.canvas.focusNode('b');
    const previousA = a.canvas.getViewport(); a.root.dispatchEvent(new Event('pointerenter')); b.root.focus();
    expect(key(b.root, 'Backspace').defaultPrevented).toBe(true);
    expect(a.canvas.getViewport()).toEqual(previousA); expect(b.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
  it('uses the hovered canvas only when no other canvas is focused and ignores outside text input', () => {
    const f = fixture(); f.canvas.focusNode('b'); const jumped = f.canvas.getViewport();
    f.root.dispatchEvent(new Event('pointerenter')); const input = document.createElement('input'); document.body.append(input); input.focus();
    expect(key(input, 'Backspace').defaultPrevented).toBe(false); expect(f.canvas.getViewport()).toEqual(jumped);
    input.blur(); expect(key(document.body, 'Backspace', { isComposing: true }).defaultPrevented).toBe(false);
    expect(key(document.body, 'Backspace').defaultPrevented).toBe(true); expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
  it('retains history after rejected or deferred controlled Back and commits only matching acceptance', () => {
    const f = fixture(true); f.canvas.focusNode('b'); const jump = f.canvas.getViewport(); f.root.focus();
    f.setDecision('reject'); expect(key(f.root, 'Backspace').defaultPrevented).toBe(true); expect(f.canvas.getViewport()).toEqual(jump);
    f.setDecision('defer'); expect(key(f.root, 'ArrowLeft', { altKey: true }).defaultPrevented).toBe(true); expect(f.canvas.getViewport()).toEqual(jump);
    const request = f.requests.at(-1)!; f.canvas.setViewport(request.viewport, { proposalId: request.proposalId });
    expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); expect(key(f.root, 'Backspace').defaultPrevented).toBe(false);
  });
  it('flashes a jumped node, replaces the previous flash and clears it after 1600ms', () => {
    const f = fixture(); vi.useFakeTimers();
    f.host.querySelector<HTMLButtonElement>('[data-jump="jump"]')!.click();
    const b = f.host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    expect(b.getAttribute('data-workflow-jump-flashed')).toBe('true');
    const ring = getComputedStyle(b).boxShadow + getComputedStyle(b).outline;
    expect(ring).toMatch(/bh-|rgb|#/);
    vi.advanceTimersByTime(800); f.canvas.focusNode('c');
    const c = f.host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    expect(b.hasAttribute('data-workflow-jump-flashed')).toBe(false); expect(c.getAttribute('data-workflow-jump-flashed')).toBe('true');
    vi.advanceTimersByTime(800); expect(c.getAttribute('data-workflow-jump-flashed')).toBe('true');
    vi.advanceTimersByTime(800); expect(c.hasAttribute('data-workflow-jump-flashed')).toBe(false);
  });
  it('does not put the temporary flash into PNG or mutate the live flash during export', async () => {
    const f = fixture(); f.canvas.focusNode('b'); const live = f.host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    expect(live.getAttribute('data-workflow-jump-flashed')).toBe('true');
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
    await f.canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls[0]![0]).not.toContain('data-workflow-jump-flashed');
    expect(live.getAttribute('data-workflow-jump-flashed')).toBe('true');
  });
  it('removes the freehand editor and its measured overlay wrapper from PNG only', async () => {
    const f = fixture();
    const overlay = f.host.querySelector<HTMLElement>('[data-workflow-controls-overlay]')!;
    const wrapper = document.createElement('div'); wrapper.dataset.workflowControlOwner = 'a'; wrapper.dataset.workflowControlKey = 'point-0';
    const editor = document.createElement('div'); editor.dataset.freehandPointEditor = ''; editor.textContent = 'temporary point'; wrapper.append(editor); overlay.append(wrapper);
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
    await f.canvas.exportPng({ rasterize });
    const svg = rasterize.mock.calls[0]![0]; expect(svg).not.toContain('temporary point'); expect(svg).not.toContain('point-0');
    expect(overlay.contains(wrapper)).toBe(true);
  });
  it('excludes point-editor geometry from PNG bounds while including ordinary overlays', async () => {
    const f = fixture();
    const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], { type: 'image/png' }));
    await f.canvas.exportPng({ rasterize }); const baseWidth = rasterize.mock.calls.at(-1)![1];
    const overlay = f.canvas.createOverlayRenderer();
    const mount = (key: string, editor: boolean, left: number) => overlay.mount('a', key, container => {
      if (editor) container.dataset.freehandPointEditor = '';
      vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ left, right: left + 10, top: 0, bottom: 10, width: 10, height: 10, x: left, y: 0, toJSON() {} });
      return { update() {}, dispose() {} };
    }, undefined, { bounds: { x: left, y: 0, width: 10, height: 10 }, zIndex: 1 });
    mount('point', true, 5000); await f.canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls.at(-1)![1]).toBe(baseWidth);
    mount('ordinary', false, 2000); await f.canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls.at(-1)![1]).toBeGreaterThan(baseWidth);
    overlay.destroy();
  });
  it('omits temporary rotation controls from PNG content and bounds', async () => {
    const f = fixture(); const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], { type: 'image/png' }));
    await f.canvas.exportPng({ rasterize }); const baseWidth = rasterize.mock.calls.at(-1)![1];
    const overlay = f.canvas.createOverlayRenderer();
    overlay.mount('a', 'rotation', container => {
      container.dataset.nodeRotationControl = ''; container.textContent = 'temporary rotation control';
      vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ left: 5000, right: 5010, top: 0, bottom: 10, width: 10, height: 10, x: 5000, y: 0, toJSON() {} });
      return { update() {}, dispose() {} };
    }, undefined, { bounds: { x: 5000, y: 0, width: 10, height: 10 }, zIndex: 1 });
    await f.canvas.exportPng({ rasterize }); const call = rasterize.mock.calls.at(-1)!;
    expect(call[1]).toBe(baseWidth); expect(call[0]).not.toContain('temporary rotation control'); expect(f.host.querySelector('[data-node-rotation-control]')).not.toBeNull();
    overlay.destroy();
  });
  it('cleans a flash when its node is removed and on canvas destruction', () => {
    const f = fixture(); vi.useFakeTimers(); f.canvas.focusNode('b');
    const b = f.host.querySelector<HTMLElement>('[data-node-id="b"]')!; expect(b.hasAttribute('data-workflow-jump-flashed')).toBe(true);
    f.canvas.setGraph({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
    expect(b.hasAttribute('data-workflow-jump-flashed')).toBe(false); f.canvas.destroy(); vi.advanceTimersByTime(1600);
    expect(b.hasAttribute('data-workflow-jump-flashed')).toBe(false);
  });
});

it.each(['open', 'closed'] as const)('uses keyboard open and jump history inside a %s shadow root', mode => {
  const shell = document.createElement('div'); document.body.append(shell); const shadow = shell.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host)
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 }], edges: [] }, {})
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 })
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus(); expect(key(node, 'Enter', { composed: true }).defaultPrevented).toBe(true); expect(canvas.getSnapshot().nodes.find(item => item.id === 'a')?.selected).toBe(true)
  canvas.focusNode('b'); const target = host.querySelector<HTMLElement>('[data-node-id="b"]')!; target.focus(); expect(key(target, 'Backspace', { composed: true }).defaultPrevented).toBe(true); expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); canvas.destroy(); shell.remove()
})

it('routes jump Back to the nearest focused canvas inside a nested closed shadow root', () => {
  const outer = fixture(); outer.canvas.focusNode('b'); const outerViewport = outer.canvas.getViewport(); outer.root.dispatchEvent(new Event('pointerenter'))
  const shell = document.createElement('div'); outer.root.append(shell); const shadow = shell.attachShadow({ mode: 'closed' }); const innerHost = document.createElement('div'); shadow.append(innerHost)
  const inner = createWorkflowCanvas(innerHost, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 }], edges: [] }, {})
  const innerRoot = innerHost.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(innerRoot, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); inner.setViewport({ x: 0, y: 0, zoom: 1 }); inner.focusNode('b')
  const node = innerHost.querySelector<HTMLElement>('[data-node-id="b"]')!; node.focus(); expect(key(node, 'Backspace', { composed: true }).defaultPrevented).toBe(true)
  expect(inner.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); expect(outer.canvas.getViewport()).toEqual(outerViewport); inner.destroy(); shell.remove()
})
