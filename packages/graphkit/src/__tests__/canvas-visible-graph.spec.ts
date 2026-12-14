// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
it('queries hierarchy-visible committed nodes and edges without applying viewport culling', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'G', position: { x: 0, y: 0 }, group: { expanded: false } },
    { id: 'child', label: 'Child', position: { x: 20, y: 20 }, parentId: 'g' },
    { id: 'outside', label: 'Outside', position: { x: 100000, y: 0 } },
    { id: 'hidden', label: 'Hidden', position: { x: 0, y: 0 }, hidden: true },
  ], edges: [
    { id: 'visible', source: 'g', target: 'outside', hidden: false },
    { id: 'child-edge', source: 'child', target: 'outside', hidden: false },
    { id: 'hidden-edge', source: 'g', target: 'outside' },
  ] }, { jumps: false, defaultEdgeOptions: { hidden: true } });
  expect(canvas.getVisibleNodes().map(node => node.id)).toEqual(['g', 'outside']);
  expect(canvas.getVisibleEdges().map(edge => edge.id)).toEqual(['visible']);
  canvas.graphState.updateNode('g', { group: { expanded: true } });
  expect(canvas.getVisibleNodes().map(node => node.id)).toEqual(['g', 'outside', 'child']);
  expect(canvas.getVisibleEdges().map(edge => edge.id)).toEqual(['visible', 'child-edge']);
  canvas.setDefaultEdgeOptions({ hidden: false });
  const edges = canvas.getVisibleEdges(); expect(edges.map(edge => edge.id)).toEqual(['visible', 'child-edge', 'hidden-edge']);
  expect(edges[2]!.hidden).toBeUndefined(); edges[0]!.source = 'modified'; expect(canvas.graphState.getEdge('visible')!.source).toBe('g');
  canvas.graphState.updateNode('g', { hidden: true });
  expect(canvas.getVisibleNodes().map(node => node.id)).toEqual(['outside']); expect(canvas.getVisibleEdges()).toEqual([]);
  canvas.destroy();
});
it('reads committed state in a host subscriber while controlled proposals remain pending', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { jumps: false, controlled: { nodes: true } });
  const before = canvas.getSnapshot(); canvas.graphState.updateNode('a', { hidden: true });
  const visible = canvas.getVisibleNodes(); expect(visible.map(node => node.id)).toEqual(['a']);
  visible[0]!.position.x = 999; expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(0);
  let seen: string[] = []; const stop = canvas.graphState.subscribeChanges(() => { seen = canvas.getVisibleNodes().map(node => node.id); });
  canvas.graphState.sync({ edges: [...before.edges], nodes: [{ ...before.nodes[0]!, hidden: true }] });
  expect(seen).toEqual([]); expect(canvas.getVisibleNodes()).toEqual([]);
  stop(); canvas.destroy();
});

it('reports the committed revision if a selection listener requests a reentrant graph update', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', position: { x: 100, y: 0 } },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false });
  let during: string[] = [];
  canvas.on('selectionChangeEdges', edges => {
    if (!edges.length) return;
    const current = canvas.getSnapshot();
    canvas.setGraph({ ...current, nodes: current.nodes.map(node => node.id === 'b' ? { ...node, hidden: true } : node) });
    during = canvas.getVisibleNodes().map(node => node.id);
  });
  const before = canvas.getSnapshot();
  canvas.setGraph({ ...before, edges: before.edges.map(edge => ({ ...edge, selected: true })) });
  expect(during).toEqual(['a']);
  expect(canvas.getVisibleNodes().map(node => node.id)).toEqual(['a']);
  expect(canvas.getVisibleEdges()).toEqual([]);
  canvas.destroy();
});


it('reads the node collection without snapshotting edges for a visible-node query', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [{ id: 'loop', source: 'a', target: 'a' }] }, { jumps: false });
  const fullSnapshot = vi.spyOn(canvas.graphState, 'getSnapshot');
  expect(canvas.getVisibleNodes().map(node => node.id)).toEqual(['a']);
  expect(fullSnapshot).not.toHaveBeenCalled();
  fullSnapshot.mockRestore(); canvas.destroy();
});
