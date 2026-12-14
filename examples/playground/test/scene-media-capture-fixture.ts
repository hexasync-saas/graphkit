import { captureWorkflowScene } from '../../../packages/graphkit/src/scene-snapshot.js';
import { exportWorkflowPng, createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../../../packages/graphkit/src/index.js';

async function verify() {
  const pixel = (color: string) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 2; const context = canvas.getContext('2d')!; context.fillStyle = color; context.fillRect(0, 0, 2, 2); return canvas.toDataURL('image/png'); };
  const red = pixel('#ff0000'); const yellow = pixel('#ffff00'); const green = pixel('#00ff00'); const blue = pixel('#0000ff');
  const theme = document.createElement('style'); theme.textContent = '.capture-pseudo::before { content:""; display:block; width:40px; height:40px; background:#00ffff; } .capture-pseudo::after{content:"";position:absolute;left:300px;top:0;width:40px;height:40px;background:#ff00ff;transform:rotate(15deg)} .pseudo-image::before{content:url(https://example.invalid/pseudo.png);position:absolute;left:500px;top:0;width:40px;height:40px}'; document.head.append(theme);
  const scene = document.createElement('div'); scene.style.cssText = 'position:relative;width:200px;height:40px';
  const bg = document.createElement('div'); bg.style.cssText = 'position:absolute;left:0;top:0;width:40px;height:40px;background-image:linear-gradient(transparent,transparent),url("https://example.invalid/capture.png");background-size:cover'; scene.append(bg);
  const pseudo = document.createElement('div'); pseudo.className = 'capture-pseudo'; pseudo.style.cssText = 'position:absolute;left:50px;top:0;width:40px;height:40px'; scene.append(pseudo); const pseudoImage = document.createElement('div'); pseudoImage.className = 'pseudo-image'; pseudoImage.style.position = 'absolute'; scene.append(pseudoImage);
  const video = document.createElement('video'); video.style.cssText = 'position:absolute;left:100px;top:0;width:40px;height:40px'; scene.append(video);
  const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute;left:150px;top:0;width:40px;height:40px;border:0'; scene.append(frame); document.body.append(scene);
  const live = scene.outerHTML; const resolvedImages: string[] = []; const resolvedMedia: string[] = []; let mutations = 0;
  const observer = new MutationObserver(records => { mutations += records.length; }); observer.observe(scene, { subtree: true, attributes: true, childList: true, characterData: true });
  const snapshot = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 200, height: 40 }, measureClone: { width: 200, height: 40, selectors: ['div', 'img'] }, resolveImage: async url => { resolvedImages.push(url); return url.endsWith('/pseudo.png') ? yellow : red; }, resolveMediaSnapshot: async (element, context) => { if (element !== (context.kind === 'video' ? video : frame)) throw new Error('Wrong media source.'); resolvedMedia.push(context.kind); return context.kind === 'video' ? green : blue; } });
  const png = await exportWorkflowPng({ nodes: [{ id: 'a', label: '', x: 0, y: 0, width: 200, height: 40 }], edges: [], sceneSvg: snapshot.sceneSvg, extraBounds: snapshot.extraBounds, theme: { background: 'transparent', nodeFill: '', nodeBorder: '', nodeText: '', edge: '', font: '' } }, { scale: 1, rasterize: createBrowserPngRasterizer(document) });
  const image = await createImageBitmap(png); const bitmap = document.createElement('canvas'); bitmap.width = image.width; bitmap.height = image.height; const context = bitmap.getContext('2d')!; context.drawImage(image, 0, 0); const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
  const counts = { red: 0, cyan: 0, green: 0, blue: 0, magenta: 0, yellow: 0 }; for (let i = 0; i < pixels.length; i += 4) { const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!; if (r > 240 && g < 15 && b < 15) counts.red++; if (r < 15 && g > 240 && b > 240) counts.cyan++; if (r < 15 && g > 240 && b < 15) counts.green++; if (r < 15 && g < 15 && b > 240) counts.blue++; if (r > 240 && g < 15 && b > 240) counts.magenta++; if (r > 240 && g > 240 && b < 15) counts.yellow++; }
  mutations += observer.takeRecords().length; observer.disconnect(); const unchanged = scene.outerHTML === live; const iframeCount = document.querySelectorAll('iframe').length; const pseudoStyle = getComputedStyle(pseudoImage, '::before'); const pseudoWidth = pseudoStyle.width, pseudoHeight = pseudoStyle.height; scene.remove(); theme.remove();
  return { counts, resolvedImages, resolvedMedia, mutations, unchanged, iframeCount, bounds: snapshot.extraBounds, pseudoWidth, pseudoHeight };
}
async function verifyCanvas() {
  const pixel = (color: string) => { const c = document.createElement('canvas'); c.width = c.height = 2; const ctx = c.getContext('2d')!; ctx.fillStyle = color; ctx.fillRect(0, 0, 2, 2); return c.toDataURL('image/png'); };
  const red = pixel('#ff0000'), yellow = pixel('#ffff00'), green = pixel('#00ff00'), blue = pixel('#0000ff'); const theme = document.createElement('style'); theme.textContent = '.canvas-pseudo::before{content:"";display:block;width:40px;height:40px;background:#00ffff} .canvas-pseudo::after{content:"";position:absolute;left:300px;top:0;width:40px;height:40px;background:#ff00ff;transform:rotate(15deg)} .pseudo-image::before{content:url(https://example.invalid/pseudo.png);position:absolute;left:500px;top:0;width:40px;height:40px}'; document.head.append(theme);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { throw failure.error; });
  registry.register('node', 'media', container => {
    const scene = document.createElement('div'); scene.style.cssText = 'position:relative;width:200px;height:40px';
    const bg = document.createElement('div'); bg.style.cssText = 'position:absolute;left:0;top:0;width:40px;height:40px;background-image:linear-gradient(transparent,transparent),url("https://example.invalid/capture.png");background-size:cover'; scene.append(bg);
    const pseudo = document.createElement('div'); pseudo.className = 'canvas-pseudo'; pseudo.style.cssText = 'position:absolute;left:50px;top:0;width:40px;height:40px'; scene.append(pseudo); const pseudoImage = document.createElement('div'); pseudoImage.className = 'pseudo-image'; pseudoImage.style.position = 'absolute'; scene.append(pseudoImage);
    const video = document.createElement('video'); video.style.cssText = 'position:absolute;left:100px;top:0;width:40px;height:40px'; scene.append(video);
    const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute;left:150px;top:0;width:40px;height:40px;border:0'; scene.append(frame); container.append(scene);
    return { update() {}, dispose() {} };
  });
  const host = document.querySelector<HTMLElement>('#canvas')!; const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'media', width: 220, height: 50, position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry, jumps: false });
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!; const before = scene.outerHTML; let mutations = 0; const observer = new MutationObserver(records => { mutations += records.length; }); observer.observe(scene, { subtree: true, childList: true, attributes: true, characterData: true });
  const media: string[] = []; const images: string[] = []; const png = await canvas.exportPng({ scale: 1, resolveImage: async url => { images.push(url); return url.endsWith('/pseudo.png') ? yellow : red; }, resolveMediaSnapshot: async (_element, context) => { media.push(context.kind); return context.kind === 'video' ? green : blue; } });
  const image = await createImageBitmap(png); const bitmap = document.createElement('canvas'); bitmap.width = image.width; bitmap.height = image.height; const ctx = bitmap.getContext('2d')!; ctx.drawImage(image, 0, 0); const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
  const counts = { red: 0, cyan: 0, green: 0, blue: 0, magenta: 0, yellow: 0 }; for (let i = 0; i < pixels.length; i += 4) { const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!; if (r > 240 && g < 15 && b < 15) counts.red++; if (r < 15 && g > 240 && b > 240) counts.cyan++; if (r < 15 && g > 240 && b < 15) counts.green++; if (r < 15 && g < 15 && b > 240) counts.blue++; if (r > 240 && g < 15 && b > 240) counts.magenta++; if (r > 240 && g > 240 && b < 15) counts.yellow++; }
  mutations += observer.takeRecords().length; observer.disconnect(); const unchanged = scene.outerHTML === before; const frames = document.querySelectorAll('iframe').length; canvas.destroy(); theme.remove(); return { counts, images, media, mutations, unchanged, frames };
}
async function verifyForms() {
  const scene = document.createElement('div'); scene.style.cssText = 'position:relative;width:220px;height:70px;background:white';
  const input = document.createElement('input'); input.value = 'INITIAL'; input.setAttribute('value', 'INITIAL'); input.style.cssText = 'width:180px;height:40px;font:24px sans-serif;color:black;background:white'; scene.append(input); document.body.append(scene);
  const pixels = async (value: string) => {
    input.value = value;
    const snapshot = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 220, height: 70 }, measureClone: { width: 220, height: 70, selectors: ['input'] } });
    const png = await exportWorkflowPng({ nodes: [{ id: 'a', label: '', x: 0, y: 0, width: 220, height: 70 }], edges: [], sceneSvg: snapshot.sceneSvg, extraBounds: snapshot.extraBounds, theme: { background: 'transparent', nodeFill: '', nodeBorder: '', nodeText: '', edge: '', font: '' } }, { scale: 1, rasterize: createBrowserPngRasterizer(document) });
    const bitmap = await createImageBitmap(png); const surface = document.createElement('canvas'); surface.width = bitmap.width; surface.height = bitmap.height; const ctx = surface.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); return ctx.getImageData(0, 0, surface.width, surface.height).data;
  };
  try { const first = await pixels('MMMMMMMM'); const second = await pixels('iiiiiiii'); let changed = 0; for (let i = 0; i < first.length; i++) if (first[i] !== second[i]) changed++; return { changed, current: input.value }; } finally { scene.remove(); }
}
Object.assign(window, { sceneMediaCapture: { verify, verifyCanvas, verifyForms } });
