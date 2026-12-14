import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const mode = document.documentElement.dataset.mode ?? 'sharp';
document.body.innerHTML = '<style>body{margin:0}.scene{position:absolute;left:0;top:0;width:80px;height:60px;overflow:visible}.box{position:absolute;left:55px;top:20px;width:20px;height:20px;background:blue}</style><pre id="result" hidden></pre>';
void (async () => {
  const scene = document.createElement('div'); scene.className = 'scene';
  const box = document.createElement('div'); box.className = 'box';
  box.style.boxShadow = mode === 'inset' ? 'inset 0 0 4px red' : ['blur', 'clipped', 'clip-escape', 'clip-margin', 'resolver', 'abort'].includes(mode) ? '25px 0 4px red' : mode === 'spread' ? '25px 0 0 3px red' : '25px 0 0 red';
  if (mode === 'transform') box.style.transform = 'scale(1.0000004)';
  if (mode === 'csszoom') box.style.setProperty('zoom', '1.0000004');
  if (mode === 'clipped' || mode === 'clip-escape' || mode === 'clip-margin') {
    const clip = document.createElement('div'); clip.style.cssText = 'position:absolute;left:40px;top:10px;width:70px;height:40px;overflow:hidden';
    if (mode === 'clip-escape') clip.style.position = 'static';
    if (mode === 'clip-margin') { clip.style.overflow = 'clip'; clip.style.setProperty('overflow-clip-margin', '5px'); }
    box.style.left = '15px'; box.style.top = '10px'; clip.append(box); scene.append(clip);
  } else scene.append(box);
  document.body.append(scene);
  try {
    if (mode === 'abort') {
      const controller = new AbortController(); let ready!: () => void; const started = new Promise<void>(resolve => { ready = resolve; });
      const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 80, height: 60 }, measureClone: { width: 80, height: 60, selectors: ['.box'] }, signal: controller.signal, resolveAncestorInkBounds: () => { ready(); return new Promise(() => {}); } });
      await started; controller.abort(new Error('cancelled')); let error = '';
      try { await pending; } catch (failure) { error = String(failure); }
      if (!error.includes('cancelled') || document.querySelector('iframe')) throw new Error('Abort failed to clean up the measurement document.');
      document.querySelector('#result')!.textContent = JSON.stringify({ rejected: true }); return;
    }
    const capture = await captureWorkflowScene(scene, {
      bounds: { x: 0, y: 0, width: 80, height: 60 }, measureClone: { width: 80, height: 60, selectors: ['.box'] },
      ...(mode === 'resolver' ? { resolveAncestorInkBounds: () => ({ x: 0, y: 0, width: 140, height: 80 }) } : {}),
    });
    if (['blur', 'transform', 'csszoom', 'clip-escape', 'clip-margin'].includes(mode)) throw new Error('Expected unsupported effect to reject.');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="80">${capture.sceneSvg}</svg>`;
    const image = new Image(); image.src = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 140, 80));
    Object.assign(image.style, { position: 'absolute', left: '300px', top: '0px' }); document.body.append(image); await image.decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.querySelector('#result')!.textContent = JSON.stringify({ bounds: capture.extraBounds });
  } catch (error) {
    if (['blur', 'transform', 'csszoom', 'clip-escape', 'clip-margin'].includes(mode) && String(error).includes('Cannot measure a box shadow')) { document.querySelector('#result')!.textContent = JSON.stringify({ rejected: true }); return; }
    throw error;
  }
})().catch(error => { document.querySelector('#result')!.textContent = 'error ' + String(error); });
