import { copyWorkflowSelection, cutWorkflowSelection, pasteWorkflowSelection, type ClipboardDecision, type ClipboardOutcome, type PathEditPlan, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasNode, type WorkflowClipboard } from '@beehexa/graphkit';

export interface ClipboardEditorHost {
  canvas: WorkflowCanvas;
  clipboard(): WorkflowClipboard;
  decision(): ClipboardDecision;
  confirmCut(): boolean | Promise<boolean>;
  report(message: string): void;
  runEdit?(operation: (request: (plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>) => ClipboardDecision) => Promise<ClipboardOutcome>): Promise<ClipboardOutcome>;
}

/** Host supplies clipboard, confirmation and ownership decision; the canvas owns no browser clipboard. */
export function createClipboardEditor(host: ClipboardEditorHost) {
  let clipboardText: string | undefined;
  let pasteCount = 0;
  let clipboardRevision = 0;
  let pasteTail: Promise<void> = Promise.resolve();
  const clipboard = (): WorkflowClipboard => {
    const delegate = host.clipboard();
    return {
      readText: () => delegate.readText(),
      async writeText(text) {
        await delegate.writeText(text);
        clipboardText = text; pasteCount = 0; clipboardRevision++;
      },
    };
  };
  const selected = () => ({ nodeIds: host.canvas.getSelectedNodes().map((node) => node.id), edgeIds: host.canvas.getSelectedEdges().map((edge) => edge.id) });
  const measureNode = (node: { id: string }) => { const box = host.canvas.getNodeBounds(node.id); return box && { width: box.width, height: box.height }; };
  const runEdit = (operation: (request: (plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>) => ClipboardDecision) => Promise<ClipboardOutcome>) => host.runEdit ? host.runEdit(operation) : operation(() => host.decision());
  return {
    async copy() {
      try { await copyWorkflowSelection(host.canvas.graphState, clipboard(), { ...selected(), measureNode, defaultOrigin: host.canvas.getNodeGeometryPolicy().nodeOrigin }); host.report('Selection copied.'); }
      catch (error) { host.report(`Could not copy selection: ${error instanceof Error ? error.message : String(error)}`); }
    },
    async cut() {
      try {
        const outcome = await runEdit(request => cutWorkflowSelection(host.canvas.graphState, clipboard(), { ...selected(), measureNode, defaultOrigin: host.canvas.getNodeGeometryPolicy().nodeOrigin, confirmDelete: host.confirmCut, request }));
        host.report(outcome === 'committed' ? 'Selection cut.' : `Cut ${outcome}.`);
      } catch (error) { host.report(`Could not cut selection: ${error instanceof Error ? error.message : String(error)}`); }
    },
    async paste() {
      const run = async () => {
        try {
          const delegate = clipboard();
          const beforeRead = clipboardRevision;
          const text = await delegate.readText();
          const ownsSequence = beforeRead === clipboardRevision;
          if (ownsSequence && text !== clipboardText) { clipboardText = text; pasteCount = 0; clipboardRevision++; }
          const revision = clipboardRevision;
          const offset = 20 * (ownsSequence ? pasteCount + 1 : 1);
          const outcome = await runEdit(request => pasteWorkflowSelection(host.canvas.graphState, { readText: async () => text }, { request, offset: { x: offset, y: offset } }));
          if (outcome === 'committed' && ownsSequence && revision === clipboardRevision) pasteCount++;
          host.report(outcome === 'committed' ? 'Selection pasted.' : `Paste ${outcome}.`);
        } catch (error) { host.report(`Could not paste selection: ${error instanceof Error ? error.message : String(error)}`); }
      };
      const result = pasteTail.then(run);
      pasteTail = result.catch(() => {});
      return result;
    },
  };
}

/** Install keyboard alternatives only while focus is in the canvas, leaving form and text editing alone. */
export function bindClipboardShortcuts(element: HTMLElement, editor: ReturnType<typeof createClipboardEditor>): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || typeof event.key !== 'string') return;
    const ElementType = element.ownerDocument.defaultView?.Element;
    const protectedTarget = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-workflow-no-keys], .nokey';
    const path = event.composedPath(); const boundIndex = path.indexOf(element);
    if (ElementType && path.some((target) => target instanceof ElementType && target.closest(protectedTarget))) return;
    // The innermost visible canvas owns clipboard shortcuts even when it has
    // no handler. A closed shadow host can opt out using data-workflow-no-keys.
    if (ElementType && boundIndex >= 0 && path.slice(0, boundIndex + 1).filter((target) => target instanceof ElementType && target.classList.contains('graphkit-canvas')).length > 1) return;
    const key = event.key.toLowerCase();
    if (key === 'c') { event.preventDefault(); void editor.copy(); }
    else if (key === 'x') { event.preventDefault(); void editor.cut(); }
    else if (key === 'v') { event.preventDefault(); void editor.paste(); }
  };
  element.addEventListener('keydown', onKeyDown);
  return () => element.removeEventListener('keydown', onKeyDown);
}
