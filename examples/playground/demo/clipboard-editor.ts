import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, type WorkflowCanvasGraph, type WorkflowClipboard } from '@beehexa/graphkit';
import { bindClipboardShortcuts, createClipboardEditor } from './clipboard-editor-logic.js';
import './style.css';
import { bindWorkflowHistory } from './history-binding.js';

const container = document.querySelector<HTMLElement>('#canvas'); const status = document.querySelector<HTMLElement>('#status');
const mode = document.querySelector<HTMLSelectElement>('#clipboard-mode'); const decision = document.querySelector<HTMLSelectElement>('#decision'); const confirmCut = document.querySelector<HTMLInputElement>('#confirm-cut');
const copy = document.querySelector<HTMLButtonElement>('#copy'); const cut = document.querySelector<HTMLButtonElement>('#cut'); const paste = document.querySelector<HTMLButtonElement>('#paste');
if (!container || !status || !mode || !decision || !confirmCut || !copy || !cut || !paste) throw new Error('Clipboard editor elements are missing.');
const graph: WorkflowCanvasGraph = { nodes: [
  { id: 'group', label: 'Order workflow', position: { x: 80, y: 60 }, width: 500, height: 220, group: { expanded: true } },
  { id: 'fetch', label: 'Fetch', parentId: 'group', position: { x: 40, y: 80 }, width: 140, height: 60 },
  { id: 'save', label: 'Save', parentId: 'group', position: { x: 300, y: 80 }, width: 140, height: 60 },
], edges: [{ id: 'fetch-save', source: 'fetch', target: 'save', controlPoints: [{ x: 340, y: 200 }] }] };
let disposed = false;
let pendingDelete = false;
const canvas = createWorkflowCanvas(container, graph, { jumps: false, onShortcut(action, event) {
  if (action !== 'delete') return false;
  const nodes = canvas.getSelectedNodes().map(node => node.id); const edges = canvas.getSelectedEdges().map(edge => edge.id);
  if (!nodes.length && !edges.length) return false;
  if (!event.repeat) void deleteSelection({ nodes, edges });
  return true;
} });
const history = bindWorkflowHistory(canvas);
const choose = () => decision.value === 'reject' ? 'reject' as const : decision.value === 'defer' ? 'defer' as const : 'accept' as const;
async function deleteSelection(selection: { nodes: string[]; edges: string[] }) {
  if (pendingDelete || disposed) return;
  pendingDelete = true;
  try {
    const prepared = await canvas.graphState.prepareDeletion!(selection);
    if (disposed) return;
    if (!prepared || !confirmCut.checked) { status.textContent = 'Deletion cancelled.'; return; }
    const selected = choose();
    if (selected !== 'accept') { status.textContent = selected === 'reject' ? 'Deletion cancelled.' : 'Deletion proposed.'; return; }
    const outcome = history.edit(() => prepared.commit());
    status.textContent = `Deletion ${outcome.status}.`;
  } catch (error) { if (disposed) console.error(error); else status.textContent = `Could not delete selection: ${error instanceof Error ? error.message : String(error)}`; }
  finally { pendingDelete = false; }
}
let memory = '';
const localClipboard: WorkflowClipboard = { async writeText(value) { memory = value; }, async readText() { return memory; } };
const systemClipboard: WorkflowClipboard = {
  async writeText(value) { if (!navigator.clipboard) throw new Error('System clipboard is unavailable.'); await navigator.clipboard.writeText(value); },
  async readText() { if (!navigator.clipboard) throw new Error('System clipboard is unavailable.'); return navigator.clipboard.readText(); },
};
const editor = createClipboardEditor({ canvas, clipboard: () => mode.value === 'system' ? systemClipboard : localClipboard, decision: choose, runEdit: operation => history.editAsync(operation, choose), confirmCut: () => confirmCut.checked, report: (message) => { status.textContent = message; } });
const canvasRoot = container.querySelector<HTMLElement>('.graphkit-canvas');
if (!canvasRoot) throw new Error('Clipboard canvas is not mounted.');
const unbind = bindClipboardShortcuts(canvasRoot, editor);
copy.addEventListener('click', () => { void editor.copy(); }); cut.addEventListener('click', () => { void editor.cut(); }); paste.addEventListener('click', () => { void editor.paste(); });
document.querySelector<HTMLButtonElement>('#undo')!.addEventListener('click', () => { try { status.textContent = `Undo: ${history.undo(choose)}.`; } catch (error) { status.textContent = `Could not undo: ${error instanceof Error ? error.message : String(error)}`; } });
document.querySelector<HTMLButtonElement>('#redo')!.addEventListener('click', () => { try { status.textContent = `Redo: ${history.redo(choose)}.`; } catch (error) { status.textContent = `Could not redo: ${error instanceof Error ? error.message : String(error)}`; } });
window.addEventListener('pagehide', (event) => { if (!event.persisted) { disposed = true; unbind(); history.dispose(); canvas.destroy(); } });
