import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
let canvas: ReturnType<typeof createWorkflowCanvas>;
let observer: MutationObserver;
let additions = 0;
(window as unknown as { hoverCull: unknown }).hoverCull = {
  async init() {
    const culling: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), async stage() { throw new Error('unused'); } };
    canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 2000, y: 0 }, width: 100, height: 50 }], edges: [] }, { onlyRenderVisibleElements: true, culling });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    await new Promise(resolve => setTimeout(resolve, 400));
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const rect = node.getBoundingClientRect();
    observer = new MutationObserver(records => { for (const record of records) for (const item of record.addedNodes) if (item instanceof HTMLElement && item.dataset.nodeId === 'b') additions++; });
    observer.observe(host, { childList: true, subtree: true });
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, proxy: !!host.querySelector('[data-workflow-culling-proxy="b"]') };
  },
  state() { return { proxy: !!host.querySelector('[data-workflow-culling-proxy="b"]'), additions }; },
  destroy() { observer.disconnect(); canvas.destroy(); },
};
