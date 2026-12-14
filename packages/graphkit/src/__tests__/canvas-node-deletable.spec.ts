// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../canvas.js';
import { deserializeWorkflowGraph, serializeWorkflowGraph } from '../graph-serialization.js';

it('preserves the typed node deletion policy through serialization and canvas deletion', async () => {
  const nodes: WorkflowCanvasNode[] = [
    { id: 'protected', label: 'Protected', position: { x: 0, y: 0 }, deletable: false },
    { id: 'allowed', label: 'Allowed', position: { x: 100, y: 0 }, deletable: true },
  ];
  const json = serializeWorkflowGraph({ nodes, edges: [] as WorkflowCanvasEdge[] }, { x: 0, y: 0, zoom: 1 });
  const restored = deserializeWorkflowGraph<WorkflowCanvasNode, WorkflowCanvasEdge>(json);
  expect(restored.graph.nodes.map(node => node.deletable)).toEqual([false, true]);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, restored.graph);
  try {
    const result = await canvas.graphState.deleteElements({ nodes: ['protected', 'allowed'] });
    expect(result.nodes.map(node => node.id)).toEqual(['allowed']);
    expect(canvas.getSnapshot().nodes.map(node => node.id)).toEqual(['protected']);
  } finally { canvas.destroy(); host.remove(); }
});
