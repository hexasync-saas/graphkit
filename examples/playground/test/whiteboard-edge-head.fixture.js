// Decision 6 ground truth for whiteboard-edge.browser.mjs: brush points that touch the token-sized default arrowhead.
// Head paint comes from the marker path's native isPointInFill / isPointInStroke (marker coords, viewBox clip), mapped into
// graph space through the marker transform (orient=auto at the path end). A point qualifies only if its brush stays more
// than r + half stroke width + 0.5 from the whole centerline (painted shaft) and from every node box, so neither the centerline rule nor a node can explain a hit.
window.__headPoint = mode => {
  const p = document.querySelector('[data-edge-id=first-next]'), hit = document.querySelector('[data-edge-hit=first-next]');
  const marker = document.getElementById(p.getAttribute('marker-end').slice(5, -1)), shape = marker.firstElementChild;
  const [vx, vy, vw, vh] = marker.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
  const k = Math.min(Number(marker.getAttribute('markerWidth')) / vw, Number(marker.getAttribute('markerHeight')) / vh);
  const refX = Number(marker.getAttribute('refX')), refY = Number(marker.getAttribute('refY'));
  const total = hit.getTotalLength(), end = hit.getPointAtLength(total), before = hit.getPointAtLength(total - 0.01);
  const th = Math.atan2(end.y - before.y, end.x - before.x), c = Math.cos(th), s = Math.sin(th);
  const toGraph = (u, v) => ({ x: end.x + c * (u - refX) * k - s * (v - refY) * k, y: end.y + s * (u - refX) * k + c * (v - refY) * k });
  const ctm = hit.getScreenCTM(), r = 8 / ctm.a, step = 0.05, half = parseFloat(getComputedStyle(p).strokeWidth) / 2 || 0;
  const cell = (u, v) => { if (u < vx || u > vx + vw || v < vy || v > vy + vh) return 0; const d = new DOMPoint(u, v); return shape.isPointInFill(d) ? 2 : shape.isPointInStroke(d) ? 1 : 0; };
  const fill = [], band = [];
  for (let u = vx - step; u <= vx + vw + step; u += step) for (let v = vy - step; v <= vy + vh + step; v += step) {
    const value = cell(u, v); if (!value) continue;
    const edge = [[step, 0], [-step, 0], [0, step], [0, -step]].some(([du, dv]) => cell(u + du, v + dv) < value);
    if (edge) (value === 2 ? fill : band).push(toGraph(u, v));
  }
  const dist = (q, set) => set.reduce((m, a) => Math.min(m, Math.hypot(q.x - a.x, q.y - a.y)), Infinity);
  const centerline = []; for (let l = 0; l <= total; l += 0.5) centerline.push(hit.getPointAtLength(l)); centerline.push(end);
  const inverse = ctm.inverse();
  const boxes = [...document.querySelectorAll('[data-node-id]')].map(n => { const b = n.getBoundingClientRect(), a = new DOMPoint(b.left, b.top).matrixTransform(inverse), z = new DOMPoint(b.right, b.bottom).matrixTransform(inverse); return { l: Math.min(a.x, z.x), r: Math.max(a.x, z.x), t: Math.min(a.y, z.y), b: Math.max(a.y, z.y) }; });
  const boxDist = q => Math.min(...boxes.map(b => Math.hypot(Math.max(b.l - q.x, 0, q.x - b.r), Math.max(b.t - q.y, 0, q.y - b.b))));
  const reach = 11 * k + r + 2;
  for (let a = -reach; a <= reach; a += 0.25) for (let n = -reach; n <= reach; n += 0.25) {
    const q = { x: end.x + c * a - s * n, y: end.y + s * a + c * n };
    if (dist(q, centerline) <= r + half + 0.5 || boxDist(q) <= r + 0.5) continue;
    const df = dist(q, fill), db = Math.min(df, dist(q, band));
    const ok = mode === 'fill' ? df <= r - 0.3 : mode === 'outline' ? db <= r - 0.3 && df >= r + 0.3 : false;
    if (!ok) continue;
    const sp = new DOMPoint(q.x, q.y).matrixTransform(ctm);
    return { graph: q, screen: { x: sp.x, y: sp.y }, size: k * vw, r, fillDistance: df, paintDistance: db };
  }
  return null;
};
