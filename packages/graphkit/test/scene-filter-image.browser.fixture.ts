import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';

const mode = document.documentElement.dataset.mode ?? 'default';
document.body.innerHTML = '<pre id="result" hidden></pre>';
document.body.style.margin = '0';
void (async () => {
  const scene = document.createElement('div');
  scene.style.cssText = 'position:absolute;left:0;top:0;width:80px;height:60px;overflow:visible';
  const image = document.createElement('img');
  const source = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="20"><rect width="100" height="20" fill="blue"/></svg>';
  image.src = `data:image/svg+xml,${encodeURIComponent(source)}`;
  image.style.cssText = 'position:absolute;left:55px;top:20px;width:20px;height:20px;filter:drop-shadow(30px 0 0 red)';
  if (mode === 'srcset') { const alternate = source.replace('blue', 'green'); image.srcset = `${image.src} 1x, data:image/svg+xml,${encodeURIComponent(alternate)} 2x`; }
  if (mode === 'clip') image.style.cssText += ';object-fit:none;object-position:left;overflow:clip';
  if (mode === 'contain') image.style.cssText += ';object-fit:contain;object-position:100% 0%;overflow:visible';
  if (mode === 'scale-down') image.style.cssText += ';object-fit:scale-down;object-position:0% 100%;overflow:visible';
  if (mode === 'fill') image.style.cssText += ';object-fit:fill;object-position:20% 80%;overflow:visible';
  if (mode === 'cover') image.style.cssText += ';object-fit:cover;object-position:50% 50%;overflow:visible';
  if (mode === 'none') image.style.cssText += ';object-fit:none;object-position:left;overflow:visible';
  if (mode === 'outside') image.style.cssText += ';object-fit:contain;object-position:120% 0%;overflow:visible';
  if (mode === 'replacement') image.style.content = `url("${image.src}")`;
  if (mode === 'empty') image.removeAttribute('src');
  scene.append(image); document.body.append(scene); if (mode !== 'empty') await image.decode();
  const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 80, height: 60 }, measureClone: { width: 80, height: 60, selectors: ['img'] } });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80">${capture.sceneSvg}</svg>`;
  const rendered = new Image(); const url = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 200, 80));
  rendered.src = url; Object.assign(rendered.style, { position: 'absolute', left: '300px', top: '0px' }); document.body.append(rendered); await rendered.decode();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  document.querySelector('#result')!.textContent = JSON.stringify({ bounds: capture.extraBounds });
})().catch(error => { document.querySelector('#result')!.textContent = `error ${String(error)}`; });
