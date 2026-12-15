import { createWorkflowCanvas, createWorkflowRendererRegistry } from '../src/index.js';

const host = document.querySelector<HTMLElement>('#host')!;
host.style.cssText = 'width:700px;height:500px;position:relative';
let bubbled = 0; let clicked = 0; let prevented = 0; let button!: HTMLButtonElement;
document.addEventListener('pointerdown', () => { bubbled++; });
const registry = createWorkflowRendererRegistry(() => {});
registry.register('handle', 'custom', container => {
  button = document.createElement('button'); button.textContent = 'Info'; button.style.cssText = 'width:40px;height:30px';
  button.addEventListener('pointerdown', event => { prevented++; event.preventDefault(); });
  button.addEventListener('click', event => { clicked++; event.preventDefault(); });
  const mode = document.documentElement.dataset.mode;
  if (mode === 'open' || mode === 'closed') { const wrapper = document.createElement('span'); container.append(wrapper); wrapper.attachShadow({ mode }).append(button); }
  else container.append(button);
  return { update() {}, dispose() {} };
});
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', position: { x: 100, y: 100 }, width: 160, height: 80, label: 'A', handles: [{ id: 'out', kind: 'source', side: 'right', type: 'custom' }] }], edges: [] }, { renderers: registry });
(window as unknown as { fixture: unknown }).fixture = {
  rect() { const rect = button.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; },
  read() { return { active: !!canvas.getConnectionState(), bubbled, clicked, prevented }; },
  destroy() { canvas.destroy(); },
};
document.querySelector('#result')!.textContent = 'ready';
