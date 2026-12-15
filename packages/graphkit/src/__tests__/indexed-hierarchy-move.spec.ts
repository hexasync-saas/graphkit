import { describe, expect, it } from 'vitest';
import { applyWorkflowChildRect, resolveWorkflowHierarchy, type WorkflowHierarchyNode } from '../hierarchy.js';
import { createIndexedHierarchyMove } from '../indexed-hierarchy-move.js';

const graph: WorkflowHierarchyNode[] = [
  { id: 'outer', position: { x: 120.25, y: 80.5 }, width: 200, height: 170, group: { expanded: true } },
  { id: 'inner', parentId: 'outer', position: { x: 70, y: 70 }, width: 140, height: 120, origin: [0.5, 0.5], expandParent: true, group: { expanded: true } },
  { id: 'a', parentId: 'inner', position: { x: 15, y: 20 }, width: 20, height: 20, expandParent: true },
  { id: 'b', parentId: 'inner', position: { x: 0, y: 40 }, width: 20, height: 20, extent: 'parent' },
  { id: 'c', parentId: 'inner', position: { x: 80, y: 30 }, width: 15, height: 15, origin: [0.5, 0.5], expandParent: true },
  { id: 's', parentId: 'inner', position: { x: 100, y: 60 }, width: 20, height: 20, group: { expanded: true } },
  { id: 'descendant', parentId: 's', position: { x: 0.1, y: 1.4 }, width: 8, height: 8, origin: [0.25, 0.75] },
];

describe('indexed hierarchy candidate', () => {
  it.each([['a', 'b', 'c'], ['c', 'b', 'a'], ['b', 'a', 'c'], ['a', 'c', 'b']])('matches graph and absolute geometry after each ordered fractional move %s', (...ids) => {
    const original = resolveWorkflowHierarchy(graph).rects; const indexed = createIndexedHierarchyMove(graph); let expected = graph;
    for (const id of ids) {
      const rect = original.get(id)!; const target = { ...rect, x: rect.x - 30.25, y: rect.y - 12.5 };
      expected = applyWorkflowChildRect(expected, id, target); indexed.move(id, target);
      expect(indexed.snapshot()).toEqual(expected);
      const bounds = resolveWorkflowHierarchy(expected).rects;
      for (const node of graph) expect(indexed.bounds(node.id)).toEqual(bounds.get(node.id));
    }
  });
  it('updates descendants of a moved group without changing their relative positions', () => {
    const indexed = createIndexedHierarchyMove(graph); const rect = resolveWorkflowHierarchy(graph).rects.get('s')!;
    const target = { ...rect, x: rect.x + 31.3, y: rect.y + 9.1 }; const expected = applyWorkflowChildRect(graph, 's', target);
    indexed.move('s', target); expect(indexed.snapshot()).toEqual(expected);
    expect(indexed.bounds('descendant')).toEqual(resolveWorkflowHierarchy(expected).rects.get('descendant'));
  });
  it('leaves the index unchanged when an expanded parent cannot fit its ancestor extent', () => {
    const limited = graph.map(node => node.id === 'inner' ? { ...node, expandParent: false, extent: 'parent' as const } : node);
    const indexed = createIndexedHierarchyMove(limited); const rect = resolveWorkflowHierarchy(limited).rects.get('a')!;
    const target = { ...rect, x: rect.x - 100 };
    expect(() => applyWorkflowChildRect(limited, 'a', target)).toThrow('cannot fit');
    expect(() => indexed.move('a', target)).toThrow('cannot fit');
    expect(indexed.snapshot()).toEqual(limited);
    for (const node of limited) expect(indexed.bounds(node.id)).toEqual(resolveWorkflowHierarchy(limited).rects.get(node.id));
  });
});

it('rejects later moves when a valid move makes descendant geometry overflow', () => {
  const original: WorkflowHierarchyNode[] = [
    { id: 'p', position: { x: 0, y: 0 }, width: 10, height: 10, group: { expanded: true } },
    { id: 'c', parentId: 'p', position: { x: 1.7e308, y: 0 }, width: 1, height: 1 },
  ];
  const indexed = createIndexedHierarchyMove(original); const target = { x: 1e308, y: 0, width: 10, height: 10 };
  const expected = applyWorkflowChildRect(original, 'p', target); indexed.move('p', target); expect(indexed.snapshot()).toEqual(expected);
  expect(indexed.bounds('c')).toBeUndefined();
  expect(() => applyWorkflowChildRect(expected, 'p', target)).toThrow('invalid hierarchy');
  expect(() => indexed.move('p', target)).toThrow('invalid hierarchy');
  expect(indexed.snapshot()).toEqual(expected);
});

