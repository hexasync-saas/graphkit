// F38 / decision 6: in-page helper for sweeps that cross ONLY the painted default arrowhead of first-next.
// Ground truth: native isPointInFill/isPointInStroke of the marker's own path, evaluated in marker content
// coordinates after inverting the marker transform (orient=auto at the path end, refX/refY, uniform viewBox scale,
// viewBox clip). Every accepted sweep keeps its brush capsule more than r + 1 graph px from the whole centerline,
// so the playground's "erase within the brush of the centerline" rule cannot fire, and the shaft stroke is never touched.
type P = { x: number; y: number };
const edgePath = () => document.querySelector<SVGPathElement>('[data-edge-id=first-next]')!;
function markerFrame() {
  const p = edgePath(), id = p.getAttribute('marker-end')!.match(/^url\(#(.+)\)$/)![1]!;
  const marker = document.getElementById(id) as unknown as SVGMarkerElement, shape = marker.firstElementChild as SVGPathElement;
  const [vx, vy, vw, vh] = marker.getAttribute('viewBox')!.trim().split(/[\s,]+/).map(Number) as [number, number, number, number];
  const mw = Number(marker.getAttribute('markerWidth')), mh = Number(marker.getAttribute('markerHeight'));
  const s = Math.min(mw / vw, mh / vh), refX = Number(marker.getAttribute('refX')), refY = Number(marker.getAttribute('refY'));
  const total = p.getTotalLength(), end = p.getPointAtLength(total), before = p.getPointAtLength(total - 0.01);
  const th = Math.atan2(end.y - before.y, end.x - before.x), c = Math.cos(th), sn = Math.sin(th);
  const paint = getComputedStyle(shape), fills = paint.fill !== 'none', strokes = paint.stroke !== 'none' && parseFloat(paint.strokeWidth) > 0;
  const toMarker = (q: P) => { const dx = q.x - end.x, dy = q.y - end.y; return { x: (c * dx + sn * dy) / s + refX, y: (-sn * dx + c * dy) / s + refY }; };
  const painted = (q: P) => { const m = toMarker(q); if (m.x < vx || m.x > vx + vw || m.y < vy || m.y > vy + vh) return false; const d = new DOMPoint(m.x, m.y); return (fills && shape.isPointInFill(d)) || (strokes && shape.isPointInStroke(d)); };
  return { p, marker, s, total, end, th, painted, units: marker.getAttribute('markerUnits'), size: mw, viewBox: marker.getAttribute('viewBox') };
}
const segDist = (q: P, A: P, B: P) => { const vx = B.x - A.x, vy = B.y - A.y, l = vx * vx + vy * vy; const t = l ? Math.max(0, Math.min(1, ((q.x - A.x) * vx + (q.y - A.y) * vy) / l)) : 0; return Math.hypot(q.x - A.x - t * vx, q.y - A.y - t * vy); };
function capsuleTouches(painted: (q: P) => boolean, A: P, B: P, R: number) {
  const span = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / span, uy = (B.y - A.y) / span;
  for (let t = -R; t <= span + R; t += 0.1) for (let n = -R; n <= R; n += 0.1) {
    const ex = t < 0 ? -t : t > span ? t - span : 0; if (ex * ex + n * n > R * R) continue;
    if (painted({ x: A.x + ux * t - uy * n, y: A.y + uy * t + ux * n })) return true;
  }
  return false;
}
// Positive sweeps must penetrate head paint by >= 2 graph px (capsule shrunk by 2 still touches paint).
// Negative sweeps: capsule grown by 0.5 touches no paint, yet grown by 3 does (a genuine near miss).
// Kinds: perpendicular sweeps coming in from outside beside the head (each side), and a sweep parallel to the shaft.
function find(kind: 'perp+' | 'perp-' | 'parallel+' | 'shaft', wantHit: boolean) {
  const f = markerFrame(), ctm = f.p.getScreenCTM()!, r = 8 / ctm.a;
  // Harness sanity: a sweep straight across the shaft midpoint must erase through the centerline rule.
  if (kind === 'shaft') { const m = f.p.getPointAtLength(f.total / 2), a = new DOMPoint(m.x - 30, m.y).matrixTransform(ctm), b = new DOMPoint(m.x + 30, m.y).matrixTransform(ctm); return { kind, along: -f.total / 2, off: 0, brushRadius: r, from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y } }; }
  const dir = { x: Math.cos(f.th), y: Math.sin(f.th) }, nrm = { x: -dir.y, y: dir.x }, side = kind === 'perp-' ? -1 : 1;
  const centerline: P[] = []; for (let l = 0; l <= f.total; l += 0.25) centerline.push(f.p.getPointAtLength(l)); centerline.push(f.end);
  const clear = (A: P, B: P) => centerline.every(q => segDist(q, A, B) > r + 1);
  const at = (along: number, off: number) => ({ x: f.end.x + dir.x * along + nrm.x * off * side, y: f.end.y + dir.y * along + nrm.y * off * side });
  const head = 11 * f.s;
  for (let along = -head; along <= 2; along += 0.25) for (let off = r + 1; off <= r + head; off += 0.25) {
    const [A, B] = kind === 'parallel+' ? [at(along - 30, off), at(along, off)] : [at(along, off + 30), at(along, off)];
    if (!clear(A, B)) continue;
    if (wantHit ? !capsuleTouches(f.painted, A, B, r - 2) : (capsuleTouches(f.painted, A, B, r + 0.5) || !capsuleTouches(f.painted, A, B, r + 3))) continue;
    const sa = new DOMPoint(A.x, A.y).matrixTransform(ctm), sb = new DOMPoint(B.x, B.y).matrixTransform(ctm);
    return { kind, along, off, brushRadius: r, marker: { size: f.size, units: f.units, viewBox: f.viewBox }, from: { x: sa.x, y: sa.y }, to: { x: sb.x, y: sb.y } };
  }
  return null;
}
Object.assign(window, { sweepMarkerFixture: { find, frame: () => { const f = markerFrame(); return { size: f.size, units: f.units, viewBox: f.viewBox, end: { x: f.end.x, y: f.end.y }, th: f.th }; } } });
