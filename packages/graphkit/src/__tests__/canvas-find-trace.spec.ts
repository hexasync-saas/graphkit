import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

// Decision 7: traceOnSelect defaults to true and a find selection focuses the node, so the unconfigured case opts out of
// select tracing to isolate findTrace.
it.each([false, true])('find selection traces only when configured: %s', enabled => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Alpha', position: { x: 0, y: 0 } }, { id: 'b', label: 'Beta', position: { x: 400, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, enabled ? { findTrace: { direction: 'out', depth: 1 } } : { traceOnSelect: false });
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'Alpha'; input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']);
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('data-traced')).toBe(enabled ? 'true' : null);
  } finally { canvas.destroy(); dom.window.close(); }
});
