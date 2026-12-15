import { createWorkflowCanvas } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';

const host = document.querySelector<HTMLElement>('#host')!;
const result = document.querySelector<HTMLElement>('#result')!;
const mode = document.documentElement.dataset.mode;
const visible = mode?.includes('visible');
const registry = createWorkflowRendererRegistry(() => {});
registry.register('node', 'scroll', element => {
  element.innerHTML = `<div data-scroll style="width:100px;height:60px;overflow-x:hidden;overflow-y:${mode?.startsWith('always') ? 'scroll' : 'auto'};${visible ? '' : 'scrollbar-width:none;'}isolation:isolate"><div style="height:300px">one<br>two<br>three<br>four<br>five<br>six</div></div>`;
  return { update() {}, dispose() {} };
});
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'scroll', position: { x: 0, y: 0 }, width: 140, height: 80 }], edges: [] }, { renderers: registry, jumps: false });
const box = host.querySelector<HTMLElement>('[data-scroll]')!; box.scrollTop = 50;
void (async () => {
  try {
    const blob = await canvas.exportPng();
    result.textContent = JSON.stringify({ size: blob.size, scroll: box.scrollTop });
  } catch (error) { result.textContent = JSON.stringify({ error: String(error), scroll: box.scrollTop }); }
  finally { canvas.destroy(); }
})();
