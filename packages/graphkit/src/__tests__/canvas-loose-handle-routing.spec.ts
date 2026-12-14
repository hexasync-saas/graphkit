// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
const rect = (x: number, y: number, width: number, height: number) => ({ x, y, left: x, top: y, right: x + width, bottom: y + height, width, height, toJSON() {} } as DOMRect);
it('routes loose same-kind endpoints and keeps normal-kind precedence for duplicate IDs', () => {
  const host = document.createElement('div'); document.body.append(host); const diagnostic = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50, handles: [{ id: 'out', kind: 'source', side: 'right' }, { id: 'same', kind: 'source', side: 'right' }, { id: 'same', kind: 'target', side: 'left' }] },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50, handles: [{ id: 'other-source', kind: 'source', side: 'left' }, { id: 'same', kind: 'source', side: 'right' }, { id: 'same', kind: 'target', side: 'left' }] },
    { id: 'c', label: 'C', position: { x: 600, y: 0 }, width: 100, height: 50, handles: [{ id: 'in-only', kind: 'target', side: 'right' }] },
    { id: 'd', label: 'D', position: { x: 900, y: 0 }, width: 100, height: 50, handles: [{ id: 'in-two', kind: 'target', side: 'left' }] },
  ], edges: [{ id: 'ss', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'other-source' }, { id: 'tt', source: 'c', sourceHandle: 'in-only', target: 'd', targetHandle: 'in-two' }, { id: 'both', source: 'a', sourceHandle: 'same', target: 'b', targetHandle: 'same' }] }, { jumps: false, connection: { mode: 'loose' }, onDiagnostic: diagnostic });
  for (const [id, x] of [['a', 0], ['b', 300], ['c', 600], ['d', 900]] as const) {
    const node = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!; vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(rect(x, 0, 100, 50));
    for (const handle of node.querySelectorAll<HTMLElement>('[data-handle-kind]')) { const side = handle.dataset.handleKind === 'source' ? 90 : 0; vi.spyOn(handle, 'getBoundingClientRect').mockReturnValue(rect(x + side, 20, 10, 10)); }
  }
  canvas.updateNodeInternals(['a', 'b', 'c', 'd']);
  // Endpoints use the outward edge of the measured handle, not its center.
  expect(canvas.getEdgeRoute('ss')).toMatchObject({ source: { x: 100, y: 25 }, target: { x: 390, y: 25 } });
  expect(canvas.getEdgeRoute('tt')).toMatchObject({ source: { x: 610, y: 25 }, target: { x: 900, y: 25 } });
  expect(canvas.getEdgeRoute('both')).toMatchObject({ source: { x: 100, y: 25 }, target: { x: 300, y: 25 } }); canvas.destroy();
});
it('reconnects the source of a loose source-to-source edge without reversing it', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { const node = this.closest<HTMLElement>('[data-node-id]'); const x = node?.dataset.nodeId === 'a' ? 0 : node?.dataset.nodeId === 'b' ? 300 : node?.dataset.nodeId === 'c' ? 600 : 0; return this.dataset.handleKind ? rect(x + 90, 20, 10, 10) : rect(x, 0, node ? 100 : 800, 50); });
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: ['a', 'b', 'c'].map((id, index) => ({ id, label: id, position: { x: index * 300, y: 0 }, width: 100, height: 50, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const }] })), edges: [{ id: 'e', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'out' }] }, { jumps: false, connection: { mode: 'loose', reconnectReplaceId: false } });
  const endpoint = host.querySelector<SVGElement>('[data-reconnect-edge="e"][data-reconnect-endpoint="source"]')!; expect(endpoint).not.toBeNull(); endpoint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); host.querySelector<HTMLElement>('[data-node-id="c"] [data-handle-kind="source"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(canvas.graphState.getEdge('e')).toMatchObject({ source: 'c', sourceHandle: 'out', target: 'b', targetHandle: 'out' }); canvas.destroy();
});
