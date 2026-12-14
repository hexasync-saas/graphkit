import { createWorkflowCanvas, createWorkflowRendererRegistry } from '../src/index.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const host = document.querySelector<HTMLElement>('#host')!;
  const registry = createWorkflowRendererRegistry(() => {});
  registry.register('node', 'counter-test', element => {
    element.innerHTML = '<ol style="counter-reset:list-item 3;list-style:none"><li style="counter-increment:list-item 1">A</li><li style="counter-increment:list-item 1;counter-set:list-item 9">B</li><li style="counter-increment:list-item 1">C</li></ol>';
    return { update() {}, dispose() {} };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'counter', label: 'Counter', type: 'counter-test', position: { x: 20, y: 20 }, width: 200, height: 110 }], edges: [] }, { renderers: registry, jumps: false });
  try {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const source = host.querySelector('ol')!; const before = source.outerHTML;
    let markup = ''; await canvas.exportPng({ rasterize: async svg => { markup = svg; return new Blob(['x'], { type: 'image/png' }); } });
    const blob = await canvas.exportPng();
    const values = [...markup.matchAll(/content:\s*"(4 |9 |10 )"/g)].map(match => match[1]);
    result.textContent = JSON.stringify({ values, png: blob.type === 'image/png' && blob.size > 0, unchanged: source.outerHTML === before });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { canvas.destroy(); }
})();
