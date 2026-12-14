// F2 (round 3, evidence only): a host script (not CSS) sizes a nonzero-origin node from its own left with slope 2
// (width = 100 + 2 * (312 - left)), so every placement yields a new, never repeated state. Count ResizeObserver
// callbacks on the node over a fixed 60-frame window. The count is evidence, not a product cap.
import { createWorkflowCanvas } from '../src/canvas.js';

async function run() {
  await document.fonts.ready;
  const controlled = new URLSearchParams(location.search).has('controlled');
  const host = document.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'step', label: 'Step', origin: [0.5, 0], position: { x: 312, y: 0 }, width: 100, height: 40 }], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
  const node = () => host.querySelector<HTMLElement>('[data-node-id="step"]')!;
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    for (let i = 0; i < 4; i++) await frame();
    const mode = new URLSearchParams(location.search).get('mode');
    const apply = () => { const left = Number.parseFloat(node().style.left); const width = mode === 'contract' ? 100 + (312 - left) : 100 + 2 * (312 - left); const next = `${Math.max(100, width)}px`; if (node().style.getPropertyValue('width') !== next || node().style.getPropertyPriority('width') !== 'important') node().style.setProperty('width', next, 'important'); };
    const mutations = new MutationObserver(apply); mutations.observe(node(), { attributes: true, attributeFilter: ['style'] }); apply();
    let callbacks = 0; const resize = new ResizeObserver(() => { callbacks++; }); resize.observe(node());
    const samples: string[] = [];
    for (let i = 0; i < 60; i++) { await frame(); samples.push(`${node().style.left}/${node().offsetWidth}`); }
    mutations.disconnect(); resize.disconnect();
    return { callbacks, first: samples.slice(0, 6), last: samples.slice(-4), distinct: new Set(samples).size };
  } finally { canvas.destroy(); }
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
