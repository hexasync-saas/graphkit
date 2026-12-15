import { describe, expect, it } from 'vitest';
import { createWorkflowHandleIndex, getWorkflowHandleCapacityAdvisory, measureWorkflowHandle, workflowHandleAnchor, type WorkflowHandleBounds } from '../handles.js';

const bounds = (id: string | null, type: 'source' | 'target', side: 'top' | 'right' | 'bottom' | 'left' = 'right'): WorkflowHandleBounds => ({ nodeId: 'node', id, type, side, x: 110, y: 230, width: 10, height: 20 });

describe('handle geometry and lookup', () => {
  it('reports source-style capacity informationally, including zero and default handles', () => {
    const edges = [
      { source: 'a', target: 'b', targetHandle: null },
      { source: 'c', target: 'b', targetHandle: 'in' },
      { source: 'd', target: 'b', targetHandle: 'other' },
      { source: 'b', target: 'a', sourceHandle: 'in' },
    ];
    expect(getWorkflowHandleCapacityAdvisory('b', 'target', 'in', 'single', edges)).toEqual({ nodeId: 'b', kind: 'target', handleId: 'in', limit: 1, used: 2 });
    expect(getWorkflowHandleCapacityAdvisory('b', 'target', 'in', 3, edges)).toBeUndefined();
    expect(getWorkflowHandleCapacityAdvisory('b', 'target', null, 1, edges)?.used).toBe(1);
    expect(getWorkflowHandleCapacityAdvisory('unused', 'source', null, 0, edges)?.used).toBe(0);
    expect(getWorkflowHandleCapacityAdvisory('b', 'target', 'in', NaN, edges)).toBeUndefined();
    expect(getWorkflowHandleCapacityAdvisory('b', 'target', 'in', -1, edges)).toBeUndefined();
  });
  it('measures screen bounds relative to a node at the current zoom and returns side anchors', () => {
    const measured = measureWorkflowHandle({ nodeId: 'node', id: 'out', type: 'source', side: 'right' }, { x: 100, y: 200 }, { left: 40, top: 80, width: 200, height: 100 }, { left: 60, top: 140, width: 20, height: 40 }, 2);
    expect(measured).toEqual(bounds('out', 'source'));
    expect(workflowHandleAnchor(measured)).toEqual({ x: 120, y: 240 });
    expect(workflowHandleAnchor({ ...measured, side: 'top' })).toEqual({ x: 115, y: 230 });
    expect(workflowHandleAnchor({ ...measured, side: 'bottom' })).toEqual({ x: 115, y: 250 });
    expect(workflowHandleAnchor({ ...measured, side: 'left' })).toEqual({ x: 110, y: 240 });
    expect(() => measureWorkflowHandle(measured, { x: 0, y: 0 }, { left: 0, top: 0, width: 1, height: 1 }, { left: 0, top: 0, width: 1, height: 1 }, 0)).toThrow(/measurement/);
  });
  it('replaces and removes handle measurements atomically without sharing references', () => {
    const index = createWorkflowHandleIndex();
    const first = bounds('a', 'source');
    index.updateNode('node', [first, bounds('b', 'target')]);
    expect(index.get('node', 'source')?.id).toBe('a');
    const result = index.get('node', 'source', 'a')!;
    (result as { x: number }).x = 999;
    expect(index.get('node', 'source', 'a')?.x).toBe(110);
    expect(() => index.updateNode('node', [first, first])).toThrow(/Duplicate/);
    expect(index.list('node')).toHaveLength(2);
    index.updateNode('node', [bounds('new', 'source')]);
    expect(index.get('node', 'source', 'a')).toBeUndefined();
    expect(index.get('node', 'source', 'new')).toBeDefined();
    index.removeNode('node');
    expect(index.list('node')).toEqual([]);
  });
  it('keeps source and target identity separate and implements strict and loose lookup', () => {
    const index = createWorkflowHandleIndex();
    index.updateNode('node', [bounds('same', 'source'), bounds('same', 'target'), bounds('extra', 'source')]);
    expect(index.get('node', 'target', 'same')?.type).toBe('target');
    expect(index.get('node', 'target', 'extra')).toBeUndefined();
    expect(index.get('node', 'target', 'extra', 'loose')?.type).toBe('source');
    expect(index.get('node', 'target', null, 'loose')?.type).toBe('target');
    index.updateNode('node', [bounds(null, 'source')]);
    expect(index.get('node', 'target', null, 'loose')?.id).toBeNull();
    expect(index.get('missing', 'source')).toBeUndefined();
  });
});
it('counts unqualified edges only against the supplied default handle', () => {
  const edges = [{ source: 'a', target: 'n' }, { source: 'b', target: 'n', targetHandle: 'second' }];
  expect(getWorkflowHandleCapacityAdvisory('n', 'target', 'first', 1, edges, { defaultHandleId: 'first' })?.used).toBe(1);
  expect(getWorkflowHandleCapacityAdvisory('n', 'target', 'second', 2, edges, { defaultHandleId: 'first' })).toBeUndefined();
  expect(getWorkflowHandleCapacityAdvisory('n', 'target', 'second', 2, edges, { defaultHandleId: 'second' })?.used).toBe(2);
  expect(getWorkflowHandleCapacityAdvisory('n', 'target', 'second', 2, edges)?.used).toBe(2);
});
it('counts loose connections on either endpoint once and exposes ambiguous physical handles', () => {
  const looseHandles = [{ kind: 'source' as const, id: 'out' }, { kind: 'target' as const, id: 'in' }];
  const edges = [{ source: 'n', target: 'other', sourceHandle: 'out' }, { source: 'other', target: 'n', targetHandle: 'out' }, { source: 'n', target: 'n', sourceHandle: 'out', targetHandle: 'out' }];
  expect(getWorkflowHandleCapacityAdvisory('n', 'source', 'out', 3, edges, { defaultHandleId: 'out', looseHandles })?.used).toBe(3);
  const ambiguous = [{ kind: 'source' as const, id: 'same' }, { kind: 'target' as const, id: 'same' }];
  expect(getWorkflowHandleCapacityAdvisory('n', 'source', 'same', 1, [{ source: 'other', target: 'n', targetHandle: 'same' }], { defaultHandleId: 'same', looseHandles: ambiguous })).toMatchObject({ used: 0, uncertain: 1 });
  expect(getWorkflowHandleCapacityAdvisory('n', 'source', 'same', 1, [{ source: 'other', target: 'n' }], { defaultHandleId: 'same', looseHandles: ambiguous })).toMatchObject({ used: 0, uncertain: 1 });
});
