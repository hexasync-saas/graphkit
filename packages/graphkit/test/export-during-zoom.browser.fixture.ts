// Decision 5: exportPng called during a continuous zoom animation of a grouped workflow resolves before the animation
// ends (it used to stay pending until abort because every route frame changed the 24/zoom toggle reserve).
import { createWorkflowCanvas } from '../src/canvas.js';

async function run() {
  await document.fonts.ready;
  const host = document.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 320, height: 200, group: { expanded: true } },
    { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 80 }, width: 100, height: 40 },
    { id: 'b', label: 'B', position: { x: 520, y: 0 }, width: 100, height: 40 },
  ], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 0.5 });
    let animationEnded = false;
    const animation = canvas.zoomToAsync(1.5, { duration: 1500 }).then(result => { animationEnded = true; return result; });
    await new Promise(resolve => setTimeout(resolve, 200));
    const started = performance.now(); let svgLength = 0;
    const controller = new AbortController();
    void animation.then(() => controller.abort(new Error('animation ended before export')));
    await canvas.exportPng({ signal: controller.signal, rasterize: async svg => { svgLength = svg.length; return new Blob(['png'], { type: 'image/png' }); } });
    const resolvedBeforeEnd = !animationEnded; const elapsed = performance.now() - started;
    await animation;
    return { resolvedBeforeEnd, elapsed, svgLength };
  } finally { canvas.destroy(); }
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
