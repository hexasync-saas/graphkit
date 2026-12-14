import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
import { createWorkflowCanvas } from '../src/canvas.js';

const mode = document.documentElement.dataset.mode ?? 'gif';
const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAP8AAAAA/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQAZAAAACwAAAAAAQABAAACAkQBACH5BAD0AQAALAAAAAABAAEAAAICTAEAOw==';
const blue = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==';
const red = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
const wide = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAMCAYAAAB4MH11AAAAGklEQVR4nGNgYPj/n7Z41IJRC0YtGLWAIAYAdZY93y9edWAAAAAASUVORK5CYII=';
const densityImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==';
document.body.innerHTML = '<style>body{margin:0}.scene{position:absolute;left:0;top:0;width:80px;height:60px}.scene img{width:40px;height:60px;image-rendering:pixelated}.scene img.only{width:80px}</style><pre id="result" hidden></pre>';
const scene = document.createElement('div'); scene.className = 'scene'; document.body.append(scene);
const first = document.createElement('img'); first.dataset.id = 'first'; first.src = '/animated.gif'; scene.append(first);
const second = document.createElement('img'); second.dataset.id = 'second'; second.src = mode === 'same' ? '/animated.gif' : gif; scene.append(second);
if (mode === 'density' || mode === 'density-resize') { second.remove(); first.removeAttribute('src'); first.srcset = '/density.png 2x'; first.className = 'only'; }
if (mode === 'css') { second.remove(); first.style.content = `url("${blue}")`; first.className = 'only'; }
const result = document.querySelector<HTMLElement>('#result')!;
(globalThis as typeof globalThis & { runSnapshot: () => Promise<void> }).runSnapshot = async () => {
  try {
    await Promise.all([...scene.querySelectorAll('img')].map(image => image.decode().catch(() => {})));
    const calls: string[] = []; let fetches = 0; const controller = new AbortController(); let start!: () => void;
    const started = new Promise<void>(resolve => { start = resolve; });
    const pending = captureWorkflowScene(scene, {
      bounds: { x: 0, y: 0, width: 80, height: 60 }, measureClone: { width: 80, height: 60, selectors: [] }, signal: controller.signal,
      resolveImage: async () => { fetches++; return blue; },
      resolveImageSnapshot: async (element, context) => {
        calls.push(`${element.dataset.id}:${context.currentSrc.startsWith('data:') ? 'data' : 'url'}`);
        if (mode === 'abort') { start(); return new Promise<string>(() => {}); }
        if (mode === 'source-change') element.src = '/other.gif';
        if (mode === 'fallback') return undefined;
        if (mode === 'ratio') return wide;
        if (mode === 'density-resize') await new Promise<void>(resolve => { (globalThis as typeof globalThis & { releaseSnapshot: () => void }).releaseSnapshot = resolve; });
        if (mode === 'density' || mode === 'density-resize') return densityImage;
        return mode === 'same' && element === first ? red : blue;
      },
    });
    if (mode === 'abort') { await started; controller.abort(new Error('cancelled')); }
    let capture;
    try { capture = await pending; } catch (error) {
      if ((mode === 'abort' && String(error).includes('cancelled')) || (mode === 'ratio' && String(error).includes('intrinsic dimensions')) || (mode === 'source-change' && String(error).includes('Image snapshot source changed'))) {
        result.textContent = JSON.stringify({ rejected: true, clean: !document.querySelector('iframe'), calls }); return;
      }
      throw error;
    }
    if (['abort', 'ratio', 'source-change'].includes(mode)) throw new Error('Expected capture to reject.');
    if (mode === 'fallback') { result.textContent = JSON.stringify({ calls, fetches, embedded: capture.sceneSvg.includes('data:image/gif') }); return; }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60">${capture.sceneSvg}</svg>`;
    const raster = new Image(); raster.src = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 80, 60));
    Object.assign(raster.style, { position: 'absolute', left: '300px', top: '0px' }); document.body.append(raster); await raster.decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    result.textContent = JSON.stringify({ calls, fetches, density: capture.sceneSvg.includes(' 2x') });
  } catch (error) { result.textContent = 'error ' + String(error); }
};
(globalThis as typeof globalThis & { ready: boolean }).ready = true;
