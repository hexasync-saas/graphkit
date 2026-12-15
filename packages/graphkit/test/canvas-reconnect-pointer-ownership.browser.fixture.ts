import { createWorkflowCanvas } from '../src/canvas.js';

const host = document.querySelector<HTMLElement>('#host')!;
let bubbled = 0; let clicked = 0; let cancelled = 0;
host.addEventListener('pointerdown', event => { cancelled++; event.preventDefault(); }, true);
host.addEventListener('click', event => event.preventDefault(), true);
document.addEventListener('pointerdown', () => { bubbled++; });
document.addEventListener('click', () => { clicked++; });
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
  { id: 'b', label: 'B', position: { x: 500, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
], edges: [{ id: 'ab', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' }] }, { jumps: false });
(window as unknown as { fixture: unknown }).fixture = {
  rect() {
    host.querySelectorAll<HTMLElement>('[data-handle-id]').forEach(element => { element.style.pointerEvents = 'none'; });
    const circle = host.querySelector<SVGElement>('[data-reconnect-edge="ab"][data-reconnect-endpoint="target"]')!;
    const rect = circle.getBoundingClientRect(); const x = rect.x + 1; const y = rect.y + rect.height / 2;
    return { x, y, target: document.elementFromPoint(x, y) === circle };
  },
  read() { return { active: !!canvas.getConnectionState(), bubbled, clicked, cancelled }; },
  destroy() { canvas.destroy(); },
};
requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelector('#result')!.textContent = 'ready'; }));
