import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../src/index.js';
const output = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const widths: number[] = []; let changed = true; let requested = false;
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>((error) => { throw error; });
  registry.register('node', 'custom', (_host, context) => {
    changed = Reflect.set(context.geometry, 'width', 180);
    return { update(next) { widths.push(next.geometry.width); if (next.geometry.width === 180 && !requested) { requested = true; next.commands.requestMeasurement(); } }, dispose() {} };
  });
  const host = document.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { renderers: registry });
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  await frame(); await frame();
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const style = document.createElement('style'); style.textContent = '[data-node-id="a"] { min-width: 180px !important; }'; document.head.append(style);
  await frame(); await frame(); await frame();
  output.textContent = JSON.stringify({ changed, widths, requested, graphWidth: canvas.graphState.getNode('a')?.width, measuredWidth: node.offsetWidth });
  canvas.destroy();
})().catch(error => { output.textContent = `error ${error.stack ?? error}`; });
