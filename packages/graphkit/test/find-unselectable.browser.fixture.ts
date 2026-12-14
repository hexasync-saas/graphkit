import { createWorkflowCanvas } from '../src/canvas.js';

const mode = location.search;
const host = document.querySelector<HTMLElement>('#host')!;
let completeReveal: ((outcome: 'committed' | 'proposed') => void) | undefined;
const hidden = mode.includes('reveal');
const target = { id: 'locked', label: 'Locked step', position: { x: mode.includes('culling') ? 1800 : 600, y: 300 }, width: 100, height: 60,
  ...(mode.includes('reject') || mode.includes('global') ? {} : { selectable: false }),
  ...(mode.includes('nonfocus') || mode.includes('reentry') ? { focusable: false } : {}), ...(hidden ? { hidden: true } : {}) };
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'anchor', label: 'Anchor', position: { x: 0, y: 0 }, width: 100, height: 60, selected: true }, target,
  { id: 'next', label: 'Next', position: { x: 800, y: 300 }, width: 100, height: 60 },
], edges: [{ id: 'next-edge', source: 'locked', target: 'next' }] }, {
  jumps: false, controlled: { nodes: mode.includes('controlled') || mode.includes('reject') },
  interaction: { elementsSelectable: !mode.includes('global') },
  ...(hidden ? { findReveal: () => new Promise<'committed' | 'proposed'>(resolve => { completeReveal = resolve; }) } : {}),
  ...(mode.includes('culling') ? { onlyRenderVisibleElements: true, culling: { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), async stage() { throw Error('unused'); } } } : {}),
});
const proposals: unknown[] = []; const commands: string[] = []; let armed = false;
canvas.graphState.subscribeProposals(event => { if (event.collection === 'nodes') proposals.push(event.changes); });
canvas.on('command', event => { if (event.nodeId) commands.push(event.nodeId); });
const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
root.addEventListener('focus', () => { if (!armed) return; armed = false; const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, selected: node.id === 'next' })) }); });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { fixture: {
  isCulled() { return !!host.querySelector('[data-workflow-culling-proxy="locked"]'); },
  arm() { armed = true; },
  complete(outcome: 'committed' | 'proposed') { if (outcome === 'committed') { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => node.id === 'locked' ? { ...node, hidden: false } : node) }); } completeReveal!(outcome); },
  state() { return { viewport: canvas.getViewport(), selected: canvas.getSelectedNodes().map(node => node.id), open: !host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden, active: document.activeElement?.getAttribute('data-node-id') ?? (document.activeElement === root ? 'root' : document.activeElement?.tagName), proposals: proposals.length, commands: [...commands] }; },
  direct() { return canvas.focusNode('locked'); },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
