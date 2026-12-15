import { createWorkflowCanvas, type WorkflowNodeDragEvent } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const seen = new WeakSet<Event>();
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, event => seen.add(event), true);
function make(hostId: string, controlled: boolean) {
  const graph = { nodes: [
    { id: 'a', label: 'A', selected: true, position: { x: 30, y: 50 }, width: 100, height: 50, data: { values: new Map([['x', 1]]) } },
    { id: 'b', label: 'B', selected: true, position: { x: 200, y: 50 }, width: 100, height: 50 },
  ], edges: [] };
  const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>(hostId)!, graph, { controlled: { nodes: controlled }, jumps: false });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const events: unknown[] = [];
  let instance: symbol | undefined;
  canvas.on('nodeClick', e => { instance = e.instance; });
  const record = (e: WorkflowNodeDragEvent) => events.push({ type: e.type, nativeType: e.nativeEvent?.type ?? null, pointerType: e.nativeEvent instanceof PointerEvent ? e.nativeEvent.pointerType : null, identity: e.nativeEvent ? seen.has(e.nativeEvent) : null, instance: e.instance === instance, outcome: e.outcome ?? null, node: e.node.id, position: e.node.position, group: e.nodes.map(n => ({ id: n.id, position: n.position })), value: (e.node.data as { values: Map<string, number> }).values.get('x') });
  for (const type of ['nodeDragStart', 'nodeDrag', 'nodeDragStop'] as const) {
    canvas.on(type, e => { (e.node.data as { values: Map<string, number> }).values.set('x', 7); });
    canvas.on(type, record);
  }
  document.querySelector<HTMLElement>(`${hostId} [data-node-id=a]`)!.click();
  return { canvas, events };
}
const a = make('#first', false); const b = make('#second', true);
Object.assign(window, { nodeDragFixture: { a, b } });
