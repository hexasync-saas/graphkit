import { describe, expect, it } from 'vitest';
import { createWorkflowChangeset } from '../changeset.js';
import type { GraphChange } from '../graph-state.js';

type Node = { id: string; position: { x: number; y: number }; selected?: boolean; data: { value: number } };
const nodes = (): Node[] => [{ id: 'a', position: { x: 0, y: 0 }, data: { value: 1 } }, { id: 'b', position: { x: 1, y: 1 }, data: { value: 2 } }];

describe('ordered workflow changesets', () => {
  it('composes, inspects, iterates and removes specific queued changes', () => {
    const set = createWorkflowChangeset<Node>();
    const select: GraphChange<Node> = { type: 'select', id: 'a', selected: true };
    const add: GraphChange<Node> = { type: 'add', item: { id: 'c', position: { x: 5, y: 6 }, data: { value: 3 } } };
    const move: GraphChange<Node> = { type: 'position', id: 'a', position: { x: 9, y: 10 } };
    set.add([select, add]); set.add(move);
    expect(set.toArray()).toEqual([select, add, move]); expect([...set]).toEqual([select, add, move]);
    expect(set.getForElement('a')).toEqual([select, move]); expect(set.getForElement('c')).toEqual([add]);
    expect(set.getByType('position')).toEqual([move]); expect(set.getNewElements()).toEqual([add.item]);
    expect(set.remove({ ...select })).toBe(false); expect(set.remove(select)).toBe(true);
    set.removeForElement('c'); expect(set.toArray()).toEqual([move]); set.clear(); expect(set.isEmpty()).toBe(true);
  });
  it('applies changes in order without mutating elements or changes', () => {
    const original = nodes(); const set = createWorkflowChangeset<Node>();
    const item = { id: 'c', position: { x: 2, y: 3 }, data: { value: 3 } };
    set.add([{ type: 'add', item }, { type: 'update', id: 'c', patch: { data: { value: 8 } } }, { type: 'select', id: 'a', selected: true }, { type: 'remove', id: 'b' }]);
    const result = set.applyTo(original);
    expect(result.map(node => node.id)).toEqual(['a', 'c']); expect(result[0]!.selected).toBe(true); expect(result[1]!.data.value).toBe(8);
    expect(original).toEqual(nodes()); expect(item.data.value).toBe(3);
    result[1]!.data.value = 99; expect(set.applyTo(original)[1]!.data.value).toBe(8);
  });
  it('rejects invalid changes atomically and can be corrected and reused', () => {
    const original = nodes(); const set = createWorkflowChangeset<Node>();
    const bad: GraphChange<Node> = { type: 'remove', id: 'missing' };
    set.add([{ type: 'select', id: 'a', selected: true }, bad]);
    expect(() => set.applyTo(original)).toThrow(/unknown/i); expect(original).toEqual(nodes());
    set.remove(bad); expect(set.applyTo(original)[0]!.selected).toBe(true);
  });
});

it('keeps existing changes intact if a batch iterator fails before append', () => {
  const set = createWorkflowChangeset<{ id: string }>();
  const original = { type: 'remove' as const, id: 'old' }; set.add(original);
  const batch = [{ type: 'remove' as const, id: 'first' }, { type: 'remove' as const, id: 'second' }];
  const failure = new Error('iterator failed');
  Object.defineProperty(batch, Symbol.iterator, { value: function* () { yield batch[0]!; throw failure; } });
  expect(() => set.add(batch)).toThrow(failure);
  expect(set.toArray()).toEqual([original]);
});
