// Proves the exact canvas default-arrow model against Chromium's raster of the arrow the canvas really renders.
// The live canvas supplies the edge marker; its computed outline style is copied onto a clone, which is rasterised
// at 8 px per graph unit for several sizes and orientations. A pixel is compared only when the model certifies it:
// fully inside (its 1-pixel-padded square is inside) or fully outside (a 1.5-pixel disc misses).
import { createWorkflowCanvas } from '../src/canvas.js';
import { WORKFLOW_DEFAULT_END_MARKER, whiteboardEraserHitsCanvasDefaultMarker as hit } from '../src/whiteboard-oriented-marker-hit.js';
const SVG = 'http://www.w3.org/2000/svg', zoom = 8, extent = 64;
type P = { x: number; y: number };
(async () => {
  const host = document.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false });
  document.title = 'mounted';
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  document.title = 'rendered';
  const path = host.querySelector<SVGPathElement>('[data-edge-id=e]')!;
  const live = document.getElementById(path.getAttribute('marker-end')!.match(/#([^)]*)/)![1]!) as unknown as SVGMarkerElement;
  const liveShape = live.querySelector('path')!, paint = getComputedStyle(liveShape), markerStyle = getComputedStyle(live);
  const evidence = { viewBox: live.getAttribute('viewBox'), refX: live.getAttribute('refX'), refY: live.getAttribute('refY'), markerUnits: live.getAttribute('markerUnits'), size: live.getAttribute('markerWidth'), d: liveShape.getAttribute('d'), fill: paint.fill, stroke: paint.stroke, strokeWidth: paint.strokeWidth, join: paint.strokeLinejoin, miterLimit: paint.strokeMiterlimit, overflow: markerStyle.overflow };
  const outline = paint.stroke !== 'none' && parseFloat(paint.strokeWidth) > 0;
  const results: unknown[] = []; const mismatches: unknown[] = []; let compared = 0, fillOnlyMismatches = 0;
  const cases: { size: number; to: P; dir: P }[] = [];
  for (const size of [Number(live.getAttribute('markerWidth')), 24, 7.5]) for (const dir of [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 3, y: 4 }, { x: Math.cos(0.5), y: Math.sin(0.5) }, { x: -5, y: -12 }]) cases.push({ size, to: { x: extent / 2, y: extent / 2 }, dir });
  for (const [index, { size, to, dir }] of cases.entries()) {
    document.title = `case ${index + 1}/${cases.length}, ${compared} pixels`;
    const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('xmlns', SVG); svg.setAttribute('width', String(extent * zoom)); svg.setAttribute('height', String(extent * zoom));
    const marker = live.cloneNode(true) as SVGMarkerElement; marker.id = 'm'; marker.setAttribute('markerWidth', String(size)); marker.setAttribute('markerHeight', String(size)); marker.style.overflow = markerStyle.overflow;
    const shape = marker.querySelector('path')!; shape.setAttribute('fill', 'black'); shape.setAttribute('stroke', outline ? 'black' : 'none');
    shape.setAttribute('stroke-width', paint.strokeWidth); shape.setAttribute('stroke-linejoin', paint.strokeLinejoin); shape.setAttribute('stroke-miterlimit', paint.strokeMiterlimit);
    const defs = document.createElementNS(SVG, 'defs'); defs.append(marker);
    const from = { x: to.x - dir.x * 10, y: to.y - dir.y * 10 };
    const edge = document.createElementNS(SVG, 'path'); edge.setAttribute('d', `M ${from.x} ${from.y} L ${to.x} ${to.y}`); edge.setAttribute('stroke', 'none'); edge.setAttribute('fill', 'none'); edge.setAttribute('marker-end', 'url(#m)');
    const group = document.createElementNS(SVG, 'g'); group.setAttribute('transform', `scale(${zoom})`); group.append(edge); svg.append(defs, group);
    const image = new Image(); image.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })); await image.decode();
    const raster = document.createElement('canvas'); raster.width = raster.height = extent * zoom; const context = raster.getContext('2d')!; context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, raster.width, raster.height).data; URL.revokeObjectURL(image.src);
    // The painted arrow lies within `size` of the endpoint; sample every seventh pixel of that window.
    const geometry = { start: from, segments: [{ type: 'L' as const, to }] }, reach = size * 1.1;
    const at = (x: number, y: number, radius: number, painted: boolean) => hit({ x, y }, { x, y }, geometry, radius, size, painted);
    let local = 0;
    for (let py = Math.floor((to.y - reach) * zoom); py < (to.y + reach) * zoom; py += 7) for (let px = Math.floor((to.x - reach) * zoom); px < (to.x + reach) * zoom; px += 7) {
      const cx = (px + 0.5) / zoom, cy = (py + 0.5) / zoom, h = 1 / zoom, alpha = pixels[(py * raster.width + px) * 4 + 3]!;
      const certain = (painted: boolean) => !at(cx, cy, 1.5 / zoom, painted) ? 'outside' : [[-h, -h], [h, -h], [h, h], [-h, h]].every(([ox, oy]) => at(cx + ox!, cy + oy!, 0, painted)) ? 'inside' : undefined;
      const model = certain(outline);
      if (model) { local++; compared++; if (model === 'inside' ? alpha < 250 : alpha > 5) mismatches.push({ size, dir, px, py, model, alpha }); }
      if (outline && model !== 'outside' && alpha > 5 && !at(cx, cy, 1.5 / zoom, false)) fillOnlyMismatches++;
    }
    results.push({ size, dir, compared: local });
  }
  canvas.destroy();
  document.querySelector('#result')!.textContent = JSON.stringify({ evidence, constant: WORKFLOW_DEFAULT_END_MARKER, outline, compared, fillOnlyMismatches, mismatches: mismatches.slice(0, 20), mismatchCount: mismatches.length, results });
})().catch(error => { document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error?.stack ?? error) }); });
