import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, createWorkflowPersistence, createWorkflowGroup, reparentWorkflowNodes, planWorkflowUngroup, equivalentSelection, resolveWorkflowHierarchy, planInsertNodeOnEdge, applyPathEdit, type WorkflowCanvas, type WorkflowConnectionSessionEvent, type WorkflowUngroupEndpoint } from '@beehexa/graphkit';
import { bindWorkflowHistory } from './history-binding.js';
import './style.css';

const container = document.querySelector<HTMLElement>('#canvas');
const themeSelect = document.querySelector<HTMLSelectElement>('#theme');
const saveButton = document.querySelector<HTMLButtonElement>('#save');
const restoreButton = document.querySelector<HTMLButtonElement>('#restore');
const resetButton = document.querySelector<HTMLButtonElement>('#reset');
const saveGraphButton = document.querySelector<HTMLButtonElement>('#save-graph');
const restoreGraphButton = document.querySelector<HTMLButtonElement>('#restore-graph');
const resetGraphButton = document.querySelector<HTMLButtonElement>('#reset-graph');
const exportButton = document.querySelector<HTMLButtonElement>('#export');
const mountButton = document.querySelector<HTMLButtonElement>('#mount');
const updateGraphButton = document.querySelector<HTMLButtonElement>('#update-graph');
const status = document.querySelector<HTMLElement>('#status');
const connectionStatus = document.querySelector<HTMLElement>('#connection-status');
const selectionStatus = document.querySelector<HTMLElement>('#selection-status');
const alignButton = document.querySelector<HTMLButtonElement>('#align-left');
const alignMode = document.querySelector<HTMLSelectElement>('#align-mode');
const groupStatus = document.querySelector<HTMLElement>('#group-status');
const pathStatus = document.querySelector<HTMLElement>('#path-status');
const editEdge = document.querySelector<HTMLSelectElement>('#edit-edge');
const addControlPoint = document.querySelector<HTMLButtonElement>('#add-control-point');
const removeControlPoint = document.querySelector<HTMLButtonElement>('#remove-control-point');
const insertStep = document.querySelector<HTMLButtonElement>('#insert-step');
const createGroupButton = document.querySelector<HTMLButtonElement>('#create-group');
const targetGroup = document.querySelector<HTMLSelectElement>('#target-group');
const reparentButton = document.querySelector<HTMLButtonElement>('#reparent');
const ungroupButton = document.querySelector<HTMLButtonElement>('#ungroup');
const ungroupMapping = document.querySelector<HTMLFieldSetElement>('#ungroup-mapping');
const ungroupEndpoint = document.querySelector<HTMLElement>('#ungroup-endpoint');
const ungroupNode = document.querySelector<HTMLSelectElement>('#ungroup-node');
const ungroupHandle = document.querySelector<HTMLSelectElement>('#ungroup-handle');
const ungroupNext = document.querySelector<HTMLButtonElement>('#ungroup-next');
const ungroupCancel = document.querySelector<HTMLButtonElement>('#ungroup-cancel');
const undoGroupButton = document.querySelector<HTMLButtonElement>('#undo-group');
const redoGroupButton = document.querySelector<HTMLButtonElement>('#redo-group');
const find = document.querySelector<HTMLInputElement>('#find');
const previous = document.querySelector<HTMLButtonElement>('#previous');
const next = document.querySelector<HTMLButtonElement>('#next');
const matches = document.querySelector<HTMLElement>('#matches');
const resultList = document.querySelector<HTMLElement>('#find-results');
const direction = document.querySelector<HTMLSelectElement>('#trace-direction');
const depth = document.querySelector<HTMLSelectElement>('#trace-depth');
const traceButton = document.querySelector<HTMLButtonElement>('#trace');
const clearTrace = document.querySelector<HTMLButtonElement>('#clear-trace');
if (!container || !themeSelect || !saveButton || !restoreButton || !resetButton || !saveGraphButton || !restoreGraphButton || !resetGraphButton || !exportButton || !mountButton || !updateGraphButton || !status || !connectionStatus || !selectionStatus || !alignButton || !alignMode || !groupStatus || !pathStatus || !editEdge || !addControlPoint || !removeControlPoint || !insertStep || !createGroupButton || !targetGroup || !reparentButton || !ungroupButton || !ungroupMapping || !ungroupEndpoint || !ungroupNode || !ungroupHandle || !ungroupNext || !ungroupCancel || !undoGroupButton || !redoGroupButton || !find || !previous || !next || !matches || !resultList || !direction || !depth || !traceButton || !clearTrace) throw new Error('Playground elements are missing.');

