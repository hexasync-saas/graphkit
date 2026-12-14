// F1 (round 3): a nonzero-origin node whose width comes from host CSS toggled A -> B -> A -> B -> A by a class change,
// with no model change, must end at the left for the final width (anchor 312, origin 0.5: width 100 -> left 262,
// width 140 -> left 242).
import { createWorkflowCanvas } from '../src/canvas.js';

async function run() {
  await document.fonts.ready;
  const controlled = new URLSearchParams(location.search).has('controlled');
  const host = document.querySelector<HTMLElement>('#host')!;
  const style = document.createElement('style'); document.head.append(style);
  style.textContent = '[data-node-id="step"] { width: 100px !important } .wide [data-node-id="step"] { width: 140px !important }';
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'step', label: 'Step', origin: [0.5, 0], position: { x: 312, y: 0 }, width: 100, height: 40 }], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const node = () => host.querySelector<HTMLElement>('[data-node-id="step"]')!;
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const settle = async () => { for (let i = 0; i < 8; i++) await frame(); return `${node().style.left}/${node().offsetWidth}`; };
    const steps: string[] = [await settle()];
    for (const wide of [true, false, true, false]) { host.classList.toggle('wide', wide); steps.push(await settle()); }
    return { steps };
  } finally { canvas.destroy(); style.remove(); }
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
