import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { changeWorkflowParent } from '../graph-reparent.js';
import { resolveWorkflowHierarchy, type WorkflowHierarchyNode } from '../hierarchy.js';
import { createWorkflowHistory } from '../history.js';

const nodes: WorkflowHierarchyNode[] = [
  { id: 'outer', position: { x: 100, y: 40 }, width: 100, height: 80, origin: [0.5, 0.5], group: { expanded: true } },
  { id: 'inner', parentId: 'outer', position: { x: 20, y: 15 }, width: 30, height: 20, group: { expanded: true } },
  { id: 'leaf', position: { x: 300, y: 60 }, width: 40, height: 20, origin: [0.5, 0.5] },
];
const make = (controlled = false, onChange?: () => boolean) => createGraphState({ nodes, edges: [] }, { controlled: { nodes: controlled }, onChange });

describe('changeWorkflowParent', () => {
  it('moves a nested group subtree without visual jumps and restores it through undo and redo', () => {
    const state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: [
      ...nodes, { id: 'target', position: { x: 400, y: 90 }, width: 150, height: 100, group: { expanded: true } },
      { id: 'child', parentId: 'inner', position: { x: 8, y: 9 }, width: 15, height: 15, group: { expanded: true } },
      { id: 'grandchild', parentId: 'child', position: { x: 2, y: 3 }, width: 5, height: 5 },
    ], edges: [{ id: 'link', source: 'grandchild', target: 'leaf' }] });
    const history = createWorkflowHistory(state);
    try {
      const before = state.getSnapshot(); const rects = resolveWorkflowHierarchy(before.nodes).rects;
      history.begin(); expect(changeWorkflowParent(state, 'inner', 'target')).toBe('committed'); expect(history.commit()).toBe(true);
      const moved = state.getSnapshot(); const afterRects = resolveWorkflowHierarchy(moved.nodes).rects;
      for (const id of ['inner', 'child', 'grandchild']) expect(afterRects.get(id)).toEqual(rects.get(id));
      expect(moved.edges).toEqual(before.edges); expect(state.getNode('inner')?.parentId).toBe('target');
      expect(history.undo(() => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(before);
      expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(moved);
    } finally { history.dispose(); state.destroy(); }
  });
  it('supports ordinary parent nodes when explicitly requested and preserves absolute positions', () => {
    const state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: [
      { id: 'plain', position: { x: 100, y: 40 }, width: 50, height: 40 },
      { id: 'child', position: { x: 180, y: 70 }, width: 20, height: 10, origin: [0.5, 0.5] },
    ], edges: [] });
    const rect = resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('child');
    expect(() => changeWorkflowParent(state, 'child', 'plain')).toThrow(/group/);
    expect(changeWorkflowParent(state, 'child', 'plain', { parentPolicy: 'any-node' })).toBe('committed');
    expect(resolveWorkflowHierarchy(state.getSnapshot().nodes, [], { parentPolicy: 'any-node' }).rects.get('child')).toEqual(rect);
    expect(state.getNode('plain')).not.toHaveProperty('group');
    expect(() => changeWorkflowParent(state, 'plain', 'child', { parentPolicy: 'any-node' })).toThrow(/cycle/);
    expect(changeWorkflowParent(state, 'child', undefined, { parentPolicy: 'any-node' })).toBe('committed');
    expect(state.getNode('child')?.parentId).toBeUndefined(); state.destroy();
  });
  it('keeps plain-parent reparent controlled until the host accepts it', () => {
    const state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: [
      { id: 'plain', position: { x: 20, y: 10 } }, { id: 'child', position: { x: 40, y: 30 } },
    ], edges: [] }, { controlled: { nodes: true } });
    const proposals: unknown[] = []; state.subscribeProposals(event => proposals.push(event));
    expect(changeWorkflowParent(state, 'child', 'plain', { parentPolicy: 'any-node' })).toBe('proposed');
    expect(state.getNode('child')?.parentId).toBeUndefined(); expect(proposals).toHaveLength(1); state.destroy();
  });
  it('attaches and detaches while preserving absolute geometry and origin', () => {
    const state = make(); const rect = resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('leaf');
    expect(changeWorkflowParent(state, 'leaf', 'inner')).toBe('committed');
    expect(state.getNode('leaf')?.parentId).toBe('inner'); expect(resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('leaf')).toEqual(rect);
    expect(changeWorkflowParent(state, 'leaf', 'inner')).toBe('unchanged');
    expect(changeWorkflowParent(state, 'leaf')).toBe('committed'); expect(state.getNode('leaf')?.parentId).toBeUndefined();
    expect(resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('leaf')).toEqual(rect); state.destroy();
  });
  it('preserves parent extents atomically when reparenting a nested node', () => {
    const state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: [
      { id: 'outer', position: { x: 100, y: 100 }, width: 200, height: 200, group: { expanded: true } },
      { id: 'inner', parentId: 'outer', position: { x: 20, y: 20 }, width: 80, height: 80, group: { expanded: true } },
      { id: 'child', position: { x: 140, y: 140 }, width: 10, height: 10, extent: 'parent' },
      { id: 'outside', position: { x: 250, y: 250 }, width: 10, height: 10, extent: 'parent', expandParent: true },
    ], edges: [{ id: 'link', source: 'child', target: 'outside' }] });
    const initial = state.getSnapshot(); const beforeRect = resolveWorkflowHierarchy(initial.nodes).rects.get('child');
    expect(() => changeWorkflowParent(state, 'outside', 'inner')).toThrow(/parent.*extent/i);
    expect(state.getSnapshot()).toEqual(initial);
    expect(changeWorkflowParent(state, 'child', 'inner')).toBe('committed');
    expect(resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('child')).toEqual(beforeRect);
    expect(changeWorkflowParent(state, 'child')).toBe('committed');
    expect(resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('child')).toEqual(beforeRect);
    expect(state.getSnapshot().edges).toEqual(initial.edges); state.destroy();
  });
  it('distinguishes controlled proposal, synchronous acceptance and cancellation', () => {
    const pending = make(true); let proposal: unknown; pending.subscribeProposals(event => { proposal = event; });
    expect(changeWorkflowParent(pending, 'leaf', 'inner')).toBe('proposed'); expect(pending.getNode('leaf')?.parentId).toBeUndefined(); expect(proposal).toBeDefined(); pending.destroy();
    const cancelled = make(false, () => false); expect(changeWorkflowParent(cancelled, 'leaf', 'inner')).toBe('cancelled'); cancelled.destroy();
    let state: ReturnType<typeof make>; state = createGraphState({ nodes, edges: [] }, { controlled: { nodes: true }, onChange: snapshot => { state.sync(snapshot); } });
    expect(changeWorkflowParent(state, 'leaf', 'inner')).toBe('committed'); expect(state.getNode('leaf')?.parentId).toBe('inner'); state.destroy();
  });
  it('uses measured nested geometry and default origin without writing them into host data', () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 100, y: 100 }, group: { expanded: true } },
      { id: 'nested', position: { x: 40, y: 20 }, parentId: 'parent', group: { expanded: true } },
      { id: 'child', position: { x: 200, y: 120 }, origin: [1, 1] as const },
    ], edges: [] }, { controlled: { nodes: true } });
    const measured = new Map([['parent', { width: 100, height: 80 }], ['nested', { width: 40, height: 20 }], ['child', { width: 20, height: 10 }]]);
    let proposed: unknown;
    state.subscribeProposals(event => { proposed = event; });
    expect(changeWorkflowParent(state, 'child', 'nested', { measured, defaultOrigin: [0.5, 0.5] })).toBe('proposed');
    expect(state.getNode('child')).toEqual({ id: 'child', position: { x: 200, y: 120 }, origin: [1, 1] });
    expect(proposed).toMatchObject({ collection: 'nodes', changes: [{ patch: { parentId: 'nested', position: { x: 130, y: 50 } } }] });
    state.destroy();
  });
  it('uses default sizes when unmeasured and rejects invalid supplied geometry', () => {
    const state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: [{ id: 'p', position: { x: 50, y: 40 }, group: { expanded: true } }, { id: 'n', position: { x: 90, y: 80 } }], edges: [] });
    expect(changeWorkflowParent(state, 'n', 'p', { defaultSize: { width: 20, height: 10 }, defaultOrigin: [0.5, 0.5] })).toBe('committed');
    expect(state.getNode('n')?.position).toEqual({ x: 50, y: 45 });
    expect(state.getNode('n')).not.toHaveProperty('width'); expect(state.getNode('n')).not.toHaveProperty('origin');
    expect(() => changeWorkflowParent(state, 'n', undefined, { measured: new Map([['n', { width: -1, height: 1 }]]) })).toThrow(/measured/i);
    expect(() => changeWorkflowParent(state, 'n', undefined, { defaultOrigin: [NaN, 0] })).toThrow(/origin/i);
    expect(state.getNode('n')?.parentId).toBe('p'); state.destroy();
  });
  it('rejects missing targets, non-group parents, cycles and invalid geometry without proposals', () => {
    const state = make(); let count = 0; state.subscribeProposals(() => count++);
    expect(() => changeWorkflowParent(state, 'unknown', 'inner')).toThrow(/unknown/i);
    expect(() => changeWorkflowParent(state, 'leaf', 'missing')).toThrow(/group/i);
    expect(() => changeWorkflowParent(state, 'inner', 'leaf')).toThrow(/group/i);
    expect(() => changeWorkflowParent(state, 'outer', 'inner')).toThrow(/cycle/i);
    expect(count).toBe(0); state.destroy();
    const invalid = createGraphState({ nodes: [{ id: 'bad', position: { x: NaN, y: 0 } }], edges: [] });
    expect(() => changeWorkflowParent(invalid, 'bad')).toThrow(/invalid hierarchy/i); invalid.destroy();
  });
});
