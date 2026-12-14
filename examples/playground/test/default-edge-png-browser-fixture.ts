import { createWorkflowCanvas } from '../../../packages/graphkit/src/canvas.js';
import { createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
import '@beehexa/design-tokens/css';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 20, y: 80 }, width: 100, height: 60 },
  { id: 'b', label: 'B', position: { x: 400, y: 80 }, width: 100, height: 60 },
], edges: [ { id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b', deletable: true } ] }, {
  jumps: false, defaultEdgeOptions: { markerStart: { type: 'arrowclosed', color: '#ff00ff', width: 24, height: 24 }, markerEnd: { type: 'arrowclosed', color: '#00ffff', width: 24, height: 24 } },
});
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
async function exportMarkerEvidence() {
  let svg = ''; const rasterize = createBrowserPngRasterizer(document);
  const png = await canvas.exportPng({ scale: 2, rasterize: (source, width, height, signal) => { svg = source; return rasterize(source, width, height, signal); } });
  const decoded = await createImageBitmap(png); const bitmap = document.createElement('canvas'); bitmap.width = decoded.width; bitmap.height = decoded.height;
  const context = bitmap.getContext('2d')!; context.drawImage(decoded, 0, 0); const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
  let magenta = 0; let cyan = 0;
  for (let i = 0; i < data.length; i += 4) { const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!; if (r > 230 && g < 30 && b > 230) magenta++; if (r < 30 && g > 230 && b > 230) cyan++; }
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'); const edge = doc.querySelector('[data-edge-id="one"]');
  const markerInfo = (attribute: string) => { const ref = edge?.getAttribute(attribute)?.match(/^url\(#(.+)\)$/)?.[1]; const marker = [...doc.querySelectorAll('marker')].find(item => item.id === ref); const shape = marker?.querySelector('path'); return { width: marker?.getAttribute('markerWidth'), height: marker?.getAttribute('markerHeight'), fill: shape?.getAttribute('fill'), style: shape?.getAttribute('style') }; };
  return { magenta, cyan, start: markerInfo('marker-start'), end: markerInfo('marker-end'), type: png.type, size: png.size };
}
Object.assign(window, { defaultEdgePngFixture: { canvas, exportMarkerEvidence } });
