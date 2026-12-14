import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, createWorkflowComputing, createWorkflowExternalState, type WorkflowCanvasGraph } from '@beehexa/graphkit';
import './style.css';

const element = <T extends HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector); if (!found) throw new Error(`Missing ${selector}.`); return found;
};
const status = element<HTMLElement>('#status'); const connection = element<HTMLButtonElement>('#connection');
const inputA = element<HTMLInputElement>('#label-a'); const inputB = element<HTMLInputElement>('#label-b');
const initial: WorkflowCanvasGraph = { nodes: [{ id: 'start', label: 'Start', position: { x: 30, y: 90 }, width: 150 }, { id: 'end', label: 'End', position: { x: 290, y: 90 }, width: 150 }], edges: [{ id: 'start-end', source: 'start', target: 'end' }] };
const a = createWorkflowCanvas(element('#canvas-a'), initial); const b = createWorkflowCanvas(element('#canvas-b'), initial);
let online = true; let flushing = false; let disposed = false;
const queue: WorkflowCanvasGraph[] = [];
const report = () => { status.textContent = `${online ? 'Online' : 'Offline'}; ${queue.length} queued.`; connection.textContent = online ? 'Go offline' : 'Reconnect'; connection.setAttribute('aria-pressed', String(online)); };
const flush = () => {
  if (!online || flushing || disposed) return;
  flushing = true;
  try { while (online && queue.length) { const snapshot = queue[0]!; bridgeA.applyRemote({ nodes: [...snapshot.nodes], edges: [...snapshot.edges] }); bridgeB.applyRemote({ nodes: [...snapshot.nodes], edges: [...snapshot.edges] }); queue.shift(); } }
  catch (error) { online = false; report(); status.textContent += ` Delivery failed: ${error instanceof Error ? error.message : String(error)}`; }
  finally { flushing = false; }
  if (online) report();
};
const enqueue = (snapshot: WorkflowCanvasGraph) => { queue.push(snapshot); report(); flush(); };
const bridgeA = createWorkflowExternalState(a.graphState, { onLocalChange: event => enqueue(event.after) });
const bridgeB = createWorkflowExternalState(b.graphState, { onLocalChange: event => enqueue(event.after) });
const computed = element<HTMLElement>('#computed');
const computation = createWorkflowComputing({
  state: a.graphState,
  compute: (node, inputs) => new Map<string | null, string>([[null, node.id === 'start' ? node.label : inputs.map(input => input.value).join(', ')]]),
  publish: results => { computed.textContent = `Editor A end receives: ${results.get('end')?.get(null) ?? ''}`; },
  onError: error => { computed.textContent = `Computation failed: ${error instanceof Error ? error.message : String(error)}`; },
});
void computation.refresh();
connection.addEventListener('click', () => { online = !online; report(); flush(); });
const bindLabel = (canvas: typeof a, input: HTMLInputElement, suffix: 'a' | 'b') => {
  const message = element<HTMLElement>(`#field-status-${suffix}`);
  const current = () => canvas.graphState.getNode('start')?.label ?? '';
  let base = current(); let dirty = false; let conflict = false;
  const sync = () => {
    const label = current();
    if (!dirty || input.value === label) { input.value = label; base = label; dirty = false; conflict = false; message.textContent = ''; }
    else if (label !== base) { conflict = true; message.textContent = 'The shared label changed. Load the current label before applying.'; }
  };
  input.addEventListener('input', () => {
    if (conflict) { if (input.value === current()) sync(); return; }
    dirty = input.value !== base;
    if (!dirty || input.value === current()) sync();
  });
  element<HTMLButtonElement>(`#reload-${suffix}`).addEventListener('click', () => { dirty = false; sync(); });
  element<HTMLButtonElement>(`#apply-${suffix}`).addEventListener('click', () => {
    const label = input.value.trim(); if (!label) { status.textContent = 'Enter a step label.'; return; }
    if (conflict) { message.textContent = 'The shared label changed. Load the current label before applying.'; return; }
    dirty = false;
    try { canvas.graphState.updateNode('start', { label }); sync(); }
    catch (error) { dirty = true; status.textContent = `Could not update label: ${error instanceof Error ? error.message : String(error)}`; }
  });
  const unsubscribe = canvas.graphState.subscribeChanges(sync);
  sync(); return unsubscribe;
};
const stopLabelA = bindLabel(a, inputA, 'a'); const stopLabelB = bindLabel(b, inputB, 'b');
window.addEventListener('pagehide', event => { if (!event.persisted) { disposed = true; stopLabelA(); stopLabelB(); computation.destroy(); bridgeA.dispose(); bridgeB.dispose(); a.destroy(); b.destroy(); } });
