import { expect, it } from 'vitest';
import { createWorkflowRotatedEllipseClearance } from './ellipse-clearance.js';
import type { RouteGeometry } from './geometry.js';

type Box = { x: number; y: number; width: number; height: number };
/** Oracle tolerance: the returned interval [lo, hi] for the true distance is at most this wide. */
const ORACLE_TOLERANCE = 0.02;

/**
 * Independent rigorous oracle for one Bézier segment against a rotated ellipse.
 * Returns `inside` when a curve sample lies strictly inside the ellipse; otherwise
 * an interval [lo, hi] (hi - lo <= ORACLE_TOLERANCE) containing the true Chebyshev
 * distance D from the curve to the ellipse boundary. Outside the ellipse D is the
 * L-infinity distance to the filled ellipse, so the true clearance depth is D - margin.
 *
 * f(t, θ) = ‖B(t) − E(θ)‖∞ is Lipschitz: |∂f/∂t| ≤ Lt = n·max‖P(i+1) − P(i)‖∞ and
 * |∂f/∂θ| ≤ Lθ = max(rx, ry). Branch and bound over (t, θ) cells uses
 * f(centre) − Lt·Δt/2 − Lθ·Δθ/2 as a sound cell lower bound, refining the cell with
 * the least lower bound until the best sampled value is within the tolerance. A
 * curve entering the interior between samples must cross the boundary, so D = 0
 * there and the bound still covers it.
 */
function oracleDistance(box: Box, angle: number, geometry: RouteGeometry): { inside: true } | { inside: false; lo: number; hi: number } {
  const rad = angle * Math.PI / 180; const co = Math.cos(rad); const si = Math.sin(rad);
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2; const rx = box.width / 2; const ry = box.height / 2;
  const segment = geometry.segments[0]!; const a = geometry.start;
  const ctrl = (segment.type === 'L' ? [a, segment.to] : segment.type === 'Q' ? [a, segment.control, segment.to] : [a, segment.control1, segment.control2, segment.to]).map(p => [p.x, p.y] as const);
  const curve = (t: number) => { let pts: (readonly [number, number])[] = ctrl; while (pts.length > 1) pts = pts.slice(1).map((p, i) => [pts[i]![0] * (1 - t) + p[0] * t, pts[i]![1] * (1 - t) + p[1] * t] as const); return pts[0]!; };
  const ellipse = (th: number) => { const lx = rx * Math.cos(th); const ly = ry * Math.sin(th); return [cx + lx * co - ly * si, cy + lx * si + ly * co] as const; };
  for (let k = 0; k <= 400; k++) {
    const [x, y] = curve(k / 400); const lx = (x - cx) * co + (y - cy) * si; const ly = -(x - cx) * si + (y - cy) * co;
    if ((lx / rx) ** 2 + (ly / ry) ** 2 < 1) return { inside: true };
  }
  const n = ctrl.length - 1; let lt = 0;
  for (let i = 0; i < n; i++) lt = Math.max(lt, n * Math.max(Math.abs(ctrl[i + 1]![0] - ctrl[i]![0]), Math.abs(ctrl[i + 1]![1] - ctrl[i]![1])));
  const lth = Math.max(rx, ry);
  const f = (t: number, th: number) => { const [x, y] = curve(t); const [ex, ey] = ellipse(th); return Math.max(Math.abs(x - ex), Math.abs(y - ey)); };
  type Cell = { t: number; th: number; ht: number; hth: number; lower: number };
  const heap: Cell[] = [];
  const push = (cell: Cell) => { heap.push(cell); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p]!.lower <= heap[i]!.lower) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
  const pop = () => { const top = heap[0]!; const last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1; const r = l + 1; let m = i; if (l < heap.length && heap[l]!.lower < heap[m]!.lower) m = l; if (r < heap.length && heap[r]!.lower < heap[m]!.lower) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return top; };
  let hi = Infinity;
  const add = (t: number, th: number, ht: number, hth: number) => { const value = f(t, th); hi = Math.min(hi, value); push({ t, th, ht, hth, lower: value - lt * ht - lth * hth }); };
  const T = 64; const TH = 256;
  for (let i = 0; i < T; i++) for (let j = 0; j < TH; j++) add((i + 0.5) / T, (j + 0.5) / TH * 2 * Math.PI, 0.5 / T, Math.PI / TH);
  for (;;) {
    const cell = pop();
    if (hi - Math.max(0, cell.lower) <= ORACLE_TOLERANCE) return { inside: false, lo: Math.max(0, cell.lower), hi };
    if (lt * cell.ht >= lth * cell.hth) { const h = cell.ht / 2; add(cell.t - h, cell.th, h, cell.hth); add(cell.t + h, cell.th, h, cell.hth); }
    else { const h = cell.hth / 2; add(cell.t, cell.th - h, cell.ht, h); add(cell.t, cell.th + h, cell.ht, h); }
  }
}

