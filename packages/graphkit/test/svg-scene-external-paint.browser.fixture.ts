import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const output = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const frame = document.createElement('iframe'); document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const cases = [
      { name: 'fill-gradient', def: '<linearGradient id="paint"><stop stop-color="red"/></linearGradient>', body: '<rect width="40" height="40" fill="url(#paint)"/>', point: [20, 20], expected: [255, 0, 0, 255] },
      { name: 'stroke-gradient', def: '<linearGradient id="paint" gradientUnits="userSpaceOnUse" x2="40"><stop stop-color="red"/></linearGradient>', body: '<path d="M 2 20 H 38" fill="none" stroke="url(#paint)" stroke-width="10"/>', point: [20, 20], expected: [255, 0, 0, 255] },
      { name: 'clip', def: '<clipPath id="paint"><rect width="20" height="40"/></clipPath>', body: '<rect width="40" height="40" fill="red" clip-path="url(#paint)"/>', point: [30, 20], expected: [0, 0, 0, 0] },
      { name: 'filter', def: '<filter id="paint"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 0"/></filter>', body: '<rect width="40" height="40" fill="red" filter="url(#paint)"/>', point: [20, 20], expected: [0, 0, 0, 0] },
      { name: 'mask', def: '<mask id="paint"><rect width="40" height="40" fill="black"/></mask>', body: '<rect width="40" height="40" fill="red" mask="url(#paint)"/>', point: [20, 20], expected: [0, 0, 0, 0] },
      { name: 'marker', def: '<marker id="paint" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" refX="5" refY="5"><rect width="10" height="10" fill="blue"/></marker>', body: '<path d="M 2 20 H 35" stroke="red" marker-end="url(#paint)"/>', point: [35, 20], expected: [0, 0, 255, 255] },
    ];
    const results = [];
    for (const test of cases) {
      doc.body.innerHTML = `<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs>${test.def}</defs></svg><div id="scene"><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${test.body}</svg></div>`;
      const scene = doc.querySelector<HTMLElement>('#scene')!; const before = scene.outerHTML;
      const captured = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 } });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${captured.sceneSvg}</svg>`;
      const blob = await createBrowserPngRasterizer(document)(svg, 40, 40); const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
      const pixel = Array.from(ctx.getImageData(test.point[0]!, test.point[1]!, 1, 1).data);
      results.push({ name: test.name, pixel, expected: test.expected, unchanged: scene.outerHTML === before });
    }
    output.textContent = JSON.stringify(results);
  } catch (error) { output.textContent = `error ${String(error)}`; } finally { frame.remove(); }
})();
