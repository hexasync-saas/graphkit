import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, createWorkflowLayeredLayout, type WorkflowCanvasGraph, type WorkflowCanvasGroupFlipMeasurement } from '@beehexa/graphkit';
import { bindWorkflowHistory } from './history-binding.js';
import './style.css';

const get = <T extends HTMLElement>(id: string): T => { const element = document.getElementById(id); if (!element) throw new Error(`Missing ${id}.`); return element as T; };
const status = get<HTMLElement>('status'); const decision = get<HTMLSelectElement>('decision');
const acceptProposal = get<HTMLButtonElement>('accept-proposal');
const graph: WorkflowCanvasGraph = { nodes: [
  { id: 'held', label: 'Held group', position: { x: 80, y: 140 }, width: 240, height: 120, group: { expanded: true } },
  { id: 'saved', label: 'Saved step', parentId: 'held', position: { x: -35, y: -25 }, width: 140, height: 56 },
  { id: 'retry', label: 'Retry flow', position: { x: 500, y: 140 }, width: 240, height: 80, group: { expanded: false } },
  { id: 'read', label: 'Read', parentId: 'retry', position: { x: 16, y: 88 }, width: 140, height: 56 },
  { id: 'check', label: 'Check', parentId: 'retry', position: { x: 16, y: 260 }, width: 140, height: 56 },
  { id: 'save', label: 'Save', parentId: 'retry', position: { x: 16, y: 432 }, width: 140, height: 56 },
  { id: 'roomy', label: 'Roomy group', position: { x: 850, y: 140 }, width: 650, height: 400, group: { expanded: true } },
  { id: 'roomy-step', label: 'Review', parentId: 'roomy', position: { x: 16, y: 88 }, width: 140, height: 56 },
], edges: [{ id: 'read-check', source: 'read', target: 'check' }, { id: 'check-save', source: 'check', target: 'save' }, { id: 'retry-edge', source: 'save', target: 'read', label: 'Retry', layout: false }] };
const canvas = createWorkflowCanvas(get<HTMLElement>('canvas'), graph, { jumps: false, onBeforeDelete: ({ nodes, edges }) => window.confirm(`Delete ${nodes.length} step(s) and ${edges.length} connection(s)?`), onShortcut(action, event) {
  if (action !== 'delete') return false;
  const nodes = canvas.getSelectedNodes().map(node => node.id); const edges = canvas.getSelectedEdges().map(edge => edge.id);
  if (!nodes.length && !edges.length) return false;
  if (!event.repeat) void deleteSelection({ nodes, edges });
  return true;
} });
const history = bindWorkflowHistory(canvas, { transientMeasurements: true }); let active: AbortController | undefined; let sequence = 0; let disposed = false;
let pending: { requestId: number; graph: WorkflowCanvasGraph; lease: WorkflowCanvasGroupFlipMeasurement; revision: number } | undefined;
const cancel = () => { sequence++; active?.abort(); active = undefined; pending?.lease.dispose(); pending = undefined; acceptProposal.disabled = true; };
let pendingDelete = false;
async function deleteSelection(selection: { nodes: string[]; edges: string[] }) {
  if (pendingDelete || disposed) return;
  pendingDelete = true;
  try {
    const prepared = await canvas.graphState.prepareDeletion!(selection);
    if (disposed) return;
    if (!prepared) { status.textContent = 'Deletion cancelled.'; return; }
    cancel();
    if (disposed) return;
    const result = history.edit(() => prepared.commit());
    status.textContent = `Deletion ${result.status}.`;
  } catch (error) { if (disposed) console.error(error); else status.textContent = `Could not delete selection: ${error instanceof Error ? error.message : String(error)}`; }
  finally { pendingDelete = false; }
}
const off = canvas.on('groupToggle', event => {
  cancel(); const revision = sequence; const controller = new AbortController(); active = controller;
  const before = canvas.getSnapshot(); const next = { ...before, nodes: before.nodes.map(node => node.id === event.id && node.group ? { ...node, group: { ...node.group, expanded: event.expanded } } : node) };
  status.textContent = 'Preparing group layout…';
  void (async () => {
    const lease = canvas.prepareGroupFlipLayout(next, [event.id], { captureFrameHeaders: true, isCurrent: () => !disposed && revision === sequence && !controller.signal.aborted });
    try {
      const adapter = createWorkflowLayeredLayout({ pinned: lease.plan.pinned, headerAnchors: lease.plan.headerAnchors, headerOffset: lease.headerOffset, frameGrowth: { headers: lease.frameHeaders!, mode: 'fit-content' } });
      const positions = await adapter(lease.plan.graph, { direction: 'down', signal: controller.signal });
      if (disposed || revision !== sequence || controller.signal.aborted || !lease.isCurrent()) return;
      const updated = new Map(positions.map(item => [item.id, item]));
      const after = { ...lease.plan.graph, nodes: lease.plan.graph.nodes.map(node => { const item = updated.get(node.id); if (!item) return node; const next = { ...node, position: item.position, ...(item.width === undefined ? {} : { width: item.width }), ...(item.height === undefined ? {} : { height: item.height }) }; if ((item.width !== undefined && item.width !== node.width) || (item.height !== undefined && item.height !== node.height)) delete next.measured; return next; }) };
      if (decision.value === 'defer') { pending = { requestId: event.requestId, graph: after, lease, revision }; acceptProposal.disabled = false; status.textContent = 'Group layout proposed; waiting for the host.'; return; }
      if (decision.value !== 'accept') { status.textContent = 'Group layout rejected.'; return; }
      if (!lease.isCurrent() || revision !== sequence || disposed) return;
      const committed = history.edit(() => canvas.applyGroupLayout(event.requestId, after));
      status.textContent = committed ? 'Group layout applied.' : 'Group layout cancelled.';
    } finally { if (pending?.lease !== lease) lease.dispose(); }
  })().catch(error => { if (!disposed && revision === sequence && !controller.signal.aborted) status.textContent = `Could not lay out group: ${error instanceof Error ? error.message : String(error)}`; }).finally(() => { if (active === controller) active = undefined; });
});
acceptProposal.addEventListener('click', () => {
  const proposal = pending; if (!proposal) return;
  try {
    if (disposed || proposal.revision !== sequence || !proposal.lease.isCurrent()) { status.textContent = 'The proposed layout is stale.'; return; }
    const committed = history.edit(() => canvas.applyGroupLayout(proposal.requestId, proposal.graph)); status.textContent = committed ? 'Group layout applied.' : 'Group layout cancelled.';
  } catch (error) { status.textContent = `Could not apply group layout: ${error instanceof Error ? error.message : String(error)}`; }
  finally { proposal.lease.dispose(); if (pending === proposal) pending = undefined; acceptProposal.disabled = true; }
});
get<HTMLButtonElement>('undo').addEventListener('click', () => { cancel(); status.textContent = `Undo: ${history.undo(() => 'accept')}.`; });
get<HTMLButtonElement>('redo').addEventListener('click', () => { cancel(); status.textContent = `Redo: ${history.redo(() => 'accept')}.`; });
window.addEventListener('pagehide', event => { if (!event.persisted && !disposed) { disposed = true; cancel(); off(); history.dispose(); canvas.destroy(); } });
