// Decision 4: execution edge width keeps the Beehexa token (2px) and is overridable via --graphkit-edge-execution-width.
import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 50 }, width: 100, height: 60 }, { id: 'b', label: 'B', position: { x: 350, y: 50 }, width: 100, height: 60 }, { id: 'c', label: 'C', position: { x: 50, y: 200 }, width: 100, height: 60 }, { id: 'd', label: 'D', position: { x: 350, y: 200 }, width: 100, height: 60 }], edges: [{ id: 'x', source: 'a', target: 'b', execution: 'reached' }, { id: 'p', source: 'c', target: 'd' }] }, { jumps: false });
const read = () => { const x = host.querySelector<SVGPathElement>('[data-edge-id=x]')!, p = host.querySelector<SVGPathElement>('[data-edge-id=p]')!; return { attr: x.getAttribute('stroke-width'), inline: x.style.strokeWidth, execution: getComputedStyle(x).strokeWidth, plain: getComputedStyle(p).strokeWidth, bbox: x.getBBox().height }; };
const run = () => {
  const out: Record<string, unknown> = { tokenValue: getComputedStyle(host).getPropertyValue('--bh-border-width-focused').trim(), default: read() };
  host.style.setProperty('--graphkit-edge-execution-width', '3px'); out.override3 = read();
  host.style.removeProperty('--graphkit-edge-execution-width'); host.style.setProperty('--bh-border-width-focused', '5px'); out.token5 = read();
  host.style.removeProperty('--bh-border-width-focused'); out.restored = read();
  return out;
};
Object.assign(window, { fixture: { run } }); document.querySelector('#result')!.textContent = 'ready';
