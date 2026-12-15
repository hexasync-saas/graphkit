import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const mode = new URLSearchParams(location.search).get('mode') ?? 'webgl';
const scene = document.createElement('div'); scene.style.cssText = 'position:fixed;left:0;top:0;width:120px;height:60px;display:flex'; document.body.append(scene);
const first = document.createElement('canvas'); first.width = first.height = 60; first.dataset.id = 'first'; scene.append(first);
const webgl = first.getContext('webgl', { preserveDrawingBuffer: false }); if (!webgl) throw new Error('WebGL unavailable');
webgl.clearColor(1, 0, 0, 1); webgl.clear(webgl.COLOR_BUFFER_BIT); const saved = first.toDataURL('image/png');
const second = document.createElement('canvas'); second.width = second.height = 60; second.dataset.id = 'second'; scene.append(second);
const ctx = second.getContext('2d')!; ctx.fillStyle = 'blue'; ctx.fillRect(0, 0, 60, 60);
const calls: string[] = [];
const controller = new AbortController();
const resolve = async (element: HTMLCanvasElement, context: { signal?: AbortSignal }) => {
  calls.push(element.dataset.id ?? '');
  if (mode === 'abort') { controller.abort(new Error('capture aborted')); return new Promise<string>(() => {}); }
  if (mode === 'source') { element.width = 61; return undefined; }
  if (mode === 'invalid') return 'https://example.invalid/image.png';
  if (mode === 'size') { const c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL(); }
  if (element === first) { ctx.fillStyle = 'yellow'; ctx.fillRect(0, 0, 60, 60); await Promise.resolve(); return saved; }
  return undefined;
};
Object.assign(window, { fixture: true, runSnapshot: async () => {
  try {
    const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 120, height: 60 }, signal: controller.signal, resolveCanvasSnapshot: resolve });
    if (['abort','source','invalid','size'].includes(mode)) return { error: 'expected rejection', calls };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60">${result.sceneSvg}</svg>`;
    const blob = await createBrowserPngRasterizer(document)(svg, 120, 60); const img = new Image(); const url = URL.createObjectURL(blob); img.src = url; await img.decode();
    const output = document.createElement('canvas'); output.width = 120; output.height = 60; const outputCtx = output.getContext('2d')!; outputCtx.drawImage(img, 0, 0);
    const pixels = [[30,30],[90,30]].map(([x,y]) => [...outputCtx.getImageData(x!, y!, 1, 1).data]); URL.revokeObjectURL(url);
    return { pixels, calls };
  } catch (error) { return { error: String(error), calls }; }
} });