let history: ReturnType<typeof bindWorkflowHistory>;
let connectionHistory = false;
const beginConnectionHistory = () => { history.history.begin(); connectionHistory = true; return undefined; };
let deleteEpoch = 0; let pendingDelete: number | undefined;
const cancelPendingDelete = () => { deleteEpoch++; pendingDelete = undefined; };
const confirmDeletion = ({ nodes, edges }: { nodes: readonly unknown[]; edges: readonly unknown[] }) => window.confirm(`Delete ${nodes.length} step(s) and ${edges.length} connection(s)?`);
const onShortcut = (action: string, event: KeyboardEvent) => {
  if (action === 'clear') { cancelPendingDelete(); return false; }
  if (action !== 'delete') return false;
  const nodes = canvas.getSelectedNodes().map(node => node.id); const edges = canvas.getSelectedEdges().map(edge => edge.id);
  if (!nodes.length && !edges.length) return false;
  if (!event.repeat && !pendingDelete) void deleteSelection({ nodes, edges });
  return true;
};
async function deleteSelection(selection: { nodes: string[]; edges: string[] }) {
  const target = canvas; const token = ++deleteEpoch; pendingDelete = token;
  try {
    const prepared = await target.graphState.prepareDeletion!(selection);
    if (token !== deleteEpoch || !mounted || canvas !== target) return;
    if (!prepared) { status.textContent = 'Deletion cancelled.'; return; }
    const result = history.edit(() => prepared.commit()); status.textContent = `Deletion ${result.status}.`;
  } catch (error) { if (token === deleteEpoch && mounted && canvas === target) status.textContent = `Could not delete selection: ${error instanceof Error ? error.message : String(error)}`; else console.error(error); }
  finally { if (pendingDelete === token) pendingDelete = undefined; }
}
let canvas = createWorkflowCanvas(container, {
  nodes: [
    { id: 'fetch', label: 'Fetch orders', resizable: true, resizeConstraints: { minWidth: 180, maxWidth: 320 }, position: { x: 80, y: 100 }, handles: [{ id: 'in', kind: 'target', side: 'left' }, { id: 'out', kind: 'source', side: 'right' }] },
    { id: 'transform', label: 'Transform order', connectOnBody: true, resizable: true, position: { x: 340, y: 100 }, handles: [{ id: 'in', kind: 'target', side: 'left' }, { id: 'out', kind: 'source', side: 'right' }] },
    { id: 'save', label: 'Save step data', position: { x: 900, y: 100 }, handles: [{ id: 'in', kind: 'target', side: 'left' }, { id: 'out', kind: 'source', side: 'right' }] },
  ],
  edges: [
    { id: 'fetch-transform', source: 'fetch', target: 'transform', editable: true },
    { id: 'transform-save', source: 'transform', target: 'save' },
    { id: 'fetch-save', source: 'fetch', target: 'save', label: 'Direct' },
    { id: 'save-transform', source: 'save', target: 'transform', label: 'Retry' },
  ],
}, { alignment: { tolerance: 5 }, connection: { reconnectReplaceId: false, onCommit: beginConnectionHistory }, onBeforeDelete: confirmDeletion, onShortcut });
history = bindWorkflowHistory(canvas);
const initialGraph = canvas.getSnapshot();
const initialViewport = canvas.getViewport();
const initialPositions = new Map(initialGraph.nodes.map((node) => [node.id, node.position]));
let results = canvas.search('');
let current = -1;
const unavailable = (label: string) => { status.textContent = `${label} is hidden or unavailable in the canvas.`; };
const previewResult = (node: typeof results[number]) => { if (!canvas.previewNode(node.id)) unavailable(node.label || node.id); };
const focusResult = (node: typeof results[number]) => { if (!canvas.focusNode(node.id)) unavailable(node.label || node.id); };
const updateActiveResult = () => {
  resultList.querySelectorAll('[role="option"]').forEach((option, index) => option.setAttribute('aria-selected', String(index === current)));
  if (current >= 0) find.setAttribute('aria-activedescendant', `find-result-${current}`);
  else find.removeAttribute('aria-activedescendant');
};
const updateMatches = () => {
  matches.textContent = results.length ? `${current < 0 ? 0 : current + 1} / ${results.length}` : 'No matching nodes';
  previous.disabled = next.disabled = results.length === 0;
  const fragment = document.createDocumentFragment();
  results.forEach((node, index) => {
    const item = document.createElement('li');
    item.id = `find-result-${index}`;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(index === current));
    item.textContent = `${node.label || node.id}${node.hidden ? ' (hidden)' : ''}`;
    item.addEventListener('mouseenter', () => { current = index; previewResult(node); updateActiveResult(); });
    item.addEventListener('mousedown', (event) => event.preventDefault());
    item.addEventListener('click', () => { current = index; canvas.previewNode(null); focusResult(node); updateMatches(); });
    fragment.append(item);
  });
  resultList.replaceChildren(fragment);
  updateActiveResult();
};
const refreshSearch = (preserveCurrent = false) => {
  const id = preserveCurrent && current >= 0 ? results[current]?.id : undefined;
  canvas.previewNode(null);
  results = canvas.search(find.value);
  current = id === undefined ? -1 : results.findIndex((node) => node.id === id);
  updateMatches();
};
const moveResult = (delta: number) => {
  if (!results.length) return;
  current = current < 0 ? (delta > 0 ? 0 : results.length - 1) : (current + delta + results.length) % results.length;
  focusResult(results[current]!);
  updateMatches();
};
find.addEventListener('input', () => refreshSearch());
find.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (results.length) {
      current = Math.max(0, Math.min(results.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)));
      previewResult(results[current]!);
      updateMatches();
    }
    event.preventDefault();
  } else if (event.key === 'Enter' && current >= 0) {
    canvas.previewNode(null); focusResult(results[current]!); event.preventDefault();
  } else if (event.key === 'Escape') {
    canvas.previewNode(null); current = -1; updateMatches();
  }
});
let mounted = true;
let exporting = false;
resultList.addEventListener('mouseleave', () => { if (mounted) canvas.previewNode(null); });
const showConnection = (event: WorkflowConnectionSessionEvent) => {
  if ((event.type === 'connectEnd' || event.type === 'clickConnectEnd') && connectionHistory) { connectionHistory = false; history.history.commit(); }
  if (event.type === 'clickConnectStart') connectionStatus.textContent = 'Select a compatible handle to finish the connection.';
  else if (event.type === 'connectStart') connectionStatus.textContent = 'Drag to a compatible handle to finish the connection.';
  else if (event.type === 'reconnectStart') connectionStatus.textContent = 'Drag the endpoint to a compatible handle.';
  else if (event.type === 'connect' || event.type === 'reconnect') {
    const action = event.type === 'connect' ? 'Connection' : 'Reconnection';
    const connection = event.state.connection;
    connectionStatus.textContent = connection ? `${action} ${connection.source} → ${connection.target} ${event.outcome === 'proposed' ? 'proposed to the host' : 'saved'}.` : `${action} ${event.outcome === 'proposed' ? 'proposed to the host' : 'saved'}.`;
  } else if (event.type === 'connectEnd' || event.type === 'clickConnectEnd' || event.type === 'reconnectEnd') {
    if (event.outcome === 'invalid') connectionStatus.textContent = 'No connection was saved: choose a compatible handle.';
    else if (event.outcome === 'cancelled') connectionStatus.textContent = 'Connection cancelled.';
    else if (event.outcome === 'error') connectionStatus.textContent = 'Connection failed.';
  }
};
const subscribeConnection = (target: WorkflowCanvas) => target.on('connection', showConnection);
const updateSelectionStatus = () => {
  const selected = canvas.getSnapshot().nodes.filter((node) => node.selected).map((node) => node.label || node.id);
  selectionStatus.textContent = selected.length ? `Selected: ${selected.join(', ')}.` : 'No steps selected.';
};
alignButton.addEventListener('click', () => {
  try {
    const modes = ['left', 'center-x', 'right', 'top', 'center-y', 'bottom'] as const;
    const mode = modes.find(value => value === alignMode.value);
    if (!mode) throw new Error('Choose a valid alignment.');
    const outcome = history.edit(() => canvas.alignSelected(mode));
    const name = alignMode.selectedOptions[0]?.textContent?.toLowerCase() ?? mode;
    selectionStatus.textContent = outcome === 'committed' ? `Selected steps aligned: ${name}.` : outcome === 'proposed' ? 'Alignment proposed to the host.' : 'Select at least two movable steps to align.';
  } catch (error) { selectionStatus.textContent = `Could not align steps: ${error instanceof Error ? error.message : String(error)}`; }
});
const updateGroupChoices = () => {
  const selected = targetGroup.value;
  const groups = canvas.getSnapshot().nodes.filter((node) => node.group);
  const options = document.createDocumentFragment();
  options.append(new Option('No group', ''));
  for (const group of groups) options.append(new Option(group.label || group.id, group.id));
  targetGroup.replaceChildren(options);
  if (groups.some((group) => group.id === selected)) targetGroup.value = selected;
};
const updateEdgeChoices = () => {
  const selected = editEdge.value; const edges = canvas.getSnapshot().edges;
  const options = document.createDocumentFragment();
  for (const edge of edges) options.append(new Option(`${edge.source} → ${edge.target} (${edge.id})`, edge.id));
  editEdge.replaceChildren(options);
  if (edges.some((edge) => edge.id === selected)) editEdge.value = selected;
};
const graphChanged = () => {
  refreshSearch(true); updateSelectionStatus(); updateGroupChoices(); updateEdgeChoices();
  updateGraphButton.textContent = canvas.getSnapshot().nodes.some((node) => node.id === 'review') ? 'Remove review step' : 'Add review step';
};
let unsubscribe = canvas.on('change', graphChanged);
updateSelectionStatus(); updateGroupChoices(); updateEdgeChoices();
let unsubscribeConnection = subscribeConnection(canvas);
const subscribeGroups = (target: WorkflowCanvas) => target.on('groupToggle', ({ id, expanded, requestId }) => {
  try {
    const graph = target.getSnapshot();
    const nodes = graph.nodes.map((node) => node.id === id && node.group ? { ...node, group: { ...node.group, expanded } } : node);
    if (history.edit(() => target.applyGroupLayout(requestId, { ...graph, nodes }))) groupStatus.textContent = `${expanded ? 'Expanded' : 'Collapsed'} group.`;
  } catch (error) { groupStatus.textContent = `Could not update group: ${error instanceof Error ? error.message : String(error)}`; }
});
let unsubscribeGroups = subscribeGroups(canvas);
const subscribePaths = (target: WorkflowCanvas) => target.on('edgeGeometry', (event) => {
  if (event.type === 'end') pathStatus.textContent = event.outcome === 'proposed' ? `Path ${event.edgeId} proposed to the host.` : event.outcome === 'cancelled' ? `Path edit ${event.edgeId} cancelled.` : `Updated path ${event.edgeId}.`;
  else if (event.type === 'cancel') pathStatus.textContent = `Path edit ${event.edgeId} cancelled.`;
});
let unsubscribePaths = subscribePaths(canvas);
next.addEventListener('click', () => moveResult(1));
previous.addEventListener('click', () => moveResult(-1));
traceButton.addEventListener('click', () => {
  const node = results[current < 0 ? 0 : current];
  if (!node) { status.textContent = 'No node to trace.'; return; }
  const mode = direction.value === 'in' || direction.value === 'out' ? direction.value : 'both';
  const rings = depth.value === 'all' ? 'all' : Number(depth.value);
  if (canvas.trace(node.id, { direction: mode, depth: rings })) status.textContent = `Tracing ${node.label}.`;
  else unavailable(node.label || node.id);
});
clearTrace.addEventListener('click', () => { canvas.clearTrace(); status.textContent = 'Trace cleared.'; });
updateMatches();
const canvasControls = [saveButton, restoreButton, resetButton, saveGraphButton, restoreGraphButton, resetGraphButton, editEdge, addControlPoint, removeControlPoint, insertStep, alignButton, alignMode, createGroupButton, targetGroup, reparentButton, ungroupButton, undoGroupButton, redoGroupButton, exportButton, updateGraphButton, find, previous, next, direction, depth, traceButton, clearTrace];
let savedGraph = canvas.getSnapshot();
let savedViewport = canvas.getViewport();
mountButton.addEventListener('click', () => {
  if (mounted) {
    cancelPendingDelete();
    savedGraph = canvas.getSnapshot();
    savedViewport = canvas.getViewport();
    unsubscribe();
    unsubscribeConnection();
    unsubscribeGroups();
    unsubscribePaths();
    connectionHistory = false;
    history.dispose();
    canvas.destroy();
    mounted = false;
    for (const control of canvasControls) control.disabled = true;
    resultList.replaceChildren();
    find.removeAttribute('aria-activedescendant');
    mountButton.textContent = 'Remount canvas';
    selectionStatus.textContent = 'Canvas unmounted.';
    status.textContent = 'Canvas unmounted.';
  } else {
    canvas = createWorkflowCanvas(container, savedGraph, { alignment: { tolerance: 5 }, connection: { reconnectReplaceId: false, onCommit: beginConnectionHistory }, onBeforeDelete: confirmDeletion, onShortcut });
    canvas.setViewport(savedViewport);
    history = bindWorkflowHistory(canvas);
    mounted = true;
    unsubscribe = canvas.on('change', graphChanged);
    unsubscribeConnection = subscribeConnection(canvas);
    unsubscribeGroups = subscribeGroups(canvas);
    unsubscribePaths = subscribePaths(canvas);
    for (const control of canvasControls) control.disabled = false;
    exportButton.disabled = exporting;
    refreshSearch();
    updateSelectionStatus(); updateGroupChoices(); updateEdgeChoices();
    mountButton.textContent = 'Unmount canvas';
    status.textContent = 'Canvas remounted.';
  }
});
updateGraphButton.addEventListener('click', () => {
  try {
    history.edit(() => {
      const graph = canvas.getSnapshot();
      if (graph.nodes.some((node) => node.id === 'review')) {
        canvas.setGraph({ nodes: graph.nodes.filter((node) => node.id !== 'review'), edges: graph.edges.filter((edge) => edge.source !== 'review' && edge.target !== 'review') });
        status.textContent = 'Review step removed.';
      } else {
        canvas.setGraph({ nodes: [...graph.nodes, { id: 'review', label: 'Review order', position: { x: 620, y: 280 }, handles: [{ id: 'in', kind: 'target', side: 'left' }, { id: 'out', kind: 'source', side: 'right' }] }], edges: [...graph.edges, { id: 'transform-review', source: 'transform', target: 'review' }] });
        status.textContent = 'Review step added.';
      }
    });
  } catch (error) { status.textContent = `Could not update review step: ${error instanceof Error ? error.message : String(error)}`; }
});
const key = 'graphkit-playground-view';
const storage = createWorkflowPersistence({
  load: () => localStorage.getItem(key),
  save: (value) => { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); },
});
const run = (action: () => Promise<string>) => {
  void action().then((message) => { status.textContent = message; }, (error: unknown) => {
    status.textContent = `Could not update view: ${error instanceof Error ? error.message : String(error)}`;
  });
};
saveButton.addEventListener('click', () => run(async () => {
  const graph = canvas.getSnapshot();
  await storage.save({ positions: graph.nodes.map((node) => ({ id: node.id, ...node.position })), viewport: canvas.getViewport() });
  return 'View saved.';
}));
restoreButton.addEventListener('click', () => run(async () => {
  const saved = await storage.restore();
  if (!saved) return 'No saved view.';
  const positions = new Map(saved.positions.map((position) => [position.id, position]));
  const graph = canvas.getSnapshot();
  history.edit(() => canvas.setGraph({ ...graph, nodes: graph.nodes.map((node) => {
    const position = positions.get(node.id);
    return position ? { ...node, position: { x: position.x, y: position.y } } : node;
  }) }));
  refreshSearch();
  canvas.setViewport(saved.viewport);
  return 'View restored. Undo restores positions only, not the viewport.';
}));
resetButton.addEventListener('click', () => run(async () => {
  await storage.reset();
  const graph = canvas.getSnapshot();
  history.edit(() => canvas.setGraph({ ...graph, nodes: graph.nodes.map((node) => ({
    ...node,
    position: initialPositions.get(node.id) ?? node.position,
  })) }));
  refreshSearch();
  if (!canvas.fitView()) throw new Error('Positions reset, but the view could not be fitted. Make the canvas visible and try again.');
  return 'View reset. Undo restores positions only, not the viewport.';
}));
const selectedIds = () => canvas.getSnapshot().nodes.filter((node) => node.selected).map((node) => node.id);
// Hierarchy calculations need measured sizes for origin offsets, but those sizes
// must not become persisted node dimensions merely because a node was reparented.
const measuredNodes = (nodes: ReturnType<WorkflowCanvas['getSnapshot']>['nodes']) => nodes.map((node) => {
  const bounds = canvas.getNodeBounds(node.id);
  return { ...node, width: bounds?.width ?? node.width ?? 240, height: bounds?.height ?? node.height ?? 48 };
});
const preserveNodeData = (original: ReturnType<WorkflowCanvas['getSnapshot']>['nodes'], edited: ReturnType<WorkflowCanvas['getSnapshot']>['nodes']) => {
  const byId = new Map(original.map((node) => [node.id, node]));
  return edited.map((node) => {
    const previous = byId.get(node.id);
    if (!previous) return node;
    const next = { ...previous, position: node.position };
    if (node.parentId === undefined) delete next.parentId; else next.parentId = node.parentId;
    return next;
  });
};
const editGroups = (edit: () => string) => {
  try { groupStatus.textContent = history.edit(edit); }
  catch (error) { groupStatus.textContent = `Could not edit groups: ${error instanceof Error ? error.message : String(error)}`; }
};
const historyGroupAction = (direction: 'undo' | 'redo') => {
  let anchor: { id: string; x: number; y: number } | undefined;
  const header = (id: string) => {
    const node = [...container.querySelectorAll<HTMLElement>('[data-node-id]')].find(element => element.dataset.nodeId === id);
    return node?.querySelector<HTMLElement>('[data-workflow-group-header]') ?? node;
  };
  let committed = false;
  try {
    const decide = (request: Parameters<Parameters<typeof history.undo>[0]>[0]) => {
      const after = new Map(request.after.nodes.map(node => [node.id, node]));
      const group = request.before.nodes.find(node => node.group && after.get(node.id)?.group && node.group.expanded !== after.get(node.id)!.group!.expanded);
      const element = group && header(group.id);
      if (group && element) { const rect = element.getBoundingClientRect(); anchor = { id: group.id, x: rect.x, y: rect.y }; }
      return 'accept' as const;
    };
    const outcome = direction === 'undo' ? history.undo(decide) : history.redo(decide);
    committed = outcome === 'committed';
    groupStatus.textContent = `${direction === 'undo' ? 'Undo' : 'Redo'}: ${outcome}.`;
    if (committed && anchor) {
      const element = header(anchor.id);
      if (element) { const rect = element.getBoundingClientRect(); canvas.panBy({ x: anchor.x - rect.x, y: anchor.y - rect.y }); }
    }
  } catch (error) { groupStatus.textContent = `${committed ? `${direction === 'undo' ? 'Undo' : 'Redo'} committed; could not preserve the view` : `Could not ${direction}`}: ${error instanceof Error ? error.message : String(error)}`; }
};
undoGroupButton.addEventListener('click', () => historyGroupAction('undo'));
redoGroupButton.addEventListener('click', () => historyGroupAction('redo'));
createGroupButton.addEventListener('click', () => editGroups(() => {
  const graph = canvas.getSnapshot(); const ids = selectedIds();
  if (!ids.length) return 'Select at least one step to group.';
  const geometry = measuredNodes(graph.nodes);
  const hierarchy = resolveWorkflowHierarchy(geometry);
  const rects = ids.map((id) => hierarchy.rects.get(id));
  if (rects.some((rect) => !rect)) throw new Error('Selection contains an invalid hierarchy.');
  const boxes = rects.filter((rect): rect is NonNullable<typeof rect> => !!rect);
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (const rect of boxes) { left = Math.min(left, rect.x - 20); top = Math.min(top, rect.y - 36); right = Math.max(right, rect.x + rect.width + 20); bottom = Math.max(bottom, rect.y + rect.height + 20); }
  let number = 1; while (graph.nodes.some((node) => node.id === `group-${number}`)) number++;
  const id = `group-${number}`;
  const group = { id, label: `Group ${number}`, position: { x: left, y: top }, width: right - left, height: bottom - top, group: { expanded: true, collapsible: true } };
  canvas.setGraph({ ...graph, nodes: preserveNodeData(graph.nodes, createWorkflowGroup(geometry, group, ids)) });
  targetGroup.value = id;
  return `Created ${group.label}.`;
}));
reparentButton.addEventListener('click', () => editGroups(() => {
  const graph = canvas.getSnapshot(); const ids = selectedIds();
  if (!ids.length) return 'Select at least one step to move.';
  canvas.setGraph({ ...graph, nodes: preserveNodeData(graph.nodes, reparentWorkflowNodes(measuredNodes(graph.nodes), ids, targetGroup.value || undefined)) });
  return targetGroup.value ? 'Moved selection into target group.' : 'Moved selection to root.';
}));
type UngroupPending = { canvas: WorkflowCanvas; groupId: string; graph: ReturnType<WorkflowCanvas['getSnapshot']>; revision?: number; nodes: Map<string, ReturnType<WorkflowCanvas['getSnapshot']>['nodes'][number]>; geometry: ReturnType<typeof measuredNodes>; ends: { edgeId: string; end: 'source' | 'target' }[]; mappings: WorkflowUngroupEndpoint[] };
let ungroupPending: UngroupPending | undefined;
const closeUngroupMapping = () => { ungroupPending = undefined; ungroupMapping.hidden = true; };
const showUngroupHandles = () => {
  const pending = ungroupPending; if (!pending) return;
  const node = pending.nodes.get(ungroupNode.value); const end = pending.ends[pending.mappings.length]!.end;
  ungroupHandle.replaceChildren(new Option('Choose a handle', ''));
  if (!node) return;
  const handles = node.handles?.filter(handle => handle.kind === end) ?? [];
  if (!handles.length || (handles[0]?.id === null && handles[0].connectable !== false && (end === 'source' ? handles[0].canStart !== false : handles[0].canEnd !== false))) ungroupHandle.add(new Option(handles.length ? 'Unnamed handle' : 'Node outline', 'null'));
  for (const handle of handles) if (handle.id !== null && handle.connectable !== false && (end === 'source' ? handle.canStart !== false : handle.canEnd !== false)) ungroupHandle.add(new Option(handle.id, `id:${handle.id}`));
};
const showUngroupEndpoint = () => {
  const pending = ungroupPending; if (!pending) return;
  const item = pending.ends[pending.mappings.length]!;
  ungroupEndpoint.textContent = `Connection ${item.edgeId}: choose its ${item.end} step and handle (${pending.mappings.length + 1} of ${pending.ends.length}).`;
  ungroupNode.value = '';
  showUngroupHandles(); ungroupNode.focus();
};
const applyUngroup = (pending: UngroupPending) => {
  if (canvas !== pending.canvas || targetGroup.value !== pending.groupId || !equivalentSelection(canvas.getSnapshot(), pending.graph) || !equivalentSelection(measuredNodes(pending.graph.nodes), pending.geometry)) throw new Error('The group, graph or measured geometry changed; start ungroup again.');
  const measured = new Map(pending.geometry.map(node => [node.id, { width: node.width!, height: node.height! }]));
  const plan = planWorkflowUngroup(pending.graph, pending.groupId, pending.mappings, { measured });
  const result = history.edit(() => applyPathEdit(canvas.graphState, plan, () => 'accept'));
  if (result !== 'committed') throw new Error(`Ungroup ${result}.`);
  closeUngroupMapping(); groupStatus.textContent = 'Group removed; its children and connections were retained.';
};
ungroupButton.addEventListener('click', () => {
  closeUngroupMapping();
  try {
    if (!targetGroup.value) { groupStatus.textContent = 'Choose a target group to ungroup.'; return; }
    const graph = canvas.getSnapshot(); const groupId = targetGroup.value;
    const ends = graph.edges.flatMap(edge => (['source', 'target'] as const).flatMap(end => edge[end] === groupId ? [{ edgeId: edge.id, end }] : []));
    const pending: UngroupPending = { canvas, groupId, graph, revision: canvas.graphState.getRevision?.(), nodes: new Map(graph.nodes.map(node => [node.id, node])), geometry: measuredNodes(graph.nodes), ends, mappings: [] };
    if (!ends.length) { applyUngroup(pending); return; }
    ungroupPending = pending; ungroupNode.replaceChildren(new Option('Choose a step', ''));
    for (const node of graph.nodes) if (node.id !== groupId) ungroupNode.add(new Option(`${node.label || node.id} (${node.id})`, node.id));
    ungroupMapping.hidden = false; showUngroupEndpoint();
  } catch (error) { closeUngroupMapping(); groupStatus.textContent = `Could not ungroup: ${error instanceof Error ? error.message : String(error)}`; }
});
ungroupNode.addEventListener('change', showUngroupHandles);
ungroupCancel.addEventListener('click', () => { closeUngroupMapping(); groupStatus.textContent = 'Ungroup cancelled.'; ungroupButton.focus(); });
ungroupNext.addEventListener('click', () => {
  const pending = ungroupPending; if (!pending) return;
  try {
    if (canvas !== pending.canvas || targetGroup.value !== pending.groupId || (pending.revision === undefined ? !equivalentSelection(canvas.getSnapshot(), pending.graph) : canvas.graphState.getRevision?.() !== pending.revision)) throw new Error('The group or graph changed; start ungroup again.');
    if (!ungroupNode.value || !ungroupHandle.value) { groupStatus.textContent = 'Choose a step and handle.'; return; }
    const item = pending.ends[pending.mappings.length]!;
    pending.mappings.push({ ...item, nodeId: ungroupNode.value, handleId: ungroupHandle.value === 'null' ? null : ungroupHandle.value.slice(3) });
    if (pending.mappings.length < pending.ends.length) showUngroupEndpoint(); else applyUngroup(pending);
  } catch (error) { closeUngroupMapping(); groupStatus.textContent = `Could not ungroup: ${error instanceof Error ? error.message : String(error)}`; }
});
const editPath = (action: () => string) => {
  try { pathStatus.textContent = history.edit(action); }
  catch (error) { pathStatus.textContent = `Could not edit path: ${error instanceof Error ? error.message : String(error)}`; }
};
const edgeMidpoint = (id: string) => {
  const route = canvas.getEdgeRoute(id);
  if (!route) throw new Error('Connection route is unavailable.');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', route.path);
  if (typeof path.getTotalLength !== 'function' || typeof path.getPointAtLength !== 'function') throw new Error('Connection route measurement is unavailable.');
  const length = path.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) throw new Error('Connection route has no measurable length.');
  const point = path.getPointAtLength(length / 2);
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error('Connection route midpoint is unavailable.');
  return { x: point.x, y: point.y };
};
addControlPoint.addEventListener('click', () => editPath(() => {
  const edge = canvas.getSnapshot().edges.find(item => item.id === editEdge.value);
  if (!edge) throw new Error('Select an existing connection.');
  const source = canvas.getNodeBounds(edge.source); const target = canvas.getNodeBounds(edge.target);
  if (!source || !target) throw new Error('Connection endpoints are unavailable.');
  const points = [{ x: source.x + source.width / 2, y: source.y + source.height / 2 }, ...(edge.controlPoints ?? []), { x: target.x + target.width / 2, y: target.y + target.height / 2 }];
  let index = 0; let longest = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const length = Math.hypot(points[i + 1]!.x - points[i]!.x, points[i + 1]!.y - points[i]!.y);
    if (length > longest) { longest = length; index = i; }
  }
  if (longest === 0) return 'The selected connection has no segment to split.';
  const start = points[index]!; const end = points[index + 1]!;
  const point = { x: start.x / 2 + end.x / 2, y: start.y / 2 + end.y / 2 };
  const outcome = canvas.addEdgeControlPoint(edge.id, point, index);
  return outcome === 'committed' ? 'Control point added.' : outcome === 'proposed' ? 'Control point proposed to the host.' : 'Control point was not added.';
}));
removeControlPoint.addEventListener('click', () => editPath(() => {
  const edge = canvas.getSnapshot().edges.find((item) => item.id === editEdge.value);
  if (!edge?.controlPoints?.length) return 'The selected connection has no control points.';
  const outcome = canvas.removeEdgeControlPoint(edge.id, edge.controlPoints.length - 1);
  return outcome === 'committed' ? 'Last control point removed.' : outcome === 'proposed' ? 'Removal proposed to the host.' : 'Control point was not removed.';
}));
insertStep.addEventListener('click', () => editPath(() => {
  const graph = canvas.getSnapshot(); const edge = graph.edges.find((item) => item.id === editEdge.value);
  if (!edge) throw new Error('Select an existing connection.');
  const position = edgeMidpoint(edge.id); let number = 1;
  while (graph.nodes.some((node) => node.id === `inserted-${number}`) || graph.edges.some((item) => item.id === `inserted-edge-${number}`)) number++;
  const node = { id: `inserted-${number}`, label: `Inserted step ${number}`, position, origin: [0.5, 0.5] as const, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const }, { id: 'out', kind: 'source' as const, side: 'right' as const }] };
  const plan = planInsertNodeOnEdge(graph, { edgeId: edge.id, node, outgoingEdgeId: `inserted-edge-${number}`, inputHandle: 'in', outputHandle: 'out', defaultOrigin: canvas.getNodeGeometryPolicy().nodeOrigin, parentPolicy: canvas.getNodeGeometryPolicy().parentPolicy, measureNode: item => canvas.getNodeAbsoluteBounds(item.id) });
  const result = applyPathEdit(canvas.graphState, plan, () => 'accept');
  return result === 'committed' ? `Inserted ${node.label}.` : `Insertion ${result}.`;
}));
const graphKey = 'graphkit-playground-graph';
const graphStorage = createWorkflowPersistence({
  load: () => localStorage.getItem(graphKey),
  save: (value) => { if (value === null) localStorage.removeItem(graphKey); else localStorage.setItem(graphKey, value); },
});
saveGraphButton.addEventListener('click', () => run(async () => {
  await graphStorage.saveGraph(canvas.getSnapshot(), canvas.getViewport());
  return 'Graph saved.';
}));
restoreGraphButton.addEventListener('click', () => run(async () => {
  const saved = await graphStorage.restoreGraph();
  if (!saved) return 'No saved graph.';
  canvas.setGraph(saved.graph as ReturnType<WorkflowCanvas['getSnapshot']>);
  history.history.clear();
  canvas.setViewport(saved.viewport);
  return 'Graph restored.';
}));
resetGraphButton.addEventListener('click', () => run(async () => {
  await graphStorage.reset();
  canvas.setGraph(initialGraph);
  history.history.clear();
  canvas.setViewport(initialViewport);
  return 'Graph reset.';
}));
exportButton.addEventListener('click', () => {
  exporting = true;
  exportButton.disabled = true;
  let report: { effectiveScale: number; fontFallback: boolean | null } | undefined;
  void canvas.exportPng({ onReport: (value) => { report = value; } }).then((blob) => {
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = 'workflow.png';
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    const font = report?.fontFallback === null ? ' Font rendering was not verified.' : report?.fontFallback ? ' A fallback font was used.' : '';
    status.textContent = `PNG exported at ${report?.effectiveScale.toFixed(2) ?? 'unknown'}×.${font}`;
  }).catch((error: unknown) => {
    status.textContent = `Could not export PNG: ${error instanceof Error ? error.message : String(error)}`;
  }).finally(() => { exporting = false; exportButton.disabled = !mounted; });
});

themeSelect.addEventListener('change', () => {
  if (themeSelect.value === 'system') delete document.documentElement.dataset.theme;
  else if (themeSelect.value === 'light' || themeSelect.value === 'dark') document.documentElement.dataset.theme = themeSelect.value;
});
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) { cancelPendingDelete(); history.dispose(); canvas.destroy(); }
});
