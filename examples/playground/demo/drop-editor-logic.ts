import { applyPathEdit, equivalentSelection, executeDeleteIntermediateNode, planInsertNodeOnConnection, type PathConnection, type PathEditPlan, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode, type GraphDeletion, type WorkflowConnectionSessionEvent } from '@beehexa/graphkit';

type Decision = 'accept' | 'reject' | 'defer';
type EditPlan = PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>;
type Host = { canvas: WorkflowCanvas; container: HTMLElement; targetId(): string | null; request(plan: EditPlan): Decision; validate?(connection: Readonly<PathConnection>): boolean; confirm(selection: Readonly<GraphDeletion<WorkflowCanvasNode, WorkflowCanvasEdge>>): boolean | Promise<boolean>; transact?<T>(operation: () => T): T; report(message: string): void };

/** Host chooses when to accept or defer graph edits; a blank drop is never interpreted as a node or handle drop. */
export function installDropEditor(host: Host): { destroy(): void; deleteSelected(): Promise<void>; insertBetween(sourceId: string): void } {
  const root = host.container.querySelector<HTMLElement>('.graphkit-canvas');
  if (!root) throw new Error('A mounted canvas is required.');
  let sequence = 0; let pending: AbortController | undefined; let destroyed = false;
  const cancelled = Symbol('destroyed drop editor');
  const nextId = (prefix: string, used: ReadonlySet<string>) => { let id: string; do { id = `${prefix}-${++sequence}`; } while (used.has(id)); return id; };
  const submit = (plan: EditPlan, description: string) => {
    if (destroyed) return;
    let active = true; let used = false; let operationFailed = false; let operationError: unknown;
    let actual: 'committed' | 'cancelled' | 'proposed' | undefined;
    const apply = () => {
      if (!active || used) return 'cancelled';
      used = true;
      try {
        actual = destroyed ? 'cancelled' : applyPathEdit(host.canvas.graphState, plan, proposal => {
          const decision = host.request(proposal);
          return destroyed ? 'reject' : decision;
        });
        return actual;
      } catch (error) { operationFailed = true; operationError = error; throw error; }
    };
    let result: ReturnType<typeof apply>;
    try { result = host.transact ? host.transact(apply) : apply(); }
    finally { active = false; }
    if (operationFailed) throw operationError;
    if (!used || result !== actual) throw new Error('Invalid transaction outcome for insert step.');
    if (!destroyed) host.report(result === 'committed' ? `${description} completed.` : `${description} ${result}.`);
  };
  const validate = (connection: Readonly<PathConnection>) => {
    if (destroyed) throw cancelled;
    const accepted = connection.source !== connection.target && (host.validate?.(connection) ?? true);
    if (destroyed) throw cancelled;
    return accepted;
  };
  const insert = (sourceId: string, sourceHandleId: string | null, point: { x: number; y: number }) => {
    try {
      if (destroyed) return;
      const graph = host.canvas.graphState.getSnapshot(); const source = graph.nodes.find((node) => node.id === sourceId);
      const targetNode = graph.nodes.find((node) => node.id === host.targetId());
      if (destroyed) return;
      const sourceHandle = source?.handles?.find((handle) => handle.kind === 'source' && handle.id === sourceHandleId && handle.connectable !== false && handle.canStart !== false);
      if (!source || source.connectable === false || !host.canvas.getNodeBounds(sourceId) || !sourceHandle) { host.report('Choose a visible source with an available output handle.'); return; }
      if (!targetNode || targetNode.connectable === false || !host.canvas.getNodeBounds(targetNode.id) || targetNode.id === sourceId) { host.report('Choose a different visible target.'); return; }
      const targetHandle = targetNode.handles?.find((handle) => handle.kind === 'target' && handle.connectable !== false && handle.canEnd !== false);
      if (!targetHandle) { host.report('The selected target has no available input handle.'); return; }
      const nodeId = nextId('drop-step', new Set(graph.nodes.map((node) => node.id)));
      const used = new Set(graph.edges.map((edge) => edge.id)); const incomingId = nextId('drop-edge', used); used.add(incomingId); const outgoingId = nextId('drop-edge', used);
      const node: WorkflowCanvasNode = { id: nodeId, label: `Dropped ${nodeId}`, position: { ...point }, handles: [{ id: 'in', kind: 'target', side: 'left' }, { id: 'out', kind: 'source', side: 'right' }] };
      const connection = { source: sourceId, sourceHandle: sourceHandleId, target: targetNode.id, targetHandle: targetHandle.id };
      const incoming: WorkflowCanvasEdge = { id: incomingId, source: connection.source, target: nodeId };
      const outgoing: WorkflowCanvasEdge = { id: outgoingId, source: nodeId, target: connection.target };
      submit(planInsertNodeOnConnection(graph, { connection, node, incoming, outgoing, inputHandle: 'in', outputHandle: 'out', validate }), 'Insert step');
    } catch (error) { if (error !== cancelled) host.report(`Could not insert step: ${error instanceof Error ? error.message : String(error)}`); }
  };
  const unsubscribe = host.canvas.on('connection', (event: WorkflowConnectionSessionEvent) => {
    if (event.type !== 'connectEnd' || event.outcome !== 'invalid' || event.state.input !== 'pointer' || !event.state.started || event.state.reconnect || event.state.target || event.state.start.kind !== 'source') return;
    const { x, y } = event.state.pointer;
    const element = root.ownerDocument.elementFromPoint?.(x, y);
    if (element !== root && element !== root.querySelector('[data-workflow-scene]')) return;
    insert(event.state.start.nodeId, event.state.start.id, host.canvas.screenToFlowPosition({ x, y }));
  });
  return {
    destroy() { if (destroyed) return; destroyed = true; pending?.abort(); unsubscribe(); },
    insertBetween(sourceId) {
      if (destroyed) return;
      const graph = host.canvas.graphState.getSnapshot(); const source = graph.nodes.find((node) => node.id === sourceId);
      const targetId = host.targetId();
      if (destroyed) return;
      const sourceBounds = host.canvas.getNodeBounds(sourceId); const targetBounds = targetId ? host.canvas.getNodeBounds(targetId) : undefined;
      const handle = source?.handles?.find((item) => item.kind === 'source' && item.connectable !== false && item.canStart !== false);
      if (!sourceBounds || !targetBounds || !handle) { host.report('Choose a visible source and target with compatible handles.'); return; }
      const centerX = (sourceBounds.x + sourceBounds.width / 2 + targetBounds.x + targetBounds.width / 2) / 2 - 120; const centerY = (sourceBounds.y + sourceBounds.height / 2 + targetBounds.y + targetBounds.height / 2) / 2 - 24;
      insert(sourceId, handle.id, { x: centerX, y: centerY });
    },
    async deleteSelected() {
      if (destroyed) return; pending?.abort(); const controller = new AbortController(); pending = controller;
      try {
        const graph = host.canvas.graphState.getSnapshot(); const selected = graph.nodes.filter((node) => node.selected);
        const selectedEdges = graph.edges.filter(edge => edge.selected);
        if (!selected.length && !selectedEdges.length) { host.report('Select a step or connection to delete.'); return; }
        const id = selected[0]?.id;
        const reconnect = selected.length === 1 && selectedEdges.length === 0 && graph.edges.some(edge => edge.target === id && edge.source !== id) && graph.edges.some(edge => edge.source === id && edge.target !== id);
        if (!reconnect) {
          const prepared = await host.canvas.graphState.prepareDeletion!({ nodes: selected.map(node => node.id), edges: selectedEdges.map(edge => edge.id) });
          if (destroyed || controller.signal.aborted) return;
          if (!prepared || (!prepared.selection.nodes.length && !prepared.selection.edges.length)) { host.report('Deletion cancelled.'); return; }
          const nodeIds = new Set(prepared.selection.nodes.map(node => node.id)); const edgeIds = new Set(prepared.selection.edges.map(edge => edge.id));
          const confirmed = await host.confirm(prepared.selection);
          if (destroyed || controller.signal.aborted) return;
          if (!confirmed) { host.report('Deletion cancelled.'); return; }
          if (!equivalentSelection(host.canvas.graphState.getSnapshot(), graph)) throw new Error('Graph changed while deletion was pending.');
          const decision = host.request({ before: graph, after: { nodes: graph.nodes.filter(node => !nodeIds.has(node.id)), edges: graph.edges.filter(edge => !edgeIds.has(edge.id)) } });
          if (destroyed || controller.signal.aborted) return;
          if (!equivalentSelection(host.canvas.graphState.getSnapshot(), graph)) throw new Error('Graph changed during deletion decision.');
          if (decision !== 'accept') { if (decision !== 'reject' && decision !== 'defer') throw new TypeError('Invalid deletion decision.'); host.report(decision === 'reject' ? 'Deletion cancelled.' : 'Deletion proposed.'); return; }
          const guard = () => { if (destroyed || controller.signal.aborted) throw cancelled; };
          let active = true; let used = false; let actual: ReturnType<typeof prepared.commit> | undefined; let failed = false; let failure: unknown;
          const commit = () => {
            if (!active || used) throw new Error('Deletion transaction callback is no longer active.');
            used = true;
            try { guard(); actual = prepared.commitAcceptedPreservingIncidentEdges ? prepared.commitAcceptedPreservingIncidentEdges(guard) : prepared.commit(); return actual; }
            catch (error) { failed = true; failure = error; throw error; }
          };
          let result: ReturnType<typeof prepared.commit>;
          try { result = host.transact ? host.transact(commit) : commit(); } finally { active = false; }
          if (failed) throw failure;
          if (!used || result !== actual) throw new Error('Invalid transaction outcome for deletion.');
          if (!destroyed && !controller.signal.aborted) host.report(result.status === 'committed' ? 'Delete completed.' : `Deletion ${result.status}.`);
          return;
        }
        const used = new Set(graph.edges.map((edge) => edge.id));
        const outcome = await executeDeleteIntermediateNode(host.canvas.graphState, { nodeId: selected[0]!.id, validate, signal: controller.signal, confirm: host.confirm, request: host.request, transact: host.transact, onLateError: error => console.error('Pending deletion failed:', error), createEdge: (incoming, outgoing, connection) => {
          const id = nextId('reconnected-edge', used); used.add(id);
          return { id, ...connection, data: { incoming: incoming.data ?? null, outgoing: outgoing.data ?? null } };
        } });
        if (!destroyed && !controller.signal.aborted) host.report(outcome === 'committed' ? 'Delete and reconnect completed.' : `Delete and reconnect ${outcome}.`);
      } catch (error) { if (!destroyed && !controller.signal.aborted) host.report(`Could not delete step: ${error instanceof Error ? error.message : String(error)}`); } finally { if (pending === controller) pending = undefined; }
    },
  };
}
