import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const doc = frame.contentDocument!;
  try {
    doc.head.innerHTML = '<style>.icon-shape { fill: rgb(255, 0, 0); }</style>';
    doc.body.innerHTML = '<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs><symbol id="icon" viewBox="0 0 20 20"><use href="#shape"/></symbol><g id="shape"><rect class="icon-shape" width="20" height="20"/></g></defs></svg><div id="scene"><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><use href="#icon" width="40" height="40"/></svg></div>';
    const scene = doc.querySelector<HTMLElement>('#scene')!; const before = scene.outerHTML;
    const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 }, measureClone: { width: 40, height: 40, selectors: [] } });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${capture.sceneSvg}</svg>`; const blob = await createBrowserPngRasterizer(document)(svg, 40, 40); const bitmap = await createImageBitmap(blob);
    const board = document.createElement('canvas'); board.width = board.height = 40; const ctx = board.getContext('2d')!; ctx.fillStyle = 'red'; ctx.fillRect(0, 0, 40, 40); const expected = ctx.getImageData(0, 0, 40, 40).data; ctx.clearRect(0, 0, 40, 40); ctx.drawImage(bitmap, 0, 0); const actual = ctx.getImageData(0, 0, 40, 40).data; let different = 0;
    for (let i = 0; i < expected.length; i += 4) if (expected[i] !== actual[i] || expected[i + 1] !== actual[i + 1] || expected[i + 2] !== actual[i + 2] || expected[i + 3] !== actual[i + 3]) different++;
    bitmap.close(); let inheritedRejected = false; scene.querySelector('use')!.setAttribute('fill', 'blue'); try { await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 } }); } catch (error) { inheritedRejected = String(error).includes('inherited SVG use'); }
    scene.querySelector('use')!.removeAttribute('fill');
    const internal = doc.createElement('div'); internal.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><defs><g id="image-target"><image href="/picture-red.svg" width="40" height="40"/></g></defs><use href="#image-target"/></svg>'; doc.body.append(internal); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const internalCapture = await captureWorkflowScene(internal, { bounds: { x: 0, y: 0, width: 40, height: 40 } }); const internalSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${internalCapture.sceneSvg}</svg>`; const internalBlob = await createBrowserPngRasterizer(document)(internalSvg, 40, 40); const internalBitmap = await createImageBitmap(internalBlob); ctx.clearRect(0, 0, 40, 40); ctx.drawImage(internalBitmap, 0, 0); const internalPixels = ctx.getImageData(0, 0, 40, 40).data; let embeddedImageRed = 0; for (let i = 0; i < internalPixels.length; i += 4) if (internalPixels[i] === 255 && internalPixels[i + 1] === 0 && internalPixels[i + 2] === 0 && internalPixels[i + 3] === 255) embeddedImageRed++; internalBitmap.close(); internal.remove();
    doc.querySelector('#icon use')!.setAttribute('fill', 'blue'); let nestedInheritedRejected = false; try { await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 } }); } catch (error) { nestedInheritedRejected = String(error).includes('inherited SVG use'); } doc.querySelector('#icon use')!.removeAttribute('fill');
    result.textContent = JSON.stringify({ different, embeddedImageRed, unchanged: scene.outerHTML === before, inheritedRejected, nestedInheritedRejected });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { frame.remove(); }
})();
