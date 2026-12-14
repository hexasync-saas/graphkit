import { expect, it } from 'vitest';
import { createGraphState, createWorkflowHistory, type WorkflowCanvasGraph } from '@beehexa/graphkit';
import { planDemoTeleport, setDemoEdgeVisibility } from '../../demo/teleport-plan.js';

it('keeps identities and payloads while hiding connected edges and restoring their previous visibility', () => {
  const graph: WorkflowCanvasGraph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data: { message: 'one' } }, { id: 'b', label: 'B', position: { x: 100, y: 0 } }], edges: [{ id: 'visible', source: 'a', target: 'b', data: { label: 'edge' } }, { id: 'hidden', source: 'b', target: 'a', hidden: true }] };
  const panel = planDemoTeleport(graph, 'a', 'panel');
  expect(panel.nodes[0]).toMatchObject({ id: 'a', data: { message: 'one', destination: 'panel' } });
  expect(panel.edges).toMatchObject([{ id: 'visible', hidden: true, data: { label: 'edge' } }, { id: 'hidden', hidden: true }]);
  expect(graph.edges[0]).not.toHaveProperty('hidden');
  const restored = planDemoTeleport(panel, 'a', null);
  expect(restored.edges[0]).not.toHaveProperty('hidden');
  expect(restored.edges[1]?.hidden).toBe(true);
});

it('keeps an edge masked until both endpoints return and honors host visibility changes', () => {
  const graph: WorkflowCanvasGraph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data: {} }, { id: 'b', label: 'B', position: { x: 1, y: 1 }, data: {} }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
  let next = planDemoTeleport(graph, 'a', 'panel');
  next = planDemoTeleport(next, 'b', 'panel');
  next = setDemoEdgeVisibility(next, 'ab', true);
  next = planDemoTeleport(next, 'a', null);
  expect(next.edges[0]?.hidden).toBe(true);
  next = planDemoTeleport(next, 'b', null);
  expect(next.edges[0]?.hidden).toBe(true);
  expect(next.edges[0]).not.toHaveProperty('demoTeleportMask');
});

it('retains an observable direct host edit away from the mask', () => {
  const graph: WorkflowCanvasGraph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data: {} }, { id: 'b', label: 'B', position: { x: 1, y: 1 }, data: {} }], edges: [{ id: 'ab', source: 'a', target: 'b', hidden: true }] };
  const panel = planDemoTeleport(graph, 'a', 'panel');
  const changed = { ...panel, edges: panel.edges.map(edge => ({ ...edge, hidden: false })) };
  const restored = planDemoTeleport(changed, 'a', null);
  expect(restored.edges[0]?.hidden).toBe(false);
});

it('can undo and redo a committed transfer without removing the node or its edges', () => {
  const graph: WorkflowCanvasGraph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data: {} }, { id: 'b', label: 'B', position: { x: 1, y: 1 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
  const state = createGraphState({ nodes: [...graph.nodes], edges: [...graph.edges] }); const history = createWorkflowHistory(state);
  history.begin(); state.sync(planDemoTeleport(state.getSnapshot(), 'a', 'panel')); history.commit();
  expect(history.undo(() => 'accept')).toBe('committed');
  expect(state.getSnapshot().edges[0]?.hidden).toBeUndefined();
  expect(history.redo(() => 'accept')).toBe('committed');
  expect(state.getSnapshot().edges[0]?.hidden).toBe(true);
  expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'b']);
  history.dispose(); state.destroy();
});
