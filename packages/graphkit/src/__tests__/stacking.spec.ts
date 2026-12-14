import { describe, expect, it } from 'vitest';
import { resolveWorkflowStacking } from '../stacking.js';

describe('workflow stacking', () => {
  const nodes = [{ id: 'root', zIndex: 2 }, { id: 'child', parentId: 'root' }, { id: 'grandchild', parentId: 'child', zIndex: 1 }, { id: 'other', selected: true }];
  const edges = [{ id: 'child-edge', source: 'child', target: 'other' }, { id: 'selected-edge', source: 'root', target: 'other', selected: true }, { id: 'missing', source: 'root', target: 'absent', zIndex: 50 }];
  it('elevates selected nodes and edges and places child edges above their parent', () => {
    const result = resolveWorkflowStacking(nodes, edges);
    expect([...result.nodes]).toEqual([['root', 2], ['child', 3], ['grandchild', 4], ['other', 1000]]);
    expect(result.edges.get('child-edge')).toBe(1000); expect(result.edges.get('selected-edge')).toBe(2000); expect(result.edges.get('missing')).toBe(0);
    const noElevation = resolveWorkflowStacking(nodes, edges, { elevateNodesOnSelect: false, elevateEdgesOnSelect: false });
    expect(noElevation.nodes.get('other')).toBe(0); expect(noElevation.edges.get('child-edge')).toBe(3); expect(noElevation.edges.get('selected-edge')).toBe(0);
  });
  it('defaults elevateEdgesOnSelect off for a flat graph, as the source does (Vue Flow 1.48.2 getEdgeZIndex default false; workflow-canvas src/vue/lifecycle.ts:440-447 turns it on only for a grouped graph)', () => {
    const flat = [{ id: 'a', selected: true }, { id: 'b' }]; const flatEdges = [{ id: 'ab', source: 'a', target: 'b' }];
    expect(resolveWorkflowStacking(flat, flatEdges).edges.get('ab')).toBe(0);
    expect(resolveWorkflowStacking(flat, flatEdges, { elevateEdgesOnSelect: true }).edges.get('ab')).toBe(1000);
  });
  it('keeps manual own z values without selection elevation while maintaining child-above-parent', () => {
    const result = resolveWorkflowStacking(nodes, edges, { mode: 'manual' });
    expect(result.nodes.get('root')).toBe(2); expect(result.nodes.get('child')).toBe(3); expect(result.nodes.get('grandchild')).toBe(4); expect(result.nodes.get('other')).toBe(0);
    expect(result.edges.get('selected-edge')).toBe(0);
  });
  it('assigns auto root-group lanes in first-resolved-child order even when a child appears first', () => {
    const result = resolveWorkflowStacking([{ id: 'b-child', parentId: 'b' }, { id: 'a', zIndex: 1 }, { id: 'a-child', parentId: 'a' }, { id: 'b', zIndex: 2 }], [], { mode: 'auto' });
    expect(result.nodes.get('a')).toBe(11); expect(result.nodes.get('a-child')).toBe(12);
    expect(result.nodes.get('b')).toBe(22); expect(result.nodes.get('b-child')).toBe(23);
  });
  it('rejects invalid hierarchy and nonfinite indexes without mutating inputs', () => {
    expect(() => resolveWorkflowStacking([{ id: 'a', parentId: 'missing' }], [])).toThrow(/hierarchy/i);
    expect(() => resolveWorkflowStacking([{ id: 'a', parentId: 'b' }, { id: 'b', parentId: 'a' }], [])).toThrow(/hierarchy/i);
    expect(() => resolveWorkflowStacking([{ id: 'a', zIndex: NaN }], [])).toThrow(/invalid/i);
    expect(nodes[0]).toEqual({ id: 'root', zIndex: 2 });
  });
});
