// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

// A pressed handle takes no pointer capture before the drag threshold, so events outside the canvas reach only the window.
const cleanups: (() => void)[] = [];
afterEach(() => { for (const clean of cleanups.splice(0)) clean(); vi.restoreAllMocks(); document.body.replaceChildren(); });
const pointer = (type: string, x: number, pointerId = 7) => {
  const event = new MouseEvent(type, { bubbles: true, composed: true, button: 0, clientX: x, clientY: 10 });
  Object.defineProperty(event, 'pointerId', { value: pointerId }); return event;
};
const mount = () => {
  const host = document.createElement('div'); const outside = document.createElement('div'); document.body.append(host, outside);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [] }, { jumps: false });
  cleanups.push(() => canvas.destroy());
  const events: string[] = []; canvas.on('connection', event => events.push(event.type));
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const handle = host.querySelector<HTMLElement>('[data-handle-id="out"]')!;
  return { canvas, outside, root, handle, events, press: (pointerId?: number) => handle.dispatchEvent(pointer('pointerdown', 10, pointerId)) };
};
const ended = (events: string[]) => events.filter(type => type === 'connectEnd').length;

it('starts a connection when the first move lands outside, and ends it on release outside', () => {
  const { canvas, outside, events, press, root } = mount(); press();
  outside.dispatchEvent(pointer('pointermove', 900));
  expect(canvas.getConnectionState()).toMatchObject({ started: true, pointer: { x: 900, y: 10 } }); expect(events[0]).toBe('connectStart');
  outside.dispatchEvent(pointer('pointerup', 900)); expect(canvas.getConnectionState()).toBeNull(); expect(ended(events)).toBe(1);
  root.dispatchEvent(pointer('pointermove', 50)); expect(canvas.getConnectionState()).toBeNull(); expect(events.filter(type => type === 'connectStart')).toHaveLength(1);
});

it.each(['pointerup', 'pointercancel'])('ends an unstarted press on %s outside, so returning starts nothing', type => {
  const { canvas, outside, root, events, press } = mount(); press(); outside.dispatchEvent(pointer(type, 900));
  expect(canvas.getConnectionState()).toBeNull(); root.dispatchEvent(pointer('pointermove', 50)); root.dispatchEvent(pointer('pointermove', 80));
  expect(canvas.getConnectionState()).toBeNull(); expect(events).toEqual([]);
});

it('ends a started connection as cancelled on pointercancel outside', () => {
  const { canvas, outside, press } = mount(); const outcomes: unknown[] = []; canvas.on('connection', event => { if (event.type === 'connectEnd') outcomes.push(event.outcome); });
  press(); outside.dispatchEvent(pointer('pointermove', 900)); outside.dispatchEvent(pointer('pointercancel', 900));
  expect(canvas.getConnectionState()).toBeNull(); expect(outcomes).toEqual(['cancelled']);
});

it('ignores a second pointer outside', () => {
  const { canvas, outside, press } = mount(); press();
  outside.dispatchEvent(pointer('pointermove', 900, 8)); outside.dispatchEvent(pointer('pointerup', 900, 8));
  expect(canvas.getConnectionState()).toMatchObject({ started: false, pointer: { x: 10 } });
  outside.dispatchEvent(pointer('pointermove', 900)); expect(canvas.getConnectionState()?.started).toBe(true);
  outside.dispatchEvent(pointer('pointerup', 900, 8)); expect(canvas.getConnectionState()?.started).toBe(true);
  outside.dispatchEvent(pointer('pointerup', 900)); expect(canvas.getConnectionState()).toBeNull();
});

it('takes capture only after the drag threshold', () => {
  const { outside, root, press } = mount(); let captured = false; const capture = vi.fn(() => { captured = true; });
  Object.assign(root, { setPointerCapture: capture, hasPointerCapture: () => captured, releasePointerCapture: () => { captured = false; } });
  press(); expect(capture).not.toHaveBeenCalled(); outside.dispatchEvent(pointer('pointermove', 10)); expect(capture).not.toHaveBeenCalled();
  outside.dispatchEvent(pointer('pointermove', 900)); expect(capture).toHaveBeenCalledExactlyOnceWith(7);
});

it('holds one set of window listeners for each press and none after the gesture or destroy', () => {
  const { canvas, outside, root, press } = mount(); const live: string[] = []; const types = ['pointermove', 'pointerup', 'pointercancel'];
  const add = window.addEventListener.bind(window); const remove = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => { if (types.includes(type)) live.push(type); add(type, listener, options); });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => { if (types.includes(type)) live.splice(live.indexOf(type), 1); remove(type, listener, options); });
  for (let round = 0; round < 3; round++) { press(); expect([...live].sort()).toEqual([...types].sort()); (round ? outside : root).dispatchEvent(pointer('pointerup', 12)); expect(live).toEqual([]); }
  press(); window.dispatchEvent(new Event('blur')); expect(live).toEqual([]); expect(canvas.getConnectionState()).toBeNull();
  press(); expect(live).toHaveLength(3); canvas.destroy(); expect(live).toEqual([]);
  expect(() => { outside.dispatchEvent(pointer('pointermove', 900)); outside.dispatchEvent(pointer('pointerup', 900)); }).not.toThrow();
});
