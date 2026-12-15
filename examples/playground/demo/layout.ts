import '@beehexa/graphkit/theme.css';
import { applyPathEdit, createWorkflowCanvas, createWorkflowLayoutController, createWorkflowLayoutTransition, createWorkflowLayeredLayout, createWorkflowTreeLayout, createForceLayoutAdapter, type WorkflowCanvasGraph, type WorkflowLayoutAdapter } from '@beehexa/graphkit';
import { bindWorkflowHistory } from './history-binding.js';
import './style.css';

const get = <T extends HTMLElement>(id: string): T => { const element = document.getElementById(id); if (!element) throw new Error(`Missing ${id}.`); return element as T; };
const host = get<HTMLElement>('canvas'); const status = get<HTMLElement>('status');
const algorithm = get<HTMLSelectElement>('algorithm'); const direction = get<HTMLSelectElement>('direction'); const decision = get<HTMLSelectElement>('decision');
const initial: WorkflowCanvasGraph = { nodes: [
  { id: 'fetch', label: 'Fetch orders', position: { x: 60, y: 80 }, width: 160, height: 64 },
  { id: 'check', label: 'Check order', position: { x: 600, y: 50 }, width: 160, height: 64 },
  { id: 'save', label: 'Save order', position: { x: 200, y: 250 }, width: 160, height: 64 },
], edges: [{ id: 'fetch-check', source: 'fetch', target: 'check' }, { id: 'check-save', source: 'check', target: 'save' }] };
const canvas = createWorkflowCanvas(host, initial, { jumps: false });
const choose = () => decision.value === 'reject' ? 'reject' : decision.value === 'defer' ? 'defer' : 'accept';
const history = bindWorkflowHistory(canvas); const animate = get<HTMLInputElement>('animate');
type MeasuredSize = { element: HTMLElement | undefined; width: number; height: number };
let operation = 0; let disposed = false;
let measuredLease: { operation: number; signal: AbortSignal; sizes: Map<string, MeasuredSize> } | undefined;
const measureSize = (element: HTMLElement | undefined) => {
  if (!element || !element.getClientRects().length) return { width: 0, height: 0 };
  const style = element.ownerDocument.defaultView!.getComputedStyle(element);
  const pixels = (value: string) => /^-?(?:\d+\.?\d*|\.\d+)px$/.test(value) ? Number.parseFloat(value) : NaN;
  const extra = (values: string[]) => values.reduce((sum, value) => { const amount = pixels(value); return sum + (Number.isFinite(amount) ? amount : 0); }, 0);
  let width = pixels(style.width); let height = pixels(style.height);
  if (style.boxSizing !== 'border-box') { width += extra([style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth]); height += extra([style.paddingTop, style.paddingBottom, style.borderTopWidth, style.borderBottomWidth]); }
  return { width: Number.isFinite(width) ? width : element.offsetWidth, height: Number.isFinite(height) ? height : element.offsetHeight };
};
const measuredAdapter = (create: (size: (node: Readonly<WorkflowCanvasGraph['nodes'][number]>) => { width: number; height: number }) => WorkflowLayoutAdapter): WorkflowLayoutAdapter => async (graph, context) => {
  const elements = new Map([...host.querySelectorAll<HTMLElement>('[data-node-id]')].map(element => [element.dataset.nodeId!, element]));
  const sizes = new Map<string, MeasuredSize>();
  for (const node of graph.nodes) {
    const element = elements.get(node.id);
    sizes.set(node.id, { element, ...measureSize(element) });
  }
  measuredLease = { operation, signal: context.signal, sizes };
  return create(node => { const measured = sizes.get(node.id); return measured && measured.width > 0 && measured.height > 0 ? measured : { width: node.width ?? 240, height: node.height ?? 48 }; })(graph, context);
};
const checkMeasuredSizes = (allowCommittedAbort = false) => {
  const lease = measuredLease;
  if (!lease || (!allowCommittedAbort && lease.signal.aborted) || lease.operation !== operation || disposed) throw new Error('Layout measurement is no longer current.');
  const elements = new Map([...host.querySelectorAll<HTMLElement>('[data-node-id]')].map(element => [element.dataset.nodeId!, element]));
  for (const [id, size] of lease.sizes) {
    const element = elements.get(id);
    const current = measureSize(element);
    if (element !== size.element || (element && !element.isConnected) || current.width !== size.width || current.height !== size.height) throw new Error('Node size changed during layout.');
  }
};
const controller = createWorkflowLayoutController({
  state: canvas.graphState, adapters: {
    tree: measuredAdapter(size => createWorkflowTreeLayout({ size })),
    layered: measuredAdapter(size => createWorkflowLayeredLayout({ size })),
    force: measuredAdapter(size => createForceLayoutAdapter({ size })),
  }, request: () => { checkMeasuredSizes(); const decision = choose(); checkMeasuredSizes(); return decision; },
  transact: run => history.edit(() => { checkMeasuredSizes(); const result = run(); checkMeasuredSizes(result === 'committed'); return result; }),
  preview: async (plan, context) => {
    if (!animate.checked) return { outcome: 'finished', release() {} };
    const before = new Map(plan.before.nodes.map(node => [node.id, node]));
    const from = plan.after.nodes.flatMap(node => { const old = before.get(node.id); const box = canvas.getNodeAbsoluteBounds(node.id); return old && box ? [{ id: node.id, x: old.position.x, y: old.position.y, width: box.width, height: box.height }] : []; });
    const next = new Map(plan.after.nodes.map(node => [node.id, node]));
    const to = from.map(item => { const node = next.get(item.id)!; return { ...item, x: node.position.x, y: node.position.y, width: node.width ?? item.width, height: node.height ?? item.height }; });
    const session = canvas.beginLayoutPreview(() => controller.cancel());
    const transition = createWorkflowLayoutTransition({ now: () => performance.now(), request: callback => requestAnimationFrame(callback), cancel: handle => cancelAnimationFrame(handle as number) }, { preview: frame => session.update(frame), clear: () => session.clear() });
    const stopMotion = canvas.onReducedMotionChange(reduced => { if (reduced) transition.finishToEnd(); });
    try {
      const result = await transition.start({ from, to, duration: 250, reducedMotion: canvas.isReducedMotion(), signal: context.signal, isCurrent: context.isCurrent });
      if (result.outcome === 'cancelled') { transition.destroy(); session.clear(); }
      return { outcome: result.outcome, release() { try { result.release(); } finally { transition.destroy(); session.clear(); } } };
    } catch (error) { try { transition.destroy(); } finally { session.clear(); } throw error; } finally { stopMotion(); }
  },
});
const report = (error: unknown) => { status.textContent = `Could not complete layout: ${error instanceof Error ? error.message : String(error)}`; };
get<HTMLButtonElement>('run').addEventListener('click', () => {
  const current = ++operation; status.textContent = 'Running layout…';
  void controller.run(algorithm.value, { direction: direction.value === 'right' ? 'right' : 'down' }).then(outcome => {
    if (!disposed && current === operation) status.textContent = `Layout ${outcome}.`;
  }, error => { if (!disposed && current === operation) report(error); });
});
get<HTMLButtonElement>('reset').addEventListener('click', () => {
  operation++; controller.cancel();
  try {
    const before = canvas.graphState.getSnapshot(); const positions = new Map(initial.nodes.map(node => [node.id, node.position]));
    const after = { ...before, nodes: before.nodes.map(node => positions.has(node.id) ? { ...node, position: { ...positions.get(node.id)! } } : node) };
    status.textContent = `Reset ${history.edit(() => applyPathEdit(canvas.graphState, { before, after }, choose))}.`;
  } catch (error) { report(error); }
});
const historyAction = (direction: 'undo' | 'redo') => {
  operation++; controller.cancel();
  try { status.textContent = `${direction === 'undo' ? 'Undo' : 'Redo'}: ${history[direction](choose)}.`; } catch (error) { report(error); }
};
get<HTMLButtonElement>('undo').addEventListener('click', () => historyAction('undo'));
get<HTMLButtonElement>('redo').addEventListener('click', () => historyAction('redo'));
const canvasRoot = host.querySelector<HTMLElement>('.graphkit-canvas');
if (!canvasRoot) throw new Error('Layout canvas is not mounted.');
const historyShortcut = (event: KeyboardEvent) => {
  if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.ctrlKey === event.metaKey || typeof event.key !== 'string') return;
  const key = event.key.toLowerCase(); const redoWithY = key === 'y' && event.ctrlKey && !event.shiftKey;
  if (key !== 'z' && !redoWithY) return;
  const ElementType = host.ownerDocument.defaultView?.Element; const path = event.composedPath(); const end = path.indexOf(canvasRoot);
  if (!ElementType || end < 0) return;
  const protectedTarget = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="searchbox"],[data-workflow-no-keys],.nokey';
  if (path.some(item => item instanceof ElementType && item.closest(protectedTarget))) return;
  if (path.slice(0, end + 1).filter(item => item instanceof ElementType && item.classList.contains('graphkit-canvas')).length > 1) return;
  event.preventDefault(); historyAction(redoWithY || event.shiftKey ? 'redo' : 'undo');
};
canvasRoot.addEventListener('keydown', historyShortcut);
window.addEventListener('pagehide', event => { if (!event.persisted) { disposed = true; operation++; canvasRoot.removeEventListener('keydown', historyShortcut); controller.dispose(); history.dispose(); canvas.destroy(); } });
