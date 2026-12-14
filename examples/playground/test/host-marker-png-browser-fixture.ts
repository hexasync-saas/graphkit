import { createWorkflowCanvas, type WorkflowCanvasEdge } from '../../../packages/graphkit/src/canvas.js';
import { createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
import '@beehexa/design-tokens/css';

async function verify() {
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); const defs = document.createElementNS(ns, 'defs'); svg.append(defs);
  const gradient = document.createElementNS(ns, 'linearGradient'); gradient.id = 'host-gradient';
  const stop = document.createElementNS(ns, 'stop'); stop.setAttribute('stop-color', '#ff00ff'); gradient.append(stop); defs.append(gradient);
  const marker = document.createElementNS(ns, 'marker'); marker.id = 'host marker #1'; marker.setAttribute('viewBox', '0 0 10 10'); marker.setAttribute('refX', '9'); marker.setAttribute('refY', '5'); marker.setAttribute('markerWidth', '24'); marker.setAttribute('markerHeight', '24'); marker.setAttribute('orient', 'auto');
  const path = document.createElementNS(ns, 'path'); path.setAttribute('d', 'M0 0L10 5L0 10Z'); path.setAttribute('fill', 'url(#host-gradient)'); marker.append(path); defs.append(marker); document.body.append(svg);
  const original = svg.outerHTML;
  const edge: WorkflowCanvasEdge = { id: 'one', source: 'a', target: 'b', markerEnd: marker.id };
  const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
    { id: 'a', label: 'A', position: { x: 20, y: 80 }, width: 100, height: 60 },
    { id: 'b', label: 'B', position: { x: 400, y: 80 }, width: 100, height: 60 },
  ], edges: [edge] }, { jumps: false });
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  let serialized = ''; const rasterize = createBrowserPngRasterizer(document);
  const png = await canvas.exportPng({ scale: 2, rasterize: (source, width, height, signal) => { serialized = source; return rasterize(source, width, height, signal); } });
  const image = await createImageBitmap(png); const bitmap = document.createElement('canvas'); bitmap.width = image.width; bitmap.height = image.height;
  const ctx = bitmap.getContext('2d')!; ctx.drawImage(image, 0, 0); const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
  let magenta = 0; for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! > 230 && pixels[i + 1]! < 30 && pixels[i + 2]! > 230) magenta++;
  const parsed = new DOMParser().parseFromString(serialized, 'image/svg+xml'); const result = { magenta, unchanged: svg.outerHTML === original, marker: !!parsed.getElementById(marker.id), gradient: !!parsed.getElementById(gradient.id) };
  canvas.destroy(); svg.remove(); return result;
}
Object.assign(window, { hostMarkerPngFixture: { verify } });
