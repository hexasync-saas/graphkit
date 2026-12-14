import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/canvas.js';

import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
async function checkFitAfterInvalidation() {
  const host = document.querySelector<HTMLElement>('#host')!;
  const fractional = new URLSearchParams(location.search).has('fractional');
  const controlled = new URLSearchParams(location.search).has('controlled');
  const style = document.createElement('style');
  document.head.append(style);
  let width = 500;
  let revision = 0;
  let invalidate = () => {}; let armed = false; let callbackFit: unknown;
  const registry = createWorkflowRendererRegistry(() => {});
  registry.register('node', 'custom', (container) => ({update(context) { if (armed && context.geometry.x === 100) { container.parentElement!.style.setProperty('width','700.2px','important'); armed = false; canvas.fitView({}); callbackFit = {zoom: canvas.getViewport().zoom, width: canvas.getNodeAbsoluteBounds('step')?.width}; } }, dispose() {}}));
  const culling: WorkflowCanvasCullingCapability = {
    canCapture: () => true,
    revision: () => revision,
    subscribeInvalidation(listener) { invalidate = listener; return () => {}; },
    nodeBounds: () => ({ x: 0, y: 0, width, height: 100 }),
    customNode: () => ({ revision: () => 1, prepare() { return {proxy: document.createElement('div'), suspended() {}, resume() {}, abort() {}}; } }),
    async stage() { throw new Error('This test does not export the scene.'); },
  };
  const canvas = createWorkflowCanvas(host, {
    nodes: [{ id: 'step', label: 'Step', type: 'custom', position: { x: 0, y: 0 }, width, height: 100 }],
    edges: [],
  }, { onlyRenderVisibleElements: true, culling, jumps: false, renderers: registry, controlled: { nodes: controlled } });

  try {
    canvas.setViewport({ x: -1500, y: 0, zoom: 1 });
    for (let frame = 0; frame < 30 && !host.querySelector('[data-workflow-culling-proxy="step"]'); frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    if (!host.querySelector('[data-workflow-culling-proxy="step"]')) throw new Error('The step did not cull.');

    width = fractional ? 500.4 : 900;
    style.textContent = `[data-node-id="step"] { width: ${width}px !important; }`;
    revision++;
    invalidate();
    style.textContent = '[data-node-id="step"] { width: 500.4px !important }';
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const dragNode = host.querySelector<HTMLElement>('[data-node-id=step]')!; const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    dragNode.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerId: 1, button: 0, clientX: 10, clientY: 10}));
    root.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, pointerId: 1, button: 0, clientX: 110, clientY: 10}));
    armed = true;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const absolute = canvas.getNodeAbsoluteBounds('step');
    const node = host.querySelector<HTMLElement>('[data-node-id="step"]')!;
    const renderedWidth = node.getBoundingClientRect().width;
    const absoluteWidth = canvas.getNodeAbsoluteBounds('step')?.width;
    const fitted = canvas.fitView({});
    const { zoom } = canvas.getViewport();
    const pane = host.getBoundingClientRect();
    const bounds = node.getBoundingClientRect();
    return { callbackFit, absolute, fitted, zoom, width: node.offsetWidth, renderedWidth, absoluteWidth, graphWidth: canvas.graphState.getNode('step')?.width, left: bounds.left - pane.left, right: bounds.right - pane.left, paneWidth: pane.width };
  } finally {
    canvas.destroy();
    style.remove();
  }
}

void checkFitAfterInvalidation().catch(error => ({ error: String(error) })).then(result => fetch('/result', {
  method: 'POST', body: JSON.stringify(result),
}));
