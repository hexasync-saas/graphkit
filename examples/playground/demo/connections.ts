import '@beehexa/graphkit/theme.css';
import { applyPathEdit, executeReconnectDrop, executeReconnectWithGhostCleanup, createWorkflowCanvas, findProximityConnection, materializeConnectionPlan, planGhostConnection, planMultiConnection, type PlannedConnection, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasGraph, type WorkflowCanvasNode, type WorkflowConnectionLineContext, type WorkflowConnectionSessionEvent } from '@beehexa/graphkit';
import './style.css';
import { bindWorkflowHistory } from './history-binding';

const host = document.querySelector<HTMLElement>('#canvas');
const status = document.querySelector<HTMLElement>('#status');
if (!host || !status) throw new Error('Connection playground is missing required elements.');
const initial: WorkflowCanvasGraph = {
  nodes: [
    { id: 'one', label: 'Source one', position: { x: 30, y: 40 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'two', label: 'Source two', position: { x: 30, y: 150 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'review', label: 'Review', position: { x: 380, y: 90 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [],
};
let canvas: WorkflowCanvas;
let multiStart: { nodeId: string; kind: 'source' | 'target' } | undefined;
let defaultConnectionHistory = false;
const useDefaultConnection = () => {
  const decision = hostDecision();
  if (decision === 'reject') return 'cancelled' as const;
  if (decision === 'defer') return 'proposed' as const;
  history.history.begin(); defaultConnectionHistory = true;
  return undefined;
};
canvas = createWorkflowCanvas(host, initial, { connection: { lineRenderer: (container, initialContext) => {
  const paths = new Map<string, SVGPathElement>();
  const render = (context: Readonly<WorkflowConnectionLineContext>) => {
    const enabled = document.querySelector<HTMLInputElement>('#multi-on-connect')?.checked;
    const selected = enabled && multiStart?.kind === 'source' ? canvas.graphState.getSnapshot().nodes.filter((node) => node.selected && !node.hidden && node.connectable !== false && node.id !== multiStart!.nodeId && node.handles?.some((handle) => handle.kind === 'source' && handle.connectable !== false && handle.canStart !== false)) : [];
    const starts = [{ id: multiStart?.nodeId ?? '', point: context.from }, ...selected.flatMap((node) => { const box = canvas.getNodeBounds(node.id); return box ? [{ id: node.id, point: { x: box.x + box.width, y: box.y + box.height / 2 } }] : []; })];
    const retained = new Set<string>();
    for (const { id, point } of starts) {
      retained.add(id);
      let path = paths.get(id);
      if (!path) { path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.multiConnectionPreview = ''; paths.set(id, path); container.append(path); }
      path.setAttribute('d', `M${point.x} ${point.y} L${context.to.x} ${context.to.y}`); path.setAttribute('fill', 'none'); path.setAttribute('stroke', context.valid === false ? 'var(--bh-color-text-danger)' : 'var(--bh-diagram-edge)'); path.setAttribute('stroke-width', '2');
    }
    for (const [id, path] of paths) if (!retained.has(id)) { path.remove(); paths.delete(id); }
  };
  render(initialContext); return { update: render, dispose: () => { paths.clear(); container.replaceChildren(); } };
}, onCommit: (connection, reconnect) => {
  if (reconnect) {
    const graph = canvas.graphState.getSnapshot(); const old = graph.edges.find((edge) => edge.id === reconnect.edgeId);
    const ghostIds = old ? graph.nodes.filter((node) => isGhost(node) && (node.id === old.source || node.id === old.target)).map((node) => node.id) : [];
    if (!old || !ghostIds.length) return useDefaultConnection();
    const replacement = { ...old, ...connection };
    runReconnect(replacement, ghostIds);
    return 'proposed';
  }
  const enabled = document.querySelector<HTMLInputElement>('#multi-on-connect');
  if (!enabled?.checked) return useDefaultConnection();
  const graph = canvas.graphState.getSnapshot();
  if (multiStart?.kind !== 'source' || multiStart.nodeId !== connection.source) return useDefaultConnection();
  const selected = graph.nodes.filter((node) => (node.selected || node.id === connection.source) && !node.hidden && node.connectable !== false && node.id !== connection.target);
  if (selected.length < 2) return useDefaultConnection();
  const connections: PlannedConnection[] = [];
  for (const node of selected) {
    const handle = node.handles?.find((item) => item.kind === 'source' && item.id === connection.sourceHandle && item.connectable !== false && item.canStart !== false)
      ?? node.handles?.find((item) => item.kind === 'source' && item.connectable !== false && item.canStart !== false);
    if (!handle) return 'cancelled';
    connections.push({ source: node.id, sourceHandle: handle.id, target: connection.target, targetHandle: connection.targetHandle });
  }
  const used = new Set(graph.edges.map((edge) => edge.id));
  const changes = planMultiConnection(graph, connections, { createEdge: (item) => { const id = nextId('multi', used); used.add(id); return { id, ...item }; } });
  if (!changes) return 'cancelled';
  const outcome = history.edit(() => applyPathEdit(canvas.graphState, materializeConnectionPlan(graph, changes), hostDecision));
  status.textContent = outcome === 'committed' ? `Connected ${connections.length} selected sources.` : `Multiple connection ${outcome}.`;
  return outcome;
} } });
const history = bindWorkflowHistory(canvas);
let pendingDrop: AbortController | undefined;
const runDrop = (edgeId: string, ghostIds: string[]) => {
  pendingDrop?.abort(); const controller = new AbortController(); pendingDrop = controller;
  void executeReconnectDrop(canvas.graphState, { edgeId, ghostIds, reason: 'empty', deleteOnEmpty: true, isGhost, signal: controller.signal,
    confirm: selection => window.confirm(`Remove nodes: ${selection.nodes.map(node => node.id).join(', ') || 'none'}\nRemove connections: ${selection.edges.map(edge => edge.id).join(', ') || 'none'}?`),
    request: hostDecision, transact: operation => history.edit(operation), onLateError: error => console.error('Pending reconnect deletion failed:', error),
  }).then(outcome => { if (!controller.signal.aborted) status.textContent = outcome === 'committed' ? 'Removed connection after confirmation.' : `Connection removal ${outcome}.`; })
    .catch(error => { if (!controller.signal.aborted) status.textContent = `Could not remove connection: ${error instanceof Error ? error.message : String(error)}`; })
    .finally(() => { if (pendingDrop === controller) pendingDrop = undefined; });
};
const runReconnect = (edge: WorkflowCanvasEdge, ghostIds: string[], addedNodes: WorkflowCanvasNode[] = []) => {
  pendingDrop?.abort(); const controller = new AbortController(); pendingDrop = controller;
  void executeReconnectWithGhostCleanup(canvas.graphState, edge, { ghostIds, isGhost, addedNodes, signal: controller.signal,
    confirm: selection => window.confirm(`Reconnect ${edge.id}. Remove nodes: ${selection.nodes.map(node => node.id).join(', ') || 'none'}\nRemove connections: ${selection.edges.map(item => item.id).join(', ') || 'none'}?`),
    request: hostDecision, transact: operation => history.edit(operation), onLateError: error => console.error('Pending reconnection failed:', error),
  }).then(outcome => { if (!controller.signal.aborted) status.textContent = outcome === 'committed' ? 'Connection completed; unused temporary endpoint removed.' : `Temporary reconnection ${outcome}.`; })
    .catch(error => { if (!controller.signal.aborted) status.textContent = `Could not reconnect: ${error instanceof Error ? error.message : String(error)}`; })
    .finally(() => { if (pendingDrop === controller) pendingDrop = undefined; });
};
const proximity = document.querySelector<HTMLInputElement>('#proximity');
const proximityParallel = document.querySelector<HTMLInputElement>('#proximity-parallel');
const ghostOnDrop = document.querySelector<HTMLInputElement>('#ghost-on-drop');
const deleteOnDrop = document.querySelector<HTMLInputElement>('#delete-on-drop');
const decision = document.querySelector<HTMLSelectElement>('#decision');
const canvasRoot = host.querySelector<HTMLElement>('.graphkit-canvas');
if (!proximity || !proximityParallel || !canvasRoot || !ghostOnDrop || !deleteOnDrop || !decision) throw new Error('Connection controls are missing.');
const preview = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
const previewLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
Object.assign(preview.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' });
previewLine.setAttribute('stroke', 'var(--bh-diagram-edge)'); previewLine.setAttribute('stroke-width', '2'); previewLine.setAttribute('stroke-dasharray', '5 4');
previewLine.dataset.proximityPreview = ''; previewLine.style.display = 'none'; preview.append(previewLine); canvasRoot.append(preview);
let candidate: PlannedConnection | null = null;
const clearPreview = () => { candidate = null; previewLine.style.display = 'none'; };
const drawPreview = () => {
  const from = candidate && canvas.getNodeBounds(candidate.source); const to = candidate && canvas.getNodeBounds(candidate.target);
  if (!from || !to) { previewLine.style.display = 'none'; return; }
  const view = canvas.getViewport();
  previewLine.setAttribute('x1', String(view.x + (from.x + from.width / 2) * view.zoom)); previewLine.setAttribute('y1', String(view.y + (from.y + from.height / 2) * view.zoom));
  previewLine.setAttribute('x2', String(view.x + (to.x + to.width / 2) * view.zoom)); previewLine.setAttribute('y2', String(view.y + (to.y + to.height / 2) * view.zoom));
  previewLine.style.display = '';
};
let sequence = 0;
const nextId = (prefix: string, used: ReadonlySet<string>) => { let id: string; do { id = `${prefix}-${++sequence}`; } while (used.has(id)); return id; };
const hostDecision = (): 'accept' | 'reject' | 'defer' => decision.value === 'reject' ? 'reject' : decision.value === 'defer' ? 'defer' : 'accept';
let reconnectGhosts: string[] = [];
const isGhost = (node: { data?: unknown }) => Boolean((node.data as { ghost?: boolean } | undefined)?.ghost);
const isEmptyPaneDrop = (event: WorkflowConnectionSessionEvent) => {
  if (event.outcome !== 'invalid' || event.state.input !== 'pointer' || event.state.target) return false;
  const { x, y } = event.state.pointer;
  const hit = document.elementFromPoint(x, y);
  // A missing handle is not enough: drops on nodes, edges or controls are not empty-pane drops.
  return hit === canvasRoot || (hit instanceof HTMLElement && hit.hasAttribute('data-workflow-scene'));
};
const flowPoint = (point: { x: number; y: number }) => {
  const box = canvasRoot.getBoundingClientRect(); const view = canvas.getViewport();
  return { x: (point.x - box.left - view.x) / view.zoom, y: (point.y - box.top - view.y) / view.zoom };
};
canvas.on('connection', (event) => {
  if ((event.type === 'connectEnd' || event.type === 'clickConnectEnd') && defaultConnectionHistory) {
    defaultConnectionHistory = false;
    history.history.commit();
  }
  if ((event.type === 'connectStart' || event.type === 'clickConnectStart') && !event.state.reconnect) {
    multiStart = { nodeId: event.state.start.nodeId, kind: event.state.start.kind };
  }
  if (event.type === 'reconnectStart') {
    multiStart = undefined;
    const graph = canvas.graphState.getSnapshot(); const edge = graph.edges.find((item) => item.id === event.state.reconnect?.edgeId);
    reconnectGhosts = edge ? graph.nodes.filter((node) => isGhost(node) && (node.id === edge.source || node.id === edge.target)).map((node) => node.id) : [];
    return;
  }
  if (event.type !== 'connectEnd' && event.type !== 'reconnectEnd') return;
  multiStart = undefined;
  if (event.type === 'connectEnd' && event.state.reconnect) return;
  try {
    const graph = canvas.graphState.getSnapshot(); const reconnect = event.state.reconnect;
    if (reconnect && event.outcome === 'committed') { reconnectGhosts = []; return; }
    if (!isEmptyPaneDrop(event)) { if (reconnect) reconnectGhosts = []; return; }
    if (reconnect && deleteOnDrop.checked) {
      runDrop(reconnect.edgeId, reconnectGhosts);
      reconnectGhosts = []; return;
    }
    if (!ghostOnDrop.checked) return;
    const nodeId = nextId('temporary', new Set(graph.nodes.map((node) => node.id)));
    const point = flowPoint(event.state.pointer);
    const ghostKind = reconnect ? reconnect.endpoint === 'source' ? 'source' : 'target' : event.state.start.kind === 'source' ? 'target' : 'source';
    const node: WorkflowCanvasNode = { id: nodeId, label: 'Temporary endpoint', position: point, width: 32, height: 32, data: { ghost: true }, handles: [{ id: 'ghost', kind: ghostKind, side: ghostKind === 'source' ? 'right' : 'left' }] };
    if (reconnect) {
      const old = graph.edges.find((edge) => edge.id === reconnect.edgeId); if (!old) return;
      const edge = reconnect.endpoint === 'source' ? { ...old, source: nodeId, sourceHandle: 'ghost' } : { ...old, target: nodeId, targetHandle: 'ghost' };
      runReconnect(edge, reconnectGhosts, [node]);
      reconnectGhosts = []; return;
    }
    const start = event.state.start;
    const connection = start.kind === 'source' ? { source: start.nodeId, sourceHandle: start.id, target: nodeId, targetHandle: 'ghost' } : { source: nodeId, sourceHandle: 'ghost', target: start.nodeId, targetHandle: start.id };
    const edgeId = nextId('temporary-edge', new Set(graph.edges.map((edge) => edge.id)));
    const changes = planGhostConnection(graph, { node, connection, createEdge: (item) => ({ id: edgeId, ...item, data: { temporary: true } }) });
    if (!changes) return;
    const outcome = history.edit(() => applyPathEdit(canvas.graphState, materializeConnectionPlan(graph, changes), hostDecision));
    status.textContent = outcome === 'committed' ? 'Created a temporary endpoint and connection.' : `Temporary connection ${outcome}.`;
  } catch (error) { status.textContent = `Could not update connections: ${error instanceof Error ? error.message : String(error)}`; }
});
const onClick = (id: string, callback: () => string) => {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`);
  if (!button) throw new Error(`Missing ${id} button.`);
  button.addEventListener('click', () => { try { status.textContent = callback(); } catch (error) { status.textContent = `Could not update connections: ${error instanceof Error ? error.message : String(error)}`; } });
};
proximity.addEventListener('change', clearPreview);
proximityParallel.addEventListener('change', clearPreview);
canvas.on('viewportChange', drawPreview);
canvas.on('move', (event) => {
  if (!proximity.checked || event.type === 'cancel') { clearPreview(); return; }
  const moving = event.positions[0]?.id;
  if (!moving) { clearPreview(); return; }
  const graph = canvas.graphState.getSnapshot();
  const nodes = graph.nodes.flatMap((node) => { const box = canvas.getNodeBounds(node.id); return box && !(node.data as { ghost?: boolean } | undefined)?.ghost ? [{ id: node.id, x: box.x, y: box.y, hidden: node.hidden, connectable: node.connectable }] : []; });
  candidate = findProximityConnection(nodes, graph.edges, moving, 150, undefined, { allowParallelEdges: proximityParallel.checked });
  if (event.type !== 'end') { drawPreview(); return; }
  const selected = candidate; clearPreview();
  if (!selected) return;
  const used = new Set(graph.edges.map((edge) => edge.id));
  const changes = planMultiConnection(graph, [selected], { createEdge: (connection) => ({ id: nextId('nearby', used), source: connection.source, target: connection.target }) });
  if (!changes) return;
  const outcome = history.edit(() => applyPathEdit(canvas.graphState, materializeConnectionPlan(graph, changes), hostDecision));
  status.textContent = outcome === 'committed' ? 'Connected nearby nodes.' : `Nearby connection ${outcome}.`;
});

onClick('multi', () => {
  const graph = canvas.graphState.getSnapshot();
  const sources = graph.nodes.filter((node) => node.selected && node.id !== 'review');
  if (!sources.length) return 'Select one or more source nodes first.';
  const used = new Set(graph.edges.map((edge) => edge.id));
  const connections = sources.map((node): PlannedConnection => ({ source: node.id, target: 'review' }));
  const changes = planMultiConnection(graph, connections, { createEdge: (connection): WorkflowCanvasEdge => {
    const id = nextId('link', used); used.add(id); return { id, source: connection.source, target: connection.target };
  } });
  if (!changes) return 'No connections were created.';
  const outcome = history.edit(() => applyPathEdit(canvas.graphState, materializeConnectionPlan(graph, changes), hostDecision));
  return outcome === 'committed' ? `Created ${sources.length} connections.` : `Connection change ${outcome}.`;
});

onClick('ghost', () => {
  const graph = canvas.graphState.getSnapshot();
  const source = graph.nodes.find((node) => node.selected && node.id !== 'review' && !(node.data as { ghost?: boolean } | undefined)?.ghost);
  if (!source) return 'Select a source node first.';
  const nodeId = nextId('temporary', new Set(graph.nodes.map((node) => node.id)));
  const edgeId = nextId('temporary-edge', new Set(graph.edges.map((edge) => edge.id)));
  const node = { id: nodeId, label: 'Temporary endpoint', position: { x: 360, y: 230 }, data: { ghost: true } };
  const changes = planGhostConnection(graph, { node, connection: { source: source.id, target: nodeId }, createEdge: (connection) => ({ id: edgeId, source: connection.source, target: connection.target, data: { temporary: true } }) });
  if (!changes) return 'No temporary endpoint was created.';
  const outcome = history.edit(() => applyPathEdit(canvas.graphState, materializeConnectionPlan(graph, changes), hostDecision));
  return outcome === 'committed' ? 'Created a temporary endpoint and connection.' : `Temporary connection ${outcome}.`;
});

onClick('delete', () => {
  const graph = canvas.graphState.getSnapshot();
  const edge = graph.edges.find((item) => (item.data as { temporary?: boolean } | undefined)?.temporary);
  if (!edge) return 'There is no temporary connection to remove.';
  runDrop(edge.id, [edge.source, edge.target]);
  return 'Confirm removal of the temporary connection.';
});
onClick('undo', () => `Undo: ${history.undo(() => 'accept')}.`);
onClick('redo', () => `Redo: ${history.redo(() => 'accept')}.`);
onClick('reset', () => { pendingDrop?.abort(); clearPreview(); history.history.clear(); canvas.setGraph(initial); return 'Connections reset.'; });
window.addEventListener('pagehide', (event) => { if (!event.persisted) { pendingDrop?.abort(); history.dispose(); canvas.destroy(); } });
