import type { RoutableEdge } from '../routing/route-edges.js';
import type { NodeShape, Rect, Side } from '../routing/types.js';

export interface RoutingGraph { rects: Rect[]; edges: RoutableEdge[] }

/** A repeatable generator of numbers in [0, 1). */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const box = (index: number, x: number, y: number): Rect => ({ id: `n${index}`, x, y, w: 240, h: 60 });
const link = (id: string, source: number, target: number): RoutableEdge => ({ id, source: `n${source}`, target: `n${target}` });
const column = (count: number, place = (index: number) => index) => Array.from({ length: count }, (_, index) => box(index, 0, place(index) * 110));
const lattice = (count: number) => { const columns = Math.ceil(Math.sqrt(count)); return Array.from({ length: count }, (_, index) => box(index, (index % columns) * 320, Math.floor(index / columns) * 130)); };

/** Graph shapes that grow with one size, for counting how work grows. */
export const graphShapes: Record<string, (count: number) => RoutingGraph> = {
  chain: count => ({ rects: column(count), edges: Array.from({ length: count - 1 }, (_, i) => link(`e${i}`, i, i + 1)) }),
  grid(count) {
    const columns = Math.ceil(Math.sqrt(count)); const edges: RoutableEdge[] = [];
    for (let i = 0; i < count; i++) { if ((i + 1) % columns && i + 1 < count) edges.push(link(`r${i}`, i, i + 1)); if (i + columns < count && i % 3 === 0) edges.push(link(`d${i}`, i, i + columns)); }
    return { rects: lattice(count), edges };
  },
  shuffledColumn(count) {
    const random = seeded(1); const order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    return { rects: order.map(i => box(i, 0, i * 110)).map((rect, i) => ({ ...rect, id: `n${i}` })), edges: Array.from({ length: count - 1 }, (_, i) => link(`e${i}`, i, i + 1)) };
  },
  longEdges(count) {
    const random = seeded(2);
    return { rects: lattice(count), edges: Array.from({ length: count }, (_, i) => { const a = Math.floor(random() * count); const b = Math.floor(random() * count); return link(`l${i}`, a, a === b ? (b + 1) % count : b); }) };
  },
  loopBacks(count) {
    const random = seeded(3);
    return { rects: column(count), edges: Array.from({ length: count }, (_, i) => { const a = 2 + Math.floor(random() * (count - 2)); return link(`b${i}`, a, Math.floor(random() * (a - 1))); }) };
  },
  nestedLoops: count => ({ rects: column(2 * count), edges: Array.from({ length: count - 1 }, (_, i) => link(`b${i}`, 2 * count - 1 - i, i)) }),
};

export const randomKinds = ['sparse', 'overlap', 'lattice', 'column', 'near', 'huge', 'tiny', 'odd'] as const;
const sides: Side[] = ['top', 'right', 'bottom', 'left'];
const outlines: (NodeShape | undefined)[] = [undefined, 'rect', 'stadium', 'hexagon', 'diamond', 'ellipse', 'delay', 'subroutine'];

/**
 * A random graph of the kind `randomKinds[seed % 8]`: overlapping boxes, lattices, lanes within the spacing tolerance of
 * each other, extreme coordinates, boxes smaller than their outline insets, and unusable boxes, with groups, envelopes,
 * pins, measured anchors and self-loops in any of them.
 */
export function randomGraph(seed: number): RoutingGraph {
  const random = seeded(seed); const int = (count: number) => Math.floor(random() * count); const kind = randomKinds[seed % randomKinds.length]!;
  const count = 2 + int(seed % 5 === 0 ? 60 : 24); const rects: Rect[] = [];
  for (let i = 0; i < count; i++) {
    let x = random() * 1600; let y = random() * 1600; let w = 40 + random() * 260; let h = 30 + random() * 100;
    if (kind === 'overlap') { x = random() * 300; y = random() * 300; }
    if (kind === 'lattice') { x = int(6) * 280; y = int(12) * 100; w = 240; h = 60; }
    if (kind === 'column' || kind === 'near') { x = int(2) * 24; y = i * 100 + int(3) * 8; w = 240; h = 60; if (kind === 'near') { x += int(5) * 4e-7; w += int(3) * 3e-7; y += int(3) * 1e-7; } }
    if (kind === 'huge') { const scale = [1e9, 2 ** 40, 1e15, 1e17, 1e300, 2 ** 26][int(6)]!; x = (random() - 0.5) * scale; y = (random() - 0.5) * scale; if (random() < 0.5) { w *= scale / 1e4; h *= scale / 1e4; } }
    if (kind === 'tiny') { w = int(14); h = int(14); x = int(40) * 10; y = int(40) * 10; }
    if (kind === 'odd' && random() < 0.06) [() => { x = NaN; }, () => { w = -5; }, () => { h = Infinity; }, () => { w = 0; }][int(4)]!();
    const rect: Rect = { id: `n${i}`, x, y, w, h };
    const outline = random() < 0.4 ? outlines[int(8)] : undefined; if (outline) rect.shape = outline;
    if (random() < 0.12) rect.envelope = { x: x - int(3) * 20, y: y - int(3) * 12, w: w + int(5) * 25, h: h + int(5) * 20 };
    rects.push(rect);
  }
  // A parent comes earlier, so parents never form a cycle.
  if (random() < 0.4) for (let i = 1; i < count; i++) if (random() < 0.6) {
    const parent = random() < 0.97 ? int(i) : count + 2; rects[i]!.parent = `n${parent}`;
    if (random() < 0.5 && rects[parent]) { rects[parent]!.w = Math.max(rects[parent]!.w, 900); rects[parent]!.h = Math.max(rects[parent]!.h, 900); }
  }
  if (kind === 'odd' && random() < 0.3) rects.push({ ...rects[0]!, x: rects[0]!.x + 50 });
  const edges: RoutableEdge[] = []; const total = 1 + int(seed % 7 === 0 ? 160 : 45);
  for (let i = 0; i < total; i++) {
    let a = int(count + (random() < 0.02 ? 1 : 0)); let b = int(count);
    if (random() < 0.9 && a === b) b = (b + 1) % count;
    if ((kind === 'column' || kind === 'near') && random() < 0.8 && a < b) [a, b] = [b, a];
    const edge = link(`e${i}`, a, b);
    if (random() < 0.12) edge.sourcePort = sides[int(4)]!;
    if (random() < 0.12) edge.targetPort = sides[int(4)]!;
    const anchor = (at: number, side?: Side) => { const rect = rects[at]; if (!rect || random() >= 0.08) return undefined; return { x: Number.isFinite(rect.x) ? rect.x + random() * 30 : 0, y: Number.isFinite(rect.y) ? rect.y + random() * 30 : 0, side: side ?? sides[int(4)]! }; };
    const sourceAnchor = anchor(a, edge.sourcePort); if (sourceAnchor) edge.sourceAnchor = sourceAnchor;
    const targetAnchor = anchor(b, edge.targetPort); if (targetAnchor) edge.targetAnchor = targetAnchor;
    edges.push(edge);
  }
  return { rects, edges };
}
