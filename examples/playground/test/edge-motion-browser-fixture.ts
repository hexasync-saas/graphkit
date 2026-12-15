import { createWorkflowCanvas } from '../../../packages/graphkit/src/canvas.js';
import { createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
import '@beehexa/design-tokens/css';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 20, y: 70 }, width: 100, height: 60 },
  { id: 'b', label: 'B', position: { x: 350, y: 170 }, width: 100, height: 60 },
], edges: [ { id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b', animated: false, style: { stroke: 'blue' } } ] }, {
  jumps: false, defaultEdgeOptions: { animated: true, style: { stroke: 'red', strokeWidth: 4 } },
});
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
async function exportStyle() {
  let svg = ''; const rasterize = createBrowserPngRasterizer(document);
  const png = await canvas.exportPng({ scale: 1, rasterize: (source, width, height, signal) => { svg = source; return rasterize(source, width, height, signal); } });
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml'); const edge = parsed.querySelector<SVGPathElement>('[data-edge-id="one"]')!;
  return { animation: edge.style.animationName, stroke: edge.style.stroke, type: png.type, size: png.size };
}
Object.assign(window, { edgeMotionFixture: { canvas, exportStyle } });
