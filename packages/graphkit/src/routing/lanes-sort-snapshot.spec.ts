import { expect, it } from 'vitest';
import { placeLanes, placeLanesFromSnapshot, type LaneSide } from './lanes.js';
import type { Rect } from './types.js';

it('preserves tied lane order, full placements and query order for immutable snapshots', () => {
  const labels = ['a', 'b', 'c', 'd', 'e', 'f'];
  const lanes = labels.map((id, index) => ({
    a: { id: `${id}1`, x: index * 75, y: index < 4 ? 0 : 10, w: 20, h: 10 },
    b: { id: `${id}2`, x: index * 75, y: index < 4 ? 100 : 140, w: 20, h: 10 },
    ...(index % 2 ? { laneSide: (index % 4 === 1 ? 'left' : 'right') as LaneSide } : {}),
    boxes: [] as Rect[],
  }));
  for (const input of [lanes, [...lanes].reverse()]) {
    const visited: number[] = [];
    const actual = placeLanesFromSnapshot(input, [], boxes => { visited.push(lanes.findIndex(lane => lane.boxes === boxes)); return undefined; });
    expect(actual).toEqual(placeLanes(input, []));
    const expected = input.map((lane, index) => ({ index, original: lanes.indexOf(lane), span: Math.max(lane.a.y + lane.a.h, lane.b.y + lane.b.h) - Math.min(lane.a.y, lane.b.y) }))
      .sort((a, b) => a.span - b.span || a.index - b.index).map(item => item.original);
    expect(visited).toEqual(expected);
  }
});

it('retains public comparator getter order for mutable host geometry', () => {
  const reads: string[] = [];
  const lanes = [100, 10, 60, 30].map((height, index) => {
    const make = (end: string, y: number): Rect => ({ id: `${index}-${end}`, x: index * 80, get y() { reads.push(`${index}-${end}-y`); return y; }, w: 20, get h() { reads.push(`${index}-${end}-h`); return 10; } });
    return { a: make('a', 0), b: make('b', height), laneSide: 'right' as const };
  });
  const expected = lanes.map((_, i) => i).sort((i, j) => {
    const length = (n: number) => { const { a, b } = lanes[n]!; const y0 = Math.min(a.y, b.y); const y1 = Math.max(a.y + a.h, b.y + b.h); return y1 - y0; };
    return length(i) - length(j) || i - j;
  });
  expect(expected).toEqual([1, 3, 2, 0]);
  const comparatorReads = [...reads]; reads.length = 0;
  expect(placeLanes(lanes, []).length).toBe(4);
  expect(reads.slice(0, comparatorReads.length)).toEqual(comparatorReads);
});
