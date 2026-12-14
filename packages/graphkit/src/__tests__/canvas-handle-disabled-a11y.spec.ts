// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('reports handles disabled only when no connection role is available', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'disabled', kind: 'source', side: 'right', canStart: false, canEnd: false }] },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, handles: [{ id: 'start', kind: 'source', side: 'right', canStart: true, canEnd: false }] },
    { id: 'c', label: 'C', position: { x: 600, y: 0 }, connectable: true, handles: [{ id: 'end', kind: 'target', side: 'left', canStart: false, canEnd: true }] },
  ], edges: [] }, { jumps: false });
  const handle = (id: string) => host.querySelector<HTMLElement>(`[data-handle-id="${id}"]`)!;
  const events: string[] = []; canvas.on('connection', event => events.push(event.type));
  try {
    expect(handle('disabled').getAttribute('aria-disabled')).toBe('true');
    expect(handle('start').getAttribute('aria-disabled')).toBe('false');
    expect(handle('end').getAttribute('aria-disabled')).toBe('false');
    handle('disabled').click(); expect(events).toEqual([]);
    handle('start').click(); expect(events).toEqual(['clickConnectStart']);
    expect(handle('disabled').getAttribute('aria-disabled')).toBe('true');
    expect(handle('end').getAttribute('aria-disabled')).toBe('false');
    handle('disabled').click(); expect(events).toEqual(['clickConnectStart']);
    handle('end').click(); expect(events).toEqual(['clickConnectStart', 'connect', 'clickConnectEnd']);
    canvas.graphState.updateNode('a', { handles: [{ id: 'disabled', kind: 'source', side: 'right', canStart: true, canEnd: false }] });
    expect(handle('disabled').getAttribute('aria-disabled')).toBe('false');
    canvas.interaction.setFlags({ nodesConnectable: false });
    expect(handle('disabled').getAttribute('aria-disabled')).toBe('true');
    expect(handle('start').getAttribute('aria-disabled')).toBe('true');
    expect(handle('end').getAttribute('aria-disabled')).toBe('false');
    canvas.graphState.updateNode('c', { handles: [{ id: 'end', kind: 'target', side: 'left', connectable: false }] });
    expect(handle('end').getAttribute('aria-disabled')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('updates disabled state only after a controlled node change is committed', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'h', kind: 'source', side: 'right' }] }], edges: [] }, { controlled: { nodes: true } });
  try {
    const handle = host.querySelector('[data-handle-id=h]')!;
    canvas.graphState.updateNode('a', { handles: [{ id: 'h', kind: 'source', side: 'right', canStart: false, canEnd: false }] });
    expect(handle.getAttribute('aria-disabled')).toBe('false');
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: [{ ...graph.nodes[0]!, handles: [{ id: 'h', kind: 'source', side: 'right', canStart: false, canEnd: false }] }] });
    expect(handle.getAttribute('aria-disabled')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});
