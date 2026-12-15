import { createWorkflowCanvas } from '../src/canvas.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const host = document.querySelector<HTMLElement>('#host')!;
    const nodes = ['a', 'b'].map((id, index) => ({ id, label: id, position: { x: 50 + index * 400, y: 100 }, width: 300, height: 150, group: { expanded: false } }));
    const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false }); canvas.setViewport({ x: 20, y: 30, zoom: 1.2 });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const header = () => host.querySelector<HTMLElement>('[data-node-id=a] [data-workflow-group-header]')!.getBoundingClientRect(); const before = header(); const start = { x: before.x, y: before.y };
    const first = canvas.requestGroupToggle('a')!; const latest = canvas.requestGroupToggle('b')!;
    const combined = { nodes: nodes.map(node => ({ ...node, position: node.id === 'a' ? { ...node.position, x: node.position.x + 100 } : node.position, width: node.id === 'a' ? 450 : node.width, group: { expanded: true } })), edges: [] };
    const oldRejected = !canvas.applyGroupLayout(first, combined); const applied = canvas.applyGroupLayout(latest, combined);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); const after = header();
    result.textContent = JSON.stringify({ oldRejected, applied, dx: after.x - start.x, dy: after.y - start.y, expanded: canvas.getSnapshot().nodes.map(node => node.group?.expanded) }); canvas.destroy();
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