it('classifies random rotated ellipse clearances without false clear, false block or far indeterminate results', () => {
  let seed = 11; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const failures: unknown[] = []; let clear = 0; let blocked = 0; let probes = 0;
  for (let n = 0; n < 240; n++) {
    const box = { x: random() * 200 - 100, y: random() * 200 - 100, width: 5 + random() * 200, height: 5 + random() * 200 };
    const angle = n % 5 === 0 ? [0, 90, 45, 30, 180][n % 25 / 5]! : random() * 360; const margin = n % 3 === 0 ? 0 : random() * 20;
    const cx = box.x + box.width / 2; const cy = box.y + box.height / 2; const reach = Math.max(box.width, box.height) * 1.2;
    const point = () => ({ x: cx + (random() * 2 - 1) * reach, y: cy + (random() * 2 - 1) * reach });
    const [a, b, c1, c2] = [point(), point(), point(), point()];
    const geometry: RouteGeometry = n % 3 === 0 ? { start: a, segments: [{ type: 'L', to: b }] } : n % 3 === 1 ? { start: a, segments: [{ type: 'Q', control: c1, to: b }] } : { start: a, segments: [{ type: 'C', control1: c1, control2: c2, to: b }] };
    const result = createWorkflowRotatedEllipseClearance(box, angle, margin).classify(geometry); const oracle = oracleDistance(box, angle, geometry);
    if (result === 'clear') clear++; if (result === 'blocked') blocked++;
    // True depth lies in [lo - margin, hi - margin]; an interior sample proves it negative.
    const lo = oracle.inside ? -Infinity : oracle.lo - margin; const hi = oracle.inside ? -Infinity : oracle.hi - margin;
    if ((result === 'clear' && hi <= 0) || (result === 'blocked' && lo > 0) || (result === 'indeterminate' && (lo > 0.5 || hi < -0.5))) failures.push({ n, box, angle, margin, geometry, lo, hi, result });
    if (oracle.inside || oracle.hi > 400) continue;
    // Boundary probes: put the margin PROBE beyond / within the certified distance interval, so the
    // true depth is <= -PROBE (must not be clear) or >= +PROBE (must not be blocked). A margin loss
    // larger than PROBE + ORACLE_TOLERANCE turns the first probe into a false clear.
    const PROBE = 0.1; probes++;
    const over = createWorkflowRotatedEllipseClearance(box, angle, oracle.hi + PROBE).classify(geometry);
    if (over === 'clear') failures.push({ n, probe: 'over', box, angle, geometry, oracle, over });
    if (oracle.lo > PROBE) {
      const under = createWorkflowRotatedEllipseClearance(box, angle, oracle.lo - PROBE).classify(geometry);
      if (under === 'blocked') failures.push({ n, probe: 'under', box, angle, geometry, oracle, under });
    }
  }
  expect(failures).toEqual([]); expect(clear).toBeGreaterThan(40); expect(blocked).toBeGreaterThan(40); expect(probes).toBeGreaterThan(40);
}, 120000);

it('keeps a tangent clearance contact advisory instead of proving it clear', () => {
  const box = { x: -50, y: -20, width: 100, height: 40 }; const clearance = createWorkflowRotatedEllipseClearance(box, 0, 5);
  // The top of the ellipse plus a 5px square margin is exactly y=-25.
  expect(clearance.classify({ start: { x: -10, y: -25 }, segments: [{ type: 'L', to: { x: 10, y: -25 } }] })).not.toBe('clear');
  expect(clearance.classify({ start: { x: -10, y: -26 }, segments: [{ type: 'L', to: { x: 10, y: -26 } }] })).toBe('clear');
});
