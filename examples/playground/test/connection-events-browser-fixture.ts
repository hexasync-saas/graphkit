import { createWorkflowCanvas, type WorkflowConnectionLineContext } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';

const host = document.querySelector<HTMLElement>('#canvas')!;
const seen = new WeakSet<Event>();
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'keydown']) document.addEventListener(type, event => seen.add(event), true);
const graph = () => ({ nodes: [
  { id: 'a', label: 'A', position: { x: 40, y: 80 }, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const }] },
  { id: 'b', label: 'B', position: { x: 330, y: 80 }, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const }] },
  { id: 'c', label: 'C', position: { x: 610, y: 80 }, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const }] },
], edges: [{ id: 'old', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', data: { nested: { text: 'before' } } }] });
let canvas: ReturnType<typeof createWorkflowCanvas>;
let offConnection: (()=>void) | undefined;
const events: unknown[] = [];
const lineContexts: Readonly<WorkflowConnectionLineContext>[]=[];
function reset(controlled = false, customLine = false) {
  canvas?.destroy(); events.length = 0;lineContexts.length=0;
  canvas = createWorkflowCanvas(host, graph(), { jumps: false, controlled: { edges: controlled }, ...(customLine?{connection:{line:(context:Readonly<WorkflowConnectionLineContext>)=>{lineContexts.push(context);return `M${context.from.x} ${context.from.y}L${context.to.x} ${context.to.y}`}}}:{}) });
  offConnection = canvas.on('connection', event => {
    const e = event.nativeEvent;
    events.push({ type: event.type, nativeType: e?.type ?? null, trusted: e?.isTrusted ?? null, pointerType: e instanceof PointerEvent ? e.pointerType : null,
      identity: e ? seen.has(e) : null, outcome: event.outcome ?? null, isValid: event.isValid,
      edge: event.originalEdge, frozen: !!event.originalEdge && Object.isFrozen(event.originalEdge), instance: event.instance === instance });
  });
  let instance: symbol | undefined;
  canvas.on('nodeClick', event => { instance = event.instance; });
  // Capture identity from an ordinary observation without changing graph state.
  host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
reset();
Object.assign(window, { connectionEventsFixture: { reset, events, lineContexts, unsubscribe() { offConnection?.(); offConnection=undefined; }, get canvas() { return canvas; } } });
