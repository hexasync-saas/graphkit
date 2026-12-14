import { createBrowserPngRasterizer, createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasCullingCapability } from '../src/index.js';

const host = document.querySelector<HTMLElement>('#host')!;
const culled = location.search.includes('culled');
if (location.search.includes('styled')) { const style = document.createElement('style'); style.textContent = '[data-native-form-example]{border:3px solid blue!important}'; document.head.append(style); }
const culling: WorkflowCanvasCullingCapability = {
  canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
  customNode: () => ({ revision: () => 1, prepare() { const proxy = document.createElement('div'); proxy.tabIndex = 0; return { proxy, suspended() {}, resume() {}, abort() {} }; }, snapshotForExport(element) { return { element: element.cloneNode(true) as HTMLElement, dispose() {} }; } }),
  nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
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
host.style.background = 'white';
const renderers = createWorkflowRendererRegistry(() => {});
renderers.register('node', 'form', container => { const input = document.createElement('input'); input.type = 'text'; input.value = 'Example'; input.dataset.nativeFormExample = ''; input.style.cssText = 'position:absolute;left:10px;top:10px'; container.append(input); return { update() {}, dispose() {} }; });
const canvas = createWorkflowCanvas(host, { nodes: [{ id:'n', label:'', type:'form', position:{x:culled ? 1200 : 0,y:0}, width:250,height:200 }], edges:[] }, { jumps:false, renderers, ...(culled ? { onlyRenderVisibleElements:true, culling } : {}) });
canvas.setViewport({ x:0, y:0, zoom:1 });
const input = host.querySelector<HTMLInputElement>('[data-native-form-example]')!;
const before = input.getAttribute('style');
void (async () => {
  await new Promise(resolve => setTimeout(resolve, 400));
  const proxies = host.querySelectorAll('[data-workflow-culling-proxy]').length;
  const baseline = await canvas.exportPng({ scale:1 });
  const rasterize = createBrowserPngRasterizer(document);
  const projected = await canvas.exportPng({ scale:1, rasterize: async (svg, width, height, signal) => {
    signal?.throwIfAborted();
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const controls = parsed.querySelectorAll<HTMLInputElement>('[data-native-form-example]');
    if (controls.length !== 1) throw new Error('Expected one attested form control.');
    const copy = controls[0]!;
    for (const name of Array.from(copy.style)) if (name.startsWith('background') || name.startsWith('border')) copy.style.removeProperty(name);
    return rasterize(new XMLSerializer().serializeToString(parsed), width, height, signal);
  } });
  if (culled) { canvas.setViewport({ x:-1200,y:0,zoom:1 }); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }
  const display = async (blob: Blob, left: number) => { const image = new Image(); image.src = URL.createObjectURL(blob); image.style.cssText = `position:absolute;left:${left}px;top:-40px`; document.body.append(image); await image.decode(); };
  await display(projected, 260); await display(baseline, 560);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  document.querySelector('#result')!.textContent = JSON.stringify({ proxies, before, after: input.getAttribute('style') });
})().catch(error => { document.querySelector('#result')!.textContent = `error ${String(error)}`; });
