import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
let cardWidth = 280;
const seen: { x: number; width: number }[] = [];
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'g', label: 'Group', position: { x: 80, y: 80 }, width: 310, height: 84, group: { expanded: false }, selected: true, resizable: true },
  { id: 't', label: 'Target', position: { x: 500, y: 80 }, width: 100, height: 100 },
], edges: [{ id: 'gt', source: 'g', target: 't' }] }, { jumps: false, controlled: { nodes: true }, routing: { measureNodeGeometry(node, geometry) {
  if (node.id !== 'g') return undefined; seen.push({ x: geometry.x, width: geometry.width });
  return { outline: { x: 0, y: 0, width: Math.min(cardWidth, geometry.width), height: geometry.height } };
} } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { routingHost: { canvas, seen, setWidth: (value: number) => { cardWidth = value; } } });

function mountHandles() {
  const host = document.querySelector<HTMLElement>('#canvas')!;
  return createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [{ id: 'e', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' }] }, { jumps: false, routing: { requireMeasured: true } });
}
Object.assign(window, { mountRoutingHandles: mountHandles });
