import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const doc = frame.contentDocument!;
  try {
    doc.body.innerHTML = '<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs><symbol id="icon" viewBox="0 0 20 20"><use href="#shape"/></symbol><g id="shape"><rect width="20" height="20" fill="currentColor"/></g></defs></svg><div id="scene"><svg xmlns="http://www.w3.org/2000/svg" width="90" height="40"><use href="#icon" width="40" height="40" style="color:red"/><use href="#icon" x="50" width="40" height="40" style="color:blue"/></svg></div>';
    const scene = doc.querySelector<HTMLElement>('#scene')!; const before = scene.outerHTML; const bounds = { x: 0, y: 0, width: 90, height: 40 };
    const capture = await captureWorkflowScene(scene, { bounds, measureClone: { width: 90, height: 40, selectors: [] } });
    const parsed = new DOMParser().parseFromString(capture.sceneSvg, 'image/svg+xml'); const sharedOnce = parsed.querySelectorAll('#icon').length === 1 && parsed.querySelectorAll('#shape').length === 1;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40">${capture.sceneSvg}</svg>`; const blob = await createBrowserPngRasterizer(document)(svg, 90, 40); const bitmap = await createImageBitmap(blob);
    const board = document.createElement('canvas'); board.width = 90; board.height = 40; const ctx = board.getContext('2d')!; ctx.fillStyle = 'red'; ctx.fillRect(0, 0, 40, 40); ctx.fillStyle = 'blue'; ctx.fillRect(50, 0, 40, 40); const expected = ctx.getImageData(0, 0, 90, 40).data; ctx.clearRect(0, 0, 90, 40); ctx.drawImage(bitmap, 0, 0); const actual = ctx.getImageData(0, 0, 90, 40).data; let different = 0;
    for (let i = 0; i < expected.length; i += 4) if (expected[i] !== actual[i] || expected[i + 1] !== actual[i + 1] || expected[i + 2] !== actual[i + 2] || expected[i + 3] !== actual[i + 3]) different++;
    bitmap.close(); let injectedRejected = false;
    try { await captureWorkflowScene(scene, { bounds, measureClone: { width: 90, height: 40, selectors: [] }, prepareMeasuredClone: clone => { const style = clone.ownerDocument.createElement('style'); style.textContent = 'rect{fill:green}'; clone.append(style); } }); } catch (error) { injectedRejected = String(error).includes('declarative SVG use'); }
    const shadowHost = doc.createElement('div'); doc.body.append(shadowHost); const shadow = shadowHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<svg width="0" height="0" xmlns="http://www.w3.org/2000/svg"><defs><g id="shadow-icon"><rect width="40" height="40" fill="currentColor"/></g></defs></svg><div id="shadow-scene"><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><use href="#shadow-icon" style="color:red"/></svg></div>';
    const shadowScene = shadow.querySelector<HTMLElement>('#shadow-scene')!; const shadowCapture = await captureWorkflowScene(shadowScene, { bounds: { x: 0, y: 0, width: 40, height: 40 } });
    const shadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">${shadowCapture.sceneSvg}</svg>`; const shadowBlob = await createBrowserPngRasterizer(document)(shadowSvg, 40, 40); const shadowBitmap = await createImageBitmap(shadowBlob); ctx.clearRect(0, 0, 90, 40); ctx.drawImage(shadowBitmap, 0, 0); const shadowPixels = ctx.getImageData(0, 0, 40, 40).data; let shadowRed = 0; for (let i = 0; i < shadowPixels.length; i += 4) if (shadowPixels[i] === 255 && shadowPixels[i + 1] === 0 && shadowPixels[i + 2] === 0 && shadowPixels[i + 3] === 255) shadowRed++; shadowBitmap.close(); shadowHost.remove();
    let injectedHeadRejected = false;
    try { await captureWorkflowScene(scene, { bounds, measureClone: { width: 90, height: 40, selectors: [] }, prepareMeasuredClone: clone => { const style = clone.ownerDocument.createElement('style'); style.textContent = 'rect{fill:green}'; clone.ownerDocument.head.append(style); } }); } catch (error) { injectedHeadRejected = String(error).includes('declarative SVG use'); }
    const adopted = new frame.contentWindow!.CSSStyleSheet(); adopted.replaceSync('rect { fill: green; }'); doc.adoptedStyleSheets = [adopted]; let adoptedRejected = false;
    try { await captureWorkflowScene(scene, { bounds }); } catch (error) { adoptedRejected = String(error).includes('inherited SVG use'); } doc.adoptedStyleSheets = [];
    const image = doc.createElement('img'); image.src = '/logo.png'; scene.append(image); await image.decode(); let retained: HTMLElement | undefined; let asyncStyleRejected = false;
    try { await captureWorkflowScene(scene, { bounds, prepareClone: clone => { retained = clone; }, resolveImage: async () => { await Promise.resolve(); const style = retained!.ownerDocument.createElement('style'); style.textContent = 'rect{fill:green}'; retained!.append(style); return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='; } }); } catch (error) { asyncStyleRejected = String(error).includes('declarative SVG use'); } image.remove();
    const author = doc.createElement('style'); author.textContent = 'rect{stroke:none}'; doc.head.append(author); let stylesheetRejected = false;
    try { await captureWorkflowScene(scene, { bounds }); } catch (error) { stylesheetRejected = String(error).includes('inherited SVG use'); }
    result.textContent = JSON.stringify({ different, sharedOnce, shadowRed, unchanged: scene.outerHTML === before, injectedRejected, injectedHeadRejected, adoptedRejected, asyncStyleRejected, stylesheetRejected });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { frame.remove(); }
})();
