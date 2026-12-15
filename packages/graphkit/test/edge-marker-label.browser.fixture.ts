import { createWorkflowCanvas } from '../src/canvas.js';
// Story 6.3 F19: browser marker and label checks on a >6-node graph with pinned ports, a group, a self-loop,
// parallels and the failure variant, at several zooms. Compares the drawn DOM with the router's own Route.
const host = document.querySelector<HTMLElement>('#host')!; host.style.cssText = 'width:1000px;height:700px;position:relative';
const shapes = [undefined, 'stadium', 'hexagon', 'diamond', 'ellipse', 'delay', 'subroutine', undefined] as const;
const nodes: any[] = [{ id: 'g', label: 'Group', position: { x: 520, y: 360 }, width: 360, height: 220, group: { expanded: true } }];
shapes.forEach((shape, i) => nodes.push({ id: `n${i}`, label: `Node ${i}`, position: { x: 40 + (i % 4) * 230, y: 40 + Math.floor(i / 4) * 170 }, width: 120, height: 60, ...(shape ? { shape } : {}) }));
nodes.push({ id: 'c1', label: 'Child 1', parent: 'g', position: { x: 20, y: 60 }, width: 110, height: 50 }, { id: 'c2', label: 'Child 2', parent: 'g', position: { x: 220, y: 140 }, width: 110, height: 50 });
const edges: any[] = [
  { id: 'e01', source: 'n0', target: 'n1', label: 'plain' },
  { id: 'e12', source: 'n1', target: 'n2', label: 'ports', sourcePort: 'bottom', targetPort: 'bottom' },
  { id: 'e23', source: 'n2', target: 'n3', label: 'failure', variant: 'failure' },
  { id: 'e45', source: 'n4', target: 'n5', label: 'p1' }, { id: 'e45b', source: 'n4', target: 'n5', label: 'p2' }, { id: 'e54', source: 'n5', target: 'n4', label: 'rev' },
  { id: 'e66', source: 'n6', target: 'n6', label: 'loop' },
  { id: 'e07', source: 'n0', target: 'n7', label: 'long way' },
  { id: 'ec', source: 'c1', target: 'c2', label: 'inner' },
  { id: 'e3c', source: 'n3', target: 'c1', label: 'into group', targetPort: 'top' },
  { id: 'eUn', source: 'n1', target: 'n6' },
];
const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false });
const frames = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
function read() {
  return edges.map(e => {
    const route = canvas.getEdgeRoute(e.id);
    const path = host.querySelector<SVGPathElement>(`path[data-edge-id="${e.id}"]`);
    if (!path || !route) return { id: e.id, missing: { path: !path, route: !route } };
    const len = path.getTotalLength(); const p0 = path.getPointAtLength(0), p1 = path.getPointAtLength(len);
    const markerRef = (attr: string) => { const v = path.getAttribute(attr) ?? getComputedStyle(path).getPropertyValue(attr); const m = /url\(["']?#([^"')]+)/.exec(v ?? ''); if (!m) return null; const el = document.getElementById(m[1]!) as SVGMarkerElement | null; if (!el) return { id: m[1], dangling: true };
      // Head footprint in graph units per unit of edge stroke width (uniform meet scale, markerUnits=strokeWidth).
      const shape = el.querySelector<SVGGeometryElement>('path,polyline,polygon'); const vb = (el.getAttribute('viewBox') ?? '0 0 3 3').split(/[\s,]+/).map(Number);
      const nums = ((shape?.getAttribute('d') ?? shape?.getAttribute('points') ?? '').match(/-?\d*\.?\d+/g) ?? []).map(Number); const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
      const cs = shape ? getComputedStyle(shape) : null; const pad = cs && cs.stroke !== 'none' ? parseFloat(cs.strokeWidth) / 2 : 0; const scale = Number(el.getAttribute('markerWidth')) / vb[2]!;
      const head = { tipBeyondEnd: (Math.max(...xs) + pad - Number(el.getAttribute('refX'))) * scale, length: (Math.max(...xs) - Math.min(...xs) + 2 * pad) * scale, width: (Math.max(...ys) - Math.min(...ys) + 2 * pad) * scale };
      return { head, id: m[1], orient: el.getAttribute('orient'), units: el.getAttribute('markerUnits'), w: el.getAttribute('markerWidth'), h: el.getAttribute('markerHeight'), refX: el.getAttribute('refX'), refY: el.getAttribute('refY'), viewBox: el.getAttribute('viewBox'), fill: getComputedStyle(el.querySelector('path,polyline,polygon') ?? el).fill, inDoc: el.isConnected }; };
    const text = host.querySelector<SVGGraphicsElement>(`[data-edge-label="${e.id}"]`); const bg = host.querySelector<SVGRectElement>(`[data-edge-label-background="${e.id}"]`);
    let label: any = null;
    if (text) { const b = text.getBBox(); const ctm = text.getCTM()!, pctm = path.getCTM()!; const inv = pctm.inverse().multiply(ctm); const c = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(inv);
      let bgBox: any = null; if (bg) { const r = bg.getBBox(); const binv = pctm.inverse().multiply(bg.getCTM()!); const tl = new DOMPoint(r.x, r.y).matrixTransform(binv), br = new DOMPoint(r.x + r.width, r.y + r.height).matrixTransform(binv); const ttl = new DOMPoint(b.x, b.y).matrixTransform(inv), tbr = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(inv); bgBox = { contains: tl.x <= ttl.x + 0.01 && tl.y <= ttl.y + 0.01 && br.x >= tbr.x - 0.01 && br.y >= tbr.y - 0.01 }; }
      label = { text: text.textContent, center: { x: c.x, y: c.y }, w: b.width, h: b.height, bg: bgBox, visible: getComputedStyle(text).visibility !== 'hidden' && getComputedStyle(text).display !== 'none' }; }
    return { id: e.id, kind: route.kind, clear: route.clear, routeLabel: route.label, routeSource: route.source, routeTarget: route.target, d: path.getAttribute('d'), routePath: route.path, start: { x: p0.x, y: p0.y }, end: { x: p1.x, y: p1.y }, markerEnd: markerRef('marker-end'), markerStart: markerRef('marker-start'), dash: getComputedStyle(path).strokeDasharray, width: parseFloat(getComputedStyle(path).strokeWidth), label };
  });
}
Object.assign(window, { fixture: { frames, read, zoom: (zoom: number) => canvas.setViewport({ x: 0, y: 0, zoom }), destroy: () => canvas.destroy() } });
document.querySelector('#result')!.textContent = 'ready';
