import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';

it('imports without browser globals, hydrates graph state, and delegates server PNG output to the host', async () => {
  expect(typeof globalThis.document).toBe('undefined');
  expect(typeof globalThis.window).toBe('undefined');
  const { createGraphState, createWorkflowCanvas, exportWorkflowPng } = await import('../index.js');
  const state = createGraphState({ nodes: [{ id: 'a', label: 'Before', position: { x: 20, y: 30 }, data: { value: 7 } }, { id: 'b', label: 'End', position: { x: 220, y: 30 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  state.updateNode('a', { label: 'Hydrated' });
  const snapshot = state.getSnapshot();
  const graph = { nodes: snapshot.nodes.map(node => ({ ...node.position, id: node.id, label: node.label, width: 100, height: 50 })), edges: [{ id: 'ab', path: 'M120 55 L220 55', bounds: { x: 120, y: 55, width: 100, height: 0 } }], theme: { background: '#fff', nodeFill: '#fff', nodeBorder: '#000', nodeText: '#000', edge: '#000', font: '12px sans-serif' } };
  await expect(exportWorkflowPng(graph)).rejects.toThrow(/rasterizer unavailable/i);
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
  const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => png);
  expect(await exportWorkflowPng(graph, { rasterize })).toBe(png);
  expect(rasterize).toHaveBeenCalledOnce();
  const [svg, width, height] = rasterize.mock.calls[0]!;
  expect(svg).toContain('Hydrated'); expect(svg).toContain('M120 55 L220 55');
  expect(width).toBeGreaterThan(0); expect(height).toBeGreaterThan(0);
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true });
  const host = dom.window.document.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, snapshot);
  try {
    expect(canvas.getSnapshot()).toEqual(snapshot);
    expect(host.querySelector('[data-node-id="a"]')?.textContent).toContain('Hydrated');
    expect(host.querySelector('[data-edge-id="ab"]')).not.toBeNull();
  } finally { canvas.destroy(); state.destroy(); dom.window.close(); }
}, 20_000);
