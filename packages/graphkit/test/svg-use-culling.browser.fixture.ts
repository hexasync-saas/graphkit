import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasCullingCapability } from '../src/index.js';
const result = document.querySelector<HTMLElement>('#result')!;
const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
void (async () => {
  let baseline: ReturnType<typeof createWorkflowCanvas> | undefined; let culled: ReturnType<typeof createWorkflowCanvas> | undefined; let stageDisposals = 0; let snapshotDisposals = 0;
  try {
    const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sprite.setAttribute('width', '0'); sprite.setAttribute('height', '0'); sprite.innerHTML = '<defs><symbol id="sprite-icon" viewBox="0 0 20 20"><use href="#sprite-shape"/></symbol><g id="sprite-shape"><rect width="20" height="20" fill="red"/></g></defs>'; document.body.append(sprite);
    const registry = createWorkflowRendererRegistry(() => {});
    registry.register('node', 'counter-test', element => { element.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" style="display:block"><use href="#sprite-icon" width="40" height="40" style="color:black"/></svg>'; return { update() {}, dispose() {} }; });
    const graph = { nodes: [{ id: 'counter', label: 'Counter', type: 'counter-test', position: { x: 1200, y: 20 }, width: 200, height: 110 }], edges: [] };
    const capability: WorkflowCanvasCullingCapability = {
      canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
      nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
      customNode: () => ({ revision: () => 1, prepare(_element, restore) { const proxy = document.createElement('button'); proxy.setAttribute('aria-label', 'Counter'); proxy.addEventListener('focus', () => restore()); return { proxy, suspended() {}, resume() {}, abort() {} }; }, snapshotForExport(element) { return { element: element.cloneNode(true) as HTMLElement, dispose() { snapshotDisposals++; } }; } }),
      async stage({ root, detached, connectedCustom, signal }) {
        signal.throwIfAborted(); const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed;left:-10000px;width:500px;height:350px'; document.body.append(frame);
        const child = frame.contentDocument!; child.body.style.cssText = document.body.style.cssText; for (const style of document.head.querySelectorAll('style')) child.head.append(child.importNode(style, true));
        child.body.append(child.importNode(sprite, true)); const rootCopy = child.importNode(root, true) as HTMLElement; child.body.append(rootCopy); const scene = rootCopy.querySelector<HTMLElement>('[data-workflow-scene]')!;
        for (const item of detached) scene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(child.importNode(item.element, true));
        for (const item of connectedCustom ?? []) scene.querySelector(`[data-node-id="${item.id}"]`)!.replaceWith(child.importNode(item.element, true));
        await tick();
        return { scene, dispose() { stageDisposals++; frame.remove(); } };
      },
    };
    const main = document.querySelector<HTMLElement>('#host')!; const second = document.createElement('div'); second.style.cssText = 'width:500px;height:350px'; document.body.append(second);
    baseline = createWorkflowCanvas(main, graph, { renderers: registry, jumps: false }); culled = createWorkflowCanvas(second, graph, { renderers: registry, jumps: false, onlyRenderVisibleElements: true, culling: capability });
    baseline.setViewport({ x: 0, y: 0, zoom: 1 }); culled.setViewport({ x: 0, y: 0, zoom: 1 }); await tick();
    const proxy = !!second.querySelector('[data-workflow-culling-proxy="counter"]');
    const live = main.querySelector('[data-renderer-node] svg')!; const before = live.outerHTML; let markup = ''; await baseline.exportPng({ scale: 1, rasterize: async svg => { markup = svg; return new Blob(['x'], { type: 'image/png' }); } }); const frozen = markup.includes('sprite-icon') && markup.includes('sprite-shape'); const reference = await baseline.exportPng({ scale: 1 }); const staged = await culled.exportPng({ scale: 1 });
    const first = await createImageBitmap(reference), other = await createImageBitmap(staged); const board = document.createElement('canvas'); board.width = first.width; board.height = first.height; const context = board.getContext('2d')!;
    context.drawImage(first, 0, 0); const expected = context.getImageData(0, 0, board.width, board.height).data; context.clearRect(0, 0, board.width, board.height); context.drawImage(other, 0, 0); const actual = context.getImageData(0, 0, board.width, board.height).data;
    let different = 0; let redFirst = 0; let redOther = 0;
    for (let index = 0; index < expected.length; index += 4) {
      if (expected[index]! > 220 && expected[index + 1]! < 30 && expected[index + 2]! < 30) redFirst++;
      if (actual[index]! > 220 && actual[index + 1]! < 30 && actual[index + 2]! < 30) redOther++;
      if (expected[index] !== actual[index] || expected[index + 1] !== actual[index + 1] || expected[index + 2] !== actual[index + 2] || expected[index + 3] !== actual[index + 3]) different++;
    }
    const equalSize = first.width === other.width && first.height === other.height; let dark = 0; for (let index = 0; index < expected.length; index += 4) if (expected[index + 3]! > 0 && expected[index]! < 180 && expected[index + 1]! < 180 && expected[index + 2]! < 180) dark++;
    first.close(); other.close(); result.textContent = JSON.stringify({ proxy, frozen, redFirst, redOther, equalSize, different, dark, sourceUnchanged: before === main.querySelector('[data-renderer-node] svg')!.outerHTML, stageDisposals, snapshotDisposals });
    second.remove(); sprite.remove();
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { baseline?.destroy(); culled?.destroy(); }
})();
