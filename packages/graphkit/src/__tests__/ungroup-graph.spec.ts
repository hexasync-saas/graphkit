import { expect, it } from 'vitest';
import { planWorkflowUngroup } from '../graph-reparent.js';

const graph = { nodes: [
  { id: 'g', position: { x: 100, y: 20 }, width: 200, height: 100, group: { expanded: true } },
  { id: 'c', parentId: 'g', position: { x: 20, y: 30 }, width: 20, height: 20, handles: [{ id: 'in', kind: 'target' as const }, { id: 'out', kind: 'source' as const }] },
  { id: 't', position: { x: 400, y: 40 }, width: 40, height: 20, handles: [{ id: 'in', kind: 'target' as const }] },
], edges: [{ id: 'e', source: 'g', target: 't', sourceHandle: 'old', sourcePort: 'right', data: { label: 'edge' }, controlPoints: [{ x: 200, y: 50 }] }, { id: 'self', source: 'g', target: 'g' }] };

it('requires an explicit mapping for every changed endpoint', () => {
  expect(() => planWorkflowUngroup(graph, 'g', [])).toThrow(/mapping/i);
});
it('preserves position, edge order and data with independent self-loop endpoints', () => {
  const result = planWorkflowUngroup(graph, 'g', [
    { edgeId: 'e', end: 'source', nodeId: 'c', handleId: 'out' },
    { edgeId: 'self', end: 'source', nodeId: 'c', handleId: 'out' },
    { edgeId: 'self', end: 'target', nodeId: 'c', handleId: 'in' },
  ]);
  expect(result.after.nodes.find(node => node.id === 'c')).toMatchObject({ position: { x: 120, y: 50 } });
  expect(result.after.edges).toMatchObject([{ id: 'e', source: 'c', target: 't', sourceHandle: 'out', data: { label: 'edge' }, controlPoints: [{ x: 200, y: 50 }] }, { id: 'self', source: 'c', target: 'c', sourceHandle: 'out', targetHandle: 'in' }]);
  expect(result.after.edges[0]).not.toHaveProperty('sourcePort');
  expect(graph.edges[0].source).toBe('g');
});
it('rejects invalid targets and handles', () => {
  expect(() => planWorkflowUngroup(graph, 'g', [{ edgeId: 'e', end: 'source', nodeId: 'c', handleId: 'in' }])).toThrow(/handle/i);
});
it('ungroups without mappings when there are no incident edges', () => {
  const result = planWorkflowUngroup({ ...graph, edges: [] }, 'g', []);
  expect(result.after.nodes.map(node => node.id)).toEqual(['c', 't']);
  expect(result.after.nodes[0]!.position).toEqual({ x: 120, y: 50 });
});
it('rejects duplicate, unknown and nonincident endpoint mappings', () => {
  const mapping = { edgeId: 'e', end: 'source' as const, nodeId: 'c', handleId: 'out' };
  expect(() => planWorkflowUngroup(graph, 'g', [mapping, mapping])).toThrow(/duplicate/i);
  expect(() => planWorkflowUngroup(graph, 'g', [{ ...mapping, edgeId: 'missing' }])).toThrow(/mapping/i);
  expect(() => planWorkflowUngroup(graph, 'g', [{ ...mapping, end: 'target' }])).toThrow(/mapping/i);
  expect(() => planWorkflowUngroup(graph, 'g', [{ ...mapping, nodeId: 'g' }])).toThrow(/mapping/i);
});
it('does not silently select the first named handle for a null mapping', () => {
  expect(() => planWorkflowUngroup(graph, 'g', [{ edgeId: 'e', end: 'source', nodeId: 'c', handleId: null }])).toThrow(/handle/i);
});
it('uses measured dimensions for origin without writing them to the graph', () => {
  const input = { nodes: [{ id: 'g', position: { x: 100, y: 50 }, group: { expanded: true } }, { id: 'c', parentId: 'g', position: { x: 20, y: 30 }, origin: [0.5, 0.5] as const }], edges: [] };
  const result = planWorkflowUngroup(input, 'g', [], { measured: new Map([['g', { width: 100, height: 100 }], ['c', { width: 40, height: 20 }]]) });
  expect(result.after.nodes[0]).toMatchObject({ position: { x: 120, y: 80 } });
  expect(result.after.nodes[0]).not.toHaveProperty('width');
  expect(result.after.nodes[0]).not.toHaveProperty('height');
});
