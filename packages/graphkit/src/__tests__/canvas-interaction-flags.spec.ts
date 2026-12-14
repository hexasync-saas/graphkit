import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function setup() {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 400, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
    { id: 'override', label: 'Override', position: { x: 200, y: 100 }, draggable: true, selectable: true },
  ], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', selected: true }] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const pointer = (type: string, x: number, y: number, shiftKey = false) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, shiftKey }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  return { dom, doc, host, canvas, root, pointer, node, close() { canvas.destroy(); dom.window.close(); } };
}

it('preserves selection and host edits when disabled while explicit element permissions override the global flags', () => {
  const f = setup();
  try {
    f.canvas.interaction.setInteractive(false);
    expect(f.node('a').getAttribute('aria-disabled')).toBe('true'); expect(f.node('override').getAttribute('aria-disabled')).toBe('false');
    expect(f.host.querySelector('[data-edge-hit="ab"]')?.getAttribute('aria-disabled')).toBe('true');
    f.root.dispatchEvent(new f.dom.window.MouseEvent('click', { bubbles: true })); expect(f.canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['ab']);
    f.node('a').click(); expect(f.canvas.getSelectedNodes()).toEqual([]);
    f.node('override').click(); expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['override']);
    f.canvas.graphState.updateNode('a', { label: 'Host edit', selected: true }); expect(f.canvas.graphState.getNode('a')?.label).toBe('Host edit');
    f.canvas.interaction.setInteractive(true); expect(f.node('a').getAttribute('aria-disabled')).toBe('false');
  } finally { f.close(); }
});

it('cancels an active node drag and box selection when flags are disabled', () => {
  const f = setup(); const events: string[] = []; f.canvas.on('move', event => events.push(event.type));
  try {
    f.node('a').dispatchEvent(f.pointer('pointerdown', 10, 10)); f.root.dispatchEvent(f.pointer('pointermove', 110, 10));
    f.canvas.interaction.setFlags({ nodesDraggable: false }); f.root.dispatchEvent(f.pointer('pointerup', 110, 10));
    expect(f.canvas.graphState.getNode('a')?.position).toEqual({ x: 0, y: 0 }); expect(events).toEqual(['start', 'progress', 'cancel']);
    f.root.dispatchEvent(f.pointer('pointerdown', 0, 0, true)); f.root.dispatchEvent(f.pointer('pointermove', 250, 250, true));
    f.canvas.interaction.setFlags({ elementsSelectable: false }); f.root.dispatchEvent(f.pointer('pointerup', 250, 250, true));
    expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']);
  } finally { f.close(); }
});

it('cancels click connections on disable and respects explicit node overrides', () => {
  const f = setup(); const events: string[] = []; f.canvas.on('connection', event => events.push(event.type));
  try {
    const out = f.host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!;
    const input = f.host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind="target"]')!;
    out.click(); expect(events).toContain('clickConnectStart');
    f.canvas.interaction.setFlags({ nodesConnectable: false }); expect(events).toContain('clickConnectEnd');
    expect(out.getAttribute('aria-disabled')).toBe('true'); input.click(); expect(f.canvas.getSnapshot().edges).toHaveLength(1);
    f.canvas.graphState.updateNode('a', { connectable: true }); f.canvas.graphState.updateNode('b', { connectable: true });
    expect(out.getAttribute('aria-disabled')).toBe('false'); out.click(); input.click(); expect(f.canvas.getSnapshot().edges).toHaveLength(2);
  } finally { f.close(); }
});

it('keeps interaction policy instance-local and cancels a keyboard move disabled by its start listener', () => {
  const a = setup(); const b = setup(); const events: string[] = [];
  try {
    a.node('a').click(); a.canvas.on('move', event => { events.push(event.type); if (event.type === 'start') a.canvas.interaction.setFlags({ nodesDraggable: false }); });
    a.node('a').dispatchEvent(new a.dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
    expect(a.canvas.graphState.getNode('a')?.position).toEqual({ x: 0, y: 0 }); expect(events).toEqual(['start', 'cancel']);
    expect(b.canvas.interaction.get().nodesDraggable).toBe(true);
    a.canvas.interaction.setInteractive(false);
    a.node('override').dispatchEvent(a.pointer('pointerdown', 210, 110)); a.root.dispatchEvent(a.pointer('pointermove', 230, 110)); a.root.dispatchEvent(a.pointer('pointerup', 230, 110));
    expect(a.canvas.graphState.getNode('override')?.position.x).toBe(220);
  } finally { a.close(); b.close(); }
});
