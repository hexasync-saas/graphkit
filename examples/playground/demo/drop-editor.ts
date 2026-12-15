import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, type WorkflowCanvasGraph } from '@beehexa/graphkit';
import { installDropEditor } from './drop-editor-logic.js';
import './style.css';
import { bindWorkflowHistory } from './history-binding.js';

const container = document.querySelector<HTMLElement>('#canvas'); const status = document.querySelector<HTMLElement>('#status');
const source = document.querySelector<HTMLSelectElement>('#source'); const insert = document.querySelector<HTMLButtonElement>('#insert-step-keyboard');
const target = document.querySelector<HTMLSelectElement>('#target'); const decision = document.querySelector<HTMLSelectElement>('#decision'); const remove = document.querySelector<HTMLButtonElement>('#delete-step');
if (!container || !status || !source || !insert || !target || !decision || !remove) throw new Error('Drop editor elements are missing.');
const graph: WorkflowCanvasGraph = { nodes: [
  { id: 'source', label: 'Source', position: { x: 40, y: 80 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
  { id: 'target', label: 'Target', position: { x: 600, y: 80 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
], edges: [] };
const canvas = createWorkflowCanvas(container, graph, { jumps: false, onShortcut(action, event) {
  if (action !== 'delete') return false;
  if (!canvas.getSelectedNodes().length && !canvas.getSelectedEdges().length) return false;
  if (!event.repeat) void editor.deleteSelected();
  return true;
} });
const history = bindWorkflowHistory(canvas);
const editor = installDropEditor({ canvas, container, confirm: selection => window.confirm(`Remove nodes: ${selection.nodes.map(node => node.id).join(', ') || 'none'}\nRemove connections: ${selection.edges.map(edge => edge.id).join(', ') || 'none'}?`), transact: operation => history.edit(operation), targetId: () => target.value || null, request: () => decision.value === 'reject' ? 'reject' : decision.value === 'defer' ? 'defer' : 'accept', report: (message) => { status.textContent = message; } });
insert.addEventListener('click', () => editor.insertBetween(source.value));
remove.addEventListener('click', () => { void editor.deleteSelected(); });
document.querySelector<HTMLButtonElement>('#undo')?.addEventListener('click', () => { status.textContent = `Undo: ${history.undo(() => 'accept')}.`; });
document.querySelector<HTMLButtonElement>('#redo')?.addEventListener('click', () => { status.textContent = `Redo: ${history.redo(() => 'accept')}.`; });
window.addEventListener('pagehide', (event) => { if (!event.persisted) { editor.destroy(); history.dispose(); canvas.destroy(); } });
