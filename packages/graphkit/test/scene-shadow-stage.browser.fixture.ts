import { createWorkflowCanvas } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';

const host = document.querySelector<HTMLElement>('#host')!; const result = document.querySelector<HTMLElement>('#result')!;
const mode = document.documentElement.dataset.mode ?? 'connected'; const culled = mode === 'culled';
let image!: HTMLImageElement; let stageImage!: HTMLImageElement; let useShadow = true; let revision = 0; let stageDisposed = 0; let snapshotDisposed = 0;
const abort = new AbortController();
const html = '<div><img style="visibility:hidden;width:40px;height:20px" src="/missing.png"><span>Fallback</span><span data-node-id="g">text</span><button data-group-toggle="host-only" style="width:24px;height:20px;padding:0;border:0;font:12px sans-serif">H</button><svg width="20" height="10"><path data-host-edge data-edge-id="e" d="M0 5 L20 5" style="stroke:rgb(128, 0, 128);stroke-width:2"/></svg><span data-selection-overlay data-edge-control data-node-rotation-control data-node-rotation-sizing-probe>Host overlay</span><span data-workflow-clipped-control="host"><span data-resize-line="e">kept</span></span></div>';
const renderers = createWorkflowRendererRegistry(() => {});
renderers.register('node', 'shadow-image', element => {
  const wrapper = document.createElement('div'); wrapper.style.cssText = 'width:120px;height:40px;overflow:hidden'; element.append(wrapper);
  const shadow = wrapper.attachShadow({ mode: 'open' }); shadow.innerHTML = html; image = shadow.querySelector('img')!;
  return { update() {}, dispose() {} };
});
const culling = {
  canCapture: () => true, canStageCustomScene: () => true, revision: () => revision, subscribeInvalidation: () => () => {},
  nodeBounds: (node: { position: { x: number; y: number }; width?: number; height?: number }) => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
  customNode: () => ({ revision: () => 1, prepare: (_element: HTMLElement, restore: () => void) => { const proxy = document.createElement('button'); proxy.addEventListener('focus', restore); return { proxy, suspended() {}, resume() {}, abort() {} }; }, snapshotForExport: (element: HTMLElement) => ({ element: element.cloneNode(true) as HTMLElement, dispose() { snapshotDisposed++; } }) }),
  async stage({ scene, connectedCustom, detached }: { scene: HTMLElement; connectedCustom: { id: string; element: HTMLElement }[]; detached: { id: string; element: HTMLElement }[] }) {
    const iframe = document.createElement('iframe'); document.body.append(iframe); const doc = iframe.contentDocument!; const staged = doc.importNode(scene, true) as HTMLElement; doc.body.append(staged);
    for (const item of [...connectedCustom, ...detached]) {
      const node = doc.importNode(item.element, true) as HTMLElement;
      (staged.querySelector(`[data-workflow-culling-proxy="${item.id}"]`) ?? staged.querySelector(`[data-node-id="${item.id}"]`))!.replaceWith(node);
      const wrapper = node.querySelector<HTMLElement>('[data-renderer-node] > div')!; const container = useShadow ? wrapper.attachShadow({ mode: 'open' }) : wrapper;
      container.innerHTML = html; stageImage = container.querySelector('img')!; await stageImage.decode().catch(() => {});
      if (mode === 'source-change') wrapper.style.backgroundImage = 'url(/logo.png)';
    }
    if (mode === 'unowned') { const extra = doc.createElement('div'); staged.append(extra); extra.attachShadow({ mode: 'open' }).innerHTML = '<span>Uncertified</span>'; }
    if (mode === 'stale') revision++;
    if (mode === 'abort') { setTimeout(() => abort.abort(), 0); await new Promise(resolve => setTimeout(resolve, 100)); }
    return { scene: staged, dispose() { stageDisposed++; iframe.remove(); } };
  },
};
const nodes = culled ? [{ id: 'a', label: 'A', type: 'shadow-image', position: { x: 2000, y: 0 }, width: 140, height: 80 }] : [{ id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 300, height: 160, group: { expanded: true }, selected: true }, { id: 'a', label: 'A', type: 'shadow-image', parentId: 'g', position: { x: 30, y: 60 }, width: 140, height: 80 }];
const canvas = createWorkflowCanvas(host, { nodes, edges: culled ? [] : [{id:'e',source:'g',target:'a'}] }, { renderers, culling, jumps: false, onlyRenderVisibleElements: culled });
void (async () => {
  try {
    await image.decode().catch(() => {}); if (culled) { canvas.setViewport({ x: 0, y: 0, zoom: 1 }); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }
    const proxy = !!host.querySelector('[data-workflow-culling-proxy]'); const before = [image.offsetWidth, image.offsetHeight];
    let svg = ''; const rasterize = createBrowserPngRasterizer(document);
    const png = await canvas.exportPng({ signal: abort.signal, rasterize: (value, width, height, signal) => { svg = value; return rasterize(value, width, height, signal); }, ...(mode === 'source-change' ? { resolveImage: async () => { stageImage.style.visibility = 'visible'; return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='; } } : {}) });
    useShadow = false; const baseline = await canvas.exportPng(); const a = await createImageBitmap(png); const b = await createImageBitmap(baseline);
    const board = document.createElement('canvas'); board.width = Math.max(a.width, b.width); board.height = Math.max(a.height, b.height); const context = board.getContext('2d')!;
    context.drawImage(a, 0, 0); const x = context.getImageData(0, 0, board.width, board.height).data; context.clearRect(0, 0, board.width, board.height); context.drawImage(b, 0, 0); const y = context.getImageData(0, 0, board.width, board.height).data;
    let diff = 0; for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2] || x[i + 3] !== y[i + 3]) diff++;
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const hostPath = parsed.querySelector<SVGPathElement>('[data-host-edge]'); const hostStroke = hostPath?.style.stroke;
    const hostContent = (culled || hostStroke === 'rgb(128, 0, 128)') && !!parsed.querySelector('[data-selection-overlay][data-edge-control][data-node-rotation-sizing-probe]') && !!parsed.querySelector('[data-group-toggle="host-only"]') && !!parsed.querySelector('[data-workflow-clipped-control="host"] [data-resize-line="e"]') && !!parsed.querySelector('[data-node-id="a"] [data-node-id="g"]');
    result.textContent = JSON.stringify({ size: png.size, before, after: [image.offsetWidth, image.offsetHeight], src: image.getAttribute('src'), diff, dims: [a.width, a.height, b.width, b.height], proxy, hostContent }); a.close(); b.close();
  } catch (error) { if (mode === 'abort') await new Promise(resolve => setTimeout(resolve, 200)); result.textContent = JSON.stringify({ error: String(error), stageDisposed, snapshotDisposed, iframes: document.querySelectorAll('iframe').length }); }
  finally { canvas.destroy(); }
})();
