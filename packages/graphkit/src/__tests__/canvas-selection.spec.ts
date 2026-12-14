// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
const hosts: HTMLElement[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const host of hosts.splice(0)) host.remove(); });
function setup(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 40, height: 40 },
    { id: 'b', label: 'B', position: { x: 100, y: 10 }, width: 40, height: 40 },
    { id: 'hidden', label: 'Hidden', position: { x: 100, y: 10 }, hidden: true },
    { id: 'no', label: 'No', position: { x: 100, y: 10 }, selectable: false },
  ], edges: [] }, options);
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  return { host, canvas, node, root };
}
function pointer(type: string, x: number, y: number, props: MouseEventInit = {}) { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, ...props }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; }
describe('multiple selection and movement', () => {
  it('toggles additive selection and reflects all committed nodes', () => {
    const { canvas, node } = setup(); const events: string[][] = [];
    canvas.on('selectionChangeNodes', (nodes) => events.push(nodes.map((item) => item.id)));
    node('a').click(); node('b').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a', 'b']);
    expect(node('a').getAttribute('aria-selected')).toBe('true'); expect(node('b').getAttribute('aria-selected')).toBe('true');
    expect(events).toEqual([['a'], ['a', 'b']]);
    node('a').dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['b']); canvas.destroy();
  });
  it('selects overlapping visible selectable nodes by box and preserves selection on cancel', () => {
    const { canvas, root } = setup();
    root.dispatchEvent(pointer('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(pointer('pointermove', 120, 30)); root.dispatchEvent(pointer('pointerup', 120, 30));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a', 'b']);
    root.dispatchEvent(pointer('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(pointer('pointermove', 10, 10)); root.dispatchEvent(pointer('pointercancel', 10, 10));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a', 'b']); canvas.destroy();
  });
  it('moves selected nodes together and restores both on cancelled or rejected drag', () => {
    const { canvas, node } = setup(); node('a').click(); node('b').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    node('a').dispatchEvent(pointer('pointerdown', 10, 10)); node('a').dispatchEvent(pointer('pointermove', 30, 40)); node('a').dispatchEvent(pointer('pointerup', 30, 40));
    expect(canvas.getSnapshot().nodes.slice(0, 2).map((item) => item.position)).toEqual([{ x: 30, y: 40 }, { x: 120, y: 40 }]);
    node('a').dispatchEvent(pointer('pointerdown', 30, 40)); node('a').dispatchEvent(pointer('pointermove', 50, 60)); node('a').dispatchEvent(pointer('pointercancel', 50, 60));
    expect(canvas.getSnapshot().nodes.slice(0, 2).map((item) => item.position)).toEqual([{ x: 30, y: 40 }, { x: 120, y: 40 }]); canvas.destroy();
  });
  it('moves selected ancestors once and leaves relative child position unchanged', () => {
    const host = document.createElement('div'); document.body.append(host); hosts.push(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'parent', label: 'P', position: { x: 10, y: 10 }, selected: true, group: { expanded: true } },
      { id: 'child', label: 'C', position: { x: 15, y: 15 }, parentId: 'parent', selected: true },
    ], edges: [] });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const parent = host.querySelector<HTMLElement>('[data-node-id="parent"]')!;
    parent.dispatchEvent(pointer('pointerdown', 10, 10)); parent.dispatchEvent(pointer('pointermove', 30, 30)); parent.dispatchEvent(pointer('pointerup', 30, 30));
    expect(canvas.getSnapshot().nodes.map((item) => item.position)).toEqual([{ x: 30, y: 30 }, { x: 15, y: 15 }]); canvas.destroy();
  });
  it('uses Shift+arrow movement and reports rejection from a controlled host', () => {
    const { canvas, node } = setup({ controlled: { nodes: true }, onChange: () => false });
    canvas.setGraph({ ...canvas.getSnapshot(), nodes: canvas.getSnapshot().nodes.map((item) => ({ ...item, selected: item.id === 'a' })) });
    const events: string[] = []; canvas.on('move', (event) => events.push(event.type));
    node('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(10);
    node('a').dispatchEvent(pointer('pointerdown', 10, 10)); node('a').dispatchEvent(pointer('pointermove', 50, 10)); node('a').dispatchEvent(pointer('pointerup', 50, 10));
    expect(events.slice(-3)).toEqual(['start', 'progress', 'cancel']);
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(10); canvas.destroy();
  });

  it('auto-pans a group while dragging near the viewport edge and stops on cancellation', () => {
    const callbacks = new Map<number, FrameRequestCallback>(); let sequence = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { const id = ++sequence; callbacks.set(id, callback); return id; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => { callbacks.delete(id); });
    const { canvas, node, root } = setup();
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400, x: 0, y: 0, toJSON() {} });
    node('a').click(); node('a').dispatchEvent(pointer('pointerdown', 100, 100)); node('a').dispatchEvent(pointer('pointermove', 490, 100));
    const before = canvas.getViewport().x;
    for (const [id, callback] of [...callbacks]) { callbacks.delete(id); callback(0); }
    expect(canvas.getViewport().x).toBeLessThan(before);
    node('a').dispatchEvent(pointer('pointercancel', 490, 100));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(10); canvas.destroy();
  });

  it('preserves node selection when pointer capture retargets the click to the canvas', () => {
    const { canvas, node, root } = setup();
    node('a').dispatchEvent(pointer('pointerdown', 20, 20));
    root.dispatchEvent(pointer('pointerup', 20, 20));
    root.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 20 }));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a']);
    node('b').dispatchEvent(pointer('pointerdown', 110, 20, { ctrlKey: true }));
    node('b').dispatchEvent(pointer('pointerup', 110, 20, { ctrlKey: true }));
    node('b').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, clientX: 110, clientY: 20 }));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a', 'b']);
    canvas.destroy();
  });

  it('cancels box and group drag if pointer capture is lost', () => {
    const { canvas, root, node } = setup(); const events: string[] = [];
    canvas.on('move', (event) => events.push(event.type));
    node('a').click(); node('a').dispatchEvent(pointer('pointerdown', 10, 10)); node('a').dispatchEvent(pointer('pointermove', 30, 30));
    root.dispatchEvent(pointer('lostpointercapture', 30, 30));
    expect(events.at(-1)).toBe('cancel'); expect(node('a').style.left).toBe('10px');
    root.dispatchEvent(pointer('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(pointer('pointermove', 120, 40));
    root.dispatchEvent(pointer('lostpointercapture', 120, 40)); root.dispatchEvent(pointer('pointerup', 120, 40));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a']); canvas.destroy();
  });
  it('cancels the entire drag when another selected member changes', () => {
    const { canvas, node } = setup(); const events: string[] = [];
    node('a').click(); node('b').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    canvas.on('move', (event) => events.push(event.type));
    node('a').dispatchEvent(pointer('pointerdown', 10, 10)); node('a').dispatchEvent(pointer('pointermove', 30, 30));
    canvas.graphState.proposeChanges({ nodes: [{ type: 'position', id: 'b', position: { x: 200, y: 10 } }] });
    expect(events.at(-1)).toBe('cancel'); node('a').dispatchEvent(pointer('pointerup', 30, 30));
    expect(canvas.getSnapshot().nodes.slice(0, 2).map((item) => item.position)).toEqual([{ x: 10, y: 10 }, { x: 200, y: 10 }]); canvas.destroy();
  });
  it('delivers a stable selection snapshot if an earlier listener removes a selected node', () => {
    const { canvas, node } = setup(); const events: string[][] = [];
    canvas.on('selectionChange', (id) => { if (id === 'a') canvas.graphState.removeNode('a'); });
    canvas.on('selectionChangeNodes', (items) => events.push(items.map((item) => item.id)));
    node('a').click(); expect(events).toEqual([['a'], []]); canvas.destroy();
  });
  it('starts a box in a frame body without selecting the partially covered frame', () => {
    const host = document.createElement('div'); document.body.append(host); hosts.push(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'frame', type: 'wf-group', label: 'Frame', position: { x: 0, y: 0 }, width: 300, height: 200, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'frame', position: { x: 100, y: 60 }, width: 40, height: 40 },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const frame = host.querySelector<HTMLElement>('[data-node-id="frame"]')!; const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    frame.dispatchEvent(pointer('pointerdown', 80, 40, { shiftKey: true })); root.dispatchEvent(pointer('pointermove', 120, 80)); root.dispatchEvent(pointer('pointerup', 120, 80));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['a']); canvas.destroy();
  });

  it('selects collapsed cards on positive overlap but excludes edge-only contact', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: false } },
      { id: 'child', label: 'Child', parentId: 'g', position: { x: 10, y: 10 } },
      { id: 'touch', label: 'Touch', position: { x: 120, y: 70 }, width: 30, height: 30 },
    ], edges: [] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    root.dispatchEvent(pointer('pointerdown', 80, 45, { shiftKey: true })); root.dispatchEvent(pointer('pointermove', 120, 70)); root.dispatchEvent(pointer('pointerup', 120, 70));
    expect(canvas.getSelectedNodes().map((item) => item.id)).toEqual(['g']); canvas.destroy(); host.remove();
  });

});