it('rejects nonfinite and unknown requests without mutating the index', () => {
  const indexed = createIndexedHierarchyMove(graph); const before = indexed.snapshot();
  expect(() => indexed.move('a', { x: Infinity, y: 0, width: 2, height: 2 })).toThrow('Invalid child rectangle');
  expect(() => indexed.move('missing', { x: 0, y: 0, width: 2, height: 2 })).toThrow('Unknown node');
  expect(indexed.snapshot()).toEqual(before);
});

it('keeps collapsed and hidden descendants in geometry and detached snapshots', () => {
  const original = graph.map(node => node.id === 'inner' ? { ...node, group: { expanded: false }, hidden: true } : node);
  const indexed = createIndexedHierarchyMove(original); const target = { ...resolveWorkflowHierarchy(original).rects.get('inner')!, x: 100, y: 90 };
  const expected = applyWorkflowChildRect(original, 'inner', target); indexed.move('inner', target);
  expect(indexed.snapshot()).toEqual(expected);
  for (const node of original) expect(indexed.bounds(node.id)).toEqual(resolveWorkflowHierarchy(expected).rects.get(node.id));
  const expectedDetached = structuredClone(expected);
  const returned = indexed.snapshot(); returned[0]!.position.x = -999; returned[0]!.group!.expanded = false;
  original[1]!.position.x = -999; original[1]!.group!.expanded = true;
  expect(indexed.snapshot()).toEqual(expectedDetached);
});

it('requires rebuilding the index for hierarchy changes and does not change the original index', () => {
  const original = createIndexedHierarchyMove(graph); const updated = graph.map(node => node.id === 's' ? { ...node, parentId: 'outer' } : node).filter(node => node.id !== 'b');
  updated.push({ id: 'new', parentId: 'outer', position: { x: 5, y: 5 }, width: 10, height: 10 });
  const rebuilt = createIndexedHierarchyMove(updated); const rect = resolveWorkflowHierarchy(updated).rects.get('s')!;
  const target = { ...rect, x: rect.x + 10 }; rebuilt.move('s', target);
  expect(rebuilt.snapshot()).toEqual(applyWorkflowChildRect(updated, 's', target));
  expect(original.snapshot()).toEqual(graph); expect(original.bounds('b')).toBeDefined(); expect(original.bounds('new')).toBeUndefined();
});

it.each(['w', 'e', 'nw', 'se'] as const)('uses the hierarchy solver for resize %s and remains exact for a following move', async handle => {
  const { createIndexedHierarchySession } = await import('../indexed-hierarchy-session.js');
  const initial = graph.map(node => node.id === 's' ? { ...node, expandParent: true } : node);
  const rect = resolveWorkflowHierarchy(initial).rects.get('s')!;
  const target = { ...rect, x: handle.includes('w') ? rect.x - 4.5 : rect.x, y: handle.includes('n') ? rect.y - 3.25 : rect.y, width: rect.width + 4.5, height: rect.height + 3.25 };
  let expected = applyWorkflowChildRect(initial, 's', target, { mode: 'resize', handle });
  const indexed = createIndexedHierarchySession(initial); indexed.resize('s', target, { handle }); expect(indexed.snapshot()).toEqual(expected);
  const next = { ...resolveWorkflowHierarchy(expected).rects.get('a')!, x: 105.3 };
  expected = applyWorkflowChildRect(expected, 'a', next); indexed.move('a', next); expect(indexed.snapshot()).toEqual(expected);
  for (const node of initial) expect(indexed.bounds(node.id)).toEqual(resolveWorkflowHierarchy(expected).rects.get(node.id));
});

it('retains prior state if a resize or host synchronization is rejected', async () => {
  const { createIndexedHierarchySession } = await import('../indexed-hierarchy-session.js');
  const indexed = createIndexedHierarchySession(graph); const before = indexed.snapshot();
  expect(() => indexed.resize('s', { x: Infinity, y: 0, width: 20, height: 20 }, { handle: 'e' })).toThrow();
  expect(() => indexed.sync([...graph, { id: 'bad', parentId: 'missing', position: { x: 0, y: 0 } }])).toThrow('invalid hierarchy');
  expect(indexed.snapshot()).toEqual(before);
});

