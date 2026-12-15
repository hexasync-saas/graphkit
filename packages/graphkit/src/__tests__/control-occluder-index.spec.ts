import { expect, it } from 'vitest';
import { createWorkflowControlOccluderIndex } from '../control-occluder-index.js';
import type { WorkflowOccluderRect } from '../control-occluder-index.js';

// The prior stable median partition is the ordering contract, not only a set of matches.
function previousQuery(input: readonly WorkflowOccluderRect[], query: Omit<WorkflowOccluderRect, 'id'>): string[] {
  type Box = { left: number; top: number; right: number; bottom: number };
  type Branch = { bounds: Box; item?: WorkflowOccluderRect; left?: Branch; right?: Branch };
  const box = (item: Omit<WorkflowOccluderRect, 'id'>): Box => ({ left: item.x, top: item.y, right: item.x + item.width, bottom: item.y + item.height });
  const combine = (a: Box, b: Box): Box => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
  const build = (entries: WorkflowOccluderRect[]): Branch | undefined => {
    if (!entries.length) return undefined;
    if (entries.length === 1) return { bounds: box(entries[0]!), item: entries[0]! };
    const bounds = entries.map(box).reduce(combine); const horizontal = bounds.right - bounds.left >= bounds.bottom - bounds.top;
    entries.sort((a, b) => horizontal ? (a.x + a.width / 2) - (b.x + b.width / 2) : (a.y + a.height / 2) - (b.y + b.height / 2));
    const mid = Math.floor(entries.length / 2);
    return { bounds, left: build(entries.slice(0, mid)), right: build(entries.slice(mid)) };
  };
  if (!query.width || !query.height) return [];
  const root = build(input.map(item => ({ ...item }))); const pending = root ? [root] : []; const result: string[] = []; const target = box(query);
  while (pending.length) {
    const branch = pending.pop()!, bounds = branch.bounds;
    if (!(bounds.left < target.right && target.left < bounds.right && bounds.top < target.bottom && target.top < bounds.bottom)) continue;
    if (branch.item) { if (branch.item.width && branch.item.height) result.push(branch.item.id); }
    else { if (branch.left) pending.push(branch.left); if (branch.right) pending.push(branch.right); }
  }
  return result;
}

it('finds overlapping boxes, including a large node, without treating edge contact as overlap', () => {
  const index = createWorkflowControlOccluderIndex([{ id:'a', x:0,y:0,width:10,height:10 }, { id:'b',x:10,y:0,width:10,height:10 }, { id:'giant',x:-1000,y:-1000,width:2000,height:2000 }, { id:'empty',x:5,y:5,width:0,height:20 }]);
  expect(index.query({x:0,y:0,width:10,height:10}).sort()).toEqual(['a','giant']);
  expect(index.query({x:9,y:2,width:3,height:2}).sort()).toEqual(['a','b','giant']);
  expect(index.query({x:9,y:2,width:0,height:2})).toEqual([]);
});

it('matches rectangle intersections on an irregular snapshot and snapshots inputs', () => {
  const nodes = Array.from({length:100}, (_, i) => ({id:String(i),x:(i*37)%181,y:(i*71)%167,width:8+i%7,height:6+i%9}));
  const before = nodes.map(node => ({...node})); const index = createWorkflowControlOccluderIndex(nodes); nodes[0]!.x = 10000;
  for (const query of [{x:0,y:0,width:25,height:40},{x:70,y:50,width:50,height:60},{x:160,y:140,width:40,height:40}]) {
    const expected = before.filter(n => n.x < query.x+query.width && n.x+n.width > query.x && n.y < query.y+query.height && n.y+n.height > query.y).map(n=>n.id).sort();
    expect(index.query(query).sort()).toEqual(expected);
  }
  expect(() => createWorkflowControlOccluderIndex([{id:'x',x:0,y:0,width:-1,height:1}])).toThrow();
});

it('preserves the previous ordered results for ties, nested boxes, degenerate boxes and extreme coordinates', () => {
  const input: WorkflowOccluderRect[] = [
    ...Array.from({ length: 36 }, (_, i) => ({ id: `tie-${i}`, x: (i % 4) * 2 - 6, y: (i % 3) * 2 - 4, width: 12 - (i % 4) * 4, height: 8 - (i % 3) * 4 })),
    ...Array.from({ length: 16 }, (_, i) => ({ id: `x-tie-${i}`, x: -(i % 3), y: (i * 7) % 11 - 5, width: 2 * (i % 3), height: 2 })),
    ...Array.from({ length: 16 }, (_, i) => ({ id: `y-tie-${i}`, x: (i * 5) % 9 - 4, y: -(i % 3), width: 2, height: 2 * (i % 3) })),
    { id: 'nested', x: -10, y: -10, width: 20, height: 20 },
    { id: 'inside', x: -1, y: -1, width: 2, height: 2 },
    { id: 'far-negative', x: -1e307, y: -1e307, width: 1e306, height: 1e306 },
    { id: 'far-positive', x: 1e307, y: 1e307, width: 1e306, height: 1e306 },
  ];
  const index = createWorkflowControlOccluderIndex(input);
  for (const query of [
    { x: -20, y: -20, width: 40, height: 40 },
    { x: -6, y: -4, width: 3, height: 4 },
    { x: 6, y: 4, width: 5, height: 5 },
    { x: 0, y: 0, width: 0, height: 1 },
    { x: -1e307, y: -1e307, width: 2e307, height: 2e307 },
  ]) expect(index.query(query)).toEqual(previousQuery(input, query));
});
