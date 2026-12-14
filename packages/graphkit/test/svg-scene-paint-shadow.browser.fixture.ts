import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const output = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const decoy = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); decoy.innerHTML = '<defs><linearGradient id="shadow-paint"><stop stop-color="blue"/></linearGradient></defs>'; document.body.append(decoy);
  try {
    const results = [];
    for (const mode of ['open', 'closed'] as const) {
      const host = document.createElement('div'); document.body.append(host); const root = host.attachShadow({ mode });
      root.innerHTML = '<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="shadow-paint"><stop stop-color="red"/></linearGradient></defs></svg><div id="scene"><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="url(#shadow-paint)"/></svg></div>';
      const scene = root.querySelector<HTMLElement>('#scene')!; const before = root.innerHTML;
      const captured = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 } });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${captured.sceneSvg}</svg>`;
      const image = await createImageBitmap(await createBrowserPngRasterizer(document)(svg, 40, 40)); const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0); image.close();
      results.push({ mode, pixel: Array.from(ctx.getImageData(20, 20, 1, 1).data), unchanged: before === root.innerHTML }); host.remove();
    }
    output.textContent = JSON.stringify(results);
  } catch (error) { output.textContent = `error ${String(error)}`; } finally { decoy.remove(); }
})();
