// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../index';

const hosts: HTMLElement[] = [];
afterEach(() => hosts.splice(0).forEach((host) => host.remove()));

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  hosts.push(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 10, y: 20 } },
      { id: 'b', label: 'B', position: { x: 250, y: 20 } },
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }],
  });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  return { host, canvas, root };
}

describe('canvas navigation', () => {
  it('fits overflowing node content rather than clipping it', () => {
    const { host, canvas } = mount();
    const text = host.querySelector<HTMLElement>('[data-node-id="b"] span')!;
    vi.spyOn(text, 'getBoundingClientRect').mockReturnValue({ left: 250, top: 20, right: 1800, bottom: 68, width: 1550, height: 48, x: 250, y: 20, toJSON: () => ({}) });
    expect(canvas.fitView()).toBe(true);
    const view = canvas.getViewport();
    expect(view.x + 1800 * view.zoom).toBeLessThanOrEqual(800);
    canvas.destroy();
  });
  it('fits once a hidden host becomes visible, unless the host has set a viewport', () => {
    const observers: FakeObserver[] = [];
    class FakeObserver {
      readonly targets = new Set<Element>();
      constructor(readonly callback: ResizeObserverCallback) { observers.push(this); }
      observe(target: Element) { this.targets.add(target); } unobserve(target: Element) { this.targets.delete(target); } disconnect() { this.targets.clear(); }
    }
    const notify = (target: Element) => { for (const observer of observers) if (observer.targets.has(target)) observer.callback([], observer as unknown as ResizeObserver); };
    vi.stubGlobal('ResizeObserver', FakeObserver);
    try {
      const { canvas, root } = mount();
      expect(canvas.lifecycle.getSnapshot().viewportReady).toBe(false);
      notify(root);
      expect(canvas.lifecycle.getSnapshot().viewportReady).toBe(true);
      expect(canvas.lifecycle.getSnapshot().nodesMeasured).toBe(false);
      expect(canvas.getViewport()).not.toEqual({ x: 0, y: 0, zoom: 1 });
      canvas.destroy();
      expect(canvas.lifecycle.getSnapshot().phase).toBe('disposed');
      const second = mount();
      second.canvas.setViewport({ x: 12, y: 34, zoom: 0.5 });
      notify(second.root);
      expect(second.canvas.getViewport()).toEqual({ x: 12, y: 34, zoom: 0.5 });
      second.canvas.destroy();
    } finally { vi.unstubAllGlobals(); }
  });
  it('offers keyboard focus and selects only the clicked node', () => {
    const { host, canvas } = mount();
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    expect(a.tabIndex).toBe(0);
    a.focus();
    expect(document.activeElement).toBe(a);
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('true');
    host.querySelector<HTMLElement>('[data-node-id="b"]')!.click();
    expect(host.querySelector('[data-node-id="b"]')?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('false');
    canvas.destroy();
  });

  it('moves listbox focus with arrow keys and describes graph relationships', () => {
    const { host, canvas } = mount();
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    expect(a.getAttribute('aria-label')).toContain('B');
    expect(b.getAttribute('aria-label')).toContain('A');
    expect(a.tabIndex).toBe(0);
    expect(b.tabIndex).toBe(-1);
    a.focus();
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(b);
    expect(b.tabIndex).toBe(0);
    expect(a.tabIndex).toBe(-1);
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(a);
    canvas.destroy();
  });

  it('shows keyboard focus using Beehexa tokens independently of selection', () => {
    const { host, canvas } = mount();
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.focus();
    expect(node.style.outline).toContain('--bh-color-border-focus');
    expect(node.style.outlineOffset).toContain('--bh-state-focus-offset');
    expect(node.getAttribute('aria-selected')).toBe('false');
    node.blur();
    expect(node.style.outline).toBe('');
    canvas.destroy();
  });

  it('zooms around the pointer, pans the surface, and fits the graph', () => {
    const { root, canvas } = mount();
    const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!;
    const before = scene.style.transform;
    root.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 100, clientY: 100, bubbles: true, cancelable: true }));
    expect(scene.style.transform).not.toBe(before);
    const zoomed = scene.style.transform;
    root.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, bubbles: true }));
    root.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 30, bubbles: true }));
    root.dispatchEvent(new MouseEvent('pointerup', { clientX: 40, clientY: 30, bubbles: true }));
    expect(scene.style.transform).not.toBe(zoomed);
    const panned = scene.style.transform;
    root.querySelector<HTMLButtonElement>('[aria-label="Fit view"]')!.click();
    expect(scene.style.transform).not.toBe(panned);
    expect(scene.style.transform).not.toMatch(/NaN|Infinity/);
    canvas.destroy();
  });

  it('continues to zoom out after fitting a graph wider than the usual zoom range', () => {
    const { root, canvas } = mount();
    canvas.setGraph({ nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 } },
      { id: 'b', label: 'B', position: { x: 2_000_000, y: 0 } },
    ], edges: [] });
    canvas.fitView();
    const before = canvas.getViewport().zoom;
    expect(before).toBeLessThan(0.001);
    root.querySelector<HTMLButtonElement>('[aria-label="Zoom out"]')!.click();
    expect(canvas.getViewport().zoom).toBeLessThan(before);
    canvas.destroy();
  });

  it('fits very large finite coordinates without invalid viewport values', () => {
    const { canvas } = mount();
    canvas.setGraph({ nodes: [
      { id: 'a', label: 'A', position: { x: -1e308, y: 0 } },
      { id: 'b', label: 'B', position: { x: 1e308, y: 0 } },
    ], edges: [] });
    expect(canvas.fitView()).toBe(true);
    const viewport = canvas.getViewport();
    expect(Number.isFinite(viewport.x)).toBe(true);
    expect(Number.isFinite(viewport.y)).toBe(true);
    expect(viewport.zoom).toBeGreaterThan(0);
    expect(Number.isFinite(viewport.zoom)).toBe(true);
    canvas.destroy();
  });

  it('isolates selection and navigation between instances', () => {
    const first = mount();
    const second = mount();
    first.host.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    first.root.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
    expect(second.host.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('false');
    expect(first.root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform)
      .not.toBe(second.root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform);
    first.canvas.destroy();
    second.host.querySelector<HTMLElement>('[data-node-id="b"]')!.click();
    expect(second.host.querySelector('[data-node-id="b"]')?.getAttribute('aria-selected')).toBe('true');
    second.canvas.destroy();
  });

  it('fits a negative-positioned node and its self-loop into the viewport', () => {
    const { root, canvas } = mount();
    canvas.setGraph({
      nodes: [{ id: 'loop', label: 'Loop', position: { x: -300, y: -200 }, width: 160, height: 48 }],
      edges: [{ id: 'self', source: 'loop', target: 'loop' }],
    });
    root.querySelector<HTMLButtonElement>('[aria-label="Fit view"]')!.click();
    const transform = root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform;
    const match = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(transform)!;
    const [, x, y, zoom] = match.map(Number);
    // The loop's Bézier controls reach 80px above the source node.
    expect(x! + (-300 - 64) * zoom!).toBeGreaterThanOrEqual(0);
    expect(x! + (-300 + 160 + 64) * zoom!).toBeLessThanOrEqual(800);
    expect(y! + (-200 + 24 - 80) * zoom!).toBeGreaterThanOrEqual(0);
    expect(y! + (-200 + 48) * zoom!).toBeLessThanOrEqual(600);
    canvas.destroy();
  });
});

it('reset shortcut opens a large graph at the first node without changing positions', () => {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 80 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 4000, y: 80 }, width: 100, height: 50 }], edges: [] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  canvas.setViewport({ x: 30, y: 40, zoom: 0.5 }); root.focus();
  root.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }));
  expect(canvas.getViewport()).toEqual({ x: 300, y: -16, zoom: 1 });
  expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 50, y: 80 }); canvas.destroy();
});

it('opens a large graph on the configured entry node', () => {
  const host=document.createElement('div');document.body.append(host);hosts.push(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:4000,y:80},width:100,height:50}],edges:[]},{navigation:{entryNode:'b'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'0',bubbles:true,cancelable:true}));
  expect(canvas.getViewport()).toEqual({x:-3650,y:-16,zoom:1});canvas.destroy();
});
