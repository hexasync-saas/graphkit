import { createWorkflowCanvas, createWorkflowRendererRegistry } from '../src/index.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const host = document.querySelector<HTMLElement>('#host')!; const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sprite.setAttribute('width', '0'); sprite.setAttribute('height', '0'); sprite.innerHTML = '<defs><g id="shared-shape"><rect width="40" height="40" fill="currentColor"/></g></defs>'; document.body.append(sprite);
  const registry = createWorkflowRendererRegistry(() => {}); registry.register('node', 'icons', element => { element.innerHTML = '<svg width="90" height="40" style="display:block"><use href="#shared-shape" class="foo" style="color:red"/><use href="#shared-shape" x="50" style="color:blue"/></svg>'; return { update() {}, dispose() {} }; });
  const author = document.createElement('style'); author.textContent = '.foo rect { fill: green; }'; document.head.append(author);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'icons', position: { x: 0, y: 0 }, width: 160, height: 90 }, { id: 'b', label: 'B', position: { x: 260, y: 0 }, width: 160, height: 90 }], edges: [{ id: 'a-b', source: 'a', target: 'b' }] }, { renderers: registry, jumps: false });
  try {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); const source = host.querySelector('[data-renderer-node] svg')!; const before = source.outerHTML; let markup = '';
    const blob = await canvas.exportPng({ scale: 1, rasterize: async (svg, width, height, signal) => { markup = svg; return createBrowserPngRasterizer(document)(svg, width, height, signal); } });
    const bitmap = await createImageBitmap(blob); const board = document.createElement('canvas'); board.width = bitmap.width; board.height = bitmap.height; const ctx = board.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); const pixels = ctx.getImageData(0, 0, board.width, board.height).data; let red = 0, blue = 0;
    for (let i = 0; i < pixels.length; i += 4) { if (pixels[i] === 255 && pixels[i + 1] === 0 && pixels[i + 2] === 0 && pixels[i + 3] === 255) red++; if (pixels[i] === 0 && pixels[i + 1] === 0 && pixels[i + 2] === 255 && pixels[i + 3] === 255) blue++; }
    bitmap.close(); const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    const image = document.createElement('img'); image.src = '/logo.png'; source.parentElement!.append(image); await image.decode(); let mutationRejected = false;
    try { await canvas.exportPng({ resolveImage: async () => { author.sheet!.insertRule('g { fill: green; }'); return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='; } }); } catch (error) { mutationRejected = String(error).includes('source stylesheets changed'); }
    image.remove(); result.textContent = JSON.stringify({ red, blue, sharedOnce: parsed.querySelectorAll('#shared-shape').length === 1, unchanged: source.outerHTML === before, edgePresent: !!host.querySelector('[data-edge-id="a-b"]'), mutationRejected });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { canvas.destroy(); sprite.remove(); author.remove(); }
})();
