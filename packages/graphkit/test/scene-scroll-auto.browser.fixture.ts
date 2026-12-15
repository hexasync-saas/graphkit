import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';

document.body.innerHTML = '<pre id="result" hidden></pre>';
const mode = document.documentElement.dataset.mode ?? '50';
const horizontal = !mode.startsWith('fit') && (mode.includes('horizontal') || mode.includes('both'));
const vertical = !horizontal || mode.includes('both');
const overflow = mode.includes('always') ? 'scroll' : 'auto';
const direction = mode.includes('rtl') ? 'rtl' : 'ltr';
const scene = document.createElement('div');
scene.style.cssText = 'position:absolute;top:0;left:0;width:140px;height:80px;background:white';
scene.innerHTML = `<div id="box" style="height:60px;width:100px;overflow-x:${horizontal ? overflow : 'hidden'};overflow-y:${vertical ? overflow : 'hidden'};${mode.includes('visible') ? '' : 'scrollbar-width:none;'}direction:${direction};isolation:isolate;background:white;color:black;font:14px sans-serif"><div style="width:${horizontal ? 300 : 100}px;height:${vertical ? 300 : 60}px;background:repeating-linear-gradient(0deg,transparent 0 20px,#afa 20px 40px),repeating-linear-gradient(90deg,#faa 0 40px,#aaf 40px 80px)">one<br>two<br>three<br>four<br>five<br>six</div></div>`;
// `fit*` modes: default (visible) scrollbars with a horizontal `auto` axis
// whose content fits or overflows by a fraction, scrolled vertically.
if (mode.startsWith('fit')) {
  const childWidth = mode.includes('overflow') ? 101 : mode.includes('zoom') ? 100.25 : 100;
  scene.innerHTML = `<div id="box" style="height:60px;width:100px;overflow-x:auto;overflow-y:hidden;${mode.includes('zoom') ? 'zoom:2;' : ''}isolation:isolate;background:white;color:black;font:14px sans-serif"><div style="width:${childWidth}px;height:300px;background:repeating-linear-gradient(0deg,transparent 0 20px,#afa 20px 40px),repeating-linear-gradient(90deg,#faa 0 40px,#aaf 40px 80px)">one<br>two<br>three<br>four<br>five<br>six</div></div>`;
}
document.body.append(scene);
const box = scene.querySelector<HTMLElement>('#box')!;
box.scrollLeft = horizontal ? (direction === 'rtl' ? -50 : 50) : 0;
box.scrollTop = vertical ? (Number.isFinite(Number(mode)) ? Number(mode) : 50) : 0;
const scrollPosition = () => ({ left: box.scrollLeft, top: box.scrollTop });
const original = scrollPosition();
void (async () => {
  try {
    const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 140, height: 80 }, measureClone: { width: 140, height: 80, selectors: ['#box'] } });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="80">${capture.sceneSvg}</svg>`;
    const image = new Image(); image.style.cssText = 'position:absolute;left:300px;top:0';
    image.src = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 140, 80));
    document.body.append(image); await image.decode();
    document.querySelector('#result')!.textContent = JSON.stringify({ scroll: scrollPosition(), original });
  } catch (error) {
    document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error), scroll: scrollPosition(), original });
  }
})();
