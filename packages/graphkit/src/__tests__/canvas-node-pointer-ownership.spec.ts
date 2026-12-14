// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

function pointer(type: string, x: number, shiftKey = false): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, shiftKey });
  Object.defineProperty(event, 'pointerId', { value: 7 });
  return event;
}

it.each([false, true])('leaves cancelled custom node gestures to the host (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host); let surface!: HTMLDivElement;
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('node', 'custom', container => { surface = document.createElement('div'); container.append(surface); return { update() {}, dispose() {} }; });
  const onChange = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 80 }], edges: [] }, { renderers, controlled: { nodes: controlled }, onChange });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const pointerBubbled = vi.fn(); const clickBubbled = vi.fn(); const moved = vi.fn();
  host.addEventListener('pointerdown', pointerBubbled); host.addEventListener('click', clickBubbled); surface.addEventListener('pointermove', moved);
  const cancel = (event: Event) => event.preventDefault();
  surface.addEventListener('pointerdown', cancel); surface.addEventListener('click', cancel);
  try {
    surface.dispatchEvent(pointer('pointerdown', 0)); surface.dispatchEvent(pointer('pointermove', 20)); surface.dispatchEvent(pointer('pointerup', 20));
    surface.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 0, y: 0 });
    expect(canvas.getSnapshot().nodes[0]!.selected).not.toBe(true); expect(onChange).not.toHaveBeenCalled();
    expect(pointerBubbled).toHaveBeenCalledTimes(1); expect(clickBubbled).toHaveBeenCalledTimes(1); expect(moved).toHaveBeenCalledTimes(1);
    surface.removeEventListener('pointerdown', cancel); surface.removeEventListener('click', cancel);
    surface.dispatchEvent(pointer('pointerdown', 0)); surface.dispatchEvent(pointer('pointermove', 20)); surface.dispatchEvent(pointer('pointerup', 20));
    expect(onChange).toHaveBeenCalled();
    if (!controlled) expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(20);
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('does not drag a selection or pan after a cancelled overlay pointerdown (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 40, height: 40 },
    { id: 'b', label: 'B', position: { x: 100, y: 10 }, width: 40, height: 40 },
  ], edges: [] }, { controlled: { nodes: controlled }, onChange });
  const event = (type: string, x: number, y: number, shiftKey = false) => {
    const value = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, shiftKey });
    Object.defineProperty(value, 'pointerId', { value: 7 }); return value;
  };
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    root.dispatchEvent(event('pointerdown', 0, 0, true)); root.dispatchEvent(event('pointermove', 150, 60, true)); root.dispatchEvent(event('pointerup', 150, 60, true));
    if (controlled) { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, selected: true })) }); }
    const overlay = host.querySelector<HTMLElement>('[data-selection-overlay]')!; expect(overlay).not.toBeNull();
    const cancel = (value: Event) => value.preventDefault(); const bubbled = vi.fn();
    host.addEventListener('pointerdown', cancel, true); host.addEventListener('pointerdown', bubbled); onChange.mockClear();
    overlay.dispatchEvent(event('pointerdown', 70, 20)); root.dispatchEvent(event('pointermove', 90, 40)); root.dispatchEvent(event('pointerup', 90, 40));
    expect(canvas.getSnapshot().nodes.map(node => node.position)).toEqual([{ x: 10, y: 10 }, { x: 100, y: 10 }]);
    expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); expect(onChange).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('pointerdown', cancel, true);
    overlay.dispatchEvent(event('pointerdown', 70, 20)); root.dispatchEvent(event('pointermove', 90, 40)); root.dispatchEvent(event('pointerup', 90, 40));
    expect(onChange).toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('does not clear selection for a cancelled pane click (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const onChange = vi.fn(); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 0, y: 0 } }], edges: [] }, { controlled: { nodes: controlled }, onChange });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancel = (event: Event) => event.preventDefault(); const bubbled = vi.fn();
  host.addEventListener('click', cancel, true); host.addEventListener('click', bubbled);
  try {
    root.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getSnapshot().nodes[0]!.selected).toBe(true); expect(onChange).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('click', cancel, true); root.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(onChange).toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it.each([['handle', false], ['handle', true], ['line', false], ['line', true]] as const)('leaves cancelled resize %s pointerdown to the host (controlled=%s)', (kind, controlled) => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 10, y: 20 }, width: 100, height: 50, selected: true, resizable: true }], edges: [] }, { controlled: { nodes: controlled } });
  const target = host.querySelector<HTMLElement>(kind === 'handle' ? '[data-resize-handle="e"]' : '[data-resize-line="e"]')!;
  const cancel = (event: Event) => event.preventDefault(); const bubbled = vi.fn(); const resize = vi.fn();
  host.addEventListener('pointerdown', cancel, true); host.addEventListener('pointerdown', bubbled); canvas.on('resize', resize);
  try {
    expect(target).not.toBeNull(); target.dispatchEvent(pointer('pointerdown', 0));
    expect(resize).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('pointerdown', cancel, true); target.dispatchEvent(pointer('pointerdown', 0));
    expect(resize).toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('leaves a cancelled edge control pointerdown to the host (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 40 },
    { id: 'b', label: 'B', position: { x: 240, y: 0 }, width: 40, height: 40 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b', editable: true, controlPoints: [{ x: 140, y: 100 }] }] }, { jumps: false, controlled: { edges: controlled } });
  const control = host.querySelector<SVGElement>('[data-edge-control="ab"]')!; const geometry = vi.fn(); const bubbled = vi.fn();
  const cancel = (event: Event) => event.preventDefault(); host.addEventListener('pointerdown', cancel, true); host.addEventListener('pointerdown', bubbled); canvas.on('edgeGeometry', geometry);
  try {
    expect(control).not.toBeNull(); control.dispatchEvent(pointer('pointerdown', 0));
    expect(geometry).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('pointerdown', cancel, true); control.dispatchEvent(pointer('pointerdown', 0));
    expect(geometry).toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['[data-edge-hit="ab"]', '[data-edge-label="ab"]', '[data-edge-label-background="ab"]'].flatMap(selector => [false, true].map(controlled => [selector, controlled] as const)))('leaves a cancelled edge click at %s to the host (controlled=%s)', (selector, controlled) => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 40 },
    { id: 'b', label: 'B', position: { x: 240, y: 0 }, width: 40, height: 40 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b', label: 'Edge' }] }, { jumps: false, onChange, controlled: { edges: controlled } });
  const target = host.querySelector<SVGElement>(selector)!; const cancel = (event: Event) => event.preventDefault(); const bubbled = vi.fn();
  host.addEventListener('click', cancel, true); host.addEventListener('click', bubbled);
  try {
    expect(target).not.toBeNull(); target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getSnapshot().edges[0]!.selected).not.toBe(true); expect(onChange).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('click', cancel, true); target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(onChange).toHaveBeenCalled(); if (!controlled) expect(canvas.getSnapshot().edges[0]!.selected).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it('leaves a cancelled group toggle click to the host', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 0, y: 0 }, group: { expanded: false } }], edges: [] }, { onChange });
  const toggled = vi.fn(); canvas.on('groupToggle', toggled);
  const button = host.querySelector<HTMLButtonElement>('[data-group-toggle="g"]')!; const cancel = (event: Event) => event.preventDefault(); const bubbled = vi.fn();
  host.addEventListener('click', cancel, true); host.addEventListener('click', bubbled);
  try {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getSnapshot().nodes[0]!.group?.expanded).toBe(false); expect(onChange).not.toHaveBeenCalled(); expect(toggled).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('click', cancel, true); button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(toggled).toHaveBeenCalledTimes(1);
  } finally { canvas.destroy(); host.remove(); }
});

