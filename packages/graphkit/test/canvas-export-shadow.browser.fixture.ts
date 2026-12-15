import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/index.js';

const host = document.querySelector<HTMLElement>('#host')!;
const culled = document.documentElement.dataset.mode === 'culled';
const groupX = culled ? 1200 : 40;
const culling: WorkflowCanvasCullingCapability = {
  canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
  nodeBounds: node => ({ x: node.position.x + (node.parentId ? groupX : 0), y: node.position.y + (node.parentId ? 40 : 0), width: node.width! + 30, height: node.height! }),
  async stage({ root, detached, signal }) {
    signal.throwIfAborted();
    const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed;left:-10000px;width:800px;height:600px'; document.body.append(frame);
    const child = frame.contentDocument!;
    for (const style of document.head.querySelectorAll('style')) child.head.append(child.importNode(style, true));
    const copy = child.importNode(root, true) as HTMLElement; child.body.append(copy);
    const scene = copy.querySelector<HTMLElement>('[data-workflow-scene]')!;
    for (const item of detached) scene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(child.importNode(item.element, true));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { scene, dispose() { frame.remove(); } };
  },
};
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'group', label: 'Group', position: { x: groupX, y: 40 }, width: 400, height: 250, group: { expanded: true }, style: { boxShadow: '30px 0 0 rgb(255, 0, 0)' } },
  { id: 'child', label: 'Child', parentId: 'group', position: { x: 50, y: 60 }, width: 100, height: 60, selected: !culled, style: { boxShadow: '20px 0 0 rgb(0, 0, 255)' } },
], edges: [] }, { jumps: false, ...(culled ? { onlyRenderVisibleElements: true, culling } : {}) });
void (async () => {
  if (culled) canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  await new Promise(resolve => setTimeout(resolve, 400));
  const live = [...host.querySelectorAll<HTMLElement>('[data-node-id]')].map(node => getComputedStyle(node).boxShadow);
  const proxies = host.querySelectorAll('[data-workflow-culling-proxy]').length;
  const image = await createImageBitmap(await canvas.exportPng());
  const surface = document.createElement('canvas'); surface.width = image.width; surface.height = image.height;
  const context = surface.getContext('2d')!; context.drawImage(image, 0, 0); image.close();
  const pixels = context.getImageData(0, 0, surface.width, surface.height).data;
  let red = 0; let blue = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i]! > 240 && pixels[i + 1]! < 20 && pixels[i + 2]! < 20 && pixels[i + 3]! > 240) red++;
    if (pixels[i]! < 20 && pixels[i + 1]! < 20 && pixels[i + 2]! > 240 && pixels[i + 3]! > 240) blue++;
  }
  canvas.destroy(); document.querySelector('#result')!.textContent = JSON.stringify({ live, proxies, red, blue });
})().catch(error => { document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error) }); });
