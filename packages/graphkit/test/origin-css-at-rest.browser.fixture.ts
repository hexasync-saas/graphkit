// Decision 8 (N1, at rest): one node with origin [0.5, 0] at anchor x 312 and host CSS that widens it to 140px only while
// its left is 26x. Without a drag the canvas used to alternate 242/100 <-> 262/140 every frame with ResizeObserver loop
// errors. It must reach one stable rendered state (either held state of the 2-cycle) and stay there.
// No fixed point exists: left = 312 - 0.5*w(left) gives 262/140 -> anchor 332 and 242/100 -> anchor 292, so either held state is 20px off.
import { createWorkflowCanvas } from '../src/canvas.js';

async function run() {
  await document.fonts.ready;
  const controlled = new URLSearchParams(location.search).has('controlled');
  const loopErrors: string[] = [];
  window.addEventListener('error', event => { if (String(event.message).includes('ResizeObserver')) loopErrors.push(String(event.message)); });
  const host = document.querySelector<HTMLElement>('#host')!;
  const style = document.createElement('style'); document.head.append(style);
  style.textContent = '[data-node-id="step"] { width: 100px !important } [data-node-id="step"][style*="left: 26"] { width: 140px !important }';
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'step', label: 'Step', origin: [0.5, 0], position: { x: 312, y: 0 }, width: 100, height: 40 }], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const node = () => host.querySelector<HTMLElement>('[data-node-id="step"]')!;
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const samples: string[] = [];
    for (let index = 0; index < 24; index++) { await frame(); samples.push(`${node().style.left}/${node().offsetWidth}`); }
    return { samples, loopErrors, position: canvas.graphState.getNode('step')?.position };
  } finally { canvas.destroy(); style.remove(); }
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
