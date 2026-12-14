import { createWorkflowCanvas, createBrowserPngRasterizer, type WorkflowCanvasCullingCapability } from '../src/index.js';
const host = document.querySelector<HTMLElement>('#host')!;
const culled = new URLSearchParams(location.search).get('mode') === 'culled';
const culling: WorkflowCanvasCullingCapability = {
  canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
  nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
  async stage({ root, detached, signal }) {
    signal.throwIfAborted(); const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed;left:-10000px;width:800px;height:600px'; document.body.append(frame);
    const doc = frame.contentDocument!; for (const style of document.head.querySelectorAll('style')) doc.head.append(doc.importNode(style, true));
    const copy = doc.importNode(root, true) as HTMLElement; doc.body.append(copy); const scene = copy.querySelector<HTMLElement>('[data-workflow-scene]')!;
    for (const item of detached) scene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(doc.importNode(item.element, true));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { scene, dispose() { frame.remove(); } };
  },
};
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 0, y: 0 }, width: 120, height: 80 }], edges: [] }, { jumps: false, ...(culled ? { onlyRenderVisibleElements: true, culling } : {}) });
const drawing = document.createElement('canvas'); drawing.width = drawing.height = 60; drawing.dataset.exportCanvasId = 'chart'; drawing.style.cssText = 'position:absolute;left:5px;top:5px;width:60px;height:60px';
const gl = drawing.getContext('webgl', { preserveDrawingBuffer: false }); if (!gl) throw new Error('WebGL unavailable'); gl.clearColor(1,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT); const saved = drawing.toDataURL('image/png');
host.querySelector('[data-node-id="n"]')!.append(drawing);
if (culled) canvas.setViewport({ x: -1500, y: 0, zoom: 1 });
Object.assign(window, { fixture: true, runSnapshot: async () => {
  try {
    await new Promise(resolve => setTimeout(resolve, 300)); const proxies = host.querySelectorAll('[data-workflow-culling-proxy]').length;
    const calls: string[] = []; let targetConnected = false;
    const blob = await canvas.exportPng({ resolveCanvasSnapshot: (element, { signal }) => { signal?.throwIfAborted(); calls.push(element.dataset.exportCanvasId ?? ''); targetConnected = element.isConnected; return saved; } });
    const image = await createImageBitmap(blob); const output = document.createElement('canvas'); output.width = image.width; output.height = image.height; const ctx = output.getContext('2d')!; ctx.drawImage(image, 0, 0); image.close();
    const pixels = ctx.getImageData(0, 0, output.width, output.height).data; let red = 0; for (let i=0;i<pixels.length;i+=4) if (pixels[i] === 255 && pixels[i+1] === 0 && pixels[i+2] === 0 && pixels[i+3] === 255) red++;
    canvas.destroy(); return { calls, red, proxies, targetConnected };
  } catch (error) { try { canvas.destroy(); } catch {} return { error: String(error) }; }
} });
