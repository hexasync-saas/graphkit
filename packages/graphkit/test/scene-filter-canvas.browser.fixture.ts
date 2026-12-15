import { createWorkflowCanvas } from '../src/index.js';

const host = document.querySelector<HTMLElement>('#host')!;
host.style.cssText = 'width:700px;height:500px;position:relative';
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', position: { x: 40, y: 40 }, label: 'Hello', width: 160, height: 80 }], edges: [] });
void (async () => {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const node = host.querySelector<HTMLElement>('[data-node-id]')!;
  const mode = document.documentElement.dataset.mode;
  const box = document.createElement(mode === 'image' ? 'img' : 'div');
  if (box instanceof HTMLImageElement) { const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="blue"/></svg>'; box.src = `data:image/svg+xml,${encodeURIComponent(svg)}`; }
  box.style.cssText = 'position:absolute;left:245px;top:10px;width:20px;height:20px;background:blue';
  box.className = 'outline-target'; node.append(box);
  if (box instanceof HTMLImageElement) await box.decode();
  if (document.documentElement.dataset.mode === 'styled') { const style = document.createElement('style'); style.textContent = '.outline-target { color: blue }'; node.append(style); }
  const widths: number[] = [];
  const rasterize = async (svg: string) => { widths.push(Number(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.getAttribute('viewBox')!.split(/\s+/)[2])); return new Blob(['x'], { type: 'image/png' }); };
  await canvas.exportPng({ rasterize });
  box.style.filter = 'drop-shadow(100px 0 0 red)';
  await canvas.exportPng({ rasterize });
  document.querySelector('#result')!.textContent = JSON.stringify({ widths });
})().catch(error => { document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error) }); });
