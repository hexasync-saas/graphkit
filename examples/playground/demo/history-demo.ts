import { applyPathEdit, copyWorkflowSelection, cutWorkflowSelection, pasteWorkflowSelection, createWorkflowCanvas, createWorkflowGroup, createGraphState, reparentWorkflowNodes, installWorkflowEditorInteractions, type WorkflowContextTarget, type WorkflowCanvasNode, type WorkflowHistoryDecision } from '@beehexa/graphkit';
import { bindWorkflowHistory } from './history-binding.js';
import { bindClipboardShortcuts } from './clipboard-editor-logic.js';

const host = document.querySelector<HTMLElement>('#canvas');
const status = document.querySelector<HTMLElement>('#status');
const decision = document.querySelector<HTMLSelectElement>('#decision');
if (!host || !status || !decision) throw new Error('History playground is missing required elements.');
let alignmentDecision: WorkflowHistoryDecision | undefined;
let alignmentProposed = false;
const canvas = createWorkflowCanvas(host, {
  nodes: [{ id: 'fetch', label: 'Fetch', position: { x: 40, y: 60 }, width: 150, height: 80, resizable: true, handles: [{ id: 'out', kind: 'source', side: 'right' }] }, { id: 'process', label: 'Process', position: { x: 350, y: 120 }, width: 150, height: 80, resizable: true, handles: [{ id: 'in', kind: 'target', side: 'left' }] }],
  edges: [{ id: 'fetch-process', source: 'fetch', target: 'process', editable: true, controlPoints: [{ x: 270, y: 100 }] }],
}, { onShortcut(action, event) {
  if (action !== 'delete') return false;
  const selection = selected();
  if (!selection.nodeIds.length && !selection.edgeIds.length) return false;
  if (!event.repeat) void deleteSelection({ nodes: selection.nodeIds, edges: selection.edgeIds });
  return true;
}, onChange() { if (alignmentDecision === undefined) return; alignmentProposed = true; return alignmentDecision === 'accept'; }, connection: { onCommit(connection, reconnect) {
  const before = canvas.graphState.getSnapshot(); const temporary = createGraphState(before);
  try {
    if (reconnect) { const result = temporary.reconnectEdge(reconnect.edgeId, connection); if (!result || result.status !== 'committed') return 'cancelled'; }
    else { let id: string; do { id = `connection-${++nextId}`; } while (before.edges.some(edge => edge.id === id)); temporary.addEdge({ id, ...connection }); }
    return binding.edit(() => applyPathEdit(canvas.graphState, { before, after: temporary.getSnapshot() }, choose));
  } finally { temporary.destroy(); }
} } });
const binding = bindWorkflowHistory(canvas);
const canvasRoot = host.querySelector('.graphkit-canvas');
const choose = (): WorkflowHistoryDecision => decision.value === 'reject' ? 'reject' : decision.value === 'defer' ? 'defer' : 'accept';
const write = (message: string) => { status.textContent = message; };
const button = (id: string, handler: () => void) => {
  const element = document.querySelector<HTMLButtonElement>(`#${id}`); if (!element) throw new Error(`Missing ${id} button.`);
  element.addEventListener('click', () => { try { handler(); } catch (error) { write(error instanceof Error ? error.message : String(error)); } });
};
let clipboardText = '';
const clipboard = { async writeText(text: string) { clipboardText = text; }, async readText() { return clipboardText; } };
const selected = () => ({ nodeIds: canvas.getSelectedNodes().map(node => node.id), edgeIds: canvas.getSelectedEdges().map(edge => edge.id) });
const confirmCut = document.querySelector<HTMLInputElement>('#confirm-cut');
if (!confirmCut) throw new Error('Cut confirmation control is missing.');
const clipboardEditor = {
  async copy() { try { await copyWorkflowSelection(canvas.graphState, clipboard, selected()); write('Selection copied.'); } catch (error) { write(`Copy failed: ${error instanceof Error ? error.message : String(error)}`); } },
  async cut() { try { const outcome = await binding.editAsync(request => cutWorkflowSelection(canvas.graphState, clipboard, { ...selected(), confirmDelete: () => confirmCut.checked, request }), choose); write(`Cut: ${outcome}.`); } catch (error) { write(`Cut failed: ${error instanceof Error ? error.message : String(error)}`); } },
  async paste() { try { const outcome = await binding.editAsync(request => pasteWorkflowSelection(canvas.graphState, clipboard, { request }), choose); write(`Paste: ${outcome}.`); } catch (error) { write(`Paste failed: ${error instanceof Error ? error.message : String(error)}`); } },
};
const unbindClipboard = bindClipboardShortcuts(host, clipboardEditor);
button('copy', () => { void clipboardEditor.copy(); });
button('cut', () => { void clipboardEditor.cut(); });
button('paste', () => { void clipboardEditor.paste(); });
let nextId = 0;
const historyAction = (direction: 'undo' | 'redo') => {
  try { write(`${direction === 'undo' ? 'Undo' : 'Redo'}: ${binding[direction](choose)}.`); }
  catch (error) { write(error instanceof Error ? error.message : String(error)); }
};
button('undo', () => historyAction('undo'));
button('redo', () => historyAction('redo'));
const historyShortcut = (event: KeyboardEvent) => {
  if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.ctrlKey === event.metaKey || typeof event.key !== 'string') return;
  const key = event.key.toLowerCase();
  const redoWithY = key === 'y' && event.ctrlKey && !event.shiftKey;
  if (key !== 'z' && !redoWithY) return;
  const ElementType = host.ownerDocument.defaultView?.Element; const path = event.composedPath(); const end = path.indexOf(host);
  if (!ElementType || end < 0) return;
  if (!canvasRoot || !path.includes(canvasRoot)) return;
  const protectedTarget = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="searchbox"],[data-workflow-no-keys],.nokey';
  if (path.some(item => item instanceof ElementType && item.closest(protectedTarget))) return;
  if (path.slice(0, end + 1).filter(item => item instanceof ElementType && item.classList.contains('graphkit-canvas')).length > 1) return;
  event.preventDefault(); historyAction(redoWithY || event.shiftKey ? 'redo' : 'undo');
};
host.addEventListener('keydown', historyShortcut);
button('insert', () => binding.edit(() => {
  const before = canvas.graphState.getSnapshot(); let id: string;
  do { id = `added-${++nextId}`; } while (before.nodes.some(node => node.id === id));
  const node: WorkflowCanvasNode = { id, label: 'New step', position: { x: 180, y: 260 }, resizable: true };
  write(`Insert: ${applyPathEdit(canvas.graphState, { before, after: { ...before, nodes: [...before.nodes, node] } }, choose)}.`);
}));
const deleteSelection = async (selection: { nodes?: string[]; edges?: string[] }) => {
  try {
    const outcome = await binding.editAsync(async request => {
      const before = canvas.graphState.getSnapshot();
      const temporary = createGraphState(before, { onBeforeDelete: () => confirmCut.checked });
      try {
        const result = await temporary.deleteElements(selection);
        if (result.status !== 'committed') return 'cancelled';
        return applyPathEdit(canvas.graphState, { before, after: temporary.getSnapshot() }, request);
      } finally { temporary.destroy(); }
    }, choose);
    write(`Delete: ${outcome}.`);
  } catch (error) { write(`Delete failed: ${error instanceof Error ? error.message : String(error)}`); }
};
button('delete', () => { const value = selected(); if (!value.nodeIds.length && !value.edgeIds.length) { write('Select a node or connection first.'); return; } void deleteSelection({ nodes: value.nodeIds, edges: value.edgeIds }); });
button('group', () => binding.edit(() => {
  const before = canvas.graphState.getSnapshot(); const ids = before.nodes.filter(node => node.selected).map(node => node.id);
  if (!ids.length) { write('Select a node first.'); return; }
  let id: string; do { id = `group-${++nextId}`; } while (before.nodes.some(node => node.id === id));
  const group: WorkflowCanvasNode = { id, label: 'Group', position: { x: 0, y: 0 }, width: 500, height: 300, group: { expanded: true, collapsible: true } };
  write(`Group: ${applyPathEdit(canvas.graphState, { before, after: { ...before, nodes: createWorkflowGroup(before.nodes, group, ids) } }, choose)}.`);
}));
button('reparent', () => binding.edit(() => {
  const before = canvas.graphState.getSnapshot(); const group = before.nodes.find(node => node.group && !node.selected);
  const ids = before.nodes.filter(node => node.selected && node.id !== group?.id).map(node => node.id);
  if (!group || !ids.length) { write('Select nodes and leave a destination group unselected.'); return; }
  const after = { ...before, nodes: reparentWorkflowNodes(before.nodes, ids, group.id) };
  write(`Reparent: ${applyPathEdit(canvas.graphState, { before, after }, choose)}.`);
}));
button('align', () => {
  alignmentDecision = choose(); alignmentProposed = false;
  try {
    const outcome = binding.edit(() => canvas.alignSelected('left'));
    write(`Align: ${alignmentDecision === 'defer' && alignmentProposed ? 'proposed' : outcome}.`);
  } finally { alignmentDecision = undefined; }
});
canvas.on('groupToggle', event => {
  const before = canvas.graphState.getSnapshot();
  const after = { ...before, nodes: before.nodes.map(node => node.id === event.id && node.group ? { ...node, group: { ...node.group, expanded: event.expanded } } : node) };
  const temporary = createGraphState(before);
  try {
    // Obtain a host decision on the concrete graph proposal before changing canvas state.
    const decision = applyPathEdit(temporary, { before, after }, choose);
    if (decision !== 'committed') { write(`Group toggle: ${decision}.`); return; }
    const committed = binding.edit(() => canvas.applyGroupLayout(event.requestId, after)); write(`Group toggle: ${committed ? 'committed' : 'cancelled'}.`);
  } finally { temporary.destroy(); }
});
const root = host.querySelector<HTMLElement>('.graphkit-canvas'); if (!root) throw new Error('Canvas root is missing.');
const interactions = installWorkflowEditorInteractions({ root, canvas,
  onError: error => write(`Action failed: ${error instanceof Error ? error.message : String(error)}`),
  actions: target => target.kind === 'pane' ? [] : [{ id: 'delete', label: 'Delete', run: (item: WorkflowContextTarget) => deleteSelection(item.kind === 'node' ? { nodes: [item.id] } : item.kind === 'edge' ? { edges: [item.id] } : item.kind === 'selection' ? { nodes: item.ids, edges: item.edgeIds } : {}) }],
  onDrop: (payload, position) => binding.edit(() => {
    const before = canvas.graphState.getSnapshot(); let id: string; do { id = `external-${++nextId}`; } while (before.nodes.some(node => node.id === id));
    const node: WorkflowCanvasNode = { id, label: 'External step', position, data: payload.data };
    const outcome = applyPathEdit(canvas.graphState, { before, after: { ...before, nodes: [...before.nodes, node] } }, choose); write(`External drop: ${outcome}.`); return outcome;
  }),
});
button('add-external', () => { const rect = root.getBoundingClientRect(); void interactions.drop({ version: 1, type: 'step', data: { origin: 'host' } }, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }).catch(error => write(`External drop failed: ${error instanceof Error ? error.message : String(error)}`)); });
button('external', () => {
  const before = canvas.graphState.getSnapshot();
  if (!before.nodes.length) return;
  canvas.graphState.sync({ ...before, nodes: before.nodes.map((node, index) => index === 0 ? { ...node, label: `${node.label} (external)` } : node) });
  write('External update applied; stale history cleared.');
});
window.addEventListener('pagehide', (event) => { if (!event.persisted) { host.removeEventListener('keydown', historyShortcut); unbindClipboard(); interactions.destroy(); binding.dispose(); canvas.destroy(); } });
