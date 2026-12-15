import { createWorkflowCanvas } from '../src/canvas.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const host = document.querySelector<HTMLElement>('#host')!;
    const graph = { nodes: [{ id: 'a', label: 'A', width: 100, height: 60, position: { x: 40, y: 80 }, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const }] }, { id: 'b', label: 'B', width: 100, height: 60, position: { x: 410, y: 80 }, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const }] }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
    const canvas = createWorkflowCanvas(host, graph, { jumps: false, connection: { lineContainerStyle: { opacity: 0.5, zIndex: 99 }, lineStyle: { stroke: 'red', strokeWidth: 4 }, lineMarkerEnd: { type: 'arrowclosed', color: 'red', width: 10, height: 10 } } });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; canvas.setViewport({ x: 25, y: 10, zoom: 1.5 });
    const handle = host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!; handle.style.width = '10px'; handle.style.height = '10px'; canvas.updateNodeInternals('a'); handle.click();
    const box = root.getBoundingClientRect(); const endpoint = { x: box.left + 375, y: box.top + 125 };
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: endpoint.x, clientY: endpoint.y, pointerId: 7 }));
    const layer = host.querySelector<SVGSVGElement>('[data-workflow-connection-layer]')!; const preview = layer.querySelector<SVGPathElement>('[data-connection-preview]')!; const graphEdge = host.querySelector<SVGPathElement>('[data-edge-id="ab"]')!;
    const markerRef = preview.getAttribute('marker-end')!; const marker = document.getElementById(markerRef.slice(5, -1));
    const initial = { active: !!canvas.getConnectionState(), path: !!preview.getAttribute('d'), opacity: getComputedStyle(layer).opacity, z: getComputedStyle(layer).zIndex, marker: !!marker && marker.closest('svg') !== layer, independent: graphEdge.closest('svg') !== layer, transform: getComputedStyle(layer.parentElement!).transform };
    canvas.setConnectionLineAppearance({ lineContainerStyle: {} }); const reset = !layer.style.opacity && !layer.style.zIndex && layer.style.width === '100%' && layer.style.position === 'absolute';
    canvas.setConnectionLineAppearance({ lineContainerStyle: { opacity: 0.5, zIndex: 99 } });
    let exported = ''; await canvas.exportPng({ rasterize: async svg => { exported = svg; return new Blob(['png'], { type: 'image/png' }); } });
    const excludesTransient = !exported.includes('data-workflow-connection-layer') && !!host.querySelector('[data-workflow-connection-layer] [data-connection-preview]');
    const customHost = document.createElement('div'); Object.assign(customHost.style, { width: '400px', height: '180px' }); document.body.append(customHost); let disposed = 0;
    const custom = createWorkflowCanvas(customHost, graph, { jumps: false, connection: { lineContainerStyle: { opacity: 0.3 }, lineRenderer(container) { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.fixtureCustomLine = ''; container.append(path); return { update() {}, dispose() { disposed++; } }; } } });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); const customHandle = customHost.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!; customHandle.style.width = '10px'; customHandle.style.height = '10px'; custom.updateNodeInternals('a'); customHandle.click(); customHost.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 120, pointerId: 8 }));
    const customLayer = customHost.querySelector<SVGSVGElement>('[data-workflow-connection-layer]')!; const customStyled = !!customLayer.querySelector('[data-fixture-custom-line]') && getComputedStyle(customLayer).opacity === '0.3'; custom.destroy(); customHost.remove();
    (window as unknown as { cleanupFixture: () => void }).cleanupFixture = () => { canvas.destroy(); host.remove(); };
    result.textContent = JSON.stringify({ initial, reset, excludesTransient, customStyled, disposed, endpoint });
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
