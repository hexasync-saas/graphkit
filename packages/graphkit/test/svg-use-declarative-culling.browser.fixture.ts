import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasCullingCapability } from '../src/index.js';
const result = document.querySelector<HTMLElement>('#result')!;
const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
void (async () => {
  let baseline: ReturnType<typeof createWorkflowCanvas> | undefined; let culled: ReturnType<typeof createWorkflowCanvas> | undefined; let stageDisposals = 0; let snapshotDisposals = 0;
  try {
    const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sprite.setAttribute('width', '0'); sprite.setAttribute('height', '0'); sprite.innerHTML = '<defs><symbol id="sprite-icon" viewBox="0 0 20 20"><use href="#sprite-shape"/></symbol><g id="sprite-shape"><rect width="20" height="20" fill="currentColor"/></g></defs>'; document.body.append(sprite);
    const registry = createWorkflowRendererRegistry(() => {});
    registry.register('node', 'counter-test', element => { element.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40" style="display:block"><use href="#sprite-icon" width="40" height="40" style="color:red"/><use href="#sprite-icon" x="50" width="40" height="40" style="color:blue"/></svg>'; return { update() {}, dispose() {} }; });
    const graph = { nodes: [{ id: 'counter', label: 'Counter', type: 'counter-test', position: { x: 1200, y: 20 }, width: 200, height: 110 }], edges: [] };
    const capability: WorkflowCanvasCullingCapability = {
      canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
      nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
      customNode: () => ({ revision: () => 1, prepare(_element, restore) { const proxy = document.createElement('button'); proxy.setAttribute('aria-label', 'Counter'); proxy.addEventListener('focus', () => restore()); return { proxy, suspended() {}, resume() {}, abort() {} }; }, snapshotForExport(element) { return { element: element.cloneNode(true) as HTMLElement, dispose() { snapshotDisposals++; } }; } }),
      async stage({ root, detached, connectedCustom, signal }) {
        signal.throwIfAborted(); const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed;left:-10000px;width:500px;height:350px'; document.body.append(frame);
        const child = frame.contentDocument!; child.body.style.cssText = document.body.style.cssText;
        child.body.append(child.importNode(sprite, true)); const rootCopy = child.importNode(root, true) as HTMLElement; rootCopy.querySelectorAll('style').forEach(style => style.remove()); child.body.append(rootCopy); const scene = rootCopy.querySelector<HTMLElement>('[data-workflow-scene]')!;
        for (const item of detached) scene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(child.importNode(item.element, true));
        for (const item of connectedCustom ?? []) scene.querySelector(`[data-node-id="${item.id}"]`)!.replaceWith(child.importNode(item.element, true));
        await tick();
        return { scene, dispose() { stageDisposals++; frame.remove(); } };
      },
    };
    const main = document.querySelector<HTMLElement>('#host')!; const second = document.createElement('div'); second.style.cssText = 'width:500px;height:350px'; document.body.append(second);
    culled = createWorkflowCanvas(second, graph, { renderers: registry, jumps: false, onlyRenderVisibleElements: true, culling: capability });
    culled.setViewport({ x: 0, y: 0, zoom: 1 }); await tick(); const proxy = !!second.querySelector('[data-workflow-culling-proxy="counter"]');
    let markup = ''; const staged = await culled.exportPng({ scale: 1, rasterize: async (svg, width, height, signal) => { markup = svg; const { createBrowserPngRasterizer } = await import('../src/export-png.js'); return createBrowserPngRasterizer(document)(svg, width, height, signal); } });
    const bitmap = await createImageBitmap(staged); const board = document.createElement('canvas'); board.width = bitmap.width; board.height = bitmap.height; const ctx = board.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); const pixels = ctx.getImageData(0, 0, board.width, board.height).data; let red = 0, blue = 0;
    for (let index = 0; index < pixels.length; index += 4) { if (pixels[index] === 255 && pixels[index + 1] === 0 && pixels[index + 2] === 0 && pixels[index + 3] === 255) red++; if (pixels[index] === 0 && pixels[index + 1] === 0 && pixels[index + 2] === 255 && pixels[index + 3] === 255) blue++; }
    bitmap.close(); const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml'); result.textContent = JSON.stringify({ proxy, red, blue, sharedOnce: parsed.querySelectorAll('#sprite-icon').length === 1 && parsed.querySelectorAll('#sprite-shape').length === 1, stageDisposals, snapshotDisposals });

    second.remove(); sprite.remove();
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { baseline?.destroy(); culled?.destroy(); }
})();
