import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
class Position { constructor(public x: number, public y: number) {} }
class Handle { id = 'out'; kind = 'source' as const; side = 'right' as const; type = 'custom'; position = new Position(10, 12); }
const host = document.querySelector<HTMLElement>('#host')!;
let canvas: ReturnType<typeof createWorkflowCanvas>;
const descriptor = new Handle(); const received: number[] = [];
(window as unknown as { handleContextIsolation: unknown }).handleContextIsolation = {
  init() {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
    const mutate = (context: WorkflowCanvasRendererContext) => { const position = (context.state as { position: { x: number; y: number } }).position; received.push(position.x); position.x = 999; };
    registry.register('handle', 'custom', (_container, context) => { mutate(context); return { update: mutate, dispose() {} }; });
    canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50, handles: [descriptor] }], edges: [] }, { renderers: registry, jumps: false });
    canvas.setDefaultEdgeOptions({ hidden: false });
    const element = host.querySelector<HTMLElement>('[data-handle-id="out"]')!;
    return { received, left: element.style.left, hostPosition: descriptor.position.x, frozen: Object.isFrozen(descriptor), graphPosition: canvas.getSnapshot().nodes[0]!.handles![0]!.position!.x };
  },
  destroy() { canvas.destroy(); },
};
