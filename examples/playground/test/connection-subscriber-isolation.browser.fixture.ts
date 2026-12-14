import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const host = document.querySelector<HTMLElement>('#canvas')!;
const seen = new WeakSet<Event>();
for (const type of ['pointerdown', 'pointermove', 'pointerup']) document.addEventListener(type, event => seen.add(event), true);
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 40, y: 80 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
  { id: 'b', label: 'B', position: { x: 330, y: 80 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
], edges: [] }, { jumps: false });
let previous: { type: string; x: number; nodeId: string; native: Event | null | undefined; instance: symbol | undefined } | undefined;
const deliveries: { type: string; original: boolean; sameEvent: boolean; trusted: boolean; captured: boolean; sameInstance: boolean }[] = [];
let canvasInstance: symbol | undefined;
canvas.on('nodeClick', event => { canvasInstance = event.instance; });
host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
canvas.on('connection', event => {
  previous = { type: event.type, x: event.state.pointer.x, nodeId: event.state.start.nodeId, native: event.nativeEvent, instance: event.instance };
  (event.state.pointer as { x: number }).x = -12345;
  (event.state.start as { nodeId: string }).nodeId = 'changed';
});
canvas.on('connection', event => {
  deliveries.push({ type: event.type, original: event.type === previous?.type && event.state.pointer.x === previous.x && event.state.start.nodeId === previous.nodeId,
    sameEvent: event.nativeEvent === previous?.native, trusted: event.nativeEvent?.isTrusted === true,
    captured: !!event.nativeEvent && seen.has(event.nativeEvent), sameInstance: typeof event.instance === 'symbol' && event.instance === previous?.instance && event.instance === canvasInstance });
});
Object.assign(window, { connectionIsolation: { deliveries, canvas } });