it.each(['pending', 'accept', 'reject'] as const)('keeps speculative index separate from %s controlled graph publication', async mode => {
  const { createIndexedHierarchySession } = await import('../indexed-hierarchy-session.js');
  const { createGraphState } = await import('../graph-state.js');
  let state: ReturnType<typeof createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>>;
  state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: graph, edges: [] }, { controlled: { nodes: true }, onChange(next) { if (mode === 'reject') return false; if (mode === 'accept') state.sync(next); return undefined; } });
  const index = createIndexedHierarchySession(state.getSnapshot().nodes); const rect = index.bounds('a')!;
  index.move('a', { ...rect, x: rect.x - 30.25 }); const proposal = index.snapshot();
  state.proposeChanges({ nodes: proposal.map(item => ({ type: 'replace', id: item.id, item })) });
  expect(state.getSnapshot().nodes).toEqual(mode === 'accept' ? proposal : graph);
  index.sync(state.getSnapshot().nodes); expect(index.snapshot()).toEqual(state.getSnapshot().nodes);
});

it('does not mistake synchronous disposal during a controlled proposal for success', async () => {
  const { createIndexedHierarchySession } = await import('../indexed-hierarchy-session.js');
  const { createGraphState } = await import('../graph-state.js');
  let state: ReturnType<typeof createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>>;
  state = createGraphState<WorkflowHierarchyNode, { id: string; source: string; target: string }>({ nodes: graph, edges: [] }, { controlled: { nodes: true }, onChange() { state.destroy(); } });
  const index = createIndexedHierarchySession(graph); const rect = index.bounds('a')!;
  index.move('a', { ...rect, x: rect.x - 10 });
  expect(() => state.proposeChanges({ nodes: index.snapshot().map(item => ({ type: 'replace', id: item.id, item })) })).toThrow();
});

it('preserves parent-first geometry when expanded ancestors have many unchanged siblings and nested descendants', () => {
  const original: WorkflowHierarchyNode[] = [];
  for (let depth = 0; depth < 8; depth++) {
    original.push({ id: `g${depth}`, ...(depth ? { parentId: `g${depth - 1}`, expandParent: true } : {}), position: { x: 0.25, y: 0.5 }, width: 80, height: 80, group: { expanded: true } });
    for (let sibling = 0; sibling < 4; sibling++) original.push({ id: `s${depth}-${sibling}`, parentId: `g${depth}`, position: { x: sibling * 5 + 0.1, y: sibling * 3 + 0.2 }, width: 2, height: 2 });
  }
  original.push({ id: 'leaf', parentId: 'g7', position: { x: 0.1, y: 0.2 }, width: 5, height: 5, expandParent: true });
  const indexed = createIndexedHierarchyMove(original); let expected = original;
  for (const offset of [-8.25, -3.5, 15.75]) {
    const rect = resolveWorkflowHierarchy(expected).rects.get('leaf')!; const target = { ...rect, x: rect.x + offset, y: rect.y - 2.25 };
    expected = applyWorkflowChildRect(expected, 'leaf', target); indexed.move('leaf', target);
    expect(indexed.snapshot()).toEqual(expected);
    const rects = resolveWorkflowHierarchy(expected).rects;
    for (const node of original) expect(indexed.bounds(node.id)).toEqual(rects.get(node.id));
  }
});

it('keeps inherited parentId accessor behavior during an indexed move', () => {
  const indexed = createIndexedHierarchyMove(graph); const rect = resolveWorkflowHierarchy(graph).rects.get('a')!;
  const target = { ...rect, x: rect.x - 30.25, y: rect.y - 12.5 }; const expected = applyWorkflowChildRect(graph, 'a', target);
  const previous = Object.getOwnPropertyDescriptor(Object.prototype, 'parentId'); let reads = 0;
  Object.defineProperty(Object.prototype, 'parentId', { configurable: true, get() { reads++; return undefined; } });
  try { indexed.move('a', target); }
  finally { if (previous) Object.defineProperty(Object.prototype, 'parentId', previous); else delete (Object.prototype as { parentId?: unknown }).parentId; }
  expect(reads).toBeGreaterThan(0);
  expect(indexed.snapshot()).toEqual(expected);
});
