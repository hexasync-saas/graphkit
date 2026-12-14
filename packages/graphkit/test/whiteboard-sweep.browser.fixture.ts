// F38 in-page helper, injected into the playground whiteboard demo.
// Finds an axis-aligned eraser sweep beside the dashed first-next edge, offset `off` flow px from the
// centerline, whose start, end and midpoint are not on painted stroke (so the native endpoint/midpoint
// check cannot confirm it). Ground truth is the native painted stroke sampled inside the brush capsule:
// - wantHit: the capsule shrunk by 1 px still touches paint (a definite hit);
// - !wantHit: the capsule grown by 1 px touches no paint (a definite miss).
// Current geometry only; sweeps stay >= 4 px from the edge ends so arrowheads (decision 6) are excluded.
type P = { x: number; y: number };
const path = () => document.querySelector<SVGPathElement>('[data-edge-id=first-next]')!;
const painted = (p: SVGPathElement, x: number, y: number) => p.isPointInStroke(new DOMPoint(x, y));
function capsuleTouches(p: SVGPathElement, A: P, B: P, R: number) {
  const span = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / span, uy = (B.y - A.y) / span;
  for (let t = -R; t <= span + R; t += 0.25) for (let n = -R; n <= R; n += 0.25) {
    const ex = t < 0 ? -t : t > span ? t - span : 0; if (ex * ex + n * n > R * R) continue;
    if (painted(p, A.x + ux * t - uy * n, A.y + uy * t + ux * n)) return true;
  }
  return false;
}
function find(off: number, span: number, wantHit = true) {
  const p = path(), total = p.getTotalLength(), ctm = p.getScreenCTM()!;
  const r = 8 / ctm.a; // demo eraserRadius = 8 / zoom; ctm.a is the flow-to-screen scale
  for (let s = 4; s + span < total - 4; s += 0.5) {
    const a = p.getPointAtLength(s), b = p.getPointAtLength(s + span);
    const vertical = a.x === b.x; if (!vertical && a.y !== b.y) continue;
    const A = vertical ? { x: a.x + off, y: a.y } : { x: a.x, y: a.y + off }, B = vertical ? { x: b.x + off, y: b.y } : { x: b.x, y: b.y + off };
    const M = { x: A.x / 2 + B.x / 2, y: A.y / 2 + B.y / 2 };
    if (painted(p, A.x, A.y) || painted(p, B.x, B.y) || painted(p, M.x, M.y)) continue;
    if (wantHit ? !capsuleTouches(p, A, B, r - 1) : capsuleTouches(p, A, B, r + 1)) continue;
    const sa = new DOMPoint(A.x, A.y).matrixTransform(ctm), sb = new DOMPoint(B.x, B.y).matrixTransform(ctm);
    return { brushRadius: r, from: { x: sa.x, y: sa.y }, to: { x: sb.x, y: sb.y }, local: { A, B } };
  }
  return null;
}
Object.assign(window, { sweepFixture: { find } });
