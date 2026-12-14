// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasGraph } from '../canvas.js';
import type { WorkflowConnectionSessionEvent } from '../connection-session.js';

const graph = (): WorkflowCanvasGraph => ({
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
    { id: 'c', label: 'C', position: { x: 400, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ],
  edges: [{ id: 'old', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in', data: { nested: { label: 'original' } } }],
});
const canvases: ReturnType<typeof createWorkflowCanvas>[] = [];
const hosts: HTMLElement[] = [];
afterEach(() => { for (const canvas of canvases.splice(0)) canvas.destroy(); for (const host of hosts.splice(0)) host.remove(); vi.restoreAllMocks(); });
function mount(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const id = this.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    const x = id === 'a' ? 0 : id === 'b' ? 200 : id === 'c' ? 400 : 0;
    const left = x + (this.dataset.handleKind === 'source' ? 100 : 0);
    const width = this.dataset.handleKind ? 10 : id ? 100 : 800;
    return { x: left, y: 0, left, right: left + width, top: 0, bottom: 20, width, height: 20, toJSON() {} } as DOMRect;
  });
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, graph(), { jumps: false, ...options }); canvases.push(canvas);
  const events: WorkflowConnectionSessionEvent[] = []; canvas.on('connection', (event) => events.push(event));
  const handle = (id: string, kind: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"] [data-handle-kind="${kind}"]`)!;
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  return { host, canvas, events, handle, root };
}
function pointer(type: string, x: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 10 });
  Object.defineProperty(event, 'pointerId', { value: 7 }); return event;
}
const key = (key: string) => new KeyboardEvent('keydown', { key, bubbles: true });

describe('canvas connection native metadata', () => {
  it('carries the actual pointer events, validity and the same instance as canvas interaction events', () => {
    const { canvas, host, root, handle, events } = mount();
    let interactionInstance: symbol | undefined;
    canvas.on('nodeClick', (event) => { interactionInstance = event.instance; });
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const down = pointer('pointerdown', 105); const move = pointer('pointermove', 405); const up = pointer('pointerup', 405);
    handle('a', 'source').dispatchEvent(down); root.dispatchEvent(move); root.dispatchEvent(up);
    expect(events.map((event) => event.type)).toEqual(['connectStart', 'connectionProgress', 'connect', 'connectEnd']);
    expect(events.map((event) => event.nativeEvent)).toEqual([move, move, up, up]);
    expect(typeof interactionInstance).toBe('symbol');
    expect(events.every((event) => event.instance === interactionInstance)).toBe(true);
    expect(events.at(-1)).toMatchObject({ isValid: true, outcome: 'committed' });
  });
  it('keeps mouse click and keyboard events distinct and uses a separate instance per canvas', () => {
    const first = mount(); const second = mount();
    const start = new MouseEvent('click', { bubbles: true }); const finish = new MouseEvent('click', { bubbles: true });
    first.handle('a', 'source').dispatchEvent(start); first.handle('c', 'target').dispatchEvent(finish);
    const keyboardStart = key('Enter'); const keyboardEnd = key('Enter');
    second.handle('a', 'source').dispatchEvent(keyboardStart); second.handle('c', 'target').dispatchEvent(keyboardEnd);
    expect(first.events.map((event) => event.nativeEvent)).toEqual([start, finish, finish]);
    expect(second.events.map((event) => event.nativeEvent)).toEqual([keyboardStart, keyboardEnd, keyboardEnd]);
    expect(typeof first.events[0]?.instance).toBe('symbol');
    expect(typeof second.events[0]?.instance).toBe('symbol');
    expect(first.events[0]?.instance).not.toBe(second.events[0]?.instance);
  });
  it('retains an original reconnect snapshot after a controlled proposal and carries keyboard events', () => {
    const { host, canvas, events, handle } = mount({ controlled: { edges: true } });
    const start = key('Enter'); const end = key('Enter');
    host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!.dispatchEvent(start);
    handle('c', 'target').dispatchEvent(end);
    expect(events.map((event) => event.type)).toEqual(['clickConnectStart', 'reconnectStart', 'reconnect', 'clickConnectEnd', 'reconnectEnd']);
    expect(events.map((event) => event.nativeEvent)).toEqual([start, start, end, end, end]);
    expect(events.at(-1)).toMatchObject({ outcome: 'proposed', isValid: true, originalEdge: { id: 'old', target: 'b', data: { nested: { label: 'original' } } } });
    const snapshot = events.at(-1)?.originalEdge as { data: { nested: { label: string } } };
    canvas.graphState.updateEdge('old', { data: { nested: { label: 'changed' } } });
    expect(snapshot.data.nested.label).toBe('original');
    expect(Object.isFrozen(snapshot)).toBe(true); expect(Object.isFrozen(snapshot.data.nested)).toBe(true);
  });
  it('reports native cancellation and rejected controlled changes without claiming invalid geometry', () => {
    const rejected = mount({ controlled: { edges: true }, onChange: () => false });
    const start = key('Enter'); const end = key('Enter');
    rejected.handle('a', 'source').dispatchEvent(start); rejected.handle('c', 'target').dispatchEvent(end);
    expect(rejected.events.at(-1)).toMatchObject({ type: 'clickConnectEnd', nativeEvent: end, isValid: true, outcome: 'cancelled' });
    expect(rejected.events.some((event) => event.type === 'connect')).toBe(false);
    const cancelled = mount(); const escape = key('Escape');
    cancelled.handle('a', 'source').dispatchEvent(key('Enter')); cancelled.root.dispatchEvent(escape);
    expect(cancelled.events.at(-1)).toMatchObject({ type: 'clickConnectEnd', nativeEvent: escape, outcome: 'cancelled' });
    cancelled.handle('a', 'source').dispatchEvent(key('Enter')); cancelled.canvas.graphState.removeNode('a');
    expect(cancelled.events.at(-1)).toMatchObject({ type: 'clickConnectEnd', nativeEvent: null, outcome: 'cancelled' });
  });
});
