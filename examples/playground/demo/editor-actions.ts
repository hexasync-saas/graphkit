import '@beehexa/graphkit/theme.css';
import { applyPathEdit, createWorkflowCanvas, installWorkflowEditorInteractions, planInsertExistingNodeOnEdge, planInsertNodeOnEdge, WORKFLOW_NODE_MIME, type WorkflowCanvasNode, type WorkflowCanvasGraph, type WorkflowContextTarget } from '@beehexa/graphkit';
import './style.css';
import { bindWorkflowHistory } from './history-binding.js';

const host = document.querySelector<HTMLElement>('#canvas'); const status = document.querySelector<HTMLElement>('#status');
const choice = document.querySelector<HTMLSelectElement>('#menu-target'); const decision = document.querySelector<HTMLSelectElement>('#decision');
const menuButton = document.querySelector<HTMLButtonElement>('#show-menu'); const add = document.querySelector<HTMLButtonElement>('#add-step'); const insert = document.querySelector<HTMLButtonElement>('#insert-on-edge'); const insertExisting = document.querySelector<HTMLButtonElement>('#insert-existing'); const tile = document.querySelector<HTMLElement>('#external-step');
if (!host || !status || !choice || !decision || !menuButton || !add || !insert || !insertExisting || !tile) throw new Error('Editor actions demo elements are missing.');
const rejectConnections = document.querySelector<HTMLInputElement>('#reject-connections');
if (!rejectConnections) throw new Error('Connection validation control is missing.');
const validateConnection = () => !rejectConnections.checked;
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'source', label: 'Source', position: { x: 50, y: 80 } }, { id: 'target', label: 'Target', position: { x: 430, y: 80 } }], edges: [{ id: 'source-target', source: 'source', target: 'target' }] }, { connection: { validate: validateConnection }, onBeforeDelete: ({ nodes, edges }) => window.confirm(`Delete ${nodes.length} step(s) and ${edges.length} connection(s)?`), onShortcut(action, event) {
  if (action !== 'delete') return false;
  const nodes = canvas.getSelectedNodes().map(node => node.id); const edges = canvas.getSelectedEdges().map(edge => edge.id);
  if (!nodes.length && !edges.length) return false;
  if (!event.repeat) void deleteSelection({ nodes, edges }).catch(report);
  return true;
}, onNodeDropOnEdge: ({ nodeId, edgeId, before, afterMove }) => { try { return insertNode(nodeId, edgeId, before, afterMove); } catch (error) { report(error); return 'cancelled'; } } });
const history = bindWorkflowHistory(canvas);
const choose = () => decision.value === 'reject' ? 'reject' as const : decision.value === 'defer' ? 'defer' as const : 'accept' as const;
const root = host.querySelector<HTMLElement>('.graphkit-canvas'); if (!root) throw new Error('Canvas is not mounted.');
const report = (error: unknown) => { status.textContent = `Could not complete action: ${error instanceof Error ? error.message : String(error)}`; };
let sequence = 0;
async function deleteSelection(selection: { nodes?: string[]; edges?: string[] }) {
  const prepared = await canvas.graphState.prepareDeletion!(selection);
  if (!prepared) { status.textContent = 'Deletion cancelled.'; return; }
  const choice = choose();
  if (choice !== 'accept') { status.textContent = choice === 'reject' ? 'Deletion cancelled.' : 'Deletion proposed to the host.'; return; }
  const result = history.edit(() => prepared.commit());
  status.textContent = result.status === 'committed' ? `Deleted ${result.nodes.length} step(s) and ${result.edges.length} connection(s).` : result.status === 'cancelled' ? 'Deletion cancelled.' : result.status === 'proposed' ? 'Deletion proposed to the host.' : `Deletion partially applied: ${result.nodes.length} step(s) and ${result.edges.length} connection(s).`;
}
const splitGeometry = () => ({ defaultOrigin: canvas.getNodeGeometryPolicy().nodeOrigin, parentPolicy: canvas.getNodeGeometryPolicy().parentPolicy, measureNode: (node: WorkflowCanvasNode) => canvas.getNodeAbsoluteBounds(node.id) });
function insertNode(nodeId: string, edgeId: string, before: WorkflowCanvasGraph, afterMove: WorkflowCanvasGraph) {
  const node = afterMove.nodes.find(item => item.id === nodeId); if (!node) throw new Error('Node no longer exists.');
  const inputHandle = node.handles?.find(handle => handle.kind === 'target' && handle.connectable !== false && handle.canEnd !== false)?.id ?? null;
  const outputHandle = node.handles?.find(handle => handle.kind === 'source' && handle.connectable !== false && handle.canStart !== false)?.id ?? null;
  let outgoingEdgeId: string; do { outgoingEdgeId = `split-${++sequence}`; } while (before.edges.some(edge => edge.id === outgoingEdgeId));
  const split = planInsertExistingNodeOnEdge({ nodes: [...afterMove.nodes], edges: [...afterMove.edges] }, { nodeId, edgeId, outgoingEdgeId, inputHandle, outputHandle, validate: validateConnection, ...splitGeometry() });
  const result = applyPathEdit(canvas.graphState, { before: { nodes: [...before.nodes], edges: [...before.edges] }, after: split.after }, choose);
  status.textContent = result === 'committed' ? 'Step inserted on connection.' : `Step insertion ${result}.`;
  return result;
}
const interactions = installWorkflowEditorInteractions({ root, canvas, onError: report,
  actions: (target) => {
    const items = [{ id: 'describe', label: 'Describe target', run: (item: WorkflowContextTarget) => { status.textContent = `Actions for ${item.kind}${'id' in item ? ` ${item.id}` : ''}.`; } }];
    if (target.kind !== 'pane') items.push({ id: 'delete', label: 'Delete', run: async (item: WorkflowContextTarget) => {
      const selection = item.kind === 'node' ? { nodes: [item.id] } : item.kind === 'edge' ? { edges: [item.id] } : item.kind === 'selection' ? { nodes: item.ids, edges: item.edgeIds ?? [] } : {};
      await deleteSelection(selection);
    } });
    return items;
  },
  onDrop: (payload, position, edgeId) => {
    if (payload.type !== 'step') throw new Error('Only step payloads are supported.');
    const graph = canvas.graphState.getSnapshot(); let id: string;
    do { id = `external-${++sequence}`; } while (graph.nodes.some((node) => node.id === id));
    const node: WorkflowCanvasNode = { id, label: 'External step', position: edgeId ? { x: position.x - 120, y: position.y - 24 } : position, width: 240, height: 48, data: payload.data };
    let outgoingId = `${id}-out`; let suffix = 1; while (graph.edges.some(edge => edge.id === outgoingId)) outgoingId = `${id}-out-${++suffix}`;
    const plan = edgeId ? planInsertNodeOnEdge(graph, { edgeId, node, outgoingEdgeId: outgoingId, validate: validateConnection, ...splitGeometry() }) : { before: graph, after: { ...graph, nodes: [...graph.nodes, node] } };
    const result = history.edit(() => applyPathEdit(canvas.graphState, plan, choose));
    status.textContent = result === 'committed' ? edgeId ? 'External step inserted on connection.' : 'External step added.' : `External step ${result}.`; return result;
  },
});
const selectedTarget = (): WorkflowContextTarget => choice.value === 'node' ? { kind: 'node', id: 'source' } : choice.value === 'edge' ? { kind: 'edge', id: 'source-target' } : choice.value === 'selection' ? { kind: 'selection', ids: canvas.getSelectedNodes().map((node) => node.id), edgeIds: canvas.getSelectedEdges().map((edge) => edge.id) } : { kind: 'pane' };
menuButton.addEventListener('click', () => { const rect = menuButton.getBoundingClientRect(); interactions.openMenu(selectedTarget(), { x: rect.left, y: rect.bottom }); });
const payload = { version: 1, type: 'step', data: { origin: 'host panel' } } as const;
tile.addEventListener('dragstart', (event) => { event.dataTransfer?.setData(WORKFLOW_NODE_MIME, JSON.stringify(payload)); });
const touchPreview = document.createElement('div'); touchPreview.setAttribute('aria-hidden', 'true'); touchPreview.textContent = 'External step';
Object.assign(touchPreview.style, { position: 'fixed', pointerEvents: 'none', zIndex: '2147483647', padding: 'var(--bh-space-100)', background: 'var(--bh-diagram-panel-bg)', color: 'var(--bh-diagram-node-title)', border: 'var(--bh-border-width-default) solid var(--bh-diagram-panel-border)', borderRadius: 'var(--bh-radius-100)' });
interactions.bindTouchSource(tile, { payload: () => payload, onPreview(point) { if (!point) { touchPreview.remove(); return; } touchPreview.style.left = `${point.x + 12}px`; touchPreview.style.top = `${point.y + 12}px`; if (!touchPreview.isConnected) document.body.append(touchPreview); } });
add.addEventListener('click', () => { const rect = root.getBoundingClientRect(); void interactions.drop(payload, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }).catch(report); });
insert.addEventListener('click', () => {
  const selected = canvas.getSelectedEdges();
  if (selected.length !== 1) { status.textContent = 'Select exactly one connection first.'; return; }
  const edge = selected[0]!; const source = canvas.getNodeBounds(edge.source); const target = canvas.getNodeBounds(edge.target);
  if (!source || !target) { status.textContent = 'Connection endpoints must be visible.'; return; }
  const point = canvas.flowToScreenPosition({ x: (source.x + source.width / 2 + target.x + target.width / 2) / 2, y: (source.y + source.height / 2 + target.y + target.height / 2) / 2 });
  void interactions.drop(payload, point, edge.id).catch(report);
});
insertExisting.addEventListener('click', () => {
  try {
    const nodes = canvas.getSelectedNodes(); const edges = canvas.getSelectedEdges();
    if (nodes.length !== 1 || edges.length !== 1) { status.textContent = 'Select one step and one connection first.'; return; }
    const before = canvas.graphState.getSnapshot(); const node = nodes[0]!; const edge = edges[0]!;
    const source = canvas.getNodeBounds(edge.source); const target = canvas.getNodeBounds(edge.target); const bounds = canvas.getNodeBounds(node.id);
    if (!source || !target || !bounds || node.parentId) { status.textContent = 'Select a visible top-level step and connection.'; return; }
    const position = { x: (source.x + source.width / 2 + target.x + target.width / 2) / 2 - bounds.width / 2 + (node.origin?.[0] ?? 0) * bounds.width, y: (source.y + source.height / 2 + target.y + target.height / 2) / 2 - bounds.height / 2 + (node.origin?.[1] ?? 0) * bounds.height };
    history.edit(() => insertNode(node.id, edge.id, before, { ...before, nodes: before.nodes.map(item => item.id === node.id ? { ...item, position } : item) }));
  } catch (error) { report(error); }
});
document.querySelector<HTMLButtonElement>('#undo')!.addEventListener('click', () => { try { status.textContent = `Undo: ${history.undo(choose)}.`; } catch (error) { report(error); } });
document.querySelector<HTMLButtonElement>('#redo')!.addEventListener('click', () => { try { status.textContent = `Redo: ${history.redo(choose)}.`; } catch (error) { report(error); } });
window.addEventListener('pagehide', (event) => { if (!event.persisted) { interactions.destroy(); history.dispose(); canvas.destroy(); } });
