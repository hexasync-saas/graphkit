import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const doc = frame.contentDocument!;
  try {
    const scene = doc.createElement('div'); scene.innerHTML = '<picture><source media="(min-width: 1px)" type="image/svg+xml" srcset="/picture-red.svg" sizes="40px"><source type="image/svg+xml" srcset="/picture-blue.svg"><img src="/picture-blue.svg" width="40" height="40"></picture>'; doc.body.append(scene);
    const img = scene.querySelector('img')!; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); await img.decode(); const selected = img.currentSrc; const before = scene.innerHTML; const calls: string[] = [];
    const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 }, measureClone: { width: 40, height: 40, selectors: [] }, resolveImage: async url => { calls.push(url); const response = await frame.contentWindow!.fetch(url); const bytes = new Uint8Array(await response.arrayBuffer()); return `data:image/svg+xml;base64,${btoa(String.fromCharCode(...bytes))}`; } });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${capture.sceneSvg}</svg>`; const blob = await createBrowserPngRasterizer(document)(svg, 40, 40);
    const bitmap = await createImageBitmap(blob); const board = document.createElement('canvas'); board.width = board.height = 40; const ctx = board.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 40, 40); const expected = ctx.getImageData(0, 0, 40, 40).data; ctx.clearRect(0, 0, 40, 40); ctx.drawImage(bitmap, 0, 0); const actual = ctx.getImageData(0, 0, 40, 40).data; let different = 0;
    for (let i = 0; i < expected.length; i += 4) if (expected[i] !== actual[i] || expected[i + 1] !== actual[i + 1] || expected[i + 2] !== actual[i + 2] || expected[i + 3] !== actual[i + 3]) different++;
    bitmap.close(); result.textContent = JSON.stringify({ selected: selected.endsWith('/picture-red.svg'), calls, different, unchanged: scene.innerHTML === before, sourceStillSelected: img.currentSrc === selected });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { frame.remove(); }
})();
