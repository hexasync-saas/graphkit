// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it.each([false, true])('uses current interaction policy to reset selection (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', selected: true }] };
  const canvas = createWorkflowCanvas(host, graph, { elementsSelectable: false, controlled: { nodes: controlled, edges: controlled } });
  const proposals: string[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event.collection));
  try {
    canvas.graphState.resetSelectedElements(); expect(proposals).toEqual([]);
    canvas.interaction.setInteractive(true); canvas.graphState.resetSelectedElements();
    expect(proposals).toEqual(['nodes', 'edges']);
    expect(canvas.getSelectedNodes().length).toBe(controlled ? 1 : 0);
    expect(canvas.getSelectedEdges().length).toBe(controlled ? 1 : 0);
    canvas.graphState.sync(graph); proposals.length = 0;
    canvas.interaction.setInteractive(false); canvas.graphState.resetSelectedElements();
    expect(proposals).toEqual([]); expect(canvas.getSelectedNodes()).toHaveLength(1); expect(canvas.getSelectedEdges()).toHaveLength(1);
    canvas.graphState.removeSelectedNodes(); expect(proposals).toContain('nodes');
  } finally { canvas.destroy(); host.remove(); }
});

it('finishes a reset already accepted when a proposal listener disables interaction', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', selected: true }] });
  canvas.graphState.subscribeProposals(event => { if (event.collection === 'nodes') canvas.interaction.setInteractive(false); });
  try { canvas.graphState.resetSelectedElements(); expect(canvas.getSelectedNodes()).toHaveLength(0); expect(canvas.getSelectedEdges()).toHaveLength(0); expect(canvas.interaction.get().elementsSelectable).toBe(false); }
  finally { canvas.destroy(); host.remove(); }
});

it('allows a controlled host to synchronously accept reset proposals', () => {
  const host = document.createElement('div'); document.body.append(host);
  let canvas: ReturnType<typeof createWorkflowCanvas>;
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', selected: true }] }, { controlled: { nodes: true, edges: true }, onChange: next => { canvas.graphState.sync(next); } });
  try { canvas.interaction.setInteractive(false); canvas.graphState.resetSelectedElements(); expect(canvas.getSelectedNodes()).toHaveLength(1); expect(canvas.getSelectedEdges()).toHaveLength(1); canvas.interaction.setInteractive(true); canvas.graphState.resetSelectedElements(); expect(canvas.getSelectedNodes()).toHaveLength(0); expect(canvas.getSelectedEdges()).toHaveLength(0); }
  finally { canvas.destroy(); host.remove(); }
});
