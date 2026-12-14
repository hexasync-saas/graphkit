import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';

document.body.innerHTML = '<pre id="result" hidden></pre>';
const mode = document.documentElement.dataset.mode ?? 'direct';
const scene = document.createElement('div'); scene.style.cssText = 'position:absolute;left:0;top:0;width:140px;height:80px;background:white';
const host = document.createElement('div'); host.style.cssText = 'width:120px;height:40px;overflow:hidden'; scene.append(host); document.body.append(scene);
const shadow = host.attachShadow({ mode: 'open' });
const slotted = mode === 'slot';
shadow.innerHTML = slotted ? '<div><slot name="image"></slot><span>Fallback</span></div>' : '<div><img data-hidden-logo style="visibility:hidden;width:40px;height:20px" src="/missing.png"><span>Fallback</span></div>';
const source = slotted ? document.createElement('img') : shadow.querySelector('img')!;
if (slotted) { source.style.cssText = 'visibility:hidden;width:40px;height:20px'; source.src = '/missing.png'; source.slot = 'image'; source.dataset.hiddenLogo = ''; host.append(source); }
if (mode === 'pending') source.src = '/pending.png';
if (mode === 'pseudo') { const sheet = document.createElement('style'); sheet.textContent = 'img::after { content: "Visible"; visibility: visible }'; shadow.append(sheet); }
let changingRule: CSSStyleRule | undefined;
if (mode.startsWith('cssom-')) { const sheet = document.createElement('style'); sheet.textContent = '[data-hidden-logo] {}'; shadow.append(sheet); changingRule = sheet.sheet!.cssRules[0] as CSSStyleRule; }
void (async () => {
  if (mode !== 'pending') await source.decode().catch(() => {});
  const rect = source.getBoundingClientRect();
  try {
    const hooks = mode === 'show' ? { prepareMeasuredClone: (clone: HTMLElement) => clone.querySelector<HTMLElement>('[data-hidden-logo]')!.style.setProperty('visibility', 'visible', 'important') } : mode === 'resize' ? { prepareMeasuredClone: (clone: HTMLElement) => clone.querySelector<HTMLElement>('[data-hidden-logo]')!.style.setProperty('width', '45px', 'important') } : mode === 'source-show' ? { prepareMeasuredClone: () => { source.style.visibility = 'visible'; } } : mode === 'source-restore' ? { prepareMeasuredClone: () => { source.style.width = '45px'; source.style.width = '40px'; } } : mode === 'src-change' ? { prepareMeasuredClone: () => { source.src = '/logo.png'; } } : mode === 'cssom-show' ? { prepareMeasuredClone: () => { changingRule!.style.setProperty('visibility', 'visible', 'important'); } } : mode === 'cssom-resize' ? { prepareMeasuredClone: () => { changingRule!.style.setProperty('width', '45px', 'important'); } } : mode === 'projection-pseudo' ? { prepareMeasuredClone: (clone: HTMLElement) => { const style = clone.ownerDocument.createElement('style'); style.textContent = '[data-hidden-logo]::after { content: "Visible" !important; visibility: visible !important }'; clone.append(style); } } : {};
    const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 140, height: 80 }, measureClone: { width: 140, height: 80, selectors: [] }, ...hooks });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="80">${capture.sceneSvg}</svg>`;
    const image = new Image(); image.src = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 140, 80)); image.style.cssText = 'position:absolute;left:300px;top:0'; document.body.append(image); await image.decode();
    document.querySelector('#result')!.textContent = JSON.stringify({ source: [rect.width, rect.height], current: [source.offsetWidth, source.offsetHeight], url: capture.sceneSvg.includes('/missing.png') || capture.sceneSvg.includes('/pending.png'), complete: source.complete });
  } catch (error) { document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error), current: [source.offsetWidth, source.offsetHeight] }); }
})();
