import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';

const host = document.querySelector<HTMLElement>('#host')!;
let canvas: ReturnType<typeof createWorkflowCanvas> | undefined;
let pointerEvents = 0;
function setup(mode: 'focusable' | 'negative' | 'decorative' | 'handle') {
  canvas?.destroy(); pointerEvents = 0;
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('node', 'custom', container => {
    const wrap = document.createElement('div'); wrap.className = 'grab';
    const separator = document.createElement('div'); separator.setAttribute('role', 'separator');
    if (mode !== 'decorative') separator.tabIndex = mode === 'negative' ? -1 : 0;
    Object.assign(separator.style, { width: '240px', height: '100px' });
    separator.addEventListener('pointerdown', event => { if (event.isTrusted) pointerEvents++; });
    wrap.append(separator); container.append(wrap);
    return { update() {}, dispose() { wrap.remove(); } };
  });
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 30, y: 30 }, width: 260, height: 130, ...(mode === 'handle' ? { dragHandle: '.grab' } : {}) }], edges: [] }, { renderers, jumps: false, ...(mode === 'handle' ? { gesture: { interactiveDragHandle: 'vue-flow' as const } } : {}) });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
}
Object.assign(window, { fixture: {
  setup,
  point() { const rect = host.querySelector<HTMLElement>('[role=separator]')!.getBoundingClientRect(); return { x: rect.left + 100, y: rect.bottom - 15 }; },
  read() { return { position: canvas!.getSnapshot().nodes[0]!.position, pointerEvents }; },
  destroy() { canvas?.destroy(); },
} });
