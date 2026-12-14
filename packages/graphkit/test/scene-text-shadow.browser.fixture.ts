import { markWorkflowCanvasCapture } from '../src/scene-canvas-capability.js';
import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const mode = document.documentElement.dataset.mode ?? 'rounded';
document.body.innerHTML = '<style>body{margin:0}.scene{position:absolute;left:0;top:0;width:80px;height:60px;overflow:visible}.clip{position:absolute;left:40px;top:10px;width:70px;height:40px;overflow:hidden;border-radius:12px;padding:0}.box{position:static;width:20px;margin:10px 0 0 15px;color:blue;font:20px sans-serif;text-shadow:30px 0 4px red}</style><pre id="result" hidden></pre>';
void (async () => {
  if (mode === 'resolver-late-pseudo') (document.querySelector('style')!.sheet as CSSStyleSheet).insertRule('.box::before { content: "x" }');
  const scene = document.createElement('div'); scene.className = 'scene';
  if (['unbounded', 'resolved', 'resolver-mutation', 'resolver-reject', 'resolver-unsupported', 'resolver-cssom', 'resolver-abort', 'resolver-late-pseudo', 'canvas-style', 'canvas-style-mutation', 'canvas-root-style'].includes(mode)) scene.innerHTML = '<div class="box" style="position:absolute;left:55px;top:20px;margin:0">H</div>';
  else scene.innerHTML = '<div class="clip"><div class="box">H</div></div>';
  const clip = scene.querySelector<HTMLElement>('.clip'); const box = scene.querySelector<HTMLElement>('.box')!;
  if (mode === 'clip-path') { clip!.style.overflow = 'visible'; clip!.style.clipPath = 'inset(0 round 12px)'; }
  if (mode === 'inherited') { clip!.style.textShadow = '30px 0 4px red'; box.style.textShadow = 'inherit'; box.innerHTML = '<span>H</span>'; }
  if (mode === 'hidden-visible') { box.style.visibility = 'hidden'; box.innerHTML = '<span style="visibility:visible">H</span>'; }
  if (mode === 'replaced') box.style.content = 'linear-gradient(blue,blue)';
  if (mode === 'cssom-add') box.style.textShadow = 'none';
  if (mode === 'head-clip') { clip!.style.overflow = 'visible'; box.style.textShadow = '300px 0 4px red'; }
  if (mode === 'cssom' || mode === 'cssom-add') { if (mode === 'cssom') box.style.textShadow = '300px 0 4px red'; const other = document.createElement('div'); other.style.cssText = 'box-shadow:0 0 4px red;width:10px;height:10px'; scene.append(other); }
  document.body.append(scene); const abort = new AbortController(); let sheet: CSSStyleSheet | undefined;
  try {
    const captureOptions = {
      signal: abort.signal, bounds: { x: 0, y: 0, width: 80, height: 60 }, measureClone: { width: 80, height: 60, selectors: ['.box'] },
      ...(['resolved', 'resolver-mutation', 'resolver-reject', 'resolver-unsupported', 'resolver-cssom', 'resolver-abort', 'resolver-late-pseudo', 'canvas-style', 'canvas-style-mutation', 'canvas-root-style'].includes(mode) ? {
        resolveTextShadowBounds: async (element: Element) => {
          if (mode === 'resolver-mutation') element.textContent = 'changed';
          if (mode === 'resolver-reject') throw new Error('host rejected text shadow');
          if (mode === 'resolver-cssom') (document.querySelector('style')!.sheet as CSSStyleSheet).insertRule('.box { text-shadow: 300px 0 4px red !important }');
          if (mode === 'canvas-style-mutation') sheet!.insertRule('.box { color: red }');
          if (mode === 'resolver-abort') { abort.abort('host cancelled'); return new Promise<never>(() => {}); }
          return { x: 40, y: 10, width: 70, height: 40 };
        },
      } : {}),
      ...(mode === 'resolver-late-pseudo' ? { resolvePseudoBounds: async () => { (document.querySelector('style')!.sheet as CSSStyleSheet).insertRule('.box { text-shadow: 300px 0 4px red !important }'); return { x: 0, y: 0, width: 10, height: 10 }; } } : {}),
      ...(['canvas-style', 'canvas-style-mutation', 'canvas-root-style'].includes(mode) ? { prepareMeasuredClone: (clone: HTMLElement) => { const style = clone.ownerDocument.createElement('style'); style.textContent = mode === 'canvas-root-style' ? '.scene { transform: translateX(30px) !important }' : '.box { color: blue }'; clone.append(style); sheet = style.sheet!; } } : {}),
      ...(mode === 'resolver-unsupported' ? { prepareMeasuredClone: (clone: HTMLElement) => { const style = clone.ownerDocument.createElement('style'); style.textContent = '.unused { color: red }'; clone.append(style); } } : {}),
      ...(mode === 'api-missing' ? { prepareMeasuredClone: (clone: HTMLElement) => { Object.defineProperty(clone.ownerDocument, 'getAnimations', { value: undefined }); } } : {}),
      ...(['styled', 'styled-disabled', 'styled-media'].includes(mode) ? { prepareMeasuredClone: (clone: HTMLElement) => {
        const style = clone.ownerDocument.createElement('style'); style.textContent = '.unused { color: red }'; clone.append(style);
        if (mode === 'styled-disabled') style.sheet!.disabled = true;
        if (mode === 'styled-media') style.sheet!.media.mediaText = 'not all';
      } } : {}),
    };
    if (mode.startsWith('canvas-')) markWorkflowCanvasCapture(captureOptions);
    const capture = await captureWorkflowScene(scene, captureOptions);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="80">${capture.sceneSvg}</svg>`;
    const image = new Image(); image.src = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 140, 80));
    Object.assign(image.style, { position: 'absolute', left: '300px', top: '0px' }); document.body.append(image); await image.decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.querySelector('#result')!.textContent = JSON.stringify({ bounds: capture.extraBounds });
  } catch (error) {
    document.querySelector('#result')!.textContent = ['resolver-mutation', 'resolver-reject', 'resolver-unsupported', 'resolver-cssom', 'resolver-abort', 'resolver-late-pseudo', 'canvas-style', 'canvas-style-mutation', 'canvas-root-style'].includes(mode) ? JSON.stringify({ error: String(error) }) : 'error ' + String(error);
  }
})();
