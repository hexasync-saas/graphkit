import { createWorkflowCanvas, createWorkflowRendererRegistry, registerWorkflowWhiteboardRenderers, createWorkflowWhiteboard, bindWorkflowWhiteboardPointer, bindWhiteboardErasePreview, whiteboardEraserHitsFilledEllipse, type WorkflowCanvasNode, type WhiteboardPoint, type WhiteboardRect } from '../src/index.js';

const host = document.querySelector<HTMLElement>('#host')!;
let cleanup = () => {};
type Probe = { phase: string; from: WhiteboardPoint; to: WhiteboardPoint; radius: number; matched: boolean };

(window as any).fixture = {
  init(controlled: boolean, confirm: boolean, zoom = 1) {
    cleanup(); host.replaceChildren();
    const registry = createWorkflowRendererRegistry(error => { throw error.error; });
    const unregister = registerWorkflowWhiteboardRenderers(registry);
    const dot: WorkflowCanvasNode = { id: 'dot', label: 'Dot', type: 'whiteboard-freehand', position: { x: 200, y: 100 }, width: 100, height: 100, data: { whiteboard: { kind: 'freehand', points: [{ x: 0.5, y: 0.5 }], originalWidth: 1, originalHeight: 1 } } };
    const canvas = createWorkflowCanvas(host, { nodes: [dot], edges: [] }, { renderers: registry, controlled: { nodes: controlled, edges: controlled } });
    canvas.setViewport({ x: 0, y: 0, zoom });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const calls: Probe[] = []; let phase = 'preview'; let previewIds: string[] = []; let outcome = ''; let proposals = 0; let confirmations = 0; let error = ''; let trusted = 0;
    // The same host predicate is passed to the final eraser and called by preview.
    // The fixture explicitly supplies the known filled shape in graph coordinates.
    const predicate = (_node: Readonly<WorkflowCanvasNode>, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, bounds: Readonly<WhiteboardRect>) => {
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const matched = whiteboardEraserHitsFilledEllipse(from, to, { center, axisX: { x: bounds.width, y: 0 }, axisY: { x: 0, y: bounds.height } }, radius);
      calls.push({ phase, from: { ...from }, to: { ...to }, radius, matched }); return matched;
    };
    const session = createWorkflowWhiteboard({ state: canvas.graphState, bounds: node => canvas.getNodeBounds(node.id) ?? null, createId: () => 'new', request: () => 'accept', confirmErase: () => true, eraserRadius: () => 2 / zoom, annotationIntersectsStroke: predicate, graphErase: { confirm: () => { confirmations++; return confirm; } } });
    session.setTool('erase');
    const stopProposals = canvas.graphState.subscribeProposals(() => { proposals++; });
    const stopEvents = session.subscribe(event => { if (event.type === 'end' || event.type === 'cancel') outcome = event.outcome ?? ''; });
    const pointer = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => canvas.screenToFlowPosition(point), onError: failure => { error = String(failure); } });
    const preview = bindWhiteboardErasePreview({ state: canvas.graphState, session, radius: () => 2 / zoom, targets: snapshot => snapshot.nodes.flatMap(node => {
      const bounds = canvas.getNodeBounds(node.id); if (!bounds) return [];
      return [{ id: node.id, kind: 'node' as const, intersects: (from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number) => predicate(node, from, to, radius, bounds) }];
    }), onChange: value => { previewIds = [...value.nodes]; root.querySelector('[data-node-id="dot"]')?.toggleAttribute('data-fixture-preview', previewIds.includes('dot')); } });
    const trust = (event: Event) => { if (event.isTrusted) trusted++; }; document.addEventListener('pointerdown', trust, true);
    cleanup = () => { document.removeEventListener('pointerdown', trust, true); preview.destroy(); pointer.destroy(); stopEvents(); stopProposals(); session.dispose(); canvas.destroy(); unregister(); };
    (window as any).fixture.read = () => ({ nodes: canvas.getSnapshot().nodes.map(node => node.id), calls, previewIds, outcome, proposals, confirmations, error, trusted });
    (window as any).fixture.point = (x: number, y: number) => canvas.flowToScreenPosition({ x, y });
    (window as any).fixture.final = () => { phase = 'final'; };
  },
  destroy() { cleanup(); cleanup = () => {}; },
};
document.querySelector('#result')!.textContent = 'ready';
