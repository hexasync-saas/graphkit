import { captureWorkflowScene } from '../../../packages/graphkit/src/scene-snapshot.js';

void (async () => {
  const mode = new URL(location.href).searchParams.get('case') ?? 'vertical';
  const parent = document.createElement('div');
  parent.style.cssText = 'position:fixed;top:20px;left:20px;width:180px;height:40px';
  const scene = document.createElement('div'); scene.style.cssText = 'width:180px;height:40px';
  const zoom = mode === 'zoom-rounded-matrix' ? 1.5000001 : mode === 'zoom-one-and-quarter' ? 1.25 : mode === 'zoom-one-and-half' ? 1.5 : mode === 'zoom2' ? 2 : mode === 'zoom-half' ? 0.5 : mode === 'zoom-nonbinary' ? 0.7 : 1;
  if (zoom !== 1) { scene.style.transformOrigin = '0 0'; scene.style.transform = `translate(15px, 8px) scale(${zoom})`; }
  const outer = document.createElement('div'); outer.dataset.scroll = ''; outer.style.cssText = 'height:40px;overflow:hidden;isolation:isolate';
  if (mode === 'rtl') {
    outer.style.direction = 'rtl'; outer.innerHTML = '<div style="height:40px;width:360px;background:linear-gradient(to right,red,blue)"></div>';
  } else if (mode === 'nested') {
    outer.innerHTML = '<div data-inner style="height:80px;overflow:hidden;isolation:isolate"><div style="height:80px;background:red"></div><div style="height:80px;background:blue"></div></div>';
  } else if (mode === 'sticky-multi') {
    outer.innerHTML = '<div style="height:40px;background:red;position:sticky;top:0"></div><div style="height:40px;background:green;position:sticky;top:0"></div><div style="height:40px;background:blue"></div>';
  } else if (mode === 'opacity') {
    outer.innerHTML = '<div style="height:80px;background:red;opacity:.5"></div><div style="height:80px;background:blue;margin-top:-80px"></div>';
  } else {
    outer.innerHTML = `<div style="height:40px;background:red;${mode === 'sticky' ? 'position:sticky;top:0' : ''}"></div><div style="height:40px;background:blue"></div>`;
  }
  if (mode === 'form-indeterminate' || mode === 'form-native') {
    document.head.insertAdjacentHTML('beforeend', '<style>input:indeterminate { background: purple } input:checked { background: lime }</style>');
    outer.innerHTML = `<input type="checkbox" checked style="${mode === 'form-indeterminate' ? 'appearance:none;' : ''}width:25px;height:25px;margin:0;border:0">`;
  }
  scene.append(outer); parent.append(scene); document.body.append(parent);
  if (mode === 'form-indeterminate' || mode === 'form-native') (outer.querySelector('input') as HTMLInputElement).indeterminate = true;
  if (mode === 'rtl') outer.scrollLeft = -80; else outer.scrollTop = mode.startsWith('form-') ? 0 : mode === 'sticky-multi' ? 80 : 40;
  if (mode === 'nested') (outer.querySelector('[data-inner]') as HTMLElement).scrollTop = 80;
  const before = [outer.scrollLeft, outer.scrollTop];
  try {
    const cap = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 180, height: 40 }, measureClone: { width: 180, height: 40, selectors: [] }, ...(mode === 'projected' ? { prepareMeasuredClone: (clone: HTMLElement) => { (clone.querySelector('[data-scroll]') as HTMLElement).firstElementChild!.setAttribute('style', 'height:20px'); } } : {}) });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="40">${cap.sceneSvg}</svg>`;
    const img = document.createElement('img'); img.style.cssText = 'position:fixed;top:20px;left:220px;width:180px;height:40px'; if (zoom !== 1) { img.style.left = '420px'; img.style.transformOrigin = '0 0'; img.style.transform = `translate(15px, 8px) scale(${zoom})`; } img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); document.body.append(img); await img.decode();
    document.querySelector('#result')!.textContent = JSON.stringify({ before, after: [outer.scrollLeft, outer.scrollTop], restored: true });
  } catch (error) {
    document.querySelector('#result')!.textContent = JSON.stringify({ before, after: [outer.scrollLeft, outer.scrollTop], error: String(error) });
  }
})().catch(error => { document.querySelector('#result')!.textContent = 'error ' + String(error); });
