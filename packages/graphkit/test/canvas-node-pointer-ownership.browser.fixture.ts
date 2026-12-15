import { createWorkflowCanvas, createWorkflowRendererRegistry } from '../src/index.js';

const host = document.querySelector<HTMLElement>('#host')!; host.style.cssText = 'width:700px;height:500px;position:relative';
let down = 0; let move = 0; let bubbled = 0; let surface!: HTMLElement;
document.addEventListener('pointerdown', () => { bubbled++; });
const renderers = createWorkflowRendererRegistry(() => {});
renderers.register('node', 'custom', container => {
  surface = document.createElement('div'); surface.style.cssText = 'width:140px;height:70px;background:lightblue';
  surface.addEventListener('pointerdown', event => { down++; event.preventDefault(); });
  surface.addEventListener('pointermove', event => { if (event.buttons) move++; });
  const mode = document.documentElement.dataset.mode;
  if (mode === 'open' || mode === 'closed') { const wrapper = document.createElement('span'); container.append(wrapper); wrapper.attachShadow({ mode }).append(surface); }
  else container.append(surface);
  return { update() {}, dispose() {} };
});
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', position: { x: 100, y: 100 }, width: 160, height: 80 }], edges: [] }, { renderers, controlled: { nodes: document.documentElement.dataset.mode === 'controlled' } });
(window as unknown as { fixture: unknown }).fixture = {
  rect() { const rect = surface.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; },
  read() { return { down, move, bubbled, position: canvas.getSnapshot().nodes[0]!.position }; },
  destroy() { canvas.destroy(); },
};
document.querySelector('#result')!.textContent = 'ready';