it('does not zoom for a cancelled canvas control click', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const button = host.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!; const cancel = (event: Event) => event.preventDefault(); const bubbled = vi.fn();
  host.addEventListener('click', cancel, true); host.addEventListener('click', bubbled);
  try {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getViewport().zoom).toBe(1); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('click', cancel, true); button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(canvas.getViewport().zoom).toBeGreaterThan(1);
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['pointerdown', 'keydown'] as const)('keeps layout preview when %s was already cancelled before reaching canvas capture', type => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancelled = vi.fn(); const cancel = (event: Event) => event.preventDefault();
  host.addEventListener(type, cancel, true);
  try {
    canvas.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    root.dispatchEvent(type === 'pointerdown' ? pointer('pointerdown', 0) : new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    expect(cancelled).not.toHaveBeenCalled(); expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(30);
    host.removeEventListener(type, cancel, true);
    root.dispatchEvent(type === 'pointerdown' ? pointer('pointerdown', 0) : new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    expect(cancelled).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['pointerdown', 'keydown'] as const)('keeps a deferred selection overlay when %s was cancelled before canvas capture', type => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 40, height: 40 },
    { id: 'b', label: 'B', position: { x: 100, y: 10 }, width: 40, height: 40 },
  ], edges: [] }, { controlled: { nodes: true } });
  const event = (eventType: string, x: number, y: number, shiftKey = false) => {
    const value = new MouseEvent(eventType, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, shiftKey });
    Object.defineProperty(value, 'pointerId', { value: 7 }); return value;
  };
  const cancel = (value: Event) => value.preventDefault();
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    root.dispatchEvent(event('pointerdown', 0, 0, true)); root.dispatchEvent(event('pointermove', 150, 60)); root.dispatchEvent(event('pointerup', 150, 60));
    expect(host.querySelector('[data-selection-overlay]')).toBeNull(); host.addEventListener(type, cancel, true);
    root.dispatchEvent(type === 'pointerdown' ? event('pointerdown', 20, 20) : new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, selected: true })) });
    expect(host.querySelector('[data-selection-overlay]')).not.toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('does not cancel an active connection for a host-cancelled Escape key', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] }], edges: [] });
  const handle = host.querySelector<HTMLElement>('[data-handle-id="out"]')!; const cancel = (event: Event) => event.preventDefault(); const bubbled = vi.fn();
  try {
    handle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); expect(canvas.getConnectionState()).not.toBeNull();
    host.addEventListener('keydown', cancel, true); host.addEventListener('keydown', bubbled);
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()).not.toBeNull(); expect(bubbled).toHaveBeenCalledTimes(1);
    host.removeEventListener('keydown', cancel, true); handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});
