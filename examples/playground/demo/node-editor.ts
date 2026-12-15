import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, createWorkflowRendererRegistry, createWorkflowPersistence, bindWorkflowNodeRotation, createWorkflowRotatedRouteVisual, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { bindWorkflowHistory } from './history-binding.js';
import { planDemoTeleport } from './teleport-plan.js';
import { moveDemoNodeContent } from './teleport-content.js';
import './style.css';

type NodeData = { message: string; rotation: number; destination?: 'panel' | null };
const container = document.querySelector<HTMLElement>('#node-canvas');
const input = document.querySelector<HTMLInputElement>('#node-message');
const update = document.querySelector<HTMLButtonElement>('#update-data');
const rotate = document.querySelector<HTMLButtonElement>('#rotate-node');
const send = document.querySelector<HTMLButtonElement>('#send-panel');
const restore = document.querySelector<HTMLButtonElement>('#return-canvas');
const panel = document.querySelector<HTMLElement>('#host-node');
const emptyPanel = document.querySelector<HTMLElement>('#empty-panel');
const status = document.querySelector<HTMLElement>('#node-status');
if (!container || !input || !update || !rotate || !send || !restore || !panel || !emptyPanel || !status) throw new Error('Custom node editor elements are missing.');
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(({ error }) => { status.textContent = `Renderer error: ${error instanceof Error ? error.message : String(error)}`; });
let contentElement: HTMLElement | undefined;
let contentSlot: Element | undefined;
registry.register('node', 'editable-demo', (element, initial) => {
  const content = document.createElement('div'); content.dataset.customNodeContent = '';
  content.style.cssText = 'display:flex;align-items:center;justify-content:center;min-width:var(--bh-space-800);min-height:var(--bh-space-800);color:var(--bh-diagram-node-title);';
  element.append(content); contentElement = content; contentSlot = element;
  const render = (context: WorkflowCanvasRendererContext) => {
    const data = (context.state as WorkflowCanvasNode).data as NodeData;
    content.textContent = data.message;
    content.setAttribute('aria-label', `${data.message}, node rotation ${data.rotation} degrees`);
  };
  render(initial);
  return { update: render, dispose() { content.remove(); if (contentElement === content) { contentElement = undefined; contentSlot = undefined; } } };
});
let disposed = false; let pendingDelete = false;
const canvas = createWorkflowCanvas(container, { nodes: [
  { id: 'editor', type: 'editable-demo', label: 'Editable step', position: { x: 80, y: 100 }, width: 240, height: 100, data: { message: 'Review order', rotation: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
  { id: 'sink', label: 'Next step', position: { x: 500, y: 100 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
], edges: [{ id: 'editor-sink', source: 'editor', sourceHandle: 'out', target: 'sink', targetHandle: 'in' }] }, { renderers: registry, onBeforeDelete: ({ nodes, edges }) => window.confirm(`Delete ${nodes.length} step(s) and ${edges.length} connection(s)?`), onShortcut(action, event) {
  if (action !== 'delete') return false;
  const nodes = canvas.getSelectedNodes().map(node => node.id); const edges = canvas.getSelectedEdges().map(edge => edge.id);
  if (!nodes.length && !edges.length) return false;
  if (!event.repeat) void deleteSelection({ nodes, edges });
  return true;
}, routing: {
  measureNodeGeometry: (node, geometry) => {
    if (node.id !== 'editor') return undefined;
    const rendered = container.querySelector<HTMLElement>('[data-node-id="editor"]')?.style.rotate;
    const rotation = rendered && rendered !== 'none' ? Number.parseFloat(rendered) : (node.data as NodeData).rotation;
    return { outline: { x: 0, y: 0, width: geometry.width, height: geometry.height }, visual: createWorkflowRotatedRouteVisual(geometry, rotation, 'rect') };
  },
  onPrecisionAdvisory: event => { status.textContent = event.message; },
} });
const history = bindWorkflowHistory(canvas); const decision = document.querySelector<HTMLSelectElement>('#decision')!;
const choose = () => decision.value === 'reject' ? 'reject' : decision.value === 'defer' ? 'defer' : 'accept';
async function deleteSelection(selection: { nodes: string[]; edges: string[] }) {
  if (pendingDelete || disposed) return;
  pendingDelete = true;
  try {
    const prepared = await canvas.graphState.prepareDeletion!(selection);
    if (disposed) return;
    if (!prepared) { status.textContent = 'Deletion cancelled.'; return; }
    const outcome = choose();
    if (outcome !== 'accept') { status.textContent = outcome === 'reject' ? 'Deletion cancelled.' : 'Deletion proposed.'; return; }
    const result = history.edit(() => prepared.commit());
    status.textContent = `Deletion ${result.status}.`;
  } catch (error) { if (disposed) console.error(error); else status.textContent = `Could not delete selection: ${error instanceof Error ? error.message : String(error)}`; }
  finally { pendingDelete = false; }
}
const rotation = bindWorkflowNodeRotation(canvas, {
  nodeId: 'editor', element: () => container.querySelector<HTMLElement>('[data-node-id="editor"]'),
  angle: node => (node.data as NodeData).rotation,
  withAngle: (node, angle) => ({ ...node, data: { ...(node.data as NodeData), rotation: angle } }),
  request: choose, transact: operation => history.edit(operation),
  onOutcome: outcome => { status.textContent = `Node rotation ${outcome}.`; },
  onError: error => { status.textContent = `Could not rotate node: ${error instanceof Error ? error.message : String(error)}`; },
});
const persistence = createWorkflowPersistence({ load: () => localStorage.getItem('workflow-rotation-graph'), save: value => { if (value === null) localStorage.removeItem('workflow-rotation-graph'); else localStorage.setItem('workflow-rotation-graph', value); } });
const run = (action: () => string) => {
  try { status.textContent = action(); } catch (error) { status.textContent = `Could not update node: ${error instanceof Error ? error.message : String(error)}`; }
};
const current = () => { const node = canvas.graphState.getNode('editor'); if (!node) throw new Error('The editable node is unavailable.'); return node; };
update.addEventListener('click', () => run(() => {
  const node = current(); const data = node.data as NodeData; const message = input.value;
  if (data.message === message) return 'Message unchanged.';
  const outcome = choose();
  if (outcome === 'reject') return 'Message update cancelled.';
  if (outcome === 'defer') return 'Message update proposed only; select Accept and retry to commit.';
  history.edit(() => { canvas.graphState.updateNode(node.id, { data: { ...data, message } }); canvas.updateNodeInternals(node.id); });
  return 'Message updated.';
}));
rotate.addEventListener('click', () => run(() => {
  const node = current(); const angle = (node.data as NodeData).rotation + 90;
  return `Node rotation ${rotation.setAngle(angle)}.`;
}));
const syncTeleport = () => {
  if (disposed) return;
  const node = canvas.graphState.getNode('editor');
  if (!node) { emptyPanel.hidden = false; send.disabled = true; restore.disabled = true; return; }
  if (!contentElement || !contentSlot) return;
  const inPanel = (node.data as NodeData).destination === 'panel';
  const target = inPanel ? panel : contentSlot;
  if (contentElement.parentElement !== target) { moveDemoNodeContent(contentElement, target); canvas.updateNodeInternals('editor'); }
  emptyPanel.hidden = inPanel; send.disabled = inPanel; restore.disabled = !inPanel;
};
const stopTeleport = canvas.graphState.subscribeChanges(() => { queueMicrotask(syncTeleport); });
const teleport = (destination: 'panel' | null) => {
  if (!contentElement || !contentSlot) throw new Error('The custom content is unavailable.');
  const graph = canvas.graphState.getSnapshot(); const next = planDemoTeleport(graph, 'editor', destination);
  const outcome = choose();
  if (outcome === 'reject') return 'Transfer cancelled.';
  if (outcome === 'defer') return 'Transfer proposed only; select Accept and retry to commit.';
  history.edit(() => canvas.graphState.sync(next));
  return destination ? 'Content moved to panel; connected edges hidden.' : 'Content returned; connected edge visibility restored.';
};
send.addEventListener('click', () => run(() => teleport('panel')));
restore.addEventListener('click', () => run(() => teleport(null)));
document.querySelector<HTMLButtonElement>('#undo')!.addEventListener('click', () => run(() => `Undo: ${history.undo(choose)}.`));
document.querySelector<HTMLButtonElement>('#redo')!.addEventListener('click', () => run(() => `Redo: ${history.redo(choose)}.`));
document.querySelector<HTMLButtonElement>('#save-graph')!.addEventListener('click', () => { void persistence.saveGraph(canvas.getSnapshot(), canvas.getViewport()).then(() => { status.textContent = 'Graph saved.'; }, error => { status.textContent = `Could not save: ${error instanceof Error ? error.message : String(error)}`; }); });
document.querySelector<HTMLButtonElement>('#restore-graph')!.addEventListener('click', () => { void persistence.restoreGraph<WorkflowCanvasNode>().then(saved => { if (!saved) { status.textContent = 'No saved graph.'; return; } canvas.setGraph(saved.graph); canvas.setViewport(saved.viewport); status.textContent = 'Graph restored.'; }, error => { status.textContent = `Could not restore: ${error instanceof Error ? error.message : String(error)}`; }); });
window.addEventListener('pagehide', (event) => { if (!event.persisted) { disposed = true; stopTeleport(); rotation.destroy(); history.dispose(); canvas.destroy(); } });
