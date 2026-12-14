import { createWorkflowCanvas } from '../src/canvas.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const host = document.querySelector<HTMLElement>('#host')!;
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'node', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 70 }], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const read = async () => { let svg = ''; await canvas.exportPng({ rasterize: async value => { svg = value; return new Blob(['png'], { type: 'image/png' }); } }); return new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('rect')?.getAttribute('fill'); };
    host.style.backgroundColor = 'rgb(0, 0, 200)'; root.style.background = 'transparent'; const inherited = await read();
    root.style.background = 'rgba(200, 0, 0, 0.5)'; const composite = await read();
    root.style.background = 'rgb(11, 22, 33)'; const explicit = await read();
    root.style.background = 'transparent'; host.style.background = 'transparent'; const transparent = await read();
    const shadowHost = document.createElement('div'); shadowHost.style.background = 'rgb(11, 22, 33)'; document.body.append(shadowHost);
    const shadow = shadowHost.attachShadow({ mode: 'closed' }); const shadowPane = document.createElement('div'); shadowPane.style.width = '600px'; shadowPane.style.height = '400px'; shadow.append(shadowPane);
    const shadowCanvas = createWorkflowCanvas(shadowPane, { nodes: [{ id: 's', label: 'S', position: { x: 0, y: 0 }, width: 100, height: 70 }], edges: [] });
    const shadowRoot = shadowPane.querySelector<HTMLElement>('.graphkit-canvas')!; shadowRoot.style.background = 'transparent'; let shadowSvg = '';
    await shadowCanvas.exportPng({ rasterize: async value => { shadowSvg = value; return new Blob(['png'], { type: 'image/png' }); } });
    const shadowBackground = new DOMParser().parseFromString(shadowSvg, 'image/svg+xml').querySelector('rect')?.getAttribute('fill');
    canvas.destroy(); shadowCanvas.destroy(); shadowHost.remove();
    result.textContent = JSON.stringify({ inherited, composite, explicit, transparent, shadowBackground });
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
