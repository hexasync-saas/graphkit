import { expect, it } from 'vitest';
import { placeFlatColumnInExtents, placeFlatRowInExtents, translateFlatBoxes } from '../layout-flat-extent.js';
import { createGraphState } from '../graph-state.js';
import { guardedPropose } from '../layout-lease-internal.js';

it('translates decimal positions into extents without overlapping', () => {
  const extent = [[1000, 1000], [2000, 2000]] as const;
  expect(translateFlatBoxes([{ x: 0.1, y: 0, width: 40, height: 40, extent }, { x: 96.1, y: 0, width: 40, height: 40, extent }])).toEqual([{ x: 1000, y: 1000 }, { x: 1096, y: 1000 }]);
  expect(translateFlatBoxes([{ x: 0, y: 0, width: 40, height: 40, extent: [[0, 0], [50, 50]] }, { x: 96, y: 0, width: 40, height: 40, extent: [[0, 0], [50, 50]] }])).toBeUndefined();
});

it('does not publish an invalidated draft and keeps host sync after a stale proposal', () => {
  for (const controlled of [false, true]) {
    const state = createGraphState({ nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] }, { controlled: { nodes: controlled } });
    let version = 0; let measured = 0;
    state.subscribeProposals(() => { if (controlled) state.sync({ nodes: [{ id: 'a', position: { x: 1, y: 0 } }], edges: [] }); version++; });
    const guard = () => { if (version) throw new Error('stale'); };
    expect(() => guardedPropose(state, { nodes: [{ type: 'update', id: 'a', patch: { position: { x: 1, y: 0 } } }] }, guard, () => { measured++; })).toThrow('stale');
    expect(state.getSnapshot().nodes[0]!.position.x).toBe(controlled ? 1 : 0);
    expect(measured).toBe(0); state.destroy();
  }
});

it('places a row in individual extents, preserving gaps when feasible', () => {
  const a = { x: 0, y: 0, width: 40, height: 40, extent: [[1000, 1000], [1040, 2000]] as const };
  const b = { x: 96, y: 0, width: 40, height: 40, extent: [[1020, 1000], [1100, 2000]] as const };
  expect(translateFlatBoxes([a, b])).toBeUndefined();
  expect(placeFlatRowInExtents([a, b])).toEqual([{ x: 1000, y: 1000 }, { x: 1040, y: 1000 }]);
  expect(placeFlatRowInExtents([{ ...a, extent: [[1000, 1000], [1200, 2000]] }, { ...b, extent: [[1020, 1000], [1200, 2000]] }])).toEqual([{ x: 1000, y: 1000 }, { x: 1096, y: 1000 }]);
  expect(placeFlatRowInExtents([a, { ...b, y: 1 }])).toBeUndefined();
  expect(placeFlatRowInExtents([a, { ...b, extent: [[1020, 1000], [1060, 2000]] }])).toBeUndefined();
});

it('preserves original order for unsorted input and rejects unrepresentable geometry', () => {
  const a = { x: 0.1, y: 0, width: 40, height: 40, extent: [[1000, 1000], [1040, 2000]] as const };
  const b = { x: 96.1, y: 0, width: 40, height: 40, extent: [[1020, 1000], [1100, 2000]] as const };
  expect(placeFlatRowInExtents([b, a])).toEqual([{ x: 1040, y: 1000 }, { x: 1000, y: 1000 }]);
  expect(placeFlatRowInExtents([{ ...a, x: Number.MAX_VALUE / 2, width: 1 }])).toBeUndefined();
});

it('places independent rows in individual extents while retaining vertical separation', () => {
  const a = { x: 0, y: 0, width: 40, height: 40, extent: [[1000, 1000], [1040, 2000]] as const };
  const b = { x: 96, y: 0, width: 40, height: 40, extent: [[1020, 1000], [1100, 2000]] as const };
  expect(placeFlatRowInExtents([a, b, { ...a, y: 100 }, { ...b, y: 100 }])).toEqual([
    { x: 1000, y: 1000 }, { x: 1040, y: 1000 }, { x: 1000, y: 1100 }, { x: 1040, y: 1100 },
  ]);
  expect(placeFlatRowInExtents([a, { ...b, y: 10 }])).toBeUndefined();
});

