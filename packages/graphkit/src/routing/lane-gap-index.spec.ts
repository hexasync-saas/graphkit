import { expect, it } from 'vitest';
import { seeded } from '../__tests__/routing-graphs.js';
import { createLaneGapIndex } from './lane-gap-index.js';
import { measureRoutingWork } from './routing-work.js';

const SPACING = 20; const TOLERANCE = 1e-6;
interface Lane { x: number; y0: number; y1: number }

/** The placement scan in insertion order, as the definition of the answer. */
const scan = (lanes: readonly Lane[], start: number, y0: number, y1: number): number | null => {
  const near = lanes.filter(lane => lane.y0 < y1 && lane.y1 > y0); let x = start; let by: number | null = null;
  for (let moved = true; moved;) { moved = false; for (const lane of near) if (Math.abs(x - lane.x) < SPACING - TOLERANCE) { x = lane.x + SPACING; by = lane.x; moved = true; } }
  return by;
};

it('answers as the scan in any insertion order, or asks for the scan', () => {
  let answered = 0; let asked = 0;
  for (let seed = 0; seed < 400; seed++) {
    const random = seeded(seed); const index = createLaneGapIndex(SPACING, TOLERANCE); const lanes: Lane[] = [];
    for (let i = 0; i < 50; i++) {
      const y0 = Math.floor(random() * 20) * 10; const step = seed % 2 ? 20 : 1 + Math.floor(random() * 30);
      const lane = { x: Math.floor(random() * 30) * step + (seed % 4 === 3 ? (Math.floor(random() * 9) - 4) * 4e-7 : 0), y0, y1: y0 + 10 + Math.floor(random() * 15) * 10 };
      const start = Math.floor(random() * 600); const found = index.pushingLane(start, lane.y0, lane.y1);
      if (found === undefined) asked++; else { answered++; expect(found, `seed ${seed}, lane ${i}`).toBe(scan(lanes, start, lane.y0, lane.y1)); }
      lanes.push(lane); index.insert(lane.x, lane.y0, lane.y1);
    }
  }
  expect(answered).toBeGreaterThan(asked * 4); expect(asked).toBeGreaterThan(0);
});

it('asks for the scan when a lane within the tolerance could have ended the scan before a later push', () => {
  const index = createLaneGapIndex(SPACING, TOLERANCE);
  for (const x of [39.9999985, 39.9999992, 40]) index.insert(x, 0, 10);
  expect(index.pushingLane(30, 0, 10)).toBeUndefined();
});

it('asks for the scan at extreme or unusable coordinates', () => {
  const index = createLaneGapIndex(SPACING, TOLERANCE);
  for (const x of [2 ** 27, -(2 ** 27), Infinity, NaN]) expect(index.pushingLane(x, 0, 1)).toBeUndefined();
  expect(index.pushingLane(0, 0, 1)).toBeNull();
  index.insert(1e17, 0, 1); expect(index.pushingLane(0, 0, 1)).toBeUndefined();
});

it('crosses a run of lanes without a gap in a logarithmic number of steps', () => {
  const index = createLaneGapIndex(SPACING, TOLERANCE);
  for (let i = 0; i < 4096; i++) index.insert(i * SPACING, 0, 100);
  const { lanesVisited } = measureRoutingWork(() => { expect(index.pushingLane(0, 10, 90)).toBe(4095 * SPACING); });
  expect(lanesVisited).toBeLessThanOrEqual(2 * Math.log2(4096) + 4);
});
