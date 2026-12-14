// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvasEvents } from '../canvas-events.js';

it('snapshots deeply nested graph data without recursion and preserves cycles and shared identities', () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-node-id="a"></div>'; document.body.append(root);
  const data: { next?: unknown; shared?: unknown; again?: unknown; self?: unknown; opaque?: Date } = {}; let cursor = data;
  for (let i = 0; i < 20000; i++) { const next = {}; cursor.next = next; cursor = next; }
  const shared = { value: 1 }; data.shared = shared; data.again = shared; data.self = data; data.opaque = new Date(0);
  const events = createWorkflowCanvasEvents({ root, getNode: () => ({ id: 'a', data }), getEdge: () => undefined }); let copy: typeof data | undefined;
  events.subscribe(event => { if (event.target.kind === 'node') copy = event.target.node.data; });
  root.firstElementChild!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(copy !== data).toBe(true); expect(copy?.self === copy).toBe(true); expect(copy?.shared === copy?.again).toBe(true); expect(copy?.shared !== shared).toBe(true); expect(copy?.opaque).not.toBe(data.opaque); expect(copy?.opaque?.getTime()).toBe(0);
  let tail: unknown = copy; for (let i = 0; i < 20000; i++) tail = (tail as { next: unknown }).next; expect(Object.isFrozen(tail)).toBe(true);
  events.destroy(); root.remove();
});

it('emits minimap node hover, click and double-click as detached node events', () => {
  const root = document.createElement('div'); root.innerHTML = '<div class="graphkit-minimap"><svg><g data-minimap-node="a"><path></path></g></svg></div>'; document.body.append(root);
  const node = { id: 'a', data: { label: 'A' } }; const events = createWorkflowCanvasEvents({ root, getNode: id => id === node.id ? node : undefined, getEdge: () => undefined }); const received = vi.fn(); events.subscribe(received);
  const path = root.querySelector('path')!;
  path.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); path.dispatchEvent(new MouseEvent('pointermove', { bubbles: true })); path.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); path.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 })); path.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }));
  expect(received.mock.calls.map(call => call[0].type)).toEqual(['miniMapNodeMouseEnter', 'miniMapNodeMouseMove', 'miniMapNodeClick', 'miniMapNodeDoubleClick', 'miniMapNodeMouseLeave']);
  const snapshot = received.mock.calls[2]![0].target.node; expect(snapshot).not.toBe(node); expect(snapshot.data).toEqual({ label: 'A' }); expect(Object.isFrozen(snapshot.data)).toBe(true);
  events.destroy(); path.dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(received).toHaveBeenCalledTimes(5); root.remove();
});

it('retains the pressed node across minimap rerender and pointer capture, but not a drag or cancellation', () => {
  const root = document.createElement('div'); root.innerHTML = '<div class="graphkit-minimap"><svg><g data-minimap-node="a"><path></path></g></svg></div>'; document.body.append(root);
  const minimap = root.firstElementChild!; const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined }); const received = vi.fn(); events.subscribe(received);
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  root.querySelector('path')!.dispatchEvent(pointer('pointerdown', 10)); minimap.querySelector('svg')!.replaceChildren(); (minimap as HTMLElement).hidden = true;
  const up = pointer('pointerup', 10); minimap.dispatchEvent(up); expect(received).toHaveBeenCalledOnce(); expect(received.mock.calls[0]![0].nativeEvent).toBe(up);
  (minimap as HTMLElement).hidden = false; minimap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(received.mock.calls.map(call => call[0].type)).toEqual(['miniMapNodeClick']);
  minimap.querySelector('svg')!.innerHTML = '<g data-minimap-node="a"><path></path></g>'; root.querySelector('path')!.dispatchEvent(pointer('pointerdown', 10)); minimap.dispatchEvent(pointer('pointermove', 20)); minimap.dispatchEvent(pointer('pointerup', 20)); minimap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  root.querySelector('path')!.dispatchEvent(pointer('pointerdown', 10)); minimap.dispatchEvent(pointer('pointercancel', 10)); minimap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(received).toHaveBeenCalledTimes(1); events.destroy(); root.remove();
});

it('delivers the pressed node when auto-hiding sends pointerup to the canvas scene', () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div><div class="graphkit-minimap"><svg><g data-minimap-node="a"><path></path></g></svg></div>'; document.body.append(root);
  const scene = root.firstElementChild!; const minimap = root.lastElementChild as HTMLElement;
  const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined }); const received = vi.fn(); events.subscribe(received);
  const pointer = (type: string, x = 10) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  try {
    minimap.querySelector('path')!.dispatchEvent(pointer('pointerdown')); minimap.hidden = true; scene.dispatchEvent(pointer('pointerup'));
    expect(received.mock.calls.map(call => call[0].type)).toEqual(['miniMapNodeClick']);
    minimap.hidden = false; minimap.querySelector('path')!.dispatchEvent(pointer('pointerdown')); scene.dispatchEvent(pointer('pointerup'));
    expect(received).toHaveBeenCalledTimes(1);
    minimap.querySelector('path')!.dispatchEvent(pointer('pointerdown')); minimap.hidden = true; scene.dispatchEvent(pointer('pointercancel')); scene.dispatchEvent(pointer('pointerup'));
    expect(received).toHaveBeenCalledTimes(1);
    minimap.hidden = false; minimap.querySelector('path')!.dispatchEvent(pointer('pointerdown')); minimap.remove(); scene.dispatchEvent(pointer('pointerup'));
    expect(received).toHaveBeenCalledTimes(1);
  } finally { events.destroy(); root.remove(); }
});

it('emits captured minimap double-click only when both clicks refer to the same node', () => {
  const root = document.createElement('div'); root.innerHTML = '<div class="graphkit-minimap"><svg></svg></div>'; document.body.append(root);
  const minimap = root.firstElementChild!; const svg = minimap.firstElementChild!; const events = createWorkflowCanvasEvents({ root, getNode: id => ({ id }), getEdge: () => undefined }); const received = vi.fn(); events.subscribe(received);
  const pointer = (type: string) => { const event = new MouseEvent(type, { bubbles: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  const click = (id: string) => { svg.innerHTML = `<g data-minimap-node="${id}"></g>`; svg.firstElementChild!.dispatchEvent(pointer('pointerdown')); svg.replaceChildren(); minimap.dispatchEvent(pointer('pointerup')); minimap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); };
  click('a'); click('a'); minimap.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
  expect(received.mock.calls.map(call => call[0].type)).toEqual(['miniMapNodeClick', 'miniMapNodeClick', 'miniMapNodeDoubleClick']);
  click('a'); click('b'); minimap.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
  expect(received.mock.calls.filter(call => call[0].type === 'miniMapNodeDoubleClick')).toHaveLength(1); events.destroy(); root.remove();
});