it('places rows with incompatible vertical translations and retains gaps when possible', () => {
  const a = { x: 0, y: 0, width: 40, height: 40, extent: [[1000, 1000], [1040, 1040]] as const };
  const b = { x: 96, y: 0, width: 40, height: 40, extent: [[1020, 1000], [1100, 1040]] as const };
  const c = { ...a, y: 100, extent: [[1000, 1020], [1040, 1100]] as const };
  const d = { ...b, y: 100, extent: [[1020, 1020], [1100, 1100]] as const };
  expect(placeFlatRowInExtents([a, b, c, d])).toEqual([{ x: 1000, y: 1000 }, { x: 1040, y: 1000 }, { x: 1000, y: 1040 }, { x: 1040, y: 1040 }]);
  const spacedC = { ...c, extent: [[1000, 1080], [1040, 1200]] as const };
  const spacedD = { ...d, extent: [[1020, 1080], [1100, 1200]] as const };
  expect(placeFlatRowInExtents([a, b, spacedC, spacedD])?.map(point => point.y)).toEqual([1000, 1000, 1100, 1100]);
});

it('places mixed-height rows within each node extent without overlapping', () => {
  const boxes = [
    { x: 0, y: 0, width: 40, height: 70, extent: [[100, 100], [140, 170]] as const },
    { x: 96, y: 0, width: 40, height: 40, extent: [[120, 100], [200, 160]] as const },
    { x: 0, y: 100, width: 40, height: 30, extent: [[100, 150], [140, 230]] as const },
    { x: 96, y: 100, width: 40, height: 50, extent: [[120, 150], [200, 230]] as const },
  ];
  expect(translateFlatBoxes(boxes)).toBeUndefined();
  const placed = placeFlatRowInExtents(boxes)!;
  expect(placed).toEqual([{ x: 100, y: 100 }, { x: 140, y: 100 }, { x: 100, y: 170 }, { x: 140, y: 170 }]);
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]!; const p = placed[i]!;
    expect(p.x).toBeGreaterThanOrEqual(a.extent[0][0]); expect(p.y).toBeGreaterThanOrEqual(a.extent[0][1]);
    expect(p.x + a.width).toBeLessThanOrEqual(a.extent[1][0]); expect(p.y + a.height).toBeLessThanOrEqual(a.extent[1][1]);
    for (let j = 0; j < i; j++) { const b = boxes[j]!; const q = placed[j]!; expect(p.x >= q.x + b.width || q.x >= p.x + a.width || p.y >= q.y + b.height || q.y >= p.y + a.height).toBe(true); }
  }
  expect(placeFlatRowInExtents([boxes[0]!, { ...boxes[1]!, extent: [[120, 100], [200, 139]] }])).toBeUndefined();
});

it('stacks narrow-extent boxes without overlap while retaining their input order', () => {
  const extent = [[0, 50], [150, 200]] as const;
  const boxes = [
    { x: 20, y: 20, width: 100, height: 50, extent },
    { x: 140, y: 20, width: 100, height: 50, extent },
  ];
  const result = placeFlatColumnInExtents(boxes);
  expect(result).toBeDefined();
  expect(result![0]!.x).toBeGreaterThanOrEqual(0);
  expect(result![1]!.x + 100).toBeLessThanOrEqual(150);
  expect(result![0]!.y).toBeGreaterThanOrEqual(50);
  expect(result![1]!.y).toBeGreaterThanOrEqual(result![0]!.y + 50);
  expect(result![1]!.y + 50).toBeLessThanOrEqual(200);
});

it('does not return a column when the extents cannot contain the stacked boxes', () => {
  const extent = [[0, 50], [150, 120]] as const;
  const boxes = [
    { x: 20, y: 50, width: 100, height: 50, extent },
    { x: 20, y: 50, width: 100, height: 50, extent },
  ];
  expect(placeFlatColumnInExtents(boxes)).toBeUndefined();
});
