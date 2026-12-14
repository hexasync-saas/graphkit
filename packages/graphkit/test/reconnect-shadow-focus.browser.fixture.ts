import { createWorkflowCanvas } from '../src/canvas.js';
const output = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const cases = [];
  for (const mode of ['open', 'closed'] as const) for (const operation of ['all', 'endpoint', 'stacking', 'stacking-host'] as const) {
    const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode }); const frame = document.createElement('div'); Object.assign(frame.style, { width: '800px', height: '600px' }); const outside=document.createElement('button'); outside.textContent='Outside'; shadow.append(frame,outside);
    const canvas = createWorkflowCanvas(frame, { nodes: [{ id: 'a', label: 'A', position: { x: 40, y: 40 }, width: 80, height: 40, handles: [{ id: 'out', kind: 'source', side: 'right' }] }, { id: 'b', label: 'B', position: { x: 300, y: 40 }, width: 80, height: 40, handles: [{ id: 'in', kind: 'target', side: 'left' }] }], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }] });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const reconnect = shadow.querySelector<SVGElement>('[data-reconnect-edge="ab"][data-reconnect-endpoint="target"]')!; const edge = shadow.querySelector<SVGElement>('[data-edge-hit="ab"]')!; (operation.startsWith('stacking') ? edge : reconnect).focus(); if (operation === 'stacking-host') edge.addEventListener('blur', () => outside.focus(), { once:true });
    const started = shadow.activeElement === (operation.startsWith('stacking') ? edge : reconnect); const originalLayer = edge.closest('[data-workflow-edge-layer]'); const before = {display:getComputedStyle(reconnect).display, visibility:getComputedStyle(reconnect).visibility, rect:reconnect.getBoundingClientRect().toJSON(), connected:reconnect.isConnected, active:shadow.activeElement?.outerHTML?.slice(0,200)};
    if (operation === 'all') canvas.setReconnectPolicy({ edgesReconnectable: false }); else if (operation === 'endpoint') canvas.graphState.updateEdge('ab', { reconnectable: 'source' }); else canvas.graphState.updateEdge('ab', { zIndex: 10 });
    await new Promise(resolve => requestAnimationFrame(resolve));
    cases.push({ mode, operation, started, before, moved:operation.startsWith('stacking') ? edge.closest('[data-workflow-edge-layer]') !== originalLayer : true, retained: shadow.activeElement === (operation === 'stacking-host' ? outside : edge), active: shadow.activeElement?.tagName ?? null });
    canvas.destroy(); host.remove();
  }
  output.textContent = JSON.stringify(cases);
})().catch(error => { output.textContent = `error ${error.stack ?? error}`; });
