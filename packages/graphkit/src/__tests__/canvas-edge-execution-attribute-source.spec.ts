// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('exposes only valid current execution on the drawn path, including legacy data and updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', execution: 'failed' }] }, { jumps: false });
  try {
    const path = host.querySelector<SVGElement>('[data-edge-id="e"]')!;
    expect(path.getAttribute('data-execution')).toBe('failed');
    canvas.graphState.updateEdge('e', { execution: 'unfinished' }); expect(path.getAttribute('data-execution')).toBe('unfinished');
    canvas.graphState.updateEdge('e', { execution: undefined, data: { execution: 'notTaken' } }); expect(path.getAttribute('data-execution')).toBe('notTaken');
    canvas.graphState.updateEdge('e', { execution: 'unknown' as never }); expect(path.hasAttribute('data-execution')).toBe(false);
    canvas.graphState.updateEdge('e', { execution: undefined, data: {} }); expect(path.hasAttribute('data-execution')).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});
