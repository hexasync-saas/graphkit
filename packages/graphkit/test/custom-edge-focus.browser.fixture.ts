import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const host = document.querySelector<HTMLElement>('#host')!; const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
    let command!: NonNullable<WorkflowCanvasRendererContext['commands']['setEdgeInteractionPath']>;
    const remove = renderers.register('edge', 'custom', (container, context) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', 'M 20 20 L 20 160'); path.setAttribute('stroke', 'red'); path.setAttribute('fill', 'none'); path.setAttribute('data-host-path', ''); path.setAttribute('transform', 'translate(10 5)'); container.append(path);
      command = context.commands.setEdgeInteractionPath!; command('M 30 25 L 30 165'); return { update() {}, dispose() {} };
    });
    const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 100, y: 60 }, width: 80, height: 40 }, { id: 'b', label: 'B', position: { x: 400, y: 60 }, width: 80, height: 40 }], edges: [{ id: 'ab', source: 'a', target: 'b', type: 'custom' }] };
    const canvas = createWorkflowCanvas(host, graph, { renderers });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const hit = host.querySelector<SVGElement>('[data-edge-hit=ab]')!; const route = canvas.getEdgeRoute('ab')!.path; hit.focus(); await new Promise(resolve => requestAnimationFrame(resolve));
    const focus = host.querySelector<SVGPathElement>('[data-edge-focus=ab]')!; const mask = host.querySelector<SVGMaskElement>('[data-edge-focus-mask=ab]')!; const custom = host.querySelector<SVGPathElement>('[data-host-path]')!;
    const focused = document.activeElement === hit; const initial = [hit.getAttribute('d'), focus.getAttribute('d'), custom.getAttribute('d')];
    const bbox = { x: Number(mask.getAttribute('x')), y: Number(mask.getAttribute('y')), width: Number(mask.getAttribute('width')), height: Number(mask.getAttribute('height')) };
    let invalid = false; try { command('M0 0 L'); } catch { invalid = true; } const invalidPreserved = hit.getAttribute('d') === initial[0];
    canvas.setViewport({ x: 0, y: 0, zoom: 2 }); custom.setAttribute('d', 'M 30 30 L 30 170'); command('M 40 35 L 40 175'); const update = [hit.getAttribute('d'), focus.getAttribute('d')];
    canvas.setGraph({ ...graph, edges: [{ ...graph.edges[0]!, label: 'updated' }] }); const rerender = hit.getAttribute('d'); const unchangedRoute = canvas.getEdgeRoute('ab')!.path === route;
    let svg = ''; await canvas.exportPng({ rasterize: async value => { svg = value; return new Blob(['png'], { type: 'image/png' }); } });
    const exported = svg.includes('data-host-path') && !svg.includes('data-edge-focus') && !svg.includes('data-edge-hit');
    command(null); const cleared = hit.getAttribute('d') === route && focus.getAttribute('d') === route;
    command('M 40 35 L 40 175'); remove(); const stale = command('M 1 1 L 2 2') === false; const disposed = hit.getAttribute('d') === route;
    result.textContent = JSON.stringify({ focused, initial, bbox, invalid, invalidPreserved, update, rerender, unchangedRoute, exported, cleared, stale, disposed }); canvas.destroy();
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
