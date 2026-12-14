import { createWorkflowCanvas } from '../src/canvas.js';
import type { WorkflowSceneCaptureOptions } from '../src/scene-snapshot.js';
const result = document.querySelector<HTMLElement>('#result')!;
const imageOrigin = (window as unknown as { imageOrigin: string }).imageOrigin;
void (async () => {
  try {
    const hostElement = document.querySelector<HTMLElement>('#host')!;
    const canvas = createWorkflowCanvas(hostElement, { nodes: [{ id: 'image-node', label: 'Node', position: { x: 10, y: 10 }, width: 200, height: 100 }], edges: [] });
    canvas.setViewport({ x: 15, y: 30, zoom: 1.25 });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const scene = document.createElement('div'); hostElement.querySelector('[data-node-id=image-node]')!.append(scene);
    const graphBefore = JSON.stringify(canvas.getSnapshot()); const viewportBefore = JSON.stringify(canvas.getViewport());
    const captureWorkflowScene = async (_scene: HTMLElement, options: Pick<WorkflowSceneCaptureOptions, 'resolveImage' | 'signal'> & { bounds: unknown }) => { let sceneSvg = ''; await canvas.exportPng({ resolveImage: options.resolveImage, signal: options.signal, rasterize: async svg => { sceneSvg = svg; return new Blob(['png'], { type: 'image/png' }); } }); return { sceneSvg }; };
    const image = document.createElement('img'); scene.append(image);
    const bounds = { x: 0, y: 0, width: 100, height: 100 };
    image.src = `${imageOrigin}/allowed.png`; await image.decode();
    const allowedBefore = scene.innerHTML;
    const allowed = await captureWorkflowScene(scene, { bounds });
    const unchangedAllowed = scene.innerHTML === allowedBefore;
    image.src = `${imageOrigin}/denied.png`; await image.decode();
    const deniedBefore = scene.innerHTML; let denied = false;
    try { await captureWorkflowScene(scene, { bounds }); } catch { denied = true; }
    let resolverCalls = 0;
    const host = await captureWorkflowScene(scene, { bounds, resolveImage: async url => { if (url === `${imageOrigin}/denied.png`) resolverCalls++; return 'data:image/png;base64,QUJD'; } });
    const unchangedDenied = scene.innerHTML === deniedBefore;
    let unsupported = true; let webview = true; let unchangedWebview = true;
    for (const scheme of ['app-webview', 'app-webview-resource']) {
      await new Promise<void>(resolve => { image.onerror = () => resolve(); image.src = `${scheme}://workflow-test/logo.png`; });
      const before = scene.innerHTML; let rejected = false;
      try { await captureWorkflowScene(scene, { bounds }); } catch { rejected = true; }
      const resolved = await captureWorkflowScene(scene, { bounds, resolveImage: async url => { if (url.startsWith(`${scheme}://`)) resolverCalls++; return 'data:image/png;base64,QUJD'; } });
      unsupported &&= rejected; webview &&= resolved.sceneSvg.includes('data:image/png;base64,QUJD'); unchangedWebview &&= scene.innerHTML === before;
    }
    image.remove(); const box = document.createElement('div'); box.style.width = '30px'; box.style.height = '30px'; box.style.backgroundImage = `url("${imageOrigin}/slow.png")`; scene.append(box);
    const pendingBefore = scene.innerHTML; const controller = new AbortController(); const reason = new Error('cancel requested image');
    const pending = captureWorkflowScene(scene, { bounds, signal: controller.signal });
    setTimeout(() => controller.abort(reason), 100); let abort = false;
    try { await pending; } catch (error) { abort = error === reason; }
    result.textContent = JSON.stringify({ allowed: allowed.sceneSvg.includes('data:image/png;base64,'), denied, host: host.sceneSvg.includes('data:image/png;base64,QUJD'), unsupported, webview, resolverCalls, abort, unchangedAllowed, unchangedDenied, unchangedWebview, unchangedAbort: scene.innerHTML === pendingBefore, unchangedGraph: JSON.stringify(canvas.getSnapshot()) === graphBefore, unchangedViewport: JSON.stringify(canvas.getViewport()) === viewportBefore });
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
